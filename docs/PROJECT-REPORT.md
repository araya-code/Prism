# Prism — Project Report

**Target Platform:** Windows 10 / 11 (64-bit, x64)  
**Version:** 0.1.0  
**Target Audience:** Computer Science students (offline-first desktop workspace)  
**Repository:** `C:\path\to\Prism`

---

## 1. Executive Summary & Problem Statement

### What Prism Is
**Prism** is a self-contained, offline-first desktop workspace built for **computer science students** on Windows 10 and Windows 11 (64-bit). Rather than requiring an internet connection, cloud accounts, or a collection of separate utilities, Prism packages everything into a single desktop application:

- **51 offline file, PDF, image, media, and data tools** with in-app previews before saving
- An **approval-based natural-language command bar** that chains up to three tools together
- A **10-course interactive coding curriculum** (*Learn to code*) with **516 small lessons**, flowcharts, quizzes, and a daily interview
- An **offline Study tutor** that reads PDFs, photos (via OCR), and **22 offline Kiwix reference libraries** using a local AI model
- An **AI writing assistant** (20 academic and coding presets), a **rich-text document editor** (DOCX and PDF export), a **daily planner** with Windows notifications, and a **focus timer**

### The Problem It Solves
Students working in hostels, labs, libraries, or low-connectivity environments face three common problems:

1. **Cloud dependency and privacy risk:** Most "free" PDF, image, and media converters upload student assignments, IDs, or lecture notes to remote servers, impose file-size paywalls, or require constant Wi-Fi.
2. **Tool fragmentation:** Converting a video, OCR-ing a whiteboard photo, merging PDFs, checking a Python syntax rule, and drafting a report normally require half a dozen separate programs or browser tabs.
3. **Hardware and setup barriers:** Installing Python, FFmpeg, Tesseract, local LLM servers, and offline encyclopedias manually is error-prone. Prism solves this by bundling all engines, local AI models, and offline libraries behind a single-click Windows installer that runs with **zero internet access at runtime**.

---

## 2. Complete Feature List

### 2.1 Tools Hub (51 Offline Tools)
All 51 tools are defined in `src/catalog.ts` across four categories. Every tool previews its output inside the app before writing a file to disk.

#### PDF Tools (13 tools)
| Tool | Description |
| --- | --- |
| **Merge PDF** | Combine PDFs in the order you choose. |
| **Split PDF** | Save each selected page as its own PDF. |
| **Compress PDF** | Optimize PDF streams and remove unreferenced data (uses `qpdf`). |
| **Rotate PDF** | Turn selected pages by 90, 180, or 270 degrees. |
| **Rearrange PDF** | Keep, remove, or reorder pages using a page list. |
| **Images to PDF** | Turn photos or scans into a single PDF. |
| **PDF to Images** | Export selected pages as PNG or JPEG images. |
| **Extract PDF Text** | Save selectable text with page numbers. |
| **Watermark PDF** | Place a subtle text watermark on every page. |
| **Add PDF Page Numbers** | Number every page in a PDF from a starting number. |
| **Sign PDF** | Draw or type your signature and place it on a page preview (visual signature image, rotation-aware). |
| **Protect PDF** | Encrypt a PDF with a password (uses `qpdf`). |
| **Unlock PDF** | Remove encryption using the existing password (uses `qpdf`). |

#### Image Tools (13 tools)
| Tool | Description |
| --- | --- |
| **Resize Images** | Set a target width or percentage and preserve the aspect ratio (shows before/after dimensions). |
| **Compress Images** | Reduce image size with JPEG or WebP encoding. |
| **Crop Image** | Keep a rectangle from the original image using an interactive drag-box preview. |
| **Rotate or Flip Images** | Change orientation (90°, 180°, 270°, flip horizontal/vertical) in a batch. |
| **Convert Images** | Convert images to PNG, JPEG, WebP, BMP, or Windows icon (ICO). |
| **Grayscale Images** | Convert color images to grayscale. |
| **Pixelate Images** | Give an image a blocky effect without changing its dimensions. |
| **Blur Images** | Soften an image or hide details with a configurable pixel radius. |
| **Round Profile Photo** | Crop a centered circle with transparent corners. |
| **Watermark Images** | Place text at the bottom of each image. |
| **Extract Image Palette** | List prominent image colors as hex codes. |
| **Add Image Border** | Frame an image with a solid hex color. |
| **Photo to Text** | Extract English text from photos and screenshots (uses `tesseract` OCR). |

