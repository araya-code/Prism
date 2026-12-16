# Offline Agentic Desktop Hub — Master Project Plan & Architecture

**Author:** Arjun (B.Tech Computer Science)  
**Target Deadline:** 2-Day Sprint (Wednesday Night → Friday 10:00 AM – 12:00 PM, ~40 Hours)  
**Distribution Media:** 8.5 GB Dual-Layer DVD (`DVD+R DL`, ~7.5 GB usable) + Mirrored USB Flash Drive Backup  
**Target Audience:** Everyday Users, B.Tech Computer Science Students, and Biotechnology Students  

---

## 1. Project Purpose & Vision

Build a **100% offline, cross-platform desktop application** in **Rust (Tauri v2)** that combines three major capabilities inside a single, Apple-style **Dynamic Liquid Glass** interface:

1. **60+ Everyday Offline Tools (TinyWow-Style Hub):** A searchable, categorized utility hub for PDF manipulation, image resizing/conversion, video/audio conversion, document/font editing, data conversion, and daily productivity—all running locally with zero internet or cloud uploads.
2. **Natural-Language AI Command Bar:** Users can either click tools manually **or** drop files and instruct the local AI in plain English (e.g., *"Combine these 10 notebook photos into one PDF, read them, and explain Normalization"* or *"Resize these PNGs to 800px and convert to WebP"*).
3. **Offline Study Tutor & Knowledge Base (CS + Biotechnology):** Students can drop any textbook PDF or photographed notes to generate structured summaries and ask grounded Q&A with page citations, backed by an offline **Computer Science + Biotechnology Wikipedia** archive.

---

## 2. Target Hardware, Storage & Strict Engineering Limitations

### Target Device Profile (Low-End PC Friendly)
* **CPU:** Intel Core i3 or i5 (10th / 11th Generation) — **CPU-only inference (no dedicated GPU required)**.
* **RAM:** **8 GB System RAM** (Windows 10/11 already uses ~3.5–4 GB, leaving ~3.5–4 GB available).
* **GPU:** Integrated Intel UHD Graphics.
* **Operating Systems:** Windows 10/11, Linux (Ubuntu/Debian/Fedora), and macOS (Intel & Apple Silicon).

### Strict Engineering Limitations & Rules
1. **The "Strict On-Demand" RAM Rule (Peak Active RAM < 2.8 GB):**
   * Disk storage (7.5 GB) is large, but active RAM (8 GB) is tight. **Nothing runs in the background or loads at startup.**
   * Idle UI + SQLite metadata stays around **~100–180 MB RAM**.
   * **Single-Model RAM Lock:** Only **one** AI model (Chat LLM *or* Embedding model *or* Voice/OCR) is allowed in RAM at any moment. Ollama is configured with `keep_alive: "30s"` and `num_ctx: 4096` so idle models unload automatically.
   * **Thread-Capped Rust Parallelism:** `rayon` worker threads are capped at `num_cpus - 1` so an i3 CPU never freezes the OS during batch image/PDF tasks.
2. **No Pure-Rust GPU Shaders or C++ Binding Compilation:**
   * To finish reliably in 2 days without MSVC/CMake linker failures, we use **Tauri v2 + React** for the UI and **pre-compiled sidecar binaries** (`ffmpeg`, `kiwix-serve`, `qpdf`) instead of compiling C++ libraries from scratch.
3. **Zero-Fail Teacher Installation Guarantee:**
   * The app must not require internet, Python environments, Node.js, or complex command-line setup on the teacher's computer.
   * Every OS folder includes a **standard installer** AND a **zero-install portable option** where possible (e.g., Linux `.AppImage`, Windows standalone `.exe` / installer).

---

## 3. Core Architecture & Tech Stack Decisions

