# Prism — Comprehensive Project Report

> **Document Status:** Final Academic & Technical Project Report  
> **Target Platform:** Windows 10 / Windows 11 (64-bit, x64)  
> **Application Version:** 0.2.0 (`dev.prism.workspace`)  
> **Repository URL:** `https://github.com/arjunsinghmehrsort-cell/Prism`  
> **Report Date:** 2026-12-18  

**Status Legend Used Throughout This Report:**
- **`[BUILT AND VERIFIED]`** — Implemented in the repository and directly verified by automated tests, Rust/TypeScript builds, real-app end-to-end checks, or tool runs on Windows.
- **`[BUILT BUT NOT VERIFIED]`** — Implemented in code or scripts, but a specific environment, interactive dialog, or target hardware path has not yet been tested end-to-end.
- **`[PLANNED]`** — Designed in planning documents (`docs/CODE-LAB-PLAN.md`, `docs/FIELD-PACKS.md`, `docs/DECISIONS.md`) and not yet built.

---

## Chapter 1: Title Page and Abstract

> **In one sentence:** Prism is a free, offline-first Windows desktop workspace that combines 51 file tools, a 10-course coding curriculum, a local AI study tutor, offline encyclopedias, a document editor, and a planner into one app with a small installer and optional downloadable subject packs.

### Project Identification

| Field | Details |
|---|---|
| **Project Name** | Prism |
| **Tagline** | Offline-First Desktop Tools, Coding Curriculum, and AI Study Workspace |
| **Version** | 0.2.0 |
| **Target Operating System** | Windows 10 / Windows 11 (64-bit x64) `[BUILT AND VERIFIED]` |
| **Target Hardware** | Budget student laptops (Intel Core i3/i5 10th Gen, 8 GB RAM, integrated graphics) `[BUILT BUT NOT VERIFIED]` (verified on Ryzen 9 5950X dev PC) |
| **Source Repository** | `https://github.com/arjunsinghmehrsort-cell/Prism` |
| **Content Release Channel** | `https://github.com/arjunsinghmehrsort-cell/Prism/releases/download/content-v1` (31 assets, SHA-256 each) `[BUILT AND VERIFIED]` — live downloads tested end to end on 2026-12-18 |
| **App Update Channel** | GitHub Release `app-feed` (`latest.json` + signed `prism-update-X.Y.Z.zip`) `[BUILT AND VERIFIED]` — live update tested on 2026-12-18 |
| **Installer Release** | GitHub Release `app-v0.2.0` (`Prism-Setup-Lite.zip`, 455,123,207 bytes, SHA-256 compared after download) `[BUILT AND VERIFIED]` |

### Abstract

Students in colleges, hostels, labs, and rural areas frequently work without reliable internet access, yet modern productivity and learning tools assume constant cloud connectivity. Everyday academic tasks—merging or signing PDFs, compressing lecture videos, extracting text from whiteboard photos, checking programming documentation, practising code, and revising notes—typically require paid subscriptions, privacy-invasive websites, or complex manual software installations.

**Prism** solves this problem with a single, offline-first desktop application built on **Tauri 2 (Rust)** and **React (TypeScript)**. All **51 file, PDF, image, media, and data tools**, the **approval-based natural-language command bar**, the **10-course interactive coding curriculum (526 lessons)**, the **rich-text document editor**, the **daily planner with Windows reminders**, and the **focus timer** are built directly into the core app and work immediately with Wi-Fi turned off `[BUILT AND VERIFIED]`.

Under the **final modular architecture (D34)**, Prism avoids forcing every student to download a single 17+ GB installer. Instead, a **Lite installer** (`Prism-Setup-Lite.exe`, ~433.7 MB zipped / ~0.65 GB staged) `[BUILT AND VERIFIED]` installs the core app and fast local engines, while the **Capabilities** screen lets students pick their study field (8 fields), goals, starting language, and AI model tier (**Small 0.49 GB**, **Balanced 1.12 GB**, or **High 2.10 GB**), downloading only what they need from GitHub Releases with **HTTP Range pause/resume** and **SHA-256 checksum verification** `[BUILT AND VERIFIED]`. Once downloaded, **every feature runs 100% offline** with zero telemetry and zero data leaving the PC `[BUILT AND VERIFIED]`.

---

## Chapter 2: The Problem and Why Existing Solutions Fall Short

> **In one sentence:** Students face weak internet, high subscription costs, scattered tools, privacy risks, difficult setups, and slow hardware—and existing cloud or desktop tools fail to solve all of these together.

### Plain-English Summary

Imagine a college student sitting in a hostel room or a college lab with no Wi-Fi. They need to merge three assignment PDFs, compress a lab demo video under 25 MB, read text from a photo of the blackboard, revise Python loops, and check a formula in their notes. Today, they have to open five different websites (which fail offline), pay for "Pro" PDF limits, or spend hours installing heavy developer tools.

### Specific Problems Solved by Prism

1. **Weak or Absent Internet:** Hostels, rural campuses, exam halls, trains, and restricted college labs often have no Wi-Fi or slow, metered mobile data. Cloud-only tools (Google Docs, iLovePDF, ChatGPT, Replit) stop working completely when offline.
2. **Expensive Subscriptions:** Many PDF editors, AI tutors, and coding platforms lock basic features (like merging more than two PDFs, OCR, or AI explanations) behind monthly subscriptions that students cannot afford.
3. **Scattered Tools:** A student's daily workflow spans PDFs, images, videos, spreadsheets, notes, coding practice, and task planning. Using separate apps and browser tabs wastes time and RAM.
4. **Privacy Risks:** Uploading college IDs, transcripts, personal photos, or unpublished project reports to free online converters exposes private files to unknown third-party servers.
5. **Setup Pain:** Installing FFmpeg, qpdf, Tesseract OCR, `llama.cpp`, GGUF models, and Kiwix ZIM servers manually requires command-line knowledge, PATH configuration, and troubleshooting—impossible for non-technical students.
6. **Old or Budget PCs:** Many students use 8 GB RAM laptops with integrated graphics (such as Intel Core i3/i5 10th Gen). Heavy Electron apps or giant 7B+ parameter AI models freeze these machines.
7. **Huge Monolithic Downloads:** Bundling every subject's encyclopedia and every AI model into one installer produced a **17.14 GB** package (`Prism-Setup`), which is too large for a normal internet download and wastes disk space for students who only need one subject `[BUILT AND VERIFIED]`.

### Why Existing Solutions Fall Short

| Existing Approach | Where It Fails |
|---|---|
| **Online PDF/Image Converters** | Require internet, impose file-size or daily limits, show ads, and upload private student files to remote servers. |
| **Cloud AI Chatbots** | Require internet and accounts, cost money for higher limits, and cannot search local offline textbooks or private PDFs without uploading them. |
| **Separate Desktop Utilities** | Require downloading 5–10 different installers, configuring PATH variables, and learning inconsistent user interfaces. |
| **Online Coding Portals** | Fail offline; block learners who only have a laptop in a hostel or lab without internet. |
| **Monolithic Offline Bundles** | Force a 17+ GB download even if a student only wants file tools or a single subject library. |

---

## Chapter 3: Objectives and What Prism Does (One-Page Overview)

> **In one sentence:** Prism aims to deliver a fast, private, zero-setup, offline-first study and productivity workspace on Windows that adapts to each student's field and hardware.

### Core Project Objectives

1. **100% Offline Runtime (Rule R8):** Every tool, curriculum lesson, local AI model, and library search must work with Wi-Fi turned off once installed `[BUILT AND VERIFIED]`.
2. **Modular, Field-Adaptive Delivery (D34):** Ship a small core installer and let students download only their chosen AI model tier and subject libraries via a verified, resumable downloader `[BUILT AND VERIFIED]`.
3. **Zero Technical Setup:** Bundle native engines (FFmpeg, qpdf, Tesseract, `llama.cpp`, `kiwix-serve`) inside the app directory with automatic discovery and one-click installation `[BUILT AND VERIFIED]`.
4. **Safe In-App Previews (D32):** Show visual previews (crop box, video trim player, before/after resize, PDF page preview) inside Prism before writing output files `[BUILT AND VERIFIED]`.
5. **Beginner-Friendly Coding Curriculum (D24, D31):** Teach 10 practical languages/tools from Basic to Intermediate using short lessons, flowcharts, quizzes, and a daily interview `[BUILT AND VERIFIED]`.
6. **Smooth Performance on Student Hardware (D19):** Keep idle memory low, cap AI threads, run one shared Kiwix server, offer Eco mode (disabling blur), and terminate all child processes cleanly on exit `[BUILT AND VERIFIED]`.

### One-Page Overview: What Prism Does

| Workspace Area | What It Does | Status |
|---|---|---|
| **Tools Hub (51 Tools)** | Offline PDF (13), Image (13), Media (9), and File & Data (16) tools with in-app previews before saving. | `[BUILT AND VERIFIED]` |
| **Command Bar** | Plain-English requests (e.g., *"Resize images to 800px and convert to WebP"*) turned into an editable, approval-gated 1–3 step plan. | `[BUILT AND VERIFIED]` |
| **Capabilities & Profile** | First-run and sidebar setup screen that recommends an AI model from PC RAM, calculates exact download sizes, and manages field packs. | `[BUILT AND VERIFIED]` |
| **Learn to Code** | 10 courses (526 small lessons), flowcharts, quizzes, level interviews (200 questions), daily interview with streak, HTML/CSS live Try-it editor, and Ask AI. | `[BUILT AND VERIFIED]` |
| **Study Tutor** | Import PDFs, photos (via OCR), or pasted notes; search 22 offline Kiwix ZIM libraries; ask local Qwen2.5 AI for answers with page/source citations. | `[BUILT AND VERIFIED]` |
| **AI Writing** | 20 presets across *Improve your draft*, *Write from a topic*, and *Explain*, with undo support for draft rewrites. | `[BUILT AND VERIFIED]` |
| **Document Editor** | Rich-text editor with font/size selection, local persistence, and export to DOCX and PDF. | `[BUILT AND VERIFIED]` |
| **Planner & Focus Timer** | Task list with due-date Windows toast notifications + persistent Pomodoro timer (25/5/15 min defaults). | `[BUILT AND VERIFIED]` |

---

## Chapter 4: Who It Is For and Real-World Use Cases

> **In one sentence:** Prism serves students across eight academic fields as well as rural colleges, exam aspirants, travellers, offline labs, schools, self-learners, and privacy-sensitive offices.

### Use Cases by Academic Field

Every student gets all **51 offline tools**, the **Document Editor**, **AI Writing**, **Planner**, **Focus Timer**, and **10 Learn courses** right out of the box `[BUILT AND VERIFIED]`. By selecting their field in **Capabilities**, they can also download subject-specific offline libraries `[BUILT AND VERIFIED]`:

1. **Computer Science (`cs`)**
   - *Offline Libraries:* Computer Science Wikipedia, CS Q&A (Stack Exchange), freeCodeCamp, and 14 DevDocs manuals (C, C++, Python, OpenJDK/Java, JavaScript, HTML, CSS, React, PostgreSQL, SQLite, Git, Bash, NumPy, pandas) `[BUILT AND VERIFIED]`.
   - *Concrete Offline Example:* A CS student in a hostel with no Wi-Fi learns C pointers in **Learn**, checks `malloc` syntax in **DevDocs C**, extracts text from a professor's OS lecture PDF in **Study**, asks the local AI to summarize paging with page citations, and compresses their project demo video for submission.

2. **Electrical & Electronics (`electrical`)**
   - *Offline Libraries:* Physics Wikipedia, Mathematics Wikipedia, DevDocs C, DevDocs Python (seed manifest) `[BUILT AND VERIFIED]`; `docs/FIELD-PACKS.md` also specifies Electronics/Arduino/DSP/Ham/Robotics/Engineering Stack Exchange and PhET packs `[PLANNED]` for manifest expansion.
   - *Concrete Offline Example:* An EE student converts oscilloscope screenshot batches to PDF, uses **Unit Converter** and **Number Base Converter** (binary/hex for embedded registers), looks up C bit-manipulation docs offline, and revises Fourier/physics concepts in Study.