#### Media Tools (9 tools, all powered by `ffmpeg`)
| Tool | Description |
| --- | --- |
| **Compress Video** | Re-encode video as H.264 MP4 using a configurable CRF quality setting. |
| **Trim Media** | Save a clip from an audio or video file using an interactive range/player preview. |
| **Extract Audio** | Save the audio track from a video as MP3. |
| **Convert Media** | Convert to MP4, MP3, WAV, OGG, or AAC. |
| **Mute Video** | Export a video without an audio track. |
| **Resize Video** | Lower a video's resolution (1080p, 720p, 480p, 360p) while keeping aspect ratio and audio. |
| **Video to GIF** | Make an animated GIF from the start of a video. |
| **Change Playback Speed** | Speed up or slow down a video or audio file (0.5x–2x) while keeping pitch. |
| **Merge Videos** | Join multiple video clips into one MP4 in chosen order (uses lossless stream copy when streams match, with automatic re-encode fallback). |

#### File & Data Tools (16 tools)
| Tool | Description |
| --- | --- |
| **CSV ↔ JSON** | Convert CSV with headers or a JSON array of objects. |
| **Create ZIP** | Bundle multiple files into one archive. |
| **Extract ZIP** | List files in a ZIP and save them individually (safely handles duplicate flattened filenames). |
| **Generate QR Code** | Create a PNG QR code from a URL or text. |
| **Generate Password** | Generate a random password (12–128 characters) using device randomness. |
| **Word Count** | Count words, characters, and reading time. |
| **Generate UUID** | Create random version 4 identifiers offline. |
| **Convert Text Case** | Convert text to `UPPERCASE`, `lowercase`, `Title Case`, `camelCase`, or `snake_case`. |
| **Unit Converter** | Convert lengths, weights, and temperatures. |
| **Number Base Converter** | Convert integers between binary, octal, decimal, and hexadecimal. |
| **CGPA Calculator** | Compute weighted CGPA from `credits, grade point` lines on a configurable scale. |
| **XML ↔ JSON** | Export XML elements, attributes, and text as JSON, or convert back to XML. |
| **CSV ↔ Excel** | Create an `.xlsx` workbook from CSV, or export the first worksheet as CSV. |
| **Markdown to HTML** | Write Markdown with a live sanitized preview and save as a standalone HTML page. |
| **Wi-Fi QR Code** | Create a Wi-Fi QR image for WPA/WPA2 Personal or Open networks. |
| **Compare Text** | Compare two text versions side by side and highlight added and removed lines. |

### 2.2 Approval-Based Command Bar
At the top of the Tools Hub, users can type natural-language commands such as *"Resize images to 800px and convert to WebP"* or *"Merge PDFs"*. `src/router.ts` parses the prompt into a structured plan of **up to 3 sequential steps**, fills safe defaults for missing options, and presents the plan with editable fields for **explicit user approval** before any file is modified.

### 2.3 Learn to Code (10 Courses, 516 Topics)
The **Learn to code** workspace (`src/Learn.tsx`) provides a W3Schools-style, beginner-friendly curriculum designed specifically for offline study. Every course has **Basic** and **Medium** levels (no Advanced level, per owner decision D24), where **Medium** unlocks only after passing the **Basic** level interview.

| Course | Track ID | Basic Topics | Medium Topics | Total Topics |
| --- | --- | --- | --- | --- |
| **C** | `c` | 30 | 26 | 56 |
| **C++** | `cpp` | 37 | 24 | 61 |
| **CSS** | `css` | 28 | 20 | 48 |
| **Excel** | `excel` | 26 | 21 | 47 |
| **HTML** | `html` | 26 | 22 | 48 |
| **Java** | `java` | 33 | 20 | 53 |
| **JavaScript** | `javascript` | 32 | 29 | 61 |
| **Python** | `python` | 29 | 21 | 50 |
| **React** | `react` | 29 | 21 | 50 |
| **SQL & MySQL** | `sql` | 30 | 22 | 52 |
| **Total (10 courses)** | — | **290** | **226** | **516** |

