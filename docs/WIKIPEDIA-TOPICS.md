# Wikipedia by topic (Kiwix ZIM files, direct download)

Research only; no app code. Written 2026-12-18 against the live Kiwix directory listings.

**Sources (all fetched 2026-12-18):**
- Listing: https://download.kiwix.org/zim/wikipedia/ (plain HTML index; 131 `wikipedia_en*` entries).
- Related directories checked: https://download.kiwix.org/zim/other/ (wikispecies lives here), https://download.kiwix.org/zim/wikivoyage/, https://download.kiwix.org/zim/wiktionary/. `https://download.kiwix.org/zim/wikispecies/` returns **404**.
- The HTML index only shows rounded sizes (e.g. `1.7G`), so every exact byte size and SHA-256 below was read from the same file's `.meta4` (Metalink XML) at `https://download.kiwix.org/zim/<dir>/<file>.meta4` (73 files fetched: 65 Wikipedia + 4 Wikivoyage + 2 Wiktionary + 2 wikispecies). Every file name was confirmed present in the listing first.
- No `.zim` file was downloaded.

**Flavours:** `maxi` = full articles **with pictures**; `nopic` = full articles, **no pictures** (smaller); `mini` = **intro paragraphs only** (tiny). For each topic and flavour only the **newest dated build** in the listing is shown; older dated builds exist in the same directory and are omitted.

**Download URL:** every file in the tables below is `https://download.kiwix.org/zim/wikipedia/<file>` (or `/zim/other/`, `/zim/wikivoyage/`, `/zim/wiktionary/` where stated). See "Direct download notes" at the end.

## Recommended flavour rule

- Use **maxi (with pictures)** when the maxi file is **<= 1.9 GB**: still a comfortable single download, and diagrams/photos help students.
- Use **nopic** when the maxi file is **> 1.9 GB**: `football` (maxi 3.99 GB), `history` (maxi 1.99 GB), `movies` (maxi 5.30 GB).
- Prism downloads these files **directly from Kiwix** inside the app (owner decision, 2026-12-18), so they are no longer re-hosted as GitHub Release assets and are **not split into parts**. Large files (football nopic 2.83 GB, movies nopic 2.73 GB, medicine maxi 1.86 GB) simply take longer on slow connections.
- 22 of the 24 topic subsets publish both maxi and nopic; `knots` and `nollywood` publish **maxi only** (no nopic, no mini). Only 6 topics also publish a mini build (chemistry, climate-change, mathematics, medicine, physics, ray-charles).
- **Catalogue gaps (honest):** the English Wikipedia directory has **no** topic subset for animals/biology (use `molcell` for molecular & cell biology and `wikispecies` for species), religion, philosophy, business/economics, engineering, law, art, or general music. Sports exist only as separate subsets (no combined sports file). There is no "Animals & nature" Wikipedia subset.

## Recommended downloads (one per topic)

