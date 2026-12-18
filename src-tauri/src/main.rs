#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod content;
mod engines;
mod local;
#[cfg(windows)]
mod notify;
mod savefiles;
mod update;

use serde::Serialize;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
};
use tauri::{
    http::{header, Method, Request as HttpRequest, Response as HttpResponse, StatusCode},
    ipc::{InvokeBody, Request, Response},
};

static ACTIVE: Mutex<()> = Mutex::new(());
static ALLOWED_FILES: OnceLock<Mutex<HashMap<String, PathBuf>>> = OnceLock::new();
static OUTPUT_DIRS: OnceLock<Mutex<HashMap<String, tempfile::TempDir>>> = OnceLock::new();

const MAX_STREAM_CHUNK: u64 = 4 * 1024 * 1024;

fn allowed_files() -> &'static Mutex<HashMap<String, PathBuf>> {
    ALLOWED_FILES.get_or_init(|| Mutex::new(HashMap::new()))
}

pub(crate) fn allowed_path(token: &str) -> Option<PathBuf> {
    allowed_files()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .get(token)
        .cloned()
}

fn output_dirs() -> &'static Mutex<HashMap<String, tempfile::TempDir>> {
    OUTPUT_DIRS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn new_token() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn register_allowed_path(path: PathBuf) -> Result<String, String> {
    let token = new_token()?;
    let mut map = allowed_files()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    map.insert(token.clone(), path);
    Ok(token)
}

fn register_output_file(dir: tempfile::TempDir, path: PathBuf) -> Result<(String, u64), String> {
    let size = fs::metadata(&path).map_err(|e| e.to_string())?.len();
    let token = register_allowed_path(path)?;
    let mut dirs = output_dirs()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    dirs.insert(token.clone(), dir);
    Ok((token, size))
}

fn content_type_for(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp4" | "m4v") => "video/mp4",
        Some("webm") => "video/webm",
        Some("mov") => "video/quicktime",
        Some("mkv") => "video/x-matroska",
        Some("avi") => "video/x-msvideo",
        Some("ogv") => "video/ogg",
        Some("mp3") => "audio/mpeg",
        Some("wav") => "audio/wav",
        Some("ogg" | "oga") => "audio/ogg",
        Some("aac" | "m4a") => "audio/aac",
        Some("flac") => "audio/flac",
        Some("gif") => "image/gif",
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("txt") => "text/plain; charset=utf-8",
        Some("pdf") => "application/pdf",
        _ => "application/octet-stream",
    }
}

fn parse_byte_range(raw: &str, total: u64) -> Option<(u64, u64)> {
    let spec = raw.trim().strip_prefix("bytes=")?.split(',').next()?.trim();
    let (left, right) = spec.split_once('-')?;
    let (start, end) = if left.is_empty() {
        let suffix: u64 = right.trim().parse().ok()?;
        if suffix == 0 || total == 0 {
            return None;
        }
        (total.saturating_sub(suffix), total - 1)
    } else {
        let start: u64 = left.trim().parse().ok()?;
        if start >= total {
            return None;
        }
        let end = if right.trim().is_empty() {
            total - 1
        } else {
            right.trim().parse::<u64>().ok()?.min(total - 1)
        };
        if end < start {
            return None;
        }
        (start, end)
    };
    Some((start, end.min(start + MAX_STREAM_CHUNK - 1)))
}

