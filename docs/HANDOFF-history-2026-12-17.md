# Prism handoff

Last updated: 2026-12-17, 08:45. Rules: `CLAUDE.md`. Owner decisions: `docs/DECISIONS.md`.

## Night lead verification

- 00:15 IST: Simple English Wikipedia passed SHA-256 at 1,094,936,257 bytes. Confirmed the Lite model against Hugging Face's published file digest. The pinned set is 22 ZIMs and three GGUFs, totaling 17,713,725,576 bytes before engines, installer and demo files. Computer Science Wikipedia, Wikibooks and Mathematics Q&A are still transferring. Local Kiwix search on the verified CS Q&A returned an article. The final interview fix keeps scoring locked while AI feedback is pending and clears the previous answer on advance. The four Edge viewport/theme combinations passed that interaction with a simulated delayed reply, and TypeScript passed.
- 00:10 IST downloads: CS Q&A passed SHA-256 at 276,947,968 bytes and the queue opened Computer Science Wikipedia next. Independently checked the older six DevDocs archives (C, C++, JavaScript, Java, PostgreSQL and Python) and Physics against their Kiwix SHA-256 sidecars. All seven matched. The Mathematics Q&A transfer resumed through the official Kiwix redirect after the first mirror slowed, preserving the existing partial and keeping one writer.
- 00:08 IST, final Learn review: all ten courses loaded. `npx tsx --test tests/learn.test.ts` passed 11/11, and `node scripts/verify-learn-examples.mjs` reported 87 passed, zero failed, and 133 skipped without a matching runner. Spot-checked eight MCQs per course and traced four Python, four Java, and four SQL outputs. Edge also confirmed the CSS preview actually applied the heading color and quiz explanations filled the AI question field. Flagged two two-row SQL lessons and missing local media assets in three HTML lessons to the parent, who owns course edits.
- 00:05 IST, AI tiers: the queue verified the 1.5B and 3B Qwen2.5 GGUFs against SHA-256. Benchmarked `llama-server.exe` at `-t 4 -tb 4 -c 4096 -ngl 0` on the Ryzen 9 5950X, with a warm server and three streamed runs per tier using the same insertion-sort prompt (128-token limit). Median generated tokens/s and time to first text token were Lite **74.62 tok/s, 226 ms**, Balanced **32.86 tok/s, 365 ms**, Quality **17.16 tok/s, 703 ms**. This is a four-thread measurement on the development PC. Balanced remains the default above the 5 tok/s threshold.
- 00:05 IST downloads: the queue verified freeCodeCamp and started CS Q&A. Computer Science Wikipedia is next in the same lane. The Simple Wikipedia, Wikibooks, and Mathematics Q&A files were growing. Package after the required archives are verified.
- 00:03 IST, Learn UI: `npm run dev` and automated Edge checks passed at 1280×860 and 760×580 in dark and light. Checked course cards, topic list, locked Medium, examples and explanations, quiz pass, actual sandboxed HTML render, JavaScript flowchart, the Basic interview unlocking Medium, today's interview, and eco mode with blur disabled. Fixed compact topic navigation, scroll position when switching screens, the three-question daily result label, and AI access from quiz and interview review. Tested seven courses present at this checkpoint. The T3 preview could open Prism but could not draw the requested sizes, so viewport checks used an isolated Edge profile.
- `node --check scripts/e2e-windows.mjs` and TypeScript `tsc --noEmit` passed. Added seven Learn checks covering entry, Medium lock, quiz pass, code explanations, iframe render through CDP, a real local AI explanation, and today's interview. Release and portable execution are owned by the parent after the remaining courses arrive.
- Added the D23 Mathematics Q&A archive omitted from the original queue as a separate, single-writer transfer. Its source checksum and expected size (7,417,271,999 bytes) were retrieved before the transfer. The queue verified the Mathematics Wikipedia archive at 23:57:41. FreeCodeCamp precedes CS Q&A and Computer Science Wikipedia in its lane. A replacement OpenCode `ensure.ps1` had relaunched excluded downloads; stopped its curl writers, disabled that launcher, and removed the two files again.

- 23:53 IST progress check: the CS queue logged verified SHA-256 results for the 1.5B model and seven new DevDocs archives. NumPy finished while the check was in progress. The 3B, Mathematics and pandas transfers were active. A separate OpenCode keeper was still writing LibreTexts and Wikibooks; stopped that keeper and its curl children, disabled its launcher, and removed the two excluded LibreTexts partials. The allowed Wikibooks partial is available for the CS queue to resume.
- Learn review is underway. `npx tsx --test tests/learn.test.ts` passed 4/4 with C, JavaScript and Python present. The example runner passed 43 JavaScript and C examples, skipped one browser example and the 22 Python lessons, and reported zero failures. Reviewed eight sampled MCQs per present course and traced Python type conversion, for loops, dictionaries and file handling against their expected output. Learn CSS has more than 1,000 nonblank lines. Next, review incoming tracks while their writers finish.

## Goal

