use crate::engines::{binary, command, pack_dir};
use reqwest::{
    blocking::{Client, Response},
    redirect::Policy,
    Url,
};
use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    io::Read,
    net::TcpListener,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    thread,
    time::{Duration, Instant},
};

#[derive(Deserialize, Serialize)]
pub struct Message {
    role: String,
    content: String,
}

fn client(seconds: u64) -> Result<Client, String> {
    Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_millis(500))
        .timeout(Duration::from_secs(seconds))
        .build()
        .map_err(|error| error.to_string())
}

fn read(response: Response, max: usize) -> Result<String, String> {
    let mut bytes = Vec::new();
    response
        .error_for_status()
        .map_err(|error| error.to_string())?
        .take((max + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    if bytes.len() > max {
        return Err("The local response exceeds the size limit.".into());
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

fn local_gguf() -> Option<PathBuf> {
    std::env::var_os("PRISM_MODEL_PATH")
        .map(PathBuf::from)
        .or_else(|| Some(pack_dir()?.join("models/prism-qwen.gguf")))
        .filter(|path| path.is_file())
}

pub fn has_local_model() -> bool {
    (binary("llama-server").is_some() && local_gguf().is_some())
        || client(1)
            .ok()
            .and_then(|client| client.get("http://127.0.0.1:11434/api/tags").send().ok())
            .is_some_and(|response| response.status().is_success())
}

struct Service(Child);

impl Drop for Service {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn port() -> Result<u16, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|error| error.to_string())?;
    Ok(listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port())
}

fn start(mut command: Command, check: &str, timeout: u64) -> Result<Service, String> {
    let log = tempfile::tempfile().map_err(|error| error.to_string())?;
    let stderr = log.try_clone().map_err(|error| error.to_string())?;
    let child = command
        .stdout(Stdio::null())
        .stderr(Stdio::from(stderr))
        .spawn()
        .map_err(|error| format!("Could not start local engine: {error}"))?;
    let mut service = Service(child);
    let client = client(1)?;
    let deadline = Instant::now() + Duration::from_secs(timeout);
    let mut log = std::io::BufReader::new(log);
    use std::io::{Seek, SeekFrom};
    while Instant::now() < deadline {
        if let Some(status) = service.0.try_wait().map_err(|error| error.to_string())? {
            let mut message = String::new();
            let _ = log.seek(SeekFrom::Start(0));
            let _ = log.take(4096).read_to_string(&mut message);
            let detail = message.lines().last().unwrap_or_default();
            return Err(format!("Local engine exited with {status}. {detail}"));
        }
        if client
            .get(check)
            .send()
            .is_ok_and(|response| response.status().is_success())
        {
            return Ok(service);
        }
        thread::sleep(Duration::from_millis(100));
    }
    Err("The local engine did not start before the timeout.".into())
}

pub fn chat(model: String, messages: Vec<Message>) -> Result<String, String> {
    if messages.is_empty()
        || messages.len() > 16
        || messages
            .iter()
            .map(|message| message.content.len())
            .sum::<usize>()
            > 25_000
        || messages
            .iter()
            .any(|message| !matches!(message.role.as_str(), "system" | "assistant" | "user"))
    {
        return Err("Keep the local AI prompt under 25 KB and 16 messages.".into());
    }
    let client = client(175)?;
    let answer = if model == "prism-local" {
        let gguf = local_gguf().ok_or("The Prism model pack is missing. Add prism-qwen.gguf to the engine pack or select an installed Ollama model.")?;
        let port = port()?.to_string();
        let base = format!("http://127.0.0.1:{port}");
        let threads = thread::available_parallelism()
            .map(|n| n.get().saturating_sub(1).clamp(1, 4))
            .unwrap_or(2);
        let mut cmd = command("llama-server")?;
        cmd.arg("--model").arg(gguf).args([
            "--host",
            "127.0.0.1",
            "--port",
            &port,
            "-c",
            "4096",
            "-t",
            &threads.to_string(),
            "-ngl",
            "0",
            "--parallel",
            "1",
        ]);
        let _server = start(cmd, &format!("{base}/health"), 40)?;
        let response = client
            .post(format!("{base}/v1/chat/completions"))
            .json(&json!({
                "messages": messages, "max_tokens": 480, "temperature": 0.2, "stream": false,
            }))
            .send()
            .map_err(|error| error.to_string())?;
        let body: Value = serde_json::from_str(&read(response, 256 * 1024)?)
            .map_err(|error| error.to_string())?;
        body.pointer("/choices/0/message/content")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    } else {
        let base = "http://127.0.0.1:11434";
        if model.is_empty()
            || model.len() > 100
            || !model
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "._:-/".contains(c))
            || model.to_ascii_lowercase().contains("cloud")
        {
            return Err("Choose a local Ollama model tag.".into());
        }
        let response = client
            .get(format!("{base}/api/tags"))
            .timeout(Duration::from_secs(3))
            .send()
            .map_err(|_| {
                "Ollama is unavailable. Open the local runtime or choose the Prism model pack."
            })?;
        let tags: Value = serde_json::from_str(&read(response, 256 * 1024)?)
            .map_err(|error| error.to_string())?;
        let local = tags["models"].as_array().is_some_and(|tags| {
            tags.iter().any(|tag| {
                let name = tag["name"].as_str().unwrap_or_default();
                (name == model || name == format!("{model}:latest"))
                    && tag["remote_host"].as_str().unwrap_or_default().is_empty()
                    && tag["remote_model"].as_str().unwrap_or_default().is_empty()
            })
        });
        if !local {
            return Err(format!(
                "The Ollama model {model} is not installed locally."
            ));
        }
        let response = client.post(format!("{base}/api/chat")).json(&json!({
            "model": model, "messages": messages, "stream": false, "keep_alive": 0,
            "think": false, "options": { "num_ctx": 4096, "num_predict": 480, "temperature": 0.2, "num_gpu": 0 },
        })).send().map_err(|error| error.to_string())?;
        let body: Value = serde_json::from_str(&read(response, 256 * 1024)?)
            .map_err(|error| error.to_string())?;
        body.pointer("/message/content")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    if answer.trim().is_empty() {
        Err("The local model returned an empty answer.".into())
    } else {
        Ok(answer)
    }
}

#[derive(Serialize)]
pub struct KiwixHit {
    title: String,
    text: String,
}

fn normalized(text: impl Iterator<Item = impl AsRef<str>>, limit: usize) -> String {
    text.flat_map(|part| {
        part.as_ref()
            .split_whitespace()
            .map(str::to_owned)
            .collect::<Vec<_>>()
    })
    .collect::<Vec<_>>()
    .join(" ")
    .chars()
    .take(limit)
    .collect()
}

pub fn search_archive(archive: String, query: String) -> Result<Vec<KiwixHit>, String> {
    let archive = Path::new(&archive)
        .canonicalize()
        .map_err(|_| "The selected ZIM file is unavailable.")?;
    if !archive.is_file()
        || archive
            .extension()
            .and_then(|ext| ext.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref()
            != Some("zim")
    {
        return Err("Choose a .zim archive.".into());
    }
    let query = query.trim();
    if query.is_empty() || query.chars().count() > 160 {
        return Err("Enter a short article title or search phrase.".into());
    }
    let port = port()?.to_string();
    let base = format!("http://127.0.0.1:{port}");
    let origin = Url::parse(&base).map_err(|error| error.to_string())?;
    let mut cmd = command("kiwix-serve")?;
    cmd.args([
        "--address",
        "127.0.0.1",
        "--port",
        &port,
        "--threads",
        "2",
        "--blockexternal",
    ])
    .arg(archive);
    let _server = start(cmd, &format!("{base}/"), 15)?;
    let client = client(10)?;
    let response = client
        .get(format!("{base}/search"))
        .query(&[("pattern", query), ("pageLength", "4")])
        .send()
        .map_err(|error| error.to_string())?;
    let results = Html::parse_document(&read(response, 1024 * 1024)?);
    let links = Selector::parse("a[href]").expect("constant selector");
    let paragraphs =
        Selector::parse("div.mw-parser-output p, main p, article p, section p, body p")
            .expect("constant selector");
    let mut seen = std::collections::HashSet::new();
    let mut hits = Vec::new();
    for link in results.select(&links) {
        let Some(href) = link.value().attr("href") else {
            continue;
        };
        let Ok(article) = origin.join(href) else {
            continue;
        };
        if article.origin() != origin.origin()
            || !article.path().starts_with("/content/")
            || !seen.insert(article.path().to_owned())
        {
            continue;
        }
        let title = normalized(link.text(), 160);
        if title.is_empty() {
            continue;
        }
        let Ok(response) = client.get(article).send() else {
            continue;
        };
        let Ok(article) = read(response, 4 * 1024 * 1024) else {
            continue;
        };
        let article = Html::parse_document(&article);
        let text = normalized(
            article.select(&paragraphs).flat_map(|node| node.text()),
            1500,
        );
        if !text.is_empty() {
            hits.push(KiwixHit { title, text });
        }
        if hits.len() == 3 {
            break;
        }
    }
    Ok(hits)
}