3. **Civil Engineering (`civil`)**
   - *Offline Libraries:* Physics Wikipedia, Mathematics Wikipedia, Wikibooks `[BUILT AND VERIFIED]`; `docs/FIELD-PACKS.md` also specifies Engineering and Earth Science Stack Exchange `[PLANNED]` for manifest expansion.
   - *Concrete Offline Example:* A civil engineering student merges site-inspection photos into a single PDF report, adds a "DRAFT" watermark and page numbers, converts survey measurement CSVs to Excel (`.xlsx`), and writes the site report in the Document Editor.

4. **Mechanical Engineering (`mechanical`)**
   - *Offline Libraries:* Physics Wikipedia, Mathematics Wikipedia, Wikibooks `[BUILT AND VERIFIED]`; `docs/FIELD-PACKS.md` also specifies Engineering/Robotics/Space Stack Exchange, Chemistry Wikipedia, and PhET `[PLANNED]` for manifest expansion.
   - *Concrete Offline Example:* A mechanical student converts CAD/lab measurement tables between CSV and Excel, calculates semester CGPA, compresses lab test videos, and searches Wikibooks/Physics references offline for thermodynamics revision.

5. **Biotech & Biology (`biotech`)**
   - *Offline Libraries:* Simple English Wikipedia, Wikibooks, DevDocs Python, NumPy, pandas `[BUILT AND VERIFIED]`; `docs/FIELD-PACKS.md` also specifies Biology/Medical Sciences/Chemistry Stack Exchange and Molecular/Cell Biology Wikipedia `[PLANNED]` for manifest expansion.
   - *Concrete Offline Example:* A biotech student uses OCR (**Photo to Text**) to digitize handwritten lab notebook pages, uses Python/pandas docs for bioinformatics data scripts, and summarizes research PDFs locally without uploading unpublished lab data.

6. **Chemistry (`chemistry`)**
   - *Offline Libraries:* Physics Wikipedia, Mathematics Wikipedia, Simple English Wikipedia, Wikibooks `[BUILT AND VERIFIED]`; `docs/FIELD-PACKS.md` also specifies Chemistry Stack Exchange, Chemistry Wikipedia, and PhET `[PLANNED]` for manifest expansion.
   - *Concrete Offline Example:* A chemistry student converts lab titration data between CSV and Excel, compares two versions of a lab report using **Compare Text**, writes a formatted report with **AI Writing (Academic tone)**, and exports it to DOCX.

7. **Mathematics & Physics (`math-physics`)**
   - *Offline Libraries:* Mathematics Wikipedia, Physics Wikipedia, Mathematics Q&A (Stack Exchange) `[BUILT AND VERIFIED]`.
   - *Concrete Offline Example:* A physics student searches Mathematics Q&A (7.42 GB archive) offline for differential equation proofs, converts LaTeX/Markdown notes to clean HTML, and uses the Focus Timer for 25-minute problem-solving sprints.

8. **General / Wikipedia (`general`)**
   - *Offline Libraries:* Simple English Wikipedia and Wikibooks `[BUILT AND VERIFIED]`.
   - *Concrete Offline Example:* Any undergraduate student prepares presentations using **AI Writing (Presentation outline)**, generates QR codes for project posters, creates ZIP archives of assignments, and reads Simple English Wikipedia offline.

### Other Environments Where Prism Shines

- **Rural Colleges & Community Centres:** Install once on shared lab PCs via USB drive or Lite installer + local pack transfer; students study without monthly broadband costs.
- **Exam Preparation:** Distraction-free, offline environment with **Focus Timer**, **Daily Planner**, **CGPA Calculator**, and **Learn Daily Interview** streaks `[BUILT AND VERIFIED]`.
- **Travel (Trains, Buses, Flights):** Full coding curriculum, PDF/media tools, and encyclopedia search work with zero mobile signal.
- **Internet-Restricted College Labs:** Labs that block external internet during practicals or exams can still run Prism's offline tools and local documentation.
- **Schools & Junior Colleges:** Safe offline sandbox (no ads, no external links, no open web browsing) for teaching HTML, CSS, Python concepts, and digital document skills.
- **Self-Learners:** Step-by-step beginner lessons with flowcharts and instant quizzes build coding confidence before tackling advanced IDEs.
- **Privacy-Sensitive Offices & Clinics:** Compress, merge, watermark, sign, or OCR confidential PDFs and images strictly on-device with zero cloud upload.

---

## Chapter 5: How It Is Useful (Benefits Table)

> **In one sentence:** Prism replaces costly, internet-dependent, privacy-risking cloud tools with one fast, zero-setup offline desktop application.

| Dimension | Cloud & Separate Tools | Prism |
|---|---|---|
| **Cost** | Paid subscriptions for PDF merging, OCR, AI tutors, and ad-free converters. | **100% Free** open-source architecture; zero subscriptions or paywalls `[BUILT AND VERIFIED]`. |
| **Offline Capability** | Fails completely without Wi-Fi; cannot search encyclopedias or run AI offline. | **Offline by design (R8):** all 51 tools, 526 lessons, local AI, and Kiwix libraries work with Wi-Fi off `[BUILT AND VERIFIED]`. |
| **Privacy** | Files, IDs, and notes are uploaded to third-party servers. | **Zero data leaves the PC:** local Rust engines, local `llama.cpp`, and local Kiwix `[BUILT AND VERIFIED]`. |
| **Speed** | Slow upload/download cycles for large videos or PDFs; rate limits. | **Local native speed:** lossless video merge, local FFmpeg/qpdf, warm AI server (up to 74.6 tok/s on Lite) `[BUILT AND VERIFIED]`. |
| **Setup & Maintenance** | Manual installation of Python, FFmpeg, Tesseract, models, and PATH variables. | **One-click installer + Capabilities UI:** engines bundled; optional packs verified by SHA-256 automatically `[BUILT AND VERIFIED]`. |
| **Storage Efficiency** | Installing everything blindly wastes 17+ GB on small laptops. | **Modular downloads (D34):** Lite installer + user-chosen field packs and AI tier `[BUILT AND VERIFIED]`. |

---

## Chapter 6: Complete Feature List

> **In one sentence:** Prism packs 51 offline file tools, a command bar, 10 coding courses, an AI study tutor, an AI writer, a document editor, a planner, a focus timer, zoom, themes, and in-app previews into one cohesive interface.

### 6.1 Tools Hub (51 Offline Tools) `[BUILT AND VERIFIED]`

All 51 tools are defined in `src/catalog.ts` across four categories. Every tool previews its output inside Prism before saving to disk (D32).

- **PDF Tools (13):** Merge PDF, Split PDF, Compress PDF (`qpdf`), Rotate PDF, Rearrange PDF, Images to PDF, PDF to Images (PNG/JPEG), Extract PDF Text, Watermark PDF, Add PDF Page Numbers, Sign PDF (draw/type signature image placed on rotated or normal pages—visual signature, not certificate-based cryptographic signing), Protect PDF (AES-256 via `qpdf`), Unlock PDF (`qpdf`).
- **Image Tools (13):** Resize Images (by width or percentage; PNG/JPEG/WebP), Compress Images (JPEG/WebP), Crop Image (interactive drag box), Rotate or Flip Images, Convert Images (PNG, JPEG, WebP, BMP, ICO), Grayscale Images, Pixelate Images, Blur Images, Round Profile Photo, Watermark Images, Extract Image Palette, Add Image Border, Photo to Text (Tesseract OCR).
- **Media Tools (9, powered by `ffmpeg`):** Compress Video (H.264 MP4 CRF), Trim Media (MP4/MP3/WAV with interactive video player & range), Extract Audio (MP3), Convert Media (MP4/MP3/WAV/OGG/AAC), Mute Video, Resize Video (360p/480p/720p/1080p), Video to GIF, Change Playback Speed (0.5x–2x, pitch preserved), Merge Videos (reorder clips, lossless stream-copy join when streams match or automatic re-encode fallback with notice, merged preview player before saving).
- **File & Data Tools (16):** CSV ↔ JSON, Create ZIP, Extract ZIP (handles duplicate flattened Windows paths safely), Generate QR Code, Generate Password, Word Count, Generate UUID, Convert Text Case (UPPER/lower/Title/camelCase/snake_case), Unit Converter, Number Base Converter, CGPA Calculator, XML ↔ JSON, CSV ↔ Excel (`.xlsx`), Markdown to HTML (sanitized live preview), Wi-Fi QR Code, Compare Text (side-by-side line diff).

*(See Chapter 19 Appendix for the complete 51-tool table with one-line descriptions.)*

### 6.2 Approval-Based Command Bar `[BUILT AND VERIFIED]`

Type a plain-English request such as *"Resize images to 800px and convert to WebP"* or *"Merge PDFs then protect PDF"*. `src/router.ts` parses up to **3 chained steps**, fills safe defaults, and displays an **editable plan review** where the user can inspect or fill missing fields (such as a PDF password) and explicitly approve execution.

### 6.3 Learn to Code (`src/Learn.tsx`) `[BUILT AND VERIFIED]`

- **10 Original Courses:** HTML, CSS, JavaScript, Python, Java, C, C++, React, SQL & MySQL, Excel.
- **526 Small Lessons ("Format 2"):** Divided into **Basic** and **Intermediate** (stored internally as `medium` for progress compatibility). Each lesson is structured step-by-step: **Learn** (one-line intro + 4–5 bullet points), **Example** (code + explanation), **Flow** (visual flowchart for logic), and **Question** (one-question-at-a-time MCQ).
- **Interactive Try-It Editor:** HTML and CSS lessons include a live sandboxed iframe preview; CSS lessons run against a built-in sample HTML page (`DEFAULT_CSS_SAMPLE`) so styling effects are immediately visible.
- **Level Interviews & Daily Interview:** Each level ends with a 10-question interview (200 total across 10 courses) that unlocks Intermediate when passed. A **Daily Interview** mixes questions across learned topics and tracks a consecutive-day **streak**.
- **Ask AI:** Any lesson line or quiz question can be sent to the local AI model for a beginner-friendly offline explanation.
- **Starting Language Highlight:** Choosing a starting language in **Capabilities** or **Settings** marks that course with a `Your start` badge in Learn.

### 6.4 Study Tutor, Local AI & Kiwix Libraries (`src/Study.tsx`, `src/retrieval.ts`) `[BUILT AND VERIFIED]`

- **Simplified Ask-First UI (D33):** One ask box, buttons to **Add PDF / Photo (OCR)** or **Paste notes**, and a collapsible **Offline Library Lookup** across installed Kiwix ZIM archives.
- **Local Retrieval (RAG):** Imported documents are split into ~900-character chunks (`chunkText` in `src/retrieval.ts`) and ranked locally using TF-IDF scoring with phrase bonuses (`search`).
- **Cited Answers:** The local Qwen2.5 model (`llama-server.exe`) answers using retrieved chunks and always appends a visible `References: <source> p.<N>` citation line.

### 6.5 AI Writing (`src/writingPresets.ts`) `[BUILT AND VERIFIED]`

- **20 Presets in 3 Groups:**
  1. *Improve your draft (8, with Undo):* Rewrite, Shorten, Expand, Fix grammar, Improve essay, Academic tone, Professional tone, Casual tone.
  2. *Write from a topic (7):* Outline, Paragraph, Assignment, Formal email, Cold email, Project report outline, Presentation outline.
  3. *Explain (5):* Summarize, Key points, Explain simply, Explain code, Fix code.
- Enforces character limits (`DRAFT_LIMIT = 5000`, `REWRITE_LIMIT = 2000`) to keep local AI responses fast and reliable.

### 6.6 Document Editor, Planner, Focus Timer, Zoom & Themes `[BUILT AND VERIFIED]`

- **Document Editor:** Rich-text editor with font choice (Arial, Times New Roman, Courier New), text size, local persistence, and export to **DOCX** (`docx` package) and **PDF** (`jspdf`). *(Note: PDF export keeps headings and lists but drops inline bold/italic/underline; DOCX preserves them.)*
- **Daily Planner & Reminders:** Task list with due dates that triggers in-app banners and native Windows toast notifications (`notify.rs`) while Prism is open or minimized.
- **Focus Timer (`src/FocusTimer.tsx`, `src/timerState.ts`):** Pomodoro timer (25 min work / 5 min short break / 15 min long break after 4 sessions) with daily session count; persists across screen navigation and reloads.
- **Zoom (`src/zoom.ts`):** `Ctrl + +` and `Ctrl + -` adjust whole-app zoom (saved in `localStorage` under `prism.zoom`), plus a Settings control. `Ctrl + 0` is intentionally unbound (D30).
- **Themes & Eco Mode:** Midnight Aurora **Dark** glass theme (default, D22) and Liquid Glass **Light** theme (D21), plus **Eco mode** (auto-enabled on low-thread PCs or toggled manually) to disable backdrop blur.