| Topic | Friendly name for students | Flavour | File (in the zim/wikipedia/ listing) | Bytes | Size | `.sha256` file exists | SHA-256 (from `.sha256`, identical to `.meta4`) |
|---|---|---|---|---:|---:|---|---|
| `astronomy` | Space & astronomy | maxi | `wikipedia_en_astronomy_maxi_2026-11.zim` | 1,295,887,319 | 1.30 GB | yes | `546e2429749f91c98cf6d1662b24531122ef0e64eccfc73f88d261692d5b7b13` |
| `chemistry` | Chemistry | maxi | `wikipedia_en_chemistry_maxi_2026-10.zim` | 383,967,742 | 384.0 MB | yes | `c197e6d3ce1bdf8838e8abbc63226bd6849a31ec81913bacb779d1d83bcc7d7b` |
| `climate-change` | Climate change | maxi | `wikipedia_en_climate-change_maxi_2026-10.zim` | 190,425,044 | 190.4 MB | yes | `882bdbf4d3d1c71362b36022b9d178cf1e3dfd105b7e2882983bd1d1d674c17e` |
| `computer` | Computers & coding | maxi | `wikipedia_en_computer_maxi_2026-09.zim` | 910,009,884 | 910.0 MB | yes | `fbaade6136c2e1d3d49b6fc74bedf1bd669ccaa344bd38aa10a9da505e523653` |
| `mathematics` | Mathematics | maxi | `wikipedia_en_mathematics_maxi_2026-09.zim` | 996,187,168 | 996.2 MB | yes | `069b5c59f508d795f223e91e875190007e5d9ac23681cf07cfb72ee6d64d5793` |
| `medicine` | Medicine & health | maxi | `wikipedia_en_medicine_maxi_2026-10.zim` | 1,864,210,320 | 1.86 GB | yes | `9a1570f2f346aa18694ee520e0483f19b7447f69e0970e2f727c53ccf0dcc7d6` |
| `molcell` | Molecular & cell biology | maxi | `wikipedia_en_molcell_maxi_2026-10.zim` | 728,293,267 | 728.3 MB | yes | `01ed7e53c6d3bcdaaf9a3be728637337d8de452d04fb75c95af8aa58b996ade4` |
| `physics` | Physics | maxi | `wikipedia_en_physics_maxi_2026-10.zim` | 911,983,158 | 912.0 MB | yes | `2751c32efda00e18093e7ff4934269fcf916b6f0c7e5f2304efa83699d25442f` |
| `geography` | Geography & countries | maxi | `wikipedia_en_geography_maxi_2026-10.zim` | 1,232,518,242 | 1.23 GB | yes | `9e662732aae7b025de940969b455d7139a96d172d74b47be149092919fdb4ef8` |
| `history` | History | nopic | `wikipedia_en_history_nopic_2026-10.zim` | 771,760,039 | 771.8 MB | yes | `4711b6d4c2d61886db10b7092a3bd88da5d963cc945eb7e7d1fa1e514c8595b8` |
| `sociology` | Sociology | maxi | `wikipedia_en_sociology_maxi_2026-10.zim` | 490,358,807 | 490.4 MB | yes | `ead5a34adcaec7bf7a129bb66f8aa8427bb7ec1a6848cb25951cb0e85f55dce3` |
| `baseball` | Baseball | maxi | `wikipedia_en_baseball_maxi_2026-09.zim` | 870,372,996 | 870.4 MB | yes | `fcf432a2623bbcebc9cf62971ecd0330eddbf2c9033f52116f6b8dde02878590` |
| `basketball` | Basketball | maxi | `wikipedia_en_basketball_maxi_2026-09.zim` | 509,617,622 | 509.6 MB | yes | `72c327a62548967525b5dd29522cd9cc06fa722e44aa96c63bbfadda47a54275` |
| `cricket` | Cricket | maxi | `wikipedia_en_cricket_maxi_2026-10.zim` | 373,261,330 | 373.3 MB | yes | `58b5c227e710fe037bef8a7c57310c1f68731a0b8b05a3c36af74d0e924ad96b` |
| `football` | Football (soccer) | nopic | `wikipedia_en_football_nopic_2026-10.zim` | 2,826,482,939 | 2.83 GB | yes | `847d660c0a7e986574619757aae32f60b2bd134020b3bc3d3f27e19277cad2fe` |
| `golf` | Golf | maxi | `wikipedia_en_golf_maxi_2026-10.zim` | 139,489,872 | 139.5 MB | yes | `7da03b8795ffed9ede268bc71a9c1dad3c61cce47a99151e6ed18a50c352d5b6` |
| `ice-hockey` | Ice hockey | maxi | `wikipedia_en_ice-hockey_maxi_2026-10.zim` | 579,198,672 | 579.2 MB | yes | `b14cec9208a4f0ff2c006d0944987dc4e0316becc4ef86532cdf25f53fb5e8df` |
| `tennis` | Tennis | maxi | `wikipedia_en_tennis_maxi_2026-10.zim` | 475,988,523 | 476.0 MB | yes | `10bffe4f27ae37eabd42a7cb8bcf22aa0271bd59c9ce4056901449b9e2854aa7` |
| `comics` | Comics & graphic novels | maxi | `wikipedia_en_comics_maxi_2026-10.zim` | 618,662,073 | 618.7 MB | yes | `ad851a4727176dffd704188307dc730752075edb2bdca4b8536ca7db3efc1986` |
| `indian-cinema` | Indian cinema (Bollywood) | maxi | `wikipedia_en_indian-cinema_maxi_2026-10.zim` | 445,209,390 | 445.2 MB | yes | `6426d9afbc1896c8a25809930a278f8e0bda265457ca561cb2b6576b5ac4ad77` |
| `movies` | Movies & film | nopic | `wikipedia_en_movies_nopic_2026-10.zim` | 2,729,933,124 | 2.73 GB | yes | `86bd1899ef8f552ed1ea325106047bb956d1c92476dd8dd8fb4d80a729eb8722` |
| `nollywood` | Nollywood (Nigerian film) | maxi | `wikipedia_en_nollywood_maxi_2026-10.zim` | 22,470,069 | 22.5 MB | yes | `faa53e0c8ef641206867ce21f0e107d4e2aa9012e3b2263f05fe9bddf4f72aa3` |
| `ray-charles` | Ray Charles (music) | maxi | `wikipedia_en_ray-charles_maxi_2026-10.zim` | 29,887,083 | 29.9 MB | yes | `a0804b170cac5215edd673559fca430e07ef2ab4c4fe73a060fd37eab1b0b95e` |
| `knots` | Knots & rope tying | maxi | `wikipedia_en_knots_maxi_2026-10.zim` | 14,093,352 | 14.1 MB | yes | `29a3ffa52a725d0ef9dd5359d27b864ec8454c61430c0bfb15fd1929f4b73390` |

