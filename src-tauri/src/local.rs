use crate::engines::{binary, command, content_search_dirs};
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

/// Built-in model tiers: (id, label, file in prism-engines/models).
pub const MODEL_TIERS: [(&str, &str, &str); 3] = [
    (
        "prism-quality",
        "Quality (Qwen2.5 3B)",
        "prism-qwen-3b.gguf",
    ),
    (
        "prism-balanced",
        "Balanced (Qwen2.5 1.5B)",
        "prism-qwen-1.5b.gguf",
    ),
    ("prism-lite", "Lite (Qwen2.5 0.5B)", "prism-qwen.gguf"),
];

fn tier_path(file: &str) -> Option<PathBuf> {
    content_search_dirs()
        .into_iter()
        .map(|dir| dir.join("models").join(file))
        .find(|path| path.is_file())
}

/// Resolves a built-in model id to its GGUF file. `prism-local` picks Balanced, then Lite,
/// then Quality, whichever is installed: Balanced answers well and stays quick on an i3.
fn local_gguf(model: &str) -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("PRISM_MODEL_PATH").map(PathBuf::from) {
        return Some(path).filter(|path| path.is_file());
    }
    let file = |id: &str| {
        MODEL_TIERS
            .iter()
            .find(|(tier, _, _)| *tier == id)
            .map(|(_, _, file)| *file)
    };
    match model {
        "prism-local" => ["prism-balanced", "prism-lite", "prism-quality"]
            .into_iter()
            .find_map(|id| tier_path(file(id)?)),
        id => tier_path(file(id)?),
    }
}

/// Starts (or reuses) the server for a built-in model. In auto mode a model that fails to load
/// (for example a damaged copy) falls back to the next installed tier instead of failing.
fn start_builtin(model: &str) -> Result<String, String> {
    if model != "prism-local" || std::env::var_os("PRISM_MODEL_PATH").is_some() {
        let gguf = local_gguf(model).ok_or(
            "That Prism AI model is not installed. Choose another model in Settings, or add the model pack.",
        )?;
        return warm_model(&gguf);
    }
    let mut last_error =
        String::from("No AI model is installed yet. Install an AI model in Settings > Content & models.");
    for id in ["prism-balanced", "prism-lite", "prism-quality"] {
        let Some(gguf) = local_gguf(id) else { continue };
        match warm_model(&gguf) {
            Ok(base) => return Ok(base),
            Err(error) => last_error = error,
        }
    }
    Err(last_error)
}

pub fn is_builtin_model(model: &str) -> bool {
    model == "prism-local" || MODEL_TIERS.iter().any(|(id, _, _)| *id == model)
}

#[derive(Serialize)]
pub struct ModelTier {
    id: &'static str,
    label: &'static str,
    installed: bool,
}

pub fn list_models() -> Vec<ModelTier> {
    MODEL_TIERS
        .iter()
        .map(|(id, label, file)| ModelTier {
            id,
            label,
            installed: tier_path(file).is_some(),
        })
        .collect()
}

pub fn has_local_model() -> bool {
    (binary("llama-server").is_some() && local_gguf("prism-local").is_some())
        || client(1)
            .ok()
            .and_then(|client| client.get("http://127.0.0.1:11434/api/tags").send().ok())
            .is_some_and(|response| response.status().is_success())
}

struct Service(Child);

/// The local model server stays loaded between questions (loading it can take several seconds on
/// an i3 or from a DVD) and is shut down after five idle minutes to give the RAM back.
struct WarmModel {
    _service: Service,
    gguf: PathBuf,
    base: String,
    last_used: Instant,
}
static WARM_MODEL: std::sync::Mutex<Option<WarmModel>> = std::sync::Mutex::new(None);
static REAPER: std::sync::Once = std::sync::Once::new();
const MODEL_IDLE: Duration = Duration::from_secs(300);

