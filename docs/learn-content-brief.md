# Learn section: content brief (for every content writer)

Prism's **Learn** section teaches Indian Computer Science students to code, the way W3Schools does: short, simple, topic by topic, with an example in every topic. It must work fully offline.

**The content must be original.** Do not copy text from W3Schools, GeeksforGeeks, MDN or any other site. Write it in your own words.

## Format

- Write one JSON file per track: `src/learn/tracks/<id>.json`.
- The format is the `Track` type in `src/learn/types.ts`. Read that file first. `validateTrack()` there is the hard gate.
- Track ids are `html`, `css`, `javascript`, `python`, `java`, `c`, `cpp`, `react`, `sql`, `excel`.

## Levels

- There are only two levels: **basic** and **medium**. Never add an advanced level.
- Basic has **12 topics** and medium has **10 topics**, in a sensible teaching order. Each topic builds on the ones before it.
- Medium continues where basic stops. For example, Python medium covers functions in depth, lists, dicts, sets, comprehensions, files, exceptions, classes and modules. It is not advanced material.
- Each level has **10 interview questions** with model answers of 2 to 5 sentences. Write the questions a fresher would really hear in a campus placement or internship interview at that level.
- Level `title` values are "Basic" and "Medium".

## Each topic

**`intro`**
- One or two plain sentences: what the topic is and why it matters.
- Use simple English that a first-year student understands.

**`points`**
- 3 to 6 short key points, each one line.

**`example`**
- A complete program the student could run, kept short (at most 30 lines; aim for 8 to 20).
- `language` is one of `html`, `css`, `javascript`, `jsx`, `python`, `java`, `c`, `cpp`, `sql`, `excel`.
- `output` is the **exact** text the program prints, with lines separated by `\n`.
- Leave `output` empty ("") only when the code renders a page and prints nothing (HTML and CSS), and describe what appears on the page in `tip`.
- Output must be deterministic: no random numbers, dates or user input.
- **CSS examples** are a complete HTML document with a `<style>` block, so the student can see them.
- **JavaScript examples** print with `console.log` and must run in Node. You may make a DOM example only for a DOM topic.
- **React examples** use function components and hooks. `output` describes nothing; use `tip` to say what renders.
- **SQL examples:**
  - Use MySQL syntax.
  - Each example creates a tiny table, inserts 3 to 5 rows, then runs the query.
  - `output` is a plain-text result table, for example:

        name   | marks
        Asha   | 91
        Rohan  | 78

- **Excel examples:**
  - `code` lists the sample data and formulas, one per line. Data lines look like `A1: Name`, `A2: Asha`, `B2: 91`, and formula lines look like `C2: =IF(B2>=40,"Pass","Fail")`.
  - `output` gives each formula cell's result, for example `C2 → Pass`.
- Use Indian names and familiar contexts: marks, attendance, fees, train tickets, cricket scores.

**`lines`**
- One entry for **every non-blank line** of `example.code`, in order. `code` must match that line exactly, including its indentation (trailing spaces are ignored).
- `explain` says what that line does, in one or two simple sentences. For a closing brace, say what it closes.

**`flow`**
- Add a flowchart (3 to 10 nodes) to every topic with logic: conditions, loops, functions, recursion, searching, sorting, queries, error handling, event handling.
- Leave out `flow` for pure markup or style topics.
- Node kinds:
  - `start` (first) and `end` (last)
  - `input`, `output` and `step`
  - `decision`, which needs short `yes` and `no` labels, e.g. "yes": "print Pass", "no": "go to next check"
- Keep node text under 60 characters.

**`tip`**
- Optional. Use it for one common mistake or best practice.

**`mcq`**
- Exactly 3 questions, 4 options each. `answer` is the 0-based index of the correct option. `why` explains the answer in one sentence.
- Exactly one option must be correct. Wrong options are plausible mistakes, not jokes.
- Spread correct answers across A, B, C and D; the validator rejects any letter over 40% within a level.
- At least one question per topic should be about reading code and predicting its output.

## Quality bar (the lead engineer checks this)

**Every fact and every output must be correct.** Run your examples wherever you can:
```
node scripts/verify-learn-examples.mjs <trackId>
```
This runs JavaScript in Node, C with gcc and C++ with g++, and compares the result with `output`. It must report 0 failed.

Python and Java have no local runtime, so trace every Python and Java example by hand, line by line, and double-check the output. SQL and Excel results must be checked by hand the same way.

Validate the structure with:
```
npx tsx --test tests/learn.test.ts
```
Your tracks must pass.

**Rules:**
- No placeholder text, "TODO" or "...".
- No external links, and nothing that needs the internet.
- JSON only: escape quotes and backslashes, and use `\n` for newlines inside strings.
