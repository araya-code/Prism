//! Optional, signed app updates (decision D35).
//!
//! The update feed is the GitHub Release tagged `app-feed`: `latest.json` plus
//! `prism-update-X.Y.Z.zip`. Prism only ever checks for updates in the background (at most once a
//! day, silent when offline) or when the user presses the button. A downloaded zip is installed only
//! if (1) its size and SHA-256 match `latest.json`, (2) the SHA-256 carries a valid ed25519
//! signature from the key embedded in this app, and (3) the files inside are on a short allow-list
//! and describe the same version as the feed. Applying the update is done by a copy of the running
//! (known-good) executable in `--apply-update` helper mode: it waits for Prism to exit, replaces the
//! files, starts the new Prism and rolls everything back if the new one does not report that it
//! started.
use crate::content::{
    build_http_client, data_dir, friendly_http_error, friendly_io_error, friendly_network_error,
    sha256_file, validate_download_url,
};
use ed25519_compact::{PublicKey, Signature};
use reqwest::Url;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter};

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
const PUBLIC_KEY_HEX: &str = include_str!("update-public-key.txt");
const FEED_URL: &str =
    "https://github.com/araya-code/Prism/releases/download/app-feed/latest.json";
const RELEASES_PAGE: &str = "https://github.com/araya-code/Prism/releases";
const MAX_FEED_BYTES: usize = 64 * 1024;
const MAX_UPDATE_BYTES: u64 = 300 * 1024 * 1024;
const MAX_UNPACKED_BYTES: u64 = 600 * 1024 * 1024;
const MAX_ENTRIES: usize = 2000;
const BACKUP_DIR: &str = ".prism-update-backup";

static PENDING_FEED: Mutex<Option<Feed>> = Mutex::new(None);
static DOWNLOADING: AtomicBool = AtomicBool::new(false);

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Feed {
    pub version: String,
    #[serde(default)]
    pub notes: String,
    pub url: String,
    pub bytes: u64,
    pub sha256: String,
    pub signature: String,
    #[serde(default)]
    pub min_version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    pub current_version: String,
    pub available: bool,
    pub version: Option<String>,
    pub notes: String,
    pub bytes: u64,
    /// True when Prism cannot replace itself (all-users install, or the update is too old a base).
    pub needs_installer: bool,
    pub already_downloaded: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResult {
    pub ok: bool,
    pub from_version: String,
    pub version: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub current_version: String,
    pub install_dir: String,
    pub can_self_update: bool,
    pub self_update_note: String,
    pub last_result: Option<UpdateResult>,
    pub staged_version: Option<String>,
    /// True when the update helper has just started this copy (its result file may still be coming).
    pub after_update: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    state: &'static str,
    downloaded_bytes: u64,
    total_bytes: u64,
    error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StagedFile {
    feed: Feed,
    zip: String,
}

#[derive(Deserialize)]
struct UpdateInfo {
    version: String,
}

// ---------------------------------------------------------------------------------------------
// Pure helpers (unit tested)
// ---------------------------------------------------------------------------------------------

fn decode_hex(text: &str) -> Option<Vec<u8>> {
    let t = text.trim();
    if !t.len().is_multiple_of(2) || !t.is_ascii() {
        return None;
    }
    (0..t.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&t[i..i + 2], 16).ok())
        .collect()
}

fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn parse_version(text: &str) -> Option<(u32, u32, u32)> {
    let parts: Vec<&str> = text.trim().split('.').collect();
    if parts.len() != 3 {
        return None;
    }
    let mut nums = [0u32; 3];
    for (slot, part) in nums.iter_mut().zip(parts) {
        if part.is_empty() || part.len() > 6 || !part.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        *slot = part.parse().ok()?;
    }
    Some((nums[0], nums[1], nums[2]))
}

/// True only when both versions parse and `candidate` is strictly newer than `current`.
pub fn is_newer(candidate: &str, current: &str) -> bool {
    match (parse_version(candidate), parse_version(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

fn update_override_url() -> Option<Url> {
    let raw = env::var("PRISM_UPDATE_URL").ok()?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    Url::parse(trimmed).ok()
}

/// The embedded public key. `PRISM_UPDATE_PUBKEY` is honoured only together with
/// `PRISM_UPDATE_URL` (a local test feed), never for the real GitHub feed.
fn trusted_public_key() -> Result<PublicKey, String> {
    let mut hex = PUBLIC_KEY_HEX.trim().to_string();
    if update_override_url().is_some() {
        if let Ok(custom) = env::var("PRISM_UPDATE_PUBKEY") {
            if !custom.trim().is_empty() {
                hex = custom.trim().to_string();
            }
        }
    }
    let bytes = decode_hex(&hex).ok_or("This copy of Prism has no valid update key.")?;
    PublicKey::from_slice(&bytes).map_err(|_| "This copy of Prism has no valid update key.".into())
}

fn validate_feed(feed: &Feed) -> Result<(), String> {
    if parse_version(&feed.version).is_none() {
        return Err("The update information is not valid (bad version number).".into());
    }
    if let Some(min) = &feed.min_version {
        if parse_version(min).is_none() {
            return Err("The update information is not valid (bad minimum version).".into());
        }
    }
    let sha_ok = feed.sha256.len() == 64 && decode_hex(&feed.sha256).is_some();
    let sig_ok = feed.signature.len() == 128 && decode_hex(&feed.signature).is_some();
    if !sha_ok || !sig_ok {
        return Err("The update information is not valid (missing checksum or signature).".into());
    }
    if feed.bytes == 0 || feed.bytes > MAX_UPDATE_BYTES {
        return Err("The update information is not valid (unexpected size).".into());
    }
    Ok(())
}

/// Checks the ed25519 signature the owner made over the zip's raw SHA-256 digest.
pub fn verify_signature(sha256_hex: &str, signature_hex: &str, key: &PublicKey) -> Result<(), String> {
    const BAD: &str = "This update is not signed by Prism, so it was not installed.";
    let digest = decode_hex(sha256_hex).filter(|d| d.len() == 32).ok_or(BAD)?;
    let sig_bytes = decode_hex(signature_hex).ok_or(BAD)?;
    let signature = Signature::from_slice(&sig_bytes).map_err(|_| BAD)?;
    key.verify(&digest, &signature).map_err(|_| BAD.to_string())
}

fn is_allowed_update_path(name: &str) -> bool {
    if name.is_empty() || name.contains(':') || name.contains('\\') || name.starts_with('/') {
        return false;
    }
    if name
        .split('/')
        .any(|c| c.is_empty() || c == "." || c == ".." || c.ends_with('.') || c.ends_with(' '))
    {
        return false;
    }
    name == "prism.exe"
        || name == "update-info.json"
        || name.starts_with("Examples/")
        || name.starts_with("licenses/")
}

/// Lists the files to install (everything but `update-info.json`) after checking every entry.
pub fn inspect_zip(zip_path: &Path, expected_version: &str) -> Result<Vec<String>, String> {
    const BAD: &str = "The update file is damaged or not a Prism update, so it was not installed.";
    let file = fs::File::open(zip_path).map_err(|e| friendly_io_error(&e, "the update file"))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|_| BAD.to_string())?;
    if archive.is_empty() || archive.len() > MAX_ENTRIES {
        return Err(BAD.into());
    }
    let mut names = Vec::new();
    let mut total = 0u64;
    let mut info_version: Option<String> = None;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|_| BAD.to_string())?;
        if entry.is_dir() {
            continue;
        }
        let name = entry
            .enclosed_name()
            .and_then(|p| p.to_str().map(|s| s.replace('\\', "/")))
            .ok_or_else(|| BAD.to_string())?;
        if !is_allowed_update_path(&name) {
            return Err(format!("The update contains an unexpected file ({name}), so it was not installed."));
        }
        total = total.saturating_add(entry.size());
        if total > MAX_UNPACKED_BYTES {
            return Err("The update is unexpectedly large, so it was not installed.".into());
        }
        if name == "update-info.json" {
            if entry.size() > 4096 {
                return Err(BAD.into());
            }
            let mut text = String::new();
            entry.read_to_string(&mut text).map_err(|_| BAD.to_string())?;
            let info: UpdateInfo = serde_json::from_str(&text).map_err(|_| BAD.to_string())?;
            info_version = Some(info.version);
        } else {
            names.push(name);
        }
    }
    if info_version.as_deref() != Some(expected_version) {
        return Err("The update file is for a different version than announced, so it was not installed.".into());
    }
    if !names.iter().any(|n| n == "prism.exe") {
        return Err(BAD.into());
    }
    Ok(names)
}

/// Unpacks the checked files into a fresh staging folder.
pub fn extract_update(zip_path: &Path, stage_dir: &Path, names: &[String]) -> Result<(), String> {
    const BAD: &str = "The update file is damaged, so it was not installed.";
    let _ = fs::remove_dir_all(stage_dir);
    fs::create_dir_all(stage_dir).map_err(|e| friendly_io_error(&e, "the update folder"))?;
    let file = fs::File::open(zip_path).map_err(|e| friendly_io_error(&e, "the update file"))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|_| BAD.to_string())?;
    for name in names {
        if !is_allowed_update_path(name) {
            return Err(BAD.into());
        }
        let mut entry = archive.by_name(name).map_err(|_| BAD.to_string())?;
        let declared = entry.size();
        let dest = stage_dir.join(name);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| friendly_io_error(&e, "the update folder"))?;
        }
        let mut out = fs::File::create(&dest).map_err(|e| friendly_io_error(&e, "the update folder"))?;
        let copied = std::io::copy(&mut (&mut entry).take(declared.saturating_add(1)), &mut out)
            .map_err(|e| friendly_io_error(&e, "the update folder"))?;
        if copied != declared {
            return Err(BAD.into());
        }
    }
    let mut head = [0u8; 2];
    let exe_ok = fs::File::open(stage_dir.join("prism.exe"))
        .and_then(|mut f| f.read_exact(&mut head))
        .is_ok()
        && &head == b"MZ";
    if !exe_ok {
        return Err("The update does not contain a valid Prism program, so it was not installed.".into());
    }
    Ok(())
}