**Total for all recommended topics: 24 files, 19,410,268,035 bytes = 19.41 GB (18.08 GiB).**

Same 24 topics in other flavours (for comparison, not part of the total above):

| Set | Files | Bytes | Size |
|---|---:|---:|---:|
| All 22 as **nopic** (full text, no pictures; knots and nollywood have none) | 22 | 13,140,337,228 | 13.14 GB |
| All 24 as **maxi** (with pictures; includes football 3.99 GB, movies 5.30 GB) | 24 | 24,362,616,923 | 24.36 GB |
| **Mini** for the 6 topics that publish one (chemistry, climate-change, mathematics, medicine, physics, ray-charles) | 6 | 347,545,560 | 0.35 GB |

**Recommended = 24 topics.** Smaller starting set: the 11-topic study core (astronomy, chemistry, climate-change, computer, geography, history, mathematics, medicine, molcell, physics, sociology) is 9,775,600,990 bytes = **9.78 GB**.

## All flavours available, newest build per flavour

### STEM and health

| Topic | Friendly name | Flavour | File | Bytes | Size | Recommended |
|---|---|---|---|---:|---:|---|
| `astronomy` | Space & astronomy | maxi | `wikipedia_en_astronomy_maxi_2026-11.zim` | 1,295,887,319 | 1.30 GB | **Yes (recommended)** |
| `astronomy` | Space & astronomy | nopic | `wikipedia_en_astronomy_nopic_2026-11.zim` | 584,374,674 | 584.4 MB | no |
| `chemistry` | Chemistry | maxi | `wikipedia_en_chemistry_maxi_2026-10.zim` | 383,967,742 | 384.0 MB | **Yes (recommended)** |
| `chemistry` | Chemistry | nopic | `wikipedia_en_chemistry_nopic_2026-10.zim` | 137,906,491 | 137.9 MB | no |
| `chemistry` | Chemistry | mini | `wikipedia_en_chemistry_mini_2026-10.zim` | 23,322,446 | 23.3 MB | no |
| `climate-change` | Climate change | maxi | `wikipedia_en_climate-change_maxi_2026-10.zim` | 190,425,044 | 190.4 MB | **Yes (recommended)** |
| `climate-change` | Climate change | nopic | `wikipedia_en_climate-change_nopic_2026-10.zim` | 90,260,982 | 90.3 MB | no |
| `climate-change` | Climate change | mini | `wikipedia_en_climate-change_mini_2026-10.zim` | 12,143,778 | 12.1 MB | no |
| `computer` | Computers & coding | maxi | `wikipedia_en_computer_maxi_2026-09.zim` | 910,009,884 | 910.0 MB | **Yes (recommended)** |
| `computer` | Computers & coding | nopic | `wikipedia_en_computer_nopic_2026-09.zim` | 516,701,150 | 516.7 MB | no |
| `mathematics` | Mathematics | maxi | `wikipedia_en_mathematics_maxi_2026-09.zim` | 996,187,168 | 996.2 MB | **Yes (recommended)** |
| `mathematics` | Mathematics | nopic | `wikipedia_en_mathematics_nopic_2026-09.zim` | 366,084,957 | 366.1 MB | no |
| `mathematics` | Mathematics | mini | `wikipedia_en_mathematics_mini_2026-06.zim` | 58,395,788 | 58.4 MB | no |
| `medicine` | Medicine & health | maxi | `wikipedia_en_medicine_maxi_2026-10.zim` | 1,864,210,320 | 1.86 GB | **Yes (recommended)** |
| `medicine` | Medicine & health | nopic | `wikipedia_en_medicine_nopic_2026-10.zim` | 1,047,708,415 | 1.05 GB | no |
| `medicine` | Medicine & health | mini | `wikipedia_en_medicine_mini_2026-10.zim` | 174,350,854 | 174.4 MB | no |
| `molcell` | Molecular & cell biology | maxi | `wikipedia_en_molcell_maxi_2026-10.zim` | 728,293,267 | 728.3 MB | **Yes (recommended)** |
| `molcell` | Molecular & cell biology | nopic | `wikipedia_en_molcell_nopic_2026-10.zim` | 355,469,162 | 355.5 MB | no |
| `physics` | Physics | maxi | `wikipedia_en_physics_maxi_2026-10.zim` | 911,983,158 | 912.0 MB | **Yes (recommended)** |
| `physics` | Physics | nopic | `wikipedia_en_physics_nopic_2026-10.zim` | 320,915,194 | 320.9 MB | no |
| `physics` | Physics | mini | `wikipedia_en_physics_mini_2026-10.zim` | 53,103,685 | 53.1 MB | no |

