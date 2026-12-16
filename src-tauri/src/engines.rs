use std::{
    collections::HashMap,
    env, fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::Duration,
};
use wait_timeout::ChildExt;

pub const FILE_LIMIT: usize = 150 * 1024 * 1024;
pub type Params = HashMap<String, String>;

pub fn pack_dir() -> Option<PathBuf> {
    env::var_os("PRISM_ENGINE_DIR")
        .map(PathBuf::from)
        .or_else(|| Some(env::current_exe().ok()?.parent()?.join("prism-engines")))
}

pub fn binary(name: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    let name = format!("{name}.exe");
    let path = env::var_os("PATH").unwrap_or_default();
    pack_dir()
        .into_iter()
        .flat_map(|dir| [dir.clone(), dir.join("bin")])
        .chain(env::split_paths(&path))
        .map(|dir| dir.join(&name))
        .find(|candidate| candidate.is_file())
}

pub fn command(name: &str) -> Result<Command, String> {
    let program = binary(name).ok_or_else(|| {
        format!(
            "{name} is unavailable. Install the local engine or place it in the Prism engine pack."
        )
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
        if pack.join("tessdata/eng.traineddata").is_file() {
            cmd.env("TESSDATA_PREFIX", pack.join("tessdata"));
        }
    }
    #[cfg(windows)]
    {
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

fn run(cmd: &mut Command, dir: &Path, qpdf: bool) -> Result<(), String> {
    let log = dir.join("engine.log");
    let stderr = fs::File::create(&log).map_err(|error| error.to_string())?;
    let mut child = cmd
        .current_dir(dir)
        .stdout(Stdio::null())
        .stderr(Stdio::from(stderr))
        .spawn()
        .map_err(|error| format!("Could not start engine: {error}"))?;
    let status = child.wait_timeout(Duration::from_secs(300));
    let exit = match status {
        Ok(Some(exit)) => exit,
        failure => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(failure.err().map_or_else(
                || "The local engine timed out after five minutes.".into(),
                |e| e.to_string(),
            ));
        }
    };
    if !exit.success() && !(qpdf && exit.code() == Some(3)) {
        let explanation = fs::read_to_string(&log).unwrap_or_default();
        let excerpt: String = explanation.chars().take(650).collect();
        return Err(if excerpt.trim().is_empty() {
            format!("Engine exited with {exit}.")
        } else {
            excerpt
        });
    }
    Ok(())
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

fn media(tool: &str, params: &Params, dir: &Path) -> Result<String, String> {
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
        "mov,matroska,webm,avi,mp3,wav,ogg,aac,flac,mpegts,flv",
    ]);
    if tool == "trim-media" {
        cmd.args(["-ss", &number(params, "start", 0.0, 86400.0)?.to_string()]);
    }
    cmd.args(["-i", "input"]);
    if tool == "trim-media" {
        cmd.args([
            "-t",
            &number(params, "duration", 0.01, 86400.0)?.to_string(),
        ]);
    }
    let format = match tool {
        "compress-video" | "mute-video" => "mp4",
        "extract-audio" => "mp3",
        "convert-media" | "trim-media" => read_param(params, "format"),
        _ => return Err("Unknown media operation.".into()),
    };
    match format {
        "mp4" => {
            let crf = if tool == "compress-video" {
                number(params, "crf", 18.0, 40.0)?.round()
            } else {
                23.0
            };
            cmd.args([
                "-map",
                "0:v:0",
                "-vf",
                "scale=trunc(iw/2)*2:trunc(ih/2)*2",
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
    let output = format!("output.{format}");
    cmd.arg(&output);
    run(&mut cmd, dir, false)?;
    Ok(output)
}

pub fn process(tool: &str, bytes: &[u8], params: &Params) -> Result<Vec<u8>, String> {
    let dir = tempfile::tempdir().map_err(|error| error.to_string())?;
    let path = dir.path();
    fs::write(path.join("input"), bytes).map_err(|error| error.to_string())?;
    let output = match tool {
        "compress-pdf" | "protect-pdf" | "unlock-pdf" => pdf(tool, params, path)?.to_string(),
        "compress-video" | "mute-video" | "extract-audio" | "convert-media" | "trim-media" => {
            media(tool, params, path)?
        }
        "ocr-image" => {
            let mut cmd = command("tesseract")?;
            cmd.env("OMP_THREAD_LIMIT", "2")
                .args(["input", "output", "-l", "eng"]);
            run(&mut cmd, path, false)?;
            "output.txt".into()
        }
        _ => return Err("Unknown desktop operation.".into()),
    };
    let file = path.join(output);
    let size = fs::metadata(&file)
        .map_err(|error| error.to_string())?
        .len();
    if size > FILE_LIMIT as u64 {
        return Err("This result exceeds the 150 MB transfer limit.".into());
    }
    fs::read(file).map_err(|error| error.to_string())
}