#[derive(Debug, Clone)]
pub struct AppliedFile {
    pub rel: String,
    pub had_old: bool,
}

fn retry_io<T>(mut op: impl FnMut() -> std::io::Result<T>, attempts: u32, delay_ms: u64) -> std::io::Result<T> {
    let mut last = None;
    for _ in 0..attempts {
        match op() {
            Ok(v) => return Ok(v),
            Err(e) => {
                // Only sharing violations / access denied are worth waiting for (antivirus, a
                // process that is still closing); anything else fails immediately.
                let transient = e.kind() == std::io::ErrorKind::PermissionDenied
                    || matches!(e.raw_os_error(), Some(5) | Some(32) | Some(33));
                last = Some(e);
                if !transient {
                    break;
                }
                thread::sleep(Duration::from_millis(delay_ms));
            }
        }
    }
    Err(last.unwrap_or_else(|| std::io::Error::other("operation failed")))
}

fn list_stage_files(stage: &Path) -> Result<Vec<String>, String> {
    fn walk(base: &Path, dir: &Path, out: &mut Vec<String>) -> std::io::Result<()> {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let path = entry.path();
            if entry.file_type()?.is_dir() {
                walk(base, &path, out)?;
            } else if let Ok(rel) = path.strip_prefix(base) {
                out.push(rel.to_string_lossy().replace('\\', "/"));
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    walk(stage, stage, &mut out).map_err(|e| friendly_io_error(&e, "the update folder"))?;
    out.retain(|n| is_allowed_update_path(n));
    out.sort();
    Ok(out)
}

/// Puts the previous files back (newest first) after a failed update.
pub fn rollback_files(install: &Path, backup: &Path, applied: &[AppliedFile]) {
    for item in applied.iter().rev() {
        let dest = install.join(&item.rel);
        let saved = backup.join(&item.rel);
        let _ = retry_io(
            || {
                if dest.exists() {
                    fs::remove_file(&dest)?;
                }
                Ok(())
            },
            10,
            300,
        );
        if item.had_old {
            let _ = retry_io(|| fs::rename(&saved, &dest), 10, 300);
        }
    }
}

/// Copies staged files over the install folder, moving the old ones into the backup folder first.
/// On any error the already-replaced files are restored before the error is returned.
pub fn apply_files(
    stage: &Path,
    install: &Path,
    backup: &Path,
    files: &[String],
) -> Result<Vec<AppliedFile>, String> {
    let _ = fs::remove_dir_all(backup);
    fs::create_dir_all(backup).map_err(|e| friendly_io_error(&e, "the update backup folder"))?;
    let mut applied: Vec<AppliedFile> = Vec::new();
    for rel in files {
        let dest = install.join(rel);
        let saved = backup.join(rel);
        let step = (|| -> std::io::Result<bool> {
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent)?;
            }
            if let Some(parent) = saved.parent() {
                fs::create_dir_all(parent)?;
            }
            let had_old = dest.exists();
            // Record before touching so a half-done file is rolled back too.
            applied.push(AppliedFile { rel: rel.clone(), had_old });
            if had_old {
                retry_io(|| fs::rename(&dest, &saved), 20, 500)?;
            }
            retry_io(|| fs::copy(stage.join(rel), &dest).map(|_| ()), 20, 500)?;
            Ok(had_old)
        })();
        if let Err(e) = step {
            rollback_files(install, backup, &applied);
            return Err(friendly_io_error(&e, "the new Prism files"));
        }
    }
    Ok(applied)
}

