# Prism

Prism is a Tauri 2 desktop workspace for 30 offline file and text tools, an approval-based command bar, PDF and photo study, AI writing, a document editor, and a daily planner. The college demo target is **Windows 10/11 x64**.

## Resume on Windows

Open the cloned `prism` folder in T3 Code. Install Node.js 22, Rust with the MSVC toolchain, Microsoft C++ Build Tools with Desktop development with C++, and WebView2 for development. [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows)

In PowerShell at the repository root:

```powershell
npm ci
npm test
npm run build
npm run tauri dev
```

Build a local installer with `npm run tauri build -- --bundles nsis`. Find it in `src-tauri\target\release\bundle\nsis`. The Windows config embeds the WebView2 offline installer. The release workflow template is in `docs/release-workflow.yml`. To enable native GitHub builds for Windows, macOS, and Linux, place it in `.github/workflows/release.yml` with a workflow-authorized commit. [Tauri installer documentation](https://v2.tauri.app/distribute/windows-installer/)

## Optional offline engines

The utilities that operate directly in the webview work with the app alone. To enable the full demo, put the engine executables and required DLLs in a `prism-engines` directory alongside `prism.exe`. Set `PRISM_ENGINE_DIR` to that directory when running a development build. Prism also searches `PATH`. Select **Settings → Check engines** after setup.

| Feature | Download |
| --- | --- |
| Built-in local AI | [llama.cpp CPU x64 build b13373](https://github.com/ggml-org/llama.cpp/releases/download/b13373/llama-b13373-bin-win-cpu-x64.zip). Keep its DLLs alongside `llama-server.exe`. |
| Model | [Qwen2.5-0.5B-Instruct GGUF Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf). Save as `prism-engines\models\prism-qwen.gguf`. SHA-256 `74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db`. |
| Media | [FFmpeg Windows builds](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/latest). Use an x64 GPL build with `libx264`, `libmp3lame`, and `libvorbis`. |
| PDF compression and encryption | [qpdf 12.4.3 MSVC x64 ZIP](https://github.com/qpdf/qpdf/releases/download/v12.4.3/qpdf-12.4.3-msvc64.zip). Keep its runtime DLLs. |
| English photo OCR | [Tesseract Windows installation options](https://tesseract-ocr.github.io/tessdoc/Installation.html). Install with English training data and make `tesseract.exe` available on `PATH`. |
| Encyclopedia | [Kiwix Tools x64](https://download.kiwix.org/release/kiwix-tools/kiwix-tools_win-x86_64-3.8.1.zip) and [official Wikipedia archives](https://download.kiwix.org/zim/wikipedia/). Choose a downloaded ZIM in the Study Tutor. |

The repository includes the source, both lockfiles, icons, tests, and build workflow. Third-party runtimes, the model, encyclopedia archives, and generated installers are distribution files. Fetch them separately and stage them before disconnecting the demo computer. The default `prism-local` model uses llama.cpp on demand. An installed local Ollama model tag is also accepted in Settings.

## Handoff status

- The TypeScript production build, Linux Rust typecheck, and 17 command-router tests passed.
- The Linux-to-Windows build was stopped during Windows SDK setup for the dual-boot handoff. There is no verified Windows installer yet. Build and test on Windows before the college presentation.
- Smoke-test Windows launch and saving through the native dialog. Test merge PDF, images to PDF, resize to WebP through the command bar, photo OCR, encrypted PDFs, MP4 to MP3, and a study question with page excerpts with Wi-Fi off.
- Review follow-ups include verifying the engine downloads on Windows, improving summary coverage and source references, making the study file inputs keyboard-accessible, persisting the editor title, improving rich PDF export and planner reminders, and staging and verifying the USB/DVD distribution. OS notifications and the optional voice pack are pending.

[Original project plan](docs/Original-Master-Plan.md)
