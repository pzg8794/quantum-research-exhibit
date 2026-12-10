# Public research exhibit — sources and reproduction

The consolidated exhibit presents recorded Routing & Fairness and Quantum Kernel experiments. It uses the supplied v6 visual design, with scientific displays bound to verified saved observations. No illustrative experiment outcomes or prototype fixture histories are included. The working portal stays separate. The earlier routing article remains byte-identical in `routing-20261207.html`.

## Prototype poster panels

[`data/poster-evidence.json`](data/poster-evidence.json) preserves the exact exhibit values and pinned source digests for the v6 poster panels. The M0 panel shows aggregate reservation counts from the submitted poster's HIGH baseline (four destinations, 1,000 requests); the paths are illustrations. The eight family cards show separate within-roster leaders and link to the prepared source for each card.

The grouped trade-off chart uses 18 matched P159 Default/Markov conditions at 4,000–8,000 frames. The two matrices have different populations: 60 Oracle-attainment conditions per cell at 4,000–22,000 frames and 18 route-Jain conditions per cell at 4,000–8,000 frames. The interactive P165 Adaptive panel retains its own scope. `tests/verify_poster.py` checks the displayed values and can compare the projection with both pinned original JSON files.

## Cumulative checkpoints

The cycle selects the first 3, 5, 8 or 10 saved run positions. Section 02 uses each family's own pinned prepared roster and averages the matched policy-to-Oracle reward percentages with equal weight per condition. The eight 10-run leaders reproduce the poster values exactly. `data/family-checkpoints.json` contains the leader, mean and condition count for each checkpoint. `tools/build_family_checkpoints.py` regenerates the projection from the eight pinned prepared files listed in the poster evidence. The pinned prepared rosters remain the source of record.

P165 cohort summaries and attack comparisons use cumulative subsets of the public P165 outcome rows. Section 03 updates its saved-outcome plots at each checkpoint, including the Learning trajectories and Inside the decisions tabs. Their cross-checkpoint plots use Default / Adaptive, T, scale ×1. Across threats uses the selected filters. Section 07 plots both reward per frame and Oracle attainment across the selected saved cohorts. Change is relative to the immediately preceding displayed checkpoint, with no previous checkpoint at 3 runs. P170 mediation uses condition-count-weighted means of the recorded batches. Section 06 recalculates the 32 retrospective assignment summaries and their fixed-policy targets for each cumulative prefix.