fn dir_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".prism-write-test-{}", std::process::id()));
    match fs::File::create(&probe) {
        Ok(mut f) => {
            let _ = f.write_all(b"x");
            drop(f);
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn install_dir() -> Result<PathBuf, String> {
    env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
        .ok_or_else(|| "Could not find where Prism is installed.".to_string())
}

fn updates_dir(data: &Path) -> PathBuf {
    data.join("updates")
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Option<T> {
    serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|_| "Could not save update information.".to_string())?;
    fs::write(path, text).map_err(|e| friendly_io_error(&e, "update information"))
}

pub fn evaluate(feed: &Feed, current: &str, writable: bool, already_downloaded: bool) -> UpdateCheck {
    let mut check = UpdateCheck {
        current_version: current.to_string(),
        available: false,
        version: None,
        notes: String::new(),
        bytes: 0,
        needs_installer: false,
        already_downloaded: false,
        message: format!("You have the latest version of Prism ({current})."),
    };
    if !is_newer(&feed.version, current) {
        return check;
    }
    check.available = true;
    check.version = Some(feed.version.clone());
    check.notes = feed.notes.chars().take(4000).collect();
    check.bytes = feed.bytes;
    check.already_downloaded = already_downloaded;
    check.message = format!("Prism {} is available.", feed.version);
    let too_old = feed
        .min_version
        .as_deref()
        .map(|min| is_newer(min, current))
        .unwrap_or(false);
    if too_old {
        check.needs_installer = true;
        check.message = format!(
            "Prism {} is available, but it needs the full installer because this version is too old to update itself.",
            feed.version
        );
    } else if !writable {
        check.needs_installer = true;
        check.message = format!(
            "Prism {} is available. This copy is installed for all users, so Prism cannot replace itself without administrator rights. Download the new installer instead.",
            feed.version
        );
    }
    check
}

// ---------------------------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------------------------

pub fn fetch_feed(override_url: Option<&Url>) -> Result<Feed, String> {
    let url = match override_url {
        Some(base) => Url::parse(&format!("{}/latest.json", base.as_str().trim_end_matches('/')))
            .map_err(|_| "The update address is not valid.".to_string())?,
        None => Url::parse(FEED_URL).map_err(|_| "The update address is not valid.".to_string())?,
    };
    validate_download_url(&url, override_url)?;
    let client = build_http_client(override_url.cloned(), 20)?;
    let resp = client
        .get(url)
        .send()
        .map_err(|e| friendly_network_error(&e, "the update information"))?;
    if !resp.status().is_success() {
        return Err(friendly_http_error(resp.status(), "the update information"));
    }
    let body = resp
        .bytes()
        .map_err(|e| friendly_network_error(&e, "the update information"))?;
    if body.len() > MAX_FEED_BYTES {
        return Err("The update information is not valid (too large).".into());
    }
    let feed: Feed = serde_json::from_slice(&body)
        .map_err(|_| "The update information is not valid.".to_string())?;
    validate_feed(&feed)?;
    Ok(feed)
}

/// Downloads the zip described by `feed` and keeps it only if size, SHA-256, signature and
/// contents all check out. Returns the path of the verified zip.
pub fn download_and_verify(
    feed: &Feed,
    data: &Path,
    override_url: Option<&Url>,
    key: &PublicKey,
    mut progress: impl FnMut(u64, u64),
) -> Result<PathBuf, String> {
    validate_feed(feed)?;
    let url = Url::parse(&feed.url).map_err(|_| "The update address is not valid.".to_string())?;
    validate_download_url(&url, override_url)?;
    let dir = updates_dir(data);
    fs::create_dir_all(&dir).map_err(|e| friendly_io_error(&e, "the update folder"))?;
    let final_path = dir.join(format!("prism-update-{}.zip", feed.version));
    let part = dir.join(format!("prism-update-{}.zip.part", feed.version));
    let _ = fs::remove_file(&part);
    let _ = fs::remove_file(&final_path);

    let result = (|| -> Result<(), String> {
        let client = build_http_client(override_url.cloned(), 600)?;
        let mut resp = client
            .get(url)
            .send()
            .map_err(|e| friendly_network_error(&e, "the Prism update"))?;
        if !resp.status().is_success() {
            return Err(friendly_http_error(resp.status(), "the Prism update"));
        }
        let mut out = fs::File::create(&part).map_err(|e| friendly_io_error(&e, "the update file"))?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 128 * 1024];
        let mut done = 0u64;
        loop {
            let n = resp.read(&mut buf).map_err(|_| {
                "The download was interrupted. Check your internet connection and try again.".to_string()
            })?;
            if n == 0 {
                break;
            }
            done += n as u64;
            if done > feed.bytes {
                return Err("The update is larger than announced, so it was not installed.".into());
            }
            hasher.update(&buf[..n]);
            out.write_all(&buf[..n])
                .map_err(|e| friendly_io_error(&e, "the update file"))?;
            progress(done, feed.bytes);
        }
        out.flush().map_err(|e| friendly_io_error(&e, "the update file"))?;
        drop(out);
        if done != feed.bytes {
            return Err("The download was incomplete. Check your internet connection and try again.".into());
        }
        let digest = to_hex(&hasher.finalize());
        if !digest.eq_ignore_ascii_case(&feed.sha256) {
            return Err("The downloaded update is damaged (checksum mismatch), so it was not installed.".into());
        }
        verify_signature(&digest, &feed.signature, key)?;
        inspect_zip(&part, &feed.version)?;
        fs::rename(&part, &final_path).map_err(|e| friendly_io_error(&e, "the update file"))?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&part);
        let _ = fs::remove_file(&final_path);
        return Err(e);
    }
    Ok(final_path)
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

fn staged_path(data: &Path) -> PathBuf {
    updates_dir(data).join("staged.json")
}

fn load_staged(data: &Path) -> Option<StagedFile> {
    let staged: StagedFile = read_json(&staged_path(data))?;
    let zip = updates_dir(data).join(&staged.zip);
    zip.is_file().then_some(staged)
}

fn clear_updates(data: &Path) {
    let _ = fs::remove_dir_all(updates_dir(data));
}

fn result_path(data: &Path) -> PathBuf {
    data.join("update-result.json")
}

fn started_path(data: &Path) -> PathBuf {
    data.join("update-started.json")
}

#[derive(Serialize, Deserialize)]
struct StartedMarker {
    version: String,
}

#[tauri::command]
pub async fn update_status(app: AppHandle) -> Result<UpdateStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = data_dir(&app)?;
        // Proof for the update helper that this copy of Prism started and its window works.
        let _ = write_json(&started_path(&data), &StartedMarker { version: CURRENT_VERSION.to_string() });
        let dir = install_dir()?;
        let writable = dir_writable(&dir);
        let staged = load_staged(&data);
        if let Some(s) = &staged {
            if !is_newer(&s.feed.version, CURRENT_VERSION) {
                clear_updates(&data);
            }
        }
        let staged_version = load_staged(&data).map(|s| s.feed.version);
        Ok(UpdateStatus {
            current_version: CURRENT_VERSION.to_string(),
            install_dir: dir.to_string_lossy().to_string(),
            can_self_update: writable,
            self_update_note: if writable {
                String::new()
            } else {
                "This copy of Prism is installed for all users, so updates need the full installer.".into()
            },
            last_result: read_json(&result_path(&data)),
            staged_version,
            after_update: env::args().any(|a| a == "--after-update"),
        })
    })
    .await
    .map_err(|_| "Could not read the update status.".to_string())?
}

