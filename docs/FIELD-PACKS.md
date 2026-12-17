# Field packs (offline library, Kiwix ZIM)

Research only; no app code. Written 2026-12-17 against the live Kiwix catalogue (https://library.kiwix.org/catalog/v2/entries?count=-1&lang=eng) and https://download.kiwix.org/zim/.

**How verified:** every file name, size (bytes) and SHA-256 below was read from Kiwix's own `.meta4` file (`https://download.kiwix.org/zim/<dir>/<file>.meta4`) on 2026-12-17, so they are **confirmed**. Anything marked *unverified* is a licence I could not confirm from a Kiwix source. Sizes: GB = 10^9 bytes. Files in `C:\Users\Arjun\prism-engines\zim` match these names and byte sizes exactly (spot-checked).

**Catalogue gaps (honest):** Kiwix has **no** Wikipedia subset for electronics, civil, mechanical or biotech, and no thermodynamics/materials ZIM. The closest are Stack Exchange (electronics, engineering, robotics, DSP), Wikipedia physics/chemistry/maths/molcell/medicine subsets and Wikibooks. LibreTexts ZIMs (eng/phys/chem/bio) exist but are **CC BY-NC-SA** (non-commercial) and TED is CC BY-NC-ND, so they are **excluded** from re-hosting.

**Variant rule:** Stack Exchange has one variant only (images included). For Wikipedia I prefer **nopic** (full text, no images, about 40-60% smaller than maxi) for the Full tier and **mini** (intro paragraphs only, 10-30x smaller) for the Minimal tier. CS keeps the installed `wp-computer` maxi in Full to match what is on disk. Wikibooks uses nopic (3.54 GB vs 4.74 GB maxi).

**Tiers:** **M** = recommended minimal bundle (target < 2 GB, quick demo download). **F** = full bundle. Full of a field includes Minimal's topics at the larger variant; when a user upgrades M to F the downloader must **delete the mini file** it replaces (e.g. `wp-math-mini` -> `wp-math`) and skip files already present.

**GitHub Releases limit:** 2 GiB = 2,147,483,648 bytes per asset. Files above that are split (see Splitting).

## Shared packs (download once, reused across fields)

| Pack id | Used by |
|---|---|
| `phet` | Electrical & Electronics (M+F); Mechanical Engineering (M+F); Chemistry (M+F); Mathematics & Physics (M+F) |
| `se-chemistry` | Biotech & Biology (F); Chemistry (M+F) |
| `se-engineering` | Electrical & Electronics (M+F); Civil Engineering (M+F); Mechanical Engineering (M+F) |
| `se-math` | Computer Science (F); Mathematics & Physics (F) |
| `se-physics` | Electrical & Electronics (F); Civil Engineering (F); Mechanical Engineering (F); Mathematics & Physics (F) |
| `se-robotics` | Electrical & Electronics (F); Mechanical Engineering (M+F) |
| `wikibooks` | Computer Science (F); Electrical & Electronics (F); Civil Engineering (F); Mechanical Engineering (F); Biotech & Biology (F); Chemistry (F); Mathematics & Physics (F); General (F) |
| `wp-chemistry` | Mechanical Engineering (F); Biotech & Biology (F); Chemistry (M+F) |
| `wp-chemistry-mini` | Mechanical Engineering (M); Biotech & Biology (M) |
| `wp-math` | Computer Science (F); Electrical & Electronics (F); Civil Engineering (F); Mechanical Engineering (F); Chemistry (F); Mathematics & Physics (M+F) |
| `wp-math-mini` | Computer Science (M); Electrical & Electronics (M); Civil Engineering (M); Mechanical Engineering (M); Chemistry (M) |
| `wp-physics` | Computer Science (F); Electrical & Electronics (F); Civil Engineering (F); Mechanical Engineering (F); Chemistry (F); Mathematics & Physics (M+F) |
| `wp-physics-mini` | Computer Science (M); Electrical & Electronics (M); Civil Engineering (M); Mechanical Engineering (M); Chemistry (M) |

The downloader must key on the pack id / file name, not on the field, so a shared file is fetched once. Mini and non-mini variants of the same topic are different files; keep only the highest installed tier (see Tiers).

## Computer Science

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `wp-computer` | `wikipedia_en_computer_maxi_2026-09.zim` | 910,009,884 | 0.91 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_computer_maxi_2026-09.zim | CC BY-SA 4.0 (text); images vary | Wikipedia Computing portal: algorithms, languages, hardware. maxi = installed set, keeps figures. |
| `se-cs` | `cs.stackexchange.com_en_all_2026-10.zim` | 276,947,968 | 0.28 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/cs.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Theory Q&A: automata, complexity, algorithms. |
| `fcc` | `freecodecamp_en_all_2026-11.zim` | 11,701,519 | 0.01 | 1 | MF | https://download.kiwix.org/zim/freecodecamp/freecodecamp_en_all_2026-11.zim | BSD-3 (code) / CC BY-SA 4.0 (curriculum) - unverified | Beginner coding lessons. |
| `dd-python` | `devdocs_en_python_2026-10.zim` | 4,775,641 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_python_2026-10.zim | PSF licence - unverified | Python reference. |
| `dd-c` | `devdocs_en_c_2026-10.zim` | 1,356,873 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_c_2026-10.zim | CC BY-SA 3.0 / GFDL (cppreference) - unverified | C reference. |
| `dd-cpp` | `devdocs_en_cpp_2026-10.zim` | 8,048,596 | 0.01 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_cpp_2026-10.zim | CC BY-SA 3.0 / GFDL (cppreference) - unverified | C++ reference. |
| `dd-java` | `devdocs_en_openjdk_2026-08.zim` | 15,126,842 | 0.02 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_openjdk_2026-08.zim | GPLv2+CE / Oracle docs terms - unverified | Java (OpenJDK) API. |
| `dd-js` | `devdocs_en_javascript_2026-10.zim` | 2,641,021 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_javascript_2026-10.zim | CC BY-SA 2.5 (MDN) - unverified | JavaScript reference. |
| `dd-postgres` | `devdocs_en_postgresql_2026-10.zim` | 2,629,644 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_postgresql_2026-10.zim | PostgreSQL Licence - unverified | SQL / PostgreSQL manual. |
| `dd-git` | `devdocs_en_git_2026-10.zim` | 1,588,644 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_git_2026-10.zim | GPLv2 / LGPL - unverified | Git manual. |
| `dd-bash` | `devdocs_en_bash_2026-10.zim` | 572,117 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_bash_2026-10.zim | GFDL - unverified | Bash manual. |
| `dd-html` | `devdocs_en_html_2026-10.zim` | 1,721,660 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_html_2026-10.zim | CC BY-SA 2.5 (MDN) - unverified | HTML reference. |
| `dd-css` | `devdocs_en_css_2026-10.zim` | 2,732,639 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_css_2026-10.zim | CC BY-SA 2.5 (MDN) - unverified | CSS reference. |
| `dd-react` | `devdocs_en_react_2026-11.zim` | 2,700,271 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_react_2026-11.zim | CC BY 4.0 - unverified | React docs. |
| `dd-numpy` | `devdocs_en_numpy_2026-10.zim` | 5,248,281 | 0.01 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_numpy_2026-10.zim | BSD-3 - unverified | NumPy docs. |
| `dd-pandas` | `devdocs_en_pandas_2026-10.zim` | 4,962,130 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_pandas_2026-10.zim | BSD-3 - unverified | pandas docs. |
| `dd-sqlite` | `devdocs_en_sqlite_2026-10.zim` | 3,487,091 | 0.00 | 1 | MF | https://download.kiwix.org/zim/devdocs/devdocs_en_sqlite_2026-10.zim | Public domain - unverified | SQLite docs. |
| `wp-math` | `wikipedia_en_mathematics_nopic_2026-09.zim` | 366,084,957 | 0.37 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_nopic_2026-09.zim | CC BY-SA 4.0 | Full maths articles, no images. Installed variant. |
| `wp-physics` | `wikipedia_en_physics_nopic_2026-10.zim` | 320,915,194 | 0.32 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_nopic_2026-10.zim | CC BY-SA 4.0 | Full physics articles, no images. Installed variant. |
| `se-math` | `math.stackexchange.com_en_all_2026-08.zim` | 7,417,271,999 | 7.42 | 4 parts | F | https://download.kiwix.org/zim/stack_exchange/math.stackexchange.com_en_all_2026-08.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Largest maths Q&A. Only SE variant (images included); 4 parts. |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |
| `wp-computer-nopic` | `wikipedia_en_computer_nopic_2026-09.zim` | 516,701,150 | 0.52 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_computer_nopic_2026-09.zim | CC BY-SA 4.0 | Same text, no images (-393 MB). |
| `wp-math-mini` | `wikipedia_en_mathematics_mini_2026-06.zim` | 58,395,788 | 0.06 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_mini_2026-06.zim | CC BY-SA 4.0 | Maths intro paragraphs only; tiny. Minimal bundles. Superseded by wp-math if user adds Full. |
| `wp-physics-mini` | `wikipedia_en_physics_mini_2026-10.zim` | 53,103,685 | 0.05 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_mini_2026-10.zim | CC BY-SA 4.0 | Physics intros only; tiny. |

**Recommended minimal bundle (M):** 19 files, 974,441,560 bytes = **0.97 GB** (< 2 GB).
**Full bundle (F):** 21 files, 12,905,135,783 bytes = **12.91 GB**. Of this, shared packs: 11.65 GB.

## Electrical & Electronics

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `se-electronics` | `electronics.stackexchange.com_en_all_2026-10.zim` | 4,261,397,539 | 4.26 | 3 parts | F | https://download.kiwix.org/zim/stack_exchange/electronics.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | THE electronics Q&A; 3 parts. No smaller variant exists. |
| `se-arduino` | `arduino.stackexchange.com_en_all_2026-10.zim` | 259,577,739 | 0.26 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/arduino.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Microcontrollers / embedded projects. |
| `se-dsp` | `dsp.stackexchange.com_en_all_2026-10.zim` | 379,441,089 | 0.38 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/dsp.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Signals and systems (EE core). |
| `se-ham` | `ham.stackexchange.com_en_all_2026-10.zim` | 77,108,284 | 0.08 | 1 | F | https://download.kiwix.org/zim/stack_exchange/ham.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | RF / antennas / radio. |
| `se-robotics` | `robotics.stackexchange.com_en_all_2026-10.zim` | 243,376,583 | 0.24 | 1 | F | https://download.kiwix.org/zim/stack_exchange/robotics.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Control, sensors, actuators (EE + ME). |
| `se-engineering` | `engineering.stackexchange.com_en_all_2026-10.zim` | 258,556,632 | 0.26 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/engineering.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | General engineering Q&A: structures, mechanics, materials, thermo. Core of Civil and Mechanical. |
| `wp-physics` | `wikipedia_en_physics_nopic_2026-10.zim` | 320,915,194 | 0.32 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_nopic_2026-10.zim | CC BY-SA 4.0 | Full physics articles, no images. Installed variant. |
| `wp-math` | `wikipedia_en_mathematics_nopic_2026-09.zim` | 366,084,957 | 0.37 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_nopic_2026-09.zim | CC BY-SA 4.0 | Full maths articles, no images. Installed variant. |
| `se-physics` | `physics.stackexchange.com_en_all_2026-10.zim` | 1,839,301,288 | 1.84 | 1 | F | https://download.kiwix.org/zim/stack_exchange/physics.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Physics Q&A; fits one asset (< 2 GiB). |
| `phet` | `phet_en_all_2026-11.zim` | 114,909,149 | 0.11 | 1 | MF | https://download.kiwix.org/zim/phet/phet_en_all_2026-11.zim | CC BY 4.0 (sims) - unverified | Offline physics/chem/maths simulations. |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |
| `wp-physics-mini` | `wikipedia_en_physics_mini_2026-10.zim` | 53,103,685 | 0.05 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_mini_2026-10.zim | CC BY-SA 4.0 | Physics intros only; tiny. |
| `wp-math-mini` | `wikipedia_en_mathematics_mini_2026-06.zim` | 58,395,788 | 0.06 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_mini_2026-06.zim | CC BY-SA 4.0 | Maths intro paragraphs only; tiny. Minimal bundles. Superseded by wp-math if user adds Full. |

**Recommended minimal bundle (M):** 6 files, 1,123,984,082 bytes = **1.12 GB** (< 2 GB).
**Full bundle (F):** 11 files, 11,665,281,266 bytes = **11.67 GB**. Of this, shared packs: 6.69 GB.

## Civil Engineering

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `se-engineering` | `engineering.stackexchange.com_en_all_2026-10.zim` | 258,556,632 | 0.26 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/engineering.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | General engineering Q&A: structures, mechanics, materials, thermo. Core of Civil and Mechanical. |
| `se-earthscience` | `earthscience.stackexchange.com_en_all_2026-10.zim` | 132,908,100 | 0.13 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/earthscience.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Geology, hydrology, soils (civil/geotechnical background). |
| `se-diy` | `diy.stackexchange.com_en_all_2026-10.zim` | 2,086,024,326 | 2.09 | 1 | F | https://download.kiwix.org/zim/stack_exchange/diy.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Building, structural and wiring practice; optional, large. |
| `wp-climate` | `wikipedia_en_climate-change_nopic_2026-10.zim` | 90,260,982 | 0.09 | 1 | MF | https://download.kiwix.org/zim/wikipedia/wikipedia_en_climate-change_nopic_2026-10.zim | CC BY-SA 4.0 | Sustainability/climate; optional for Civil. |
| `wp-physics` | `wikipedia_en_physics_nopic_2026-10.zim` | 320,915,194 | 0.32 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_nopic_2026-10.zim | CC BY-SA 4.0 | Full physics articles, no images. Installed variant. |
| `wp-math` | `wikipedia_en_mathematics_nopic_2026-09.zim` | 366,084,957 | 0.37 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_nopic_2026-09.zim | CC BY-SA 4.0 | Full maths articles, no images. Installed variant. |
| `se-physics` | `physics.stackexchange.com_en_all_2026-10.zim` | 1,839,301,288 | 1.84 | 1 | F | https://download.kiwix.org/zim/stack_exchange/physics.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Physics Q&A; fits one asset (< 2 GiB). |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |
| `wp-physics-mini` | `wikipedia_en_physics_mini_2026-10.zim` | 53,103,685 | 0.05 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_mini_2026-10.zim | CC BY-SA 4.0 | Physics intros only; tiny. |
| `wp-math-mini` | `wikipedia_en_mathematics_mini_2026-06.zim` | 58,395,788 | 0.06 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_mini_2026-06.zim | CC BY-SA 4.0 | Maths intro paragraphs only; tiny. Minimal bundles. Superseded by wp-math if user adds Full. |

**Recommended minimal bundle (M):** 5 files, 593,225,187 bytes = **0.59 GB** (< 2 GB).
**Full bundle (F):** 8 files, 8,638,664,291 bytes = **8.64 GB**. Of this, shared packs: 6.33 GB.

## Mechanical Engineering

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `se-engineering` | `engineering.stackexchange.com_en_all_2026-10.zim` | 258,556,632 | 0.26 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/engineering.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | General engineering Q&A: structures, mechanics, materials, thermo. Core of Civil and Mechanical. |
| `se-robotics` | `robotics.stackexchange.com_en_all_2026-10.zim` | 243,376,583 | 0.24 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/robotics.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Control, sensors, actuators (EE + ME). |
| `se-space` | `space.stackexchange.com_en_all_2026-10.zim` | 399,648,854 | 0.40 | 1 | F | https://download.kiwix.org/zim/stack_exchange/space.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Aerospace/propulsion; optional for ME. |
| `wp-physics` | `wikipedia_en_physics_nopic_2026-10.zim` | 320,915,194 | 0.32 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_nopic_2026-10.zim | CC BY-SA 4.0 | Full physics articles, no images. Installed variant. |
| `wp-math` | `wikipedia_en_mathematics_nopic_2026-09.zim` | 366,084,957 | 0.37 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_nopic_2026-09.zim | CC BY-SA 4.0 | Full maths articles, no images. Installed variant. |
| `wp-chemistry` | `wikipedia_en_chemistry_nopic_2026-10.zim` | 137,906,491 | 0.14 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_chemistry_nopic_2026-10.zim | CC BY-SA 4.0 | Full chemistry articles, no images. |
| `se-physics` | `physics.stackexchange.com_en_all_2026-10.zim` | 1,839,301,288 | 1.84 | 1 | F | https://download.kiwix.org/zim/stack_exchange/physics.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Physics Q&A; fits one asset (< 2 GiB). |
| `phet` | `phet_en_all_2026-11.zim` | 114,909,149 | 0.11 | 1 | MF | https://download.kiwix.org/zim/phet/phet_en_all_2026-11.zim | CC BY 4.0 (sims) - unverified | Offline physics/chem/maths simulations. |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |
| `wp-physics-mini` | `wikipedia_en_physics_mini_2026-10.zim` | 53,103,685 | 0.05 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_mini_2026-10.zim | CC BY-SA 4.0 | Physics intros only; tiny. |
| `wp-math-mini` | `wikipedia_en_mathematics_mini_2026-06.zim` | 58,395,788 | 0.06 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_mini_2026-06.zim | CC BY-SA 4.0 | Maths intro paragraphs only; tiny. Minimal bundles. Superseded by wp-math if user adds Full. |
| `wp-chemistry-mini` | `wikipedia_en_chemistry_mini_2026-10.zim` | 23,322,446 | 0.02 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_chemistry_mini_2026-10.zim | CC BY-SA 4.0 | Chemistry intros only; tiny. |

**Recommended minimal bundle (M):** 6 files, 751,664,283 bytes = **0.75 GB** (< 2 GB).
**Full bundle (F):** 9 files, 7,225,311,960 bytes = **7.23 GB**. Of this, shared packs: 6.83 GB.

## Biotech & Biology

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `se-biology` | `biology.stackexchange.com_en_all_2026-10.zim` | 425,073,886 | 0.43 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/biology.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Biology Q&A. |
| `se-medsci` | `medicalsciences.stackexchange.com_en_all_2026-10.zim` | 60,659,941 | 0.06 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/medicalsciences.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Medical/biomedical Q&A, tiny. |
| `wp-molcell` | `wikipedia_en_molcell_nopic_2026-10.zim` | 355,469,162 | 0.36 | 1 | MF | https://download.kiwix.org/zim/wikipedia/wikipedia_en_molcell_nopic_2026-10.zim | CC BY-SA 4.0 | Molecular and cell biology subset; best biotech subset available (no genetics/bioprocess-only subset exists). |
| `wp-medicine` | `wikipedia_en_medicine_nopic_2026-10.zim` | 1,047,708,415 | 1.05 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_medicine_nopic_2026-10.zim | CC BY-SA 4.0 | Full medicine articles, no images. |
| `se-chemistry` | `chemistry.stackexchange.com_en_all_2026-10.zim` | 419,958,885 | 0.42 | 1 | F | https://download.kiwix.org/zim/stack_exchange/chemistry.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Chemistry Q&A (shared Chemistry/Biotech). |
| `wp-chemistry` | `wikipedia_en_chemistry_nopic_2026-10.zim` | 137,906,491 | 0.14 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_chemistry_nopic_2026-10.zim | CC BY-SA 4.0 | Full chemistry articles, no images. |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |
| `wp-medicine-mini` | `wikipedia_en_medicine_mini_2026-10.zim` | 174,350,854 | 0.17 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_medicine_mini_2026-10.zim | CC BY-SA 4.0 | Medicine intros only. |
| `wp-chemistry-mini` | `wikipedia_en_chemistry_mini_2026-10.zim` | 23,322,446 | 0.02 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_chemistry_mini_2026-10.zim | CC BY-SA 4.0 | Chemistry intros only; tiny. |

**Recommended minimal bundle (M):** 5 files, 1,038,876,289 bytes = **1.04 GB** (< 2 GB).
**Full bundle (F):** 7 files, 5,991,389,592 bytes = **5.99 GB**. Of this, shared packs: 4.10 GB.

## Chemistry

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `se-chemistry` | `chemistry.stackexchange.com_en_all_2026-10.zim` | 419,958,885 | 0.42 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/chemistry.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Chemistry Q&A (shared Chemistry/Biotech). |
| `wp-chemistry` | `wikipedia_en_chemistry_nopic_2026-10.zim` | 137,906,491 | 0.14 | 1 | MF | https://download.kiwix.org/zim/wikipedia/wikipedia_en_chemistry_nopic_2026-10.zim | CC BY-SA 4.0 | Full chemistry articles, no images. |
| `wp-physics` | `wikipedia_en_physics_nopic_2026-10.zim` | 320,915,194 | 0.32 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_nopic_2026-10.zim | CC BY-SA 4.0 | Full physics articles, no images. Installed variant. |
| `wp-math` | `wikipedia_en_mathematics_nopic_2026-09.zim` | 366,084,957 | 0.37 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_nopic_2026-09.zim | CC BY-SA 4.0 | Full maths articles, no images. Installed variant. |
| `phet` | `phet_en_all_2026-11.zim` | 114,909,149 | 0.11 | 1 | MF | https://download.kiwix.org/zim/phet/phet_en_all_2026-11.zim | CC BY 4.0 (sims) - unverified | Offline physics/chem/maths simulations. |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |
| `wp-physics-mini` | `wikipedia_en_physics_mini_2026-10.zim` | 53,103,685 | 0.05 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_mini_2026-10.zim | CC BY-SA 4.0 | Physics intros only; tiny. |
| `wp-math-mini` | `wikipedia_en_mathematics_mini_2026-06.zim` | 58,395,788 | 0.06 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_mini_2026-06.zim | CC BY-SA 4.0 | Maths intro paragraphs only; tiny. Minimal bundles. Superseded by wp-math if user adds Full. |

**Recommended minimal bundle (M):** 5 files, 784,273,998 bytes = **0.78 GB** (< 2 GB).
**Full bundle (F):** 6 files, 4,904,387,488 bytes = **4.90 GB**. Of this, shared packs: 4.90 GB.

## Mathematics & Physics

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `se-math` | `math.stackexchange.com_en_all_2026-08.zim` | 7,417,271,999 | 7.42 | 4 parts | F | https://download.kiwix.org/zim/stack_exchange/math.stackexchange.com_en_all_2026-08.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Largest maths Q&A. Only SE variant (images included); 4 parts. |
| `se-physics` | `physics.stackexchange.com_en_all_2026-10.zim` | 1,839,301,288 | 1.84 | 1 | F | https://download.kiwix.org/zim/stack_exchange/physics.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Physics Q&A; fits one asset (< 2 GiB). |
| `se-mathoverflow` | `mathoverflow.net_en_all_2026-10.zim` | 860,907,171 | 0.86 | 1 | F | https://download.kiwix.org/zim/stack_exchange/mathoverflow.net_en_all_2026-10.zim | CC BY-SA 4.0 (older posts 2.5/3.0) | Research-level maths; optional. |
| `wp-math` | `wikipedia_en_mathematics_nopic_2026-09.zim` | 366,084,957 | 0.37 | 1 | MF | https://download.kiwix.org/zim/wikipedia/wikipedia_en_mathematics_nopic_2026-09.zim | CC BY-SA 4.0 | Full maths articles, no images. Installed variant. |
| `wp-physics` | `wikipedia_en_physics_nopic_2026-10.zim` | 320,915,194 | 0.32 | 1 | MF | https://download.kiwix.org/zim/wikipedia/wikipedia_en_physics_nopic_2026-10.zim | CC BY-SA 4.0 | Full physics articles, no images. Installed variant. |
| `se-astronomy` | `astronomy.stackexchange.com_en_all_2026-10.zim` | 196,608,868 | 0.20 | 1 | MF | https://download.kiwix.org/zim/stack_exchange/astronomy.stackexchange.com_en_all_2026-10.zim | CC BY-SA 4.0 | Astronomy Q&A, physics-heavy. |
| `planetmath` | `planetmath.org_en_all_2026-11.zim` | 21,531,694 | 0.02 | 1 | MF | https://download.kiwix.org/zim/planetmath/planetmath.org_en_all_2026-11.zim | CC BY-SA - unverified | Maths encyclopedia, small. |
| `phet` | `phet_en_all_2026-11.zim` | 114,909,149 | 0.11 | 1 | MF | https://download.kiwix.org/zim/phet/phet_en_all_2026-11.zim | CC BY 4.0 (sims) - unverified | Offline physics/chem/maths simulations. |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |

**Recommended minimal bundle (M):** 5 files, 1,020,049,862 bytes = **1.02 GB** (< 2 GB).
**Full bundle (F):** 9 files, 14,682,143,132 bytes = **14.68 GB**. Of this, shared packs: 13.60 GB.

## General

| Pack id | ZIM file | Bytes | GB | Assets | Tier | Source URL | Licence | Why useful |
|---|---|---|---|---|---|---|---|---|
| `wp-simple` | `wikipedia_en-simple_all_nopic_2026-09.zim` | 1,094,936,257 | 1.09 | 1 | F | https://download.kiwix.org/zim/wikipedia/wikipedia_en-simple_all_nopic_2026-09.zim | CC BY-SA 4.0 | Simple English full text, no images. Installed variant (maxi is 3.12 GB). |
| `wp-top-mini` | `wikipedia_en_top_mini_2026-09.zim` | 296,858,160 | 0.30 | 1 | MF | https://download.kiwix.org/zim/wikipedia/wikipedia_en_top_mini_2026-09.zim | CC BY-SA 4.0 | Intros of the most-read English articles. |
| `wikt-simple` | `wiktionary_en-simple_all_nopic_2026-10.zim` | 31,380,738 | 0.03 | 1 | MF | https://download.kiwix.org/zim/wiktionary/wiktionary_en-simple_all_nopic_2026-10.zim | CC BY-SA 4.0 | Simple English Wiktionary; the full English Wiktionary is 14.8 GB (skipped). |
| `wp-100` | `wikipedia_en_100_full_2026-11.zim` | 364,603,062 | 0.36 | 1 | MF | https://download.kiwix.org/zim/wikipedia/wikipedia_en_100_full_2026-11.zim | CC BY-SA 4.0 | Top-100 articles with images; optional. |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | 3,544,612,812 | 3.54 | 2 parts | F | https://download.kiwix.org/zim/wikibooks/wikibooks_en_all_nopic_2026-10.zim | CC BY-SA 4.0 | Textbooks for every field. nopic (maxi is 4.74 GB). Shared by all fields, F tier only. |
| `wp-simple-mini` | `wikipedia_en-simple_all_mini_2026-09.zim` | 530,482,005 | 0.53 | 1 | M | https://download.kiwix.org/zim/wikipedia/wikipedia_en-simple_all_mini_2026-09.zim | CC BY-SA 4.0 | Simple English, intro paragraphs only. |

**Recommended minimal bundle (M):** 4 files, 1,223,323,965 bytes = **1.22 GB** (< 2 GB).
**Full bundle (F):** 5 files, 5,332,391,029 bytes = **5.33 GB**. Of this, shared packs: 3.54 GB.

## Totals

| Field | Minimal (M) GB | Full (F) GB |
|---|---|---|
| Computer Science | 0.97 | 12.91 |
| Electrical & Electronics | 1.12 | 11.67 |
| Civil Engineering | 0.59 | 8.64 |
| Mechanical Engineering | 0.75 | 7.23 |
| Biotech & Biology | 1.04 | 5.99 |
| Chemistry | 0.78 | 4.90 |
| Mathematics & Physics | 1.02 | 14.68 |
| General | 1.22 | 5.33 |
| **All fields, shared files counted once** | 6.18 | 28.36 |

CS Full = exactly the installed set except `dd-java` is `devdocs_en_openjdk_2026-08` (same as on disk) and `wp-simple` is moved to General.

## Splitting files over 2 GiB (GitHub Releases)

- `math.stackexchange.com_en_all_2026-08.zim`: 7,417,271,999 bytes -> 4 parts of 1,900,000,000 bytes (last part smaller)
- `wikibooks_en_all_nopic_2026-10.zim`: 3,544,612,812 bytes -> 2 parts of 1,900,000,000 bytes (last part smaller)
- `electronics.stackexchange.com_en_all_2026-10.zim`: 4,261,397,539 bytes -> 3 parts of 1,900,000,000 bytes (last part smaller)
- `wikibooks_en_all_nopic_2026-10.zim` (3,544,612,812) -> 2 parts.

Procedure (Windows, PowerShell or Git Bash): `split -b 1900000000 -d -a 2 file.zim file.zim.part` (Git Bash) gives `file.zim.part00, .part01 ...` . Join: `cat file.zim.part* > file.zim` (Git Bash) or `copy /b file.zim.part00+file.zim.part01+... file.zim` (cmd). The downloader must verify the SHA-256 of the **joined** file against the Kiwix hash. Keep part names zero-padded so sort order = join order. Hash each part too (manifest lists both).

## Licences and attribution when re-hosting on GitHub Releases

- Kiwix ZIM files are redistributable: the project distributes them openly through public mirrors (download.kiwix.org lists several mirror hosts in each .meta4). Kiwix does not change the content licence; each ZIM's **License** metadata field and the source project's terms apply.
- **Wikipedia, Wikibooks, Wiktionary, Wikiversity, Stack Exchange** text is **CC BY-SA** (Wikipedia/Wikibooks 4.0; Stack Exchange 4.0 for posts after 2018-05-02, 3.0 for 2011-2018, 2.5 before). Requirements: (1) attribution to the source and its authors, (2) a link or name of the licence, (3) say if modified (we do not modify; ZIM repacking is a format conversion by Kiwix), (4) **ShareAlike**: redistributed copies stay CC BY-SA. Images inside maxi/Stack Exchange ZIMs carry their own licences (mostly CC BY-SA / public domain; some Wikipedia images are fair-use-free only); nopic avoids this for Wikipedia/Wikibooks.
- **DevDocs** ZIMs carry the **upstream project's** licence (see table, mostly unverified). Several (Python PSF, PostgreSQL, SQLite, NumPy/pandas BSD) need the copyright and licence notice kept; cppreference and MDN are CC BY-SA.
- **freeCodeCamp**: code BSD-3-Clause, curriculum CC BY-SA 4.0 (unverified; check ZIM metadata before ship).
- **PhET** simulations are CC BY 4.0 (unverified; confirm in ZIM metadata). **PlanetMath** CC BY-SA (unverified).
- Do **not** host: LibreTexts (CC BY-NC-SA), TED (CC BY-NC-ND).
- Release notes must include (suggested text): "Content packs are unmodified ZIM files built by the Kiwix project (https://kiwix.org, openZIM). Text from Wikipedia/Wikibooks/Wiktionary contributors (CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/) and Stack Exchange community members (CC BY-SA 2.5/3.0/4.0; attribution: https://stackexchange.com/legal/content-policy). DevDocs content belongs to its upstream projects under their own licences. Each pack's original download URL and SHA-256 are listed in the manifest. Redistributed under the same licences."
- Ship a `LICENSES-FIELD-PACKS.md` in the app (same text + table above) and show a one-line credit on each pack card. Prism's own licence note in the About screen should link to it. After downloading, check metadata: `zimdump info <file>` (or `kiwix-serve` catalog) shows the License/Creator/Source metadata; resolve every *unverified* licence from that before the feature freeze.

## SHA-256 procedure (owner)

1. Download each file from the Source URL (prefer https://download.kiwix.org/zim/<dir>/<file>; it redirects to a mirror; use `curl -L -O` and resume with `-C -`).
2. Hash on Windows: `Get-FileHash -Algorithm SHA256 .\<file>` (PowerShell) or `certutil -hashfile <file> SHA256`.
3. Compare with the **Kiwix SHA-256** column below. A mismatch means a corrupt or changed download: re-download, do not upload.
4. Split if > 2 GiB (above), then hash every part and the joined file; write them to `field-packs-manifest.json` (id, file, bytes, sha256, parts[], source URL, licence).
5. Upload the files to the GitHub Release; keep file names identical to the Kiwix names (the app finds them by name). Never overwrite a published asset; a new ZIM date = a new file name and a new manifest entry.
6. Kiwix publishes new dated builds regularly and may remove older ones from the directory (unverified how long they stay), so **download all files in one session** and record the date.

## Kiwix SHA-256 (from .meta4, 2026-12-17)

| Pack id | File | SHA-256 |
|---|---|---|
| `dd-bash` | `devdocs_en_bash_2026-10.zim` | `ea4afb04ddf90f31363829ef9fa2485405dc05bd1fc62b4626245fe70c24735d` |
| `dd-c` | `devdocs_en_c_2026-10.zim` | `5b5c00cd83c0cbfc7e89220721afbbc15ce82210d62229ac3639a169a3352431` |
| `dd-cpp` | `devdocs_en_cpp_2026-10.zim` | `ee485e3551b3b8fcd7690126ddfd8d96a63b8c85b7bd81c6cb34a89a1a0a0179` |
| `dd-css` | `devdocs_en_css_2026-10.zim` | `3f286000670d80d013d0385c580ef13b9307a2065bd3be0cf7d6cf792c00bab2` |
| `dd-git` | `devdocs_en_git_2026-10.zim` | `9f458df135af723d54279b0a55cffe8428b4f6453adeeef830635a01f63f5a6a` |
| `dd-html` | `devdocs_en_html_2026-10.zim` | `c0e1f40b73fd9831b48cda124e167c0847a779972afc406a27cd842edc909516` |
| `dd-java` | `devdocs_en_openjdk_2026-08.zim` | `48b059131fe9f8aa88dc664392c5cc6ac5844262d1407b0c33391a285c9cbf8f` |
| `dd-js` | `devdocs_en_javascript_2026-10.zim` | `a4a70cffdc68d2c70d40ff6bd55bf42c70d2e18c2445e5b481b22d6b9495f344` |
| `dd-numpy` | `devdocs_en_numpy_2026-10.zim` | `bf52870e6e93dfadb1339f7da91bbce9f1d013c6a9ee20955213457b20c865b0` |
| `dd-pandas` | `devdocs_en_pandas_2026-10.zim` | `3beb528b31e80add10d80daf8f94c5b72db5a13744e52dc3d1df18399686fbb6` |
| `dd-postgres` | `devdocs_en_postgresql_2026-10.zim` | `f1f76e413eba0572caf65b7642e1827e0e3592bd3f0b6d9b8fb44cae4350753e` |
| `dd-python` | `devdocs_en_python_2026-10.zim` | `f9ac72bb99c0b29f57ddff1c686e83b63b35568d35dc58b63bdd7ef554a83009` |
| `dd-react` | `devdocs_en_react_2026-11.zim` | `955ca0b52b2fda01af8807971313836bb4d45e85d0165206b3f06e14465b5be1` |
| `dd-sqlite` | `devdocs_en_sqlite_2026-10.zim` | `d83fda4ba97a83a68d8c369cf1b2f3185a1d2683e5acdeca79be365df690f538` |
| `fcc` | `freecodecamp_en_all_2026-11.zim` | `664b8a99416e3375c75e05ea106b9bd307eefdaa0a3aef7657717dd01a951ae3` |
| `phet` | `phet_en_all_2026-11.zim` | `25ce14ab54c0ad3169f6962f8d01b377754fee4ce7b3b655dd4dd5a1a96061b2` |
| `planetmath` | `planetmath.org_en_all_2026-11.zim` | `8f5aeaf9ab68a02066c105636899516cdbe603efff21035daaf9af6463632837` |
| `se-arduino` | `arduino.stackexchange.com_en_all_2026-10.zim` | `a7fb8bba8845f4c30712d587cc369c994baf120bc1e881abfb0ca8d7937d387b` |
| `se-astronomy` | `astronomy.stackexchange.com_en_all_2026-10.zim` | `ec56939c346c0488665d0ff101003440aa560865a1af53e0dd53fcfd96d4f39b` |
| `se-biology` | `biology.stackexchange.com_en_all_2026-10.zim` | `7c2798a4821340f68ccaaf4bc30ddc4f1e3d477772b56aca2eebbfa3005127c3` |
| `se-chemistry` | `chemistry.stackexchange.com_en_all_2026-10.zim` | `29df06f911373044997678301ebe894ef10fdf15c8e83d39ab83f7ae91f65394` |
| `se-cs` | `cs.stackexchange.com_en_all_2026-10.zim` | `da38ae0389fe56d229382da09654b2a7e14ba1a133e628e34e501c2693dc0f9b` |
| `se-diy` | `diy.stackexchange.com_en_all_2026-10.zim` | `df795a094698282164ddee422814f88bf84841a2413c89ac23401efd71f22731` |
| `se-dsp` | `dsp.stackexchange.com_en_all_2026-10.zim` | `935ac07afd85ac31aeee91b20cc4e9149b284c23af295354d9523012427a5c48` |
| `se-earthscience` | `earthscience.stackexchange.com_en_all_2026-10.zim` | `af63d199e3ec876a31d2a9fdd335853acc1655ff73995854f488d03402f55c72` |
| `se-electronics` | `electronics.stackexchange.com_en_all_2026-10.zim` | `b28e58b24ed55c602265729b34b0c6cc4e12228e6fe2f55df5b5e9eae169b266` |
| `se-engineering` | `engineering.stackexchange.com_en_all_2026-10.zim` | `5c0e625750963139cd274c4d75f310ed742a5eaf305b790e0c619f80a9d572a1` |
| `se-ham` | `ham.stackexchange.com_en_all_2026-10.zim` | `cb8a0cd7ae0078279ace1cd2a05e60505aa2494c29e82dac1942bf4cd54fcf9c` |
| `se-math` | `math.stackexchange.com_en_all_2026-08.zim` | `9b06975bba543aa5fd4a0ff82497349c061aacde394a0d2120c6898271063238` |
| `se-mathoverflow` | `mathoverflow.net_en_all_2026-10.zim` | `281e5cdb2729a7d346ad155bcb0b5e7f59b81bc47ef910a1f66f324711504100` |
| `se-medsci` | `medicalsciences.stackexchange.com_en_all_2026-10.zim` | `14542ddfa6a9b354fa3e0468b3ff49ee2544defce175270209f4014d34f2feec` |
| `se-physics` | `physics.stackexchange.com_en_all_2026-10.zim` | `1f1767bcca84d5af7c8fb44d2e45c6fc1a28117b33bc5aa75f55cff9e4d3735e` |
| `se-robotics` | `robotics.stackexchange.com_en_all_2026-10.zim` | `8a8bda0df9ffa7390d9637f13ae94a3832901bb13824a05cd8ba1d5a19473493` |
| `se-space` | `space.stackexchange.com_en_all_2026-10.zim` | `bd27e989671f686da64caddacad7436d8c4b3def55bf646521a2cb7a01328390` |
| `wikibooks` | `wikibooks_en_all_nopic_2026-10.zim` | `bda3410005656daeb523c81774e151b750cd5a8828f081ded0848cd7fdccba7c` |
| `wikt-simple` | `wiktionary_en-simple_all_nopic_2026-10.zim` | `9500466aa6539db45858525694aa48f52a19f2aa02169786b07d76a95f7b1bc6` |
| `wp-100` | `wikipedia_en_100_full_2026-11.zim` | `33b2b1da5a5d6c1b082a2ef91d303361f9951c3b31183f99a4d55afe33edee07` |
| `wp-chemistry` | `wikipedia_en_chemistry_nopic_2026-10.zim` | `ac8efd8737b47de9c2dc0dd1d04e8bac70587ea885423b3a22715c6355d1122b` |
| `wp-chemistry-mini` | `wikipedia_en_chemistry_mini_2026-10.zim` | `560be082e8bb14cf3736489e680aa83b8f918b0ad00cc2a2adfe811844109259` |
| `wp-climate` | `wikipedia_en_climate-change_nopic_2026-10.zim` | `2a3f2aa5a4c6011f9f73e5b119546763fff099f2c3bb8a1787e750236f555ae5` |
| `wp-computer` | `wikipedia_en_computer_maxi_2026-09.zim` | `fbaade6136c2e1d3d49b6fc74bedf1bd669ccaa344bd38aa10a9da505e523653` |
| `wp-computer-nopic` | `wikipedia_en_computer_nopic_2026-09.zim` | `c8a15f493234047154b87fe72ff0f60e1f71654d73a264c53b086bfa7420976a` |
| `wp-math` | `wikipedia_en_mathematics_nopic_2026-09.zim` | `d7dddf8f5f0f6f6f6681a6347ba2ac7782f6e32bad1a57747131ebbf99aac3b5` |
| `wp-math-mini` | `wikipedia_en_mathematics_mini_2026-06.zim` | `d77564b03e42f94541b0d11f6c85d32a4b265980bb3a9d371ed4ac290426d48d` |
| `wp-medicine` | `wikipedia_en_medicine_nopic_2026-10.zim` | `718fadad40b3491be3fa8f95181a948e4d726f97a79a14e0ef1b90c6b2b03625` |
| `wp-medicine-mini` | `wikipedia_en_medicine_mini_2026-10.zim` | `c66f27274775870cec7e0c230c7e7626d367633b1f26c4a74499c249ddac0822` |
| `wp-molcell` | `wikipedia_en_molcell_nopic_2026-10.zim` | `8fb46450e31310a65e9ada144a3a6ea80ddf722cd9603051f9a7a3b656387f5d` |
| `wp-physics` | `wikipedia_en_physics_nopic_2026-10.zim` | `d08a2e1c7d8c368649972b82ea70e9b40d41f8fee1bf2731ced3a5672a79890e` |
| `wp-physics-mini` | `wikipedia_en_physics_mini_2026-10.zim` | `b7c409786d17cbaee9fb8d8baa9d7f9210747240d482cd98ba4b518796ff710c` |
| `wp-simple` | `wikipedia_en-simple_all_nopic_2026-09.zim` | `ee93790aa7907c41570b0861fa15c3645bbcf6da208fd2a426a62459231a66f4` |
| `wp-simple-mini` | `wikipedia_en-simple_all_mini_2026-09.zim` | `a6a56861f8dedca2e2434d921c61c74e552c80310623173b1ec31e80ce1a692e` |
| `wp-top-mini` | `wikipedia_en_top_mini_2026-09.zim` | `9e75b5f03b4ff61864772d811bd9715c9cdc27a429229abb779aaa3cc3aa8e05` |

## Unverified items

- Licences marked *unverified* above (DevDocs per-project, freeCodeCamp, PhET, PlanetMath): taken from upstream project knowledge, not read from the ZIM License metadata. Resolve with `zimdump info` on the downloaded files.
- The exact Stack Exchange post-licence mix per ZIM (2.5/3.0/4.0) is not in the catalogue; all are CC BY-SA.
- Kiwix may replace files with new monthly builds before the owner downloads; sizes/hashes above are valid only for the listed dated file names (checked 2026-12-17).
- Redistribution of images inside maxi/Stack Exchange ZIMs depends on each image's licence (not audited).
- Wikibooks, Wikipedia, SE sizes sum for Full bundles are large (Maths & Physics Full contains 7.4 GB Math SE); consider a cheaper "Full without se-math" if release storage or user disk is a concern.