Section 07 uses recovered P165 ordered histories. In **Follow checkpoint**, the route maps and learning curves play the selected position; route concentration, baseline metrics and constituent targets summarize positions 1–N. The policy table labels the support for recovered M1–M3 replay outcomes. The original M0–M4 playback and matched M4 targets remain available in **Position 4 · M0–M4**. The availability-mask illustration also supports position 5. Section 07 starts looping on entry where reduced motion is disabled. Each checkpoint is a descriptive prefix of increasing horizons. [Route evidence and source verification](MEDIATION-SOURCES.md#recorded-checkpoint-snapshots-and-route-choice-simulation)

## Evidence inventory

| Study | Public scientific product | Scope |
| --- | --- | --- |
| Routing P165 | `data/latest-findings.json`, `data/latest-outcomes.csv` | 7,200 outcomes, six policies including Oracle, 1,200 matched condition cells; five saved 10,000-frame policy trajectories in one matched Adaptive case |
| Historical routing comparisons | `data/comparison-catalog.json` | 14 captured profiles and 36,885 scientific rows; different workloads, retained separately |
| P170 M1–M3 saved-history replay | `data/mediation-results.json` | Nine full-scope policy/rule means over 1,200 conditions, plus 36 disjoint-batch summaries at original notebook precision |
| P165/P170 retrospective M4 | `data/mediation-results.json` | All 32 saved assignment evaluations per study; 11/1 mixed assignments meet both fixed-policy targets |
| Recorded P165 M0–M4 | `data/mediation-histories.json` | Seven 10,000-decision native traces in one matched case, including M4-v1/v2 proposals, masks and cumulative rewards; four v2 pair summaries |
| Fixed-route quantum-kernel study K1/K2 | `data/kernel-study.json` | 768 latent configurations, three seeds, 12 observation conditions, five estimators, 14,400 held-out predictions |
| Analytic saved-route replay K3 | `data/saved-route-study.json` | Eight saved routes in one physics component; 32 sensor observations; two noise values and two repeated sensor draws |

`data/research-source-manifest.json` pins all displayed scientific exports and their original saved-source SHA-256 identities. The public kernel projections preserve every published numeric value, parent split, prediction, diagnostic and timing; they exclude local filesystem paths, storage account identifiers and operational plans. The original private scientific artifacts remain unchanged.

## Recalculate without training

```sh
python3 tests/verify_research.py
node tests/verify_latest.mjs
node tests/verify_mediation.mjs
```

The first check validates hashes, all held-out matching keys, disjoint parent splits, exact scientific projection against an optional original source, the displayed benchmark comparisons, recorded route metrics and local link targets. The existing routing checker independently validates the 7,200-row condition matching and recorded histories. Neither starts an experiment or trains a model.

Serve the repository through a static HTTP server to use browser modules. All public evidence downloads are same-origin. No credentials, analytics, live worker calls, service deployment or account access is needed.

## Scientific definitions

- **Routing performance:** saved reward per recorded frame, or percent of the same-condition saved Oracle reward. Increasing horizons are dependent condition cells, not independent repeat trials.
- **Route Jain:** `100 * sum(counts)^2 / (K * sum(count^2))`, including unused routes. Route-selection balance is distinct from request-service equity and from balance of rewards across threats.
- **Kernel MAE/RMSE:** each error is calculated directly from the selected saved held-out predictions and targets. Pooling uses all selected test parents; RMSE is the square root of the pooled mean squared error.
- **Kernel evaluation:** each of seeds 739, 740 and 741 uses 128 training, 48 validation and 80 test parent configurations. Observation derivatives retain the parent split. Hyperparameters were selected on validation data; the test parents remain held out.
- **Target:** one purification round gives `F' = F² / (F² + (1-F)²)` on each link; the simulator target is `(1 + 3 * product((4F' - 1) / 3)) / 4`. The public checker independently reconstructs all 768 targets from their retained latent fidelities.
- **Cost:** recorded local selection + fit + test inference time, averaged across the selected runs. This is not a hardware benchmark or a scaling claim.

## Verified findings and limits

At full coverage and noise σ=0.05, quantum-kernel MAE is 0.05712, analytic 0.05604, RBF 0.05704, ridge 0.06271 and the training mean 0.12013. At σ=0.10, quantum-kernel MAE is 0.08821, analytic 0.11196 and ridge 0.08776. The noiseless complete-observation analytic prediction is exact. The specified six-qubit feature map has a mask-phase collision; no quantum advantage is established.

K3's noisy 16-observation selection has MAE 0.052549238136393644 and RMSE 0.0608700677862223; the zero-noise selection has zero error. This is analytic observation sensitivity on saved routes, not native learned-kernel generalization. Repeated sensor draws are not independent networks.

The exhibit establishes no kernel-driven routing decision, prospective combined-policy joint gain, hardware speedup or request-service fairness improvement. Unqualified poster transcriptions and synthetic LAB fixtures are excluded. The [mediation source record](MEDIATION-SOURCES.md) distinguishes positive retrospective findings from the recorded native M4 joint-target misses. The read-only portal snapshot remains a separately scoped historical capture, not a live monitor and not a claim of new kernel coverage there.

## Implementation boundary

```text
Unchanged verified public routing exports
  -> existing latest-model.mjs reducers -> existing latest-explorer.mjs
     -> independent routing controls, charts, tables and downloads
Verified K1/K3 source artifacts
  -> explicit scientific-field public projection (data/*.json)
     -> kernel-explorer.mjs transient filters/errors
        -> independent kernel charts, tables and downloads
Separate portal snapshot -> its existing prepared-data controllers and Explorer
```

Source storage, analytical settings and presentation remain separate. No raw experiment preparation, persisted analysis results, provider, queue, model fitting, simulation or scientific-controller modification is introduced.
