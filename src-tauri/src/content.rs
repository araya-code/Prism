use crate::engines::{content_search_dirs, writable_content_dir};
use reqwest::{
    blocking::Client,
    header::RANGE,
    redirect::Policy,
    StatusCode, Url,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    env,
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};

const BUNDLED_MANIFEST_JSON: &str = include_str!("../../src/content-manifest.json");
pub const PROGRESS_EVENT: &str = "content-download-progress";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ManifestPart {
    pub name: String,
    pub bytes: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ManifestModel {
    pub id: String,
    pub label: String,
    pub tier: String,
    pub file: String,
    pub bytes: u64,
    pub sha256: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parts: Option<Vec<ManifestPart>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ManifestField {
    pub id: String,
    pub label: String,
    pub description: String,
    pub pack_ids: Vec<String>,
    /// Wikipedia topic packs suggested for this field (each stays individually selectable).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub topic_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ManifestPackFile {
    pub name: String,
    pub bytes: u64,
    pub sha256: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parts: Option<Vec<ManifestPart>>,
    /// Direct download address on Kiwix's own server (`https://download.kiwix.org/zim/...`).
    /// Kiwix redirects it to a mirror; see `redirect_allowed`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ManifestPack {
    pub id: String,
    pub label: String,
    pub kind: String,
    /// `wikipedia-topics` packs are listed in Capabilities > Wikipedia by topic.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub files: Vec<ManifestPackFile>,
    pub license: String,
    pub attribution: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ContentManifest {
    pub version: String,
    pub release_base_url: String,
    pub models: Vec<ManifestModel>,
    pub fields: Vec<ManifestField>,
    pub packs: Vec<ManifestPack>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledRecord {
    pub id: String,
    pub bytes: u64,
    pub installed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContentStateFile {
    version: u32,
    selected_model_id: Option<String>,
    selected_field_ids: Vec<String>,
    wizard_completed: bool,
    installed_models: HashMap<String, InstalledRecord>,
    installed_packs: HashMap<String, InstalledRecord>,
}

impl Default for ContentStateFile {
    fn default() -> Self {
        Self {
            version: 1,
            selected_model_id: None,
            selected_field_ids: Vec::new(),
            wizard_completed: false,
            installed_models: HashMap::new(),
            installed_packs: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartialDownloadInfo {
    pub kind: String,
    pub id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentStateView {
    pub engine_dir: String,
    pub selected_model_id: Option<String>,
    pub selected_field_ids: Vec<String>,
    pub wizard_completed: bool,
    pub needs_setup: bool,
    pub installed_models: Vec<InstalledRecord>,
    pub installed_packs: Vec<InstalledRecord>,
    pub partials: Vec<PartialDownloadInfo>,
    pub total_disk_bytes: u64,
    pub free_disk_bytes: u64,
    pub total_ram_bytes: u64,
    pub manifest_version: String,
    pub downloading: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTarget {
    pub kind: String,
    pub id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub state: String,
    pub item_kind: String,
    pub item_id: String,
    pub item_label: String,
    pub file_name: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub overall_downloaded_bytes: u64,
    pub overall_total_bytes: u64,
    pub completed_items: usize,
    pub total_items: usize,
    pub speed_bps: u64,
    pub error: Option<String>,
}

struct DownloadManager {
    active: AtomicBool,
    cancel: AtomicBool,
    delete_partials: AtomicBool,
    worker: Mutex<Option<JoinHandle<()>>>,
}

static MANAGER: OnceLock<Arc<DownloadManager>> = OnceLock::new();
static STATE_LOCK: Mutex<()> = Mutex::new(());

fn manager() -> Arc<DownloadManager> {
    MANAGER
        .get_or_init(|| {
            Arc::new(DownloadManager {
                active: AtomicBool::new(false),
                cancel: AtomicBool::new(false),
                delete_partials: AtomicBool::new(false),
                worker: Mutex::new(None),
            })
        })
        .clone()
}

pub fn format_bytes(bytes: u64) -> String {
    const GB: f64 = 1024.0 * 1024.0 * 1024.0;
    const MB: f64 = 1024.0 * 1024.0;
    if bytes as f64 >= GB {
        format!("{:.2} GB", bytes as f64 / GB)
    } else if bytes as f64 >= MB {
        format!("{} MB", ((bytes as f64 / MB).round() as u64).max(1))
    } else {
        format!("{} KB", (bytes / 1024).max(1))
    }
}

fn is_safe_filename(name: &str) -> bool {
    !name.is_empty()
        && name.trim() == name
        && !name.contains(['/', '\\', '\0'])
        && name != "."
        && name != ".."
        && !name.contains("..")
}

fn is_valid_sha256(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn validate_parts(parts: Option<&[ManifestPart]>, expected_total: u64, label: &str) -> Result<(), String> {
    let Some(parts) = parts else {
        return Ok(());
    };
    if parts.is_empty() {
        return Err(format!("Manifest item {label} has an empty parts list."));
    }
    let mut sum = 0u64;
    let mut names = HashSet::new();
    for part in parts {
        if !is_safe_filename(&part.name) {
            return Err(format!("Manifest part has unsafe file name: {}", part.name));
        }
        if !names.insert(part.name.as_str()) {
            return Err(format!("Manifest has duplicate part name: {}", part.name));
        }
        if part.bytes == 0 || !is_valid_sha256(&part.sha256) {
            return Err(format!("Manifest part {} has invalid size or checksum.", part.name));
        }
        sum = sum
            .checked_add(part.bytes)
            .ok_or_else(|| "Manifest part sizes overflow.".to_string())?;
    }
    if sum != expected_total {
        return Err(format!(
            "Manifest part sizes for {label} do not match the total file size."
        ));
    }
    Ok(())
}

pub fn validate_manifest(m: &ContentManifest) -> Result<(), String> {
    if m.version.trim().is_empty() {
        return Err("Manifest version is missing.".into());
    }
    let parsed = Url::parse(&m.release_base_url)
        .map_err(|_| "Manifest releaseBaseUrl is not a valid URL.".to_string())?;
    if !matches!(parsed.scheme(), "https" | "http") {
        return Err("Manifest releaseBaseUrl must use http or https.".into());
    }
    if m.models.is_empty() || m.fields.is_empty() || m.packs.is_empty() {
        return Err("Manifest must include models, fields, and packs.".into());
    }
    let mut model_ids = HashSet::new();
    for model in &m.models {
        if model.id.trim().is_empty() || !model_ids.insert(model.id.as_str()) {
            return Err("Manifest contains an invalid or duplicate model id.".into());
        }
        if !matches!(model.tier.as_str(), "small" | "balanced" | "high") {
            return Err(format!("Model {} has invalid tier.", model.id));
        }
        if !is_safe_filename(&model.file) || model.bytes == 0 || !is_valid_sha256(&model.sha256) {
            return Err(format!("Model {} has invalid file metadata.", model.id));
        }
        validate_parts(model.parts.as_deref(), model.bytes, &model.id)?;
    }
    let mut pack_ids = HashSet::new();
    let mut topic_ids = HashSet::new();
    let mut file_names = HashSet::new();
    for pack in &m.packs {
        if pack.id.trim().is_empty() || !pack_ids.insert(pack.id.as_str()) {
            return Err("Manifest contains an invalid or duplicate pack id.".into());
        }
        if !matches!(pack.kind.as_str(), "zim" | "tessdata") || pack.files.is_empty() {
            return Err(format!("Pack {} has invalid kind or empty files.", pack.id));
        }
        match pack.group.as_deref() {
            None => {
                if pack.category.is_some() || pack.description.is_some() {
                    return Err(format!("Pack {} has topic details but is not a Wikipedia topic.", pack.id));
                }
            }
            Some(TOPICS_GROUP) => {
                let category_ok = matches!(
                    pack.category.as_deref(),
                    Some("study" | "general" | "interests")
                );
                let has_description = pack
                    .description
                    .as_deref()
                    .is_some_and(|d| !d.trim().is_empty());
                if pack.kind != "zim" || !category_ok || !has_description {
                    return Err(format!("Wikipedia topic {} has an invalid kind, category or description.", pack.id));
                }
                topic_ids.insert(pack.id.as_str());
            }
            Some(_) => return Err(format!("Pack {} has an unknown group.", pack.id)),
        }
        for file in &pack.files {
            if !is_safe_filename(&file.name) || file.bytes == 0 || !is_valid_sha256(&file.sha256) {
                return Err(format!("Pack {} has invalid file metadata.", pack.id));
            }
            if !file_names.insert(file.name.as_str()) {
                return Err(format!("Manifest lists the file {} in more than one pack.", file.name));
            }
            validate_parts(file.parts.as_deref(), file.bytes, &file.name)?;
            match &file.url {
                Some(url) => {
                    validate_kiwix_file_url(url, &file.name)?;
                    if file.parts.is_some() {
                        return Err(format!("Pack file {} cannot have both a download address and parts.", file.name));
                    }
                }
                None if pack.group.is_some() => {
                    return Err(format!("Wikipedia topic {} must download directly from Kiwix.", pack.id));
                }
                None => {}
            }
        }
    }
    for field in &m.fields {
        if field.id.trim().is_empty() || field.label.trim().is_empty() {
            return Err("Manifest field has empty id or label.".into());
        }
        for pid in &field.pack_ids {
            if !pack_ids.contains(pid.as_str()) {
                return Err(format!("Field {} references unknown pack {pid}.", field.id));
            }
        }
        for tid in field.topic_ids.iter().flatten() {
            if !topic_ids.contains(tid.as_str()) {
                return Err(format!("Field {} suggests unknown Wikipedia topic {tid}.", field.id));
            }
        }
    }
    Ok(())
}

pub const TOPICS_GROUP: &str = "wikipedia-topics";
/// Kiwix's own download host. Every Kiwix item must START here; Kiwix then redirects to a mirror.
pub const KIWIX_HOST: &str = "download.kiwix.org";
/// Kiwix answers with two hops (load balancer, then mirror). Allow a little slack, no more.
const KIWIX_MAX_REDIRECTS: usize = 5;
const GITHUB_MAX_REDIRECTS: usize = 10;

/// Checks a manifest file address: HTTPS on download.kiwix.org, under /zim/, ending with the file name.
pub fn validate_kiwix_file_url(raw: &str, file_name: &str) -> Result<Url, String> {
    let bad = || format!("The download address for {file_name} is not an official Kiwix address.");
    let url = Url::parse(raw).map_err(|_| bad())?;
    let ok = url.scheme() == "https"
        && url.host_str() == Some(KIWIX_HOST)
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
        && url.path().starts_with("/zim/")
        && !url.path().contains("..")
        && url.path_segments().and_then(|mut s| s.next_back()) == Some(file_name)
        && file_name.to_ascii_lowercase().ends_with(".zim");
    if ok {
        Ok(url)
    } else {
        Err(bad())
    }
}

/// One redirect hop of a Kiwix download. Kiwix picks a mirror near the user (MirrorBrain), and the
/// mirror list changes over time and by country, so mirrors are not hard-coded. Safety comes from:
/// HTTPS only, a public host name (no IP address, no localhost), the default port, the same file name,
/// a small redirect limit, and the mandatory size + SHA-256 check before the file is used.
pub fn validate_kiwix_hop(url: &Url, file_name: &str) -> Result<(), String> {
    let blocked = || "Blocked an unexpected download address from the Kiwix mirror.".to_string();
    if url.scheme() != "https" {
        return Err("Blocked an insecure download address. Downloads must use HTTPS.".into());
    }
    let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
    let ip_literal = host.starts_with('[') || host.parse::<std::net::IpAddr>().is_ok();
    if host.is_empty() || ip_literal {
        return Err(blocked());
    }
    let local = host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || !host.contains('.');
    if local
        || url.port().is_some_and(|p| p != 443)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path_segments().and_then(|mut s| s.next_back()) != Some(file_name)
    {
        return Err(blocked());
    }
    Ok(())
}

/// Decides whether to follow a redirect. `chain` holds the addresses already requested, the first
/// one being the address Prism asked for. Kiwix items follow Kiwix rules; everything else must stay
/// on the official Prism release hosts (or the local test server).
pub fn redirect_allowed(chain: &[Url], next: &Url, allowed_override: Option<&Url>) -> Result<(), String> {
    let kiwix_start = chain
        .first()
        .filter(|first| allowed_override.is_none() && first.host_str() == Some(KIWIX_HOST));
    if let Some(first) = kiwix_start {
        if chain.len() > KIWIX_MAX_REDIRECTS {
            return Err("Too many redirects while downloading from Kiwix.".into());
        }
        let name = first
            .path_segments()
            .and_then(|mut s| s.next_back())
            .unwrap_or_default();
        return validate_kiwix_hop(next, name);
    }
    if chain.len() > GITHUB_MAX_REDIRECTS {
        return Err("Too many redirects while downloading.".into());
    }
    validate_download_url(next, allowed_override)
}

/// Friendly title and subject for a Wikipedia topic ZIM file shipped in the built-in catalog.
pub fn topic_library_title(file_name: &str) -> Option<(String, String)> {
    static BUNDLED: OnceLock<Option<ContentManifest>> = OnceLock::new();
    let manifest = BUNDLED
        .get_or_init(|| serde_json::from_str(BUNDLED_MANIFEST_JSON).ok())
        .as_ref()?;
    let pack = manifest.packs.iter().find(|pack| {
        pack.group.as_deref() == Some(TOPICS_GROUP)
            && pack.files.iter().any(|f| f.name.eq_ignore_ascii_case(file_name))
    })?;
    let subject = match pack.category.as_deref() {
        Some("study") => "Wikipedia: study topics",
        Some("general") => "Wikipedia: general knowledge",
        _ => "Wikipedia: hobbies & interests",
    };
    Some((pack.label.clone(), subject.to_string()))
}

pub fn content_override_url() -> Option<Url> {
    let raw = env::var("PRISM_CONTENT_URL").ok()?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    Url::parse(trimmed).ok()
}

pub fn validate_download_url(url: &Url, allowed_override: Option<&Url>) -> Result<(), String> {
    if let Some(base) = allowed_override {
        let same_origin = url.scheme() == base.scheme()
            && url.host_str() == base.host_str()
            && url.port_or_known_default() == base.port_or_known_default();
        if same_origin {
            return Ok(());
        }
        return Err("Blocked an unexpected download address outside the configured local server.".into());
    }
    if url.scheme() != "https" {
        return Err("Blocked an insecure download address. Downloads must use HTTPS.".into());
    }
    let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
    let allowed = match host.as_str() {
        "github.com" => url
            .path()
            .starts_with("/araya-code/Prism/releases/"),
        "objects.githubusercontent.com" | "release-assets.githubusercontent.com" => true,
        _ => false,
    };
    if allowed {
        Ok(())
    } else {
        Err("Blocked an unexpected download address. Only official Prism release files are allowed.".into())
    }
}

pub(crate) fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(dir) = env::var_os("PRISM_CONTENT_DATA_DIR") {
        let p = PathBuf::from(dir);
        fs::create_dir_all(&p).map_err(|e| friendly_io_error(&e, "Prism data folder"))?;
        return Ok(p);
    }
    let p = app
        .path()
        .app_data_dir()
        .map_err(|_| "Could not locate Prism's application data folder.".to_string())?;
    fs::create_dir_all(&p).map_err(|e| friendly_io_error(&e, "Prism data folder"))?;
    Ok(p)
}

fn load_manifest_from_disk(data_dir: &Path) -> Result<ContentManifest, String> {
    if let Some(path) = env::var_os("PRISM_MANIFEST_PATH") {
        let raw = fs::read_to_string(&path)
            .map_err(|_| "Could not read the configured content manifest file.".to_string())?;
        let parsed: ContentManifest = serde_json::from_str(&raw)
            .map_err(|_| "The configured content manifest is not valid JSON.".to_string())?;
        validate_manifest(&parsed)?;
        return Ok(parsed);
    }
    let bundled: ContentManifest = serde_json::from_str(BUNDLED_MANIFEST_JSON)
        .map_err(|_| "The built-in content manifest could not be loaded.".to_string())?;
    validate_manifest(&bundled)?;
    let cached = data_dir.join("content-manifest.json");
    if cached.is_file() {
        if let Ok(raw) = fs::read_to_string(&cached) {
            if let Ok(parsed) = serde_json::from_str::<ContentManifest>(&raw) {
                // An older downloaded catalog must never hide items this version of Prism ships with.
                if validate_manifest(&parsed).is_ok()
                    && version_key(&parsed.version) >= version_key(&bundled.version)
                {
                    return Ok(parsed);
                }
            }
        }
    }
    Ok(bundled)
}

/// Numeric parts of a catalog version ("1.0.0-seed" -> [1, 0, 0]) for comparison.
fn version_key(version: &str) -> Vec<u64> {
    version
        .split(|c: char| !c.is_ascii_digit())
        .take_while(|part| !part.is_empty())
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect()
}

fn save_cached_manifest(data_dir: &Path, manifest: &ContentManifest) -> Result<(), String> {
    let dest = data_dir.join("content-manifest.json");
    let tmp = data_dir.join("content-manifest.json.tmp");
    let body = serde_json::to_string_pretty(manifest)
        .map_err(|_| "Could not serialize the content manifest.".to_string())?;
    fs::write(&tmp, body).map_err(|e| friendly_io_error(&e, "content manifest cache"))?;
    if dest.exists() {
        let _ = fs::remove_file(&dest);
    }
    fs::rename(&tmp, &dest).map_err(|e| friendly_io_error(&e, "content manifest cache"))?;
    Ok(())
}

fn load_state_file(data_dir: &Path) -> ContentStateFile {
    let _guard = STATE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let path = data_dir.join("content-state.json");
    let Ok(raw) = fs::read_to_string(path) else {
        return ContentStateFile::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

fn save_state_file(data_dir: &Path, state: &ContentStateFile) -> Result<(), String> {
    let _guard = STATE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let dest = data_dir.join("content-state.json");
    let tmp = data_dir.join("content-state.json.tmp");
    let body = serde_json::to_string_pretty(state)
        .map_err(|_| "Could not prepare content state data.".to_string())?;
    fs::write(&tmp, body).map_err(|e| friendly_io_error(&e, "content-state.json"))?;
    if dest.exists() {
        let _ = fs::remove_file(&dest);
    }
    fs::rename(&tmp, &dest).map_err(|e| friendly_io_error(&e, "content-state.json"))?;
    Ok(())
}

fn now_iso_epoch() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{secs}")
}

fn find_installed_file(subdir: &str, name: &str) -> Option<(PathBuf, u64)> {
    for base in content_search_dirs() {
        let candidate = base.join(subdir).join(name);
        if let Ok(meta) = fs::metadata(&candidate) {
            if meta.is_file() && meta.len() > 0 {
                return Some((candidate, meta.len()));
            }
        }
    }
    None
}

fn remove_file_everywhere(subdir: &str, name: &str) -> Result<bool, String> {
    let mut removed = false;
    for base in content_search_dirs() {
        let candidate = base.join(subdir).join(name);
        if candidate.is_file() {
            fs::remove_file(&candidate).map_err(|e| friendly_io_error(&e, name))?;
            removed = true;
        }
    }
    Ok(removed)
}

#[cfg(windows)]
pub fn free_disk_bytes(dir: &Path) -> Result<u64, String> {
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    let mut probe = dir.to_path_buf();
    while !probe.exists() {
        let Some(parent) = probe.parent() else {
            break;
        };
        probe = parent.to_path_buf();
    }
    let mut wide: Vec<u16> = probe.as_os_str().to_string_lossy().encode_utf16().collect();
    wide.push(0);
    let mut available: u64 = 0;
    unsafe {
        GetDiskFreeSpaceExW(
            PCWSTR(wide.as_ptr()),
            Some(&mut available as *mut u64),
            None,
            None,
        )
    }
    .map_err(|_| "Could not check free disk space on the target drive.".to_string())?;
    Ok(available)
}

#[cfg(not(windows))]
pub fn free_disk_bytes(_dir: &Path) -> Result<u64, String> {
    Ok(u64::MAX / 2)
}

#[cfg(windows)]
pub fn total_ram_bytes() -> u64 {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    unsafe {
        if GlobalMemoryStatusEx(&mut status).is_ok() {
            status.ullTotalPhys
        } else {
            0
        }
    }
}

#[cfg(not(windows))]
pub fn total_ram_bytes() -> u64 {
    0
}

pub fn check_free_space_bytes(free: u64, needed: u64, location: &str) -> Result<(), String> {
    if needed == 0 {
        return Ok(());
    }
    let margin = (needed / 20).min(64 * 1024 * 1024);
    let required = needed.saturating_add(margin);
    if free < required {
        return Err(format!(
            "Not enough free disk space in {location}. Need {}, but only {} is free. Free up space or remove unused packs in Settings.",
            format_bytes(required),
            format_bytes(free)
        ));
    }
    Ok(())
}

pub(crate) fn friendly_io_error(err: &std::io::Error, context: &str) -> String {
    if err.kind() == ErrorKind::StorageFull
        || matches!(err.raw_os_error(), Some(112) | Some(39))
    {
        return format!(
            "Your drive ran out of free disk space while saving {context}. Free up space and try again."
        );
    }
    if err.kind() == ErrorKind::PermissionDenied {
        return format!(
            "Prism cannot write to {context} (permission denied). Check folder permissions."
        );
    }
    format!("Could not save {context}. Check free disk space and folder permissions.")
}

pub(crate) fn friendly_http_error(status: StatusCode, item: &str) -> String {
    match status.as_u16() {
        403 | 429 => format!(
            "Download access was blocked by the server (HTTP {}) for {item}. Wait a moment and try again.",
            status.as_u16()
        ),
        404 => format!(
            "{item} was not found on the download server (HTTP 404). Try 'Check for updates' in Settings."
        ),
        code if code >= 500 => format!(
            "The download server is temporarily unavailable (HTTP {code}) while fetching {item}. Try again later."
        ),
        code => format!("Could not download {item} (server returned HTTP {code})."),
    }
}

pub(crate) fn friendly_network_error(err: &reqwest::Error, item: &str) -> String {
    let text = err.to_string();
    if text.contains("Blocked an unexpected download address")
        || text.contains("Blocked an insecure download address")
    {
        return format!("Blocked an unexpected download address for {item}. Only official Prism and Kiwix files are allowed.");
    }
    if text.contains("Too many redirects") {
        return format!("The download server for {item} kept redirecting. Try again later.");
    }
    if err.is_timeout() {
        return format!(
            "The download timed out while fetching {item}. Check your internet connection and try again."
        );
    }
    let lower = text.to_ascii_lowercase();
    if err.is_connect()
        || lower.contains("dns")
        || lower.contains("failed to lookup")
        || lower.contains("resolve")
        || lower.contains("connection refused")
        || lower.contains("connect error")
        || lower.contains("os error 10061")
        || lower.contains("os error 11001")
    {
        return format!(
            "Could not reach the download server for {item}. Check your internet connection and try again."
        );
    }
    format!("Download interrupted for {item}. Check your internet connection and try again.")
}

pub(crate) fn build_http_client(allowed_override: Option<Url>, timeout_secs: u64) -> Result<Client, String> {
    let policy = Policy::custom(move |attempt| {
        if let Err(msg) = redirect_allowed(attempt.previous(), attempt.url(), allowed_override.as_ref()) {
            return attempt.error(msg);
        }
        attempt.follow()
    });
    Client::builder()
        .no_proxy()
        .redirect(policy)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent(concat!("Prism-Desktop/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| "Could not start the download client.".to_string())
}

pub(crate) fn sha256_file(path: &Path) -> Result<(u64, String), String> {
    let mut file = File::open(path).map_err(|e| friendly_io_error(&e, "downloaded file"))?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 256 * 1024];
    let mut total = 0u64;
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| friendly_io_error(&e, "downloaded file"))?;
        if n == 0 {
            break;
        }
        total += n as u64;
        hasher.update(&buf[..n]);
    }
    let hex: String = hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    Ok((total, hex))
}

fn join_url(base: &str, filename: &str) -> Result<Url, String> {
    let clean_base = base.trim_end_matches('/');
    let raw = format!("{clean_base}/{filename}");
    Url::parse(&raw).map_err(|_| format!("Invalid download URL for {filename}."))
}

fn staging_dir(engine_dir: &Path) -> PathBuf {
    engine_dir.join(".downloads")
}

fn partial_bytes_for_file(staging: &Path, name: &str, parts: Option<&[ManifestPart]>) -> u64 {
    if let Some(parts) = parts {
        return parts
            .iter()
            .map(|p| {
                let verified = staging.join(format!("{}.verified", p.name));
                if let Ok(m) = fs::metadata(&verified) {
                    if m.is_file() {
                        return m.len().min(p.bytes);
                    }
                }
                let part = staging.join(format!("{}.part", p.name));
                fs::metadata(&part)
                    .map(|m| if m.is_file() { m.len().min(p.bytes) } else { 0 })
                    .unwrap_or(0)
            })
            .sum();
    }
    let part = staging.join(format!("{name}.part"));
    fs::metadata(&part)
        .map(|m| if m.is_file() { m.len() } else { 0 })
        .unwrap_or(0)
}

#[derive(Debug)]
enum DownloadStepError {
    Paused,
    Cancelled,
    Failed(String),
}

struct DownloadContext<'a> {
    client: &'a Client,
    base_url: &'a str,
    allowed_override: Option<&'a Url>,
    staging: &'a Path,
    cancel: &'a AtomicBool,
    delete_partials: &'a AtomicBool,
}

struct FileTarget<'a> {
    file_name: &'a str,
    expected_bytes: u64,
    expected_sha256: &'a str,
    parts: Option<&'a [ManifestPart]>,
    label: &'a str,
    /// Direct Kiwix address from the manifest; `None` = the Prism release (base URL + file name).
    source_url: Option<&'a str>,
}

/// Where to fetch one whole file. The local test server (PRISM_CONTENT_URL) always wins, so tests
/// never reach the internet; then the manifest's Kiwix address; then the Prism release.
fn resolve_file_url(ctx: &DownloadContext<'_>, file_name: &str, source_url: Option<&str>) -> Result<Url, String> {
    match (ctx.allowed_override, source_url) {
        (None, Some(raw)) => validate_kiwix_file_url(raw, file_name),
        _ => {
            let url = join_url(ctx.base_url, file_name)?;
            validate_download_url(&url, ctx.allowed_override)?;
            Ok(url)
        }
    }
}

/// A finished offline library must be a real, complete ZIM file (magic number and the checksum
/// position in its header match the size), or kiwix-serve would refuse it later.
fn check_zim_file(path: &Path, label: &str) -> Result<(), String> {
    if crate::local::zim_complete(path) {
        Ok(())
    } else {
        Err(format!(
            "{label} downloaded, but it is not a valid offline library file. The damaged file was removed. Try downloading again."
        ))
    }
}

fn is_zim_name(name: &str) -> bool {
    name.to_ascii_lowercase().ends_with(".zim")
}

fn download_file_with_resume<F>(
    ctx: &DownloadContext<'_>,
    url: &Url,
    part_path: &Path,
    expected_bytes: u64,
    expected_sha256: &str,
    label: &str,
    on_progress: &mut F,
) -> Result<(), DownloadStepError>
where
    F: FnMut(u64, u64),
{
    if let Some(parent) = part_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
    }

    for attempt in 0..2 {
        if ctx.cancel.load(Ordering::Relaxed) {
            if ctx.delete_partials.load(Ordering::Relaxed) {
                let _ = fs::remove_file(part_path);
                return Err(DownloadStepError::Cancelled);
            }
            return Err(DownloadStepError::Paused);
        }

        let mut existing = fs::metadata(part_path)
            .map(|m| if m.is_file() { m.len() } else { 0 })
            .unwrap_or(0);
        if existing > expected_bytes {
            let _ = fs::remove_file(part_path);
            existing = 0;
        }

        if existing == expected_bytes && expected_bytes > 0 {
            let (actual_bytes, actual_sha) =
                sha256_file(part_path).map_err(DownloadStepError::Failed)?;
            if actual_bytes == expected_bytes && actual_sha == expected_sha256 {
                on_progress(expected_bytes, 0);
                return Ok(());
            }
            let _ = fs::remove_file(part_path);
            existing = 0;
        }

        let mut req = ctx.client.get(url.clone());
        if existing > 0 {
            req = req.header(RANGE, format!("bytes={existing}-"));
        }
        let mut resp = req
            .send()
            .map_err(|e| DownloadStepError::Failed(friendly_network_error(&e, label)))?;
        let status = resp.status();

        if status == StatusCode::RANGE_NOT_SATISFIABLE && existing > 0 && attempt == 0 {
            let _ = fs::remove_file(part_path);
            continue;
        }
        if !status.is_success() {
            return Err(DownloadStepError::Failed(friendly_http_error(status, label)));
        }

        let (mut file, mut downloaded) = if existing > 0 && status == StatusCode::PARTIAL_CONTENT {
            let valid_range = resp
                .headers()
                .get("content-range")
                .and_then(|v| v.to_str().ok())
                .is_some_and(|cr| cr.starts_with(&format!("bytes {existing}-")));
            if !valid_range {
                let _ = fs::remove_file(part_path);
                continue;
            }
            let f = OpenOptions::new()
                .append(true)
                .open(part_path)
                .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
            (f, existing)
        } else {
            let f = File::create(part_path)
                .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
            (f, 0u64)
        };

        let mut buf = vec![0u8; 64 * 1024];
        let mut last_tick = Instant::now();
        let mut bytes_since_tick = 0u64;
        on_progress(downloaded, 0);

        loop {
            if ctx.cancel.load(Ordering::Relaxed) {
                let _ = file.flush();
                drop(file);
                if ctx.delete_partials.load(Ordering::Relaxed) {
                    let _ = fs::remove_file(part_path);
                    return Err(DownloadStepError::Cancelled);
                }
                return Err(DownloadStepError::Paused);
            }
            let n = match resp.read(&mut buf) {
                Ok(n) => n,
                Err(e) => {
                    let _ = file.flush();
                    return Err(DownloadStepError::Failed(format!(
                        "Connection lost while downloading {label}. Press Resume to continue."
                    ))
                    .into_with_note(&e.to_string()));
                }
            };
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n])
                .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
            downloaded += n as u64;
            bytes_since_tick += n as u64;
            let elapsed = last_tick.elapsed();
            if elapsed >= Duration::from_millis(120) {
                let bps = ((bytes_since_tick as f64) / elapsed.as_secs_f64().max(0.001)) as u64;
                on_progress(downloaded, bps);
                last_tick = Instant::now();
                bytes_since_tick = 0;
            }
        }
        file.flush()
            .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
        drop(file);
        on_progress(downloaded, 0);

        let (actual_bytes, actual_sha) =
            sha256_file(part_path).map_err(DownloadStepError::Failed)?;
        if actual_bytes != expected_bytes || actual_sha != expected_sha256 {
            let _ = fs::remove_file(part_path);
            return Err(DownloadStepError::Failed(format!(
                "Download check failed for {label} (checksum mismatch). The damaged file was removed — try downloading again."
            )));
        }
        return Ok(());
    }

    Err(DownloadStepError::Failed(format!(
        "Could not resume {label}. Try downloading again."
    )))
}

trait StepErrExt {
    fn into_with_note(self, _note: &str) -> Self;
}
impl StepErrExt for DownloadStepError {
    fn into_with_note(self, _note: &str) -> Self {
        self
    }
}

fn atomic_move(src: &Path, dest: &Path, label: &str) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| friendly_io_error(&e, label))?;
    }
    if dest.exists() {
        fs::remove_file(dest).map_err(|e| friendly_io_error(&e, label))?;
    }
    fs::rename(src, dest).map_err(|e| friendly_io_error(&e, label))?;
    Ok(())
}

fn download_and_assemble_target<F>(
    ctx: &DownloadContext<'_>,
    dest_path: &Path,
    target: &FileTarget<'_>,
    mut emit: F,
) -> Result<(), DownloadStepError>
where
    F: FnMut(&str, u64, u64, u64),
{
    let staging = ctx.staging;
    let file_name = target.file_name;
    let expected_bytes = target.expected_bytes;
    let expected_sha256 = target.expected_sha256;
    let parts = target.parts;
    let label = target.label;

    if let Some(parts) = parts {
        let mut completed_prefix = 0u64;
        for part in parts {
            let verified_path = staging.join(format!("{}.verified", part.name));
            let part_tmp = staging.join(format!("{}.part", part.name));
            let already_verified = fs::metadata(&verified_path)
                .map(|m| m.is_file() && m.len() == part.bytes)
                .unwrap_or(false)
                && sha256_file(&verified_path)
                    .is_ok_and(|(len, sha)| len == part.bytes && sha == part.sha256);

            if !already_verified {
                let url = join_url(ctx.base_url, &part.name).map_err(DownloadStepError::Failed)?;
                validate_download_url(&url, ctx.allowed_override)
                    .map_err(DownloadStepError::Failed)?;
                let mut cb = |part_done: u64, bps: u64| {
                    emit("downloading", completed_prefix + part_done, expected_bytes, bps);
                };
                download_file_with_resume(
                    ctx,
                    &url,
                    &part_tmp,
                    part.bytes,
                    &part.sha256,
                    &part.name,
                    &mut cb,
                )?;
                atomic_move(&part_tmp, &verified_path, &part.name)
                    .map_err(DownloadStepError::Failed)?;
            }
            completed_prefix += part.bytes;
        }

        emit("joining", expected_bytes, expected_bytes, 0);
        let joining_path = staging.join(format!("{file_name}.joining"));
        let mut out = File::create(&joining_path)
            .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 512 * 1024];
        let mut joined_bytes = 0u64;

        for part in parts {
            let verified_path = staging.join(format!("{}.verified", part.name));
            let mut src = File::open(&verified_path)
                .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, &part.name)))?;
            loop {
                let n = src
                    .read(&mut buf)
                    .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, &part.name)))?;
                if n == 0 {
                    break;
                }
                out.write_all(&buf[..n])
                    .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
                hasher.update(&buf[..n]);
                joined_bytes += n as u64;
            }
        }
        out.flush()
            .map_err(|e| DownloadStepError::Failed(friendly_io_error(&e, label)))?;
        drop(out);

        let actual_sha: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if joined_bytes != expected_bytes || actual_sha != expected_sha256 {
            let _ = fs::remove_file(&joining_path);
            for part in parts {
                let _ = fs::remove_file(staging.join(format!("{}.verified", part.name)));
            }
            return Err(DownloadStepError::Failed(format!(
                "Joined file failed its integrity check for {label} (checksum mismatch). Try downloading again."
            )));
        }
        if is_zim_name(file_name) {
            if let Err(msg) = check_zim_file(&joining_path, label) {
                let _ = fs::remove_file(&joining_path);
                return Err(DownloadStepError::Failed(msg));
            }
        }
        atomic_move(&joining_path, dest_path, label).map_err(DownloadStepError::Failed)?;
        for part in parts {
            let _ = fs::remove_file(staging.join(format!("{}.verified", part.name)));
        }
        return Ok(());
    }

    let url = resolve_file_url(ctx, file_name, target.source_url).map_err(DownloadStepError::Failed)?;
    let part_path = staging.join(format!("{file_name}.part"));
    let mut cb = |done: u64, bps: u64| {
        emit("downloading", done, expected_bytes, bps);
    };
    download_file_with_resume(
        ctx,
        &url,
        &part_path,
        expected_bytes,
        expected_sha256,
        label,
        &mut cb,
    )?;
    emit("verifying", expected_bytes, expected_bytes, 0);
    if is_zim_name(file_name) {
        if let Err(msg) = check_zim_file(&part_path, label) {
            let _ = fs::remove_file(&part_path);
            return Err(DownloadStepError::Failed(msg));
        }
    }
    atomic_move(&part_path, dest_path, label).map_err(DownloadStepError::Failed)?;
    Ok(())
}