### Humanities and society

| Topic | Friendly name | Flavour | File | Bytes | Size | Recommended |
|---|---|---|---|---:|---:|---|
| `geography` | Geography & countries | maxi | `wikipedia_en_geography_maxi_2026-10.zim` | 1,232,518,242 | 1.23 GB | **Yes (recommended)** |
| `geography` | Geography & countries | nopic | `wikipedia_en_geography_nopic_2026-10.zim` | 614,929,813 | 614.9 MB | no |
| `history` | History | maxi | `wikipedia_en_history_maxi_2026-10.zim` | 1,991,294,027 | 1.99 GB | no |
| `history` | History | nopic | `wikipedia_en_history_nopic_2026-10.zim` | 771,760,039 | 771.8 MB | **Yes (recommended)** |
| `sociology` | Sociology | maxi | `wikipedia_en_sociology_maxi_2026-10.zim` | 490,358,807 | 490.4 MB | **Yes (recommended)** |
| `sociology` | Sociology | nopic | `wikipedia_en_sociology_nopic_2026-10.zim` | 250,393,386 | 250.4 MB | no |

### Sports

| Topic | Friendly name | Flavour | File | Bytes | Size | Recommended |
|---|---|---|---|---:|---:|---|
| `baseball` | Baseball | maxi | `wikipedia_en_baseball_maxi_2026-09.zim` | 870,372,996 | 870.4 MB | **Yes (recommended)** |
| `baseball` | Baseball | nopic | `wikipedia_en_baseball_nopic_2026-09.zim` | 502,328,367 | 502.3 MB | no |
| `basketball` | Basketball | maxi | `wikipedia_en_basketball_maxi_2026-09.zim` | 509,617,622 | 509.6 MB | **Yes (recommended)** |
| `basketball` | Basketball | nopic | `wikipedia_en_basketball_nopic_2026-09.zim` | 334,035,758 | 334.0 MB | no |
| `cricket` | Cricket | maxi | `wikipedia_en_cricket_maxi_2026-10.zim` | 373,261,330 | 373.3 MB | **Yes (recommended)** |
| `cricket` | Cricket | nopic | `wikipedia_en_cricket_nopic_2026-10.zim` | 264,360,564 | 264.4 MB | no |
| `football` | Football (soccer) | maxi | `wikipedia_en_football_maxi_2026-10.zim` | 3,989,071,802 | 3.99 GB | no |
| `football` | Football (soccer) | nopic | `wikipedia_en_football_nopic_2026-10.zim` | 2,826,482,939 | 2.83 GB | **Yes (recommended)** |
| `golf` | Golf | maxi | `wikipedia_en_golf_maxi_2026-10.zim` | 139,489,872 | 139.5 MB | **Yes (recommended)** |
| `golf` | Golf | nopic | `wikipedia_en_golf_nopic_2026-10.zim` | 98,838,326 | 98.8 MB | no |
| `ice-hockey` | Ice hockey | maxi | `wikipedia_en_ice-hockey_maxi_2026-10.zim` | 579,198,672 | 579.2 MB | **Yes (recommended)** |
| `ice-hockey` | Ice hockey | nopic | `wikipedia_en_ice-hockey_nopic_2026-10.zim` | 357,484,903 | 357.5 MB | no |
| `tennis` | Tennis | maxi | `wikipedia_en_tennis_maxi_2026-10.zim` | 475,988,523 | 476.0 MB | **Yes (recommended)** |
| `tennis` | Tennis | nopic | `wikipedia_en_tennis_nopic_2026-10.zim` | 414,892,223 | 414.9 MB | no |