fn serve_allowed_file(request: &HttpRequest<Vec<u8>>) -> HttpResponse<Vec<u8>> {
    let cors = |builder: tauri::http::response::Builder| {
        builder
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range")
    };
    if request.method() == Method::OPTIONS {
        return cors(HttpResponse::builder().status(StatusCode::NO_CONTENT))
            .body(Vec::new())
            .unwrap();
    }
    let token = request.uri().path().trim_start_matches('/');
    if token.is_empty() || token.contains(['/', '\\']) {
        return cors(HttpResponse::builder().status(StatusCode::NOT_FOUND))
            .body(Vec::new())
            .unwrap();
    }
    let path = {
        let map = allowed_files()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        map.get(token).cloned()
    };
    let Some(path) = path else {
        return cors(HttpResponse::builder().status(StatusCode::NOT_FOUND))
            .body(Vec::new())
            .unwrap();
    };
    let Ok(mut file) = File::open(&path) else {
        return cors(HttpResponse::builder().status(StatusCode::NOT_FOUND))
            .body(Vec::new())
            .unwrap();
    };
    let Ok(meta) = file.metadata() else {
        return cors(HttpResponse::builder().status(StatusCode::INTERNAL_SERVER_ERROR))
            .body(Vec::new())
            .unwrap();
    };
    let total = meta.len();
    let mime = content_type_for(&path);
    let head_only = request.method() == Method::HEAD;

    if let Some(range_header) = request
        .headers()
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
    {
        let Some((start, end)) = parse_byte_range(range_header, total) else {
            return cors(HttpResponse::builder().status(StatusCode::RANGE_NOT_SATISFIABLE))
                .header(header::CONTENT_RANGE, format!("bytes */{total}"))
                .body(Vec::new())
                .unwrap();
        };
        let len = (end - start + 1) as usize;
        let mut buf = vec![0u8; if head_only { 0 } else { len }];
        if !head_only
            && (file.seek(SeekFrom::Start(start)).is_err() || file.read_exact(&mut buf).is_err())
        {
            return cors(HttpResponse::builder().status(StatusCode::INTERNAL_SERVER_ERROR))
                .body(Vec::new())
                .unwrap();
        }
        return cors(HttpResponse::builder().status(StatusCode::PARTIAL_CONTENT))
            .header(header::CONTENT_TYPE, mime)
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_LENGTH, len.to_string())
            .header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{total}"))
            .body(buf)
            .unwrap();
    }

    if head_only {
        return cors(HttpResponse::builder().status(StatusCode::OK))
            .header(header::CONTENT_TYPE, mime)
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_LENGTH, total.to_string())
            .body(Vec::new())
            .unwrap();
    }

    if total > 128 * 1024 * 1024 {
        let end = (MAX_STREAM_CHUNK - 1).min(total - 1);
        let len = (end + 1) as usize;
        let mut buf = vec![0u8; len];
        if file.read_exact(&mut buf).is_err() {
            return cors(HttpResponse::builder().status(StatusCode::INTERNAL_SERVER_ERROR))
                .body(Vec::new())
                .unwrap();
        }
        return cors(HttpResponse::builder().status(StatusCode::PARTIAL_CONTENT))
            .header(header::CONTENT_TYPE, mime)
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_LENGTH, len.to_string())
            .header(header::CONTENT_RANGE, format!("bytes 0-{end}/{total}"))
            .body(buf)
            .unwrap();
    }

    let Ok(buf) = fs::read(&path) else {
        return cors(HttpResponse::builder().status(StatusCode::INTERNAL_SERVER_ERROR))
            .body(Vec::new())
            .unwrap();
    };
    cors(HttpResponse::builder().status(StatusCode::OK))
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, buf.len().to_string())
        .body(buf)
        .unwrap()
}

async fn run_job<T: Send + 'static>(
    job: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // A panic in an earlier job poisons the lock; recover it so later jobs still run.
        let _permit = match ACTIVE.try_lock() {
            Ok(permit) => permit,
            Err(std::sync::TryLockError::Poisoned(poisoned)) => poisoned.into_inner(),
            Err(std::sync::TryLockError::WouldBlock) => {
                return Err("Prism is already working on a job. Wait for it to finish.".into())
            }
        };
        job()
    })
    .await
    .map_err(|error| error.to_string())?
}

fn ensure_idle() -> Result<(), String> {
    match ACTIVE.try_lock() {
        Ok(_) => Ok(()),
        Err(std::sync::TryLockError::Poisoned(_)) => Ok(()),
        Err(std::sync::TryLockError::WouldBlock) => {
            Err("Prism is already working on a job. Wait for it to finish.".into())
        }
    }
}