fn reconcile_state(data_dir: &Path, engine_dir: &Path, manifest: &ContentManifest) -> ContentStateView {
    let mut state = load_state_file(data_dir);
    let mut installed_models = Vec::new();
    let mut installed_packs = Vec::new();
    let mut total_disk_bytes = 0u64;

    for model in &manifest.models {
        if let Some((_, bytes)) = find_installed_file("models", &model.file) {
            let rec = state
                .installed_models
                .get(&model.id)
                .cloned()
                .unwrap_or_else(|| InstalledRecord {
                    id: model.id.clone(),
                    bytes,
                    installed_at: now_iso_epoch(),
                });
            total_disk_bytes = total_disk_bytes.saturating_add(bytes);
            installed_models.push(InstalledRecord {
                id: model.id.clone(),
                bytes,
                installed_at: rec.installed_at.clone(),
            });
            state
                .installed_models
                .entry(model.id.clone())
                .or_insert(rec);
        } else {
            state.installed_models.remove(&model.id);
        }
    }

    for pack in &manifest.packs {
        let mut pack_bytes = 0u64;
        let mut all_present = true;
        for f in &pack.files {
            if let Some((_, bytes)) = find_installed_file(&pack.kind, &f.name) {
                pack_bytes = pack_bytes.saturating_add(bytes);
            } else {
                all_present = false;
                break;
            }
        }
        if all_present {
            let rec = state
                .installed_packs
                .get(&pack.id)
                .cloned()
                .unwrap_or_else(|| InstalledRecord {
                    id: pack.id.clone(),
                    bytes: pack_bytes,
                    installed_at: now_iso_epoch(),
                });
            total_disk_bytes = total_disk_bytes.saturating_add(pack_bytes);
            installed_packs.push(InstalledRecord {
                id: pack.id.clone(),
                bytes: pack_bytes,
                installed_at: rec.installed_at.clone(),
            });
            state
                .installed_packs
                .entry(pack.id.clone())
                .or_insert(rec);
        } else {
            state.installed_packs.remove(&pack.id);
        }
    }

    let staging = staging_dir(engine_dir);
    let mut partials = Vec::new();
    for model in &manifest.models {
        if state.installed_models.contains_key(&model.id) {
            continue;
        }
        let done = partial_bytes_for_file(&staging, &model.file, model.parts.as_deref());
        if done > 0 {
            partials.push(PartialDownloadInfo {
                kind: "model".into(),
                id: model.id.clone(),
                downloaded_bytes: done,
                total_bytes: model.bytes,
            });
        }
    }
    for pack in &manifest.packs {
        if state.installed_packs.contains_key(&pack.id) {
            continue;
        }
        let done: u64 = pack
            .files
            .iter()
            .map(|f| partial_bytes_for_file(&staging, &f.name, f.parts.as_deref()))
            .sum();
        if done > 0 {
            let total: u64 = pack.files.iter().map(|f| f.bytes).sum();
            partials.push(PartialDownloadInfo {
                kind: "pack".into(),
                id: pack.id.clone(),
                downloaded_bytes: done,
                total_bytes: total,
            });
        }
    }

    let has_any_zim = installed_packs.iter().any(|p| {
        manifest
            .packs
            .iter()
            .any(|mp| mp.id == p.id && mp.kind == "zim")
    });
    let needs_setup = !state.wizard_completed && installed_models.is_empty() && !has_any_zim;
    let free = free_disk_bytes(engine_dir).unwrap_or(0);

    ContentStateView {
        engine_dir: engine_dir.to_string_lossy().into_owned(),
        selected_model_id: state.selected_model_id,
        selected_field_ids: state.selected_field_ids,
        wizard_completed: state.wizard_completed,
        needs_setup,
        installed_models,
        installed_packs,
        partials,
        total_disk_bytes,
        free_disk_bytes: free,
        total_ram_bytes: total_ram_bytes(),
        manifest_version: manifest.version.clone(),
        downloading: manager().active.load(Ordering::Relaxed),
    }
}

