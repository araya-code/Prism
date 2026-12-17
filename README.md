# Prism

**Prism** is an offline-first desktop workspace built for **Windows 10/11 (64-bit)** for computer science students. It combines **51 file, PDF, image, media, and data tools**, an **approval-based command bar**, a **10-course interactive coding curriculum**, an **offline Study tutor** backed by local AI and Kiwix libraries, an **AI writing assistant**, a **rich-text document editor**, a **daily planner with Windows reminders**, and a **focus timer** — all working with Wi-Fi turned off.

## Key Features

- **51 Offline Tools (Tools Hub):** Split across PDF (13), Image (13), Media (9), and File & Data (16). Every tool shows an in-app preview before you save.
- **Command Bar:** Type plain-English requests (for example, *"Resize images to 800px and convert to WebP"*) to generate a multi-step plan (up to 3 steps) that you review and approve before execution.
- **Learn to Code:** 10 original courses (**HTML, CSS, JavaScript, Python, Java, C, C++, React, SQL & MySQL, Excel**) with **516 small lessons** (Basic and Medium levels), interactive HTML/CSS live previews, flowcharts, quizzes, level interviews, a daily interview with streak tracking, and an offline **Ask AI** button.
- **Study Tutor:** Import PDFs, photos (via OCR), or pasted notes, and search **22 offline Kiwix ZIM libraries** (CS, Math, Physics, DevDocs, Wikipedia, freeCodeCamp) with a local AI model (**Qwen2.5** via `llama.cpp`) that cites page numbers and sources.
- **AI Writing:** 20 presets grouped into *Improve your draft*, *Write from a topic*, and *Explain*, with undo support for draft rewrites.
- **Document Editor:** Rich-text editor with font and size selection, local persistence, and export to **DOCX** and **PDF**.
- **Daily Planner & Focus Timer:** Task list with due-date Windows toast reminders, plus a Pomodoro-style timer (25/5/15 min defaults) that persists across screens and reloads.
- **Accessibility & Appearance:** Frosted "liquid glass" **Dark** (default) and **Light** themes, **Eco mode** (disables blur for low-end PCs), and whole-app zoom (`Ctrl + +` / `Ctrl + -`).

## Quick Install (Windows 10/11 x64)

Prism is distributed as a self-contained installer folder (`Prism-Setup`) containing `Prism-Setup.exe` and a `payload\` folder (~17.1 GB total, including the AI models and offline libraries):

1. Copy the entire `Prism-Setup` folder from your USB drive to your PC (or run directly from the USB drive).
2. Double-click `Prism-Setup.exe`.
3. Click **Yes** when Windows asks for administrator permission (or decline to install just for your user account in `%LOCALAPPDATA%\Programs\Prism`).
4. Wait for the copy and engine check to finish, then click **Open Prism**.

For a full walkthrough, SmartScreen tips, and a feature-by-feature test checklist, see [docs/TESTING-ON-ANOTHER-PC.md](docs/TESTING-ON-ANOTHER-PC.md).

## Documentation

- **[Project Report](docs/PROJECT-REPORT.md):** Full technical and non-technical overview for reviewers — problem statement, complete tool and course inventory, architecture, bundled open-source engines and licences, custom installer design, build instructions, test results, owner decisions, security/privacy model, and known limitations.
- **[Testing on Another PC](docs/TESTING-ON-ANOTHER-PC.md):** Step-by-step installation, SmartScreen handling, feature checklist, uninstallation, and bug reporting guide.

## Building from Source (Developers)

**Prerequisites (Windows 10/11 x64):** Node.js 22+, Rust (MSVC toolchain), Microsoft C++ Build Tools (Desktop development with C++), and WebView2.

```powershell
# 1. Install JavaScript dependencies
npm ci

# 2. Run unit tests, TypeScript check, and production web build
npm run check

# 3. Run Rust checks and tests
cd src-tauri
cargo check
cargo test
cd ..

# 4. Run in development mode (point PRISM_ENGINE_DIR to your staged engines folder)
$env:PRISM_ENGINE_DIR = "C:\path\to\prism-engines"
npm run tauri dev

# 5. Build the release desktop executable
npm run tauri build -- --no-bundle
```

To build the custom one-click installer (`Prism-Setup.exe`), run `installer\build.ps1` and stage the release payload with `scripts\package-release.ps1`.