#[derive(Serialize)]
struct EngineStatus {
    qpdf: bool,
    ffmpeg: bool,
    tesseract: bool,
    kiwix: bool,
    ollama: bool,
}

#[derive(Serialize)]
struct RegisteredMedia {
    token: String,
    path: String,
    name: String,
    size: u64,
}

#[derive(Serialize)]
struct ClipProbeResult {
    width: u32,
    height: u32,
    duration: f64,
    has_audio: bool,
    video_codec: String,
    pix_fmt: String,
    fps: f64,
    audio_codec: String,
    sample_rate: u32,
    channels: String,
    thumb: Option<String>,
}

#[derive(Serialize)]
struct DiskOutputResult {
    name: String,
    token: String,
    size: u64,
    reencoded: bool,
}

#[tauri::command]
async fn engine_status() -> Result<EngineStatus, String> {
    tauri::async_runtime::spawn_blocking(|| EngineStatus {
        qpdf: engines::binary("qpdf").is_some(),
        ffmpeg: engines::binary("ffmpeg").is_some(),
        tesseract: engines::binary("tesseract").is_some(),
        kiwix: engines::binary("kiwix-serve").is_some(),
        ollama: local::has_local_model(),
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn register_media_paths(paths: Vec<String>) -> Result<Vec<RegisteredMedia>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut results = Vec::with_capacity(paths.len());
        for raw in paths {
            let path = PathBuf::from(&raw);
            let meta = fs::metadata(&path)
                .map_err(|_| format!("Could not read {}. Check that the file exists.", raw))?;
            if !meta.is_file() {
                return Err(format!("{raw} is not a file."));
            }
            if meta.len() == 0 {
                return Err(format!("{raw} is empty."));
            }
            let name = path
                .file_name()
                .and_then(|n| n.to_str())
                .filter(|n| !n.trim().is_empty())
                .unwrap_or("media")
                .to_string();
            let token = register_allowed_path(path)?;
            results.push(RegisteredMedia {
                token,
                path: raw,
                name,
                size: meta.len(),
            });
        }
        Ok(results)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn stage_media_file(request: Request<'_>) -> Result<RegisteredMedia, String> {
    let name = request
        .headers()
        .get("x-prism-name")
        .and_then(|v| v.to_str().ok())
        .and_then(|raw| percent_encoding::percent_decode_str(raw).decode_utf8().ok())
        .map(|s| s.into_owned())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "clip.mp4".into());
    let InvokeBody::Raw(body) = request.body() else {
        return Err("Expected local video data.".into());
    };
    if body.is_empty() || body.len() > engines::MEDIA_IPC_LIMIT {
        return Err("Dragged media files are limited to 1 GB.".into());
    }
    let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
    let safe_name: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let path = dir.path().join(if safe_name.is_empty() { "clip.mp4" } else { &safe_name });
    fs::write(&path, body).map_err(|e| e.to_string())?;
    let path_str = path.to_string_lossy().into_owned();
    let (token, size) = register_output_file(dir, path)?;
    Ok(RegisteredMedia {
        token,
        path: path_str,
        name,
        size,
    })
}

#[tauri::command]
async fn probe_media_clip(path: String) -> Result<ClipProbeResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (probe, thumb) = engines::probe_video_file(Path::new(&path))?;
        Ok(ClipProbeResult {
            width: probe.width,
            height: probe.height,
            duration: probe.duration,
            has_audio: probe.has_audio,
            video_codec: probe.video_codec,
            pix_fmt: probe.pix_fmt,
            fps: probe.fps,
            audio_codec: probe.audio_codec,
            sample_rate: probe.sample_rate,
            channels: probe.channels,
            thumb,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn merge_video_paths(paths: Vec<String>) -> Result<DiskOutputResult, String> {
    if paths.len() < 2 {
        return Err("Choose at least two videos to merge.".into());
    }
    if paths.len() > 20 {
        return Err("Merge up to 20 videos per job.".into());
    }
    run_job(move || {
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let path_bufs: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
        for p in &path_bufs {
            let meta = fs::metadata(p).map_err(|_| {
                format!(
                    "Could not open {}. Check that the file still exists.",
                    p.display()
                )
            })?;
            if meta.len() == 0 {
                return Err(format!("{} is empty.", p.display()));
            }
        }
        let merged = engines::merge_video_paths(&path_bufs, dir.path())?;
        let (token, size) = register_output_file(dir, merged.path)?;
        Ok(DiskOutputResult {
            name: "merged.mp4".into(),
            token,
            size,
            reencoded: merged.reencoded,
        })
    })
    .await
}

#[tauri::command]
async fn process_media_path(
    tool: String,
    path: String,
    params: engines::Params,
) -> Result<DiskOutputResult, String> {
    run_job(move || {
        let input = PathBuf::from(&path);
        let meta = fs::metadata(&input)
            .map_err(|_| format!("Could not open {path}. Check that the file still exists."))?;
        if meta.len() == 0 {
            return Err("The selected file is empty.".into());
        }
        let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
        let out_path = engines::process_media_path(&tool, &input, &params, dir.path())?;
        let stem = input
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("output");
        let ext = out_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("mp4");
        let name = format!("{stem}-{tool}.{ext}");
        let (token, size) = register_output_file(dir, out_path)?;
        Ok(DiskOutputResult {
            name,
            token,
            size,
            reencoded: false,
        })
    })
    .await
}

#[tauri::command]
async fn copy_allowed_file(token: String, destination: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let src = {
            let map = allowed_files()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            map.get(&token)
                .cloned()
                .ok_or("This output is no longer available. Run the tool again.")?
        };
        // Only absolute paths (the Save dialog always returns one): never write relative to the
        // process working directory.
        if !Path::new(&destination).is_absolute() {
            return Err("Prism needs a full file location to save to. Choose a folder and try again.".into());
        }
        fs::copy(&src, &destination).map_err(|error| format!("Could not save file: {error}"))?;
        Ok(())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn release_media_tokens(tokens: Vec<String>) {
    if tokens.is_empty() {
        return;
    }
    if let Ok(mut files) = allowed_files().lock() {
        for token in &tokens {
            files.remove(token);
        }
    }
    if let Ok(mut dirs) = output_dirs().lock() {
        for token in &tokens {
            dirs.remove(token);
        }
    }
}

#[tauri::command]
async fn process_file(request: Request<'_>) -> Result<Response, String> {
    let header = |key| {
        request
            .headers()
            .get(key)
            .and_then(|value| value.to_str().ok())
    };
    let tool = header("x-prism-tool")
        .ok_or("Missing tool identifier.")?
        .to_owned();
    let encoded = header("x-prism-params").ok_or("Missing tool parameters.")?;
    let decoded = percent_encoding::percent_decode_str(encoded)
        .decode_utf8()
        .map_err(|_| "Invalid tool parameters.")?;
    let params = serde_json::from_str(&decoded).map_err(|_| "Invalid tool parameters.")?;
    let InvokeBody::Raw(body) = request.body() else {
        return Err("Expected local file data.".into());
    };
    let is_media = engines::is_media_tool(&tool);
    let limit = if is_media {
        engines::MEDIA_IPC_LIMIT
    } else {
        engines::FILE_LIMIT
    };
    if body.is_empty() || body.len() > limit {
        return Err(if is_media {
            "Dragged media inputs must be nonempty and at most 1 GB. Use the file chooser for larger files.".into()
        } else {
            "Engine inputs must be nonempty and at most 150 MB.".into()
        });
    }
    ensure_idle()?;
    let dir = tempfile::tempdir().map_err(|error| error.to_string())?;
    fs::write(dir.path().join("input"), body).map_err(|error| error.to_string())?;
    run_job(move || engines::process_in_dir(&tool, dir.path(), &params))
        .await
        .map(Response::new)
}

#[tauri::command]
async fn merge_videos(request: Request<'_>) -> Result<Response, String> {
    let header = |key| {
        request
            .headers()
            .get(key)
            .and_then(|value| value.to_str().ok())
    };
    let sizes_raw = header("x-prism-sizes").ok_or("Missing clip sizes.")?;
    let sizes: Vec<usize> = serde_json::from_str(sizes_raw).map_err(|_| "Invalid clip sizes.")?;
    if sizes.len() < 2 {
        return Err("Choose at least two videos to merge.".into());
    }
    if sizes.len() > 20 {
        return Err("Merge up to 20 videos per job.".into());
    }
    if sizes.contains(&0) {
        return Err("One of the selected video files is empty.".into());
    }
    let names: Vec<String> = header("x-prism-names")
        .and_then(|raw| percent_encoding::percent_decode_str(raw).decode_utf8().ok())
        .and_then(|decoded| serde_json::from_str(&decoded).ok())
        .unwrap_or_default();
    let InvokeBody::Raw(body) = request.body() else {
        return Err("Expected local video data.".into());
    };
    if body.is_empty() || body.len() > engines::MEDIA_IPC_LIMIT {
        return Err("Dragged videos must be nonempty and at most 1 GB total. Use the file chooser for larger videos.".into());
    }
    let total: usize = sizes
        .iter()
        .try_fold(0usize, |acc, &len| acc.checked_add(len))
        .ok_or("Invalid clip sizes.")?;
    if total != body.len() {
        return Err("Clip sizes did not match the uploaded video data.".into());
    }
    ensure_idle()?;
    let dir = tempfile::tempdir().map_err(|error| error.to_string())?;
    let mut inputs = Vec::with_capacity(sizes.len());
    let mut offset = 0usize;
    for (index, len) in sizes.into_iter().enumerate() {
        let name = names
            .get(index)
            .cloned()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| format!("Clip {}", index + 1));
        let input_path = dir.path().join(format!("input_{index}"));
        fs::write(&input_path, &body[offset..offset + len]).map_err(|error| error.to_string())?;
        inputs.push((name, input_path));
        offset += len;
    }
    run_job(move || {
        let (bytes, reencoded) = engines::merge_videos_in_dir(&inputs, dir.path())?;
        let mut payload = Vec::with_capacity(1 + bytes.len());
        payload.push(if reencoded { 1 } else { 0 });
        payload.extend_from_slice(&bytes);
        Ok(payload)
    })
    .await
    .map(Response::new)
}

#[tauri::command]
async fn local_chat(model: String, messages: Vec<local::Message>) -> Result<String, String> {
    run_job(move || local::chat(model, messages)).await
}

#[tauri::command]
async fn search_archive(archive: String, query: String) -> Result<Vec<local::KiwixHit>, String> {
    run_job(move || local::search_archive(archive, query)).await
}

#[tauri::command]
fn list_models() -> Vec<local::ModelTier> {
    local::list_models()
}

#[tauri::command]
fn list_libraries() -> Vec<local::Library> {
    local::list_libraries()
}

#[tauri::command]
async fn search_libraries(
    archives: Vec<String>,
    query: String,
) -> Result<Vec<local::KiwixHit>, String> {
    run_job(move || local::search_libraries(archives, query)).await
}

/// Shows a Windows notification. Fails with a readable reason when Windows blocks it.
#[tauri::command]
async fn show_notification(
    app: tauri::AppHandle,
    title: String,
    body: String,
) -> Result<(), String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(move || notify::show(app, &title, &body))
        .await
        .map_err(|error| error.to_string())?;
    #[cfg(not(windows))]
    {
        let _ = (app, title, body);
        Err("Notifications are available on Windows only.".into())
    }
}

/// Puts Prism in a Windows job object so every engine process it starts is killed when Prism
/// exits or crashes. No orphaned model servers hold RAM on 8 GB PCs.
#[cfg(windows)]
fn kill_children_on_exit() {
    if let Ok(job) = win32job::Job::create() {
        if let Ok(mut info) = job.query_extended_limit_info() {
            info.limit_kill_on_job_close();
            // Lets the update helper break away so it survives Prism exiting.
            info.limit_breakaway_ok();
            if job.set_extended_limit_info(&info).is_ok() && job.assign_current_process().is_ok() {
                std::mem::forget(job); // Keep the handle open for the life of the process.
            }
        }
    }
}

fn main() {
    // Never let Windows show its own error windows for a program that cannot start (fake or damaged
    // engine files, missing drives). Prism reports those problems itself, in plain words.
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Diagnostics::Debug::{
            SetErrorMode, SEM_FAILCRITICALERRORS, SEM_NOOPENFILEERRORBOX,
        };
        SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX);
    }
    // `prism.exe --apply-update ...` is the windowless update helper (see update.rs).
    if update::maybe_run_helper() {
        return;
    }
    #[cfg(windows)]
    kill_children_on_exit();
    tauri::Builder::default()
        .setup(|app| {
            savefiles::leave_system_directory(app.handle());
            Ok(())
        })
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("prismfile", |_ctx, request, responder| {
            tauri::async_runtime::spawn_blocking(move || {
                responder.respond(serve_allowed_file(&request));
            });
        })
        .invoke_handler(tauri::generate_handler![
            engine_status,
            register_media_paths,
            stage_media_file,
            probe_media_clip,
            merge_video_paths,
            process_media_path,
            copy_allowed_file,
            savefiles::get_save_settings,
            savefiles::set_save_settings,
            savefiles::save_output_token,
            savefiles::save_output_bytes,
            savefiles::show_in_folder,
            release_media_tokens,
            process_file,
            merge_videos,
            local_chat,
            search_archive,
            list_libraries,
            list_models,
            search_libraries,
            show_notification,
            content::get_content_manifest,
            content::refresh_content_manifest,
            content::get_content_state,
            content::set_content_preferences,
            content::start_content_download,
            content::cancel_content_download,
            content::remove_content_item,
            update::update_status,
            update::check_for_update,
            update::download_update,
            update::apply_update,
            update::dismiss_update_result,
            update::open_releases_page
        ])
        .build(tauri::generate_context!())
        .expect("Prism desktop failed to start")
        .run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                if let Ok(mut dirs) = output_dirs().lock() {
                    dirs.clear();
                }
                local::shutdown();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_http_byte_ranges_and_caps_chunk_size() {
        assert_eq!(parse_byte_range("bytes=0-99", 1000), Some((0, 99)));
        assert_eq!(parse_byte_range("bytes=0-", 1000), Some((0, 999)));
        assert_eq!(
            parse_byte_range("bytes=0-", 100_000_000),
            Some((0, MAX_STREAM_CHUNK - 1))
        );
        assert_eq!(parse_byte_range("bytes=-200", 1000), Some((800, 999)));
        assert_eq!(parse_byte_range("bytes=1000-", 1000), None);
        assert_eq!(parse_byte_range("bytes=200-100", 1000), None);
    }

    fn get(path: &str) -> HttpResponse<Vec<u8>> {
        let request = HttpRequest::builder()
            .method(Method::GET)
            .uri(format!("http://prismfile.localhost/{path}"))
            .body(Vec::new())
            .unwrap();
        serve_allowed_file(&request)
    }

    #[test]
    fn prismfile_serves_only_registered_tokens() {
        let dir = tempfile::tempdir().unwrap();
        let secret = dir.path().join("secret.txt");
        fs::write(&secret, b"top secret").unwrap();
        let token = register_allowed_path(secret.clone()).unwrap();
        // The registered token works.
        let ok = get(&token);
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(ok.body().as_slice(), b"top secret");
        // Everything else is refused: guessed tokens, the real path, absolute paths, traversal.
        let real_path = secret.to_string_lossy().replace('\\', "%5C");
        for bad in [
            "00000000000000000000000000000000",
            "C:\\Windows\\win.ini",
            "..\\..\\Windows\\win.ini",
            "../../Windows/win.ini",
            real_path.as_str(),
            "",
        ] {
            let response = get(bad);
            assert_eq!(response.status(), StatusCode::NOT_FOUND, "{bad} must not be served");
            assert!(response.body().is_empty());
        }
    }
}
