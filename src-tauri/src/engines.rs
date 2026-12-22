use serde::Serialize;
use std::{
    collections::HashMap,
    env, fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::Duration,
};
use wait_timeout::ChildExt;

pub const FILE_LIMIT: usize = 150 * 1024 * 1024;
pub const MEDIA_IPC_LIMIT: usize = 1024 * 1024 * 1024;
pub type Params = HashMap<String, String>;

pub fn is_media_tool(tool: &str) -> bool {
    matches!(
        tool,
        "compress-video"
            | "mute-video"
            | "extract-audio"
            | "convert-media"
            | "trim-media"
            | "resize-video"
            | "video-gif"
            | "speed-media"
            | "merge-video"
    )
}

pub fn clean_path_str(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_string()
}

/// The engine pack folder. Search order: `PRISM_ENGINE_DIR`, `prism-engines` beside the app
/// (portable/USB layout), then the per-user folder `%LOCALAPPDATA%\Prism\prism-engines`, which
/// can be filled without administrator rights when the app is installed under Program Files.
pub fn pack_dir() -> Option<PathBuf> {
    if let Some(dir) = env::var_os("PRISM_ENGINE_DIR") {
        return Some(PathBuf::from(dir));
    }
    let beside_app = env::current_exe()
        .ok()
        .and_then(|exe| Some(exe.parent()?.join("prism-engines")));
    let per_user = env::var_os("LOCALAPPDATA")
        .map(|dir| PathBuf::from(dir).join("Prism").join("prism-engines"));
    [beside_app.clone(), per_user]
        .into_iter()
        .flatten()
        .find(|dir| dir.is_dir())
        .or(beside_app)
}

/// All candidate directories that may hold downloaded models, libraries, or tessdata.
pub fn content_search_dirs() -> Vec<PathBuf> {
    if let Some(dir) = env::var_os("PRISM_ENGINE_DIR") {
        return vec![PathBuf::from(dir)];
    }
    let mut dirs = Vec::new();
    if let Some(beside_app) = env::current_exe()
        .ok()
        .and_then(|exe| Some(exe.parent()?.join("prism-engines")))
    {
        if beside_app.is_dir() {
            dirs.push(beside_app);
        }
    }
    if let Some(per_user) = env::var_os("LOCALAPPDATA")
        .map(|dir| PathBuf::from(dir).join("Prism").join("prism-engines"))
    {
        if !dirs.contains(&per_user) {
            dirs.push(per_user);
        }
    }
    dirs
}

fn dir_writable(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".prism-write-test");
    if fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(&probe)
        .is_ok()
    {
        let _ = fs::remove_file(&probe);
        true
    } else {
        false
    }
}

/// Writable folder where downloaded models and libraries are saved.
/// Uses `PRISM_ENGINE_DIR` if set, otherwise `prism-engines` beside the app when writable
/// (portable/per-user install), falling back to `%LOCALAPPDATA%\Prism\prism-engines`.
pub fn writable_content_dir() -> Option<PathBuf> {
    if let Some(dir) = env::var_os("PRISM_ENGINE_DIR") {
        return Some(PathBuf::from(dir));
    }
    let beside_app = env::current_exe()
        .ok()
        .and_then(|exe| Some(exe.parent()?.join("prism-engines")));
    if let Some(dir) = beside_app.filter(|d| dir_writable(d)) {
        return Some(dir);
    }
    env::var_os("LOCALAPPDATA")
        .map(|dir| PathBuf::from(dir).join("Prism").join("prism-engines"))
}

/// True when the file can plausibly be started: on Windows it must be big enough to be a program and
/// begin with the "MZ" header. Starting a damaged or fake .exe makes Windows pop up an error window
/// ("Unsupported 16-Bit Application"), so such files are never launched.
pub fn looks_runnable(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::io::Read;
        let Ok(mut file) = fs::File::open(path) else {
            return false;
        };
        let big_enough = file.metadata().map(|m| m.len() >= 4096).unwrap_or(false);
        let mut head = [0u8; 2];
        big_enough && file.read_exact(&mut head).is_ok() && &head == b"MZ"
    }
    #[cfg(not(windows))]
    {
        path.is_file()
    }
}

fn binary_candidates(name: &str) -> Vec<PathBuf> {
    #[cfg(windows)]
    let name = format!("{name}.exe");
    #[cfg(windows)]
    let name = name.as_str();
    let path = env::var_os("PATH").unwrap_or_default();
    pack_dir()
        .into_iter()
        .flat_map(|dir| [dir.clone(), dir.join("bin")])
        .chain(env::split_paths(&path))
        .map(|dir| dir.join(name))
        .filter(|candidate| candidate.is_file())
        .collect()
}