| Layer | Technology Choice | Why We Chose It |
| :--- | :--- | :--- |
| **Desktop Framework** | **Tauri v2 (Rust)** | Tiny native binaries (~25–50 MB), low RAM, native OS access, cross-platform builds. |
| **Frontend UI** | **React 18 + TypeScript + Tailwind CSS** | Fastest way to build 60+ tools via reusable templates; easy to style with Liquid Glass. |
| **Tool Architecture** | **Schema-Driven Tool Registry (`toolsRegistry.ts`)** | One JSON manifest powers both the Searchable Tools Hub and the AI Command Router. |
| **Local Database & RAG** | **SQLite (`rusqlite` + `sqlite-vec`)** | Single-file local DB for daily schedules, task history, and PDF vector embeddings. |
| **Local AI Runtime** | **Ollama** (bundled offline) | Clean localhost HTTP API (`/api/chat`, `/api/embed`), automatic model unloading. |
| **Sidecar Engines** | **`ffmpeg`**, **`kiwix-serve`**, **`qpdf`** | Pre-compiled binaries spawned by Rust on demand via `tauri-plugin-shell` and killed immediately after use. |
| **Pure-Rust Native Crates** | `image`, `lopdf`, `pdf_oxide`, `ocrs`, `rayon`, `zip`, `csv` | Millisecond local execution for images, PDFs, photo OCR, and file conversions. |

---

## 4. UI/UX Design: Dynamic Apple-Style Liquid Glass

### Visual & Performance Strategy
* **Native OS Window Material (`tauri-apps/window-vibrancy`):**
  * **macOS:** Native `apply_liquid_glass` / `apply_vibrancy`.
  * **Windows 11:** **`apply_mica`** (fast, GPU-cheap wallpaper sampling; explicitly **avoid** `apply_acrylic`/`apply_blur` which lag when dragging windows on Windows).
  * **Windows 10 & Linux Fallback:** Subtle animated ambient gradient canvas behind frosted translucent cards (`rgba` surfaces, `1px` specular highlight borders, soft inner top glow, light `backdrop-filter: blur(10px)`).
* **React Dynamic Glass Lens:** Lightweight SVG displacement refraction (e.g., `liquid-glass-web-react` or custom CSS `--mouse-x`/`--mouse-y` specular sheen) so cards feel interactive and glossy without heavy shaders.
* **Automatic "Eco-Mode" for Low-End PCs:**
  * Manual toggle in the top bar: **Full Glass / Low-End Eco Mode**.
  * Automatically pauses glass animations and reduces blur whenever Ollama is actively generating tokens, freeing 100% of CPU/iGPU power for faster AI responses.

### 5 Reusable UI Templates (Powering 60+ Tools)
Instead of building 60 separate screens, the UI has a sleek glass sidebar + `Ctrl+K` Command Palette + 5 reusable templates:
1. **`ToolsHubView`:** TinyWow-style searchable grid with instant search (`Search 60+ tools...`) and category pills (`All`, `PDF`, `Image`, `Video/Audio`, `File/Data`, `AI Write`, `Study`).
2. **`FileProcessorTemplate`:** Dynamically renders drag-and-drop input + parameter controls (sliders, dropdowns, toggles) for all 35+ PDF, Image, Video, and File tools.
3. **`AIWriteTemplate`:** Dynamically renders text input, tone/length selectors, and streaming output for all 14+ AI Writing & Coding tools.
4. **`StudyTutorTemplate`:** Split-screen PDF/Photo Upload & Summary panel on the left + Grounded Q&A chat (with page citations & CS/Biotech Wikipedia search) on the right.
5. **`WorkspaceViews`:** Rich Document & Font Editor (DOCX/PDF export) + Daily Scheduler & Reminders.

---

## 5. Offline Knowledge Base (Computer Science + Biotechnology)

Rather than using a massive 100+ GB archive, we bundle official **Kiwix `nopic` (text-only) `.zim` files**, served locally on demand via the **`kiwix-serve`** sidecar:

| Subject Domain | Kiwix `.zim` Package (`nopic` flavor) | Est. Disk Size | Who Uses It |
| :--- | :--- | :--- | :--- |
| **Computer Science** | `wikipedia_en_computer_nopic.zim` | ~450 MB | B.Tech CS (OS, DBMS, Algorithms, Networks, AI) |
| **Mathematics** | `wikipedia_en_mathematics_nopic.zim` | ~300 MB | CS & Engineering (Discrete Math, Calculus, Linear Algebra) |
| **Biotechnology & Life Sciences** | `wikipedia_en_biology_nopic.zim` + `wikipedia_en_chemistry_nopic.zim` (or `wikipedia_en_medicine_nopic.zim`) | ~900 MB – 1.1 GB | Biotech Students (Genetics, Molecular Biology, Biochemistry, Microbiology) |
| **Total Knowledge Base** | **Offline CS + Biotech Encyclopedia** | **~1.7 – 1.9 GB** | **0 MB RAM when idle; < 30 MB RAM when searching** |

