//! Where Prism saves the files that tools produce.
//!
//! Rules (owner request, 0.2.1):
//! * No output is ever written relative to the process working directory. Every destination is an
//!   absolute path inside a folder Prism resolved itself.
//! * The default folder is `<Downloads>\Prism`, with `<Downloads>` taken from the Windows Known
//!   Folder API (FOLDERID_Downloads), never from a hard-coded path.
//! * An existing file is never overwritten: a free name like `report (2).pdf` is picked instead.
//! * If the chosen folder is missing or not writable, Prism falls back to `<Downloads>\Prism` and
//!   says so in plain words.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request};
use tauri::AppHandle;

use crate::content;

const SETTINGS_FILE: &str = "save-settings.json";
const MAX_SAVE_BYTES: usize = 2 * 1024 * 1024 * 1024;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SaveSettings {
    /// Folder chosen by the user. `None` means the default `<Downloads>\Prism`.
    pub folder: Option<String>,
    /// `auto` saves straight into the folder; `ask` shows the Save dialog every time.
    pub mode: String,
}

impl Default for SaveSettings {
    fn default() -> Self {
        Self { folder: None, mode: "auto".into() }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SaveSettingsView {
    pub folder: Option<String>,
    pub mode: String,
    /// Folder that would really be used right now (after any fallback).
    pub effective_folder: String,
    /// The default `<Downloads>\Prism` folder.
    pub default_folder: String,
    /// Plain-words explanation when a fallback was needed.
    pub notice: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SavedFile {
    pub path: String,
    pub folder: String,
    pub notice: Option<String>,
}

// ---------------------------------------------------------------------------------------------
// Known folders
// ---------------------------------------------------------------------------------------------

/// The user's Downloads folder from the Windows Known Folder API. `PRISM_DOWNLOADS_DIR` overrides
/// it (tests only).
pub fn downloads_dir() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("PRISM_DOWNLOADS_DIR") {
        let p = PathBuf::from(dir);
        if p.is_absolute() {
            return Some(p);
        }
    }
    #[cfg(windows)]
    {
        if let Some(p) = known_downloads_windows() {
            return Some(p);
        }
        std::env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join("Downloads"))
    }
    #[cfg(not(windows))]
    {
        std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Downloads"))
    }
}

#[cfg(windows)]
fn known_downloads_windows() -> Option<PathBuf> {
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{FOLDERID_Downloads, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    // SAFETY: SHGetKnownFolderPath returns a CoTaskMem-allocated, NUL-terminated UTF-16 string
    // that we copy and then free exactly once.
    unsafe {
        let pwstr = SHGetKnownFolderPath(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None).ok()?;
        let wide = pwstr.as_wide();
        let path = std::ffi::OsString::from_wide(wide);
        CoTaskMemFree(Some(pwstr.0 as *const _));
        let path = PathBuf::from(path);
        if path.is_absolute() {
            Some(path)
        } else {
            None
        }
    }
}

/// `<Downloads>\Prism`.
pub fn default_folder() -> PathBuf {
    downloads_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("Prism")
}

// ---------------------------------------------------------------------------------------------
// Settings file
// ---------------------------------------------------------------------------------------------

pub fn load_settings(data_dir: &Path) -> SaveSettings {
    let Ok(text) = fs::read_to_string(data_dir.join(SETTINGS_FILE)) else {
        return SaveSettings::default();
    };
    let mut s: SaveSettings = serde_json::from_str(&text).unwrap_or_default();
    if s.mode != "ask" {
        s.mode = "auto".into();
    }
    s.folder = s.folder.filter(|f| !f.trim().is_empty());
    s
}

fn store_settings(data_dir: &Path, settings: &SaveSettings) -> Result<(), String> {
    let body = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    let tmp = data_dir.join(format!("{SETTINGS_FILE}.tmp"));
    fs::write(&tmp, body).map_err(|e| format!("Could not store the save settings: {e}"))?;
    fs::rename(&tmp, data_dir.join(SETTINGS_FILE))
        .map_err(|e| format!("Could not store the save settings: {e}"))
}

// ---------------------------------------------------------------------------------------------
// Folder resolution
// ---------------------------------------------------------------------------------------------

/// Makes sure `dir` exists and a file can really be created in it.
fn ensure_writable(dir: &Path) -> Result<(), String> {
    if !dir.is_absolute() {
        return Err("The folder path is not complete.".into());
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let probe = dir.join(format!(".prism-write-test-{}", std::process::id()));
    let result = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .map(|_| ())
        .map_err(|e| e.to_string());
    let _ = fs::remove_file(&probe);
    result
}

/// Resolves the folder that will really be used and an optional plain-words notice.
pub fn resolve_folder(settings: &SaveSettings, data_dir: &Path) -> (PathBuf, Option<String>) {
    let default = default_folder();
    if let Some(chosen) = settings.folder.as_deref() {
        let chosen = PathBuf::from(chosen);
        match ensure_writable(&chosen) {
            Ok(()) => return (chosen, None),
            Err(_) => {
                return match ensure_writable(&default) {
                    Ok(()) => (
                        default.clone(),
                        Some(format!(
                            "Your save folder ({}) is missing or Prism cannot write to it, so the file went to {} instead. You can pick another folder in Settings.",
                            chosen.display(),
                            default.display()
                        )),
                    ),
                    Err(_) => last_resort(data_dir, &chosen),
                };
            }
        }
    }
    match ensure_writable(&default) {
        Ok(()) => (default, None),
        Err(_) => last_resort(data_dir, &default),
    }
}

/// Neither the chosen folder nor Downloads\Prism works: use a folder inside Prism's own data.
fn last_resort(data_dir: &Path, tried: &Path) -> (PathBuf, Option<String>) {
    let dir = data_dir.join("Saved files");
    let _ = fs::create_dir_all(&dir);
    (
        dir.clone(),
        Some(format!(
            "Prism could not write to {} or to your Downloads folder, so the file went to {}. Free some space or pick another folder in Settings.",
            tried.display(),
            dir.display()
        )),
    )
}

fn view(settings: &SaveSettings, data_dir: &Path) -> SaveSettingsView {
    let (effective, notice) = resolve_folder(settings, data_dir);
    SaveSettingsView {
        folder: settings.folder.clone(),
        mode: settings.mode.clone(),
        effective_folder: effective.to_string_lossy().into_owned(),
        default_folder: default_folder().to_string_lossy().into_owned(),
        notice,
    }
}

// ---------------------------------------------------------------------------------------------
// Names and writing
// ---------------------------------------------------------------------------------------------

/// A safe single file name: no folders, no characters Windows rejects, no reserved device names.
pub fn clean_file_name(name: &str) -> String {
    let base = name.rsplit(['\\', '/']).next().unwrap_or("");
    let mut out: String = base
        .chars()
        .map(|c| if c.is_control() || "<>:\"|?*".contains(c) { '_' } else { c })
        .collect();
    out = out.trim_matches(|c: char| c == ' ' || c == '.').to_string();
    if out.is_empty() {
        out = "output".into();
    }
    let stem = out.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"]
        .contains(&stem.as_str())
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit());
    if reserved {
        out = format!("_{out}");
    }
    if out.chars().count() > 150 {
        out = out.chars().take(150).collect();
    }
    out
}

/// Creates a brand-new file in `dir` named `name`, or `name (2)`, `name (3)`, ... Never overwrites.
fn create_unique(dir: &Path, name: &str) -> Result<(fs::File, PathBuf), String> {
    let name = clean_file_name(name);
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name.as_str(), ""),
    };
    for n in 1..10_000u32 {
        let candidate = if n == 1 {
            dir.join(&name)
        } else {
            dir.join(format!("{stem} ({n}){ext}"))
        };
        match fs::OpenOptions::new().write(true).create_new(true).open(&candidate) {
            Ok(file) => return Ok((file, candidate)),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(plain_io_error(&e, dir)),
        }
    }
    Err("There are too many files with this name in the save folder. Pick another folder in Settings.".into())
}