#[tauri::command]
pub async fn get_content_manifest(app: AppHandle) -> Result<ContentManifest, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = data_dir(&app)?;
        load_manifest_from_disk(&dir)
    })
    .await
    .map_err(|_| "Could not load content catalog.".to_string())?
}

#[tauri::command]
pub async fn refresh_content_manifest(app: AppHandle) -> Result<ContentManifest, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = data_dir(&app)?;
        let current = load_manifest_from_disk(&dir)?;
        let override_url = content_override_url();
        let base = override_url
            .as_ref()
            .map(|u| u.as_str().trim_end_matches('/').to_string())
            .unwrap_or_else(|| current.release_base_url.clone());
        let manifest_url = join_url(&base, "content-manifest.json")?;
        validate_download_url(&manifest_url, override_url.as_ref())?;
        let client = build_http_client(override_url, 30)?;
        let resp = client
            .get(manifest_url)
            .send()
            .map_err(|e| friendly_network_error(&e, "content catalog"))?;
        if !resp.status().is_success() {
            return Err(friendly_http_error(resp.status(), "content catalog"));
        }
        let body = resp
            .text()
            .map_err(|e| friendly_network_error(&e, "content catalog"))?;
        let parsed: ContentManifest = serde_json::from_str(&body)
            .map_err(|_| "The downloaded content catalog is not valid JSON.".to_string())?;
        validate_manifest(&parsed)?;
        save_cached_manifest(&dir, &parsed)?;
        // Returns the newer of the downloaded and the built-in catalog.
        load_manifest_from_disk(&dir)
    })
    .await
    .map_err(|_| "Could not check for updates.".to_string())?
}

