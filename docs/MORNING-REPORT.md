# Morning report, 18 December 2026

**Prism 0.2.0 is finished, tested, and pushed to GitHub.** Nothing I tested is broken. A few things could only be checked by you (listed at the bottom, "Not verified").

## What goes on the USB stick

- **Copy the whole folder `C:\Users\Arjun\Prism-Setup`** (17.15 GB). Run `Prism-Setup.exe` inside it. It needs no internet, ever. It has the AI models and the offline libraries inside.
- Use a USB stick of **32 GB or more, formatted exFAT or NTFS** (FAT32 cannot hold files this big). Keep `Prism-Setup.exe` and the `payload` folder together.
- Also put `C:\Users\Arjun\Prism-Setup-Lite.zip` (434 MB) on the stick, as a small spare. It is the same app without the big downloads, and it is also on GitHub: <https://github.com/arjunsinghmehrsort-cell/Prism/releases/tag/app-v0.2.0>.
- Backup of everything (newest known-good): `C:\Users\Arjun\Prism-known-good\2026-12-18-0230-v0.2.0-final`. The old `Prism-Demo` folders are from before tonight; do not use them.

## Suggested demo order (Wi-Fi OFF the whole time)

1. Install from the USB stick (about 1 minute for the Lite, about 45 seconds of copying for the full one on this PC). Open Prism. Show **Settings > About & updates**: version 0.2.0.
2. **Tools hub**: Merge PDF, then Compress Video or Merge Videos, then Photo to Text. Show the result preview before saving.
3. **Command bar** (Ctrl+K): type "Resize images to 800px and convert to WebP", approve the plan.
4. **Learn to code**: CSS or HTML lesson, press Try it, answer the question, press "Ask AI".
5. **Study tutor**: add `lecture.pdf` from the Examples folder, ask a question, show the "References: ... p.N" line, then the offline library lookup.
6. **AI writing**, **Document editor** (export DOCX), **Planner**, **Focus timer**.
7. Only if the teacher asks about internet: turn Wi-Fi on, open **Capabilities** (choose fields and AI size to download) and **Settings > About & updates > Check for app updates**.

## What was done tonight

All 10 steps from the brief were done. In plain words:

- **The download catalog was checked against GitHub** (twice). All 31 files on the `content-v1` release match: 26 entries, 6 split files, 0 failures.
- **Real downloads from GitHub were tested with the real app.** A Computer Science + Electrical + Small AI setup (2.27 GB, 20 files) took 11 minutes at 3.5 MB/s, and every file passed its checksum. The very big split Wikibooks library (3.38 GB) took 16 minutes and joined correctly. Pause/Resume, Cancel, a dropped connection, and "no internet" all behaved well and showed friendly messages. The downloaded AI answered a question about a PDF with page references.
- **Prism now updates itself** (new Settings > About & updates). Updates are signed with a secret key that only lives on this PC. Prism checks once a day when online, shows what is new, and installs only when you press Update. If a new version does not start, it goes back to the old one automatically. I tested: bad signature, damaged file, old version, a failed update, and a read-only folder. I also did a **real update from the real GitHub feed** (0.2.0 to 0.2.1 in about 7 seconds). The feed now holds 0.2.0.
- **Bugs found and fixed tonight:** (1) Resume only restarted one file instead of the whole setup; (2) screens opened half-scrolled after switching screens at small sizes or zoom; (3) a race that could hide the "updated" message; (4) a test script that wrongly flagged JavaScript lessons that really teach the word `undefined`.
- **Code Lab** (running Python/Java/C/C++ inside Prism) is still only a plan: `docs/CODE-LAB-PLAN.md`. It is not built, as agreed.

## Every test result (final build, 18 December 2026)