fn warm_model(gguf: &Path) -> Result<String, String> {
    let mut slot = WARM_MODEL
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(warm) = slot.as_mut().filter(|warm| warm.gguf == gguf) {
        let alive = client(2)
            .ok()
            .and_then(|client| client.get(format!("{}/health", warm.base)).send().ok())
            .is_some_and(|response| response.status().is_success());
        if alive {
            warm.last_used = Instant::now();
            return Ok(warm.base.clone());
        }
    }
    *slot = None;
    let port = port()?.to_string();
    let base = format!("http://127.0.0.1:{port}");
    // Leave CPU for the interface: physical cores minus one, at most 4 (an i3/i5 has 4 cores).
    let threads = thread::available_parallelism()
        .map(|n| (n.get() / 2).saturating_sub(1).clamp(1, 4))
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
    let service = start(cmd, &format!("{base}/health"), 90)?;
    *slot = Some(WarmModel {
        _service: service,
        gguf: gguf.to_path_buf(),
        base: base.clone(),
        last_used: Instant::now(),
    });
    REAPER.call_once(|| {
        thread::spawn(|| loop {
            thread::sleep(Duration::from_secs(30));
            let mut slot = WARM_MODEL
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if slot
                .as_ref()
                .is_some_and(|warm| warm.last_used.elapsed() > MODEL_IDLE)
            {
                *slot = None;
            }
        });
    });
    Ok(base)
}

/// Stops background engines; called when the app exits.
pub fn shutdown() {
    *WARM_MODEL
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
}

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
    let answer = if is_builtin_model(&model) {
        let base = start_builtin(&model)?;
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
    /// Friendly name of the library the article came from.
    library: String,
}

/// Visible text of an element, skipping inline `<style>`/`<script>` blocks and citation markers
/// such as `[1]`, which Wikipedia archives embed inside paragraphs.
fn visible_text(element: scraper::ElementRef<'_>) -> Vec<String> {
    element
        .descendants()
        .filter_map(|node| {
            let text = node.value().as_text()?;
            let hidden = node.ancestors().any(|ancestor| {
                ancestor.value().as_element().is_some_and(|el| {
                    matches!(el.name(), "style" | "script" | "noscript" | "sup" | "math")
                })
            });
            (!hidden).then(|| text.to_string())
        })
        .collect()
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

#[derive(Serialize)]
pub struct Library {
    path: String,
    title: String,
    subject: String,
    size_mb: u64,
}

/// Friendly title and subject group for a ZIM file, from its file name.
fn library_title(path: &Path) -> (String, String) {
    let stem = path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let known: &[(&str, &str, &str)] = &[
        (
            "wikipedia_en_computer",
            "Computer Science",
            "Computer Science",
        ),
        (
            "cs.stackexchange",
            "Computer Science Q&A",
            "Computer Science",
        ),
        ("freecodecamp", "freeCodeCamp", "Programming"),
        (
            "wikipedia_en_mathematics",
            "Mathematics",
            "Mathematics & Physics",
        ),
        (
            "math.stackexchange",
            "Mathematics Q&A",
            "Mathematics & Physics",
        ),
        ("wikipedia_en_physics", "Physics", "Mathematics & Physics"),
        ("wikibooks_en", "Wikibooks (textbooks)", "General"),
        ("wikipedia_en_simple", "Simple English Wikipedia", "General"),
    ];
    if let Some((_, title, subject)) = known.iter().find(|(prefix, _, _)| stem.starts_with(prefix))
    {
        return ((*title).into(), (*subject).into());
    }
    if let Some(rest) = stem.strip_prefix("devdocs_en_") {
        let name = rest.split('_').next().unwrap_or(rest);
        let pretty = match name {
            "cpp" => "C++".to_string(),
            "c" => "C".to_string(),
            "javascript" => "JavaScript".to_string(),
            "openjdk" | "java" => "Java".to_string(),
            "postgresql" => "PostgreSQL".to_string(),
            other => {
                let mut chars = other.chars();
                chars
                    .next()
                    .map(|first| first.to_uppercase().collect::<String>() + chars.as_str())
                    .unwrap_or_default()
            }
        };
        return (format!("{pretty} reference"), "Programming".into());
    }
    if let Some(found) = path
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(crate::content::topic_library_title)
    {
        return found;
    }
    let words: Vec<&str> = stem
        .split(['_', '.', '-'])
        .filter(|part| !part.is_empty() && !part.chars().all(|c| c.is_ascii_digit()))
        .collect();
    (words.join(" "), "Other".into())
}

/// True when a file is a complete ZIM archive: right magic number, and a size that matches the
/// checksum position in its header. A partial download or damaged file would make kiwix-serve
/// refuse to start and break every library search, so such files are skipped.
pub(crate) fn zim_complete(path: &Path) -> bool {
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut header = [0_u8; 80];
    if file.read_exact(&mut header).is_err() || header[0..4] != [0x5A, 0x49, 0x4D, 0x04] {
        return false;
    }
    let checksum_pos = u64::from_le_bytes(header[72..80].try_into().unwrap_or_default());
    std::fs::metadata(path).is_ok_and(|meta| meta.len() == checksum_pos + 16)
}

/// Lists the ZIM libraries in the engine pack's zim folder.
pub fn list_libraries() -> Vec<Library> {
    let mut seen_names = std::collections::HashSet::new();
    let mut libraries: Vec<Library> = Vec::new();
    for dir in content_search_dirs()
        .into_iter()
        .map(|pack| pack.join("zim"))
    {
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for path in entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| {
                path.extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("zim"))
            })
            .filter(|path| zim_complete(path))
        {
            let Some(name) = path
                .file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.to_ascii_lowercase())
            else {
                continue;
            };
            if !seen_names.insert(name) {
                continue;
            }
            let (title, subject) = library_title(&path);
            let size_mb = std::fs::metadata(&path)
                .map(|meta| meta.len() / (1024 * 1024))
                .unwrap_or(0);
            libraries.push(Library {
                path: path.to_string_lossy().into_owned(),
                title,
                subject,
                size_mb,
            });
        }
    }
    libraries.sort_by(|a, b| (&a.subject, &a.title).cmp(&(&b.subject, &b.title)));
    libraries
}

