# Quantum Research Exhibit

The [Research Portfolio](projects.html) connects four distinct projects. The [original evidence link](index.html#evidence) and its filters remain supported. See [portfolio build and review notes](PROJECT-PAGES.md).

The exhibit moves from the M0 reservation-access example and matched research design to within-family results, the four-view P165 explorer (section 03), and threat sensitivity. The distinct P159 comparison and both allocator × threat matrices remain expandable below section 03. See [source and reproduction details](RESEARCH-SOURCES.md); the [prior routing article](routing-20261207.html) is retained byte-for-byte.

Section 05 presents changes from baseline for M1–M3 alongside absolute replay means. Section 06 is a standalone M4 assignment explorer. [Verified M1–M4 sources](MEDIATION-SOURCES.md) support the P170 replay means, all 64 P165/P170 retrospective assignments and seven original native 10,000-decision traces. The recorded decision diagrams and Quantum Kernel studies remain separate.

```sh
python3 tests/verify_research.py
python3 tests/verify_poster.py
node tests/verify_mediation.mjs
```

Published reviewer link: **https://pzg8794.github.io/quantum-research-exhibit/** — no account or sign-in required. The finding links to the actual read-only portal. [Verification record](VALIDATION.md).

A static, source-backed research exhibit by Piter Garcia. Serve this directory with any static server for the interactive views. No install, build, account, CDN, or analytics is needed. One same-origin scientific JSON download supplies every new view; there are no worker calls, background polling, or writes. The research portal snapshot is maintained separately; this article does not replace its controllers or formulas.

The companion read-only portal snapshot exposes the captured prepared catalogue and captured comparison responses through the existing application controllers. Snapshot coverage means the captured serving results, not every raw archive, native artifact, or model state. Native artifacts remain in their original sources. Publication, browser acceptance, and the companion portal transport belong to the parent task; this article's checks do not assert those outcomes.

## Reviewer guide

The exhibit leads with current six-model P165 prepared evidence, including iCPursuit and iCEpochGreedy. Four views show routing versus route-selection Jain, threat-by-policy routing comparisons, recorded learning trajectories, and the original network with route-use counts. Allocation, replay, capacity scale, threat, metric, policy and recorded frame selections persist in shareable URLs. Tables and downloads expose the actual values. The original P6 comparison and its portal link remain in a separate historical section.

Updated 7 December 2026. New scientific exports contain 7,200 outcomes (six policies including Oracle, 1,200 fully matched conditions), plus five policy histories for one exactly reconciled 10,000-frame Adaptive case. The four original learner trajectories retain their P120 lineage within the P165 prepared comparison. Route-selection fairness is available for that native case only; it is not inferred from scalar rewards for other cases. The original 14-profile exports and companion portal snapshot are unchanged and are not live worker monitors.

## Evidence

- `data/latest-findings.json` contains the six-model prepared outcome projection, source revision/content hashes, immutable source/catalogue commits, five original route/cumulative-reward histories, eight candidate paths and original network coordinates. All native final rewards exactly equal the corresponding prepared scalar rows.
- `data/latest-outcomes.csv` contains all 7,200 outcome rows, including the same-condition Oracle denominators. Normalization is explicit: `oracleAttainment` is percent of the same saved Oracle reward, and `rewardPerFrame` divides by the recorded horizon.
- Route Jain is recomputed from counts over all eight candidate routes, including zeros. It measures route-use balance, not request-service equity or cross-threat reward balance. The fixed-policy finding retains its original scope; the new mediation section separately presents qualified retrospective M4 assignments and the recorded native combinations, without claiming a prospective joint gain.
- Full-cohort paired counts are 629/0/571 (Epoch-greedy higher/equal/lower reward than iCPursuit) and 741/0/459 (iCPursuit versus EXP3). These are dependent condition cells, not independent repeat trials.
- The original evidence below remains historical and separately source-qualified:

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
node tests/verify_latest.mjs
```

For full independent source verification, pass the private capture directory and private build receipt without copying either into this directory:

```sh
python3 tests/verify_exhibit.py --capture CAPTURE_DIRECTORY --receipt RECEIPT_FILE
```

The checker verifies source gzip/response/content hashes and byte sizes, deterministic source identity binding, every scientific value in all 14 exports, CSV round-trips, complete-coordinate matching, exact displayed means, rendered supporting rows, and article-file sanitization. It does not claim a browser, hosted portal, or publication check. Parent-owned `portal/`, `data/prepared/`, `sw.mjs`, and `portal-ready.mjs` are outside this article checker's write-set and file-privacy assurance.

`verify_latest.mjs` independently checks the new 7,200-row matching, 120 allocator/replay/scale/threat filter cohorts, exact history/scalar joins, full-frame Jain, zero-route behavior, all four rendered views and scientific-only exports. `tests/build_latest.py` reproduces both new exports from the three hash-pinned saved source products, passed as explicit CLI arguments; no source credentials or machine paths are stored here.