Each lesson follows the **"format 2" small-lesson structure** (`validateSmallLesson` in `src/learn/types.ts`), presented step by step:
1. **Learn:** A one-line introduction and 4–5 concise bullet points.
2. **Example:** One focused code/formula example with line-by-line explanations. HTML and CSS lessons include a sandboxed **Try it** live preview using built-in offline illustrations (`src/learn/preview.ts`).
3. **Flow:** A visual flowchart for logic-based topics.
4. **Question:** A one-question-at-a-time quiz check.
5. **Interviews & Ask AI:** Level interviews unlock Medium; **Today's interview** picks up to 6 questions from studied topics and tracks a consecutive-day streak in `localStorage`. An offline **Ask AI** button lets students ask the local model to explain any lesson line or quiz question.

### 2.4 Study Tutor
The **Study tutor** (`src/Study.tsx`) is a focused, single-ask-box workspace where students can:
- Import **PDFs** (text extracted with page numbers), **photos/screenshots** (OCR via Tesseract), or **pasted notes**.
- Search **22 bundled offline Kiwix ZIM libraries** (Computer Science, Mathematics, Physics, Wikibooks, Simple English Wikipedia, freeCodeCamp, and DevDocs programming references) from a collapsible library lookup panel.
- Ask questions answered by the local AI model, which always includes a `References:` line citing exact source names and page numbers. If the local AI is unavailable, Prism falls back to an **extractive summary/answer** from the retrieved chunks.

### 2.5 AI Writing
The **AI writing** mode provides **20 presets** (`src/writingPresets.ts`) organized into three groups:
- **Improve your draft (8):** Rewrite, Shorten, Expand, Fix grammar, Improve essay, Academic tone, Professional tone, Casual tone (replaces draft and supports **Undo rewrite**; enforces a 2,000-character rewrite limit and 5,000-character draft limit).
- **Write from a topic (7):** Outline, Paragraph, Assignment, Formal email, Cold email, Project report outline, Presentation outline.
- **Explain (5):** Summarize, Key points, Explain simply, Explain code, Fix code.

### 2.6 Document Editor
The **Document editor** (`src/Workspace.tsx`) offers a clean rich-text editor with headings, bold, italic, underline, ordered/unordered lists, selectable document fonts (**Arial**, **Times New Roman**, **Courier New**), and sizes (**10–16 pt**). Title, style, and draft content persist automatically in `localStorage`. Documents export to **DOCX** (preserving inline formatting) and **PDF**.

### 2.7 Daily Planner & Windows Reminders
The **Daily planner** (`src/Workspace.tsx`, `src/plannerStore.ts`, `src/reminders.ts`) tracks tasks with due dates/times and completion state across reloads. When a task is due and Prism is open or minimized, Prism displays an in-app banner and triggers a native **Windows toast notification** (`src-tauri/src/notify.rs`).

### 2.8 Focus Timer
The **Focus timer** (`src/FocusTimer.tsx`, `src/timerState.ts`) implements a Pomodoro-style timer with defaults of **25 min focus / 5 min short break / 15 min long break**, automatically offering a long break after 4 focus sessions and counting completed sessions per day. The timer continues running across tab switches and page reloads.

### 2.9 Zoom, Themes & Eco Mode
- **Whole-App Zoom:** `Ctrl + +` and `Ctrl + -` step through zoom levels from `0.7` to `3.0` (`src/zoom.ts`), saved in `localStorage` (`prism.zoom`) and also adjustable in Settings. (`Ctrl + 0` is intentionally unbound per owner decision D30.)
- **Themes:** Frosted "liquid glass" **Dark** theme (default, per D22) and **Light** theme.
- **Eco Mode:** Disables backdrop blur effects to keep the UI smooth on 4-core / 8 GB RAM laptops with integrated graphics.

---

## 3. System Architecture

Prism uses a **single-process-tree desktop architecture**:
- **Frontend:** React 18.3, TypeScript 5.8, Vite 6.4, bundled with local `@fontsource-variable` fonts (Inter, Plus Jakarta Sans, JetBrains Mono) and client-side libraries (`pdf-lib`, `pdfjs-dist`, `docx`, `jspdf`, `marked`, `papaparse`, `qrcode`, `@zip.js/zip.js`, `read-excel-file`, `write-excel-file`).
- **Desktop Shell:** Tauri 2 + Rust (`src-tauri/src/`), which manages native file dialogs, IPC commands, `prismfile:` media streaming, Windows notifications, a Windows Job Object for child process cleanup, and external CLI/HTTP engines.

### 3.1 Bundled Open-Source Engines & Pinned Versions
Engine versions are pinned and recorded in `docs/HANDOFF.md`:

