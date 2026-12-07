# Quantum Research Exhibit

Published reviewer link: **https://pzg8794.github.io/quantum-research-exhibit/** — no account or sign-in required. The finding links to the actual read-only portal. [Verification record](VALIDATION.md).

A static, source-backed research article by Piter Garcia. Open `index.html` directly, or serve this directory with any static server. No install, build, account, CDN, or analytics is needed. The research portal snapshot is maintained separately; this article does not replace its controllers or formulas.

The companion read-only portal snapshot exposes the captured prepared catalogue and captured comparison responses through the existing application controllers. Snapshot coverage means the captured serving results, not every raw archive, native artifact, or model state. Native artifacts remain in their original sources. Publication, browser acceptance, and the companion portal transport belong to the parent task; this article's checks do not assert those outcomes.

## Reviewer guide

The exhibit introduces the research question and Piter Garcia's experiment-pipeline and portal contribution, then leads readers through the measured result, its matched conditions, and its scientific exports. The main portal link opens the same source-bound, read-only prepared selection. The article's allocator filter retains its selection in the URL, including after refresh or sharing; downloads always contain the full supporting evidence.

Presentation updated 7 December 2026. The original finding, numeric exports, comparison catalogue, and companion portal snapshot are preserved. This presentation revision does not update the snapshot's scientific coverage or claim that it reflects live pipeline progress.

## Evidence

- The selected Hybrid P6 finding contains 120 original scientific profile rows: exact `onlineadaptive` threat/environment, two named models, two allocators, and 30 matched condition cells per model/allocator.
- These are increasing-horizon condition cells, not independent repeat trials. The article reports only descriptive means and their signed differences.
- Full-coordinate model pairs match within each allocator, not across allocators. Default T includes source capacities 12,000 and 22,000; Dynamic T uses 12,000. Both Tb slices use 4,000. The contrast does not isolate an allocator effect. This limit is prominent in the article and machine-readable in `crossAllocatorContext`.
- `data/comparisons/` contains CSV and JSON scientific-only exports of all 14 captured comparison profiles; `data/comparison-catalog.json` lists exact counts and files.
- `data/finding.json` includes the selected rows, every matched pair, full matching coordinates, and the means. `data/finding.csv` contains all 120 selected rows regardless of the table filter.
- Scientific numeric values, zeros, and nulls are preserved. CSV represents null as `null`. Source/storage IDs are replaced by domain-separated SHA-256 public row IDs. Private receipts retain original source bindings and content verification; they are intentionally outside this directory.
- Export fields: `allocator`, `baseFrames`, `capacity`, `captures`, `environment`, `frameStep`, `horizon`, `mode`, `model`, `position`, `rewardPerFrame`, `scale`, `scheduleSize`, `threat`, and pseudonymous `rowId`.
- Different families can use different reward definitions, capacities, schedule sizes, and historical mixtures. These exports are not a pooled cross-family ranking. A source-labelled “run” is not an independence guarantee.

## Verification

Run the standalone standard-library checker:

```sh
python3 tests/verify_exhibit.py
```

Check the reviewer navigation and allocator-selection behavior:

```sh
node tests/verify_presentation.mjs
```

For full independent source verification, pass the private capture directory and private build receipt without copying either into this directory:

```sh
python3 tests/verify_exhibit.py --capture CAPTURE_DIRECTORY --receipt RECEIPT_FILE
```

The checker verifies source gzip/response/content hashes and byte sizes, deterministic source identity binding, every scientific value in all 14 exports, CSV round-trips, complete-coordinate matching, exact displayed means, rendered supporting rows, and article-file sanitization. It does not claim a browser, hosted portal, or publication check. Parent-owned `portal/`, `data/prepared/`, `sw.mjs`, and `portal-ready.mjs` are outside this article checker's write-set and file-privacy assurance.
