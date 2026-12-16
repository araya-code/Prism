#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod engines;
mod local;

use serde::Serialize;
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};

static ACTIVE: Mutex<()> = Mutex::new(());

async fn run_job<T: Send + 'static>(
    job: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _permit = ACTIVE
            .try_lock()
            .map_err(|_| "Prism is already working on a job. Wait for it to finish.")?;
        job()
    })
    .await
    .map_err(|error| error.to_string())?
}

#[derive(Serialize)]
struct EngineStatus {
    qpdf: bool,
    ffmpeg: bool,
    tesseract: bool,
    kiwix: bool,
    ollama: bool,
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
    if body.is_empty() || body.len() > engines::FILE_LIMIT {
        return Err("Engine inputs must be nonempty and at most 150 MB.".into());
    }
    let bytes = body.to_vec();
    run_job(move || engines::process(&tool, &bytes, &params))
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

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            engine_status,
            process_file,
            local_chat,
            search_archive
        ])
        .run(tauri::generate_context!())
        .expect("Prism desktop failed to start");
}