pub fn binary(name: &str) -> Option<PathBuf> {
    binary_candidates(name)
        .into_iter()
        .find(|candidate| looks_runnable(candidate))
}

pub fn command(name: &str) -> Result<Command, String> {
    let program = binary(name).ok_or_else(|| {
        if binary_candidates(name).is_empty() {
            format!(
                "{name} is unavailable. Install the local engine or place it in the Prism engine pack."
            )
        } else {
            format!(
                "The {name} engine file on this PC is damaged or incomplete, so Prism did not start it. Reinstall Prism, or check Settings > Check engines."
            )
        }
    })?;
    let mut cmd = Command::new(&program);
    #[cfg(unix)]
    if let Some(dir) = program
        .parent()
        .filter(|dir| pack_dir().is_some_and(|pack| dir.starts_with(pack)))
    {
        let pack = pack_dir().unwrap();
        let mut library_paths = vec![dir.to_owned(), pack.join("lib")];
        let env_key = if cfg!(target_os = "macos") {
            "DYLD_LIBRARY_PATH"
        } else {
            "LD_LIBRARY_PATH"
        };
        if let Some(paths) = env::var_os(env_key) {
            library_paths.extend(env::split_paths(&paths));
        }
        if let Ok(value) = env::join_paths(library_paths) {
            cmd.env(env_key, value);
        }
    }
    if let Some(tessdata) = content_search_dirs()
        .into_iter()
        .map(|pack| pack.join("tessdata"))
        .find(|dir| dir.join("eng.traineddata").is_file())
    {
        cmd.env("TESSDATA_PREFIX", tessdata);
    }
    #[cfg(windows)]
    {
        // Packaged DLLs sit beside each executable, which Windows searches first.
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.stdin(Stdio::null());
    Ok(cmd)
}

fn read_param<'a>(params: &'a Params, key: &str) -> &'a str {
    params.get(key).map(String::as_str).unwrap_or("")
}

fn number(params: &Params, key: &str, min: f64, max: f64) -> Result<f64, String> {
    let n: f64 = read_param(params, key)
        .parse()
        .map_err(|_| format!("Enter a valid {key}."))?;
    if !(min..=max).contains(&n) {
        return Err(format!("{key} must be between {min} and {max}."));
    }
    Ok(n)
}

/// Maps common engine failures to messages a user can act on.
fn friendly_error(log: &str) -> Option<String> {
    let text = log.to_ascii_lowercase();
    let message = if text.contains("invalid password") {
        "The password is incorrect."
    } else if text.contains("not encrypted") {
        "This PDF is not password-protected."
    } else if text.contains("can't find pdf header")
        || text.contains("not a pdf file")
        || text.contains("unable to find trailer")
    {
        "This file is not a readable PDF."
    } else if text.contains("matches no streams")
        || text.contains("does not contain any stream")
        || text.contains("output file does not contain any stream")
    {
        "This file has no audio or video track for this operation."
    } else if text.contains("invalid data found when processing input")
        || text.contains("format not on whitelist")
    {
        "This file is not a supported audio or video format."
    } else if text.contains("pixreadstream")
        || text.contains("unsupported image")
        || text.contains("image file format")
    {
        "This image format can't be read. Use PNG or JPEG."
    } else {
        return None;
    };
    Some(message.into())
}

fn run_with_timeout(cmd: &mut Command, dir: &Path, qpdf: bool, timeout: Duration) -> Result<(), String> {
    let log = dir.join("engine.log");
    let stderr = fs::File::create(&log).map_err(|error| error.to_string())?;
    let mut child = cmd
        .current_dir(dir)
        .stdout(Stdio::null())
        .stderr(Stdio::from(stderr))
        .spawn()
        .map_err(|error| format!("Could not start engine: {error}"))?;
    let status = child.wait_timeout(timeout);
    let exit = match status {
        Ok(Some(exit)) => exit,
        failure => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(failure.err().map_or_else(
                || "The local engine timed out.".into(),
                |e| e.to_string(),
            ));
        }
    };
    if !exit.success() && !(qpdf && exit.code() == Some(3)) {
        let explanation = fs::read_to_string(&log).unwrap_or_default();
        return Err(friendly_error(&explanation).unwrap_or_else(|| {
            let excerpt: String = explanation.trim().chars().take(400).collect();
            if excerpt.is_empty() {
                format!("The local engine stopped unexpectedly ({exit}).")
            } else {
                format!("The local engine could not process this file: {excerpt}")
            }
        }));
    }
    Ok(())
}

fn run(cmd: &mut Command, dir: &Path, qpdf: bool) -> Result<(), String> {
    run_with_timeout(cmd, dir, qpdf, Duration::from_secs(300))
}

