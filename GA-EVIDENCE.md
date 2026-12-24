# Threat-aware routing | public reproduction guide

This companion addresses routing efficiency, disruption sensitivity and resource choices. It reuses the Fairness exhibit’s layout, family cards, controls, row filters, checkpoint cycle and recorded routing data. Neither reservation access nor mediation enters the comparisons.

## Hybrid P159 · matched paper findings

[Hybrid matched scores and route summaries](data/ga-matched.json) · SHA-256 `10bf295d40ff6feb82f58200bfaff0c661b09c701d89674ea4d20e2d2dae564f`. This first extract contains 620 settings. [Additional matched evidence](data/ga-extension.json) · SHA-256 `825e6ac4283c877d06bedb0ae4799252a23f2c73d3ddf627160baba93c840885`. Together these account for 952 five-model settings. [Control paths and additional pairs](data/ga-control-paths.json) · SHA-256 `0ac2a563d357a237829c3565a8179e31d1116048f12bc3c5ef35f6a5248a1397` adds 21 matches. [Recovered results and path summaries](data/ga-readbacks.json) · SHA-256 `8a37c5844c67da79b8e16f3a9ad27fd5f7ded3b86a4147f2e11742cd85d2ef2f` adds 224, bringing the historical ranking to **1,197 settings**. Three separate matched repairs complete the **1,200-setting grid**. The CSV keeps both groups distinct. The export contains no learner state, individual action sequence, run identifier or private location. The same matched scores feed the explorer and both fixed paper figures.

| P159 positions | T | Tb | Five-model settings | Five route histories | Shared across all threats (per rule) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1–3, paper subset | 84 | 59 | 143 | 123 | 22 |
| 1–3, all validated | 180 | 179 | 359 | 319 | 71 |
| 1–5 | 300 | 297 | 597 | 529 | 117 |
| 1–8 | 480 | 477 | 957 | 889 | 189 |
| 1–10 | 600 | 597 | 1,197 | 1,129 | 237 |

Positions 1 through 10 contribute 120, 119, 120, 119, 119, 120, 120, 120, 120 and 120 distinct five-model matches. The paper’s 143-setting three-position subset is preserved by membership, not by truncation. The paper’s 491-setting five-position subset is the first extract restricted to positions 1–5. Both subsets are nested in the larger explorer, not added again.

The original 491-setting means remain 81.25%, 80.41%, 81.54%, 80.40% and 81.96% (G, EXP, CPursuit, iCPursuit and iCEpochGreedy, all with NeuralUCB). With 597 settings through position 5 the corresponding means are 82.32%, 81.48%, 82.35%, 81.96% and 82.19%. Through position 10 they are 62.37%, 64.02%, 75.58%, 73.90% and 76.06%. Differences between windows reflect changing membership, not a learning curve.

### How the 1,200 settings reconcile

The last extract adds 231 saved outputs: 216 from worker archives and 15 from local storage. The 15 include a hash-matched fragment reconstruction, eight outputs verified by full reward replay without the original receipt, and six OnlineAdaptive outputs verified by both receipt and full reward replay. These outputs close 217 one-sided settings and seven missing both selectors. All 224 have histories for the five policies. No experiment was repeated.

The [six-model coverage CSV](data/ga-p159-coverage.csv) (revision `aaf282c9`) contains 600 T and 600 Tb settings. The 1,197 historical settings contain 2,182 corrected and 5,000 retained rewards. The 18 other rewards are the three separately versioned matched comparisons, each with its own Oracle. The export includes five policy percentages and an Oracle rate per key. Filter `evidence` to `full` for the historical cohort or `repairs` for the separate comparisons. Historical rankings exclude the three repairs.

The published original six-model roster (`3f1ebf63`) is not a corrected ten-position release. The separate `run-10-matched` projection (`c64a6e1b`) contains **position 10 only**, 120 settings × 6. All 720 rewards agree with the older archive to within 0.0000001 reward units. Neither product fills a missing corrected result. The published three-case repair (`4cbba83e`) is shown only with its own matched controls. The larger five-model comparison is derived from individually verified checkpoints.