#[tauri::command]
pub async fn get_content_state(app: AppHandle) -> Result<ContentStateView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ddir = data_dir(&app)?;
        let edir = writable_content_dir()
            .ok_or_else(|| "Could not locate a writable Prism content folder.".to_string())?;
        let manifest = load_manifest_from_disk(&ddir)?;
        Ok(reconcile_state(&ddir, &edir, &manifest))
    })
    .await
    .map_err(|_| "Could not read installed content state.".to_string())?
}

#[tauri::command]
pub async fn set_content_preferences(
    app: AppHandle,
    selected_model_id: Option<String>,
    selected_field_ids: Option<Vec<String>>,
    wizard_completed: Option<bool>,
) -> Result<ContentStateView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ddir = data_dir(&app)?;
        let edir = writable_content_dir()
            .ok_or_else(|| "Could not locate a writable Prism content folder.".to_string())?;
        let manifest = load_manifest_from_disk(&ddir)?;
        let mut state = load_state_file(&ddir);
        if let Some(model_id) = selected_model_id {
            state.selected_model_id = if model_id.trim().is_empty() {
                None
            } else {
                Some(model_id)
            };
        }
        if let Some(fields) = selected_field_ids {
            state.selected_field_ids = fields;
        }
        if let Some(done) = wizard_completed {
            state.wizard_completed = done;
        }
        save_state_file(&ddir, &state)?;
        Ok(reconcile_state(&ddir, &edir, &manifest))
    })
    .await
    .map_err(|_| "Could not save content preferences.".to_string())?
}