### Film, media and music

| Topic | Friendly name | Flavour | File | Bytes | Size | Recommended |
|---|---|---|---|---:|---:|---|
| `comics` | Comics & graphic novels | maxi | `wikipedia_en_comics_maxi_2026-10.zim` | 618,662,073 | 618.7 MB | **Yes (recommended)** |
| `comics` | Comics & graphic novels | nopic | `wikipedia_en_comics_nopic_2026-10.zim` | 326,900,503 | 326.9 MB | no |
| `indian-cinema` | Indian cinema (Bollywood) | maxi | `wikipedia_en_indian-cinema_maxi_2026-10.zim` | 445,209,390 | 445.2 MB | **Yes (recommended)** |
| `indian-cinema` | Indian cinema (Bollywood) | nopic | `wikipedia_en_indian-cinema_nopic_2026-10.zim` | 200,614,320 | 200.6 MB | no |
| `movies` | Movies & film | maxi | `wikipedia_en_movies_maxi_2026-10.zim` | 5,300,159,161 | 5.30 GB | no |
| `movies` | Movies & film | nopic | `wikipedia_en_movies_nopic_2026-10.zim` | 2,729,933,124 | 2.73 GB | **Yes (recommended)** |
| `nollywood` | Nollywood (Nigerian film) | maxi | `wikipedia_en_nollywood_maxi_2026-10.zim` | 22,470,069 | 22.5 MB | **Yes (recommended)** |
| `ray-charles` | Ray Charles (music) | maxi | `wikipedia_en_ray-charles_maxi_2026-10.zim` | 29,887,083 | 29.9 MB | **Yes (recommended)** |
| `ray-charles` | Ray Charles (music) | nopic | `wikipedia_en_ray-charles_nopic_2026-10.zim` | 27,961,938 | 28.0 MB | no |
| `ray-charles` | Ray Charles (music) | mini | `wikipedia_en_ray-charles_mini_2026-10.zim` | 26,229,009 | 26.2 MB | no |