#[tauri::command]
pub async fn dismiss_update_result(app: AppHandle) -> Result<(), String> {
    let data = data_dir(&app)?;
    let _ = fs::remove_file(result_path(&data));
    Ok(())
}

#[tauri::command]
pub async fn check_for_update(app: AppHandle) -> Result<UpdateCheck, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = data_dir(&app)?;
        let feed = fetch_feed(update_override_url().as_ref())?;
        let writable = install_dir().map(|d| dir_writable(&d)).unwrap_or(false);
        let downloaded = load_staged(&data)
            .map(|s| s.feed.version == feed.version && s.feed.sha256.eq_ignore_ascii_case(&feed.sha256))
            .unwrap_or(false);
        let check = evaluate(&feed, CURRENT_VERSION, writable, downloaded);
        if let Ok(mut pending) = PENDING_FEED.lock() {
            *pending = if check.available && !check.needs_installer { Some(feed) } else { None };
        }
        Ok(check)
    })
    .await
    .map_err(|_| "Could not check for updates.".to_string())?
}

fn emit(app: &AppHandle, state: &'static str, done: u64, total: u64, error: &str) {
    let _ = app.emit(
        "update-progress",
        UpdateProgress { state, downloaded_bytes: done, total_bytes: total, error: error.to_string() },
    );
}