### 6.6b Save Files To (0.2.1) `[BUILT AND VERIFIED]`

Settings > **Save files to**: results are saved automatically to `Downloads\Prism` (Windows Known Folder API), with a **Change folder** button (native folder picker), **Save automatically / Ask every time**, the full saved path and **Show in folder**, never-overwrite naming (`name (2).ext`) and a plain-words fallback when a folder is unusable. No code path writes relative to the working directory (fixed owner bug: files saved into `C:\Windows\System32`). Tests: 7 Rust unit tests and 9 end-to-end checks with the app started from System32.

### 6.7 In-App Result Previews (`src/previews.tsx`) `[BUILT AND VERIFIED]`

- **Crop Image:** Interactive drag-and-resize rectangle directly on the image.
- **Trim Media:** Embedded HTML5 video/audio player with start/duration range selection.
- **Rotate & Resize:** Side-by-side before/after comparison showing exact pixel dimensions.
- **Merge Videos:** Drag/reorder clip list, stream compatibility summary (lossless stream-copy vs re-encode), and merged video playback inside Prism before saving.
- **PDF, Image, Audio, QR & Wi-Fi:** First-page PDF preview, image/QR preview, and audio player before committing to disk.

---

## Chapter 7: New Architecture (The Owner's Final Design)

> **In one sentence:** Prism's final architecture separates a small core installer from optional subject packs and AI models hosted on GitHub Releases, downloaded on demand with pause/resume and SHA-256 verification, and run completely offline afterward.

### 7.1 Plain-English Overview

Earlier versions of Prism bundled all 22 Kiwix libraries and all 3 AI models into one **17.14 GB** installer (`Prism-Setup`). That was great on a 32 GB USB drive, but impractical to download over the internet and wasteful for students who only study one subject.

In the **final modular design (D34)** `[BUILT AND VERIFIED]`:
1. **Small Core Installer (`Prism-Setup-Lite`):** Ships `prism.exe`, core native engines (`ffmpeg`, `qpdf`, `tesseract`, `llama-server`, `kiwix-serve`), and WebView2—without the heavy `.gguf` models or `.zim` libraries (`0.65 GB` staged, `433.7 MB` zipped) `[BUILT AND VERIFIED]`.
2. **Capabilities & First-Run Profile (`src/SetupWizard.tsx`):** On first launch (or from the **Capabilities** sidebar tab), the student selects their study fields, goals, starting language, and AI tier. Prism checks the PC's RAM automatically and recommends **Small**, **Balanced**, or **High**.
3. **Verified On-Demand Downloads (`src-tauri/src/content.rs`):** Clicking **Set up Prism for my needs** downloads only the chosen model and deduplicated field packs from GitHub Releases (`content-v1`), supporting **pause/resume (HTTP `Range`)**, **split-file reassembly** (for files > 1.9 GB), and **SHA-256 verification** `[BUILT AND VERIFIED]`.
4. **100% Offline Forever After:** Once downloaded into `prism-engines`, Prism never needs the internet again. All 51 tools work immediately even if the user clicks **Skip for now** `[BUILT AND VERIFIED]`.

### 7.2 Capabilities Page & First-Run Profile `[BUILT AND VERIFIED]`

- **Left Column (Choices):**
  - **Study Fields (8):** Computer Science, Electrical / Electronics, Civil Engineering, Mechanical Engineering, Biotech / Biology, Chemistry, Mathematics & Physics, General / Wikipedia (multi-select).
  - **Goals (4):** *Learn to code*, *Study with the AI tutor*, *Use the tools (PDF/image/video)*, *Write documents*.
  - **Starting Language (9):** HTML & CSS (included default), JavaScript, Python, Java, C, C++, SQL, React, Excel. Python/Java/C/C++ are honestly tagged `"runs code in Prism after a one-click download - coming soon"` `[BUILT AND VERIFIED]` (Code Lab runtimes are `[PLANNED]`).
  - **AI Model Tier:** Small, Balanced, or High.
- **RAM-Based Recommendation (`src-tauri/src/content.rs` + `src/contentManifest.ts`):**
  - Rust queries `GlobalMemoryStatusEx` (`Win32_System_SystemInformation`) to read `totalRamBytes`.
  - `recommendModelTier` uses decimal GB thresholds so 8 GB laptops with shared iGPU memory still qualify for High:
    - `< 4,000,000,000` bytes (`< 4 GB`) → **Small** (`prism-lite`, Qwen2.5 0.5B)
    - `4,000,000,000 – 7,999,999,999` bytes (`4–8 GB`) → **Balanced** (`prism-balanced`, Qwen2.5 1.5B)
    - `>= 8,000,000,000` bytes (`>= 8 GB`) → **High** (`prism-quality`, Qwen2.5 3B)
- **Right Column ("Your Prism" Live Panel):**
  - Updates live with the selected AI model (tier name, size, RAM needed, speed/quality note), deduplicated library list and sizes, total download vs. free disk space, **Increase AI capability** upgrade buttons (Small → Balanced → High), and cross-field suggestions.
  - Sticky bottom bar offers **Set up Prism for my needs** and **Skip for now** (first run), or **Remove / Upgrade / Add more later** once installed.

### 7.3 `content-manifest.json` & GitHub 2 GiB Limit `[BUILT AND VERIFIED]`

- **Seed Manifest (`src/content-manifest.json`, `src/content-manifest.schema.json`, `src/contentManifest.ts`):**
  - Bundled into both the React frontend and the Rust binary; `version: "1.0.0-seed"`, `releaseBaseUrl: "https://github.com/arjunsinghmehrsort-cell/Prism/releases/download/content-v1"`.
  - Lists **3 models**, **8 fields**, and **23 packs** (22 Kiwix ZIMs + `tessdata-eng`), each with exact `bytes` and 64-char lowercase `sha256` digests.
  - Only refreshes over HTTPS when the user explicitly clicks **Check for updates** in Settings > Content & models.
- **Handling GitHub Releases' 2 GiB Asset Limit (`2,147,483,648` bytes):**
  - `scripts/make-release-assets.ps1` splits any file larger than `MaxPartBytes` (default `1,900,000,000` bytes = 1.9 GB) into `<file>.part001`, `<file>.part002`, etc., recording both per-part `sha256` and the whole-file `sha256` in `content-manifest.json`.
  - Large files requiring splitting in `content-manifest.json` / `FIELD-PACKS.md`:
    - `prism-qwen-3b.gguf` (2,104,932,768 bytes)
    - `math.stackexchange.com_en_all_2026-08.zim` (7,417,271,999 bytes → 4 parts)
    - `wikibooks_en_all_nopic_2026-10.zim` (3,544,612,812 bytes → 2 parts)
    - `electronics.stackexchange.com_en_all_2026-10.zim` (4,261,397,539 bytes → 3 parts in `FIELD-PACKS.md`)

### 7.4 Rust Download Engine (`src-tauri/src/content.rs`) `[BUILT AND VERIFIED]`

| Capability | Implementation Details |
|---|---|
| **Host Allow-List** | Only `https://github.com/arjunsinghmehrsort-cell/Prism/releases/...`, `https://objects.githubusercontent.com`, and `https://release-assets.githubusercontent.com` are permitted (plus `PRISM_CONTENT_URL` in automated tests). Any other host or non-HTTPS URL is blocked. |
| **Disk-Space Precheck** | Calls Windows `GetDiskFreeSpaceExW` before downloading; refuses with a clear human message if free space is insufficient. |
| **HTTP `Range` Resume** | Downloads to `<staging>/<file>.part`. On pause or interruption, keeps `.part` and resumes with `Range: bytes=<existing>-` after validating `206 Partial Content` and `Content-Range`. |
| **SHA-256 Verification** | Verifies every part's SHA-256, joins parts into `.joining`, verifies the joined file's full SHA-256, and rejects/deletes corrupted files. |
| **Atomic Install** | Moves verified files atomically (`atomic_move`) into `<writable_content_dir>\models`, `\zim`, or `\tessdata`. |
| **Program Files Fallback** | `writable_content_dir()` (`engines.rs`) writes beside `prism.exe` if writable, or falls back to `%LOCALAPPDATA%\Prism\prism-engines` when installed under read-only `Program Files`. |
| **State Persistence** | Stores preferences, installed items, and partial download info in `content-state.json` inside the app data directory. |

### 7.5 AI Model Tiers & Field Pack Sizes

#### AI Model Tiers (`src/content-manifest.json`) `[BUILT AND VERIFIED]`

| Tier | Model ID | Label | GGUF File | Exact Size (Bytes) | Size (GB) | RAM Guidance |
|---|---|---|---|---|---|---|
| **Small** | `prism-lite` | Small (Qwen2.5 0.5B) | `prism-qwen.gguf` | 491,400,032 | 0.49 GB | `< 4 GB` |
| **Balanced** | `prism-balanced` | Balanced (Qwen2.5 1.5B) | `prism-qwen-1.5b.gguf` | 1,117,320,736 | 1.12 GB | `4–8 GB` |
| **High** | `prism-quality` | High (Qwen2.5 3B) | `prism-qwen-3b.gguf` | 2,104,932,768 | 2.10 GB | `>= 8 GB` |

#### Field Pack Sizes: Seed Manifest vs. Full Catalogue Plan

The **currently shipped seed manifest** (`src/content-manifest.json`) `[BUILT AND VERIFIED]` maps the 22 verified ZIMs on disk across 8 fields (totaling **14.00 GB** unique packs). Separately, `docs/FIELD-PACKS.md` `[PLANNED]` documents an expanded Minimal (`M`) vs. Full (`F`) Kiwix catalogue with subject-specific Stack Exchange and PhET packs:

| Field | Seed Manifest (`content-manifest.json`) `[BUILT AND VERIFIED]` | `FIELD-PACKS.md` Minimal (M) `[PLANNED]` | `FIELD-PACKS.md` Full (F) `[PLANNED]` |
|---|---|---|---|
| **Computer Science** | 1.26 GB (17 packs) | 0.97 GB (19 files) | 12.91 GB (21 files) |
| **Electrical / Electronics** | 0.69 GB (4 packs) | 1.12 GB (6 files) | 11.67 GB (11 files) |
| **Civil Engineering** | 4.23 GB (3 packs) | 0.59 GB (5 files) | 8.64 GB (8 files) |
| **Mechanical Engineering** | 4.23 GB (3 packs) | 0.75 GB (6 files) | 7.23 GB (9 files) |
| **Biotech / Biology** | 4.65 GB (5 packs) | 1.04 GB (5 files) | 5.99 GB (7 files) |
| **Chemistry** | 5.33 GB (4 packs) | 0.78 GB (5 files) | 4.90 GB (6 files) |
| **Mathematics & Physics** | 8.10 GB (3 packs) | 1.02 GB (5 files) | 14.68 GB (9 files) |
| **General / Wikipedia** | 4.64 GB (2 packs) | 1.22 GB (4 files) | 5.33 GB (5 files) |
| **All Fields (Deduplicated)** | **14.00 GB** (23 packs) | **6.18 GB** | **28.36 GB** |

### 7.6 Publishing Updates & New Content Later

1. **Content & Model Updates `[BUILT AND VERIFIED]`:** `scripts\make-release-assets.ps1` splits files over 1.9 GB, computes SHA-256 hashes and writes `content-manifest.json`. The assets and manifest are on the GitHub Release `content-v1` (31 files). `scripts\verify-content-manifest.mjs` re-downloads every release asset and checks it against the manifest (26 entries, 6 split files, 0 failures on 2026-12-18). Installed copies press **Check for updates** in Settings > Content & models to fetch the new manifest without reinstalling Prism.
2. **App Updates (D35) `[BUILT AND VERIFIED]`:** `scripts\make-update-release.ps1` zips the new `prism.exe`, signs the zip digest with the owner's ed25519 key and publishes `latest.json` + the zip to the Release `app-feed`. See Chapter 10 and Chapter 16.
3. **Full Offline Installer vs. Lite Installer:**
   - **Full Offline (`scripts\package-release.ps1`):** `Prism-Setup.exe` + all engines + all models + all ZIMs (17.15 GB) for USB drives or 25 GB Blu-ray distribution. Silent install + full real-app test on the installed copy passed 131/131 `[BUILT AND VERIFIED]`.
   - **Lite (`scripts\package-release.ps1 -Lite`):** `Prism-Setup-Lite.exe` + core binaries (`ffmpeg`, `qpdf`, `tesseract`, `llama-server`, `kiwix-serve`, WebView2) without `models` or `zim` (0.65 GB folder, 434 MB `Prism-Setup-Lite.zip`, published on the Release `app-v0.2.0`). Silent install, installed-copy tests and uninstall passed `[BUILT AND VERIFIED]`.