**How it works with the AI:** When a CS or Biotech student asks a question, Rust queries `kiwix-serve` over `localhost`, retrieves the clean verified Wikipedia article text, and passes it to the local LLM to explain in simple, exam-ready terms—preventing hallucinations.

---

## 6. Complete 60+ Offline Tools Blueprint (5 Engines)

Every tool below is registered in `toolsRegistry.ts` so it works **both** from the Searchable Tools Hub **and** via the AI Command Bar.

### Engine 1: PDF Tools (Rust `lopdf` / `pdf_oxide` + `qpdf` sidecar) — 14 Tools
1. Merge PDF
2. Split PDF
3. Compress PDF
4. Rotate PDF Pages
5. Delete / Rearrange PDF Pages
6. Protect PDF (Add Password)
7. Unlock PDF (Remove Password)
8. Add Page Numbers
9. Add Text Watermark
10. Images (JPG/PNG/WebP/Photos) → PDF
11. PDF → JPG / PNG Images
12. Extract Plain Text from PDF
13. eSign PDF (Draw/Place Signature)
14. **PDF Textbook Summarizer & Grounded Q&A (Local RAG)**

### Engine 2: Image & OCR Tools (Rust `image` crate + `ocrs`) — 13 Tools
15. Batch Image Resizer (Pixels / Percentage)
16. Image Compressor (Quality Control)
17. Crop Image
18. Rotate & Flip Image
19. Format Converter (JPG ↔ PNG ↔ WebP ↔ BMP ↔ ICO)
20. Black & White / Grayscale Filter
21. Blur / Pixelate Image
22. Add Text / Watermark to Image
23. Add Border / Frame
24. Round Profile Photo Maker
25. Color Palette & Hex Extractor
26. **Photo / Screenshot to Text (Pure-Rust Offline OCR via `ocrs`)**
27. **Photos → PDF → OCR → AI Study Explanation Pipeline**

### Engine 3: Video & Audio Tools (`ffmpeg` sidecar) — 10 Tools
28. Compress Video (Reduce File Size)
29. Trim / Cut Video
30. Resize Video Resolution (1080p → 720p / 480p)
31. Video → Animated GIF
32. **MP4 → MP3 Audio Extractor**
33. MOV / MKV / AVI → MP4 Converter
34. Mute Video (Remove Audio Track)
35. Audio Format Converter (MP3 / WAV / OGG / AAC)
36. Change Video / Audio Playback Speed
37. Trim / Cut Audio Clip

### Engine 4: File, Data & Everyday Utilities (Rust + TypeScript) — 14 Tools
38. CSV ↔ JSON Converter
39. XML ↔ JSON Converter
40. CSV ↔ Excel (`.xlsx`) Converter
41. Create & Extract ZIP Archives
42. **Rich Document & Font Editor** (Change fonts, styles, layouts → Export DOCX / PDF)
43. QR Code & Wi-Fi QR Generator
44. Strong Password & UUID Generator
45. Word, Character & Reading-Time Counter
46. Text Case Converter (`UPPER`, `lower`, `Title`, `camelCase`, `snake_case`)
47. Side-by-Side Text Diff Checker
48. Markdown Live Preview & HTML Export
49. Unit, Number-Base (Bin/Oct/Hex) & CGPA Calculator
50. Pomodoro Focus Timer
51. **Daily Scheduler, To-Do List & OS Reminders (SQLite)**