/// Validates a ZIM path and returns it canonicalized.
fn zim_path(archive: &str) -> Result<PathBuf, String> {
    let path = Path::new(archive)
        .canonicalize()
        .map_err(|_| format!("The library file is unavailable: {archive}"))?;
    let is_zim = path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("zim"));
    if !path.is_file() || !is_zim {
        return Err("Choose a .zim archive.".into());
    }
    if !zim_complete(&path) {
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or(archive);
        return Err(format!(
            "The library {name} is incomplete or damaged. Copy it again."
        ));
    }
    Ok(path)
}

pub fn search_archive(archive: String, query: String) -> Result<Vec<KiwixHit>, String> {
    search_libraries(vec![archive], query)
}

/// Searches several libraries with ONE kiwix-serve process (cheap on 4-core, 8 GB PCs),
/// takes result links round-robin across libraries, and fetches at most 9 articles.
pub fn search_libraries(archives: Vec<String>, query: String) -> Result<Vec<KiwixHit>, String> {
    if archives.is_empty() {
        return Err("Choose at least one library.".into());
    }
    if archives.len() > 40 {
        return Err("Choose up to 40 libraries per search.".into());
    }
    let query = query.trim();
    if query.is_empty() || query.chars().count() > 160 {
        return Err("Enter a short article title or search phrase.".into());
    }
    let mut books: Vec<(String, String)> = Vec::new(); // (kiwix book name = file stem, friendly title)
    let mut paths = Vec::new();
    let mut first_error = None;
    for archive in &archives {
        // Skip a damaged library instead of failing the whole search.
        let path = match zim_path(archive) {
            Ok(path) => path,
            Err(error) => {
                first_error.get_or_insert(error);
                continue;
            }
        };
        let stem = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or_default()
            .to_string();
        if books.iter().any(|(name, _)| *name == stem) {
            continue;
        }
        books.push((stem, library_title(&path).0));
        paths.push(path);
    }
    if paths.is_empty() {
        return Err(first_error.unwrap_or_else(|| "Choose at least one library.".into()));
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
    .args(&paths);
    let _server = start(cmd, &format!("{base}/"), 30)?;
    let client = client(15)?;
    let links = Selector::parse("a[href]").expect("constant selector");
    // 1. Ask every library for its best matches (search pages are small and fast).
    let mut per_book: Vec<Vec<(Url, String, String)>> = Vec::new();
    for (name, title) in &books {
        let Ok(response) = client
            .get(format!("{base}/search"))
            .query(&[
                ("books.name", name.as_str()),
                ("pattern", query),
                ("pageLength", "3"),
            ])
            .send()
        else {
            continue;
        };
        if !response.status().is_success() {
            continue;
        }
        let Ok(page) = read(response, 1024 * 1024) else {
            continue;
        };
        let page = Html::parse_document(&page);
        let mut found = Vec::new();
        for link in page.select(&links) {
            let Some(href) = link.value().attr("href") else {
                continue;
            };
            let Ok(article) = origin.join(href) else {
                continue;
            };
            if article.origin() != origin.origin() || !article.path().starts_with("/content/") {
                continue;
            }
            let heading = normalized(link.text(), 160);
            if !heading.is_empty()
                && !found
                    .iter()
                    .any(|(url, _, _): &(Url, String, String)| url.path() == article.path())
            {
                found.push((article, heading, title.clone()));
            }
        }
        per_book.push(found);
    }
    // 2. Fetch articles round-robin across libraries until 9 readable ones are found.
    let paragraphs =
        Selector::parse("div.mw-parser-output p, main p, article p, section p, body p")
            .expect("constant selector");
    let body = Selector::parse("body").expect("constant selector");
    let mut hits = Vec::new();
    let rounds = per_book.iter().map(Vec::len).max().unwrap_or(0);
    'outer: for round in 0..rounds {
        for found in &per_book {
            let Some((article, title, library)) = found.get(round) else {
                continue;
            };
            let Ok(response) = client.get(article.clone()).send() else {
                continue;
            };
            let Ok(html) = read(response, 4 * 1024 * 1024) else {
                continue;
            };
            let html = Html::parse_document(&html);
            let mut text = normalized(html.select(&paragraphs).flat_map(visible_text), 1500);
            if text.chars().count() < 80 {
                // Q&A and documentation archives often keep text outside <p>.
                if let Some(node) = html.select(&body).next() {
                    text = normalized(visible_text(node).into_iter(), 1500);
                }
            }
            if !text.is_empty() {
                hits.push(KiwixHit {
                    title: title.clone(),
                    text,
                    library: library.clone(),
                });
                if hits.len() >= 9 {
                    break 'outer;
                }
            }
        }
    }
    Ok(hits)
}