### 7.7 Architecture Diagrams (Mermaid + Plain ASCII)

#### Diagram 1: System Context

```mermaid
flowchart LR
    Student["Student (Windows 10/11 PC)"] --> PrismApp["Prism Desktop App (Tauri 2 + React)"]
    PrismApp -->|"Local IPC & prismfile://"| Engines["Local Engines (FFmpeg, qpdf, Tesseract, llama.cpp, kiwix-serve)"]
    PrismApp -->|"Optional Setup / Check Updates (HTTPS)"| GH["GitHub Releases (content-v1, allow-listed)"]
    PrismApp -->|"Read / Write"| Disk["Local Disk (AppData + prism-engines)"]
```

```text
[Student (Windows 10/11 PC)]
           |
           v
[Prism Desktop App (Tauri 2 + React)]
   |                 |                  |
   | (Offline IPC)   | (Optional HTTPS) | (Local File I/O)
   v                 v                  v
[Local Engines]  [GitHub Releases]  [Local Disk]
- FFmpeg         - content-v1       - content-state.json
- qpdf           - SHA-256 checked  - prism-engines\models & \zim
- Tesseract      - Range resume     - Exported PDF/DOCX/Media
- llama.cpp
- kiwix-serve
```

#### Diagram 2: Component Architecture

```mermaid
flowchart TD
    UI["React Frontend (Tools, Learn, Study, Capabilities, Editor, Planner, Timer)"]
    IPC["Tauri 2 IPC Bridge + prismfile:// Scheme"]
    MainRS["main.rs (Job Object, File Tokens, Command Router)"]
    ContentRS["content.rs (Manifest, RAM Check, Range Downloader, SHA-256)"]
    EnginesRS["engines.rs (Engine Discovery, FFmpeg/qpdf/Tesseract Runner)"]
    LocalRS["local.rs (Warm llama-server, Single kiwix-serve, ZIM Validator)"]
    NotifyRS["notify.rs (Windows Toast Notifications)"]

    UI --> IPC
    IPC --> MainRS
    MainRS --> ContentRS
    MainRS --> EnginesRS
    MainRS --> LocalRS
    MainRS --> NotifyRS
```

```text
+-------------------------------------------------------------------+
| React Frontend (src/)                                             |
|  Tools Hub | Command Bar | Learn | Study | Capabilities | Editor  |
+---------------------------------+---------------------------------+
                                  | Tauri IPC + prismfile://
+---------------------------------v---------------------------------+
| Rust Backend (src-tauri/src/)                                     |
|  - main.rs:    Job Object, prismfile:// token server, IPC router  |
|  - content.rs: Manifest, RAM check, Range download, SHA-256       |
|  - engines.rs: Engine discovery, FFmpeg / qpdf / Tesseract runner |
|  - local.rs:   Warm llama-server (idle timeout), single kiwix     |
|  - notify.rs:  Windows toast notifications                        |
+-------------------------------------------------------------------+
```

#### Diagram 3: Download & Resume Sequence

```mermaid
sequenceDiagram
    participant U as Student (Capabilities UI)
    participant R as Rust (content.rs)
    participant D as Disk (staging & prism-engines)
    participant G as GitHub Releases

    U->>R: start_content_download(targets)
    R->>R: validate_download_url() & free_disk_bytes()
    loop For each file or .partNNN
        R->>G: GET asset (with Range: bytes=N- if .part exists)
        G-->>R: 206 Partial Content / 200 OK stream
        R->>D: Append to staging/*.part + emit progress
        R->>R: Verify SHA-256 (per-part & joined file)
        R->>D: atomic_move() to prism-engines\models or \zim
    end
    R-->>U: Update content-state.json & emit completed
```

```text
Student (UI) ---> Rust (content.rs) ---> GitHub Releases (allow-listed)
   |                    |
   |-- start download ->|-- 1. Check host allow-list & free disk space
   |                    |-- 2. If staging/*.part exists: send Range: bytes=N-
   |                    |<-- 3. Stream chunks, write .part, emit progress %
   |                    |-- 4. Join split parts (.part001 + .part002...)
   |                    |-- 5. Verify SHA-256 (reject & delete if mismatch)
   |                    |-- 6. atomic_move() -> prism-engines\models or \zim
   |<-- done -----------|-- 7. Save content-state.json
```

#### Diagram 4: Installation Flow (Full Offline vs. Lite)

```mermaid
flowchart TD
    Start["Run Prism-Setup.exe or Prism-Setup-Lite.exe"] --> UAC{"UAC Admin Accepted?"}
    UAC -->|Yes| AllUsers["Install to Program Files\Prism"]
    UAC -->|No| PerUser["Offer Just-for-Me: %LOCALAPPDATA%\Programs\Prism"]
    AllUsers --> WV2{"WebView2 Present?"}
    PerUser --> WV2
    WV2 -->|No| InstallWV2["Run bundled Microsoft WebView2 Installer"]
    WV2 -->|Yes| Copy["Copy app + engines (resume .prism-part)"]
    InstallWV2 --> Copy
    Copy --> Smoke["Smoke-test engines + Shortcuts + Uninstall.exe"]
    Smoke --> Launch{"Full or Lite?"}
    Launch -->|Full| Ready["Open Prism (all models & ZIMs ready offline)"]
    Launch -->|Lite| Wizard["Open Prism -> Capabilities (optional download or Skip)"]
```

```text
Run Setup.exe --> UAC Yes? --Yes--> %ProgramFiles%\Prism
                     |
                     No --> "Just for me" (%LOCALAPPDATA%\Programs\Prism)
                                  |
                                  v
                     WebView2 missing? --Yes--> Install bundled WebView2
                                  |
                                  v
                     Copy payload (skip existing, resume .prism-part)
                                  |
                                  v
                     Engine smoke test + Shortcuts + Uninstall.exe
                                  |
                     +------------+------------+
                     |                         |
                [Full Setup]              [Lite Setup]
            All packs ready           Capabilities screen:
            100% offline              Download chosen packs or Skip
```

#### Diagram 5: Data Flow of a Study Question

```mermaid
flowchart LR
    Notes["PDF / Photo (OCR) / Pasted Notes"] --> Chunks["chunkText (~900 chars)"]
    Chunks --> Search["TF-IDF + Phrase Search (top 6 chunks)"]
    Kiwix["Optional: kiwix-serve ZIM Search"] --> Prompt["Build Grounded Prompt"]
    Search --> Prompt
    Prompt --> Llama["Local llama-server (Qwen2.5 GGUF)"]
    Llama --> Answer["Answer + Mandatory 'References: source p.N'"]
```

```text
[PDF / Photo (OCR) / Pasted Notes]
          |
          v
   chunkText (~900 chars/chunk)
          |
          v
   TF-IDF Search (top k=6 chunks) + [Optional: kiwix-serve ZIM snippets]
          |
          v
   Local llama-server.exe (Qwen2.5 0.5B / 1.5B / 3B, max 4 threads)
          |
          v
   Cited Answer ("References: lecture.pdf p.N")
```

---

## Chapter 8: Technology Stack and Licences

> **In one sentence:** Prism combines a modern React + TypeScript frontend, a lightweight Tauri 2 + Rust desktop backend, and mature open-source native engines with shippable licences.

### Plain-English Summary

Instead of building a slow web browser wrapper like Electron (which ships a full Chromium copy in every app), Prism uses **Tauri 2**, which uses the WebView2 engine already built into Windows 10/11 and pairs it with a fast **Rust** backend. Heavy file operations (video, PDF encryption, OCR, AI inference, encyclopedia search) are delegated to proven open-source engines.

### Technical Stack & Bundled Engines

| Component | Version (Pinned) | Role in Prism | Licence | Why Chosen | Status |
|---|---|---|---|---|---|
| **React** | `^18.3.1` (`package.json`) | Component-based UI | MIT | Mature, fast rendering, strong TypeScript ecosystem. | `[BUILT AND VERIFIED]` |
| **TypeScript** | `~5.8.3` (`package.json`) | Type-safe frontend logic | Apache-2.0 | Catches UI/data bugs at compile time (`tsc --noEmit`). | `[BUILT AND VERIFIED]` |
| **Vite** | `^6.4.0` (`package.json`) | Frontend bundler & dev server | MIT | Fast incremental builds and clean production bundle. | `[BUILT AND VERIFIED]` |
| **Tauri 2** | `^2.0.0` (`@tauri-apps/api`, `tauri`) | Desktop shell & IPC bridge | MIT / Apache-2.0 | Tiny binary (~10x smaller than Electron); uses Windows WebView2. | `[BUILT AND VERIFIED]` |
| **Rust** | `1.100.1` MSVC (`HANDOFF.md`) | Backend, download engine, process safety | MIT / Apache-2.0 | Memory safety, zero-cost abstractions, native Win32 APIs. | `[BUILT AND VERIFIED]` |
| **FFmpeg** | `N-130073-g2a475454f8-20261216` (`BtbN win64-gpl`) | Video/audio compress, trim, merge, speed, GIF | GPL (with `libx264`, `libmp3lame`, `libvorbis`) | Industry standard; supports lossless stream-copy video merge. | `[BUILT AND VERIFIED]` |
| **qpdf** | `12.4.3` msvc64 | PDF compress, AES-256 protect, unlock | Apache-2.0 | Fast, reliable command-line PDF structural & encryption tool. | `[BUILT AND VERIFIED]` |
| **Tesseract OCR** | `5.5.3.20260724` + `tessdata_fast eng` | Photo-to-text OCR | Apache-2.0 | Accurate offline English OCR for notes and whiteboards. | `[BUILT AND VERIFIED]` |
| **llama.cpp** | `b13373` CPU x64 | Local LLM inference server (`llama-server.exe`) | MIT | Fast CPU inference on standard laptops without a discrete GPU. | `[BUILT AND VERIFIED]` |
| **Qwen2.5 Models** | `0.5B`, `1.5B`, `3B` (`Q4_K_M` GGUF) | Local AI for Study, Learn, Writing | Apache-2.0 (Hugging Face `Qwen`; `[BUILT BUT NOT VERIFIED]` per-file metadata audit) | Strong reasoning-to-size ratio within 8 GB RAM limits. | `[BUILT AND VERIFIED]` |
| **Kiwix (`kiwix-tools`)** | `3.8.1` | Serves & searches offline `.zim` libraries | GPL-3.0 | Single process serves all ZIMs cleanly over local HTTP. | `[BUILT AND VERIFIED]` |
| **pdfjs-dist** | `^4.10.38` | Renders PDF pages & extracts text | Apache-2.0 | Reliable client-side PDF parsing and page thumbnails. | `[BUILT AND VERIFIED]` |
| **pdf-lib** | `^1.17.1` | Merge, split, rotate, watermark, number, sign PDF | MIT | Pure JS PDF manipulation without external binaries. | `[BUILT AND VERIFIED]` |
| **docx / jspdf / marked** | `^9.5.0` / `^4.0.0` / `18.4.0` | DOCX export, PDF export, Markdown rendering | MIT | Offline document generation and safe Markdown preview. | `[BUILT AND VERIFIED]` |

*Note on Kiwix ZIM content licences (`docs/FIELD-PACKS.md`):* Wikipedia, Wikibooks, Wiktionary, and Stack Exchange archives are **CC BY-SA** (4.0 / 3.0 / 2.5). DevDocs, freeCodeCamp, PhET, and PlanetMath carry their upstream licences (marked *unverified* in `FIELD-PACKS.md` pending `zimdump info` metadata check). Non-commercial LibreTexts (CC BY-NC-SA) and TED (CC BY-NC-ND) are explicitly excluded.