#[tauri::command]
pub async fn remove_content_item(
    app: AppHandle,
    kind: String,
    id: String,
) -> Result<ContentStateView, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ddir = data_dir(&app)?;
        let edir = writable_content_dir()
            .ok_or_else(|| "Could not locate Prism content folder.".to_string())?;
        let manifest = load_manifest_from_disk(&ddir)?;
        let mut state = load_state_file(&ddir);

        match kind.as_str() {
            "model" => {
                let model = manifest
                    .models
                    .iter()
                    .find(|m| m.id == id)
                    .ok_or_else(|| "Unknown AI model.".to_string())?;
                // Stop llama-server first so Windows releases any file lock on the GGUF.
                crate::local::shutdown();
                let _ = remove_file_everywhere("models", &model.file)?;
                state.installed_models.remove(&id);
                if state.selected_model_id.as_deref() == Some(id.as_str()) {
                    state.selected_model_id = None;
                }
            }
            "pack" => {
                let pack = manifest
                    .packs
                    .iter()
                    .find(|p| p.id == id)
                    .ok_or_else(|| "Unknown library pack.".to_string())?;
                for file in &pack.files {
                    let _ = remove_file_everywhere(&pack.kind, &file.name)?;
                }
                state.installed_packs.remove(&id);
            }
            _ => return Err("Unknown content type.".into()),
        }

        save_state_file(&ddir, &state)?;
        Ok(reconcile_state(&ddir, &edir, &manifest))
    })
    .await
    .map_err(|_| "Could not remove content.".to_string())?
}

#[tauri::command]
pub async fn cancel_content_download(delete_partials: bool) -> Result<(), String> {
    let mgr = manager();
    mgr.delete_partials.store(delete_partials, Ordering::Relaxed);
    mgr.cancel.store(true, Ordering::Relaxed);
    if delete_partials && !mgr.active.load(Ordering::Relaxed) {
        if let Some(edir) = writable_content_dir() {
            let staging = staging_dir(&edir);
            if staging.is_dir() {
                let _ = fs::remove_dir_all(&staging);
            }
        }
    }
    Ok(())
}

#[derive(Clone)]
struct QueueFile {
    name: String,
    bytes: u64,
    sha256: String,
    parts: Option<Vec<ManifestPart>>,
    url: Option<String>,
}

#[derive(Clone)]
struct QueueEntry {
    kind: String,
    id: String,
    label: String,
    subdir: String,
    files: Vec<QueueFile>,
    total_bytes: u64,
}