fn pdf(tool: &str, params: &Params, dir: &Path) -> Result<&'static str, String> {
    let mut cmd = command("qpdf")?;
    let password = read_param(params, "password");
    if tool != "compress-pdf"
        && (password.is_empty() || password.len() > 127 || password.contains(['\r', '\n', '\0']))
    {
        return Err("Enter a PDF password of 1–127 bytes on one line.".into());
    }
    match tool {
        "compress-pdf" => {
            cmd.args([
                "--object-streams=generate",
                "--recompress-flate",
                "--compression-level=9",
                "input",
                "output.pdf",
            ]);
        }
        "protect-pdf" => {
            let mut random = [0_u8; 32];
            getrandom::fill(&mut random).map_err(|e| e.to_string())?;
            let owner_name: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
            let args = format!("input\n--encrypt\n--user-password={password}\n--owner-password={owner_name}\n--bits=256\n--\noutput.pdf\n");
            fs::write(dir.join("qpdf.args"), args).map_err(|e| e.to_string())?;
            cmd.arg("@qpdf.args");
            run(&mut cmd, dir, true)?;
            return Ok("output.pdf");
        }
        "unlock-pdf" => {
            fs::write(
                dir.join("qpdf.args"),
                format!("--password={password}\n--decrypt\ninput\noutput.pdf\n"),
            )
            .map_err(|e| e.to_string())?;
            cmd.arg("@qpdf.args");
        }
        _ => return Err("Unknown PDF operation.".into()),
    }
    run(&mut cmd, dir, true)?;
    Ok("output.pdf")
}

fn media(tool: &str, params: &Params, input: &Path, dir: &Path) -> Result<String, String> {
    let mut cmd = command("ffmpeg")?;
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-threads",
        "2",
        "-filter_threads",
        "2",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        MEDIA_FORMAT_WHITELIST,
    ]);
    if tool == "trim-media" {
        cmd.args(["-ss", &number(params, "start", 0.0, 86400.0)?.to_string()]);
    }
    if tool == "video-gif" {
        cmd.args(["-t", &number(params, "seconds", 1.0, 15.0)?.to_string()]);
    }
    let input_str = clean_path_str(input);
    cmd.args(["-i", &input_str]);
    if tool == "trim-media" {
        cmd.args([
            "-t",
            &number(params, "duration", 0.01, 86400.0)?.to_string(),
        ]);
    }
    let format = match tool {
        "compress-video" | "mute-video" | "resize-video" => "mp4",
        "video-gif" => "gif",
        "extract-audio" => "mp3",
        "convert-media" | "trim-media" | "speed-media" => read_param(params, "format"),
        _ => return Err("Unknown media operation.".into()),
    };
    let speed = if tool == "speed-media" {
        Some(number(params, "speed", 0.5, 2.0)?)
    } else {
        None
    };
    match format {
        "mp4" => {
            let crf = if tool == "compress-video" {
                number(params, "crf", 18.0, 40.0)?.round()
            } else {
                23.0
            };
            let mut filters = if tool == "resize-video" {
                let height = number(params, "height", 144.0, 2160.0)?.round();
                format!("scale=-2:max(2\\,trunc(min(ih\\,{height})/2)*2)")
            } else {
                "scale=trunc(iw/2)*2:trunc(ih/2)*2".into()
            };
            if let Some(speed) = speed {
                filters.push_str(&format!(",setpts=(PTS-STARTPTS)/{speed}"));
            }
            cmd.args([
                "-map",
                "0:v:0",
                "-vf",
                &filters,
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                &crf.to_string(),
                "-threads",
                "2",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
            ]);
            if tool == "mute-video" {
                cmd.arg("-an");
            } else {
                cmd.args(["-map", "0:a:0?", "-c:a", "aac"]);
            }
        }
        "gif" => {
            let width = number(params, "width", 96.0, 640.0)?.round();
            let filters = format!(
                "[0:v:0]fps=10,scale=max(2\\,trunc(min(iw\\,{width})/2)*2):-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse"
            );
            cmd.args([
                "-filter_complex_threads",
                "2",
                "-filter_complex",
                &filters,
                "-an",
                "-loop",
                "0",
            ]);
        }
        "mp3" | "wav" | "ogg" | "aac" => {
            let encoder = match format {
                "mp3" => "libmp3lame",
                "wav" => "pcm_s16le",
                "ogg" => "libvorbis",
                _ => "aac",
            };
            cmd.args(["-vn", "-map", "0:a:0", "-c:a", encoder]);
        }
        _ => return Err("Choose a supported output format.".into()),
    }
    if let Some(speed) = speed {
        cmd.args(["-af", &format!("atempo={speed}")]);
    }
    let output = format!("output.{format}");
    cmd.arg(&output);
    run_with_timeout(&mut cmd, dir, false, Duration::from_secs(1800))?;
    Ok(output)
}