| Evidence class | Settings | Use |
| --- | ---: | --- |
| Previously matched | 620 | Five-model comparisons |
| Originally active, outside the correction queue | 106 | Five-model comparisons |
| Additional recovered pairs | 226 | Five-model comparisons |
| Additional matched saved outputs | 245 | 237 previously single-selector settings and eight previously missing both selectors |
| CPursuitNeuralUCB only | 0 | No outstanding informed Pursuit counterpart |
| iCPursuitNeuralUCB only | 0 | No outstanding Pursuit counterpart |
| Versioned repairs | 3 | Separate Dynamic, Tb ×2, Adaptive comparisons at positions 2, 4 and 5, each with its own Oracle |
| Neither selector independently verified | 0 | Setting keys only; no imputation |

The backfill corrected two inactive selectors in 1,094 settings, not all 1,200. Completion records and model assignments alone do not verify reward values. The [extension exporter](tools/export_ga_extension.py) compares the 106 unflagged settings against their hash-pinned saved results, including the actual recorded modes (cmab, icmab), both reward and action histories, and terminal totals against the public reference. It does not use template mode, or substitute inactive rows. Among later positions, 399 additional verified outputs were joined with 290 previously unpaired ones. This produces 226 more pairs and 237 single-selector matches, not 689 new settings. All 237 single-selector settings now have a verified counterpart. Verify the retained score against the same key and remove its single entry before inserting the pair. The last six CPursuitNeuralUCB values came from OnlineAdaptive: Default T ×1.5 positions 6 and 7, Default Tb ×2 position 6, Dynamic T ×2 positions 6 and 7, and Dynamic Tb ×1 position 7. No value is imputed.

**Model identity.** The standalone P142 CPursuit and P143 iCPursuit records do not supply the P159 network. For each recovered pair, the recorded algorithm, job, runtime, original input, effective mode, native Pursuit decision/update counts, horizon, reward trace and endpoint must agree. The classes are CPursuitNeuralUCB (`cmab`) and iCPursuitNeuralUCB (`icmab`). Both use NeuralUCB within a route. The comparison reference EXPNeuralUCB uses EXP3 for routes and NeuralUCB within routes; the default network selection iCEpochGreedyNeuralUCB uses an epoch-specific route selector. Defaults are not claims that one method wins everywhere.

**Route reproduction.** For authorized maintainers: `python3 -B tools/export_ga_paths.py PRIVATE_CAMPAIGN VERIFIED_CAPTURE ADDITIONAL_CAPTURE` checks the first 12 pairs and 896 control summaries and then nine more pairs and their control summaries. The second capture references the archived bodies by location and verifies them against the original completion digests. For each original control use the pinned source state (or its hash-bound reconstructed source); for Epoch require the same state digest. Verify the total for G, EXP, Epoch and Oracle against the corresponding public comparison before extracting path selections and cumulative rewards. Use `route_totals` on each of the three controls; each saved summary contains the five-part key, state, source and Epoch digests and the three decompositions. Only keys and rounded decompositions are public. The new `pairs` array uses the first export's schema. The `controls` array contains the five-part key and G, EXP, Epoch path summaries in that order.

For authorized reproduction, run `python3 -B tools/export_ga_extension.py PRIVATE_CAMPAIGN PRIVATE_CAPTURE` with the pinned inventory, flags, status and jobs in the campaign, and the original states by SHA, result bodies by job, local completion proofs and verified prepared repair JSON in the capture. Compare the resulting SHA above. Repair revision `4cbba83ef33e188422645cc31029880fb2f5ade5f6d1e900de9889cba3aadadf` uses 18 outcomes, not six historical replacements. There is no averaging across repair versions.