#[cfg(test)]
mod library_tests {
    use super::*;

    #[test]
    fn detects_incomplete_zim() {
        let dir = tempfile::tempdir().unwrap();
        let mut header = vec![0_u8; 200];
        header[0..4].copy_from_slice(&[0x5A, 0x49, 0x4D, 0x04]);
        header[72..80].copy_from_slice(&184_u64.to_le_bytes()); // complete size = 184 + 16 = 200
        let complete = dir.path().join("good.zim");
        std::fs::write(&complete, &header).unwrap();
        assert!(zim_complete(&complete));
        let partial = dir.path().join("partial.zim");
        std::fs::write(&partial, &header[..120]).unwrap();
        assert!(!zim_complete(&partial));
        let fake = dir.path().join("fake.zim");
        std::fs::write(&fake, b"not a zim archive at all, just some text padding").unwrap();
        assert!(!zim_complete(&fake));
    }

    #[test]
    fn names_known_libraries() {
        let title = |name: &str| library_title(Path::new(name));
        assert_eq!(
            title("wikipedia_en_computer_maxi_2026-09.zim"),
            ("Computer Science".into(), "Computer Science".into())
        );
        assert_eq!(
            title("cs.stackexchange.com_en_all_2026-10.zim").1,
            "Computer Science"
        );
        assert_eq!(
            title("devdocs_en_cpp_2026-10.zim"),
            ("C++ reference".into(), "Programming".into())
        );
        assert_eq!(title("devdocs_en_python_2026-10.zim").0, "Python reference");
        assert_eq!(
            title("something_new_2026-01.zim"),
            ("something new".into(), "Other".into())
        );
    }

    /// Runs only when the engine pack is present (PRISM_ENGINE_DIR set to it).
    #[test]
    fn searches_installed_libraries() {
        if std::env::var_os("PRISM_ENGINE_DIR").is_none() {
            return;
        }
        let libraries = list_libraries();
        assert!(!libraries.is_empty(), "no libraries found");
        let archives = libraries.iter().map(|lib| lib.path.clone()).collect();
        let hits = search_libraries(archives, "algorithm".into()).expect("search failed");
        assert!(!hits.is_empty());
        assert!(hits
            .iter()
            .all(|hit| !hit.library.is_empty() && !hit.text.contains("/*")));
        assert!(search_libraries(Vec::new(), "x".into()).is_err());
    }
}