### Engine 5: AI Writing, Coding & Study Tutor (Ollama + Kiwix) — 14 Tools
52. Paragraph & Assignment Writer
53. Essay / Report Improver
54. Grammar & Spelling Fixer
55. Sentence Rewriter / Paraphraser
56. Long Text / Notes Summarizer
57. "Explain Like I'm 5" Concept Simplifier
58. Formal / Cold Email Writer
59. Tone Changer (Academic / Professional / Casual)
60. Project Report / Presentation Outline Generator
61. Code Explainer & Bug Fixer (CS Students)
62. **CS Wikipedia AI Tutor** (Grounded in `computer` + `mathematics` `.zim`)
63. **Biotech Wikipedia AI Tutor** (Grounded in `biology` + `chemistry` `.zim`)
64. **AI Agent Command Router** (Natural-language multi-tool execution with 1-click user approval)
65. *(Bonus if time permits)* **Push-to-Talk Short Voice Commands** ("Do this" → pre-cached *"Done, your file is ready"* confirmation)

---

## 7. Storage Budget for 8.5 GB Dual-Layer DVD (~7.1 GB Target)

| Folder / Asset on Disc | Contents | Est. Size |
| :--- | :--- | :--- |
| `1_App_Installers/` | Compiled Tauri v2 installers for Windows (`.exe`/`.msi`), Linux (`.AppImage`/`.deb`), macOS (`.dmg`) + bundled `ffmpeg`, `qpdf`, `kiwix-serve` | ~450 MB |
| `2_Offline_AI_Models/` | Ollama offline installers (Win/Linux/Mac) + `qwen3.5:2b` (~1.9 GB) + `nomic-embed-text` (~274 MB) + `ocrs` models (~13 MB) | ~2.7 GB |
| `3_Offline_Wikipedia_ZIM/` | `wikipedia_en_computer_nopic.zim` + `mathematics_nopic.zim` + `biology_nopic.zim` + `chemistry_nopic.zim` | ~1.9 GB |
| `4_Optional_Voice_Pack/` | Lightweight offline Whisper Tiny/Base + Piper/Kokoro voice models (only if added on Thu night) | ~400 MB |
| `5_Source_Code_and_Docs/` | Full Git repository, README, Installation Guide, System Architecture Diagram, and B.Tech Project Report | ~200 MB |
| **Total Used Space** | **Safe margin under 7.95 GiB DVD+R DL capacity** | **~5.65 GB** |

---

## 8. Complete Installation & Download Checklist

### A. Developer Prerequisites (Install on Arjun's PC First)
* [ ] **Rust (stable)** via `rustup` (`rustc`, `cargo`)
* [ ] **Node.js (v20+ LTS)** & `pnpm` (or `npm`)
* [ ] **Tauri v2 Prerequisites:**
  * Windows: Microsoft C++ Build Tools + WebView2 (pre-installed on Win 10/11)
  * Linux: `libwebkit2gtk-4.1-dev`, `build-essential`, `curl`, `wget`, `file`, `libssl-dev`, `libgtk-3-dev`
* [ ] **Git** & **GitHub Account** (required for automated Windows/Linux/macOS cloud builds via GitHub Actions)

### B. Offline Assets to Download Tonight (Run in Background!)
* [ ] **Ollama Installers** (Windows `.exe`, Linux tarball, macOS `.dmg`) from `ollama.com`
* [ ] **Pull Local AI Models** (then copy `~/.ollama/models` to your DVD folder):
  ```bash
  ollama pull qwen3.5:2b
  ollama pull nomic-embed-text
  ```
* [ ] **Kiwix `.zim` Files** (from `library.kiwix.org` — choose **`nopic`** versions):
  * `wikipedia_en_computer_nopic`
  * `wikipedia_en_mathematics_nopic`
  * `wikipedia_en_biology_nopic`
  * `wikipedia_en_chemistry_nopic`
* [ ] **Pre-Compiled Sidecar Binaries** (for Win/Linux/Mac):
  * `ffmpeg` static binary
  * `kiwix-serve` static binary
  * `qpdf` static binary
* [ ] **Pure-Rust OCR Models** (`ocrs` text-detection ~2.5 MB + text-recognition ~10 MB)

---

## 9. Cross-Platform Packaging & "Zero-Fail" Teacher Setup

