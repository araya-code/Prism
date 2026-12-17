# Brief: turn one Learn course into small, one-idea lessons (W3Schools style)

Project: Prism, an offline Windows study app (React + TypeScript, Tauri). Repo: `C:\Users\Arjun\Prism`.
The owner's complaint: "The lessons feel like reading a book. A student who knows nothing can't follow. Make them small, like W3Schools: one big topic split into smaller ones. For 'if statement in Java' give ONE line, four or five points, ONE example, ONE flowchart, then directly a question."

## Your job
You own exactly ONE file: `src/learn/tracks/<course>.json` (the course named in your task). Do not edit any other file in the repo. Do not build, do not run `npm test`, do not commit, do not push.
The original is backed up at `docs/learn-old/<course>.json` (read it, reuse it).

Rebuild the course into **format 2**: many short lessons, each teaching ONE idea.

1. Add `"format": 2` at the top level of the course (next to `id`, `title`, `blurb`).
2. Split every old topic into 2 to 4 smaller lessons. Example: the old Java topic "if, else if and else" becomes four lessons: "The if statement", "if...else", "else if: more than two choices", "&& and ||: joining conditions". Reuse and trim the old text, examples, line explanations, flowcharts and quiz questions wherever they fit; write new ones where needed.
3. Targets: **basic 24 to 40 lessons, intermediate 16 to 30 lessons** (hard limits: basic 20 to 45, intermediate 14 to 35). Keep the same Basic and Intermediate scope as the old course (no Advanced).
4. Every lesson has a `group`: a chapter heading such as "Making decisions". Lessons of the same chapter are consecutive. 3 to 8 lessons per chapter.
5. Keep the `interview` arrays of both levels exactly as they are (10 questions each).
6. Keep the id of the old first topic for the new first lesson (so old progress and tests still match). New ids are unique, lowercase, kebab-case, and unique across both levels.

## Rules for each lesson (the checker enforces most of these)
- `title`: short, names the one idea ("The for loop").
- `intro`: **ONE short sentence**, at most 170 characters, plain English. It says what the thing is or why we need it.
- `points`: **4 or 5** bullets, each at most 110 characters, each one simple fact or rule. No paragraphs.
- `example`: ONE complete, runnable example for ONLY this idea. No unrelated features. Maximum non-blank lines: Java, C, C++ = 14 (the class and main wrapper counts); HTML, CSS, React, SQL, Excel = 12; Python, JavaScript = 10. `output` is the exact text it prints (empty string only for HTML/CSS/Excel/React or when nothing prints).
- `lines`: one entry per non-blank line of `example.code`, in order. `code` must equal that line exactly (same indentation, no trailing spaces); `explain` is one short simple sentence for beginners.
- `flow`: include a flowchart (3 to 10 nodes) whenever the example decides, repeats, calls a function or runs a query. Start node first, end node last. A `decision` node needs `yes` and `no` labels. The flowchart must match the example exactly (do not add a step twice, do not skip steps). Leave `flow` out for lessons with no logic (for example, "What is a variable").
- `tip`: optional, one short sentence.
- `mcq`: **exactly 3** questions, each with 4 different options (each at most 70 characters), `answer` is the index 0 to 3 of the correct option, and `why` explains in one or two short sentences. Question text at most 150 characters. Ask about THIS lesson only. Across the whole level, the correct answers must be spread over A, B, C and D (no letter above 40%). Exactly one option must be clearly correct; check that no other option is also defensible. Questions must be understandable without seeing the example, or must quote the code they refer to.

## Audience and tone
An absolute beginner (Indian first-year Computer Science student) who has never programmed. Short words. Short sentences. Explain a new word the first time it appears. Friendly, not formal. Never assume an earlier lesson was memorised: lessons build on each other in order, but each one restates what it needs in a few words.

## Correctness (this matters more than anything)
- Every example must be correct, and must produce exactly the stated `output`. Check the output by hand and, where a tool is available, run it:
  - Check the whole course against the rules: `npx tsx scripts/check-track.mjs <course>` (must print OK).
  - Run the examples: `node scripts/verify-learn-examples.mjs <course>` (runs JavaScript, Python, C, C++ and, when `PRISM_JDK` is set, Java; it skips the rest). Java: set `PRISM_JDK` to a JDK folder if one is available, e.g. the `jdk-21...` folder inside `C:\Users\Arjun\AppData\Local\Temp\claude\98843c9c492069c7\973d99a8-c545-484d-83d8-8db284e84358\scratchpad\jdk`.
  - HTML, CSS, React, Excel and SQL examples cannot be run here: read each one carefully and make sure the markup, selectors, formulas and SQL are valid and the stated output is right.
- Do not teach anything wrong or unsafe. Do not invent facts about a language. If you are unsure whether something is true, leave it out.
- HTML lessons that use pictures must keep using the same picture file names as the old "Images" topic (the app draws those pictures offline).
- Everything works offline: no lesson may need the internet.

## How to work
1. Read `docs/learn-old/<course>.json` and the rules above.
2. Write the new `src/learn/tracks/<course>.json` in pieces if you need to (valid JSON at the end, two-space indent, UTF-8, no comments).
3. Run the checker and the example verifier. Fix every problem. Re-run until both pass.
4. Final reply: the number of lessons per level, the chapter names, anything you were unsure about, and the output of the checker. Keep the reply short.
