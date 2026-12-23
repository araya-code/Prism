# Prism

**Prism** is an offline-first desktop workspace built for **Windows 10/11 (64-bit)** for computer science students. It combines **51 file, PDF, image, media, and data tools**, an **approval-based command bar**, a **10-course interactive coding curriculum**, an **offline Study tutor** backed by local AI and Kiwix libraries, an **AI writing assistant**, a **rich-text document editor**, a **daily planner with Windows reminders**, and a **focus timer** — all working with Wi-Fi turned off.

**Website:** https://araya-code.github.io/Prism/ · **Download:** [latest release](https://github.com/araya-code/Prism/releases/latest) · **FAQ:** [docs/FAQ.md](docs/FAQ.md)

## Who it is for

- Students who need to **study without internet** or on a **slow, old or low-end Windows laptop**.
- Anyone who wants to **merge, compress, sign or convert PDFs, images and videos offline**, without uploading files to websites like iLovePDF or Smallpdf.
- Beginners who want to **learn coding offline** (HTML, CSS, JavaScript, Python, Java, C, C++, React, SQL, Excel).
- Students who want a **private, free, offline AI tutor** that runs on their own PC and cites their notes.

## Why Prism

Many students have low-end computers and unreliable or costly internet. Prism puts study help, coding lessons and everyday file tools in one app that works offline.

## Key Features

- **51 Offline Tools (Tools Hub):** Split across PDF (13), Image (13), Media (9), and File & Data (16). Every tool shows an in-app preview before you save.
- **Command Bar:** Type plain-English requests (for example, *"Resize images to 800px and convert to WebP"*) to generate a multi-step plan (up to 3 steps) that you review and approve before execution.
- **Learn to Code:** 10 original courses (**HTML, CSS, JavaScript, Python, Java, C, C++, React, SQL & MySQL, Excel**) with **526 small lessons** (Basic and Intermediate levels), interactive HTML/CSS live previews, flowcharts, quizzes, level interviews, a daily interview with streak tracking, and an offline **Ask AI** button.
- **Study Tutor:** Import PDFs, photos (via OCR), or pasted notes, and search the **offline Kiwix libraries** you choose (CS, Electrical, Civil, Mechanical, Biotech, Chemistry, Maths & Physics, General: DevDocs, Wikipedia, Stack Exchange, freeCodeCamp and more) with a local AI model (**Qwen2.5** via `llama.cpp`) that cites page numbers and sources.
- **AI Writing:** 20 presets grouped into *Improve your draft*, *Write from a topic*, and *Explain*, with undo support for draft rewrites.
- **Document Editor:** Rich-text editor with font and size selection, local persistence, and export to **DOCX** and **PDF**.
- **Daily Planner & Focus Timer:** Task list with due-date Windows toast reminders, plus a Pomodoro-style timer (25/5/15 min defaults) that persists across screens and reloads.
- **Choose what to download (Capabilities):** The installer is small. On first start Prism asks for your study field(s), goals and an AI model size (Small 0.46 GB / Balanced 1.04 GB / High 1.96 GB) and downloads only that from GitHub Releases, with pause/resume and SHA-256 checks. Skip it and all 51 tools, Learn, the editor, planner and timer still work. After a download everything is offline again.
- **Updates itself, safely (Settings > About & updates):** Prism checks once a day when online (can be switched off), shows what is new, and installs only when you press **Update**. Updates are signed (ed25519) and verified; if a new version does not start, Prism goes back to the old one by itself. Version **0.2.3**.
- **Accessibility & Appearance:** Frosted "liquid glass" **Dark** (default) and **Light** themes, **Eco mode** (disables blur for low-end PCs), and whole-app zoom (`Ctrl + +` / `Ctrl + -`).

## Quick Install (Windows 10/11 x64)

Two ways to get Prism. Both install the same app.

**A. One-file installer (about 378 MB):**

1. Download `Prism-Setup-0.2.3.exe` from the [latest release](https://github.com/araya-code/Prism/releases/latest).
2. Double-click it and follow the steps.
3. On first start, choose your study field and AI model size (needs internet once), or skip and use the tools only.

**B. Full offline installer (about 17 GB, for a USB stick or disc):** copy the entire `Prism-Setup` folder (`Prism-Setup.exe` + `payload\`, with the AI models and offline libraries included) and double-click `Prism-Setup.exe`. No internet needed at all.

Windows may show a SmartScreen "unknown publisher" notice because the installers are not code-signed: choose **More info > Run anyway**. For a full walkthrough, how to update, and a feature-by-feature test checklist, see [docs/TESTING-ON-ANOTHER-PC.md](docs/TESTING-ON-ANOTHER-PC.md).

## Documentation

- **[Project Report](docs/PROJECT-REPORT.md):** Full technical and non-technical overview for reviewers — problem statement, complete tool and course inventory, architecture, bundled open-source engines and licences, custom installer design, build instructions, test results, owner decisions, security/privacy model, and known limitations.
- **[Testing on Another PC](docs/TESTING-ON-ANOTHER-PC.md):** Step-by-step installation (Lite and Full), SmartScreen handling, how to update, feature checklist, uninstallation, and bug reporting guide.
- **[Handoff](docs/HANDOFF.md)** (current state, test results, what is not verified), **[Decisions](docs/DECISIONS.md)**, **[Night log](docs/NIGHT-LOG.md)**, **[Morning report](docs/MORNING-REPORT.md)**.
- Plans: [Auto-update](docs/AUTO-UPDATE-PLAN.md) (built), [Field packs](docs/FIELD-PACKS.md), [Code Lab](docs/CODE-LAB-PLAN.md) (planned only, not built).

## Building from Source (Developers)

**Prerequisites (Windows 10/11 x64):** Node.js 22+, Rust (MSVC toolchain), Microsoft C++ Build Tools (Desktop development with C++), and WebView2.

```powershell
# 1. Install JavaScript dependencies
npm ci

# 2. Run unit tests, TypeScript check, and production web build
npm run check

# 3. Run Rust checks and tests
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test
cd ..

# 4. Run in development mode (point PRISM_ENGINE_DIR to your staged engines folder)
$env:PRISM_ENGINE_DIR = "C:\path\to\prism-engines"
npm run tauri dev

# 5. Build the release desktop executable (must be this command: it embeds the UI)
npx tauri build --no-bundle

# 6. Real-app end-to-end test (131 checks)
node scripts\e2e-windows.mjs
```

To build the installers, run `scripts\package-release.ps1` (full offline) or `scripts\package-release.ps1 -Lite` (small, with downloadable content). To publish an app update, see `scripts\make-update-release.ps1` and `docs\HANDOFF.md`. The update-signing private key is kept outside the repository and is never committed.

## License

Prism's own code is under the [MIT License](LICENSE). Bundled third-party tools and content keep their own licenses (see the [Project Report](docs/PROJECT-REPORT.md)).
