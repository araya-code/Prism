# Auto-update plan (owner request, 2026-12-17)

Status: **planned, not started.** Build after the content manager (downloader) lands: it reuses the same download engine, checksum code and GitHub Releases hosting.

## Goal
When the PC is online, Prism can see that a newer version exists on GitHub and offer "Update available". The user clicks Update; Prism downloads, verifies and installs it, and restarts. Prism must never go out of date. It must still work fully offline (R8): the update check is optional, runs in the background, never blocks the app, and can be switched off in Settings.

## Design (to confirm when work starts)
- **Release feed:** each app release is a GitHub Release tagged `app-vX.Y.Z` with assets `prism-update-X.Y.Z.zip` (new `prism.exe` + changed files, normally ~15 MB), `latest.json` (version, notes, url, bytes, sha256, ed25519 signature, min supported version).
- **Check:** at most once a day and on the Settings button "Check for updates"; one small HTTPS request to the GitHub Releases API / `latest.json`. No personal data sent (no user id, no file names); only the standard request. Offline or error = silent, with a friendly message only when the user pressed the button.
- **Security:** updates are signed with an ed25519 key. The public key is embedded in the app; the private key stays only with the owner (never in the repo). The app refuses unsigned or mismatched files (SHA-256 + signature). Only allow-listed hosts (github.com release URLs and objects.githubusercontent.com).
- **Apply:** download to a temp folder, verify, then a small updater helper (or the existing Prism-Setup.exe with a new `/update` switch) waits for Prism to exit, replaces `prism.exe`, keeps user data, relaunches. Per-user and all-users installs both supported. If anything fails the old version stays and keeps working (rollback).
- **Engines and content:** engines, AI models and libraries are updated through the content manifest (`content-manifest.json`), not through the app update; the manifest can add new fields and tools content without a new app build.
- **UI:** Settings > About: current version, "Check for updates", "Check automatically" toggle (asked once in the first-run wizard), release notes, progress and a clear Restart button.
- **Tests:** local fake feed server (env override `PRISM_UPDATE_URL`) for e2e: newer version offered, bad signature rejected, corrupted file rejected, offline silent, update applied and version changes after restart. Windows first.

## Owner steps needed later
Create the signing key pair (the helper script will do it), keep the private key safe, and upload each release's assets to GitHub Releases (the lead can do it with a token the owner provides).