---

## Chapter 9: Installer Design

> **In one sentence:** Prism uses a custom C# WinForms installer (`PrismSetup.cs`) compiled with the Windows-built-in C# compiler to support both 17 GB USB/Blu-ray full installs and 434 MB Lite installs without NSIS false-positive antivirus flags.

### Why a Custom C# WinForms Installer (Not NSIS or MSI)?

1. **NSIS Dropped (`HANDOFF.md`, D29):** Windows Defender flagged Tauri's `nsis_tauri_utils` plugin with a heuristic warning (`Trojan:Win32/Suschil!rfn`). Shipping an installer that triggers Defender on a teacher's PC was unacceptable.
2. **MSI Limitations:** Tauri's WiX MSI (`287 MB`) cannot cleanly embed a 17.14 GB payload (`prism-engines` + 22 ZIMs + 3 GGUFs) `[BUILT AND VERIFIED]`.
3. **Custom `Prism-Setup.exe` (`installer/PrismSetup.cs`):** Compiled into a 48–49 KB executable using `csc.exe` (`.NET Framework 4`, ships with Windows—no extra SDK needed) via `installer/build.ps1` `[BUILT AND VERIFIED]`.

### Key Installer Features (`installer/PrismSetup.cs`)

- **All-Users vs. Per-User Fallback:** Defaults to `%ProgramFiles%\Prism` (with UAC prompt). If the user declines admin permission, Setup offers **"install just for me"** into `%LOCALAPPDATA%\Programs\Prism` with zero admin rights (`[BUILT AND VERIFIED]` for per-user; `[BUILT BUT NOT VERIFIED]` for all-users UAC install).
- **WebView2 Handling:** Checks for Microsoft Edge WebView2 Runtime; if missing, runs the bundled Microsoft-signed Evergreen Standalone x64 installer (`1.3.327.23`, cached in `payload\webview2\`) `[BUILT BUT NOT VERIFIED]` (WebView2 was already installed on the dev PC).
- **Resumable Copy & Space Protection:** Skips files already copied, writes partial copies as `.prism-part`, selects another drive if space is low, and shows clear messages for missing payload or full disk `[BUILT AND VERIFIED]`.
- **Engine Smoke Test & Clean Uninstall:** Starts every bundled engine once after copying to confirm it works, creates Start Menu and Desktop shortcuts, registers an Apps & Features entry, and installs `Uninstall.exe` `[BUILT AND VERIFIED]`.
- **One Entry Only (0.2.1):** detects older installs in HKCU/HKLM and both default folders and offers **Replace the old version** (default) or **Keep both**; silent mode replaces (`/keepold` opts out); downloaded content is kept; an all-users copy that needs administrator rights gets a plain removal message `[BUILT AND VERIFIED]` (per-user paths; the UAC path is not verified).
- **Automation Switches:** Supports `/user`, `/silent`, `/nolaunch`, `/dir=PATH`, `/payload=PATH`, `/purge`, `/log=FILE` (default `%TEMP%\Prism-Setup.log`), and `/uninstall` `[BUILT AND VERIFIED]`.

---

## Chapter 10: Security and Privacy

> **In one sentence:** Prism is offline by design, keeps every file on the user's PC, locks down network access with strict CSP and host allow-lists, and isolates child processes and local file previews.

### Privacy & Security Controls

1. **Zero Data Leaves the PC (`[BUILT AND VERIFIED]`):** All 51 tools, OCR, local AI (`llama-server`), Kiwix search, Study notes, Editor documents, and Planner tasks run locally. No analytics, telemetry, user IDs, or file names are ever transmitted.
2. **Strict Content Security Policy (`src-tauri/tauri.conf.json`) (`[BUILT AND VERIFIED]`):**
   - `default-src 'self'; script-src 'self';`
   - `connect-src` allows only local Tauri IPC (`ipc:`, `http://ipc.localhost`, `'self'`) and the three official GitHub release hosts (`https://github.com/arjunsinghmehrsort-cell/Prism/releases/`, `https://objects.githubusercontent.com`, `https://release-assets.githubusercontent.com`).
3. **Download Host Allow-Listing & Integrity (`src-tauri/src/content.rs`) (`[BUILT AND VERIFIED]`):**
   - `validate_download_url` enforces `https://` and rejects any host outside the official repository release path and GitHub asset CDNs (unless `PRISM_CONTENT_URL` is explicitly set for local testing).
   - Every downloaded part and joined file must match its manifest **SHA-256** hash; mismatches are deleted immediately.
   - Safe filename checks prevent directory traversal (`..`, `/`, `\`, `\0`).
4. **Token-Gated `prismfile://` Custom URI Scheme (`src-tauri/src/main.rs`) (`[BUILT AND VERIFIED]`):**
   - Native media/PDF previews cannot read arbitrary disk paths. Files must be explicitly registered into `ALLOWED_FILES` with a random 128-bit hex token (`getrandom::fill`).
   - `serve_allowed_file` supports HTTP `Range` requests capped at `MAX_STREAM_CHUNK` (4 MB) for smooth video seeking without loading multi-GB videos into RAM.
5. **Windows Job Object Process Cleanup (`win32job` in `main.rs`) (`[BUILT AND VERIFIED]`):**
   - `kill_children_on_exit()` attaches child engines (`llama-server`, `kiwix-serve`, `ffmpeg`, etc.) to a Windows Job Object so **0 orphan processes** remain if Prism closes or crashes.
6. **Markdown & XML Sanitization (`[BUILT AND VERIFIED]`):**
   - Markdown-to-HTML escapes titles, strips unsafe scripts/links, and converts remote image references into safe notes.
7. **Signed App Updates (`src-tauri/src/update.rs`) (`[BUILT AND VERIFIED]`):**
   - The update feed is read only from the official GitHub release hosts. The download must match the advertised size and SHA-256, and carry a valid **ed25519 signature** over its SHA-256 digest; the public key is embedded in the app and the private key lives only on the owner's PC outside the repository.
   - Only `prism.exe`, `update-info.json`, `Examples/` and `licenses/` may be inside the zip (path traversal and any other file are refused); the version inside must equal the feed version; downgrades and equal versions are refused.
   - The update is never installed without the user pressing **Update**. If the new version does not report started within 60 s, the old files are restored automatically (tested). An all-users install that cannot be written asks the user to run the installer instead.
   - Tests: 12 Rust unit tests and 9 real-app scenarios (offline, offered, bad signature, corrupted file, same/older version, applied, rollback, read-only folder) plus one live update from the real `app-feed`.

---

## Chapter 11: Quality Assurance

> **In one sentence:** Prism enforces a strict automated quality gate (152 unit tests, 28 Rust tests, Clippy clean, 131 real-app Windows E2E checks, 9 update scenarios and a 80-screen UI tour) alongside rules R0–R12 and honest bug-fix tracking.

### 11.1 Automated Test Layers (Verified on Windows)

| Layer | Command | Latest Verified Count | Scope | Status |
|---|---|---|---|---|
| **Frontend Unit Tests** | `npm test` (`tsx --test tests/*.test.ts`) | **152 / 152 passed** (verified 2026-12-18) | 12 test suites: manifest validation, content client, job chaining, Learn tracks & preview & progress, Markdown safety, new tools, preview helpers, command router, tool helpers, editor export. | `[BUILT AND VERIFIED]` |
| **Type Check & Web Build** | `npm run build` (`tsc --noEmit && vite build`) | **Clean (0 errors)** (`HANDOFF.md`) | Full TypeScript strict check + Vite production bundle. | `[BUILT AND VERIFIED]` |
| **Rust Unit Tests** | `cargo test` (in `src-tauri`) | **28 / 28 passed** (verified 2026-12-18) | Range parsing, FFmpeg probe/concat filters, Kiwix library search & incomplete ZIM detection, notification escaping, local TCP HTTP download/Range/SHA-256 tests, and 12 update tests (signature, tampering, wrong key, bad zip, downgrade, apply, rollback). | `[BUILT AND VERIFIED]` |
| **Rust Linter** | `cargo clippy --all-targets -- -D warnings` | **Clean (0 warnings)** (`HANDOFF.md`) | Strict Rust lints across all targets. | `[BUILT AND VERIFIED]` |
| **Real-App Windows E2E** | `node scripts/e2e-windows.mjs` | **131 / 131 passed, twice in a row** (and 131/131 against the installed full copy; Lite phase 11/11 against the installed Lite copy) | Launches compiled `prism.exe`, tests all engines, tools, previews, Merge Videos, Learn (all 10 courses, quiz, flow, Ask AI, daily interview), Study, Capabilities profile, local-server download/Range resume/removal, 0 uncaught page errors, Content Resume, and two 115 MB clips merged by stream copy. | `[BUILT AND VERIFIED]` |
| **Update E2E** | `node scripts/e2e-update.mjs` | **9 / 9 passed** + live update on the real feed | Real exe with a local signed feed: offline silent, offered, bad signature, corrupted file, same/older version, update applied (data kept), rollback, read-only folder. | `[BUILT AND VERIFIED]` |
| **UI Tour** | `node scripts/ui-tour.mjs` | **80 / 80 screens clean** | 16 screens x Dark, Light, 760x580, 760x580 Light, 125% zoom with an automatic layout lint (overflow, clipped text, unnamed buttons, "undefined"/"NaN") and console errors. | `[BUILT AND VERIFIED]` |
| **Learn Sweep** | `node scripts/learn-sweep.mjs` | **10 courses, 0 problems** | Random lessons per course: every step and the quiz walked in the real app. | `[BUILT AND VERIFIED]` |
| **Live Content QA** | `node scripts/live-content-qa.mjs` | **all passed** | Real GitHub downloads (2.27 GB in 672 s; split 3.38 GB pack in 959 s), pause/resume, cancel, network drop, offline, Study answers from the downloaded model. | `[BUILT AND VERIFIED]` |
| **Learn Track & Example Checks** | `scripts/check-track.mjs`, `scripts/verify-learn-examples.mjs` | **10/10 tracks valid**; **278 examples passed, 0 failed** (248 skipped without runner; 51/52 SQL passed in `node:sqlite`) | Schema validation (`validateSmallLesson`) and executable code verification for C, C++, Python, JS, SQL. | `[BUILT AND VERIFIED]` |

### 11.2 Engineering Quality Rules (`CLAUDE.md` R0–R12)

- **R0 / R0b / R0c / R0d:** Quality > speed > saving tokens; continuous execution; parallel models at medium effort by default.
- **R1 (Windows first):** Every change must build and run on Windows 10/11 x64.
- **R2 (Nothing is done until verified):** Must be built, run, and observed; unverified work is explicitly marked unverified.
- **R3 / R4 (30-min checks & Lead review):** Long tasks monitored; every delegated result reviewed and tested before acceptance.
- **R5 (Right model for the job):** Free OpenCode (`-free`) models for mechanical work; senior models for architecture, debugging, and verification.
- **R6 (Green gate):** `npm run check`, `cargo clippy`, `cargo test`, and `e2e-windows.mjs` must pass.
- **R7 (No raw error paths):** Clear human messages on every failure (wrong file, missing engine, disk full).
- **R8 (Offline by design):** Zero internet required at runtime.
- **R9 (Open-source engines, pinned versions):** Exact crate/binary versions pinned and recorded.
- **R10 / R11 / R12:** Freeze before demo with known-good backups; small reversible steps; keep `HANDOFF.md` and `DECISIONS.md` current.

### 11.3 Real Bugs Found and Fixed During QA (Honest Lessons)

1. **Stale Error on File Removal:** Removing or reordering files in a tool left the previous error/output visible; fixed with `resetToolStateForFiles` (`toolHelpers.ts`).
2. **CSS Preview Showing Code as Text:** In Learn > CSS > Example > Try it, raw CSS text rendered instead of styling a page; fixed by injecting `DEFAULT_CSS_SAMPLE` HTML (`src/learn/preview.ts`) and verified via `ui-shots.mjs`.
3. **Parallel E2E Runs Clashing:** Running two `e2e-windows.mjs` instances concurrently caused lock/port conflicts; mitigated by enforcing single E2E runs.
4. **Esc-Twice Command Bar Lock & Poisoned Rust Mutex:** Pressing Esc twice locked the command bar, and a panicked Rust job poisoned `ACTIVE` mutex; both fixed (`poisoned.into_inner()`).
5. **Missing HTML Lesson Images:** Example HTML referenced non-existent image files; fixed with built-in inline SVG drawings (`src/learn/preview.ts`).
6. **`>=` Code Font Ligature:** JetBrains Mono rendered `>=` as a single glyph in Learn lessons, confusing beginners; disabled ligatures in lesson code blocks.
7. **Sticky Bottom Bar Transparency in Capabilities:** Visual screenshot inspection at `1280×900` and `760×580` caught transparent overlap; fixed with `var(--bar)` + backdrop blur.
8. **Resume Only Re-queued One Item (found by live QA):** After Pause, **Resume** in Settings continued just the paused file instead of the whole setup; fixed (`resumeTargets`) and covered by a new e2e check.
9. **Screens Opened Half-Scrolled (found by the UI tour):** Switching screens kept the old scroll position at narrow/zoom sizes; `navigate()` now scrolls to the top.
10. **Update Result Banner Race (found by update e2e):** The post-update banner could be missed; fixed with an `--after-update` flag and polling.
11. **Plain `cargo build --release` Makes an Exe Without the UI:** the release exe must be built with `npx tauri build --no-bundle` (documented in `HANDOFF.md`).

---

## Chapter 12: Development Process

> **In one sentence:** Prism was built through structured multi-model AI collaboration directed by a human owner whose 36 recorded decisions (D1–D36) controlled scope, quality, and architecture.

### Multi-Model Workflow (D5, D6, D13, D25–D27)

- **Human Owner:** Defined requirements, reviewed screenshots and builds, and logged **36 formal decisions (D1–D36)** in `docs/DECISIONS.md`.
- **Lead Agents (Claude Opus / Sonnet / Sol / Gemini):** Owned architecture, Rust/TypeScript implementation, build gates, and strict review of every delegated output.
- **Free OpenCode Models (`*-free`):** Handled high-volume mechanical tasks (initial course drafts, file staging, checksum scripts) under lead verification.

### Summary of Owner Decisions (D1–D36)

| IDs | Theme | Key Owner Decisions |
|---|---|---|
| **D1–D2** | Platform & Stack | Windows 10/11 x64 first (Linux/macOS after teacher review); keep React + TypeScript + Tauri 2 + Rust + local engines. |
| **D3–D4, D11–D15** | Quality & Delivery | Quality never compromised; priority order: Quality > Speed > Token savings; continuous work toward 2026-12-18 ship date; lead has technical autonomy. |
| **D5–D9, D25–D27** | AI Orchestration | Multi-model split (`-free` models for routine work, lead reviews all); 30-min progress checks; use all 32 PC threads; hand off cleanly across quota resets. |
| **D10, D17–D20, D23** | Engines & Content | Stage `prism-engines` outside git; target 8 GB RAM i3/i5; 3 AI tiers (0.5B/1.5B/3B, no >3B); 22 Kiwix ZIMs (initially CS+Biotech for 25 GB Blu-ray, narrowed to CS-only in D23). |
| **D16, D21–D22, D30** | UI & UX | Apple "liquid glass" style; Midnight Aurora Dark default; Light theme optional; Eco mode for low-end PCs; static 3-facet logo; zoom only via `Ctrl++` / `Ctrl+-`. |
| **D24, D28, D31–D33** | Features & Polish | 10-course Learn section (Basic/Intermediate, Format 2 small lessons, flowcharts, quizzes, daily interview); complete all 51 tools; in-app previews before saving; simplified Study ask box. |
| **D29** | Installer | One-click custom C# WinForms `Prism-Setup.exe` (replaces NSIS/MSI for 17 GB payload and zero Defender flags). |
| **D34, D36** | Final Architecture | Small Lite installer + optional field packs (8 fields) & AI tiers downloaded from GitHub Releases (`content-v1`, 31 files, SHA-256 each, split files joined on the PC); all 51 tools stay built-in; runtime stays 100% offline. |
| **D35** | Safe self-update | Optional, signed (ed25519) app updates from the `app-feed` release; never installs without a click; automatic rollback; version 0.2.0. |

---

## Chapter 13: Repository Map and How to Build & Run

> **In one sentence:** Prism separates lightweight source code inside Git from heavy binary engines and ZIM libraries staged outside the repository, with clear CLI commands to test, build, and package.

### Repository Structure

| Path | Purpose |
|---|---|
| `src/` | React + TypeScript UI (`main.tsx`, `catalog.ts`, `SetupWizard.tsx`, `ContentSettings.tsx`, `AboutUpdates.tsx`, `useUpdates.ts`, `updateClient.ts`, `Learn.tsx`, `Study.tsx`, `previews.tsx`, `FocusTimer.tsx`, `content-manifest.json`, `contentManifest.ts`). |
| `src/learn/tracks/` | 10 JSON course tracks (`c.json`, `cpp.json`, `css.json`, `excel.json`, `html.json`, `java.json`, `javascript.json`, `python.json`, `react.json`, `sql.json`). |
| `src-tauri/src/` | Rust backend (`main.rs`, `content.rs`, `update.rs`, `engines.rs`, `local.rs`, `notify.rs`, `update-public-key.txt`) + `Cargo.toml` + `tauri.conf.json`. |
| `installer/` | Custom C# WinForms installer (`PrismSetup.cs`, `build.ps1`, `app.manifest`). |
| `scripts/` | Automation & packaging (`e2e-windows.mjs`, `e2e-update.mjs`, `package-release.ps1`, `make-release-assets.ps1`, `make-update-release.ps1`, `sign-update.mjs`, `installed-smoke.mjs`, `live-content-qa.mjs`, `ui-tour.mjs`, `learn-sweep.mjs`, `measure-perf.mjs`, `check-track.mjs`, `verify-learn-examples.mjs`, `verify-content-manifest.mjs`, `ui-shots.mjs`). |
| `tests/` | Unit test suites (`*.test.ts`, 152 tests total). |
| `docs/` | Project documentation (`HANDOFF.md`, `DECISIONS.md`, `FIELD-PACKS.md`, `AUTO-UPDATE-PLAN.md`, `CODE-LAB-PLAN.md`, `PROJECT-REPORT.md`). |
| `C:\Users\Arjun\prism-engines` | External engine & content staging directory (FFmpeg, qpdf, Tesseract, `llama.cpp`, 3 GGUF models, 22 ZIMs — kept outside Git). |

### How to Build and Run (Windows 10/11 x64)

**Prerequisites:** Node.js 22+, Rust (MSVC toolchain), Visual Studio 2022 C++ Build Tools, Microsoft Edge WebView2.

```powershell
# 1. Install dependencies
npm ci

# 2. Run 152 unit tests, TypeScript check, and Vite production build
npm run check

# 3. Run Rust linter and 28 Rust tests
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test
cd ..

# 4. Run in development mode with staged engines
$env:PRISM_ENGINE_DIR = "C:\Users\Arjun\prism-engines"
npm run tauri dev

# 5. Build the release desktop executable (prism.exe)
npx tauri build --no-bundle

# 6. Build the custom installer and stage Lite or Full release
powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1 -Lite
powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1

# 7. Run the 131-check real-app Windows E2E suite
node scripts\e2e-windows.mjs
```

---

## Chapter 14: Performance and Storage

> **In one sentence:** Prism starts in about 0.4 s and runs comfortably in ~400 MB idle RAM, achieves up to 74.6 tokens/s on local AI, and shrinks the initial download from 17.15 GB to a 434 MB Lite zip plus user-chosen packs.

### Runtime Performance (`docs/HANDOFF.md`)

- **Idle Memory Footprint (`[BUILT AND VERIFIED]` on dev PC, 3 runs, 2026-12-18):** **402 MB working set** (**254 MB private**, 7 processes); window visible in about **0.41 s** (warm cache). Earlier measurement of an older build: 377 MB / 200 MB.
- **Resource Guards for 8 GB i3/i5 Laptops (`[BUILT AND VERIFIED]` in code; `[BUILT BUT NOT VERIFIED]` on actual i3/i5 hardware):**
  - `llama-server.exe` runs at most `min(physical_cores - 1, 4)` threads, stays warm between questions, and shuts down after **5 minutes of idle time**.
  - Auto-mode falls back to the next installed model tier if a model fails to load.
  - **One** `kiwix-serve` process serves all selected ZIMs simultaneously.
  - **Eco mode** disables backdrop blur on low-thread PCs.
- **Local AI Speed (`llama-server.exe` `-t 4 -tb 4 -c 4096 -ngl 0` on Ryzen 9 5950X, 3 streamed runs, 128-token insertion-sort prompt) `[BUILT AND VERIFIED]`:**
  - **Small (0.5B):** **74.62 tok/s**, 226 ms time to first token.
  - **Balanced (1.5B):** **32.86 tok/s**, 365 ms time to first token.
  - **High (3B):** **17.16 tok/s**, 703 ms time to first token.

### Storage Comparison: Before (Monolithic) vs. Now (Modular D34)

| Metric | Before (Full Offline Bundle) | Now (Lite Installer + Chosen Packs) |
|---|---|---|
| **Initial Installer Size** | **17.14 GB** (`C:\Users\Arjun\Prism-Setup`, all engines + 3 models + 22 ZIMs) `[BUILT AND VERIFIED]` | **0.65 GB** staged / **433.7 MB** zipped (`Prism-Setup-Lite.zip`) `[BUILT AND VERIFIED]` |
| **All 51 Tools Available?** | Yes | **Yes** (0 extra downloads needed) `[BUILT AND VERIFIED]` |
| **Minimal CS Student Setup** | Forced 17.14 GB | ~0.49 GB (Small AI) + 1.26 GB (CS seed pack) ≈ **1.75 GB** `[BUILT AND VERIFIED]` |
| **Balanced Typical Setup** | Forced 17.14 GB | ~1.12 GB (Balanced AI) + 1.26 GB (CS) ≈ **2.38 GB** `[BUILT AND VERIFIED]` |
| **Full Offline USB / Blu-ray** | 17.14 GB | Still supported via `package-release.ps1` (without `-Lite`) `[BUILT AND VERIFIED]` |

---

## Chapter 15: Limitations and Honest Unverified Items

> **In one sentence:** In keeping with Rule R2, this chapter lists every known product limitation and every path that has not yet been tested end-to-end.

### Known Product Limitations

1. **Visual PDF Signing Only:** **Sign PDF** places a drawn or typed signature image onto a PDF page; it is **not** a certificate-based cryptographic digital signature `[BUILT AND VERIFIED]`.
2. **Editor PDF Inline Styling:** Document Editor **DOCX** export preserves bold, italic, and underline; **PDF** export preserves headings and lists, but drops inline bold/italic/underline inside paragraphs and supports Windows-1252 text (`[BUILT AND VERIFIED]`).
3. **Small AI Accuracy:** The 0.5B/1.5B local models can occasionally give weak coding examples or add minor details when rewriting; Prism displays a reminder to verify facts (`[BUILT AND VERIFIED]`).
4. **Windows Only (Current Release):** Linux and macOS builds are deferred until after teacher review (D1) `[PLANNED]`.

### Honest List of `[BUILT BUT NOT VERIFIED]` Items

Items that were unverified earlier and are **now verified** (2026-12-18): live upload and download of `content-v1` from GitHub; a silent per-user install, installed-copy test run and uninstall of both the Lite and the Full installer; the live self-update from the real `app-feed`; light-mode, narrow and zoom screenshots of every main screen (80-screen UI tour).

Still **not verified** (cannot be checked from the development PC):

- **All-Users (`Program Files`) UAC Install of 0.2.0:** only per-user installs of this build were run; the elevated install needs an interactive UAC click.
- **WebView2-Missing Branch:** the dev PC already has WebView2, so the bundled WebView2 installer branch in `PrismSetup.cs` has not been triggered on a bare Windows image.
- **Defender / SmartScreen on Another PC:** `Prism-Setup*.exe` and `prism.exe` are unsigned, so Windows may show a warning on an external PC (*More info > Run anyway*).
- **Native Windows Save Dialog:** automated tests bypass it because it blocks headless automation.
- **Target Hardware Timing:** all speeds were measured on a Ryzen 9 5950X dev PC, not on an Intel Core i3/i5 10th Gen with 8 GB RAM.
- **Largest Downloads:** the live QA downloaded the Small and Balanced AI tiers and the biggest split pack (Wikibooks); the High AI tier and the other large packs are covered by manifest hash checks, not by a live download.
- **Full Lesson Proofreading & ZIM Metadata Audit:** all 660 legacy MCQs were lead-checked, 10/10 tracks passed `check-track.mjs`, 278 executable examples passed and the Learn sweep walked random lessons in every course; however, a full line-by-line human read of all 526 lessons and a `zimdump info` licence check on every DevDocs/PhET/freeCodeCamp ZIM have not been completed.

---

## Chapter 16: Future Work (`[PLANNED]`)

> **In one sentence:** Future milestones add a Code Lab with downloadable Python/Java/C/C++ runtimes and graded exercises, more field packs, and Linux/macOS support (the signed auto-update is already built, see Chapter 10).

1. **Auto-Update with `ed25519` Signatures (`docs/AUTO-UPDATE-PLAN.md`) `[BUILT AND VERIFIED]`:** built in 0.2.0 (Settings > About & updates), tested with 12 Rust tests, 9 real-app scenarios and a live update from the real `app-feed` release.
2. **Code Lab (`docs/CODE-LAB-PLAN.md`) `[PLANNED]`:**
   - One-click downloadable language runtimes in `content-manifest.json` (`kind: "runtime"`): embeddable CPython, MinGW-w64/w64devkit GCC (C/C++), and Temurin JDK (Java), plus optional NumPy/pandas packs.
   - Sandboxed Rust `run_code(language, files, stdin, timeout)` runner with hidden test cases after each chapter and 1–3 end-of-level projects per course.
3. **Expanded Field Packs (`docs/FIELD-PACKS.md`) `[PLANNED]`:**
   - Adding Minimal (`M`) vs. Full (`F`) tiers and subject-specific Stack Exchange / PhET packs (Electronics, Arduino, DSP, Engineering, Robotics, Biology, Chemistry) to `content-manifest.json`.
4. **Cross-Platform Ports (D1) `[PLANNED]`:**
   - Packaging Prism for **Linux** and **macOS** using Tauri 2 after the Windows teacher demonstration.

---

## Chapter 17: Viva Preparation (30 Teacher Questions & Short Answers)

> **In one sentence:** Thirty concise, honest answers to likely viva and presentation questions from a teacher or examiner.

1. **What is Prism in one line?**  
   Prism is an offline-first Windows desktop workspace combining 51 file tools, 10 coding courses, a local AI study tutor, offline encyclopedias, a document editor, and a planner.
2. **Why did you choose Tauri 2 instead of Electron?**  
   Electron bundles a full Chromium browser in every app (~150+ MB and higher RAM). Tauri 2 uses Windows' built-in WebView2 and a Rust backend, keeping idle RAM around 377 MB and the core executable small.
3. **How does Prism work with Wi-Fi turned off?**  
   All 51 tools, 526 lessons, FFmpeg, qpdf, Tesseract, `llama-server.exe`, and `kiwix-serve` run locally on the PC with zero cloud API calls at runtime.
4. **Why did you replace the single 17 GB installer with a Lite installer?**  
   A 17.14 GB installer is too heavy to download online and wastes disk space. The Lite installer (`433.7 MB` zip) lets students download only the AI tier and subject packs they need from GitHub Releases.
5. **What happens if a student clicks "Skip for now" during setup?**  
   All 51 file tools, the Document Editor, Planner, Focus Timer, and all 10 Learn courses work immediately; AI/library features show a friendly link to install packs later in Settings or Capabilities.
6. **How does Prism recommend the right AI model for a student's PC?**  
   Rust queries Windows physical RAM via `GlobalMemoryStatusEx`: `< 4 GB` recommends Small (0.5B), `4–8 GB` recommends Balanced (1.5B), and `>= 8 GB` recommends High (3B).
7. **Why not include a 7B or 13B AI model?**  
   Our target hardware is an 8 GB RAM Intel i3/i5 laptop (D19). Models above 3B are too slow and exhaust RAM on integrated-graphics laptops.
8. **How do you handle GitHub Releases' 2 GiB file size limit?**  
   `scripts/make-release-assets.ps1` splits files above 1.9 GB (like `math.stackexchange` at 7.42 GB and `wikibooks` at 3.54 GB) into `.part001`, `.part002` parts. Rust downloads, verifies each part's SHA-256, joins them, and verifies the final SHA-256.
9. **What happens if the internet disconnects mid-download?**  
   Partial downloads stay in the staging folder as `.part` files. Resuming sends an HTTP `Range: bytes=N-` header so the download continues from where it stopped.
10. **How do you prevent malicious or tampered downloads?**  
    Rust enforces HTTPS and an allow-list of official GitHub release hosts, validates safe filenames, and checks SHA-256 digests before moving any file out of staging.
11. **What if Prism is installed in read-only `Program Files` and the user downloads a pack later?**  
    `writable_content_dir()` checks if `prism-engines` beside `prism.exe` is writable; if not, it automatically saves downloaded models and ZIMs to `%LOCALAPPDATA%\Prism\prism-engines` without needing admin rights.
12. **How does the Study Tutor answer questions from a 50-page PDF?**  
    `src/retrieval.ts` splits the extracted PDF text into ~900-character chunks, ranks the top 6 chunks locally using TF-IDF + phrase matching, and feeds only those chunks to the local Qwen2.5 model with a mandatory `References: file p.N` citation.
13. **How do you search 22 Kiwix ZIM libraries without crashing an 8 GB laptop?**  
    Instead of launching 22 separate servers, Prism launches **one** `kiwix-serve` process for all valid ZIM files and skips incomplete/corrupt ZIMs via a header and size check.
14. **What happens to `llama-server` or `ffmpeg` if Prism crashes?**  
    `main.rs` attaches child processes to a Windows **Job Object** (`win32job`), so Windows automatically terminates all child engines when Prism exits—0 orphan processes.
15. **How does `prismfile://` keep local file previews secure?**  
    The webview cannot read arbitrary paths. Rust generates a random 128-bit token per approved file (`ALLOWED_FILES`) and serves byte-range chunks (up to 4 MB) only for registered tokens.
16. **How does Merge Videos work so fast?**  
    `engines.rs` probes every clip with FFmpeg; if video and audio streams match, it uses lossless stream-copy (`concat` demuxer) with zero re-encoding. If clips differ, it automatically falls back to re-encoding and informs the user.
17. **Why did you build a custom C# installer instead of using NSIS?**  
    Windows Defender flagged Tauri's NSIS plugin as a heuristic false positive (`Trojan:Win32/Suschil!rfn`), and MSI cannot carry 17 GB. Our 49 KB C# WinForms installer avoids both issues and requires no external SDK to compile.
18. **What if the user declines the Windows UAC admin prompt during installation?**  
    `PrismSetup.exe` gracefully offers **"install just for me"** into `%LOCALAPPDATA%\Programs\Prism` with shortcuts and an uninstaller, requiring zero admin rights.
19. **How does the Command Bar work without an internet connection?**  
    `src/router.ts` parses natural-language commands deterministically in TypeScript into a 1–3 step tool plan, fills safe defaults, and requires user review/approval before running.
20. **Is Sign PDF a legally binding cryptographic digital signature?**  
    No—and we state that honestly. It places a drawn or typed signature image onto a PDF page (supporting rotated pages), not an X.509 certificate signature.
21. **Can students run Python, Java, C, and C++ code inside Prism today?**  
    Not yet. HTML, CSS, and JavaScript run live in the browser/webview today; Python, Java, C, and C++ runtimes are `[PLANNED]` in `docs/CODE-LAB-PLAN.md` and honestly tagged "coming soon" in the UI.
22. **How are the 10 Learn courses structured?**  
    526 small "Format 2" lessons across 10 courses (Basic and Intermediate), each with a 1-line intro, 4–5 points, an example, a flowchart, and an MCQ, plus 200 level-interview questions and a daily interview streak.
23. **How did you test that Prism actually works as a real desktop app?**  
    Beyond 152 unit tests and 28 Rust tests, `scripts/e2e-windows.mjs` launches the real compiled `prism.exe` and runs **131 automated end-to-end checks** (passed twice in a row, and again against the installed copy) across tools, engines, Learn, Study, Capabilities, and local-server downloads; `scripts/e2e-update.mjs` adds 9 update scenarios, and live QA downloaded real content from GitHub.
24. **What is Eco Mode?**  
    Eco Mode disables frosted glass `backdrop-filter` blur effects so older laptops with integrated graphics stay smooth. It can be toggled manually or enabled automatically on low-thread PCs.
25. **Why are LibreTexts and TED ZIMs excluded from your field packs?**  
    LibreTexts uses CC BY-NC-SA (non-commercial) and TED uses CC BY-NC-ND, which restrict redistribution; we only host/recommend open-redistributable CC BY-SA / CC BY / permissive packs.
26. **How will future app updates work without breaking offline use?**  
    Built in 0.2.0 (`[BUILT AND VERIFIED]`, see `docs/AUTO-UPDATE-PLAN.md` and Chapter 10): an optional background check against GitHub Releases using `ed25519` signed zips, installed only when the user presses Update, with automatic rollback on failure and full offline independence.
27. **What was the hardest bug you fixed?**  
    Several real bugs were caught by E2E and screenshot checks: e.g., CSS Try-it showing raw CSS text instead of styling a sample HTML page, stale tool errors persisting after file removal, and `>=` rendering as a ligature in beginner code lessons.
28. **How do you prevent `llama-server` from wasting battery or RAM when idle?**  
    It stays warm for fast follow-up questions and automatically shuts down after **5 minutes** of inactivity.
29. **What licences do your bundled engines use?**  
    Permissive and shippable open-source licences: MIT (`llama.cpp`, `pdf-lib`), Apache-2.0 (`qpdf`, Tesseract, `pdfjs-dist`), GPL (`FFmpeg`, `kiwix-tools`), and CC BY-SA / upstream licences for ZIMs.
30. **What parts of the project are still unverified?**  
    Live upload/download from GitHub `content-v1`, an interactive all-users UAC install, the WebView2-missing install branch, SmartScreen on a third-party PC, the native Windows Save dialog, and timing on an actual 8 GB i3/i5 laptop.

---

## Chapter 18: Glossary

> **In one sentence:** Plain-English definitions of every technical term used in this report.

- **Atomic Move:** Moving a completed file from a temporary staging folder to its final folder in one instant step so the app never sees a half-written file.
- **CSP (Content Security Policy):** A security rule inside the webview that blocks unauthorized scripts and restricts which web addresses the app can contact.
- **DOCX / PDF:** Standard document formats—DOCX is editable in Microsoft Word/LibreOffice; PDF is fixed-layout for printing and sharing.
- **E2E (End-to-End) Test:** An automated test that launches the real compiled `prism.exe` and clicks buttons just like a human user.
- **FFmpeg:** An open-source command-line engine used by Prism to compress, trim, resize, speed-adjust, and merge audio/video files.
- **GGUF:** A compact binary file format used by `llama.cpp` to store quantized local AI models (such as Qwen2.5).
- **HTTP `Range`:** A standard web request header (`bytes=N-`) that lets a downloader resume from the exact byte where it paused or disconnected.
- **IPC (Inter-Process Communication):** The bridge that lets the React UI ask the Rust backend to run native tools or downloads.
- **Job Object (Windows):** A Windows kernel feature that groups child processes under Prism so they are all closed automatically if Prism exits or crashes.
- **Kiwix / ZIM:** Kiwix is an offline reader; `.zim` is a compressed archive format that stores entire websites (like Wikipedia or Stack Exchange) in a single file.
- **llama.cpp:** A fast C/C++ engine (`llama-server.exe`) that runs AI language models locally on a laptop's CPU.
- **Manifest (`content-manifest.json`):** A JSON catalogue listing available models, fields, packs, file sizes, and SHA-256 hashes.
- **OCR (Optical Character Recognition):** Converting text inside photos or scanned pages into selectable digital text (powered by Tesseract).
- **qpdf:** An open-source tool used by Prism to compress, password-protect (encrypt), and unlock PDFs.
- **RAG / TF-IDF:** Retrieval-Augmented Generation—finding the most relevant paragraphs in a student's notes using word-frequency scoring (TF-IDF) before asking the local AI to answer.
- **SHA-256:** A 64-character cryptographic fingerprint used to prove a downloaded file is 100% intact and untampered.
- **Stream Copy:** Merging or trimming video/audio without re-encoding, making the operation nearly instant and lossless.
- **Tauri 2:** A framework that builds small, fast desktop apps using a Rust backend and the OS's built-in webview (WebView2 on Windows).
- **WebView2:** Microsoft Edge's built-in rendering engine on Windows 10/11 used by Tauri to display Prism's UI.

---

## Chapter 19: Appendix

> **In one sentence:** Complete reference tables for all 51 tools, 10 courses (526 lessons), pack/model sizes, commands, folder map, references, presentation talking points, and a live demo script.

### 19.1 Full 51-Tool Inventory (`src/catalog.ts`) `[BUILT AND VERIFIED]`

#### PDF Tools (13)
| # | Tool Name | ID | Description |
|---|---|---|---|
| 1 | Merge PDF | `merge-pdf` | Combine PDFs in the order you choose. |
| 2 | Split PDF | `split-pdf` | Save each selected page as its own PDF. |
| 3 | Compress PDF | `compress-pdf` | Optimize PDF streams and remove unreferenced data (`qpdf`). |
| 4 | Rotate PDF | `rotate-pdf` | Turn selected pages by 90, 180 or 270 degrees. |
| 5 | Rearrange PDF | `reorder-pdf` | Keep, remove or reorder pages using a page list. |
| 6 | Images to PDF | `images-pdf` | Turn photos or scans into a single PDF. |
| 7 | PDF to Images | `pdf-images` | Export selected pages as PNG or JPEG images. |
| 8 | Extract PDF Text | `pdf-text` | Save selectable text with page numbers. |
| 9 | Watermark PDF | `watermark-pdf` | Place a subtle text watermark on every page. |
| 10 | Add PDF Page Numbers | `number-pdf` | Number every page in a PDF from a starting number. |
| 11 | Sign PDF | `sign-pdf` | Draw or type your signature and place it on a page. |
| 12 | Protect PDF | `protect-pdf` | Encrypt a PDF with a password (`qpdf`). |
| 13 | Unlock PDF | `unlock-pdf` | Remove encryption using the existing password (`qpdf`). |

#### Image Tools (13)
| # | Tool Name | ID | Description |
|---|---|---|---|
| 14 | Resize Images | `resize-image` | Set a width or a percentage and preserve the aspect ratio. |
| 15 | Compress Images | `compress-image` | Reduce image size with JPEG or WebP encoding. |
| 16 | Crop Image | `crop-image` | Keep a rectangle from the original image. |
| 17 | Rotate or Flip Images | `rotate-image` | Change orientation in a batch. |
| 18 | Convert Images | `convert-image` | Convert images to PNG, JPEG, WebP, BMP or a Windows icon (ICO). |
| 19 | Grayscale Images | `gray-image` | Convert color images to grayscale. |
| 20 | Pixelate Images | `pixelate-image` | Give an image a blocky effect without changing its dimensions. |
| 21 | Blur Images | `blur-image` | Soften an image or hide its details. |
| 22 | Round Profile Photo | `round-image` | Crop a centered circle with transparent corners. |
| 23 | Watermark Images | `watermark-image` | Place text at the bottom of each image. |
| 24 | Extract Image Palette | `image-palette` | List prominent image colors as hex codes. |
| 25 | Add Image Border | `border-image` | Frame an image with a solid color. |
| 26 | Photo to Text | `ocr-image` | Extract English text from photos and screenshots (`tesseract`). |

#### Media Tools (9, all powered by `ffmpeg`)
| # | Tool Name | ID | Description |
|---|---|---|---|
| 27 | Compress Video | `compress-video` | Re-encode video as H.264 MP4 using a quality setting. |
| 28 | Trim Media | `trim-media` | Save a clip from an audio or video file. |
| 29 | Extract Audio | `extract-audio` | Save the audio track from a video as MP3. |
| 30 | Convert Media | `convert-media` | Convert to MP4, MP3, WAV, OGG or AAC. |
| 31 | Mute Video | `mute-video` | Export a video without an audio track. |
| 32 | Resize Video | `resize-video` | Lower a video's resolution while keeping its aspect ratio and audio. |
| 33 | Video to GIF | `video-gif` | Make an animated GIF from the start of a video. |
| 34 | Change Playback Speed | `speed-media` | Speed up or slow down a video or audio file while keeping the pitch. |
| 35 | Merge Videos | `merge-video` | Join multiple video clips into one MP4 in the order you choose. |

#### File & Data Tools (16)
| # | Tool Name | ID | Description |
|---|---|---|---|
| 36 | CSV ↔ JSON | `csv-json` | Convert CSV with headers or a JSON array of objects. |
| 37 | Create ZIP | `create-zip` | Bundle multiple files into one archive. |
| 38 | Extract ZIP | `extract-zip` | List files in a ZIP and save them individually. |
| 39 | Generate QR Code | `qr-code` | Create a PNG QR code from a URL or text. |
| 40 | Generate Password | `password` | Generate a password using device randomness. |
| 41 | Word Count | `word-count` | Count words, characters and reading time. |
| 42 | Generate UUID | `uuid` | Create random version 4 identifiers offline. |
| 43 | Convert Text Case | `text-case` | Convert text to UPPERCASE, lowercase, Title Case, camelCase or snake_case. |
| 44 | Unit Converter | `unit-converter` | Convert lengths, weights and temperatures. |
| 45 | Number Base Converter | `number-base` | Convert integers between binary, octal, decimal and hexadecimal. |
| 46 | CGPA Calculator | `cgpa` | Compute weighted CGPA from credits and grade points. |
| 47 | XML ↔ JSON | `xml-json` | Export XML elements/attributes/text as JSON and back. |
| 48 | CSV ↔ Excel | `csv-xlsx` | Make an Excel workbook from a CSV, or export the first worksheet as CSV. |
| 49 | Markdown to HTML | `markdown-html` | Write Markdown with a live preview and save it as a web page. |
| 50 | Wi-Fi QR Code | `wifi-qr` | Create a Wi-Fi QR image from SSID and security settings. |
| 51 | Compare Text | `text-diff` | Compare two versions side by side and highlight added and removed lines. |

### 19.2 Course Topic Counts (`src/learn/tracks/*.json`) `[BUILT AND VERIFIED]`

| Course | Track ID | Basic Topics | Intermediate Topics | Total Topics | Level Interviews |
|---|---|---|---|---|---|
| C | `c` | 30 | 26 | **56** | 10 + 10 = 20 |
| C++ | `cpp` | 37 | 24 | **61** | 10 + 10 = 20 |
| CSS | `css` | 28 | 20 | **48** | 10 + 10 = 20 |
| Excel | `excel` | 26 | 21 | **47** | 10 + 10 = 20 |
| HTML | `html` | 26 | 22 | **48** | 10 + 10 = 20 |
| Java | `java` | 33 | 20 | **53** | 10 + 10 = 20 |
| JavaScript | `javascript` | 32 | 29 | **61** | 10 + 10 = 20 |
| Python | `python` | 29 | 21 | **50** | 10 + 10 = 20 |
| React | `react` | 29 | 21 | **50** | 10 + 10 = 20 |
| SQL & MySQL | `sql` | 30 | 22 | **52** | 10 + 10 = 20 |
| **Total (10 Courses)** | — | **300** | **226** | **526** | **200** |

### 19.3 Command Cheat Sheet

**Example Command Bar Prompts:**
- `"Merge PDFs"`
- `"Resize images to 800px and convert to WebP"`
- `"Extract text from photo"` → routes to `ocr-image`
- `"Extract text from PDF"` → routes to `pdf-text`
- `"Compress video then extract audio"`
- `"Merge videos"`

**Developer & Packaging Commands:**
- `npm run check` — 152 unit tests + TypeScript + Vite build
- `cargo clippy --all-targets -- -D warnings` & `cargo test` — Rust lints + 28 Rust tests
- `node scripts\e2e-windows.mjs` — 131 real-app Windows E2E checks
- `powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1 -Lite` — Lite installer
- `powershell -ExecutionPolicy Bypass -File scripts\make-release-assets.ps1` — Split >1.9 GB assets & build release manifest

### 19.4 References

- **Prism GitHub Repository:** `https://github.com/arjunsinghmehrsort-cell/Prism`
- **Tauri 2 Framework:** `https://tauri.app/`
- **React & TypeScript:** `https://react.dev/`, `https://www.typescriptlang.org/`
- **llama.cpp & Qwen2.5:** `https://github.com/ggml-org/llama.cpp`, `https://huggingface.co/Qwen`
- **Kiwix Offline Libraries:** `https://kiwix.org/`, `https://download.kiwix.org/zim/`
- **FFmpeg, qpdf, Tesseract:** `https://ffmpeg.org/`, `https://github.com/qpdf/qpdf`, `https://github.com/tesseract-ocr/tesseract`

---

## One-Page Talking Points for a 10-Minute Presentation

1. **Hook (1 min):** Ask the teacher: *"What happens when a student in a hostel or lab with no Wi-Fi needs to merge PDFs, compress a lab video, OCR a blackboard photo, and revise Python?"* Cloud tools fail, subscriptions cost money, and manual setups are painful.
2. **What Prism Is (1.5 min):** An offline-first Windows 10/11 desktop workspace built with **Tauri 2 (Rust)** and **React (TypeScript)**. One app, 51 tools, 10 coding courses (526 lessons), an AI study tutor, offline encyclopedias, AI writer, document editor, planner, and focus timer.
3. **New Modular Architecture (2.5 min):** Explain the pivot from a 17.14 GB monolithic installer to **Lite (`433.7 MB` zip) + Capabilities**. Show how Prism reads PC RAM (`GlobalMemoryStatusEx`), recommends Small/Balanced/High AI, deduplicates 8 field packs, splits >1.9 GB assets for GitHub Releases, resumes with HTTP `Range`, and verifies every byte with SHA-256.
4. **Live Demo (3 min):** Run the Demo Script below (Command Bar → Merge/Preview → Learn CSS Try-it → Study Tutor cited answer → Capabilities).
5. **Engineering Rigor & Security (1 min):** Highlight 152 unit tests, 28 Rust tests, 131/131 real-app E2E checks (twice in a row), signed self-update with rollback, Windows Job Object (0 orphan processes), `prismfile://` token security, and strict offline runtime.
6. **Honest Limitations & Future Work (1 min):** State clearly what is planned (`ed25519` auto-updates, Code Lab Python/Java/C/C++ runtimes) and close for questions.

---

## Step-by-Step Demo Script (Wi-Fi Off Recommended)

1. **Open Prism & Show Capabilities (1 min):**
   - Click **Capabilities** in the sidebar.
   - *Say:* *"Prism detects my PC's RAM automatically and recommends the right AI tier. All 51 tools work immediately even if I skip downloads, and each field pack shows exact sizes without double-counting shared libraries."*
   - Toggle **Electrical / Electronics** or **Computer Science** to show the **Your Prism** live panel updating.
2. **Tools Hub + In-App Preview (1 min):**
   - Click **Tools hub** → select **Crop Image** or **Resize Images**, drop a sample image, and adjust the crop box / width.
   - *Say:* *"Every tool previews its result inside Prism before saving—zero data ever leaves this laptop."*
3. **Command Bar Chaining (1 min):**
   - Press the Command Bar, type `"Resize images to 800px and convert to WebP"`, and press Enter.
   - *Say:* *"Prism converts plain English into an editable, approval-based plan—no cloud AI needed."*
4. **Learn to Code (1 min):**
   - Open **Learn to code** → **CSS** → open any Basic lesson → click **Example** → **Try it**.
   - *Say:* *"We have 10 courses and 526 small step-by-step lessons with flowcharts, quizzes, and a live Try-it editor."*
5. **Study Tutor with Cited Answer (1 min):**
   - Open **Study tutor**, load the sample OS lecture PDF, and ask a question (e.g., *"What is paging?"*).
   - *Say:* *"Prism chunks the PDF locally, finds the top sections with TF-IDF, and answers using the local Qwen2.5 model with exact page citations (`References: ... p.N`)."*
6. **Wrap-Up (30 sec):**
   - Briefly flash **Dark/Light theme** or **Focus Timer** in the sidebar, then invite teacher questions.