fn plain_io_error(e: &io::Error, dir: &Path) -> String {
    match e.kind() {
        io::ErrorKind::PermissionDenied => format!(
            "Windows does not let Prism save into {}. Pick another folder in Settings.",
            dir.display()
        ),
        _ if e.raw_os_error() == Some(112) => {
            "The disk is full. Free some space and try again.".into()
        }
        _ => format!("Could not save the file: {e}"),
    }
}

/// Saves bytes into the settings' folder. Core of both commands; testable without Tauri.
pub fn save_bytes_into(
    settings: &SaveSettings,
    data_dir: &Path,
    name: &str,
    bytes: &[u8],
) -> Result<SavedFile, String> {
    save_with(settings, data_dir, name, |file| {
        file.write_all(bytes).map_err(|e| e.to_string())
    })
}

pub fn save_copy_into(
    settings: &SaveSettings,
    data_dir: &Path,
    name: &str,
    source: &Path,
) -> Result<SavedFile, String> {
    save_with(settings, data_dir, name, |file| {
        let mut src = fs::File::open(source)
            .map_err(|_| "This output is no longer available. Run the tool again.".to_string())?;
        io::copy(&mut src, file).map(|_| ()).map_err(|e| e.to_string())
    })
}

fn save_with(
    settings: &SaveSettings,
    data_dir: &Path,
    name: &str,
    write: impl Fn(&mut fs::File) -> Result<(), String>,
) -> Result<SavedFile, String> {
    let (folder, notice) = resolve_folder(settings, data_dir);
    let (mut file, path) = create_unique(&folder, name)?;
    if let Err(e) = write(&mut file).and_then(|_| file.flush().map_err(|e| e.to_string())) {
        drop(file);
        let _ = fs::remove_file(&path);
        return Err(format!("Could not save the file: {e}"));
    }
    Ok(SavedFile {
        path: path.to_string_lossy().into_owned(),
        folder: folder.to_string_lossy().into_owned(),
        notice,
    })
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

#[tauri::command]
pub fn get_save_settings(app: AppHandle) -> Result<SaveSettingsView, String> {
    let dir = content::data_dir(&app)?;
    Ok(view(&load_settings(&dir), &dir))
}

#[tauri::command]
pub fn set_save_settings(
    app: AppHandle,
    folder: Option<String>,
    mode: String,
) -> Result<SaveSettingsView, String> {
    let dir = content::data_dir(&app)?;
    let folder = folder.map(|f| f.trim().to_string()).filter(|f| !f.is_empty());
    if let Some(f) = &folder {
        ensure_writable(Path::new(f)).map_err(|e| {
            format!("Prism cannot save into {f} ({e}). Pick a folder you can write to, such as one inside Documents.")
        })?;
    }
    let settings = SaveSettings {
        folder,
        mode: if mode == "ask" { "ask".into() } else { "auto".into() },
    };
    store_settings(&dir, &settings)?;
    Ok(view(&settings, &dir))
}

#[tauri::command]
pub async fn save_output_token(
    app: AppHandle,
    name: String,
    token: String,
) -> Result<SavedFile, String> {
    let dir = content::data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let src = crate::allowed_path(&token)
            .ok_or("This output is no longer available. Run the tool again.")?;
        save_copy_into(&load_settings(&dir), &dir, &name, &src)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Raw request body = the file bytes; header `x-prism-name` = percent-encoded file name.
#[tauri::command]
pub async fn save_output_bytes(app: AppHandle, request: Request<'_>) -> Result<SavedFile, String> {
    let encoded = request
        .headers()
        .get("x-prism-name")
        .and_then(|v| v.to_str().ok())
        .ok_or("Missing file name.")?
        .to_owned();
    let name = percent_encoding::percent_decode_str(&encoded)
        .decode_utf8()
        .map_err(|_| "Invalid file name.")?
        .into_owned();
    let InvokeBody::Raw(body) = request.body() else {
        return Err("Expected file data.".into());
    };
    if body.len() > MAX_SAVE_BYTES {
        return Err("This file is too large to save from the app window.".into());
    }
    let dir = content::data_dir(&app)?;
    let body = body.clone();
    tauri::async_runtime::spawn_blocking(move || {
        save_bytes_into(&load_settings(&dir), &dir, &name, &body)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Opens Explorer with the saved file selected, or the folder when no file is given.
#[tauri::command]
pub fn show_in_folder(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_absolute() {
        return Err("That location is not a full path.".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut cmd = std::process::Command::new("explorer.exe");
        if p.is_file() {
            cmd.raw_arg(format!("/select,\"{}\"", p.display()));
        } else if p.is_dir() {
            cmd.arg(&p);
        } else {
            return Err("That file or folder is no longer there.".into());
        }
        cmd.spawn().map(|_| ()).map_err(|e| format!("Could not open Explorer: {e}"))
    }
    #[cfg(not(windows))]
    {
        let _ = p;
        Err("Opening folders is available on Windows only.".into())
    }
}

/// Safety net: Windows can start Prism with `C:\Windows\System32` as working directory (Start
/// menu, installer, elevated launch). Nothing may depend on that, so move to Prism's data folder.
pub fn leave_system_directory(app: &AppHandle) {
    if let Ok(dir) = content::data_dir(app) {
        let _ = std::env::set_current_dir(dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    /// PRISM_DOWNLOADS_DIR is process-wide, so tests that set it run one at a time.
    static ENV_LOCK: Mutex<()> = Mutex::new(());

    fn settings(folder: Option<&Path>, mode: &str) -> SaveSettings {
        SaveSettings { folder: folder.map(|p| p.to_string_lossy().into_owned()), mode: mode.into() }
    }

    #[test]
    fn names_are_cleaned() {
        assert_eq!(clean_file_name("report.pdf"), "report.pdf");
        assert_eq!(clean_file_name("..\\..\\Windows\\evil.exe"), "evil.exe");
        assert_eq!(clean_file_name("C:/x/y.txt"), "y.txt");
        assert_eq!(clean_file_name("a<b>c:d.txt"), "a_b_c_d.txt");
        assert_eq!(clean_file_name("  .. "), "output");
        assert_eq!(clean_file_name(""), "output");
        assert_eq!(clean_file_name("CON.txt"), "_CON.txt");
        assert_eq!(clean_file_name("com1"), "_com1");
        assert_eq!(clean_file_name("comet.txt"), "comet.txt");
    }

    #[test]
    fn saves_into_the_chosen_folder_and_never_overwrites() {
        let data = tempfile::tempdir().unwrap();
        let out = tempfile::tempdir().unwrap();
        let s = settings(Some(out.path()), "auto");
        let a = save_bytes_into(&s, data.path(), "doc.pdf", b"one").unwrap();
        let b = save_bytes_into(&s, data.path(), "doc.pdf", b"two").unwrap();
        let c = save_bytes_into(&s, data.path(), "doc.pdf", b"three").unwrap();
        assert_eq!(PathBuf::from(&a.path), out.path().join("doc.pdf"));
        assert_eq!(PathBuf::from(&b.path), out.path().join("doc (2).pdf"));
        assert_eq!(PathBuf::from(&c.path), out.path().join("doc (3).pdf"));
        assert_eq!(fs::read(&a.path).unwrap(), b"one");
        assert_eq!(fs::read(&b.path).unwrap(), b"two");
        assert!(a.notice.is_none());
    }

    #[test]
    fn copies_a_registered_file() {
        let data = tempfile::tempdir().unwrap();
        let out = tempfile::tempdir().unwrap();
        let src = data.path().join("tmp-output.bin");
        fs::write(&src, b"payload").unwrap();
        let saved =
            save_copy_into(&settings(Some(out.path()), "auto"), data.path(), "x.bin", &src).unwrap();
        assert_eq!(fs::read(saved.path).unwrap(), b"payload");
    }

    #[test]
    fn missing_folder_is_created() {
        let data = tempfile::tempdir().unwrap();
        let out = tempfile::tempdir().unwrap();
        let nested = out.path().join("not").join("there").join("yet");
        let saved =
            save_bytes_into(&settings(Some(&nested), "auto"), data.path(), "a.txt", b"x").unwrap();
        assert!(nested.join("a.txt").is_file());
        assert!(saved.notice.is_none());
    }

    #[test]
    fn unusable_folder_falls_back_with_a_message() {
        let _guard = ENV_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let data = tempfile::tempdir().unwrap();
        let downloads = tempfile::tempdir().unwrap();
        std::env::set_var("PRISM_DOWNLOADS_DIR", downloads.path());
        // A folder below a regular file can never be created.
        let blocker = data.path().join("blocker.txt");
        fs::write(&blocker, b"file").unwrap();
        let bad = blocker.join("inside");
        let saved =
            save_bytes_into(&settings(Some(&bad), "auto"), data.path(), "a.txt", b"x").unwrap();
        assert_eq!(PathBuf::from(&saved.path), downloads.path().join("Prism").join("a.txt"));
        let notice = saved.notice.expect("a plain-words notice");
        assert!(notice.contains("instead"), "{notice}");
        // A relative folder is refused as well and never touches the working directory.
        let rel = save_bytes_into(&settings(Some(Path::new("relative")), "auto"), data.path(), "r.txt", b"x").unwrap();
        assert!(Path::new(&rel.path).is_absolute());
        assert!(rel.notice.is_some());
        std::env::remove_var("PRISM_DOWNLOADS_DIR");
    }

    #[test]
    fn default_folder_is_downloads_prism_and_settings_round_trip() {
        let _guard = ENV_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let data = tempfile::tempdir().unwrap();
        let downloads = tempfile::tempdir().unwrap();
        std::env::set_var("PRISM_DOWNLOADS_DIR", downloads.path());
        let loaded = load_settings(data.path());
        assert_eq!(loaded, SaveSettings::default());
        assert_eq!(loaded.mode, "auto");
        let saved = save_bytes_into(&loaded, data.path(), "d.txt", b"x").unwrap();
        assert_eq!(PathBuf::from(&saved.path), downloads.path().join("Prism").join("d.txt"));
        store_settings(data.path(), &settings(Some(downloads.path()), "ask")).unwrap();
        let again = load_settings(data.path());
        assert_eq!(again.mode, "ask");
        assert_eq!(again.folder.as_deref(), Some(downloads.path().to_string_lossy().as_ref()));
        std::env::remove_var("PRISM_DOWNLOADS_DIR");
    }

    #[cfg(windows)]
    #[test]
    fn known_folder_api_returns_an_absolute_downloads_path() {
        let p = known_downloads_windows().expect("FOLDERID_Downloads");
        assert!(p.is_absolute());
        assert!(p.to_string_lossy().to_ascii_lowercase().contains("downloads"));
    }
}