#[tauri::command]
pub async fn download_update(app: AppHandle) -> Result<(), String> {
    if DOWNLOADING.swap(true, Ordering::SeqCst) {
        return Err("An update is already downloading.".into());
    }
    let handle = app.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let data = data_dir(&handle)?;
        let feed = PENDING_FEED
            .lock()
            .ok()
            .and_then(|p| p.clone())
            .ok_or("Check for updates first.")?;
        if !is_newer(&feed.version, CURRENT_VERSION) {
            return Err("That update is not newer than this version of Prism, so it was not installed.".into());
        }
        let key = trusted_public_key()?;
        let override_url = update_override_url();
        let total = feed.bytes;
        let mut last_emit = Instant::now() - Duration::from_secs(1);
        emit(&handle, "downloading", 0, total, "");
        let zip = download_and_verify(&feed, &data, override_url.as_ref(), &key, |done, total| {
            if last_emit.elapsed() >= Duration::from_millis(150) || done == total {
                last_emit = Instant::now();
                emit(&handle, "downloading", done, total, "");
            }
        })?;
        let name = zip.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string();
        write_json(&staged_path(&data), &StagedFile { feed, zip: name })?;
        emit(&handle, "ready", total, total, "");
        Ok(())
    })
    .await
    .map_err(|_| "Could not download the update.".to_string());
    DOWNLOADING.store(false, Ordering::SeqCst);
    match outcome {
        Ok(Ok(())) => Ok(()),
        Ok(Err(e)) | Err(e) => {
            emit(&app, "error", 0, 0, &e);
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn apply_update(app: AppHandle) -> Result<(), String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let data = data_dir(&handle)?;
        let staged = load_staged(&data).ok_or("There is no downloaded update to install.")?;
        let feed = staged.feed;
        if !is_newer(&feed.version, CURRENT_VERSION) {
            clear_updates(&data);
            return Err("That update is not newer than this version of Prism, so it was not installed.".into());
        }
        validate_feed(&feed)?;
        let install = install_dir()?;
        if !dir_writable(&install) {
            return Err("Prism is installed for all users, so it cannot replace itself without administrator rights. Download the new installer instead.".into());
        }
        let key = trusted_public_key()?;
        let zip = updates_dir(&data).join(&staged.zip);
        let (size, digest) = sha256_file(&zip)?;
        if size != feed.bytes || !digest.eq_ignore_ascii_case(&feed.sha256) {
            clear_updates(&data);
            return Err("The downloaded update is damaged, so it was not installed. Please download it again.".into());
        }
        verify_signature(&digest, &feed.signature, &key)?;
        let names = inspect_zip(&zip, &feed.version)?;
        let stage = updates_dir(&data).join("stage");
        extract_update(&zip, &stage, &names)?;

        // Run the helper from a copy of this (known-good) executable so a broken new exe can
        // never block the rollback.
        let me = env::current_exe().map_err(|_| "Could not find the running Prism program.".to_string())?;
        let temp = env::temp_dir();
        if let Ok(entries) = fs::read_dir(&temp) {
            for entry in entries.flatten() {
                let n = entry.file_name().to_string_lossy().to_string();
                if n.starts_with("prism-updater-") && n.ends_with(".exe") {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
        let helper = temp.join(format!("prism-updater-{}.exe", std::process::id()));
        fs::copy(&me, &helper).map_err(|e| friendly_io_error(&e, "the update helper"))?;
        spawn_helper(&helper, &stage, &install, &data, &feed.version, &me)?;
        let exit_handle = handle.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(700));
            exit_handle.exit(0);
        });
        Ok(())
    })
    .await
    .map_err(|_| "Could not start the update.".to_string())?
}

fn spawn_helper(
    helper: &Path,
    stage: &Path,
    install: &Path,
    data: &Path,
    new_version: &str,
    old_exe: &Path,
) -> Result<(), String> {
    let make = |breakaway: bool| {
        let mut cmd = std::process::Command::new(helper);
        cmd.arg("--apply-update")
            .arg(stage)
            .arg(install)
            .arg(data)
            .arg(std::process::id().to_string())
            .arg(new_version)
            .arg(CURRENT_VERSION)
            .arg(old_exe)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;
            let mut flags = CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW;
            if breakaway {
                flags |= CREATE_BREAKAWAY_FROM_JOB;
            }
            cmd.creation_flags(flags);
        }
        #[cfg(not(windows))]
        let _ = breakaway;
        cmd
    };
    // Prism's job object kills child processes when Prism exits, so the helper must break away.
    match make(true).spawn() {
        Ok(_) => Ok(()),
        Err(_) => make(false)
            .spawn()
            .map(|_| ())
            .map_err(|e| friendly_io_error(&e, "the update helper")),
    }
}

#[tauri::command]
pub fn open_releases_page() -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", RELEASES_PAGE])
            .creation_flags(0x0800_0000)
            .spawn()
            .map(|_| ())
            .map_err(|_| format!("Could not open the browser. Visit {RELEASES_PAGE}"))
    }
    #[cfg(not(windows))]
    {
        Err(format!("Visit {RELEASES_PAGE}"))
    }
}

// ---------------------------------------------------------------------------------------------
// Helper mode (`prism.exe --apply-update ...`), runs without a window
// ---------------------------------------------------------------------------------------------

#[cfg(windows)]
fn wait_for_exit(pid: u32, timeout_ms: u32) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE};
    // SAFETY: plain Win32 calls; the handle is closed before returning.
    unsafe {
        if let Ok(handle) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
            WaitForSingleObject(handle, timeout_ms);
            let _ = CloseHandle(handle);
        }
    }
}

#[cfg(not(windows))]
fn wait_for_exit(_pid: u32, _timeout_ms: u32) {
    thread::sleep(Duration::from_secs(2));
}

fn log_line(data: &Path, text: &str) {
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(data.join("update.log")) {
        let _ = writeln!(f, "{text}");
    }
}

fn write_result(data: &Path, ok: bool, from: &str, version: &str, message: &str) {
    let _ = write_json(
        &result_path(data),
        &UpdateResult { ok, from_version: from.into(), version: version.into(), message: message.into() },
    );
}

fn launch(exe: &Path, args: &[&str]) -> std::io::Result<std::process::Child> {
    let mut cmd = std::process::Command::new(exe);
    cmd.args(args);
    if let Some(dir) = exe.parent() {
        cmd.current_dir(dir);
    }
    cmd.stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
}

/// Returns true when this process was started as the updater helper (and has finished its job).
pub fn maybe_run_helper() -> bool {
    let args: Vec<String> = env::args().collect();
    if args.get(1).map(String::as_str) != Some("--apply-update") || args.len() < 9 {
        return false;
    }
    let stage = PathBuf::from(&args[2]);
    let install = PathBuf::from(&args[3]);
    let data = PathBuf::from(&args[4]);
    let pid: u32 = args[5].parse().unwrap_or(0);
    let new_version = args[6].clone();
    let old_version = args[7].clone();
    let old_exe = PathBuf::from(&args[8]);
    run_helper(&stage, &install, &data, pid, &new_version, &old_version, &old_exe);
    true
}