| Engine | Pinned Version | Role in Prism | Upstream Licence |
| --- | --- | --- | --- |
| **FFmpeg** | `N-130073-g2a475454f8-20261216` (x64 GPL, `libx264`, `libmp3lame`, `libvorbis`) | All 9 video/audio tools | GPLv2 / GPLv3 |
| **qpdf** | `12.4.3` (msvc64) | PDF compression, AES-256 encryption, decryption | Apache-2.0 |
| **Tesseract** | `5.5.3.20260724` + `tessdata_fast` (`eng`) | Photo/screenshot OCR | Apache-2.0 |
| **llama.cpp** | `b13373` (CPU x64, `llama-server.exe`) | Local AI inference server | MIT |
| **Kiwix Tools** | `3.8.1` (`kiwix-serve.exe`) | Offline ZIM library search server | GPLv3 |

*(Note: Client-side libraries such as `pdf.js`, `pdf-lib`, and `marked` are bundled directly via `npm` in `package.json`.)*

### 3.2 Local AI Tiers & Offline Libraries
- **Three Built-in Qwen2.5 Tiers** (`src-tauri/src/local.rs`):
  - **Lite (`prism-lite`):** Qwen2.5-0.5B-Instruct Q4_K_M (`prism-qwen.gguf`) — ~74.62 tok/s, 226 ms TTFT*
  - **Balanced (`prism-balanced`, default):** Qwen2.5-1.5B-Instruct (`prism-qwen-1.5b.gguf`) — ~32.86 tok/s, 365 ms TTFT*
  - **Quality (`prism-quality`):** Qwen2.5-3B-Instruct (`prism-qwen-3b.gguf`) — ~17.16 tok/s, 703 ms TTFT*
  - *\*Benchmarked on the development PC (Ryzen 9 5950X) with `llama-server.exe -t 4 -tb 4 -c 4096 -ngl 0`; an Intel i3/i5 will be slower.*
- **Resource & Fallback Design:** `llama-server` uses `physical_cores - 1` (clamped between 1 and 4 threads), stays warm between questions, and automatically shuts down after **5 minutes of idle time** (`MODEL_IDLE = 300s`) to free RAM. In auto mode (`prism-local`), if a tier fails to load, Prism falls back to the next installed tier. Users can also point Settings to a local Ollama instance (`127.0.0.1:11434`).
- **22 Offline Kiwix ZIM Libraries:** Stored in `prism-engines\zim\`, covering Computer Science Wikipedia, CS Q&A, Mathematics, Mathematics Q&A, Physics, Wikibooks, Simple English Wikipedia, freeCodeCamp, and DevDocs references (Python, C, C++, Java, JavaScript, PostgreSQL, Git, Bash, HTML, CSS, React, NumPy, pandas, SQLite). Combined with the three GGUF models, the pinned content set totals **17,713,725,576 bytes** before engines, installer, and example files. A single `kiwix-serve` process serves all selected ZIMs, and `zim_complete()` in `local.rs` skips incomplete/corrupt ZIM files by checking the ZIM magic header and expected file length.

### 3.3 Data Flow Diagram

```mermaid
flowchart TD
    User["Student (Windows 10/11)"] --> UI["React + TypeScript UI (WebView2)"]
    UI -->|"Pure webview tools (PDF-lib, Canvas, Zip.js, Marked)"| Preview["In-App Preview & Native Save Dialog"]
    UI -->|"Tauri IPC (invoke)"| Rust["Tauri 2 / Rust Core (src-tauri)"]
    Rust -->|"prismfile: token allow-list + HTTP Range"| UI
    Rust -->|"CLI subprocess (stdin/temp files)"| Engines["FFmpeg / qpdf / Tesseract"]
    Rust -->|"127.0.0.1 HTTP (warm server, 5m idle reaper)"| Llama["llama-server.exe (Qwen2.5 GGUF)"]
    Rust -->|"127.0.0.1 HTTP (--blockexternal)"| Kiwix["kiwix-serve.exe (22 ZIM archives)"]
    Rust -->|"Windows Toast API"| Notify["Windows Notifications"]
    Engines --> Rust
    Llama --> Rust
    Kiwix --> Rust