### Specialist

| Topic | Friendly name | Flavour | File | Bytes | Size | Recommended |
|---|---|---|---|---:|---:|---|
| `knots` | Knots & rope tying | maxi | `wikipedia_en_knots_maxi_2026-10.zim` | 14,093,352 | 14.1 MB | **Yes (recommended)** |

Notes on individual picks:
- `medicine`: maxi is 1.86 GB, under the 1.9 GB line, so maxi is recommended (with pictures); `nopic` is 1.05 GB if a lighter download is preferred.
- `mathematics`: maxi 1.00 GB (2026-09 build); the mini build is older (2026-06).
- `knots` publishes only a maxi build (14.1 MB); `nollywood` publishes only a maxi build (22.5 MB).
- `history`: maxi is 1.99 GB (just over the 1.9 GB line), so nopic 0.77 GB is recommended.
- `football` and `movies`: even nopic is over 1.9 GB (2.83 GB and 2.73 GB).

## Full English Wikipedia for comparison (newest of each flavour)

| File | Flavour | Bytes | Size |
|---|---|---:|---:|
| `wikipedia_en_all_maxi_2026-08.zim` | maxi (with pictures) | 127,418,087,648 | 127.42 GB |
| `wikipedia_en_all_nopic_2026-06.zim` | nopic (no pictures) | 52,690,706,555 | 52.69 GB |
| `wikipedia_en_all_mini_2026-09.zim` | mini (intros only) | 14,386,799,064 | 14.39 GB |

Also in the same `zim/wikipedia/` listing (newest builds; useful general or smaller alternatives):

| Collection | File | Bytes | Size |
|---|---|---:|---:|
| Top articles, with pictures (top maxi) | `wikipedia_en_top_maxi_2026-09.zim` | 6,991,081,681 | 6.99 GB |
| Top articles, no pictures (top nopic) | `wikipedia_en_top_nopic_2026-09.zim` | 2,745,850,723 | 2.75 GB |
| Top articles, intros only (top mini) | `wikipedia_en_top_mini_2026-09.zim` | 296,858,160 | 296.9 MB |
| Top 1 million articles, with pictures (top1m maxi) | `wikipedia_en_top1m_maxi_2026-04.zim` | 49,385,355,700 | 49.39 GB |
| Top 1 million articles, no pictures (top1m nopic) | `wikipedia_en_top1m_nopic_2026-11.zim` | 23,279,094,948 | 23.28 GB |
| Top 1 million articles, intros only (top1m mini) | `wikipedia_en_top1m_mini_2026-11.zim` | 5,217,311,577 | 5.22 GB |
| Top 100 articles, full (100 full) | `wikipedia_en_100_full_2026-11.zim` | 364,603,062 | 364.6 MB |
| Simple English, with pictures (simple maxi) | `wikipedia_en-simple_all_maxi_2026-09.zim` | 3,121,060,947 | 3.12 GB |
| Simple English, no pictures (simple nopic) | `wikipedia_en-simple_all_nopic_2026-09.zim` | 1,094,936,257 | 1.09 GB |
| Simple English, intros only (simple mini) | `wikipedia_en-simple_all_mini_2026-09.zim` | 530,482,005 | 530.5 MB |

Notes: older unprefixed `wikipedia_en_100_2026-07.zim` / `wikipedia_en_100_2026-08.zim` builds are superseded by `wikipedia_en_100_full_2026-11.zim`. For `top1m` the newest maxi is 2026-04 while nopic/mini are 2026-11 (different rebuild dates, as listed).

## Other Kiwix ZIMs (newest English file per directory)

