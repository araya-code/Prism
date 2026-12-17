# Night plan (written 2026-12-17 00:45 by the Claude lead)

**Read only this file and "In progress" in `docs/HANDOFF.md`.** Open other docs only when a step needs them. The goal is a finished, tested Windows demo bundle at the lowest token cost, with no drop in quality.

## Who leads
- **02:15:** ChatGPT (`codex`) does step 1b only.
- **From 03:05 India time:** Claude Opus on the other account (`claudeAgent`), which has the larger weekly allowance.
- **If a lead runs out:** the next available one continues from this file: the other Claude account, then ChatGPT (`codex`), then Gemini on `antigravity_2`.
- **Not available at 00:45:** Gemini on `antigravity` (resets in about 71 hours) and the free OpenCode models (free limit reached, reset time unknown).

## Saving tokens
- Let the PC do the work: one background command per long job, then end the turn. Never poll.
- Print only summaries: pass/fail counts and failing lines. Never print whole lesson files or build logs.
- No new features and no restyling. Only the steps below, plus real bugs they reveal.
- Tick each step in HANDOFF when its result has been seen, so nobody repeats it.

## Steps, in order
**Status 02:35: ALL STEPS 1 TO 8 ARE DONE. Nothing is left to do tonight. Do not rebuild or repackage. Wait for the owner's review.**

1. **Quiz review:** done. The lead checked all 660 answer keys.
   **1b. Lesson text review (ChatGPT, 02:15):** java, excel, css, cpp, sql. Check every intro, point, tip, line explanation, flowchart and interview answer for wrong facts; Gemini ran out before finishing. Quizzes are done, so skip them. Fix only real errors, in those five files. Then run `npx tsx --test tests/learn.test.ts` and `node scripts/verify-learn-examples.mjs` (0 failed; set PRISM_JDK as HANDOFF says, so Java runs). If anything was corrected, steps 3 to 5 must run again before packaging.
2. **Run every Java example** with the portable JDK (see HANDOFF) and compare with `example.output`.
3. **Gate:** `npm run check`; in `src-tauri`, `cargo clippy --all-targets` and `cargo test`; `node scripts/verify-learn-examples.mjs` with 0 failed.
4. **Rebuild:** `CARGO_BUILD_JOBS=32 npm run tauri build -- --bundles msi`. Needed because lessons, the quiz screen and the preview changed after the 00:26 build.
5. **Real-app test:** `PRISM_ENGINE_DIR=C:\Users\Arjun\prism-engines node scripts/e2e-windows.mjs`. All 64 checks must pass.
6. **Package** once Wikibooks and Mathematics Q&A are SHA-256 verified: `scripts/package-demo.ps1`. Check the total is under 25,000,000,000 bytes (Blu-ray). If it is over, or Mathematics Q&A cannot finish, move that one file out of the pack, say so in HANDOFF, and package without it.
7. **Test the packaged copy:** run the e2e against `C:\Users\Arjun\Prism-Demo\Prism-Portable` with `PRISM_E2E_DISCOVER=1`.
8. **Write the owner a short morning report:** what was tested, the results, what is left for them (installing the MSI needs their UAC click).

## Never
Commit or push; biotech, chemistry or medicine files; two processes writing one file; weakening a test to pass; paid OpenCode models.