A Windows installer for Prism that works offline with no errors for the college demo: 30 file tools, command bar, study tutor, local AI writing, editor and planner.

## Works (verified)

- `npm run check`: 30/30 tests, type check and production web build pass (Windows, Node 24). `cargo clippy --all-targets` is clean.
- Toolchain: Rust 1.100.1 MSVC, VS 2022 Build Tools 17.14 (C++), Windows SDK 10.0.26100.
- **MSI**: `src-tauri\target\release\bundle\msi\Prism_0.1.0_x64_en-US.msi` (287 MB, includes the WebView2 offline installer).
- **E2E on the real release prism.exe** (`node scripts\e2e-windows.mjs`): 16/16 pass. It covers all engines through Rust IPC, 6 tools through the UI, and the command bar, with no page errors.
- **Demo bundle** `C:\Users\Arjun\Prism-Demo` (1.16 GB): Prism-Portable (exe + engines), Installer (MSI + install-engines.ps1), Demo-Files, START-HERE.txt. Rebuild with `scripts\package-demo.ps1`.
- Engine discovery: `PRISM_ENGINE_DIR` → `prism-engines` beside the exe → `%LOCALAPPDATA%\Prism\prism-engines` (no admin, for the MSI install) → PATH.

- **E2E is now 23 checks** (adds Study import/ask/OCR/summarize-all/state survives navigation/Kiwix, AI writing fix + undo, editor and planner persistence across reload). 23/23 pass in three modes (2026-12-16):
  - normal (`PRISM_ENGINE_DIR`)
  - discovery from `%LOCALAPPDATA%\Prism\prism-engines` (after `install-engines.ps1`)
  - **the portable copy** `Prism-Demo\Prism-Portable\prism.exe` with only its own engines
- Study answers and summaries now always end with a visible "References: lecture.pdf p.N" line, because the 0.5B model rarely cites pages itself.
- `install-engines.ps1` reports all 5 engines OK. Its earlier false FAIL for Local AI came from PS 5.1 turning stderr into an error; fixed by running checks through `cmd`.

## Low-end performance (target i3/i5 10th gen, 8 GB RAM), measured 2026-12-16

- Idle Prism process tree: **377 MB working set, 200 MB private**, 7 processes. Peak during the full e2e: about 2.1 GB, inflated by the test harness pushing base64 files into the page.
- The AI server stays warm between questions and is stopped after 5 idle minutes. It uses physical cores minus one, at most 4 threads. An auto-mode model that fails to load falls back to the next tier.
- Library search uses ONE kiwix-serve for all selected ZIMs (it used to start one process per ZIM). Incomplete or damaged ZIMs are skipped by a header and size check.
- A Windows job object kills every engine process when Prism exits or crashes. 0 orphans, verified.
- E2E: **56/56** on the release build.

## In progress (2026-12-17, 00:40, lead: Claude Opus; ChatGPT is out of credits until about 02:05)