pub fn process_media_path(
    tool: &str,
    input: &Path,
    params: &Params,
    out_dir: &Path,
) -> Result<PathBuf, String> {
    if !is_media_tool(tool) || tool == "merge-video" {
        return Err("Unknown media operation.".into());
    }
    let output = media(tool, params, input, out_dir)?;
    Ok(out_dir.join(output))
}

pub fn process_in_dir(tool: &str, dir: &Path, params: &Params) -> Result<Vec<u8>, String> {
    let input_path = dir.join("input");
    let output = match tool {
        "compress-pdf" | "protect-pdf" | "unlock-pdf" => pdf(tool, params, dir)?.to_string(),
        "compress-video" | "mute-video" | "extract-audio" | "convert-media" | "trim-media"
        | "resize-video" | "video-gif" | "speed-media" => media(tool, params, &input_path, dir)?,
        "ocr-image" => {
            let mut cmd = command("tesseract")?;
            cmd.env("OMP_THREAD_LIMIT", "2")
                .args(["input", "output", "-l", "eng"]);
            run(&mut cmd, dir, false)?;
            "output.txt".into()
        }
        _ => return Err("Unknown desktop operation.".into()),
    };
    let file = dir.join(output);
    let limit = if is_media_tool(tool) {
        MEDIA_IPC_LIMIT
    } else {
        FILE_LIMIT
    };
    let size = fs::metadata(&file)
        .map_err(|error| error.to_string())?
        .len();
    if size > limit as u64 {
        return Err(if is_media_tool(tool) {
            "This result exceeds the 1 GB transfer limit for dragged files. Choose the input file with the file chooser instead.".into()
        } else {
            "This result exceeds the 150 MB transfer limit.".into()
        });
    }
    fs::read(file).map_err(|error| error.to_string())
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VideoProbe {
    pub width: u32,
    pub height: u32,
    pub duration: f64,
    pub has_audio: bool,
    pub video_codec: String,
    pub pix_fmt: String,
    pub fps: f64,
    pub audio_codec: String,
    pub sample_rate: u32,
    pub channels: String,
}

const MEDIA_FORMAT_WHITELIST: &str = "mov,matroska,webm,avi,mp3,wav,ogg,aac,flac,mpegts,flv";
const CONCAT_FORMAT_WHITELIST: &str =
    "concat,mov,matroska,webm,avi,mp3,wav,ogg,aac,flac,mpegts,flv";

fn split_top_level_commas(input: &str) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut depth_paren = 0usize;
    let mut depth_bracket = 0usize;
    let mut start = 0usize;
    for (idx, ch) in input.char_indices() {
        match ch {
            '(' => depth_paren += 1,
            ')' => depth_paren = depth_paren.saturating_sub(1),
            '[' => depth_bracket += 1,
            ']' => depth_bracket = depth_bracket.saturating_sub(1),
            ',' if depth_paren == 0 && depth_bracket == 0 => {
                parts.push(input[start..idx].trim());
                start = idx + 1;
            }
            _ => {}
        }
    }
    parts.push(input[start..].trim());
    parts
}

fn parse_rate_token(parts: &[&str], suffix: &str) -> Option<f64> {
    parts.iter().find_map(|part| {
        let lower = part.to_ascii_lowercase();
        let trimmed = lower.strip_suffix(suffix)?.trim();
        let value: f64 = trimmed.parse().ok()?;
        (value.is_finite() && value > 0.0).then_some(value)
    })
}

fn parse_hms(raw: &str) -> Option<f64> {
    let mut parts = raw.trim().split(':');
    let hours: f64 = parts.next()?.parse().ok()?;
    let minutes: f64 = parts.next()?.parse().ok()?;
    let seconds: f64 = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    let total = hours * 3600.0 + minutes * 60.0 + seconds;
    if total.is_finite() && total > 0.0 {
        Some(total)
    } else {
        None
    }
}

fn parse_dimensions(line: &str) -> Option<(u32, u32)> {
    let bytes = line.as_bytes();
    for (idx, &ch) in bytes.iter().enumerate() {
        if ch != b'x' {
            continue;
        }
        let mut left = idx;
        while left > 0 && bytes[left - 1].is_ascii_digit() {
            left -= 1;
        }
        let mut right = idx + 1;
        while right < bytes.len() && bytes[right].is_ascii_digit() {
            right += 1;
        }
        let w_len = idx - left;
        let h_len = right - (idx + 1);
        if !(2..=5).contains(&w_len) || !(2..=5).contains(&h_len) {
            continue;
        }
        let left_ok = left == 0 || !bytes[left - 1].is_ascii_alphanumeric();
        let right_ok = right == bytes.len() || !bytes[right].is_ascii_alphanumeric();
        if !left_ok || !right_ok {
            continue;
        }
        let w: u32 = line[left..idx].parse().ok()?;
        let h: u32 = line[idx + 1..right].parse().ok()?;
        if w > 0 && h > 0 {
            return Some((w, h));
        }
    }
    None
}