| Directory (listing URL) | File | Flavour | Bytes | Size |
|---|---|---|---:|---:|
| other/ (wikispecies) | `wikispecies_en_all_maxi_2026-10.zim` | maxi (with pictures) | 3,547,223,112 | 3.55 GB |
| other/ (wikispecies) | `wikispecies_en_all_nopic_2026-10.zim` | nopic (no pictures) | 1,669,551,465 | 1.67 GB |
| wikivoyage/ | `wikivoyage_en_all_maxi_2026-12.zim` | maxi (all destinations) | 1,081,020,568 | 1.08 GB |
| wikivoyage/ | `wikivoyage_en_all_nopic_2026-12.zim` | nopic (all destinations) | 278,578,172 | 278.6 MB |
| wikivoyage/ | `wikivoyage_en_europe_maxi_2026-12.zim` | maxi (Europe only) | 387,686,659 | 387.7 MB |
| wikivoyage/ | `wikivoyage_en_europe_nopic_2026-12.zim` | nopic (Europe only) | 85,226,629 | 85.2 MB |
| wiktionary/ | `wiktionary_en_all_nopic_2026-11.zim` | nopic (only flavour published) | 14,847,562,421 | 14.85 GB |
| wiktionary/ | `wiktionary_en-simple_all_nopic_2026-10.zim` | nopic, Simple English (only flavour published) | 31,380,738 | 31.4 MB |

- `wikispecies` is **not** under `/zim/wikispecies/` (404); it is in `/zim/other/`. It is the best fit for animals/plants (species pages), but it is a taxonomy catalogue, not Wikipedia articles.
- English Wiktionary publishes only nopic builds; the full English one is 14.85 GB. The Simple English Wiktionary is 31.4 MB.
- Wikivoyage publishes `all` (world) and `europe` in maxi and nopic; newest is 2026-12.
- `/zim/other/` also contains other educational ZIMs (e.g. `khanacademy_en_all_2023-03.zim`, `crashcourse_en_all_2026-11.zim`, `open-textbook-library_en_all_2026-11c.zim`); their sizes were not collected for this note.

## Direct download notes (Kiwix, checked 2026-12-18)

Prism downloads ZIM files directly from Kiwix, so no re-hosting or splitting is needed. Probes used `curl.exe -sIL` (headers only) and tiny Range requests (100 bytes); no full `.zim` was downloaded.

### Redirect chain and mirror hosts

Probed with `curl -sIL` on `wikipedia_en_knots_maxi_2026-10.zim`, `wikipedia_en_movies_nopic_2026-10.zim`, `wikipedia_en_astronomy_maxi_2026-11.zim`, `wikipedia_en_football_nopic_2026-10.zim` and `wikipedia_en_chemistry_maxi_2026-10.zim`. All five followed the same two-hop chain:

1. `GET https://download.kiwix.org/zim/wikipedia/<file>` -> **`301 Moved Permanently`**, `Location: https://lb.download.kiwix.org/zim/wikipedia/<file>` (CORS headers `Access-Control-Allow-Origin: *` and `Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges` present).
2. `https://lb.download.kiwix.org/zim/wikipedia/<file>` -> **`302 Found`**, `X-MirrorBrain-Mirror: mirrors.dotsrc.org`, `Location: https://mirrors.dotsrc.org/kiwix/zim/wikipedia/<file>`. The mirror is chosen by MirrorBrain (geography/load); **all five probes from this machine picked `mirrors.dotsrc.org`, but do not hardcode it** - follow the redirect.
3. Mirror (`mirrors.dotsrc.org`) -> **`200 OK`**, `Server: nginx`, `Accept-Ranges: bytes`, `Content-Length` equal to the `.meta4` size (e.g. 14,093,352 for knots maxi; 2,729,933,124 for movies nopic).

Mirror hosts advertised in the `302` response `Link: <url>; rel=duplicate; pri=N; geo=XX` headers (same five in every probe):

| Priority | geo | Mirror host | Example Location URL |
|---|---|---|---|
| 1 | dk | `mirrors.dotsrc.org` | `https://mirrors.dotsrc.org/kiwix/zim/wikipedia/<file>` (this is the one selected in every probe) |
| 2 | nl | `ftp.nluug.nl` | `https://ftp.nluug.nl/pub/kiwix/zim/wikipedia/<file>` |
| 3 | fr | `mirror.download.kiwix.org` | `https://mirror.download.kiwix.org/zim/wikipedia/<file>` |
| 4 | us | `wi.mirror.driftle.ss` | `https://wi.mirror.driftle.ss/kiwix/zim/wikipedia/<file>` |
| 5 | us | `dumps.wikimedia.org` | `https://dumps.wikimedia.org/kiwix/zim/wikipedia/<file>` |