The extension’s `original` and `recovered` arrays follow the first extract’s format. The `singles` entries use the same five key fields, then policy index (2 or 3) and % of Oracle. The `repairs` entries give position, own cumulative Oracle, then five percentages in model order. The interactive coverage CSV labels each group, has all five scores for every setting, and accounts for all 1,200 keys at the ten-position window with filters cleared.

For independent reproduction each paired row gives allocator, replay, scale, zero-based threat (None, Stochastic, Markov, Adaptive, OnlineAdaptive), one-based position, Pursuit % Oracle, informed Pursuit % Oracle, three-position membership, and either null or two route summaries (Pursuit then informed). Each summary contains four selection percentages and four reward contributions in Oracle percentage points in P1–P4 order. Join the first five fields to the controls below. Use the same rows for every selector, with equal weight per setting. The score explorer filters by threat; RQ2 shows all matches per rule by default. Only the common-coverage option computes changes from no disruption, requiring all five rules at the same allocator, replay, scale and position.

The network follows the paper's four routes: S–B–D, S–C–D, S–B–C–D, S–C–B–D. For each trace, divide each route's selection count by the number of frames. Difference the cumulative rewards from initial zero, group each increment by that frame's chosen route and divide the sums by that setting's Oracle. Multiply both measures by 100, then average over the paired histories. Contributions sum to the mean score before rounding. Line width encodes selection share with a small minimum for visibility; motion marks direction, not timing. The network and its score CSV use only settings with five route histories. The header defaults to Adaptive; choose All rules to include all 1,129 settings at ten positions. Red marks a disruption condition, not observed damage to individual links. The path gap is versus EXP3, or versus informed Epoch when EXP3 is selected. Do not infer paths from scalar rewards.

The offline [exporter](tools/export_ga_matched.py) checks both pinned private packages, excludes six separately versioned replacements, verifies each Pursuit mode (cmab or icmab), same input, source and result hashes, control and Oracle agreement and complete keys. It checks the original runner hash against the Epoch control’s state binding. For paired histories it checks both saved result bodies, selector counts, trace lengths and final reward. Only the derived numbers are needed for the public build. Reproduction by an authorized maintainer: `python3 -B tools/export_ga_matched.py EVIDENCE CAMPAIGN VERIFIED_ARCHIVES` (Python 3 with NumPy 2 and the referenced native bodies). No experiments are run.

The archived input is 72 completed native manifests with 1,060 result bodies, selected from 101 checksum-verified archive objects. The exporter pins the sorted manifest-digest list and checks each job and completion receipt. After joining 516 previously verified bodies by job ID, 1,462 are distinct. Where a verified retry supersedes an older attempt, the pinned retry takes precedence. A pair requires the same original case and input, runtime, two different intended modes, full frame and decision/update counts, and consistent terminal rewards. Only derived scores and path summaries are exported, not private archives. The 68 paper matches without paired traces remain eligible for scores only.

- Fixed-allocation example: Fixed allocation, T ×2, 6,000 frames, five-position suite. Each bar is percent of the matched Oracle. Subtract Pursuit from informed Pursuit, both with NeuralUCB, in the same setting. In order of no disruption, Stochastic, Markov, Adaptive and OnlineAdaptive, the differences of displayed scores are 0.00, −10.04, +8.73, +0.65 and +2.19 percentage points.
- Replay figure: Thompson allocation, Tb, OnlineAdaptive. Each point averages G, EXP3, Pursuit and informed Pursuit with NeuralUCB at a single scale and horizon. Average the 10k and 12k points at each scale before rounding. Differences use the figure coordinates, not rounded display labels. Only the 10k series drops at ×1.5. These two horizons do not enter the three-position baseline.

## RQ1 and RQ2 · native policies

The three NDJSON archives below are already in the public portal. Compressed SHA-256 pins:

| Records | SHA-256 |
| --- | --- |
| [P141 · EXP](data/prepared/objects/cee1f00b7ae50976ddf36293c433a6ddfa5ad758fa1a32cce3e1edd65e3af37d.gz) | 4583f71f6f822e6d308ad61cecb7aed83eabe7aae0fa0c8ea58a4cde632fccb2 |
| [P142 · CMAB](data/prepared/objects/075dfcbeba1f03985c3457e1ea328c7bea92d177c2eaafa931c3f3efeee11f41.gz) | 264f92572d228f96f0b0714110f8702e14a11729fb438f8242ab6d33eeb47dc0 |
| [P143 · iCMAB](data/prepared/objects/36ca9b20f06468eda152f64f944378d9d53cabef780cb33f922d823f7e8bd08f.gz) | cdb21ed70679ef58b778922d87222ab627bcca48875a96a3bf0c362591d5b80e |

Filter to Default (Fixed) allocation. Match within pipeline, replay type, scale, threat and position. Average the individual percentages of the same-setting Oracle. The default window is positions 1–3 (4k, 6k, 8k). Each policy has 18 settings per threat: two replay types × three scales × three horizons. This reproduces the paper's reported values for the overlapping window, without counting shared results twice. Runs 5, 8 and 10 are exploratory longer prefixes, not independent repetitions.

RQ1 opens with five P159 NeuralUCB models. P165, P166 and P167 rank their own five models at the same fixed-allocation filter. A separate ranking compares 13 native policies under Stochastic disruption. The two native epoch-greedy baselines are part of the paper's classical comparison, not extra Hybrid arms. P142 CPursuit and P143 iCPursuit must not be substituted for P159 CPursuitNeuralUCB and iCPursuitNeuralUCB. The native RQ2 option compares CPursuit, iCEpsilonGreedy, EXPNeuralUCB and EXPUCB. The adversarial mean and minimum use 54 individual scores each over Markov, Adaptive and OnlineAdaptive, not the minimum of three means. The default mean / floor pairs are 87.72 / 77.37, 86.29 / 80.98, 81.83 / 18.01 and 74.94 / 68.75 percent respectively. The configuration under each floor is one observed minimizing setting.

## Routing explorer and Hybrid controls

Use [Hybrid P159](data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz), newline-delimited JSON after decompression. Compressed SHA-256: 647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d.

From this older archive, select GNeuralUCB, EXPNeuralUCB, iCEpochGreedyNeuralUCB and Oracle only. Join the two corrected scores by allocator, replay, capacity scale, threat and run. Verify horizon = 2,000 × (run + 1). Divide each selector’s cumulative reward by its setting’s Oracle and multiply by 100 before averaging. Never substitute the historical Pursuit rows. Hybrid and external comparisons use the 3, 5, 8 and 10 checkpoints. The 3.5-second visible-section cycle respects reduced motion and pauses on manual checkpoint selection. The ten-route comparison follows section 06’s disruption, replay and position filters. Decision replay loops when visible, can be paused and begins with informed Epoch against EXP3. A reduced-motion preference disables automatic playback.

**Which selector loses ground?** For each pair of chosen rules, intersect the two populations by allocator, replay, scale and position. For each model subtract the first score from the second, and count strictly negative changes. From Adaptive to OnlineAdaptive there are 71, 117, 189 and 237 shared Hybrid settings through positions 3, 5, 8 and 10. Through position 10, iCPursuitNeuralUCB gains 5.85 pp on average and CPursuitNeuralUCB gains 7.66 pp. This analysis concerns matched settings, not within-run state transitions.

## External testbeds and replay