pub fn parse_probe(stderr: &str, label: &str) -> Result<VideoProbe, String> {
    let mut has_video = false;
    let mut has_audio = false;
    let mut size: Option<(u32, u32)> = None;
    let mut duration: Option<f64> = None;
    let mut video_codec = String::new();
    let mut pix_fmt = String::new();
    let mut fps = 0.0;
    let mut audio_codec = String::new();
    let mut sample_rate = 0u32;
    let mut channels = String::new();

    for line in stderr.lines() {
        if let Some(rest) = line.split("Duration:").nth(1) {
            if let Some(value) = rest.split(',').next() {
                duration = duration.or_else(|| parse_hms(value));
            }
        }
        if line.contains("Stream #") && line.contains("Video:") && !has_video {
            has_video = true;
            size = parse_dimensions(line);
            if let Some(rest) = line.split("Video:").nth(1) {
                let parts = split_top_level_commas(rest);
                if let Some(codec) = parts.first().and_then(|p| p.split_whitespace().next()) {
                    video_codec = codec.to_ascii_lowercase();
                }
                if let Some(raw_pix) = parts.get(1) {
                    let candidate = raw_pix.split('(').next().unwrap_or("").trim();
                    if !candidate.is_empty()
                        && !candidate.chars().next().is_some_and(|c| c.is_ascii_digit())
                        && !candidate.to_ascii_lowercase().contains("kb/s")
                    {
                        pix_fmt = candidate.to_ascii_lowercase();
                    }
                }
                fps = parse_rate_token(&parts, " fps")
                    .or_else(|| parse_rate_token(&parts, " tbr"))
                    .unwrap_or(0.0);
            }
        }
        if line.contains("Stream #") && line.contains("Audio:") && !has_audio {
            has_audio = true;
            if let Some(rest) = line.split("Audio:").nth(1) {
                let parts = split_top_level_commas(rest);
                if let Some(codec) = parts.first().and_then(|p| p.split_whitespace().next()) {
                    audio_codec = codec.to_ascii_lowercase();
                }
                if let Some((hz_idx, hz)) = parts.iter().enumerate().find_map(|(idx, part)| {
                    let lower = part.to_ascii_lowercase();
                    let num: f64 = lower.strip_suffix(" hz")?.trim().parse().ok()?;
                    (num.is_finite() && num > 0.0).then_some((idx, num.round() as u32))
                }) {
                    sample_rate = hz;
                    if let Some(ch) = parts.get(hz_idx + 1) {
                        channels = ch.trim().to_ascii_lowercase();
                    }
                }
            }
        }
    }

    if !has_video {
        if let Some(message) = friendly_error(stderr) {
            return Err(format!("{label}: {message}"));
        }
        if has_audio {
            return Err(format!("{label}: This file has no video track."));
        }
        return Err(format!("{label}: This file is not a readable video."));
    }

    Ok(VideoProbe {
        width: size.map_or(0, |pair| pair.0),
        height: size.map_or(0, |pair| pair.1),
        duration: duration.unwrap_or(0.0),
        has_audio,
        video_codec,
        pix_fmt,
        fps,
        audio_codec,
        sample_rate,
        channels,
    })
}

