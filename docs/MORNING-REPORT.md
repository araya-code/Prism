# Morning report, 17 December 2026

**Prism is ready for your review.** The bundle for the disc is `C:\Users\Arjun\Prism-Demo`.
Start with `START-HERE.txt`, or open `Prism-Portable\prism.exe` directly.

## What was tested on the final build (02:25 to 02:31)

| Check | Result |
|---|---|
| App tests | 48 of 48 passed |
| Rust code check and tests | clean, 3 of 3 passed |
| Real-app test, new build | 64 of 64 passed |
| Real-app test, packaged copy | 64 of 64 passed |
| Bundle size | 18.4 GB (the Blu-ray limit is 25 GB) |
| Downloads | all complete, checksums match, Computer Science only |

## Learn to code

- Ten courses, each with 12 Basic and 10 Medium topics.
- All 660 quiz answers were checked.
- All lesson text was reviewed by Gemini or ChatGPT. The Claude lead read every change ChatGPT made to Java, Excel, CSS, C++ and SQL.
- 109 code examples were run and give the output shown. ChatGPT reports that the 22 SQL examples match in SQLite. They were not run in MySQL.
- HTML, CSS, React and Excel examples were checked by reading, not by running every one.

## What only you can do

1. Install `Installer\Prism_0.1.0_x64_en-US.msi` once and click Yes when Windows asks. Installing it has NOT been tested. Then run `install-engines.ps1` as START-HERE.txt says.
   The portable app needs neither step, so it is the safer choice for the demo.
2. Save one file through the normal Windows save window. The automatic test cannot click it.
3. Practise the whole demo with Wi-Fi off.
4. Try it on an i3 or i5 laptop with 8 GB RAM. Speed was measured only on this PC, so the AI will be slower there.

## If something goes wrong

Working backups of the app and installer are in `C:\Users\Arjun\Prism-known-good`. The newest is `2026-12-17-0235`.
Nothing has been committed or pushed to GitHub.