#[tauri::command]
pub async fn start_content_download(
    app: AppHandle,
    targets: Vec<DownloadTarget>,
) -> Result<(), String> {
    if targets.is_empty() {
        return Err("Choose at least one model or library pack to download.".into());
    }
    let mgr = manager();
    if mgr.active.load(Ordering::Relaxed) {
        if mgr.cancel.load(Ordering::Relaxed) {
            let handle = mgr.worker.lock().ok().and_then(|mut g| g.take());
            if let Some(h) = handle {
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    let _ = h.join();
                })
                .await;
            }
        }
        if mgr.active.load(Ordering::Relaxed) {
            return Err("A download is already in progress. Pause or cancel it first.".into());
        }
    }

    let ddir = data_dir(&app)?;
    let edir = writable_content_dir()
        .ok_or_else(|| "Could not locate a writable Prism content folder.".to_string())?;
    fs::create_dir_all(&edir).map_err(|e| friendly_io_error(&e, "Prism content folder"))?;
    let manifest = load_manifest_from_disk(&ddir)?;

    let mut seen = HashSet::new();
    let mut queue: Vec<QueueEntry> = Vec::new();
    for t in targets {
        if !seen.insert((t.kind.clone(), t.id.clone())) {
            continue;
        }
        match t.kind.as_str() {
            "model" => {
                let m = manifest
                    .models
                    .iter()
                    .find(|item| item.id == t.id)
                    .ok_or_else(|| format!("Unknown model: {}", t.id))?;
                if find_installed_file("models", &m.file).is_some() {
                    continue;
                }
                queue.push(QueueEntry {
                    kind: "model".into(),
                    id: m.id.clone(),
                    label: m.label.clone(),
                    subdir: "models".into(),
                    files: vec![QueueFile {
                        name: m.file.clone(),
                        bytes: m.bytes,
                        sha256: m.sha256.clone(),
                        parts: m.parts.clone(),
                        url: None,
                    }],
                    total_bytes: m.bytes,
                });
            }
            "pack" => {
                let p = manifest
                    .packs
                    .iter()
                    .find(|item| item.id == t.id)
                    .ok_or_else(|| format!("Unknown library pack: {}", t.id))?;
                let already = p
                    .files
                    .iter()
                    .all(|f| find_installed_file(&p.kind, &f.name).is_some());
                if already {
                    continue;
                }
                let total_bytes: u64 = p.files.iter().map(|f| f.bytes).sum();
                queue.push(QueueEntry {
                    kind: "pack".into(),
                    id: p.id.clone(),
                    label: p.label.clone(),
                    subdir: p.kind.clone(),
                    files: p
                        .files
                        .iter()
                        .map(|f| QueueFile {
                            name: f.name.clone(),
                            bytes: f.bytes,
                            sha256: f.sha256.clone(),
                            parts: f.parts.clone(),
                            url: f.url.clone(),
                        })
                        .collect(),
                    total_bytes,
                });
            }
            _ => return Err("Unknown download item type.".into()),
        }
    }

    if queue.is_empty() {
        let _ = app.emit(
            PROGRESS_EVENT,
            DownloadProgressEvent {
                state: "completed".into(),
                item_kind: String::new(),
                item_id: String::new(),
                item_label: "All selected items are already installed".into(),
                file_name: String::new(),
                downloaded_bytes: 0,
                total_bytes: 0,
                overall_downloaded_bytes: 0,
                overall_total_bytes: 0,
                completed_items: 0,
                total_items: 0,
                speed_bps: 0,
                error: None,
            },
        );
        return Ok(());
    }

    let staging = staging_dir(&edir);
    let mut needed_bytes = 0u64;
    let mut max_split_extra = 0u64;
    let overall_total: u64 = queue.iter().map(|q| q.total_bytes).sum();
    for item in &queue {
        for f in &item.files {
            let have = partial_bytes_for_file(&staging, &f.name, f.parts.as_deref());
            needed_bytes = needed_bytes.saturating_add(f.bytes.saturating_sub(have));
            if f.parts.is_some() {
                max_split_extra = max_split_extra.max(f.bytes);
            }
        }
    }
    let free = free_disk_bytes(&edir)?;
    check_free_space_bytes(
        free,
        needed_bytes.saturating_add(max_split_extra),
        &edir.to_string_lossy(),
    )?;

    let override_url = content_override_url();
    let base_url = override_url
        .as_ref()
        .map(|u| u.as_str().trim_end_matches('/').to_string())
        .unwrap_or_else(|| manifest.release_base_url.clone());

    mgr.cancel.store(false, Ordering::Relaxed);
    mgr.delete_partials.store(false, Ordering::Relaxed);
    mgr.active.store(true, Ordering::Relaxed);

    let mgr_bg = mgr.clone();
    let handle = thread::spawn(move || {
        let client = match build_http_client(override_url.clone(), 3600) {
            Ok(c) => c,
            Err(err) => {
                mgr_bg.active.store(false, Ordering::Relaxed);
                let _ = app.emit(
                    PROGRESS_EVENT,
                    DownloadProgressEvent {
                        state: "error".into(),
                        item_kind: String::new(),
                        item_id: String::new(),
                        item_label: String::new(),
                        file_name: String::new(),
                        downloaded_bytes: 0,
                        total_bytes: 0,
                        overall_downloaded_bytes: 0,
                        overall_total_bytes: overall_total,
                        completed_items: 0,
                        total_items: queue.len(),
                        speed_bps: 0,
                        error: Some(err),
                    },
                );
                return;
            }
        };

        let total_items = queue.len();
        let mut completed_items = 0usize;
        let mut completed_bytes = 0u64;

        let ctx = DownloadContext {
            client: &client,
            base_url: &base_url,
            allowed_override: override_url.as_ref(),
            staging: &staging,
            cancel: &mgr_bg.cancel,
            delete_partials: &mgr_bg.delete_partials,
        };
        for entry in &queue {
            let mut item_done_prefix = 0u64;
            for qf in &entry.files {
                let file_name = &qf.name;
                let file_bytes = &qf.bytes;
                let dest = edir.join(&entry.subdir).join(file_name);
                let target = FileTarget {
                    file_name,
                    expected_bytes: qf.bytes,
                    expected_sha256: &qf.sha256,
                    parts: qf.parts.as_deref(),
                    label: &entry.label,
                    source_url: qf.url.as_deref(),
                };
                let mut last_file_done = 0u64;
                let step = download_and_assemble_target(
                    &ctx,
                    &dest,
                    &target,
                    |state_name, file_done, file_total, bps| {
                        last_file_done = file_done;
                        let item_done = item_done_prefix + file_done;
                        let _ = app.emit(
                            PROGRESS_EVENT,
                            DownloadProgressEvent {
                                state: state_name.into(),
                                item_kind: entry.kind.clone(),
                                item_id: entry.id.clone(),
                                item_label: entry.label.clone(),
                                file_name: file_name.clone(),
                                downloaded_bytes: item_done,
                                total_bytes: entry.total_bytes.max(file_total),
                                overall_downloaded_bytes: completed_bytes + item_done,
                                overall_total_bytes: overall_total,
                                completed_items,
                                total_items,
                                speed_bps: bps,
                                error: None,
                            },
                        );
                    },
                );

                match step {
                    Ok(()) => {
                        item_done_prefix += *file_bytes;
                    }
                    Err(DownloadStepError::Paused) => {
                        mgr_bg.active.store(false, Ordering::Relaxed);
                        let paused_done = item_done_prefix + last_file_done;
                        let _ = app.emit(
                            PROGRESS_EVENT,
                            DownloadProgressEvent {
                                state: "paused".into(),
                                item_kind: entry.kind.clone(),
                                item_id: entry.id.clone(),
                                item_label: entry.label.clone(),
                                file_name: file_name.clone(),
                                downloaded_bytes: paused_done,
                                total_bytes: entry.total_bytes,
                                overall_downloaded_bytes: completed_bytes + paused_done,
                                overall_total_bytes: overall_total,
                                completed_items,
                                total_items,
                                speed_bps: 0,
                                error: None,
                            },
                        );
                        return;
                    }
                    Err(DownloadStepError::Cancelled) => {
                        let _ = fs::remove_dir_all(&staging);
                        mgr_bg.active.store(false, Ordering::Relaxed);
                        let _ = app.emit(
                            PROGRESS_EVENT,
                            DownloadProgressEvent {
                                state: "cancelled".into(),
                                item_kind: entry.kind.clone(),
                                item_id: entry.id.clone(),
                                item_label: entry.label.clone(),
                                file_name: file_name.clone(),
                                downloaded_bytes: 0,
                                total_bytes: entry.total_bytes,
                                overall_downloaded_bytes: completed_bytes,
                                overall_total_bytes: overall_total,
                                completed_items,
                                total_items,
                                speed_bps: 0,
                                error: None,
                            },
                        );
                        return;
                    }
                    Err(DownloadStepError::Failed(msg)) => {
                        mgr_bg.active.store(false, Ordering::Relaxed);
                        let _ = app.emit(
                            PROGRESS_EVENT,
                            DownloadProgressEvent {
                                state: "error".into(),
                                item_kind: entry.kind.clone(),
                                item_id: entry.id.clone(),
                                item_label: entry.label.clone(),
                                file_name: file_name.clone(),
                                downloaded_bytes: item_done_prefix,
                                total_bytes: entry.total_bytes,
                                overall_downloaded_bytes: completed_bytes + item_done_prefix,
                                overall_total_bytes: overall_total,
                                completed_items,
                                total_items,
                                speed_bps: 0,
                                error: Some(msg),
                            },
                        );
                        return;
                    }
                }
            }

            let mut state = load_state_file(&ddir);
            let record = InstalledRecord {
                id: entry.id.clone(),
                bytes: entry.total_bytes,
                installed_at: now_iso_epoch(),
            };
            if entry.kind == "model" {
                state.installed_models.insert(entry.id.clone(), record);
                if state.selected_model_id.is_none() {
                    state.selected_model_id = Some(entry.id.clone());
                }
            } else {
                state.installed_packs.insert(entry.id.clone(), record);
            }
            let _ = save_state_file(&ddir, &state);
            completed_items += 1;
            completed_bytes += entry.total_bytes;
        }

        mgr_bg.active.store(false, Ordering::Relaxed);
        let _ = app.emit(
            PROGRESS_EVENT,
            DownloadProgressEvent {
                state: "completed".into(),
                item_kind: String::new(),
                item_id: String::new(),
                item_label: "Finished".into(),
                file_name: String::new(),
                downloaded_bytes: overall_total,
                total_bytes: overall_total,
                overall_downloaded_bytes: overall_total,
                overall_total_bytes: overall_total,
                completed_items,
                total_items,
                speed_bps: 0,
                error: None,
            },
        );
    });

    if let Ok(mut guard) = mgr.worker.lock() {
        *guard = Some(handle);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;

    /// Bytes that pass the ZIM completeness check: magic number + checksum position = len - 16.
    fn fake_zim(len: usize) -> Vec<u8> {
        let mut data = vec![b'A'; len];
        data[0..4].copy_from_slice(&[0x5A, 0x49, 0x4D, 0x04]);
        data[72..80].copy_from_slice(&((len as u64) - 16).to_le_bytes());
        data
    }

    fn sha256_hex(data: &[u8]) -> String {
        let mut h = Sha256::new();
        h.update(data);
        h.finalize().iter().map(|b| format!("{b:02x}")).collect()
    }

    /// (request path, Range start) for each request the test server saw.
    type RequestLog = Arc<Mutex<Vec<(String, Option<usize>)>>>;

    enum ServerMode {
        Normal(HashMap<String, Vec<u8>>),
        TruncateFirstRequest {
            files: HashMap<String, Vec<u8>>,
            first_chunk: usize,
        },
        StatusCode(u16),
        /// `r/<name>` answers 302 -> `/<name>`; every request line and Range start is logged.
        Redirect {
            files: HashMap<String, Vec<u8>>,
            log: RequestLog,
        },
    }

    fn spawn_test_server(mode: ServerMode) -> (String, JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let base = format!("http://127.0.0.1:{}", addr.port());
        let handle = thread::spawn(move || {
            let mut count = 0usize;
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { break };
                count += 1;
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut req_line = String::new();
                if reader.read_line(&mut req_line).is_err() || req_line.is_empty() {
                    continue;
                }
                let path = req_line
                    .split_whitespace()
                    .nth(1)
                    .unwrap_or("/")
                    .trim_start_matches('/')
                    .to_string();
                let mut range_start: Option<usize> = None;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
                        break;
                    }
                    let lower = line.to_ascii_lowercase();
                    if let Some(rest) = lower.strip_prefix("range: bytes=") {
                        if let Some(start_str) = rest.trim().split('-').next() {
                            range_start = start_str.parse::<usize>().ok();
                        }
                    }
                }
                if path == "__quit" {
                    let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok");
                    break;
                }

                match &mode {
                    ServerMode::Redirect { files, log } => {
                        log.lock().unwrap().push((path.clone(), range_start));
                        if let Some(rest) = path.strip_prefix("r/") {
                            let resp = format!(
                                "HTTP/1.1 302 Found\r\nLocation: /{rest}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            continue;
                        }
                        let Some(data) = files.get(&path) else {
                            let _ = stream.write_all(
                                b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                            );
                            continue;
                        };
                        let start = range_start.unwrap_or(0).min(data.len());
                        let slice = &data[start..];
                        let head = if range_start.is_some() {
                            format!(
                                "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {start}-{}/{}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                data.len() - 1,
                                data.len(),
                                slice.len()
                            )
                        } else {
                            format!(
                                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                data.len()
                            )
                        };
                        let _ = stream.write_all(head.as_bytes());
                        let _ = stream.write_all(slice);
                    }
                    ServerMode::StatusCode(code) => {
                        let resp = format!(
                            "HTTP/1.1 {code} Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                        );
                        let _ = stream.write_all(resp.as_bytes());
                    }
                    ServerMode::Normal(files) => {
                        let Some(data) = files.get(&path) else {
                            let _ = stream.write_all(
                                b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                            );
                            continue;
                        };
                        if let Some(start) = range_start {
                            if start >= data.len() {
                                let resp = format!("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{}\r\nConnection: close\r\n\r\n", data.len());
                                let _ = stream.write_all(resp.as_bytes());
                            } else {
                                let slice = &data[start..];
                                let end = data.len() - 1;
                                let resp = format!(
                                    "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {start}-{end}/{}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                    data.len(),
                                    slice.len()
                                );
                                let _ = stream.write_all(resp.as_bytes());
                                let _ = stream.write_all(slice);
                            }
                        } else {
                            let resp = format!(
                                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                data.len()
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.write_all(data);
                        }
                    }
                    ServerMode::TruncateFirstRequest { files, first_chunk } => {
                        let Some(data) = files.get(&path) else {
                            let _ = stream.write_all(
                                b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                            );
                            continue;
                        };
                        if count == 1 && range_start.is_none() {
                            let part = &data[..(*first_chunk).min(data.len())];
                            let resp = format!(
                                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                data.len()
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.write_all(part);
                        } else if let Some(start) = range_start {
                            let slice = &data[start..];
                            let end = data.len() - 1;
                            let resp = format!(
                                "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {start}-{end}/{}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                data.len(),
                                slice.len()
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.write_all(slice);
                        } else {
                            let resp = format!(
                                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                data.len()
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.write_all(data);
                        }
                    }
                }
            }
        });
        (base, handle)
    }

    fn stop_server(base: &str, handle: JoinHandle<()>) {
        let _ = reqwest::blocking::get(format!("{base}/__quit"));
        let _ = handle.join();
    }

    #[test]
    fn validates_bundled_manifest_and_host_allowlist() {
        let bundled: ContentManifest = serde_json::from_str(BUNDLED_MANIFEST_JSON).unwrap();
        validate_manifest(&bundled).unwrap();
        assert_eq!(bundled.models.len(), 3);
        assert_eq!(bundled.fields.len(), 8);
        assert_eq!(bundled.packs.len(), 46);
        let topics: Vec<_> = bundled
            .packs
            .iter()
            .filter(|p| p.group.as_deref() == Some(TOPICS_GROUP))
            .collect();
        assert_eq!(topics.len(), 26);
        for topic in &topics {
            let file = &topic.files[0];
            let url = file.url.as_deref().expect("topic has a Kiwix address");
            assert!(validate_kiwix_file_url(url, &file.name).is_ok(), "{url}");
            assert!(file.parts.is_none());
        }

        assert!(validate_download_url(
            &Url::parse("https://github.com/araya-code/Prism/releases/latest/download/prism-qwen.gguf").unwrap(),
            None
        ).is_ok());
        assert!(validate_download_url(
            &Url::parse("https://objects.githubusercontent.com/github-production-release-asset/123").unwrap(),
            None
        ).is_ok());
        assert!(validate_download_url(
            &Url::parse("https://evil.example.com/prism.gguf").unwrap(),
            None
        ).is_err());
        assert!(validate_download_url(
            &Url::parse("http://github.com/araya-code/Prism/releases/latest/download/a").unwrap(),
            None
        ).is_err());
        // The bundled catalog must point at the current repository.
        let base = Url::parse(&format!("{}/content-manifest.json", bundled.release_base_url)).unwrap();
        assert!(validate_download_url(&base, None).is_ok(), "{base}");
        // The repository moved from arjunsinghmehrsort-cell to araya-code; the old owner is not trusted.
        assert!(validate_download_url(
            &Url::parse("https://github.com/arjunsinghmehrsort-cell/Prism/releases/download/content-v1/a.zim").unwrap(),
            None
        ).is_err());
    }

    #[test]
    fn checks_free_space_human_message() {
        let err = check_free_space_bytes(500 * 1024 * 1024, 2 * 1024 * 1024 * 1024, "C:\\Prism").unwrap_err();
        assert!(err.contains("Need"));
        assert!(err.contains("free"));
        assert!(check_free_space_bytes(5 * 1024 * 1024 * 1024, 1024 * 1024 * 1024, "C:\\Prism").is_ok());
    }

    #[test]
    fn downloads_verifies_and_rejects_corruption() {
        let payload = b"hello prism fake model bytes 1234567890".to_vec();
        let sha = sha256_hex(&payload);
        let mut files = HashMap::new();
        files.insert("test.gguf".into(), payload.clone());
        let (base, handle) = spawn_test_server(ServerMode::Normal(files));
        let base_url = Url::parse(&base).unwrap();
        let client = build_http_client(Some(base_url.clone()), 10).unwrap();

        let dir = tempfile::tempdir().unwrap();
        let staging = dir.path().join(".downloads");
        let dest = dir.path().join("models").join("test.gguf");
        let cancel = AtomicBool::new(false);
        let del = AtomicBool::new(false);

        let ctx = DownloadContext {
            client: &client,
            base_url: &base,
            allowed_override: Some(&base_url),
            staging: &staging,
            cancel: &cancel,
            delete_partials: &del,
        };
        download_and_assemble_target(
            &ctx,
            &dest,
            &FileTarget {
                file_name: "test.gguf",
                expected_bytes: payload.len() as u64,
                expected_sha256: &sha,
                parts: None,
                label: "Test Model",
                source_url: None,
            },
            |_, _, _, _| {},
        )
        .unwrap();
        assert_eq!(fs::read(&dest).unwrap(), payload);

        // Wrong checksum must be rejected and partial deleted.
        let bad_dest = dir.path().join("models").join("bad.gguf");
        let err = download_and_assemble_target(
            &ctx,
            &bad_dest,
            &FileTarget {
                file_name: "test.gguf",
                expected_bytes: payload.len() as u64,
                expected_sha256: &"0".repeat(64),
                parts: None,
                label: "Bad Model",
                source_url: None,
            },
            |_, _, _, _| {},
        )
        .unwrap_err();
        match err {
            DownloadStepError::Failed(msg) => assert!(msg.contains("checksum mismatch"), "got {msg}"),
            other => panic!("expected Failed, got {other:?}"),
        }
        assert!(!bad_dest.exists());
        assert!(!staging.join("test.gguf.part").exists());

        stop_server(&base, handle);
    }

    #[test]
    fn resumes_partial_download_with_http_range_and_joins_parts() {
        let full = fake_zim(4096);
        let part1 = full[..2048].to_vec();
        let part2 = full[2048..].to_vec();
        let mut files = HashMap::new();
        files.insert("big.zim.part001".into(), part1.clone());
        files.insert("big.zim.part002".into(), part2.clone());

        let (base, handle) = spawn_test_server(ServerMode::TruncateFirstRequest {
            files,
            first_chunk: 700,
        });
        let base_url = Url::parse(&base).unwrap();
        let client = build_http_client(Some(base_url.clone()), 10).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let staging = dir.path().join(".downloads");
        let dest = dir.path().join("zim").join("big.zim");
        let cancel = AtomicBool::new(false);
        let del = AtomicBool::new(false);

        let parts = vec![
            ManifestPart {
                name: "big.zim.part001".into(),
                bytes: part1.len() as u64,
                sha256: sha256_hex(&part1),
            },
            ManifestPart {
                name: "big.zim.part002".into(),
                bytes: part2.len() as u64,
                sha256: sha256_hex(&part2),
            },
        ];

        // First attempt truncates after 700 bytes and fails with a resumable message.
        let ctx = DownloadContext {
            client: &client,
            base_url: &base,
            allowed_override: Some(&base_url),
            staging: &staging,
            cancel: &cancel,
            delete_partials: &del,
        };
        let target = FileTarget {
            file_name: "big.zim",
            expected_bytes: full.len() as u64,
            expected_sha256: &sha256_hex(&full),
            parts: Some(&parts),
            label: "Big Library",
            source_url: None,
        };
        let first = download_and_assemble_target(
            &ctx,
            &dest,
            &target,
            |_, _, _, _| {},
        );
        assert!(first.is_err());
        assert_eq!(
            fs::metadata(staging.join("big.zim.part001.part")).unwrap().len(),
            700
        );

        // Second attempt resumes from byte 700 using Range, downloads part002, and joins both!
        download_and_assemble_target(
            &ctx,
            &dest,
            &target,
            |_, _, _, _| {},
        )
        .unwrap();

        assert_eq!(fs::read(&dest).unwrap(), full);
        assert!(!staging.join("big.zim.part001.verified").exists());
        assert!(!staging.join("big.zim.part002.verified").exists());
        stop_server(&base, handle);
    }

    #[test]
    fn maps_http_errors_and_offline_to_human_messages() {
        let (base404, h404) = spawn_test_server(ServerMode::StatusCode(404));
        let u404 = Url::parse(&base404).unwrap();
        let c404 = build_http_client(Some(u404.clone()), 5).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let cancel = AtomicBool::new(false);
        let del = AtomicBool::new(false);
        let ctx404 = DownloadContext {
            client: &c404,
            base_url: &base404,
            allowed_override: Some(&u404),
            staging: dir.path(),
            cancel: &cancel,
            delete_partials: &del,
        };
        let err404 = download_file_with_resume(
            &ctx404,
            &Url::parse(&format!("{base404}/missing.zim")).unwrap(),
            &dir.path().join("a.part"),
            10,
            &"a".repeat(64),
            "Missing Library",
            &mut |_, _| {},
        )
        .unwrap_err();
        match err404 {
            DownloadStepError::Failed(m) => assert!(m.contains("404") && m.contains("Missing Library")),
            other => panic!("expected Failed, got {other:?}"),
        }
        stop_server(&base404, h404);

        let (base403, h403) = spawn_test_server(ServerMode::StatusCode(403));
        let u403 = Url::parse(&base403).unwrap();
        let c403 = build_http_client(Some(u403.clone()), 5).unwrap();
        let ctx403 = DownloadContext {
            client: &c403,
            base_url: &base403,
            allowed_override: Some(&u403),
            staging: dir.path(),
            cancel: &cancel,
            delete_partials: &del,
        };
        let err403 = download_file_with_resume(
            &ctx403,
            &Url::parse(&format!("{base403}/blocked.zim")).unwrap(),
            &dir.path().join("b.part"),
            10,
            &"a".repeat(64),
            "Blocked Library",
            &mut |_, _| {},
        )
        .unwrap_err();
        match err403 {
            DownloadStepError::Failed(m) => assert!(m.contains("403")),
            other => panic!("expected Failed, got {other:?}"),
        }
        stop_server(&base403, h403);

        // Closed port => offline human message
        let closed = TcpListener::bind("127.0.0.1:0").unwrap();
        let closed_url = Url::parse(&format!("http://127.0.0.1:{}", closed.local_addr().unwrap().port())).unwrap();
        drop(closed);
        let coff = build_http_client(Some(closed_url.clone()), 2).unwrap();
        let ctx_off = DownloadContext {
            client: &coff,
            base_url: closed_url.as_str(),
            allowed_override: Some(&closed_url),
            staging: dir.path(),
            cancel: &cancel,
            delete_partials: &del,
        };
        let erroff = download_file_with_resume(
            &ctx_off,
            &Url::parse(&format!("{closed_url}/offline.zim")).unwrap(),
            &dir.path().join("c.part"),
            10,
            &"a".repeat(64),
            "Offline Library",
            &mut |_, _| {},
        )
        .unwrap_err();
        match erroff {
            DownloadStepError::Failed(m) => assert!(m.contains("internet connection"), "got {m}"),
            other => panic!("expected Failed, got {other:?}"),
        }
    }

    fn u(raw: &str) -> Url {
        Url::parse(raw).unwrap()
    }

    const KNOTS: &str = "wikipedia_en_knots_maxi_2026-10.zim";

    #[test]
    fn kiwix_file_urls_must_be_official() {
        let good = format!("https://download.kiwix.org/zim/wikipedia/{KNOTS}");
        assert!(validate_kiwix_file_url(&good, KNOTS).is_ok());
        for bad in [
            format!("http://download.kiwix.org/zim/wikipedia/{KNOTS}"),
            format!("https://mirrors.dotsrc.org/kiwix/zim/wikipedia/{KNOTS}"),
            format!("https://download.kiwix.org:8443/zim/wikipedia/{KNOTS}"),
            format!("https://download.kiwix.org/other/{KNOTS}"),
            format!("https://download.kiwix.org/zim/wikipedia/{KNOTS}?x=1"),
            format!("https://user@download.kiwix.org/zim/wikipedia/{KNOTS}"),
            "https://download.kiwix.org/zim/wikipedia/other.zim".to_string(),
            format!("https://download.kiwix.org.evil.example/zim/wikipedia/{KNOTS}"),
        ] {
            assert!(validate_kiwix_file_url(&bad, KNOTS).is_err(), "{bad} must be refused");
        }
        // The general (GitHub) allow-list still refuses Kiwix: only manifest file addresses may use it.
        assert!(validate_download_url(&u(&format!("https://download.kiwix.org/zim/wikipedia/{KNOTS}")), None).is_err());
    }

    #[test]
    fn kiwix_redirects_follow_mirrors_but_stay_safe() {
        let start = u(&format!("https://download.kiwix.org/zim/wikipedia/{KNOTS}"));
        let lb = u(&format!("https://lb.download.kiwix.org/zim/wikipedia/{KNOTS}"));
        // The real two-hop chain seen on 2026-12-18, and the other advertised mirrors.
        assert!(redirect_allowed(std::slice::from_ref(&start), &lb, None).is_ok());
        for mirror in [
            format!("https://mirrors.dotsrc.org/kiwix/zim/wikipedia/{KNOTS}"),
            format!("https://ftp.nluug.nl/pub/kiwix/zim/wikipedia/{KNOTS}"),
            format!("https://mirror.download.kiwix.org/zim/wikipedia/{KNOTS}"),
            format!("https://dumps.wikimedia.org/kiwix/zim/wikipedia/{KNOTS}"),
        ] {
            assert!(redirect_allowed(&[start.clone(), lb.clone()], &u(&mirror), None).is_ok(), "{mirror}");
        }
        for bad in [
            format!("http://mirrors.dotsrc.org/kiwix/zim/wikipedia/{KNOTS}"),
            format!("https://127.0.0.1/kiwix/{KNOTS}"),
            format!("https://[::1]/kiwix/{KNOTS}"),
            format!("https://localhost/kiwix/{KNOTS}"),
            format!("https://intranet/kiwix/{KNOTS}"),
            format!("https://mirrors.dotsrc.org:8080/kiwix/{KNOTS}"),
            "https://mirrors.dotsrc.org/kiwix/zim/wikipedia/something-else.exe".to_string(),
        ] {
            assert!(redirect_allowed(&[start.clone(), lb.clone()], &u(&bad), None).is_err(), "{bad} must be refused");
        }
        // Redirect limit.
        let long_chain = vec![start.clone(); KIWIX_MAX_REDIRECTS + 1];
        assert!(redirect_allowed(&long_chain, &lb, None).is_err());
        // A GitHub download can never be redirected to a Kiwix mirror (or anywhere else).
        let gh = u("https://github.com/araya-code/Prism/releases/download/content-v1/a.zim");
        assert!(redirect_allowed(std::slice::from_ref(&gh), &u("https://mirrors.dotsrc.org/kiwix/a.zim"), None).is_err());
        assert!(redirect_allowed(
            std::slice::from_ref(&gh),
            &u("https://objects.githubusercontent.com/github-production-release-asset/1"),
            None
        )
        .is_ok());
        // With the local test server configured, only that server is allowed, even for Kiwix items.
        let local = u("http://127.0.0.1:9/");
        assert!(redirect_allowed(std::slice::from_ref(&start), &lb, Some(&local)).is_err());
    }

    #[test]
    fn resume_sends_range_again_after_redirect() {
        let data = fake_zim(5000);
        let sha = sha256_hex(&data);
        let log = Arc::new(Mutex::new(Vec::new()));
        let mut files = HashMap::new();
        files.insert("lib.zim".to_string(), data.clone());
        let (base, handle) = spawn_test_server(ServerMode::Redirect { files, log: log.clone() });
        let base_url = u(&base);
        let client = build_http_client(Some(base_url.clone()), 10).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("lib.zim.part");
        fs::write(&part, &data[..1234]).unwrap(); // left over from an interrupted download
        let cancel = AtomicBool::new(false);
        let del = AtomicBool::new(false);
        let ctx = DownloadContext {
            client: &client,
            base_url: &base,
            allowed_override: Some(&base_url),
            staging: dir.path(),
            cancel: &cancel,
            delete_partials: &del,
        };
        download_file_with_resume(&ctx, &u(&format!("{base}/r/lib.zim")), &part, 5000, &sha, "Lib", &mut |_, _| {}).unwrap();
        assert_eq!(fs::read(&part).unwrap(), data);
        let seen = log.lock().unwrap().clone();
        assert_eq!(seen[0], ("r/lib.zim".to_string(), Some(1234)));
        assert_eq!(seen[1], ("lib.zim".to_string(), Some(1234)), "Range must survive the redirect: {seen:?}");
        stop_server(&base, handle);
    }

    #[test]
    fn rejects_a_download_that_is_not_a_zim_file() {
        let payload = b"this has the right checksum but is not a ZIM library".to_vec();
        let sha = sha256_hex(&payload);
        let mut files = HashMap::new();
        files.insert("fake.zim".into(), payload.clone());
        let (base, handle) = spawn_test_server(ServerMode::Normal(files));
        let base_url = u(&base);
        let client = build_http_client(Some(base_url.clone()), 10).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let staging = dir.path().join(".downloads");
        let dest = dir.path().join("zim").join("fake.zim");
        let cancel = AtomicBool::new(false);
        let del = AtomicBool::new(false);
        let ctx = DownloadContext {
            client: &client,
            base_url: &base,
            allowed_override: Some(&base_url),
            staging: &staging,
            cancel: &cancel,
            delete_partials: &del,
        };
        let err = download_and_assemble_target(
            &ctx,
            &dest,
            &FileTarget {
                file_name: "fake.zim",
                expected_bytes: payload.len() as u64,
                expected_sha256: &sha,
                parts: None,
                label: "Fake Library",
                source_url: Some("https://download.kiwix.org/zim/wikipedia/fake.zim"),
            },
            |_, _, _, _| {},
        )
        .unwrap_err();
        match err {
            DownloadStepError::Failed(m) => assert!(m.contains("not a valid offline library"), "got {m}"),
            other => panic!("expected Failed, got {other:?}"),
        }
        assert!(!dest.exists());
        assert!(!staging.join("fake.zim.part").exists());
        stop_server(&base, handle);
    }

    #[test]
    fn older_cached_catalog_never_hides_built_in_topics() {
        assert!(version_key("1.1.0") > version_key("1.0.0-seed"));
        assert!(version_key("1.10.0") > version_key("1.9.3"));
        let dir = tempfile::tempdir().unwrap();
        let mut old: ContentManifest = serde_json::from_str(BUNDLED_MANIFEST_JSON).unwrap();
        old.version = "1.0.0-seed".into();
        old.packs.retain(|p| p.group.is_none());
        for f in &mut old.fields {
            f.topic_ids = None;
        }
        save_cached_manifest(dir.path(), &old).unwrap();
        let loaded = load_manifest_from_disk(dir.path()).unwrap();
        assert_eq!(loaded.version, "1.1.0");
        assert_eq!(loaded.packs.len(), 46);
        let mut newer = loaded.clone();
        newer.version = "1.2.0".into();
        save_cached_manifest(dir.path(), &newer).unwrap();
        assert_eq!(load_manifest_from_disk(dir.path()).unwrap().version, "1.2.0");
    }

    #[test]
    fn manifest_rejects_bad_topic_entries() {
        let base: ContentManifest = serde_json::from_str(BUNDLED_MANIFEST_JSON).unwrap();
        let topic_index = base.packs.iter().position(|p| p.group.is_some()).unwrap();
        let mut m = base.clone();
        m.packs[topic_index].files[0].url = Some("https://evil.example/zim/x.zim".into());
        assert!(validate_manifest(&m).is_err());
        let mut m = base.clone();
        m.packs[topic_index].files[0].url = None;
        assert!(validate_manifest(&m).is_err());
        let mut m = base.clone();
        m.packs[topic_index].category = Some("games".into());
        assert!(validate_manifest(&m).is_err());
        let mut m = base.clone();
        let dup = m.packs[topic_index].clone();
        m.packs.push(ManifestPack { id: "dup".into(), ..dup });
        assert!(validate_manifest(&m).is_err(), "same file in two packs");
        let mut m = base.clone();
        m.fields[0].topic_ids = Some(vec!["no-such-topic".into()]);
        assert!(validate_manifest(&m).is_err());
    }

    #[test]
    fn topic_files_get_friendly_library_titles() {
        let (title, subject) = topic_library_title("wikipedia_en_climate-change_maxi_2026-10.zim").unwrap();
        assert_eq!(title, "Climate change");
        assert_eq!(subject, "Wikipedia: study topics");
        assert!(topic_library_title("devdocs_en_c_2026-10.zim").is_none());
    }
}