fn run_helper(stage: &Path, install: &Path, data: &Path, pid: u32, new_version: &str, old_version: &str, old_exe: &Path) {
    log_line(data, &format!("[helper] update {old_version} -> {new_version}, waiting for pid {pid}"));
    if pid != 0 {
        wait_for_exit(pid, 90_000);
    }
    thread::sleep(Duration::from_millis(800));
    let backup = install.join(BACKUP_DIR);
    let files = match list_stage_files(stage) {
        Ok(f) if f.iter().any(|n| n == "prism.exe") => f,
        _ => {
            write_result(data, false, old_version, new_version, "The update files were missing, so Prism stayed on the previous version.");
            let _ = launch(old_exe, &[]);
            return;
        }
    };
    let applied = match apply_files(stage, install, &backup, &files) {
        Ok(a) => a,
        Err(e) => {
            log_line(data, &format!("[helper] copy failed, rolled back: {e}"));
            write_result(data, false, old_version, new_version, &format!("The update could not be installed ({e}) Prism stayed on the previous version."));
            let _ = launch(old_exe, &[]);
            cleanup_after(data, stage, &backup);
            return;
        }
    };
    let _ = fs::remove_file(started_path(data));
    let new_exe = install.join("prism.exe");
    let mut child = match launch(&new_exe, &["--after-update"]) {
        Ok(c) => c,
        Err(e) => {
            log_line(data, &format!("[helper] new exe failed to launch: {e}"));
            rollback_files(install, &backup, &applied);
            write_result(data, false, old_version, new_version, "The new version could not start, so Prism went back to the previous version.");
            let _ = launch(old_exe, &[]);
            cleanup_after(data, stage, &backup);
            return;
        }
    };
    let deadline = Instant::now() + Duration::from_secs(60);
    let mut started = false;
    while Instant::now() < deadline {
        if let Some(marker) = read_json::<StartedMarker>(&started_path(data)) {
            if marker.version == new_version {
                started = true;
                break;
            }
        }
        if let Ok(Some(_)) = child.try_wait() {
            break; // exited before reporting that it started
        }
        thread::sleep(Duration::from_millis(300));
    }
    if started {
        log_line(data, "[helper] new version reported started; update complete");
        write_result(data, true, old_version, new_version, &format!("Prism was updated to version {new_version}."));
        cleanup_after(data, stage, &backup);
    } else {
        log_line(data, "[helper] new version did not start; rolling back");
        let _ = child.kill();
        let _ = child.wait();
        thread::sleep(Duration::from_millis(1200));
        rollback_files(install, &backup, &applied);
        write_result(data, false, old_version, new_version, "The new version did not start, so Prism went back to the previous version.");
        let _ = launch(old_exe, &[]);
        cleanup_after(data, stage, &backup);
    }
    // Remove this helper copy once it has exited (best effort).
    if let Ok(me) = env::current_exe() {
        let mut cmd = std::process::Command::new("cmd");
        cmd.args(["/C", "ping", "-n", "4", "127.0.0.1", ">nul", "&", "del", "/F", "/Q"])
            .arg(&me)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flashes up after an update
        }
        let _ = cmd.spawn();
    }
}

fn cleanup_after(data: &Path, stage: &Path, backup: &Path) {
    let _ = fs::remove_dir_all(stage);
    let _ = fs::remove_dir_all(backup);
    clear_updates(data);
}