The `302` also carries `Link: <https://lb.download.kiwix.org/zim/wikipedia/<file>.meta4>; rel=describedby`, the same for `.torrent`, and a `Digest: SHA-256=<base64>` header matching the file hash. The `.meta4` and `.sha256` URLs answer with a `301` from `download.kiwix.org` to `lb.download.kiwix.org` just like the `.zim` (their content was fetched successfully with redirects followed; the full hop-by-hop chain for those two was not separately traced).

### Range requests (resume / retry)

- `Accept-Ranges: bytes` on the mirror `200 OK` response.
- `curl -r 0-99` via `https://download.kiwix.org/...wikipedia_en_knots_maxi_2026-10.zim` returned **`206 Partial Content`**, `Content-Range: bytes 0-99/14093352`, `Content-Length: 100`; the 100 bytes start with `5a 49 4d 04` (ZIM magic, bytes 5a 49 4d 04).
- Mid-file `curl -r 1000000000-1000000099` on `wikipedia_en_movies_nopic_2026-10.zim` returned **`206 Partial Content`**, `Content-Range: bytes 1000000000-1000000099/2729933124`, `Content-Length: 100`.
- So the tested mirror supports byte ranges at the start and middle of large files: the downloader can resume with `Range: bytes=<offset>-` and retry a failed byte range. Only the mirror `mirrors.dotsrc.org` was tested; other mirrors in the list were not probed (app should handle a mirror answering `200` with the whole file instead of `206`).

### Checksums and how to verify

- **`<url>.sha256` exists for all 24 recommended files** (fetched and checked: all 24 are HTTP 200 and match the `.meta4` hash). Format: one line, `<64-hex>  <file name>\n` (sha256sum format, about 73 bytes). Served via the same redirect chain.
- **`<url>.meta4` exists for every file** checked (all 73): Metalink XML containing `<size>N</size>`, `<hash type="sha-256">hex</hash>` (also md5, sha-1), and the mirror `<url>` list.
- Suggested app flow: (1) fetch `https://download.kiwix.org/zim/wikipedia/<file>.sha256` and parse the first 64 hex characters (fallback: `<hash type="sha-256">` from `<file>.meta4`); (2) download the `.zim` from the canonical `https://download.kiwix.org/...` URL, following redirects, using `Range: bytes=<offset>-` to resume; (3) hash the received bytes with SHA-256 and compare to the expected hash (delete and retry on mismatch); (4) also check the received byte count equals the expected size from the `.meta4` `<size>` field. Kiwix publishes new dated builds periodically, so re-fetch the `.sha256` at download time and key on the dated file name from the manifest.
- The SHA-256 column in the recommended table above was read from `<file>.sha256` on 2026-12-18 and is identical to the `.meta4` SHA-256 for every one of the 24 files.

## Unverified / caveats

- Sizes and hashes are for the exact dated file names above, checked 2026-12-18. Kiwix replaces files with newer monthly dated builds; a new date is a new file name and needs a fresh check.
- Older builds still listed (e.g. `wikipedia_en_chemistry_maxi_2026-07.zim`, `wikipedia_en_football_maxi_2026-04.zim`) are intentionally omitted because only the newest date per topic/flavour is shown.
- Licences: Wikipedia/Wiktionary/Wikivoyage/Wikispecies text is CC BY-SA (Wikipedia and most sister projects 4.0; images in maxi builds vary), as recorded in `docs/FIELD-PACKS.md`. Not re-verified per file here.
- Mirror selection, Range support and `.sha256` availability were verified on one machine/date; mirror hostnames may vary by client location.