| Test | Result |
|---|---|
| Unit tests (`npm run check`) | 152 of 152 pass; type check and web build clean |
| Rust checks | `clippy -D warnings` clean; 29 of 29 tests pass (28 plus one new test that proves the file-preview address only serves files Prism registered) |
| Real-app test, round 1 | **131 of 131** |
| Real-app test, round 2 (right after) | **131 of 131** |
| Auto-update tests (local fake feed) | 9 of 9 |
| Screenshot tour (16 screens x dark, light, small window, small light, 125% zoom) | 80 of 80 clean, 0 errors |
| Learn sweep (all 10 courses, lessons walked step by step) | 0 problems |
| Course files / code examples | 10 of 10 courses valid; 278 code examples ran, 0 failed |
| Speed | window visible in about 0.4 seconds; idle memory about 400 MB |
| Lite installer, installed silently, tested, removed | worked; e2e 11 of 11 on the installed copy; removal left nothing behind |
| Full installer (17 GB), installed silently, tested, removed | worked in 44 seconds; **full e2e 131 of 131 on the installed copy**; removal clean |
| Lite zip uploaded to GitHub and downloaded back | identical byte for byte (SHA-256 `745B955A...81982`) |
| Security sweep | no token, private key or e-mail address in anything pushed; the secret folders are ignored by git |

The installed `prism.exe` is the exact same file as the one tested (SHA-256 `1A748819...8D6CD3`).

## Not verified (I could not check these from this PC)

- Installing for **all users** (the Windows permission "Yes" button) with this new version. Only "just for me" installs were run. Your older all-users Prism in `C:\Program Files\Prism` is still there and untouched (I did not test installing over it).
- Setup on a PC **without WebView2** (this PC already has it).
- What **Windows SmartScreen / Defender** says on another PC. The installers are not code-signed; if Windows warns, click **More info > Run anyway**.
- The real **Windows Save dialog** (the automatic test cannot click it): save one file by hand once.
- **Speed on an old i3/i5 laptop with 8 GB**. All speeds above are from this fast PC.
- The word file `Prism-Project-Report.docx` was generated and its structure checked (17 tables, valid XML), but I could not open it in Word to look at it. Please glance at it once. The older copy is kept as `Prism-Project-Report-2026-12-17.docx`.

## What you must do

1. **Revoke the GitHub token** I used (GitHub > Settings > Developer settings > Personal access tokens). I deleted my copy of the token file and never saved it anywhere, but it was shared in chat, so revoke it. Make a new one only when you want to publish another update.
2. **Back up the update key** `C:\Users\Arjun\Prism-secrets\update-signing.key` somewhere safe (not on the USB stick and not on GitHub). If you lose it, Prism copies already installed can never accept a new update (they would need a fresh install).
3. Practise the demo once with Wi-Fi off, and save one file through the normal Windows Save window.
4. Optional: try the Lite or Full installer on another Windows PC (`docs/TESTING-ON-ANOTHER-PC.md`).

## Where to read more

`docs/HANDOFF.md` (current state), `docs/NIGHT-LOG.md` (every step with times), `docs/DECISIONS.md` (D35 and D36 are new), `docs/PROJECT-REPORT.md` and the Word copy in `C:\Users\Arjun\Prism-Report`.

---

## Update 0.2.1 (morning of 18 December 2026)

- **Fixed: files ended up in C:\Windows\System32.** The Save window opened where Windows was started from. Now Prism saves to **Downloads\Prism** (or the folder you pick in **Settings > Save files to**), tells you the full path and has a **Show in folder** button. It never replaces a file (it adds " (2)").
- **Fixed: two Prism entries.** Setup now offers **Replace the old version** (default) and keeps your files and downloads. If the old all-users copy needs administrator rights, Setup says how to remove it (Settings > Apps).
- No more Windows error pop-ups if an engine file is damaged; Prism shows a plain message instead.
- Installer folder for the demo: **C:\Users\Arjun\Downloads\Prism-Setup-0.2.1**. Version 0.2.1 is not published on GitHub (no token); installed copies still see 0.2.0 as the newest.
- Tests: 152 unit, 36 Rust, 139 real-app checks, 17 installer-replace checks, installed full copy 7/7 smoke + 9/9 save checks. Details: docs/HANDOFF.md.
