# Prism project rules

Prism is a college project. It will be demonstrated to a teacher on **Windows 10/11 x64**. Linux and macOS come later, only after a good review. Quality and a working demo beat extra features. Read `docs/HANDOFF.md` (current state) and `docs/DECISIONS.md` (the owner's decisions) before starting work.

## Strict delivery rules

**R0. Priority order: 1) quality, never compromised; 2) speed; 3) saving tokens.** When two goals conflict, the higher one wins.

**R0b. Keep working without stopping.** The owner has authorised continuous work, including overnight. When one task finishes, start the next item in `docs/HANDOFF.md`. Stop only for a decision that truly needs the owner. Ask it, then keep working on anything that does not depend on the answer.

**R0c. Run models in parallel.** Independent tasks run at the same time on separate models: free models for mechanical jobs, larger models for hard ones. Use the whole PC: 32 threads, `CARGO_BUILD_JOBS=32`. Give each task the effort it needs: low for simple jobs, high or max only where hard reasoning saves real time. A larger model is allowed when it saves significant time, but quality comes first.

**R0d. Effort rule (owner, strict, applies to every model and delegate).** Use effort/reasoning level **medium** for normal tasks. Use **high** only when the work is genuinely challenging (hard debugging, architecture, tricky review). Never use xhigh/max/ultra unless the owner asks. When delegating, set the option explicitly (`effort`, `reasoningEffort`, `thought_level`, or OpenCode `variant`) to medium by default.

**R1. Windows first.** Every change must build and run on Windows. Do not add Linux- or macOS-only work until the owner says so.

**R2. Nothing is done until it is verified.** "Done" means it was built, run and checked on Windows, with the output seen. Unverified work is reported as unverified, never as done.

**R3. Half-hour progress check.** While long tasks run (installs, downloads, builds, delegated agents), check progress every 30 minutes. A task with no new output for 30 minutes, or one that failed, is diagnosed and fixed immediately, not left waiting.

**R4. Review every delegated result.** The lead (senior) agent checks each delegate's output against the requirement before it goes into the project: run it, read the diff, test the result. Below the bar → fix it or redo it. Never merge a result just because a model reported success.

**R5. Right model for the job, to save tokens.**
- Free models (OpenCode `*-free`, e.g. `deepseek-v4.1-flash-free`): downloads, file staging, version checks, simple scripted tasks. Use only model ids that end in `-free`. Paid models with the same name are not allowed.
- Claude Opus: architecture, Rust/TypeScript fixes, builds, review and final verification.
- Sonnet 5.5, Gemini 4 Hydrogen, GPT Astra/Sol at high effort: only for a problem the lead could not solve.

**R6. The gate stays green.** `npm run check` (tests, type check, web build), `cargo clippy --all-targets` and `cargo test` in `src-tauri`, and `node scripts\e2e-windows.mjs` (real app, 55+ checks) must pass before any commit. A red gate stops feature work until it is fixed.

**R7. No new error paths in the demo.** Every tool shows a clear, human message on failure (wrong file, missing engine, too large). No raw stack traces, no silent failures, no blank screens.

**R8. Offline by design.** The demo must work with Wi‑Fi off. Never add a feature that needs the internet at run time.

**R9. Open-source engines only, with licences we can ship.** Prefer mature tools (FFmpeg, qpdf, Tesseract, llama.cpp, Kiwix, pdf.js, pdf-lib). Pin exact versions and record them in `docs/HANDOFF.md`.

**R10. Freeze before the demo.** Get a working installer first, then polish. Keep the last known-good installer and sample files. After the feature freeze, only bug fixes are allowed.

**R11. Small, reversible steps.** One focused change at a time, checked before the next. Do not commit or push unless the owner asks.

**R12. Keep the handoff current.** At the end of every work session, update `docs/HANDOFF.md`: what works, what is in progress, what is blocked, and the next step. Add new owner decisions to `docs/DECISIONS.md`.

## Commands

- `npm run check`: tests, type check and production web build.
- `cd src-tauri && cargo check`: Rust type check.
- `npm run tauri build -- --bundles nsis`: Windows installer.
- Dev with engines: set `PRISM_ENGINE_DIR=C:\Users\Arjun\prism-engines`, then `npm run tauri dev`.