[Corrected external summaries](data/corrected-grids.json) SHA-256: bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c.
Use P165, P166 and P167, cumulative position limit 3/5/8/10, replay all/T/Tb, models G, EXP, CPursuit, iCPursuit and iCEpochGreedy with NeuralUCB. Index 0 gives mean attainment and index 3 contains the five threat means (none, stochastic, Markov, Adaptive, OnlineAdaptive). [QBGP and QuARC per-frame rewards](data/ga-paper-rates.json), SHA-256 `531d0af47f433043473529153ed9702b15d161ffe087ab8a798c1e3391a99bd7`, use the same six-column order as Chaudhary, including Oracle. The [grid exporter](tools/export_routing_grids.py) reads the pinned P166 CSV and P167 scalar outcomes. The build checks all 180 checkpoint means and 900 threat-specific means, separately for all, T and Tb. The explorer, RQ1 and paired shifts use the corresponding setting keys, not averages substituted for individual results. Reward per frame is a mean of per-setting rates; for P159 the rate is reconstructed from reward divided by horizon. The complete grids each contain 600 T and 600 Tb settings. Never add checkpoints or pool testbeds.

The external testbeds have 24 settings per threat per position (12 for each replay type). All 1,200 QuARC settings are included at ten positions with both replay types and all threats. When only threat means are displayed, their lowest value and range describe those means, not individual floors. For RQ3 each heatmap cell is one Hybrid setting. Compare scales within a replay type at one horizon; successive positions are not independent replicates.

### Hybrid-S · independent ten-route comparison

[Grouped means](data/ga-scale.json), SHA-256 `873cf052624c17ec7f738b6b4c795dd56525a1480f307bd39096511f03061d72`. [Exporter](tools/export_ga_scale.py): pass the published aggregate ledger and the MEDIUM and HIGH completed rosters in that order. The roster revisions start with `d71709cf9c6dc2c3` and `3443bc9142523840`; the checked routing companion revisions start with `4e99de7f` and `539043d9`. For each grid, G, EXP and Oracle match their original five-model source across all 1,200 settings. The ten-position mean percentages for G, EXP and informed Epoch equal the independently verified ledger: 3.43, 3.67, 6.53 (MEDIUM) and 2.91, 2.80, 7.84 (HIGH). Each group contains one overall vector followed by the five disruption vectors, model order G, EXP, informed Epoch. No historical Pursuit outcome is relabeled, no pending correction is used, and no LOW comparison is claimed without corresponding routing validation. These are separate populations, not evidence of a causal effect of route count alone.

## 07 · Recorded decisions

[Public recording](data/latest-findings.json) SHA-256: 252364771cb74391c9bb002cea5984f8a40f4b8f08bff2fec37df809932d754c.
Use native.network, native.oracleCumulativeReward and only the GNeuralUCB, EXPNeuralUCB and iCEpochGreedyNeuralUCB histories from native.models. P165, Default, Adaptive, T, scale 1, position 4. Both historical Pursuit histories have different endpoints from the corrected grid and are excluded.

[Corrected P165 snapshots](data/ga-replay.json) · SHA-256 `8e9c92b4e68c9eae81edd360e357236922daed547c41a9f05f35769b2f7844f1`. Reproduce with `python3 -B tools/export_ga_matched.py recording VERIFIED_P165_EXECUTION`. For the two corrected models extract the recorded route at each 100th frame, cumulative reward and cumulative path counts. Verify the saved learners, selector evidence, prior independent reward replay, matched input and availability digest, and the exact two endpoints against the corrected grid. No route is inferred between samples. Selecting either corrected model sets the step to 100 frames or a multiple of 100. For pairs with two full public traces single-step playback remains available. Route IDs start at zero in the data, one in the figure.

## Verification

Run `node tools/build-project-pages.mjs --check`, `node tests/verify_ga.mjs` and `python3 -B tests/verify_portfolio.py`. The numerical checks verify the disjoint partition of all 1,200 keys, 1,197 historical and three separately versioned comparisons, the 143-setting subset, all 5,645 route decompositions, complete policy coverage, and common-threat support. They compare 13 stochastic scores and four mean/minimum pairs with the paper, verify arithmetic of the fixed summaries, and reconcile 360 corrected P165 checkpoint scores against the published summaries. They also check 240 Hybrid selections, 72 external selections and all five recorded endpoints. These checks do not rerun training or revalidate private learner states.