fn probe_video(dir: &Path, input: &str, label: &str) -> Result<VideoProbe, String> {
    let mut cmd = command("ffmpeg")?;
    cmd.current_dir(dir)
        .args([
            "-hide_banner",
            "-nostdin",
            "-protocol_whitelist",
            "file,pipe",
            "-format_whitelist",
            MEDIA_FORMAT_WHITELIST,
            "-i",
            input,
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let output = cmd
        .output()
        .map_err(|error| format!("Could not start FFmpeg: {error}"))?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    let mut probe = parse_probe(&stderr, label)?;
    if probe.duration <= 0.0 {
        let mut measure = command("ffmpeg")?;
        measure
            .current_dir(dir)
            .args([
                "-hide_banner",
                "-nostdin",
                "-protocol_whitelist",
                "file,pipe",
                "-format_whitelist",
                MEDIA_FORMAT_WHITELIST,
                "-i",
                input,
                "-c",
                "copy",
                "-f",
                "null",
                "-",
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        if let Ok(done) = measure.output() {
            let log = String::from_utf8_lossy(&done.stderr);
            for segment in log.rsplit("time=") {
                if let Some(token) = segment.split_whitespace().next() {
                    if let Some(secs) = parse_hms(token) {
                        probe.duration = secs;
                        break;
                    }
                }
            }
        }
    }
    Ok(probe)
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = *chunk.get(1).unwrap_or(&0) as usize;
        let b2 = *chunk.get(2).unwrap_or(&0) as usize;
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[(n >> 18) & 63] as char);
        out.push(TABLE[(n >> 12) & 63] as char);
        out.push(if chunk.len() > 1 {
            TABLE[(n >> 6) & 63] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[n & 63] as char
        } else {
            '='
        });
    }
    out
}

pub fn probe_video_file(path: &Path) -> Result<(VideoProbe, Option<String>), String> {
    let label = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("clip");
    let clean = clean_path_str(path);
    let cwd = path.parent().unwrap_or_else(|| Path::new("."));
    let probe = probe_video(cwd, &clean, label)?;
    let seek = if probe.duration > 0.4 {
        format!("{:.3}", (probe.duration / 4.0).min(0.5))
    } else {
        "0".into()
    };
    let thumb = command("ffmpeg").ok().and_then(|mut cmd| {
        let out = cmd
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-nostdin",
                "-protocol_whitelist",
                "file,pipe",
                "-format_whitelist",
                MEDIA_FORMAT_WHITELIST,
                "-ss",
                &seek,
                "-i",
                &clean,
                "-frames:v",
                "1",
                "-vf",
                "scale=320:-2",
                "-q:v",
                "6",
                "-f",
                "image2pipe",
                "-vcodec",
                "mjpeg",
                "-",
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output()
            .ok()?;
        (out.status.success() && !out.stdout.is_empty())
            .then(|| format!("data:image/jpeg;base64,{}", encode_base64(&out.stdout)))
    });
    Ok((probe, thumb))
}

fn is_mp4_video_codec(codec: &str) -> bool {
    matches!(codec, "h264" | "hevc" | "h265" | "mpeg4" | "av1" | "vp9")
}

fn is_mp4_audio_codec(codec: &str) -> bool {
    matches!(codec, "aac" | "mp3" | "ac3" | "eac3" | "alac" | "opus" | "flac")
}

pub fn can_stream_copy(probes: &[VideoProbe]) -> bool {
    let Some(first) = probes.first() else {
        return false;
    };
    if probes.len() < 2
        || first.width == 0
        || first.height == 0
        || first.video_codec.is_empty()
        || first.pix_fmt.is_empty()
        || first.fps <= 0.0
        || !is_mp4_video_codec(&first.video_codec)
    {
        return false;
    }
    if first.has_audio
        && (first.audio_codec.is_empty()
            || first.sample_rate == 0
            || first.channels.is_empty()
            || !is_mp4_audio_codec(&first.audio_codec))
    {
        return false;
    }
    probes[1..].iter().all(|clip| {
        clip.width == first.width
            && clip.height == first.height
            && clip.video_codec == first.video_codec
            && clip.pix_fmt == first.pix_fmt
            && clip.fps > 0.0
            && (clip.fps - first.fps).abs() <= 0.01
            && clip.has_audio == first.has_audio
            && (!first.has_audio
                || (clip.audio_codec == first.audio_codec
                    && clip.sample_rate == first.sample_rate
                    && clip.channels == first.channels))
    })
}

pub fn format_concat_list(paths: &[&Path]) -> String {
    let mut list = String::new();
    for path in paths {
        let escaped = clean_path_str(path).replace('\'', "'\\''");
        list.push_str(&format!("file '{escaped}'\n"));
    }
    list
}

pub fn build_merge_filter(probes: &[VideoProbe]) -> (String, bool) {
    let (w, h) = if probes[0].width >= 2 && probes[0].height >= 2 {
        (
            ((probes[0].width / 2) * 2).min(3840),
            ((probes[0].height / 2) * 2).min(2160),
        )
    } else {
        (1280, 720)
    };
    let any_audio = probes.iter().any(|clip| clip.has_audio);
    let mut parts = Vec::with_capacity(probes.len() * 2 + 1);
    let mut concat_inputs = String::new();

    for (index, clip) in probes.iter().enumerate() {
        parts.push(format!(
            "[{index}:v:0]setpts=PTS-STARTPTS,scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30,format=yuv420p[v{index}]"
        ));
        concat_inputs.push_str(&format!("[v{index}]"));
        if any_audio {
            if clip.has_audio {
                parts.push(format!(
                    "[{index}:a:0]asetpts=PTS-STARTPTS,aresample=48000:async=1,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a{index}]"
                ));
            } else {
                let dur = clip.duration.max(0.04);
                parts.push(format!(
                    "anullsrc=channel_layout=stereo:sample_rate=48000:d={dur:.3}[a{index}]"
                ));
            }
            concat_inputs.push_str(&format!("[a{index}]"));
        }
    }

    let tail = if any_audio {
        format!("{concat_inputs}concat=n={}:v=1:a=1[v][a]", probes.len())
    } else {
        format!("{concat_inputs}concat=n={}:v=1:a=0[v]", probes.len())
    };
    parts.push(tail);
    (parts.join(";"), any_audio)
}

pub struct MergeOutput {
    pub path: PathBuf,
    pub reencoded: bool,
}

fn merge_video_inputs(inputs: &[(String, PathBuf)], out_dir: &Path) -> Result<MergeOutput, String> {
    if inputs.len() < 2 {
        return Err("Choose at least two videos to merge.".into());
    }
    let mut probes = Vec::with_capacity(inputs.len());
    for (label, input_path) in inputs {
        let clean = clean_path_str(input_path);
        probes.push(probe_video(out_dir, &clean, label)?);
    }

    let out_file = out_dir.join("output.mp4");
    if can_stream_copy(&probes) {
        let path_refs: Vec<&Path> = inputs.iter().map(|(_, p)| p.as_path()).collect();
        let list = format_concat_list(&path_refs);
        fs::write(out_dir.join("list.txt"), list).map_err(|error| error.to_string())?;
        let mut cmd = command("ffmpeg")?;
        cmd.args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-y",
            "-protocol_whitelist",
            "file,pipe",
            "-format_whitelist",
            CONCAT_FORMAT_WHITELIST,
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            "list.txt",
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            "output.mp4",
        ]);
        run_with_timeout(&mut cmd, out_dir, false, Duration::from_secs(1800))?;
        return Ok(MergeOutput {
            path: out_file,
            reencoded: false,
        });
    }

    let (filter, any_audio) = build_merge_filter(&probes);
    let mut cmd = command("ffmpeg")?;
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-threads",
        "2",
        "-filter_threads",
        "2",
        "-filter_complex_threads",
        "2",
    ]);
    for (_, input_path) in inputs {
        cmd.args([
            "-protocol_whitelist",
            "file,pipe",
            "-format_whitelist",
            MEDIA_FORMAT_WHITELIST,
            "-i",
            &clean_path_str(input_path),
        ]);
    }
    cmd.args([
        "-filter_complex",
        &filter,
        "-map",
        "[v]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
    ]);
    if any_audio {
        cmd.args(["-map", "[a]", "-c:a", "aac"]);
    } else {
        cmd.arg("-an");
    }
    cmd.arg("output.mp4");
    run_with_timeout(&mut cmd, out_dir, false, Duration::from_secs(1800))?;
    Ok(MergeOutput {
        path: out_file,
        reencoded: true,
    })
}

