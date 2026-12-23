# Threat-aware routing | public reproduction guide

This companion addresses routing efficiency, disruption sensitivity and resource choices. It reuses the Fairness exhibit’s layout, family cards, controls, row filters, checkpoint cycle and recorded routing data. Neither reservation access nor mediation enters the comparisons.

## Hybrid P159 · matched paper findings

[Hybrid matched scores and route summaries](data/ga-matched.json) · SHA-256 `10bf295d40ff6feb82f58200bfaff0c661b09c701d89674ea4d20e2d2dae564f`. The display extract is not a full corrected ten-position grid. It contains no learner state, individual action sequence, run identifier or private location. The same matched scores feed the explorer and both fixed paper figures.

| P159 positions | T | Tb | Five-model settings | Paired route histories | Shared across all threats (per rule) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1–3, paper subset | 84 | 59 | 143 | 123 | 22 |
| 1–3, all validated | 129 | 146 | 275 | 235 | 50 |
| 1–5 | 227 | 264 | 491 | 423 | 90 |
| 1–8 | 261 | 303 | 564 | 496 | 90 |
| 1–10 | 287 | 333 | 620 | 552 | 90 |

The default includes every matched setting in the verified sources through the selected position. Positions 1 through 10 contribute 86, 95, 94, 107, 109, 38, 19, 16, 20 and 36 distinct matches respectively. The three-position paper subset is preserved by its original membership flag, not by truncating the five-position suite. It is contained in the 275, not additional. The later windows add 129 matched settings beyond position 5. No other setting in the 1,200-control grid enters the five-model comparison. None of these windows is a full corrected release.

The original five-position paper means remain 81.25%, 80.41%, 81.54% and 80.40% (G, EXP, CPursuit, iCPursuit with NeuralUCB). On this same population the additional iCEpochGreedyNeuralUCB comparator scores 81.96%. Through position 10 the respective means are 72.57%, 72.59%, 77.85%, 76.20% and 78.29%. Differences between windows reflect changing membership, not a learning curve.

For independent reproduction each JSON array gives allocator, replay, scale, zero-based threat (None, Stochastic, Markov, Adaptive, OnlineAdaptive), one-based position, Pursuit % Oracle, informed Pursuit % Oracle, three-position membership, and either null or two route summaries (Pursuit then informed). Each summary contains four selection percentages and four reward contributions in Oracle percentage points in P1–P4 order. Join the first five fields to the controls below. Use the same rows for every selector, with equal weight per setting. The score explorer filters by threat; RQ2 shows all matches per rule by default. Only the common-coverage option computes changes from no disruption, requiring all five rules at the same allocator, replay, scale and position.

The network follows the paper's four routes: S–B–D, S–C–D, S–B–C–D, S–C–B–D. For each trace, divide each route's selection count by the number of frames. Difference the cumulative rewards from initial zero, group each increment by that frame's chosen route and divide the sums by that setting's Oracle. Multiply both measures by 100, then average over the paired histories. Contributions sum to the mean score before rounding. Line width encodes selection share with a small minimum for visibility; motion marks direction, not timing. The network and its CSV use only settings with both route histories. All five threats now have paired histories. The three other models are scored on those same settings but are not assigned either Pursuit route history. Do not infer paths from scalar rewards.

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

RQ1 opens with five P159 NeuralUCB models. A separate ranking compares 13 native policies under Stochastic disruption. The two native epoch-greedy baselines are part of the paper's classical comparison, not extra Hybrid arms. P142 CPursuit and P143 iCPursuit must not be substituted for P159 CPursuitNeuralUCB and iCPursuitNeuralUCB. The native RQ2 option compares CPursuit, iCEpsilonGreedy, EXPNeuralUCB and EXPUCB. The adversarial mean and minimum use 54 individual scores each over Markov, Adaptive and OnlineAdaptive, not the minimum of three means. The default mean / floor pairs are 87.72 / 77.37, 86.29 / 80.98, 81.83 / 18.01 and 74.94 / 68.75 percent respectively. The configuration under each floor is one observed minimizing setting.

