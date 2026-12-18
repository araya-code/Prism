# Prism handoff

Last updated: 2026-12-18, morning (Claude Opus lead). Version **0.2.1** (built, gate green, NOT published to GitHub: the app-feed still serves 0.2.0). Rules: `CLAUDE.md`. Owner decisions: `docs/DECISIONS.md` (D1–D36). Night log with every result and time: `docs/NIGHT-LOG.md`. The long history of earlier sessions is kept in `docs/HANDOFF-history-2026-12-17.md`.

## Goal

A Windows 10/11 x64 app for the college demo and real daily use: 51 offline tools, command bar, 10-course Learn to code (526 small lessons), offline Study tutor (local AI + Kiwix), AI writing, document editor, planner, focus timer. Small installer; study fields and AI models are optional downloads from GitHub Releases; it updates itself safely. Everything works with Wi-Fi off once installed/downloaded.

## Update 0.2.1 (2026-12-18, morning)

- **Bug fixed: files saved to `C:\Windows\System32`.** Root cause: the Save dialog was opened with only a bare file name (`defaultPath: "report.pdf"`), so Windows started it in the process working directory. When Prism is started from the Start menu, the installer's "Open Prism" or an elevated shell, that directory is `C:\Windows\System32`, and one click on Save wrote the file there. Fix: `src-tauri/src/savefiles.rs` + `src/SaveSettings.tsx` + `src/platform.ts`. Every save now targets an absolute folder Prism resolved itself (Known Folder `Downloads\Prism`, or the folder chosen in Settings > Save files to); the Save dialog (Ask every time) starts inside that folder; `copy_allowed_file` refuses relative paths; the process working directory is moved to Prism's data folder at start-up. Names never overwrite (`name (2).ext`). Unusable folder -> falls back to `Downloads\Prism` and says so.
- **One entry only:** `installer/PrismSetup.cs` finds older installs in HKCU and HKLM and the two default folders, asks "Replace the old version" (default) or "Keep both"; `/silent` replaces, `/keepold` keeps. Downloaded models/libraries from the old folder are moved into the new one. An all-users copy needs administrator rights: Setup then shows how to remove it (Settings > Apps). Test: `scripts\installer-replace-test.ps1` (17/17).
- **No Windows error pop-ups for broken engines:** `SetErrorMode` at start-up (app and Setup) and a PE-header/size check before any engine is started (`engines::looks_runnable`); a damaged engine gives a plain message.
- Gate on the 0.2.1 build: `npm run check` 152/152; clippy `-D warnings` clean; `cargo test` 36/36 (7 new save tests); `node scripts\e2e-windows.mjs` **139/139** (9 new save-folder checks, app started with `C:\Windows\System32` as working directory); installed full copy: installed-smoke 7/7 and the 9 save checks 9/9. `e2e-update.mjs` now expects 0.2.1 -> 0.2.2 (build the test exe with `scripts\build-update-test-exe.ps1`); NOT re-run for 0.2.1.
- Packages: full offline setup `C:\Users\Arjun\Downloads\Prism-Setup-0.2.1` (hard-linked payload, 3 AI models, all libraries); silent per-user install 31 s, 142 files, hash = repo build, 5/5 engine smokes, uninstall clean.
- **To publish 0.2.1 later (needs a GitHub token; none was available):** 1) `npx tauri build --no-bundle` (already done, SHA-256 of `src-tauri\target\release\prism.exe` is in the package folder). 2) `scripts\make-update-release.ps1 -Version 0.2.1 -ExePath src-tauri\target\release\prism.exe -OutDir <dir> -NotesFile <notes.txt> -Upload -TokenFile <token file>` (updates `app-feed`). 3) Zip the Lite setup (`scripts\package-release.ps1 -Lite`) and upload it to a new release `app-v0.2.1`. 4) Push the commit. Until then installed copies keep seeing 0.2.0 as the latest.
- Not verified: the native Windows Save/folder dialogs (e2e stubs them), removing an all-users copy through UAC (no administrator rights in the test session), Windows SmartScreen on other PCs, the Settings screenshots only if `shots-tour` shows a problem (see NIGHT-LOG).

## Single-file setup (2026-12-18, evening)

