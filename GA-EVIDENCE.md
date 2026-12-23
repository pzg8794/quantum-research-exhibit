# Threat-aware routing | public reproduction guide

The page uses the research exhibit's shared design and checkpoint controls. The comparisons below measure reward. They do not use service access, mediation, or policy mixtures.

## 01–03 · Matched comparisons

Use [Hybrid P159](data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz), newline-delimited JSON after decompression. Compressed SHA-256: 647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d.

Select GNeuralUCB, EXPNeuralUCB and Oracle only. Group by allocator, replay, capacity scale, threat and run. Verify that horizon = 2,000 × (run + 1). Divide each selector’s reward by its own setting’s Oracle reward, then multiply by 100. The public historical Pursuit rows are not corrected results. The two-control view does not reproduce the full manuscript roster.

Opening: Default, Tb, positions 1–5, scales 1, 1.5 and 2. EXP3 wins seven of fifteen under each displayed disruption. Subtract G attainment from EXP3 for each pair, then average; round only at the end. The average moves from −5.18 to +3.74 percentage points. The tile values are individual differences, not means.

## 04–06 · Threats, allocation and replay

[Corrected external summaries](data/corrected-grids.json) SHA-256: bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c.
Use P165, P166 and P167, cumulative position limit 3/5/8/10, replay all/T/Tb, models G, EXP, CPursuit and iCPursuit with NeuralUCB. Index 0 gives mean attainment and index 3 contains the five threat means (none, stochastic, Markov, Adaptive, OnlineAdaptive). Ignore all other fields for these displays. The complete grids each contain 600 T and 600 Tb settings. Never add checkpoints or pool testbeds.

For RQ1 and RQ2 each threat has 24 matched settings per position. The floor is the minimum of the five means; the range is maximum minus minimum. Neither is a confidence interval. For RQ3 each heatmap cell is one Hybrid setting. Compare scales within a replay type at one horizon; successive positions are not independent replicates.

## 07 · Recorded decisions

[Public recording](data/latest-findings.json) SHA-256: 252364771cb74391c9bb002cea5984f8a40f4b8f08bff2fec37df809932d754c.
Use only native.network, native.oracleCumulativeReward and the GNeuralUCB and EXPNeuralUCB traces in native.models. P165, Default, Adaptive, T, scale 1, position 4. Route IDs are zero-based in the file and one-based on screen. The graph uses saved coordinates and edges. Route counts sum to the selected frame. Compare final cumulative reward divided by 10,000 with the corresponding corrected P165 rates. No path sequence is inferred from scalar summaries.