```

---

## 4. The One-Click Windows Installer (`Prism-Setup.exe`)

### Why a Custom C# WinForms Installer Was Built
Earlier in development, Prism used Tauri's built-in NSIS and WiX MSI bundlers. Both were replaced by a custom installer (`installer/PrismSetup.cs`) for two concrete reasons:
1. **Windows Defender false positive:** Tauri's `nsis_tauri_utils` plugin triggered a heuristic flag (`Trojan:Win32/Suschil!rfn`) in Windows Defender.
2. **Payload size (~17.14 GB):** Standard MSI packages cannot embed a 17 GB payload of AI models and Kiwix archives.

### How It Works
`installer/build.ps1` compiles `installer/PrismSetup.cs` using the `.NET Framework 4` C# compiler (`csc.exe`) that ships with Windows — requiring no extra SDK. `scripts/package-release.ps1` stages the `Prism-Setup` folder (`Prism-Setup.exe` + `payload\app\` + `payload\webview2\`, ~17.14 GB total, using NTFS hard-links on the same drive to avoid duplicating disk space).

When a user double-clicks `Prism-Setup.exe`:
1. **Elevation & Per-User Fallback:** Requests UAC elevation to install for all users in `%ProgramFiles%\Prism`. If the user declines UAC, Setup offers a **per-user fallback** into `%LOCALAPPDATA%\Programs\Prism` with no admin rights required.
2. **Disk Space & Drive Selection:** Checks free space (payload + 512 MB buffer). If the default drive is nearly full, it automatically picks the fixed drive with the most free space and notifies the user.
3. **WebView2 Check:** Checks the registry for Microsoft Edge WebView2; if missing, silently runs the bundled Microsoft-signed Evergreen standalone x64 installer (`1.3.327.23`) from `payload\webview2\`.
4. **Resumable Copy & Verification:** Copies files in 4 MB chunks to `.prism-part` temporary files, skips files already present with matching size and timestamp (allowing interrupted installs to resume), and verifies every copied file's length.
5. **Shortcuts, Registration & Smoke Test:** Copies itself as `Uninstall.exe`, creates Start Menu and Desktop shortcuts, writes standard Windows `Uninstall` registry keys (so it appears in *Settings > Apps > Installed apps*), and runs a quick startup check on all 5 engines (`ffmpeg.exe`, `qpdf.exe`, `tesseract.exe`, `kiwix-serve.exe`, `llama-server.exe`).

**Supported CLI Switches:** `/user`, `/silent`, `/nolaunch`, `/dir=PATH`, `/payload=PATH`, `/purge`, `/log=FILE`, `/uninstall` (logs to `%TEMP%\Prism-Setup.log`).

---

## 5. Repository Structure

```text
Prism/
├── .github/workflows/       # CI checks (check.yml) and multi-OS release scaffold (release.yml)
├── docs/                    # Handoff log, owner decisions, master plan, reports, and old track backups
├── installer/               # Custom C# WinForms installer (PrismSetup.cs, build.ps1, app.manifest)
├── public/                  # Static web assets
├── scripts/                 # Windows E2E suite (e2e-windows.mjs), track/example validators, packaging scripts
├── src/                     # React + TypeScript frontend
│   ├── learn/               # Learn UI styles, types, progress store, preview helpers, and 10 track JSONs
│   ├── catalog.ts           # All 51 tool definitions and categories
│   ├── router.ts            # Natural-language command bar planner
│   ├── jobs.ts              # Sequential plan execution and engine dependency checks
│   ├── engines.ts           # Frontend tool implementations and size limits
│   ├── Study.tsx            # Study tutor & AI writing UI
│   ├── Learn.tsx            # Learn to code UI
│   ├── Workspace.tsx        # Document editor & Daily planner UI
│   ├── FocusTimer.tsx       # Pomodoro focus timer UI
│   └── main.tsx             # App shell, navigation, Tools hub, Settings, theme/eco toggles
├── src-tauri/               # Tauri 2 + Rust backend
│   ├── capabilities/        # Tauri permission allow-list (default.json)
│   ├── icons/               # App icons
│   ├── src/
│   │   ├── main.rs          # IPC handlers, prismfile: protocol, Windows Job Object
│   │   ├── engines.rs       # Engine discovery, FFmpeg/qpdf/Tesseract wrappers
│   │   ├── local.rs         # llama.cpp warm server, Kiwix search, ZIM validation
│   │   └── notify.rs        # Windows toast notifications
│   ├── Cargo.toml           # Rust dependencies
│   └── tauri.conf.json      # Window config, CSP, and bundle settings
├── tests/                   # 103 frontend unit tests (*.test.ts)
├── CLAUDE.md                # Project rules (R0–R12) and build commands
├── package.json             # Frontend dependencies and npm scripts
└── README.md                # Quick-start entry point
```

---

## 6. How to Build and Run

**Prerequisites on Windows 10/11 x64:** Node.js 22+, Rust (MSVC toolchain), Visual Studio Build Tools (Desktop development with C++), and WebView2.

```powershell
# Install dependencies
npm ci