- **One exe, nothing else:** `powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1 -SingleFile` -> `C:\Users\Arjun\Downloads\Prism-Setup-Single\Prism-Setup-0.2.1.exe` (**377.8 MB**, 396,185,940 bytes). Contents = exactly the Lite package (prism.exe, engines without models\ and zim\, Examples, WebView2 offline installer). Staged in `%TEMP%\Prism-Single-stage-*` (hard links) and removed afterwards.
- **Format** (`installer/Payload.cs`): `[setup exe][PRISMPK2][index][xz stream][stored files][offset][length][PRISMEND]`. The app files are one solid xz/LZMA2 stream made by 7-Zip at build time (`-mx9 -mmt=1`, 402 MB -> 101 MB); the already-compressed WebView2 installer (295 MB) is stored. Setup decodes with its own C# LZMA2 decoder (no 7-Zip on the user's PC) and checks every file's CRC-32. `installer\out\PrismPack.exe` (built by `installer\build.ps1`, build tool only, needs `C:\Program Files\7-Zip\7z.exe`) decodes the whole result again before it calls it done. (Windows' built-in LZMS was tried first: 418 MB.)
- **Setup behaviour:** no `payload` folder beside it and no `/payload=` -> unpacks to `%TEMP%\PrismSetup-<random>` ("Unpacking Prism Setup..." + progress bar + Cancel in the window; silent mode just logs), then installs as before. The folder is deleted on success, failure and cancel; a folder left by a hard kill is swept at the next start (lock file). Free space is checked first (unpack + install on the same drive). Archive names are refused if they could leave the folder (`..`, drive, rooted). Damaged/truncated download -> plain "download again" message, exit 3. The installed `Uninstall.exe` is only the 74 KB stub. All switches unchanged.
- **Verified on this PC:** silent per-user install from a folder holding only the exe: exit 0 in 15 s (unpack 8 s), 118 files, prism.exe hash = repo build, all engine files match, Examples present, no models/zim, 5/5 engine smokes, one HKCU entry, temp folder removed; `installed-smoke.mjs` 7/7; silent uninstall removed folder, entry and shortcuts. Corrupted byte / truncated file / planted `..\` name: each exit 3 with a plain message, nothing written, no temp left. GUI: Unpacking screen seen, Cancel -> Yes -> exit 2, temp removed; a full GUI run also removed temp on Close. Owner's all-users install (`C:\Program Files\Prism`, 0.2.1) unchanged (hash checked).
- Gate after these changes: `npm run check` 152/152; clippy `-D warnings` clean; `cargo test` 36/36; `installer-replace-test.ps1` 17/17; `node scripts\e2e-windows.mjs` **139/139** on the rebuilt prism.exe.
- Also fixed: `src-tauri/src/update.rs` cleanup `cmd` after an update now uses CREATE_NO_WINDOW (no console flash). `scripts\installer-replace-test.ps1` S4 now ignores the all-users copy on this PC (it failed 16/17 even with the HEAD Setup because of it).
- Not verified: the single exe on a clean PC / Windows 10, SmartScreen on a 378 MB unsigned download, an all-users (UAC) install from the single exe. If the exe is ever Authenticode-signed, sign the stub before packing (appending after signing breaks the signature).

## State at the 0.2.0 release (verified 2026-12-18)

Final `prism.exe`: built with `npx tauri build --no-bundle`, SHA-256 `1A7488194A401781C17D821F4F37925931B4C8718BA3515F81F779843D8D6CD3`, 17,297,408 bytes.

| Check | Result |
|---|---|
| `npm run check` (unit tests + type check + web build) | 152/152 tests, build ok |
| `cargo clippy --all-targets -- -D warnings` | clean |
| `cargo test` (in `src-tauri`) | 28/28 |
| `node scripts\e2e-windows.mjs` (real app) | **131/131, run twice in a row** (and 131/131 against the *installed* full copy) |
| `node scripts\e2e-update.mjs` (auto-update, local fake feed) | 9/9 |
| `node scripts\ui-tour.mjs shots-tour` (16 screens x dark/light/760x580/760x580 light/125% zoom + layout lint) | 80/80 clean, 0 page errors |
| `node scripts\learn-sweep.mjs shots-learn 3` (all 10 courses, 3 random lessons each, every step + quiz) | 0 problems |
| `node scripts\check-track.mjs` (10 tracks) / `node scripts\verify-learn-examples.mjs` | all ok / 278 passed, 0 failed, 248 skipped (no runner) |
| LIVE download QA against the real GitHub release `content-v1` (`scripts\live-content-qa.mjs`) | all passed: 2.27 GB plan in 671.8 s (3.46 MB/s), split Wikibooks 3.38 GB in 959 s, Study answers from the downloaded model, pause/resume, cancel, network drop, offline |
| LIVE auto-update on the real `app-feed` (0.2.0 -> 0.2.1 test) | passed (download + verify 2.4 s, restart 7.3 s) |
| Performance (3 runs) | window visible in about 0.41 s (warm), idle 402 MB working set / 254 MB private, 7 processes |
| Lite installer, silent per-user install into a temp folder | exit 0 in 2.2 s, hash = repo build, 5/5 engine smokes, e2e lite phase 11/11, `scripts\installed-smoke.mjs` 7/7, silent uninstall removed everything |
| Full installer, silent per-user install | exit 0 in 44 s, 16.87 GB, hash = repo build, full e2e **131/131** against the installed copy, smoke 7/7, silent uninstall ok |

## Where things are

- Repo: `C:\Users\Arjun\Prism` (GitHub `arjunsinghmehrsort-cell/Prism`, branch `main`).
- **Lite installer (small, needs internet for optional content):** `C:\Users\Arjun\Prism-Setup-Lite.zip` (434 MB) = folder `C:\Users\Arjun\Prism-Setup-Lite`. Also on GitHub: Release **`app-v0.2.0`** (`Prism-Setup-Lite.zip`, downloaded back and SHA-256 compared: `745B955A6BCED82B69E0B87682927F47BB8274243B5E598BFE28174BE7681982`).
- **Full offline installer (USB / disc, 17.15 GB):** folder `C:\Users\Arjun\Prism-Setup` (`Prism-Setup.exe` + `payload\`, includes the AI models and offline libraries; keep the folder together).
- Known-good backups: `C:\Users\Arjun\Prism-known-good\` (newest `2026-12-18-0230-v0.2.0-final`: prism.exe, both setup exes, Lite zip, update zip, latest.json, README with hashes).
- Engines and content staging (outside git): `C:\Users\Arjun\prism-engines`; sample files `C:\Users\Arjun\prism-demo-files`; WebView2 installer cache `C:\Users\Arjun\prism-installer-assets`.
- GitHub Releases: `content-v1` (catalog `content-manifest.json`, 31 assets: models, packs, split parts), `app-feed` (`latest.json` + `prism-update-0.2.0.zip`, signed), `app-v0.2.0` (Lite installer zip).
- **Update-signing private key: `C:\Users\Arjun\Prism-secrets\update-signing.key`** (outside the repo; `.gitignore` also blocks `*.key`, `Prism-secrets/`, token files). Never commit or print it. Without it nobody can publish an update that installed copies will accept; back it up somewhere safe. The public key is embedded in `src-tauri/src/update-public-key.txt`.

## How it works (short)

- **Content (D34/D36):** `src/content-manifest.json` (also embedded in the exe) lists models and packs with sizes and SHA-256. `src-tauri/src/content.rs` downloads from the allow-listed GitHub hosts with HTTP Range resume, joins split parts, verifies hashes, checks free disk, and writes state to `content-state.json`. UI: `src/SetupWizard.tsx` (Capabilities), `src/ContentSettings.tsx` (Settings). Test hooks: `PRISM_CONTENT_URL`, `PRISM_CONTENT_DATA_DIR`, `PRISM_ENGINE_DIR`, `PRISM_MANIFEST_PATH`.
- **Auto-update (D35):** `src-tauri/src/update.rs` + `src/AboutUpdates.tsx`/`src/useUpdates.ts`. Feed = release `app-feed`. Checks size, SHA-256, ed25519 signature over the zip digest, allowed zip contents, version (no downgrade). A copy of the exe runs as the apply helper, swaps files, starts the new version and rolls back if it does not report started within 60 s. Publish with `scripts\make-update-release.ps1 -Version X.Y.Z -ExePath <final prism.exe> -OutDir <dir> -NotesFile <file> -Upload -TokenFile <token file>` (pass `-ExePath` and `-OutDir` explicitly).
- **Release exe must be built with `npx tauri build --no-bundle`.** Plain `cargo build --release` produces an exe without the embedded UI.
- Engine discovery order: `PRISM_ENGINE_DIR` -> `prism-engines` beside the exe -> `%LOCALAPPDATA%\Prism\prism-engines` -> PATH.
- Installer: `installer/PrismSetup.cs` (C# WinForms, built by `installer\build.ps1`); switches `/user /silent /nolaunch /dir=PATH /log=FILE /uninstall /purge`. Packaging: `scripts\package-release.ps1` (full), `-Lite`, and `-SingleFile` (one exe with the Lite payload inside).

## Test and build commands (Windows, one at a time)

```powershell
$env:PATH += ";$env:USERPROFILE\.cargo\bin"; $env:CARGO_BUILD_JOBS = 32
npm run check
cd src-tauri; cargo clippy --all-targets -- -D warnings; cargo test; cd ..
npx tauri build --no-bundle
node scripts\e2e-windows.mjs                 # real app, 131 checks; PRISM_E2E_LITE_ONLY=1 / PRISM_E2E_ONLY=<regex> to filter
node scripts\e2e-update.mjs                  # update scenarios (E2E_ONLY=<regex>)
node scripts\ui-tour.mjs shots-tour          # screenshots + layout lint
node scripts\learn-sweep.mjs shots-learn 3
node scripts\installed-smoke.mjs <installed prism.exe>
node scripts\verify-content-manifest.mjs     # manifest vs the real release assets
node scripts\live-content-qa.mjs             # ~35 min, downloads ~6 GB from GitHub (set PRISM_QA_EXE for an installed copy)
```

Run only one build/e2e/installer test at a time (they share ports and the exe).

## NOT verified (cannot be checked from here — say so honestly in the demo)

- All-users (`C:\Program Files\Prism`) install of THIS build through the UAC prompt (the owner's earlier all-users install is still on this PC; only per-user installs of 0.2.0 were run). A read-only all-users install shows "use the installer" instead of self-updating (tested with a read-only folder).
- The WebView2-missing branch of Setup (WebView2 is already on this PC).
- Windows SmartScreen / Defender on another PC (installers and exe are unsigned).
- The native Windows Save dialog (the e2e bypasses it).
- Speed on an old i3/i5 8 GB laptop (all timings are from the Ryzen 9 5950X dev PC).
- Live download of the very large "High" AI tier and the biggest packs were measured only through the content-v1 QA run described above (Small, Balanced, Wikibooks); other packs are covered by manifest hash checks, not by a download.

## Next steps

1. Owner: revoke the GitHub token that was used tonight and create a new one if needed; back up `Prism-secrets\update-signing.key`.
2. Owner: run the demo once from the USB copy with Wi-Fi off (see `docs/MORNING-REPORT.md` for the order).
3. After the teacher review: Code Lab (`docs/CODE-LAB-PLAN.md`, planned only), more field packs (`docs/FIELD-PACKS.md`), Linux/macOS (D1).
4. To ship a fix: change, run the whole gate, `npx tauri build --no-bundle`, publish with `make-update-release.ps1` (bump the version in `Cargo.toml`, `tauri.conf.json`, `package.json`, `package-lock.json` first), and rebuild the installers.

## Pinned engines (R9)

| Engine | Version | Source |
|---|---|---|
| FFmpeg | N-130073-g2a475454f8-20261216 GPL (libx264, libmp3lame, libvorbis) | github.com/BtbN/FFmpeg-Builds win64-gpl |
| qpdf | 12.4.3 msvc64 | github.com/qpdf/qpdf |
| Tesseract | 5.5.3.20260724 + tessdata_fast eng | UB Mannheim build, extracted |
| llama.cpp | b13373 CPU x64 | github.com/ggml-org/llama.cpp |
| Models | Qwen2.5 0.5B / 1.5B / 3B Instruct Q4_K_M (SHA-256 in the manifest) | huggingface.co/Qwen |
| Kiwix | kiwix-tools 3.8.1 | download.kiwix.org |
| Rust crates added for updates | `ed25519-compact =2.6.1`, `zip =9.9.0` (plus `sha2 =0.11.3`, `reqwest =0.12.28`, `windows 0.62.2`) | crates.io |
| WebView2 standalone installer | 1.3.327.23 (Microsoft-signed) | `prism-installer-assets` |

## Good to know

- The command bar fills tool defaults; Study and AI writing keep their state when you navigate; every tool shows its result in the app before saving. Merge Videos joins by path with stream copy (tested with two ~115 MB clips: 230 MB in 0.4 s).
- Zoom is Ctrl+Plus / Ctrl+Minus only (D30). `navigate()` now scrolls to the top when the screen changes (bug found by the UI tour).
- Do not name two files in `src` the same apart from letter case. Prism writes one per-user registry value (`HKCU\Software\Classes\AppUserModelId\dev.prism.workspace`) so Windows accepts notifications.
- Known limits: Sign PDF places a picture of a signature (not a certificate signature); editor PDF export drops inline bold/italic; the small AI models can be weak, and the screen tells users to check facts; Code Lab (running code in Prism) is PLANNED only.