pub fn merge_video_paths(paths: &[PathBuf], out_dir: &Path) -> Result<MergeOutput, String> {
    let inputs: Vec<(String, PathBuf)> = paths
        .iter()
        .enumerate()
        .map(|(idx, p)| {
            let label = p
                .file_name()
                .and_then(|n| n.to_str())
                .filter(|s| !s.trim().is_empty())
                .map(str::to_owned)
                .unwrap_or_else(|| format!("Clip {}", idx + 1));
            (label, p.clone())
        })
        .collect();
    merge_video_inputs(&inputs, out_dir)
}

pub fn merge_videos_in_dir(
    inputs: &[(String, PathBuf)],
    dir: &Path,
) -> Result<(Vec<u8>, bool), String> {
    let result = merge_video_inputs(inputs, dir)?;
    let size = fs::metadata(&result.path)
        .map_err(|error| error.to_string())?
        .len();
    if size > MEDIA_IPC_LIMIT as u64 {
        return Err("This merged video exceeds the 1 GB transfer limit for dragged files. Choose the clips with the file chooser instead.".into());
    }
    let bytes = fs::read(&result.path).map_err(|error| error.to_string())?;
    Ok((bytes, result.reencoded))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn probe(
        size: (u32, u32),
        duration: f64,
        video: (&str, &str, f64),
        audio: Option<(&str, u32, &str)>,
    ) -> VideoProbe {
        VideoProbe {
            width: size.0,
            height: size.1,
            duration,
            has_audio: audio.is_some(),
            video_codec: video.0.into(),
            pix_fmt: video.1.into(),
            fps: video.2,
            audio_codec: audio.map_or("", |a| a.0).into(),
            sample_rate: audio.map_or(0, |a| a.1),
            channels: audio.map_or("", |a| a.2).into(),
        }
    }

    #[test]
    fn parses_video_and_audio_probe() {
        let log = "\
Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'input_0':
  Duration: 00:00:10.50, start: 0.000000, bitrate: 3255 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1280x720 [SAR 1:1 DAR 16:9], 30 fps, 30 tbr
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, mono, fltp, 127 kb/s";
        let parsed = parse_probe(log, "clip.mp4").unwrap();
        assert_eq!(
            parsed,
            probe((1280, 720), 10.5, ("h264", "yuv420p", 30.0), Some(("aac", 48000, "mono")))
        );
    }

    #[test]
    fn rejects_audio_only_and_corrupt_inputs_with_clear_messages() {
        let audio_only = "\
  Duration: 00:00:03.00, start: 0.000000
  Stream #0:0: Audio: mp3, 44100 Hz, stereo";
        assert_eq!(
            parse_probe(audio_only, "song.mp3").unwrap_err(),
            "song.mp3: This file has no video track."
        );
        let corrupt = "input_0: Invalid data found when processing input";
        assert_eq!(
            parse_probe(corrupt, "bad.mp4").unwrap_err(),
            "bad.mp4: This file is not a supported audio or video format."
        );
    }

    #[test]
    fn stream_copy_compatibility_requires_matching_video_and_audio_streams() {
        let base = probe((1280, 720), 5.0, ("h264", "yuv420p", 30.0), Some(("aac", 48000, "stereo")));
        assert!(can_stream_copy(&[base.clone(), base.clone()]));
        assert!(!can_stream_copy(&[
            base.clone(),
            probe((1920, 1080), 5.0, ("h264", "yuv420p", 30.0), Some(("aac", 48000, "stereo")))
        ]));
        assert!(!can_stream_copy(&[
            base.clone(),
            probe((1280, 720), 5.0, ("hevc", "yuv420p", 30.0), Some(("aac", 48000, "stereo")))
        ]));
        assert!(!can_stream_copy(&[
            base.clone(),
            probe((1280, 720), 5.0, ("h264", "yuv422p", 30.0), Some(("aac", 48000, "stereo")))
        ]));
        assert!(!can_stream_copy(&[
            base.clone(),
            probe((1280, 720), 5.0, ("h264", "yuv420p", 24.0), Some(("aac", 48000, "stereo")))
        ]));
        assert!(!can_stream_copy(&[
            base.clone(),
            probe((1280, 720), 5.0, ("h264", "yuv420p", 30.0), Some(("mp3", 48000, "stereo")))
        ]));
        assert!(!can_stream_copy(&[
            base.clone(),
            probe((1280, 720), 5.0, ("h264", "yuv420p", 30.0), Some(("aac", 44100, "stereo")))
        ]));
        assert!(!can_stream_copy(&[
            base.clone(),
            probe((1280, 720), 5.0, ("h264", "yuv420p", 30.0), Some(("aac", 48000, "mono")))
        ]));
        assert!(!can_stream_copy(&[
            base,
            probe((1280, 720), 5.0, ("h264", "yuv420p", 30.0), None)
        ]));
        let silent = probe((1280, 720), 5.0, ("h264", "yuv420p", 30.0), None);
        assert!(can_stream_copy(&[silent.clone(), silent]));
    }

    #[test]
    fn concat_list_escapes_single_quotes_and_strips_unc_prefix() {
        let a = Path::new(r"\\?\C:\Users\Arjun\Videos\clip's 1.mp4");
        let b = Path::new(r"C:\Users\Arjun\Videos\clip #2.mp4");
        assert_eq!(
            format_concat_list(&[a, b]),
            "file 'C:\\Users\\Arjun\\Videos\\clip'\\''s 1.mp4'\nfile 'C:\\Users\\Arjun\\Videos\\clip #2.mp4'\n"
        );
    }

    #[test]
    fn builds_concat_filter_with_anullsrc_for_mixed_audio_clips() {
        let (filter, any_audio) = build_merge_filter(&[
            probe((641, 360), 1.5, ("h264", "yuv420p", 24.0), None),
            probe((1920, 1080), 2.0, ("h264", "yuv420p", 30.0), Some(("aac", 48000, "stereo"))),
        ]);
        assert!(any_audio);
        assert!(filter.contains("scale=640:360:force_original_aspect_ratio=decrease:force_divisible_by=2"));
        assert!(filter.contains("anullsrc=channel_layout=stereo:sample_rate=48000:d=1.500[a0]"));
        assert!(filter.contains("[1:a:0]asetpts=PTS-STARTPTS,aresample=48000:async=1"));
        assert!(filter.ends_with("[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]"));
    }

    #[test]
    fn builds_video_only_concat_filter_when_no_clip_has_audio() {
        let (filter, any_audio) = build_merge_filter(&[
            probe((320, 240), 1.0, ("h264", "yuv420p", 24.0), None),
            probe((640, 480), 2.0, ("h264", "yuv420p", 30.0), None),
        ]);
        assert!(!any_audio);
        assert!(!filter.contains("anullsrc"));
        assert!(filter.ends_with("[v0][v1]concat=n=2:v=1:a=0[v]"));
    }
}
