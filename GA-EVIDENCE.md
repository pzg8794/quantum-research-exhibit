# Threat-aware routing | public reproduction guide

This companion addresses routing efficiency, disruption sensitivity and resource choices. It reuses the Fairness exhibit’s layout, family cards, controls, row filters, checkpoint cycle and recorded routing data. Neither reservation access nor mediation enters the comparisons.

## Hybrid P159 · matched paper findings

The opening and RQ3 figure report **paper aggregates**, not a new four-selector dataset. The two-control P159 archive cannot reconstruct these comparisons. The displayed paper values are transcribed from the matched Hybrid table (RQ3a) and the OnlineAdaptive capacity figure (RQ3b). No private checkpoints, run identifiers, or unpublished individual traces are distributed.

- Opening: Fixed allocation, T ×2, 6,000 frames, five-position suite. Each bar is percent of the matched Oracle. Subtract Pursuit from informed Pursuit, both with NeuralUCB, in the same setting. In order of no disruption, Stochastic, Markov, Adaptive and OnlineAdaptive, the differences of displayed scores are 0.00, −10.04, +8.73, +0.65 and +2.19 percentage points.
- Replay figure: Thompson allocation, Tb, OnlineAdaptive. Each point averages G, EXP3, Pursuit and informed Pursuit with NeuralUCB at a single scale and horizon. Average the 10k and 12k points at each scale before rounding. Differences use the figure coordinates, not rounded display labels. Only the 10k series drops at ×1.5. These two horizons do not enter the three-position baseline.

## RQ1 and RQ2 · native policies

The three NDJSON archives below are already in the public portal. Compressed SHA-256 pins:

| Records | SHA-256 |
| --- | --- |
| [P141 · EXP](data/prepared/objects/cee1f00b7ae50976ddf36293c433a6ddfa5ad758fa1a32cce3e1edd65e3af37d.gz) | 4583f71f6f822e6d308ad61cecb7aed83eabe7aae0fa0c8ea58a4cde632fccb2 |
| [P142 · CMAB](data/prepared/objects/075dfcbeba1f03985c3457e1ea328c7bea92d177c2eaafa931c3f3efeee11f41.gz) | 264f92572d228f96f0b0714110f8702e14a11729fb438f8242ab6d33eeb47dc0 |
| [P143 · iCMAB](data/prepared/objects/36ca9b20f06468eda152f64f944378d9d53cabef780cb33f922d823f7e8bd08f.gz) | cdb21ed70679ef58b778922d87222ab627bcca48875a96a3bf0c362591d5b80e |

Filter to Default (Fixed) allocation. Match within pipeline, replay type, scale, threat and position. Average the individual percentages of the same-setting Oracle. The default window is positions 1–3 (4k, 6k, 8k). Each policy has 18 settings per threat: two replay types × three scales × three horizons. This reproduces the paper's reported values for the overlapping window, without counting shared results twice. Runs 5, 8 and 10 are exploratory longer prefixes, not independent repetitions.

RQ1 compares 13 policies under Stochastic disruption. The two native epoch-greedy baselines are part of the paper's classical comparison, not extra Hybrid arms. The adjacent Hybrid card is separate from the ranking. RQ2 compares CPursuit, iCEpsilonGreedy, EXPNeuralUCB and EXPUCB. The adversarial mean and minimum use 54 individual scores each over Markov, Adaptive and OnlineAdaptive, not the minimum of three means. The default mean / floor pairs are 87.72 / 77.37, 86.29 / 80.98, 81.83 / 18.01 and 74.94 / 68.75 percent respectively. The configuration under each floor is one observed minimizing setting.

## Routing explorer and Hybrid controls

Use [Hybrid P159](data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz), newline-delimited JSON after decompression. Compressed SHA-256: 647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d.

Select GNeuralUCB, EXPNeuralUCB and Oracle only. Group by allocator, replay, capacity scale, threat and run. Verify that horizon = 2,000 × (run + 1). Divide each selector’s reward by its own setting’s Oracle reward, then multiply by 100. The public historical Pursuit rows are not corrected results. The two-control view does not reproduce the full manuscript roster.

Expandable 15-pair example: Default, Tb, positions 1–5, scales 1, 1.5 and 2. EXP3 wins seven of fifteen under each displayed disruption. Subtract G attainment from EXP3 for each pair, then average; round only at the end. The average moves from −5.18 to +3.74 percentage points. The tile values are individual differences, not means.

## External testbeds and replay

[Corrected external summaries](data/corrected-grids.json) SHA-256: bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c.
Use P165, P166 and P167, cumulative position limit 3/5/8/10, replay all/T/Tb, models G, EXP, CPursuit and iCPursuit with NeuralUCB. Index 0 gives mean attainment and index 3 contains the five threat means (none, stochastic, Markov, Adaptive, OnlineAdaptive). The Chaudhary explorer also uses the ordered per-setting rates of the same four selectors and Oracle. Reward per frame is a mean of per-setting rates; for P159 the rate is reconstructed from reward divided by horizon. The complete grids each contain 600 T and 600 Tb settings. Never add checkpoints or pool testbeds.

The external testbeds have 24 settings per threat per position (12 for each replay type). All 1,200 QuARC settings are included at ten positions with both replay types and all threats. When only threat means are displayed, their lowest value and range describe those means, not individual floors. For RQ3 each heatmap cell is one Hybrid setting. Compare scales within a replay type at one horizon; successive positions are not independent replicates.

## 07 · Recorded decisions

[Public recording](data/latest-findings.json) SHA-256: 252364771cb74391c9bb002cea5984f8a40f4b8f08bff2fec37df809932d754c.
Use only native.network, native.oracleCumulativeReward and the GNeuralUCB and EXPNeuralUCB traces in native.models. P165, Default, Adaptive, T, scale 1, position 4. Route IDs are zero-based in the file and one-based on screen. The graph uses saved coordinates and edges. Route counts sum to the selected frame. Compare final cumulative reward divided by 10,000 with the corresponding corrected P165 rates. No path sequence is inferred from scalar summaries.

## Verification

Run `node tools/build-project-pages.mjs --check`, `node tests/verify_ga.mjs` and `python3 -B tests/verify_portfolio.py`. The numerical checks compare 13 stochastic scores and four mean/minimum pairs with the paper, verify arithmetic of the fixed summaries, and reconcile 288 corrected P165 checkpoint scores against the published summaries. They also check 240 Hybrid selections, 72 external selections and the two recorded endpoints. These checks do not rerun training or revalidate private learner states.