## Routing explorer and Hybrid controls

Use [Hybrid P159](data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz), newline-delimited JSON after decompression. Compressed SHA-256: 647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d.

From this older archive, select GNeuralUCB, EXPNeuralUCB, iCEpochGreedyNeuralUCB and Oracle only. Join the two corrected scores by allocator, replay, capacity scale, threat and run. Verify horizon = 2,000 × (run + 1). Divide each selector’s cumulative reward by its setting’s Oracle and multiply by 100 before averaging. Never substitute the historical Pursuit rows. Hybrid and external comparisons use the 3, 5, 8 and 10 checkpoints. The 3.5-second visible-section cycle respects reduced motion and pauses on manual selection.

**Which selector loses ground?** For each pair of chosen rules, intersect the two populations by allocator, replay, scale and position. For each model subtract the first score from the second, and count strictly negative changes. From Adaptive to OnlineAdaptive there are 52, 93, 95 and 98 shared settings through positions 3, 5, 8 and 10. Through position 10, iCPursuitNeuralUCB loses 2.37 pp on average and CPursuitNeuralUCB gains 2.09 pp. This analysis concerns matched settings, not within-run state transitions.

## External testbeds and replay

[Corrected external summaries](data/corrected-grids.json) SHA-256: bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c.
Use P165, P166 and P167, cumulative position limit 3/5/8/10, replay all/T/Tb, models G, EXP, CPursuit, iCPursuit and iCEpochGreedy with NeuralUCB. Index 0 gives mean attainment and index 3 contains the five threat means (none, stochastic, Markov, Adaptive, OnlineAdaptive). The Chaudhary explorer also uses the ordered per-setting rates of the same five selectors and Oracle. Reward per frame is a mean of per-setting rates; for P159 the rate is reconstructed from reward divided by horizon. The complete grids each contain 600 T and 600 Tb settings. Never add checkpoints or pool testbeds.

The external testbeds have 24 settings per threat per position (12 for each replay type). All 1,200 QuARC settings are included at ten positions with both replay types and all threats. When only threat means are displayed, their lowest value and range describe those means, not individual floors. For RQ3 each heatmap cell is one Hybrid setting. Compare scales within a replay type at one horizon; successive positions are not independent replicates.

## 07 · Recorded decisions

[Public recording](data/latest-findings.json) SHA-256: 252364771cb74391c9bb002cea5984f8a40f4b8f08bff2fec37df809932d754c.
Use native.network, native.oracleCumulativeReward and only the GNeuralUCB, EXPNeuralUCB and iCEpochGreedyNeuralUCB histories from native.models. P165, Default, Adaptive, T, scale 1, position 4. Both historical Pursuit histories have different endpoints from the corrected grid and are excluded.

[Corrected P165 snapshots](data/ga-replay.json) · SHA-256 `8e9c92b4e68c9eae81edd360e357236922daed547c41a9f05f35769b2f7844f1`. Reproduce with `python3 -B tools/export_ga_matched.py recording VERIFIED_P165_EXECUTION`. For the two corrected models extract the recorded route at each 100th frame, cumulative reward and cumulative path counts. Verify the saved learners, selector evidence, prior independent reward replay, matched input and availability digest, and the exact two endpoints against the corrected grid. No route is inferred between samples. Selecting either corrected model sets the step to 100 frames or a multiple of 100. For pairs with two full public traces single-step playback remains available. Route IDs start at zero in the data, one in the figure.

## Verification

Run `node tools/build-project-pages.mjs --check`, `node tests/verify_ga.mjs` and `python3 -B tests/verify_portfolio.py`. The numerical checks verify 620 unique keys, the 143-setting subset, all 1,104 route decompositions, gaps in coverage, and common-threat support. They compare 13 stochastic scores and four mean/minimum pairs with the paper, verify arithmetic of the fixed summaries, and reconcile 360 corrected P165 checkpoint scores against the published summaries. They also check 240 Hybrid selections, 72 external selections and all five recorded endpoints. These checks do not rerun training or revalidate private learner states.