# Run frontend unit tests, TypeScript check, and Vite production build
npm run check

# Check and test Rust backend
cd src-tauri
cargo check
cargo clippy --all-targets
cargo test
cd ..

# Run in development mode with external engines staged
$env:PRISM_ENGINE_DIR = "C:\path\to\prism-engines"
npm run tauri dev

# Build release executable (without Tauri MSI/NSIS bundles)
npm run tauri build -- --bundles no-bundle
```

To build the one-click installer (`Prism-Setup.exe`) and stage the full 17 GB release folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1
```

---

## 7. Testing & Quality Gate

Prism enforces a strict automated quality gate (`CLAUDE.md` rule R6) before any release is packaged:

| Check | Command | Latest Result | Scope |
| --- | --- | --- | --- |
| **Frontend unit tests** | `npm test` (`tsx --test tests/*.test.ts`) | **103 / 103 passed** | Calculators, router, job execution, Learn tracks & progress, Markdown sanitization, BMP/ICO/PDF helpers, zoom, timer, planner reminders, editor HTML/PDF export |
| **TypeScript & Web Build** | `npm run build` (`tsc --noEmit && vite build`) | **Passed** | Strict type checking and production bundle |
| **Rust Linter & Tests** | `cargo clippy --all-targets` & `cargo test` | **Clean; 11 / 11 passed** | HTTP byte-range parsing, FFmpeg concat filters, ZIM header/size validation, library naming, Kiwix search, notification escaping |
| **Real-App Windows E2E** | `node scripts/e2e-windows.mjs` | **119 / 119 passed** (per `docs/HANDOFF.md`) | Launches real `prism.exe` with WebView2 remote debugging; tests all 5 engines via Rust IPC, UI tool workflows, Study/OCR/Kiwix, AI writing, Editor/Planner persistence, Learn courses/quizzes/flowcharts/daily interview, zoom, and 0 page errors |
| **Learn Example Runner** | `node scripts/verify-learn-examples.mjs` & `scripts/check-track.mjs` | **278 passed, 0 failed** (248 skipped without runner) | Validates all 10 track schemas and executes C, C++, Python, Java, and Node JS examples; 51/52 SQL examples verified separately in `node:sqlite` |

### Low-End Hardware & Offline Verification
- **Memory footprint (measured 2026-12-16):** Idle `prism.exe` process tree uses **377 MB working set (200 MB private)** across 7 processes.
- **Process cleanup:** A Windows Job Object (`win32job`) guarantees **0 orphaned engine processes** when Prism closes or crashes.
- **Offline verification:** The E2E suite was also run against the portable copy using its own engine discovery (`PRISM_E2E_DISCOVER=1`) and with external WebView2 traffic routed to a closed local proxy (`PRISM_E2E_OFFLINE=1`).

---

## 8. Development Process

- **Owner Decisions (D1–D33):** Recorded in `docs/DECISIONS.md`. Key milestones include targeting Windows 10/11 x64 first (D1), prioritizing quality over feature count (D3), adopting an Apple-inspired "liquid glass" UI with Dark mode as default and Eco mode for low-end PCs (D16, D21–D22), focusing strictly on Computer Science libraries (D23), adding the 10-course Learn section in small-lesson "format 2" (D24, D31), completing all 51 planned tools with in-app previews before saving (D28, D32), and building the custom C# one-click installer (D29).
- **Multi-Model Workflow:** Per `CLAUDE.md` (R0–R5, D5, D25–D27), a senior lead agent (Claude Opus) handled architecture, Rust/TypeScript fixes, builds, and code review; routine mechanical tasks (file staging, checksums, scripted checks) were delegated to `-free` OpenCode models; and additional models (Gemini, Codex, Sonnet) assisted with course reviews and overflow tasks, with every delegated change reviewed by the lead before acceptance (R4).
- **Project Rules (R0–R12):** Enforced quality-first ordering (R0), medium default reasoning effort (R0d), Windows-first verification (R1–R2), green test gates (R6), human-readable errors (R7), strict offline operation (R8), pinned open-source engines (R9), and continuous handoff documentation in `docs/HANDOFF.md` (R12).