- [x] Learn section built and wired in: ten courses, 12 Basic and 10 Medium topics each. The smoke build passed 63/63 real-app checks, including 7 for Learn (reported by the ChatGPT lead).
- [x] AI tiers verified by SHA-256. Benchmark at 4 threads: Lite 74.6, Balanced 32.9, Quality 17.2 tokens/s. This was on the dev PC, so an i3 will be slower. Balanced stays the default.
- [x] New static three-facet logo (owner request). MSI and prism.exe rebuilt at 00:26 with it.
- [x] Full e2e on that 00:26 build: 63/63 passed.
- [x] Lesson pictures (src/learn/preview.ts, tests/learnPreview.test.ts): the HTML examples name files that did not exist, so Run showed broken images. The preview now uses built-in drawings. A new e2e check covers it. NOT in the 00:26 build, so a rebuild is required.
- [x] MCQ review, first half (java, excel, css, cpp, sql): the lead solved all 330; every answer key was right. Fixed two ambiguous questions, four unclear ones, one C++ flowchart, and two SQL lessons with too few rows. Gemini also corrected several lesson facts before its quota ended. The non-quiz text in these five courses was only partly reviewed.
- [x] Today's interview now has "Show the lesson example" on each question, because some questions refer to "the example". Quiz options keep their spaces. npm test 48/48 and the web build pass; real-app test pending a rebuild.
- [x] MCQ review, second half: Gemini reviewed all five courses and found nothing to fix; the lead then checked all 330 answer keys. All 660 keys are now lead-checked.
- [x] 00:46: build with all fixes passed npm test 48/48, clippy, cargo test 3/3, MSI build and real-app e2e 64/64. Known-good copy (exe + MSI): C:\Users\Arjun\Prism-known-good\2026-12-17-0044.
- [x] 00:50: lead checked real-app screenshots of Learn. Fixed: the code font drew >= as one symbol, quiz heading spacing, streak wording. prism.exe rebuilt; **the MSI has NOT been rebuilt with this**.
- [x] Step 1b (02:24): ChatGPT reviewed all text of java, excel, css, cpp, sql. The lead read the whole diff, kept the real corrections, put about 100 over-technical edits back into simple wording, and fixed two flowcharts it had broken and four lessons that disagreed with their quizzes. Examples: 109 passed, 0 failed.
- [x] 02:31 FINAL BUILD: npm test 48/48, clippy clean, cargo test 3/3, MSI rebuilt, e2e 64/64, Prism-Demo repackaged (18,414,037,481 bytes), portable e2e 64/64. Known-good copy: C:\Users\Arjun\Prism-known-good\2026-12-17-0235. Night plan finished; see docs/MORNING-REPORT.md. Next: the owner reviews.
- [x] Java examples: 22/22 run with JDK 21 and match. For reruns set PRISM_JDK to the jdk-21... folder in the session scratchpad `jdk` folder (testing only, never shipped).
- [x] ALL downloads complete and SHA-256 verified (01:24). Engine pack: 18.1 GB.
- [x] 01:31: MSI and exe rebuilt with all fixes; e2e 64/64; Prism-Demo repackaged (18,414,030,815 bytes, limit 25,000,000,000); e2e on the portable copy with its own engine discovery 64/64. Known-good copy: C:\Users\Arjun\Prism-known-good\2026-12-17-0131. The MSI was built but NOT installed (needs the owner's UAC click).

## Next steps

1. Owner: install the MSI once on the demo PC (needs a UAC click), then run `install-engines.ps1`. The lead can't click UAC.
2. Manually check the native save dialog once. The e2e avoids it because it blocks automation.
3. Wi-Fi-off rehearsal using START-HERE.txt.

## How to build (this network)

Tauri's downloader times out here. Start the local mirror (`node %TEMP%\tauri-mirror-server.mjs %TEMP%\tauri-mirror`, which serves the curl-downloaded WiX zip) and set
`TAURI_BUNDLER_TOOLS_GITHUB_MIRROR_TEMPLATE=http://127.0.0.1:8765/<owner>/<repo>/releases/download/<version>/<asset>`, then `npx tauri build --bundles msi`.
WiX is now cached in `%LOCALAPPDATA%\tauri\WixTools-3.14.1`, so later builds may not need the mirror.

## Demo bug fixes (2026-12-16, from Sonnet review, lead verified)

- The command bar fills tool defaults (`router.ts` sanitize). Before, "compress video" and "watermark pdf" crashed.
- Plan review shows editable fields, so missing values such as the PDF password can be entered.
- Study and AI writing keep sources, answers and drafts when you navigate away.
- Real error text everywhere (`errorMessage` in `platform.ts`). Tauri string errors were being hidden.
- Encrypted or invalid PDFs show "password-protected, use Unlock PDF first" or "not a readable PDF".
- Single-column CSV converts. Non-Latin watermark and editor-PDF text shows a clear message.
- Save-dialog cancel no longer shows "exported". Save dialogs have extension filters.
- Rewrites over 2,000 characters are refused, and "Undo rewrite" was added. "Summarize all" covers every source.
- Study import buttons are keyboard reachable. Dropping a file outside a drop zone no longer navigates the window.
- The Esc-twice command bar lock is fixed. A poisoned Rust job lock now recovers.
- The editor PDF and DOCX exports no longer drop root-level text or ignore line breaks.
- `npm run check`: 30/30 tests pass, plus the type check and build.

## Blocked / risks

- **The PC slept from about 18:02 to 23:32 on 2026-12-16**, which paused every download. A keep-awake background task (SetThreadExecutionState, not a power-setting change) now runs. It times out after 2 hours, so re-start it during long overnight work. The `cs.stackexchange` ZIM ended incomplete (6 MB, curl exit -1) and must be re-downloaded. Incomplete ZIMs are skipped by the app.

- **Tauri's built-in downloader times out on this network (`timeout: global`)**, while curl works. Workaround: download the tools with curl into `%LOCALAPPDATA%\tauri\` (folders `NSIS` and `WixTools`). The `TAURI_BUNDLER_TOOLS_GITHUB_MIRROR` env var also exists.
- **NSIS installer dropped.** Defender flags Tauri's `nsis_tauri_utils` plugin as `Trojan:Win32/Suschil!rfn` (a heuristic, likely a false positive). An installer could trip Defender on the demo PC. We ship an **MSI (WiX)** plus a **portable folder** instead.

## Engine versions (fill after verification)

| Engine | Version | Source |
|---|---|---|
| FFmpeg | N-130073-g2a475454f8-20261216 GPL (libx264, libmp3lame, libvorbis) | github.com/BtbN/FFmpeg-Builds `latest` win64-gpl |
| qpdf | 12.4.3 msvc64 | github.com/qpdf/qpdf v12.4.3 |
| Tesseract | 5.5.3.20260724 + tessdata_fast eng | github.com/tesseract-ocr/tesseract 5.5.3 (UB Mannheim installer, extracted) |
| llama.cpp | b13373 CPU x64 | github.com/ggml-org/llama.cpp b13373 |
| Model | Qwen2.5-0.5B-Instruct Q4_K_M, SHA-256 74a4da8c…a9db verified | huggingface.co/Qwen |
| Kiwix | kiwix-tools 3.8.1, verified with the current CS demo libraries | download.kiwix.org |

The first engine pack was 853 MB. The current pack is staged at `C:\Users\Arjun\prism-engines`. Lead verified functionally on 2026-12-16: MP4→MP3, OCR read "Prism works offline" exactly, qpdf AES-256 encrypt and decrypt, llama answered in under 1 s, Kiwix search returns `/content/` links in the format `local.rs` parses.

## Sol continuation (2026-12-17)

- Fixed four React course validation issues and corrected the wording of two C quiz questions. Reviewed eight MCQs each in C, HTML, JavaScript, Python and React. The frontend production gate passed with the five completed courses (42 tests). Windows Cargo Clippy and Rust tests passed (3 tests).
- Added Python to the example runner and verified 65 executable examples across Python, C and JavaScript. The runner skipped 45 examples that need a different environment.
- Free-model workers own the missing CSS, SQL, Java, Excel and C++ tracks. The existing Sol lead handles Learn UI review, end-to-end coverage and the existing download queue. The integrated MSI and portable checks follow the content and UI reviews.
- Verified the current downloads were freeCodeCamp, Mathematics Q&A, Simple English Wikipedia and the 3B model. Removed the stale chemistry archive from the previous portable bundle. Packaging rejects biotech, LibreTexts, biology, chemistry and medicine archives before copying any files.
- The Claude quota handback check is scheduled for 03:05 India time. Keep the current work moving if Claude is still rate-limited.

### Windows release verification

- The smoke release executable passed all 63 real-app checks, including seven Learn checks. It was built before the final C++ and Excel course files arrived.
- The complete catalog now contains all ten courses. All 47 npm tests pass. Added a catalog test for all ten courses and their exact topic and interview counts. Example checks passed for 87 executable examples and 22 SQL examples using SQLite. Java and Excel sample outputs were spot-checked by hand. Learn UI checks also passed in Edge at 1280?860 and 760?580 in both themes.
- The full Windows MSI is being built. Re-run the 63 checks with the ten-course assertion, then verify the portable bundle with engine discovery.
- The archived CS-and-Biotech download task is closed. Ignore its old missing-file list. The active queue is CS-only and has verified the 3B model and freeCodeCamp. Larger CS archives remain in progress.
- An earlier download worker reported changing the Windows AC sleep timeout to Never. The active High performance plan currently reports Never. The previous setting has not been confirmed.

## Release verification after Opus

- The 02:31 demo remains available in `C:\Users\Arjun\Prism-Demo`. Its MSI and portable executable match the known-good backup. All 131 packaged engine files, including 22 ZIM archives and three AI models, match the staged files by SHA-256.
- The 30-tool portable app passed 64/64 checks again with external WebView2 traffic sent to a closed local proxy and loopback left available. This left the machine's Wi-Fi settings intact.
- The MSI was extracted. Its executable launched, showed the current logo in both themes and differed from the portable executable only in Tauri's three-byte installer-type marker. The MSI includes the standalone WebView2 installer. Actual MSI installation and the normal Windows Save dialog still need an interactive Windows check.
- The owner asked to complete the remaining tools from the original plan. The next build adds PDF page numbering, UUIDs and text case conversion, with a fix for ZIP files whose entries have the same Windows filename after extraction flattens their paths. New unit tests pass. The existing demo bundle stays intact while the new build is tested.
- For the next tool batches, use the original plan as an inventory and reuse features already covered by Study, AI Writing, the editor and the planner. The remaining work includes PDF signing and JPEG export, more image and media operations, file and spreadsheet converters, text diff and Markdown, calculators, focus timer, reminders, and writing actions. The earlier CS-only decision still applies.

### Expanded Tools Hub

- 40-tool gate passed 77/77 Windows checks. Video resize, GIF duration and dimensions, and both video and audio speed changes were checked in the real app.
- 46-tool gate passed 85/85 Windows checks. It adds the calculators, XML conversion, Wi-Fi QR and side-by-side text comparison. Fixed WebView2 accepting malformed XML by recognizing its XHTML parser error element. Also fixed duplicate ZIP output names and verified PDF numbering on all four page rotations.
- 47-tool gate passed 87/87 Windows checks (adds CSV ↔ XLSX). Copy: `C:\Users\Arjun\Prism-known-good\2026-12-17-47-tools` (exe and source).

### 50-tool build (Opus lead, 2026-12-17, 03:50): verified

**Results:** 75/75 unit tests, type check and web build, Clippy clean, 4/4 Rust tests, MSI built, **105/105** real-app checks on the release exe, and **105/105** on the portable copy using only its own engines with outside web traffic sent to a closed proxy.

**Where it is**
- New bundle: `C:\Users\Arjun\Prism-Demo-50` (18,414,429,151 bytes, limit 25,000,000,000).
- The older 30-tool `C:\Users\Arjun\Prism-Demo` is untouched. The owner decides when to replace it.
- Known-good copy (exe, MSI, source): `C:\Users\Arjun\Prism-known-good\2026-12-17-50-tools`.

**Added**
- Sign PDF: draw or type a signature, then click or drag it on a page preview. Correct on rotated pages. This is a picture of a signature, not a certificate-based digital signature.
- Blur Images, BMP and ICO output, resize by percentage.
- Markdown to HTML with a live preview. HTML inside the Markdown is shown as text, and linked pictures become a note, so the page is safe and works offline.
- Focus timer (new sidebar item): 25/5/15 by default, adjustable, long break after four sessions, daily count. It keeps running on other screens, after a page reload, and while minimized (all tested). It is saved, so it should also survive closing Prism, but that was not tested.
- Reminders: planner tasks and the timer show a message on any Prism screen plus a Windows notification. Prism must be open or minimized. If Windows blocks notifications, the planner says so.
- AI writing: 20 actions in three groups, with the draft box and results now above the sources.
- Document editor: document font (Arial, Times New Roman, Courier New) and text size, used in the DOCX and PDF exports. The suite now checks the exported bytes.

**Good to know**
- New package: `marked` 18.4.0 (MIT), pinned. `windows` 0.62.2 and `winreg` 0.56.0 were already in the lockfile through Tauri.
- Prism writes one per-user registry value (`HKCU\Software\Classes\AppUserModelId\dev.prism.workspace`, DisplayName) so Windows accepts notifications from the portable copy. No admin rights.
- Do not name two files in `src` the same apart from letter case (Windows would mix them up). The timer logic is `timerState.ts` and its screen is `FocusTimer.tsx`.
- For an offline run of the suite: `PRISM_E2E_OFFLINE=1`. To test a bundle's own engines: `PRISM_E2E_DISCOVER=1`.

**Not done, or needs a person**
- Never tested by hand: MSI installation (UAC click), the real Windows Save dialog, and seeing the notification on the demo PC (Focus Assist can hide it; use Planner > Test reminder).
- Not timed on an i3/i5 with 8 GB RAM.
- The editor's PDF export keeps headings and lists but drops bold, italic and underline inside a paragraph. DOCX keeps them.
- The 1.5B model sometimes explains things weakly (its recursion example was poor) or adds a detail to an email. The screen tells users to check facts.
- Plan item 65 (voice commands) was an optional bonus and is not built. Item 63 (biotech tutor) is excluded by D23.

## One-click Windows installer (2026-12-17, owner request: "complete app, install in a single step")

**What it is.** `installer/PrismSetup.cs` builds `Prism-Setup.exe` with the C# compiler that ships with Windows (no SDK; `installer/build.ps1`). Layout beside it: `payload\app\` (prism.exe, prism-engines, Examples) and `payload\webview2\` (Microsoft-signed WebView2 installer, only run if WebView2 is missing). `scripts/package-release.ps1` stages everything into `C:\Users\Arjun\Prism-Setup` (hard-links the 17 GB of engines, so no extra disk). The Tauri MSI/NSIS are no longer the way to ship (NSIS flagged by Defender; MSI cannot carry 17 GB).

**User flow.** Double-click Prism-Setup.exe → Windows permission prompt (Yes) → window installs by itself (progress bar, time left) → "Open Prism". Installs to `%ProgramFiles%\Prism` for all users. If the prompt is declined, Setup offers "install just for me" (`%LOCALAPPDATA%\Programs\Prism`, no admin). Creates Start menu + desktop shortcut, an Apps & features entry and `Uninstall.exe`. Re-running resumes (files already copied are skipped; partial files are `.prism-part`). Picks another drive if the default one is short of space; shows clear messages for missing payload, full disk, unreadable disc. After copying it starts every engine once (smoke test) and warns if one cannot start. Switches for testing: `/user /silent /nolaunch /dir=PATH /payload=PATH /purge /log=FILE /uninstall`. Log: `%TEMP%\Prism-Setup.log`.

**Verified (Windows 11, this PC):** silent per-user install into a path with spaces (50 s, 142 files, all 5 engines start); real-app e2e on that installed copy 104/105, the one miss being the PDF-formatting check (the source already had the fix, the exe was stale); rebuilt exe passes 105/105 from the repo; silent uninstall removes folder, both shortcuts and the registry key; GUI install screenshots checked (found and fixed the hidden "Open Prism" button); owner's real run took the "just for me" fallback and finished with "Prism is ready". Gate: npm run check, 76/76 unit tests, clippy clean, cargo test 4/4.

**Not verified:** the all-users (Program Files) install, because it needs someone to accept the Windows permission prompt; the WebView2-missing branch (WebView2 is already on this PC); Defender/SmartScreen reaction on another PC (Setup is unsigned); the native Windows Save dialog.

**Known-good:** WebView2 installer is cached at `C:\Users\Arjun\prism-installer-assets` (Evergreen standalone x64, 1.3.327.23, Microsoft signature valid).

## Session 2026-12-17: usability pass

- **Zoom:** Ctrl+Plus / Ctrl+Minus now zoom the app (`src/zoom.ts`); the level is saved in localStorage under `prism.zoom`, with a row in Settings and the `core:webview:allow-set-webview-zoom` capability. Ctrl+0 is deliberately NOT bound — the owner asked for only the two keys.
- **Fonts:** Inter, Plus Jakarta Sans and JetBrains Mono via `@fontsource-variable`; exact versions pinned in `package.json`.
- **In-app result previews for tools** (`src/previews.tsx`): crop with a drag box, trim with a video player and range, rotate and resize with before/after (resize shows both sizes), an output preview for audio, video, image and the first page of a PDF, plus QR and Wi-Fi images. CSP now allows `media-src blob:` so previewed media plays.
- **Learn content rewritten into "format 2" small lessons:** one-line intro, 4-5 points, one example, one flowchart, one question. Validator is `validateSmallLesson` in `src/learn/types.ts`, checked by `scripts/check-track.mjs`. Brief in `docs/learn-micro-brief.md`; the old courses are backed up in `docs/learn-old/`.
- **Learn lesson UI** is now step-by-step (Learn / Example / Flow / Question) with a one-question-at-a-time quiz.
- **Study tab simplified** to one ask box, add PDF/photo, paste notes and a collapsible offline library lookup. Joining document, daily planner and focus timer deliberately left unchanged (owner request).
- Added `scripts/ui-shots.mjs` for screenshots.

**Verification status (honest):**
- **Learn content (all 10 courses in format 2):** `scripts/check-track.mjs` passed for all 10 tracks (`java`, `python`, `c`, `cpp`, `javascript`, `html`, `css`, `react`, `sql`, `excel`); `node scripts/verify-learn-examples.mjs` passed 278, failed 0, skipped 248 (HTML, CSS, React, Excel, SQL, and browser JS have no runner in that script); 51 of 52 SQL examples ran cleanly in `node:sqlite` (1 skipped for MySQL-specific syntax). Fixed two generic `yes`/`no` decision branch labels in `src/learn/tracks/cpp.json` (`cpp-if`, `cpp-if-else`). Spot-checked 2–3 lessons per course for accuracy and beginner tone; full line-by-line review of all ~500 rewritten lessons was not done.
- **Build and automated tests:** `npm run check` passed 91/91 unit tests, `tsc --noEmit`, and `vite build`. `cargo clippy --all-targets` is clean and `cargo test` passed 4/4. `npx tauri build --no-bundle` built `src-tauri\target\release\prism.exe`.
- **Real-app E2E (`node scripts/e2e-windows.mjs`):** **110/110** passed on the rebuilt `prism.exe`, including the new crop editor, trim editor, simplified Study screen (fixed `Study: Kiwix lookup to source` in `scripts/e2e-windows.mjs` to stop looking for the removed `ZIM archive path` field), all 10 Learn courses/steps/quiz/flow/Ask AI/daily interview, zoom shortcuts, and 0 uncaught page errors.
- **Visual check (`scripts/ui-shots.mjs` at 1280×1200):** Inspected `learn-course`, `lesson-learn`, `lesson-example`, `lesson-flow`, `lesson-quiz`, and `study` screenshots in dark mode; layout is clean and uncramped (light mode, small-window widths, and running `tools`/`zoom` screenshots in `ui-shots.mjs` were not re-captured this pass).
- **Installer staging:** `scripts/package-release.ps1` built `Prism-Setup.exe` (48 KB) and staged `C:\Users\Arjun\Prism-Setup` (17.14 GB). Copied `Prism-Setup.exe` and `prism.exe` to `C:\Users\Arjun\Prism-known-good\2026-12-17-0845-usability`.
- **Not verified in this pass:** Installing/running the newly rebuilt `Prism-Setup.exe` (only the earlier installer build was run end-to-end), all-users Program Files UAC install, the WebView2-missing branch, Defender/SmartScreen on another PC, and the native Windows Save dialog.
- **Merge Videos** tool added (reorder clips, merged preview player before saving); real-app e2e now **115/115** on `src-tauri\target\release\prism.exe` built 2026-12-17 09:06.
- **CSS Try-it sample page fix:** Learn > CSS > Example > Try it now runs the CSS against a sample HTML page (red heading, badge, card, menu) instead of showing source text. Checked by eye in `scripts/ui-shots.mjs` scenario `css-tryit` (`C:\Users\Arjun\Prism\shots-css\css-tryit.png`, 1280×1200). Card/menu sit below the 260 px iframe fold, scroll inside the preview to see them.
- **Installer rebuilt** at 09:23 (`scripts/package-release.ps1` → `C:\Users\Arjun\Prism-Setup`, 17.14 GB). Known-good copy: `C:\Users\Arjun\Prism-known-good\2026-12-17-0923-merge-video-css`.
- **Unverified items unchanged:** MSI/UAC install, WebView2-missing branch, Defender/SmartScreen on another PC, native Windows Save dialog. Not committed.
- **Merge Videos fast join:** joins by file path with lossless stream copy when clips match (re-encode fallback with notice); no 150 MB cap for desktop file-picker media (1 GB for dragged files); stale errors clear on file change.
- **E2E:** 119/119 passed on this build (run by the previous worker; not re-run in this packaging pass).
- **Installer rebuilt** at 09:49 (`scripts/package-release.ps1` → `C:\Users\Arjun\Prism-Setup\Prism-Setup.exe`, 49,152 bytes). Known-good copy: `C:\Users\Arjun\Prism-known-good\2026-12-17-0949-merge-fast` (`Prism-Setup.exe` + `prism.exe`). Unverified items unchanged; not committed.

## Session 2026-12-17: Lite installer & optional content downloader (D34)

- **Manifest (`src/content-manifest.json`, `src/content-manifest.schema.json`, `src/contentManifest.ts`):** Seed manifest with real byte sizes and SHA-256 hashes from `C:\Users\Arjun\prism-engines` (3 models, 8 fields, 22 ZIM packs + `tessdata-eng`), TypeScript types, validator, and deduplicating size helpers. Bundled into both the frontend and Rust binary; only refreshes from `releaseBaseUrl` (`https://github.com/arjunsinghmehrsort-cell/Prism/releases/latest/download`) when the user presses **Check for updates**.
- **Rust download engine (`src-tauri/src/content.rs`, `src-tauri/src/engines.rs`, `src-tauri/src/local.rs`, `src-tauri/src/main.rs`):** Commands for manifest load/refresh, state persistence (`content-state.json` under app data dir), free-disk-space precheck (`GetDiskFreeSpaceExW`), queued downloads with HTTP `Range` pause/resume, progress events, SHA-256 verification, split-part joining, atomic moves into `<engine_dir>\models`, `\zim`, or `\tessdata` (with `%LOCALAPPDATA%\Prism\prism-engines` fallback when installed in read-only `Program Files`), content removal, and strict host allow-listing (`github.com` release URLs + `objects.githubusercontent.com` + `release-assets.githubusercontent.com`, or `PRISM_CONTENT_URL` in tests).
  - **Pinned crates (R9):** `sha2 = "=0.11.3"`, `reqwest = "=0.12.28"` (`blocking`, `json`, `native-tls`), `windows = "0.62.2"` (`Win32_Storage_FileSystem` feature added).
- **App UI (`src/SetupWizard.tsx`, `src/ContentSettings.tsx`, `src/contentClient.ts`, `src/Study.tsx`, `src/Learn.tsx`, `src/main.tsx`, `src/style.css`):** Skippable first-run `Set up Prism` wizard (choose fields -> choose Small/Balanced/High AI tier with plain explanations and sizes -> download with pause/resume/cancel), Settings > `Content & models` (installed sizes, add by field or pack, remove, switch AI tier, Check for updates, total disk used), friendly `Install an AI model in Settings > Content & models` and `Add libraries` links in Study/Learn/AI Writing, and full browser/dev mock path.
- **Packaging (`scripts/package-release.ps1 -Lite`, `installer/PrismSetup.cs`, `scripts/make-release-assets.ps1`):** `-Lite` builds `Prism-Setup-Lite.exe` without `models` or `zim` and packages `Prism-Setup-Lite.zip` (< 2 GB); full offline `package-release.ps1` remains unchanged. `make-release-assets.ps1` splits files > 1.9 GB into `.part001`, `.part002`, ..., computes SHA-256 hashes, and writes `content-manifest.json` (no uploads or tokens used).

**Verification status (honest):**
- **Automated gate (all run after final code/CSS edit):**
  - `npm run check`: **146/146** unit tests passed (`tests/contentManifest.test.ts` 37/37, `tests/contentClient.test.ts` 5/5, plus all existing tests), `tsc --noEmit` and `vite build` clean.
  - `cargo test`: **16/16** Rust tests passed (including 5 new tests in `content::tests` with a local TCP HTTP server covering manifest/allowlist, disk space check, download+checksum rejection, Range resume + split-part join, and 404/403/offline error mapping).
  - `cargo clippy --all-targets -- -D warnings`: clean.
  - `npx tauri build --no-bundle`: built `src-tauri\target\release\prism.exe`.
  - `node scripts/e2e-windows.mjs`: **127/127** passed (all 119 existing checks + 8 new checks against a local HTTP server via `PRISM_CONTENT_URL`: wizard sizes, skip & missing-model/library banners, corrupted checksum rejection, valid ZIM download + Study visibility, pause & HTTP `Range` resume, content removal, offline error handling, 0 page errors).
- **Screenshots (`scripts/ui-shots.mjs` scenarios `settings`, `wizard` at 1280×900):** Inspected `settings-content.png`, `wizard-fields.png`, and `wizard-models.png` after fixing `.model-option` size-pill and muted-caption CSS; layout is clean and uncluttered.
- **Lite installer & asset splitter:** `scripts/package-release.ps1 -Lite` built `C:\Users\Arjun\Prism-Setup-Lite` (0.65 GB, verified `Prism-Setup-Lite.exe` present and `models`/`zim` excluded) and `C:\Users\Arjun\Prism-Setup-Lite.zip` (433.7 MB). `scripts/make-release-assets.ps1` verified on a synthetic 2,500-byte split test (`-MaxPartBytes 1024` -> 3 parts + validated `content-manifest.json`).
- **Unverified / pending:**
  - Running `Prism-Setup-Lite.exe` end-to-end on a clean Windows PC and downloading real assets from GitHub Releases (not yet uploaded; owner will upload).
  - Running `scripts/make-release-assets.ps1` on the full 17+ GB `C:\Users\Arjun\prism-engines` pack (tested on synthetic data only).
  - Re-running `scripts/package-release.ps1` in full offline mode after this change (only `-Lite` was run).
  - Real-world light-mode / 760×580 screenshots of the new wizard & Settings (only 1280×900 dark mode inspected).
  - Existing unverified items unchanged (all-users Program Files UAC install, WebView2-missing branch, Defender/SmartScreen on another PC, native Windows Save dialog). Not committed.

**Delegation / provider limits:** the lead delegates bulk work to other accounts and free OpenCode models (`hy4-flash-free`, `deepseek-v4.1-flash-free`). On 2026-12-17 Codex and the first Antigravity account hit quota; Antigravity resets in about 63 hours.

## Session 2026-12-17: Capabilities page, profile-driven setup & `content-v1` manifest

- **Capabilities nav & full-page setup (`src/SetupWizard.tsx`, `src/main.tsx`, `src/style.css`):** Added top-level **Capabilities** sidebar item (next to Tools hub, Learn to code, Study tutor). On first run (or via **Start over**), opens the full-page profile screen:
  - Left column: multi-select study fields, multi-select goals (`Learn to code`, `Study with the AI tutor`, `Use the tools (PDF/image/video)`, `Write documents`), starting language selector (9 languages; HTML & CSS included default; Python/Java/C/C++ tagged `runs code in Prism after a one-click download - coming soon` with no fake download), and AI model tier selector.
  - Right column (**Your Prism** live panel): updates live with selected AI model (tier name, size, RAM needed, speed/quality), deduplicated per-field libraries & sizes, total download vs free disk, **Increase AI capability** upgrades (Small → Balanced → High), and field suggestions (e.g. `Learning electrical? Add the Electrical / Electronics library`).
  - Sticky bottom bar with **Set up Prism for my needs** (reusing the existing download engine, progress, pause/resume/cancel UI) and **Skip for now** on first run. After setup, shows installed items with Remove/Upgrade and **Add more later**.
- **RAM-based recommendation (`src-tauri/src/content.rs`, `src-tauri/Cargo.toml`, `src/contentManifest.ts`, `src/contentClient.ts`):** Added `GlobalMemoryStatusEx` (`Win32_System_SystemInformation`) to expose `totalRamBytes` in `ContentStateView` and `recommendModelTier` / `recommendModelId` (`<4 GB -> Small`, `4–8 GB -> Balanced`, `>=8 GB -> High` as default selection only).
- **Learn & Settings integration (`src/Learn.tsx`, `src/ContentSettings.tsx`):** Starting language choice highlights that course in Learn (`Your start`) and is stored/editable in Settings > Content & models, which also links to Capabilities. All 51 tools remain usable with nothing downloaded.
- **Manifest hosting (`src/content-manifest.json`):** Updated `releaseBaseUrl` to `https://github.com/arjunsinghmehrsort-cell/Prism/releases/download/content-v1`; all model and ZIM asset names match `C:\Users\Arjun\prism-engines` (`docs/content-v1-assets.md` did not exist yet). `PRISM_CONTENT_URL` override preserved.

**Verification status (honest):**
- `npm run check`: **151/151** unit tests passed (including 5 new profile-to-plan, RAM tier, language tag, and `content-v1` manifest tests in `tests/contentManifest.test.ts`), `tsc --noEmit` and `vite build` clean.
- `cargo clippy --all-targets -- -D warnings`: clean.
- `cargo test`: **16/16** Rust tests passed.
- `npx tauri build --no-bundle`: built `src-tauri\target\release\prism.exe`.
- `node scripts/e2e-windows.mjs`: **129/129** passed on the rebuilt `prism.exe` (0 uncaught page errors), including Capabilities nav & first-run profile, Electrical selection & AI upgrade updating the live panel, Skip for now, local-server download via `Set up Prism for my needs`, checksum rejection, Range pause/resume, and removal.
- **Screenshots (`scripts/ui-shots.mjs`):** Inspected `capabilities-dark.png` (1280×900), `capabilities-light.png` (1280×900), `capabilities-narrow.png` (760×580), and `settings-content.png` (1280×900); fixed sticky bottom bar background transparency (`var(--bar)` + blur) and re-verified all three Capabilities shots.
- **Unverified / not run in this pass:** Re-running `scripts/package-release.ps1` / `Prism-Setup-Lite.exe`, downloading real assets from GitHub `content-v1` release (not uploaded here), and previous unverified items (all-users UAC install, WebView2-missing branch, Defender/SmartScreen, native Windows Save dialog). Not committed or pushed.
