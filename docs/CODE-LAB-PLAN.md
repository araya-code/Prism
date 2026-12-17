# Code Lab plan (owner request, 2026-12-17)

Status: **planned, not started.** Start only after the content manager (field packs, model tiers, downloader) has landed and passed the gate, because Code Lab reuses its download engine, manifest and Settings page.

## What the owner wants

A student learns a language and writes code inside Prism, with no setup on their PC.

1. **Language packages.** HTML, CSS and JavaScript work by default (they run inside the app's webview, nothing to download). Other languages are a one-click download from GitHub Releases: Python, Java, C, C++ (and SQL via an embedded SQLite, no download if bundled). When a package is downloaded, its environment is set up automatically inside Prism: the user never installs or configures anything.
2. **Code inside the lesson.** Each lesson has an editor with the example prefilled, a Run button, an output panel and Reset. HTML+CSS lessons show an HTML pane and a CSS pane with a live preview (done in the 2026-12-17 Learn fix).
3. **Practice after each chapter.** After every chapter (session) the learner gets "write a program that..." questions. The code is run against hidden test cases and the result is shown clearly (pass/fail per test, expected vs actual). Questions mix the new chapter with earlier chapters so the learner revises. Levels are called **Basic** and **Intermediate** (renamed from Medium).
4. **Projects.** Each course ends a level with 1-3 small projects the learner completes alone, with a checklist and automatic checks where possible.
5. **Optional packages** (for example NumPy and pandas for Python) are separate optional downloads in the same manager.

## Proposed design (to be confirmed when work starts)

- Runtimes are packs in `content-manifest.json` (kind `runtime`): Python embeddable (CPython, PSF licence), a small C/C++ compiler (for example w64devkit/MinGW-w64 GCC, check licence and size), a Java JDK or JRE+javac (Temurin, GPLv2+CE). Pin exact versions (R9), record sizes and SHA-256, host on the repo's GitHub Releases, split files over 2 GB.
- Runner: a Rust command `run_code(language, files, stdin, timeout)` that writes a temp folder, compiles/runs with the installed runtime, enforces a timeout and output limit, never touches files outside the temp folder, returns stdout, stderr, exit code and time. No network. Windows first.
- Exercises live in each course track JSON (`exercises` per chapter: prompt, starter code, hidden tests, hint, model solution, `reviews` = earlier topic ids) and are validated by `scripts/check-track.mjs` plus a script that runs every model solution against its tests with the real runtimes.
- Progress: exercise results feed the existing Learn progress (streak, daily interview).
- Errors (R7): missing runtime shows "Download Python to run this lesson" with a button; compile errors are shown in plain words plus the raw message in a collapsed block; infinite loops are stopped with a clear message.

## Order of work

1. Runner + one runtime (Python) + editor UI in one lesson, fully tested.
2. Add C, C++, Java runtimes.
3. Exercise format, validator, solution-runner script.
4. Content: exercises and projects for each course (free models write, real runtimes verify, lead reviews samples).
5. Docs, e2e checks, installer/Lite packaging, known-good backup.

Gate stays green throughout (R6). One e2e run at a time.