---

## 9. Security & Privacy

1. **Offline by Design (R8):** Prism makes zero internet requests at runtime. Both `llama-server.exe` and `kiwix-serve.exe` bind strictly to `127.0.0.1` on ephemeral local ports, and Kiwix is launched with `--blockexternal`.
2. **Content Security Policy (CSP):** `src-tauri/tauri.conf.json` restricts scripts to `'self'`, blocks remote images/media, and only permits `connect-src ipc: http://ipc.localhost 'self'`.
3. **Minimal Tauri Capabilities:** `src-tauri/capabilities/default.json` grants only `core:default`, `core:webview:allow-set-webview-zoom`, `dialog:allow-open`, `dialog:allow-save`, and `fs:allow-write-file`.
4. **Sanitized Previews & Exports:** The document editor (`src/Workspace.tsx`) strips `<script>`, `<iframe>`, `<img>`, `<svg>`, and `<style>` tags; Markdown to HTML (`src/markdown.ts`) blocks scripts, unsafe links, and remote images.
5. **Token-Gated `prismfile:` Media Scheme (`src-tauri/src/main.rs`):** To preview large videos without loading them into WebView memory, Rust registers a custom `prismfile:` URI protocol backed by an in-memory `ALLOWED_FILES` map. Files are only added when explicitly picked via `register_media_paths` or generated into a managed temp directory (`register_output_file`), each keyed by a random 16-byte (`getrandom`) hex token. `serve_allowed_file` rejects empty tokens or tokens containing `/` or `\`, and serves HTTP `206 Partial Content` byte ranges capped at `MAX_STREAM_CHUNK` (4 MiB) per request.

---

## 10. Known Limitations & Unverified Items

In accordance with project rule R2, items not yet verified on a real target machine are stated explicitly:

- **All-Users UAC Install:** Only the per-user fallback (`%LOCALAPPDATA%\Programs\Prism`) and silent per-user install have been executed end-to-end; the all-users `%ProgramFiles%\Prism` path after accepting a UAC prompt has not been manually verified.
- **WebView2-Missing Branch:** The development PC already had WebView2 installed, so the automatic silent installation of `payload\webview2\` on a clean Windows 10 PC without WebView2 is **not verified** in a live run.
- **SmartScreen / Defender on Other PCs:** Both `prism.exe` and `Prism-Setup.exe` are **unsigned** (no commercial code-signing certificate). Windows SmartScreen will likely display a *"Windows protected your PC"* prompt on another PC.
- **Native Windows Save Dialog:** Automated E2E tests bypass the native OS Save dialog because it blocks headless automation; saving through the real Windows Save dialog should be checked manually once.
- **i3 / i5 8 GB RAM Timing:** Memory usage (377 MB idle) was measured on the development PC, and AI token speeds were benchmarked on a Ryzen 9 5950X. Actual response times on a 10th-gen Intel i3/i5 with 8 GB RAM are **not yet timed**.
- **Editor PDF Formatting:** Exporting from the Document editor to PDF preserves headings and lists, but drops inline **bold**, *italic*, and <u>underline</u> within a paragraph (DOCX export preserves them), and PDF export is limited to Windows-1252 characters.
- **PDF Signing:** *Sign PDF* embeds a visual image of a drawn or typed signature onto the PDF page; it is not a cryptographic certificate-based digital signature.
- **AI Accuracy:** Smaller local models (especially 0.5B Lite and 1.5B Balanced) can occasionally produce weak explanations or add minor details; the UI reminds users to verify facts.

---

## 11. Future Work

- **Linux and macOS Support:** Per owner decision D1, Linux (AppImage / `.deb`) and macOS (`.dmg`) builds are deferred until after the Windows college demonstration. `.github/workflows/release.yml` already defines the build matrix for those platforms, and `src-tauri/src/engines.rs` includes Unix `LD_LIBRARY_PATH` / `DYLD_LIBRARY_PATH` handling, though desktop notifications (`notify.rs`) and process-tree job cleanup (`kill_children_on_exit`) are currently Windows-only.
- **Code Signing:** Signing `Prism-Setup.exe` and `prism.exe` with a trusted certificate to eliminate SmartScreen warnings on third-party PCs.