1. **Automated Multi-OS Builds:** Use `.github/workflows/release.yml` with `tauri-apps/tauri-action@v1` to compile native Windows, Linux, and macOS binaries cleanly in the cloud.
2. **One-Step Offline Setup Script:** Include a simple `SETUP_OFFLINE_AI.bat` (Windows) and `setup_offline_ai.sh` (Linux/macOS) in the DVD root that copies the bundled Ollama models into the user's local `~/.ollama/models` directory automatically—so the teacher never has to type terminal commands.
3. **Burn & Backup Protocol:**
   * Burn the `DVD+R DL` at the **lowest speed (2.4x or 4x)** with **Verify Disc** enabled.
   * Test the burned DVD on a **second computer with Wi-Fi turned completely OFF**.
   * Keep an **identical mirrored copy on a USB flash drive** as a hardware backup in case the college lab's DVD drive cannot read Dual-Layer discs.

---

## 10. 2-Day Sprint Plan & Multi-AI Workflow (Wed Night → Fri 10 AM)

### AI Role Division (Avoid Rate Limits & Context Thrashing)
* **Claude Pro:** Rust backend (`src-tauri/src/`), Tauri commands, PDF/Image/OCR/SQLite/`sqlite-vec` logic, AI tool-calling router, and Rust compiler debugging.
* **ChatGPT Pro:** `ffmpeg` & `kiwix-serve` sidecar integration, generating the 60+ `toolsRegistry.ts` definitions, AI Write prompt templates, and GitHub Actions (`release.yml`).
* **Gemini (`4 Hydrogen` & `4 Hydrogen Thinking`):** Liquid Glass React UI shell, Eco-Mode toggle, Searchable Tools Hub, `FileProcessorTemplate`, README, and B.Tech Viva documentation.

### Hour-by-Hour Execution Schedule
* **Wed Night (7:00 PM – 12:00 AM): Downloads + Core Shell**
  * Kick off all offline model & `.zim` downloads first.
  * Scaffold Tauri v2 + React + Tailwind + `tauri-plugin-shell` + `window-vibrancy`.
  * Build the Liquid Glass layout, `ToolsHubView` (search + categories), and `FileProcessorTemplate`.
* **Thu Morning (8:00 AM – 1:00 PM): Wire Engines 1–4 (50+ Tools)**
  * Implement Rust commands for PDF (`lopdf`/`qpdf`), Image (`image` + `ocrs`), Video/Audio (`ffmpeg`), and File/Data/Scheduler utilities.
  * Populate all 51 tool definitions in `toolsRegistry.ts` and test each engine.
* **Thu Afternoon (2:00 PM – 7:00 PM): Wire Engine 5 (AI, PDF RAG & CS/Biotech Wikipedia)**
  * Connect Ollama (`/api/chat` + `/api/embed`) with the Single-Model RAM Lock (`num_ctx: 4096`, `keep_alive: "30s"`).
  * Build `StudyTutorTemplate` (Photos/PDF → Summary & Grounded Q&A) and connect `kiwix-serve` for CS & Biotech Wikipedia lookups.
  * Wire the AI Command Bar to execute tools from `toolsRegistry.ts` with 1-click user approval.
* **Thu Night (8:00 PM – 11:00 PM): Polish, Multi-OS Build & Feature Freeze**
  * Add Eco-Mode auto-toggle and (only if everything else is 100% stable) Push-to-Talk short voice commands.
  * Push to GitHub to generate Windows, Linux, and macOS release installers.
  * **HARD FEATURE FREEZE AT 11:00 PM.**
* **Fri Morning (7:00 AM – 10:00 AM): Air-Gapped Testing & Burn**
  * Turn off Wi-Fi completely and test 10 core demo flows on an 8 GB PC.
  * Burn & verify the 8.5 GB Dual-Layer DVD + copy to USB backup.

---

## 11. Feasibility Check Prompt (Paste This to Claude Pro & ChatGPT Pro)

> *"Review `PROJECT_MASTER_PLAN.md` above. Confirm whether this architecture (Tauri v2 + Rust + React Liquid Glass + Schema-Driven 60+ Tools Registry + Pre-compiled `ffmpeg`/`kiwix-serve`/`qpdf` sidecars + Local Ollama + `sqlite-vec` RAG) is realistic to build in a 40-hour 2-day sprint across Claude Pro, ChatGPT Pro, and Gemini, and flag any specific crate versions or sidecar gotchas we should avoid before starting Hour 1."*