// ---------------------------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_compact::{KeyPair, Seed};
    use std::collections::HashMap;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;

    fn sha256_hex(data: &[u8]) -> String {
        let mut h = Sha256::new();
        h.update(data);
        to_hex(&h.finalize())
    }

    fn keypair(seed_byte: u8) -> KeyPair {
        KeyPair::from_seed(Seed::new([seed_byte; 32]))
    }

    fn sign(kp: &KeyPair, sha_hex: &str) -> String {
        to_hex(kp.sk.sign(decode_hex(sha_hex).unwrap(), None).as_ref())
    }

    fn make_zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut cursor = std::io::Cursor::new(Vec::new());
        {
            let mut zw = zip::ZipWriter::new(&mut cursor);
            let opts = zip::write::SimpleFileOptions::default();
            for (name, data) in entries {
                zw.start_file(*name, opts).unwrap();
                zw.write_all(data).unwrap();
            }
            zw.finish().unwrap();
        }
        cursor.into_inner()
    }

    fn good_zip(version: &str) -> Vec<u8> {
        let info = format!("{{\"version\":\"{version}\"}}");
        make_zip(&[("prism.exe", b"MZ fake new exe"), ("update-info.json", info.as_bytes())])
    }

    fn feed_for(zip: &[u8], version: &str, url: &str, kp: &KeyPair) -> Feed {
        let sha = sha256_hex(zip);
        Feed {
            version: version.into(),
            notes: "Notes".into(),
            url: url.into(),
            bytes: zip.len() as u64,
            sha256: sha.clone(),
            signature: sign(kp, &sha),
            min_version: None,
        }
    }

    fn serve(files: HashMap<String, Vec<u8>>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { break };
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                if reader.read_line(&mut line).is_err() {
                    continue;
                }
                let path = line.split_whitespace().nth(1).unwrap_or("/").trim_start_matches('/').to_string();
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).is_err() || h.trim().is_empty() {
                        break;
                    }
                }
                match files.get(&path) {
                    Some(data) => {
                        let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", data.len());
                        let _ = stream.write_all(head.as_bytes());
                        let _ = stream.write_all(data);
                    }
                    None => {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    }
                }
            }
        });
        base
    }

    #[test]
    fn feed_address_passes_the_download_allow_list() {
        assert!(FEED_URL.starts_with("https://github.com/araya-code/Prism/releases/"));
        assert!(validate_download_url(&Url::parse(FEED_URL).unwrap(), None).is_ok());
    }

    #[test]
    fn version_parsing_and_ordering() {
        assert_eq!(parse_version("0.2.0"), Some((0, 2, 0)));
        assert_eq!(parse_version("0.2"), None);
        assert_eq!(parse_version("0.2.x"), None);
        assert_eq!(parse_version("1.2.3-beta"), None);
        assert!(is_newer("0.2.1", "0.2.0"));
        assert!(is_newer("0.10.0", "0.9.9"));
        assert!(!is_newer("0.2.0", "0.2.0"), "same version is not an update");
        assert!(!is_newer("0.1.9", "0.2.0"), "downgrade must be refused");
        assert!(!is_newer("garbage", "0.2.0"));
    }

    #[test]
    fn real_public_key_is_valid() {
        let bytes = decode_hex(PUBLIC_KEY_HEX).unwrap();
        assert_eq!(bytes.len(), 32);
        assert!(PublicKey::from_slice(&bytes).is_ok());
    }

    #[test]
    fn signature_accepts_good_and_rejects_tampered_or_wrong_key() {
        let kp = keypair(1);
        let sha = sha256_hex(b"the zip");
        let sig = sign(&kp, &sha);
        assert!(verify_signature(&sha, &sig, &kp.pk).is_ok());
        let tampered = sha256_hex(b"the zip, tampered");
        assert!(verify_signature(&tampered, &sig, &kp.pk).is_err());
        assert!(verify_signature(&sha, &sig, &keypair(2).pk).is_err());
        assert!(verify_signature(&sha, "zz", &kp.pk).is_err());
        assert!(verify_signature("abcd", &sig, &kp.pk).is_err());
    }

    #[test]
    fn evaluate_handles_downgrade_equal_newer_and_install_limits() {
        let kp = keypair(1);
        let mut feed = feed_for(&good_zip("0.2.1"), "0.2.1", "http://x/y", &kp);
        let c = evaluate(&feed, "0.2.0", true, false);
        assert!(c.available && !c.needs_installer);
        assert!(!evaluate(&feed, "0.2.1", true, false).available);
        assert!(!evaluate(&feed, "0.3.0", true, false).available);
        let c = evaluate(&feed, "0.2.0", false, false);
        assert!(c.available && c.needs_installer, "read-only install folder needs the installer");
        feed.min_version = Some("0.2.0".into());
        assert!(evaluate(&feed, "0.1.5", true, false).needs_installer);
        assert!(!evaluate(&feed, "0.2.0", true, false).needs_installer);
    }

    #[test]
    fn zip_inspection_allows_only_expected_files() {
        let dir = tempfile::tempdir().unwrap();
        let ok = dir.path().join("ok.zip");
        fs::write(&ok, good_zip("0.2.1")).unwrap();
        assert_eq!(inspect_zip(&ok, "0.2.1").unwrap(), vec!["prism.exe".to_string()]);
        assert!(inspect_zip(&ok, "0.2.2").is_err(), "version in zip must match the feed");

        let cases: Vec<Vec<u8>> = vec![
            make_zip(&[("prism.exe", b"MZ"), ("update-info.json", b"{\"version\":\"0.2.1\"}"), ("evil.dll", b"x")]),
            make_zip(&[("prism.exe", b"MZ"), ("update-info.json", b"{\"version\":\"0.2.1\"}"), ("../escape.txt", b"x")]),
            make_zip(&[("prism.exe", b"MZ"), ("update-info.json", b"{\"version\":\"0.2.1\"}"), ("prism-engines/models/m.gguf", b"x")]),
            make_zip(&[("update-info.json", b"{\"version\":\"0.2.1\"}")]),
            make_zip(&[("prism.exe", b"MZ")]),
            make_zip(&[("prism.exe", b"MZ"), ("update-info.json", b"not json")]),
        ];
        for (i, bytes) in cases.iter().enumerate() {
            let p = dir.path().join(format!("bad{i}.zip"));
            fs::write(&p, bytes).unwrap();
            assert!(inspect_zip(&p, "0.2.1").is_err(), "case {i} must be refused");
        }
        let garbage = dir.path().join("garbage.zip");
        fs::write(&garbage, b"not a zip at all").unwrap();
        assert!(inspect_zip(&garbage, "0.2.1").is_err());
    }

    #[test]
    fn allowed_paths() {
        assert!(is_allowed_update_path("prism.exe"));
        assert!(is_allowed_update_path("Examples/a/b.txt"));
        assert!(is_allowed_update_path("licenses/x.txt"));
        for bad in ["", "/prism.exe", "C:/x", "a\\b", "Examples/../prism.exe", "prism.exe:stream", "other.exe", "prism-engines/x", "Examples//x", "Examples/x."] {
            assert!(!is_allowed_update_path(bad), "{bad:?} must be refused");
        }
    }

    #[test]
    fn extract_requires_a_real_exe() {
        let dir = tempfile::tempdir().unwrap();
        let zip_path = dir.path().join("u.zip");
        fs::write(&zip_path, make_zip(&[("prism.exe", b"NOPE"), ("update-info.json", b"{\"version\":\"0.2.1\"}")])).unwrap();
        let names = inspect_zip(&zip_path, "0.2.1").unwrap();
        assert!(extract_update(&zip_path, &dir.path().join("stage"), &names).is_err());
        fs::write(&zip_path, good_zip("0.2.1")).unwrap();
        extract_update(&zip_path, &dir.path().join("stage"), &names).unwrap();
        assert_eq!(fs::read(dir.path().join("stage").join("prism.exe")).unwrap(), b"MZ fake new exe");
    }

    #[test]
    fn download_accepts_signed_and_refuses_tampered_corrupt_and_foreign_updates() {
        let kp = keypair(5);
        let zip = good_zip("0.2.1");
        let mut files = HashMap::new();
        files.insert("prism-update-0.2.1.zip".to_string(), zip.clone());
        let base = serve(files);
        let base_url = Url::parse(&base).unwrap();
        let url = format!("{base}/prism-update-0.2.1.zip");
        let data = tempfile::tempdir().unwrap();

        let feed = feed_for(&zip, "0.2.1", &url, &kp);
        let mut seen = 0u64;
        let path = download_and_verify(&feed, data.path(), Some(&base_url), &kp.pk, |d, _| seen = d).unwrap();
        assert!(path.is_file());
        assert_eq!(seen, zip.len() as u64);

        // Signed by somebody else.
        let err = download_and_verify(&feed, data.path(), Some(&base_url), &keypair(6).pk, |_, _| {}).unwrap_err();
        assert!(err.contains("not signed by Prism"), "{err}");
        assert!(!data.path().join("updates").join("prism-update-0.2.1.zip").exists(), "refused file must be deleted");

        // Corrupted: checksum in feed does not match the bytes served.
        let mut bad = feed.clone();
        bad.sha256 = sha256_hex(b"something else");
        bad.signature = sign(&kp, &bad.sha256);
        let err = download_and_verify(&bad, data.path(), Some(&base_url), &kp.pk, |_, _| {}).unwrap_err();
        assert!(err.contains("damaged"), "{err}");

        // Signature valid for different bytes (tampered zip behind a good feed signature).
        let mut tampered = feed.clone();
        tampered.signature = sign(&kp, &sha256_hex(b"other zip"));
        assert!(download_and_verify(&tampered, data.path(), Some(&base_url), &kp.pk, |_, _| {}).is_err());

        // Wrong size announced.
        let mut short = feed.clone();
        short.bytes -= 1;
        assert!(download_and_verify(&short, data.path(), Some(&base_url), &kp.pk, |_, _| {}).is_err());
        let mut long = feed.clone();
        long.bytes += 5;
        assert!(download_and_verify(&long, data.path(), Some(&base_url), &kp.pk, |_, _| {}).is_err());

        // Host not on the allow-list (no override configured).
        let mut foreign = feed.clone();
        foreign.url = "https://example.com/prism-update-0.2.1.zip".into();
        let err = download_and_verify(&foreign, data.path(), None, &kp.pk, |_, _| {}).unwrap_err();
        assert!(err.contains("Blocked"), "{err}");

        // 404 gives a friendly message.
        let mut missing = feed.clone();
        missing.url = format!("{base}/nope.zip");
        let err = download_and_verify(&missing, data.path(), Some(&base_url), &kp.pk, |_, _| {}).unwrap_err();
        assert!(err.contains("404") || err.contains("not found"), "{err}");

        // A zip that is signed and checksummed but for the wrong version inside.
        let wrong = good_zip("0.2.9");
        let mut files = HashMap::new();
        files.insert("wrong.zip".to_string(), wrong.clone());
        let base2 = serve(files);
        let f2 = feed_for(&wrong, "0.2.1", &format!("{base2}/wrong.zip"), &kp);
        let err = download_and_verify(&f2, data.path(), Some(&Url::parse(&base2).unwrap()), &kp.pk, |_, _| {}).unwrap_err();
        assert!(err.contains("different version"), "{err}");
    }

    #[test]
    fn feed_fetch_and_validation() {
        let kp = keypair(5);
        let zip = good_zip("0.2.1");
        let feed = feed_for(&zip, "0.2.1", "http://127.0.0.1/x.zip", &kp);
        let mut files = HashMap::new();
        files.insert("latest.json".to_string(), serde_json::to_vec(&feed).unwrap());
        let base = serve(files);
        let got = fetch_feed(Some(&Url::parse(&base).unwrap())).unwrap();
        assert_eq!(got.version, "0.2.1");

        let base_missing = serve(HashMap::new());
        assert!(fetch_feed(Some(&Url::parse(&base_missing).unwrap())).is_err());

        let mut files = HashMap::new();
        files.insert("latest.json".to_string(), b"{\"version\":\"1.0.0\"}".to_vec());
        let base_bad = serve(files);
        assert!(fetch_feed(Some(&Url::parse(&base_bad).unwrap())).is_err());

        // Offline: nothing listens on the port.
        let dead = {
            let l = TcpListener::bind("127.0.0.1:0").unwrap();
            format!("http://127.0.0.1:{}", l.local_addr().unwrap().port())
        };
        let err = fetch_feed(Some(&Url::parse(&dead).unwrap())).unwrap_err();
        assert!(err.contains("internet connection"), "{err}");
    }

    fn setup_install(old: &[u8]) -> (tempfile::TempDir, PathBuf, PathBuf, PathBuf) {
        let root = tempfile::tempdir().unwrap();
        let install = root.path().join("install");
        let stage = root.path().join("stage");
        fs::create_dir_all(&install).unwrap();
        fs::create_dir_all(&stage).unwrap();
        fs::write(install.join("prism.exe"), old).unwrap();
        fs::write(install.join("user-data.txt"), b"keep me").unwrap();
        let backup = install.join(BACKUP_DIR);
        (root, install, stage, backup)
    }

    #[test]
    fn apply_replaces_files_and_keeps_everything_else() {
        let (_root, install, stage, backup) = setup_install(b"OLD");
        fs::write(stage.join("prism.exe"), b"MZ NEW").unwrap();
        fs::create_dir_all(stage.join("Examples")).unwrap();
        fs::write(stage.join("Examples").join("a.txt"), b"example").unwrap();
        let files = list_stage_files(&stage).unwrap();
        assert_eq!(files, vec!["Examples/a.txt".to_string(), "prism.exe".to_string()]);
        let applied = apply_files(&stage, &install, &backup, &files).unwrap();
        assert_eq!(fs::read(install.join("prism.exe")).unwrap(), b"MZ NEW");
        assert_eq!(fs::read(install.join("Examples").join("a.txt")).unwrap(), b"example");
        assert_eq!(fs::read(install.join("user-data.txt")).unwrap(), b"keep me");
        assert_eq!(fs::read(backup.join("prism.exe")).unwrap(), b"OLD");

        // Rolling back restores the old exe and removes the new example.
        rollback_files(&install, &backup, &applied);
        assert_eq!(fs::read(install.join("prism.exe")).unwrap(), b"OLD");
        assert!(!install.join("Examples").join("a.txt").exists());
        assert_eq!(fs::read(install.join("user-data.txt")).unwrap(), b"keep me");
    }

    #[test]
    fn apply_rolls_back_on_failure_midway() {
        let (_root, install, stage, backup) = setup_install(b"OLD");
        fs::write(stage.join("prism.exe"), b"MZ NEW").unwrap();
        // The second file is listed but missing from the stage folder, so the copy fails.
        let files = vec!["prism.exe".to_string(), "Examples/missing.txt".to_string()];
        let err = apply_files(&stage, &install, &backup, &files).unwrap_err();
        assert!(!err.is_empty());
        assert_eq!(fs::read(install.join("prism.exe")).unwrap(), b"OLD", "old exe must be restored");
        assert_eq!(fs::read(install.join("user-data.txt")).unwrap(), b"keep me");
    }

    #[test]
    fn writable_probe() {
        let dir = tempfile::tempdir().unwrap();
        assert!(dir_writable(dir.path()));
        assert!(!dir_writable(&dir.path().join("does-not-exist")));
    }
}
