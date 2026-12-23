# Research Portfolio V1

The [portfolio overview](projects.html) introduces four related studies without pooling their evidence. The [original combined exhibit](index.html#evidence), its anchors, and its selection parameters remain available.

| Exhibit | Public evidence boundary |
| --- | --- |
| [Threat-Aware Adaptive Quantum-Network Routing](threat-aware-routing.html) | P141–143 native policy comparisons, P159 four-way matched explorer (143 and 491 settings), paired network summaries and a separate extended G/EXP/Oracle comparison; corrected four-policy comparisons on P165, P166 and P167, 1,200 settings each. No historical Pursuit, private records or mediation results. |
| [Fairness-Aware Adaptive Routing](routing.html) | Existing public P165 and P159 evidence, P170 replay, M4 assignments and recorded native decisions. Reservation access, route-selection Jain and threat-reward Jain remain separate. |
| [End-to-End Entanglement Fidelity Estimation With a Quantum Kernel](quantum-kernel.html) | Existing controlled held-out estimates and distinct saved-route analytic sensitivity. No demonstrated quantum advantage, routing gain, or hardware speedup. |
| [Bioinformatics and Equitable Clinical Decision Support](bioinformatics.html) | Future questions and validation considerations only. No approved study, patient data, clinical results, or changes to current quantum research scope. |

## Build and verify

```sh
node tools/build-project-pages.mjs
node tools/build-project-pages.mjs --check
python3 -B tests/verify_portfolio.py
python3 -B tests/verify_research.py
python3 -B tests/verify_poster.py
node tests/verify_ga.mjs
node tests/verify_latest.mjs
node tests/verify_mediation.mjs
node tests/verify_presentation.mjs
python3 -B tests/verify_exhibit.py
```

The [GA routing exhibit](GA-EVIDENCE.md) derives its page structure from the Fairness template. Its eight sections use routing-only summaries, matched policy comparisons and the recorded G/EXP3 trace. Hybrid cycles between the matched three- and five-position suites. The linked route view uses only paired histories. Native rankings and the Chaudhary explorer use the full 3/5/8/10 cycle. The extended Hybrid control comparison and ten-position external comparisons have separate controls.

The static generator owns the common shell; page modules own each exhibit’s content. The fairness page reuses the original article’s scientific markup and renderers. The kernel page uses the existing held-out and analytic replay renderer and same-origin source exports. The prototype’s static result transcriptions do not generate measurements. Data, source manifests and the historical portal snapshot are not rebuilt by this command.

Serve the project with a static HTTP server. Verify the five page URLs, keyboard navigation, narrow and desktop layouts, source downloads, filter persistence, both M4 populations, and the original application link before promoting.

The pre-portfolio release is `104c4a9fe522766510de6f1102dc557b344e7329`. Preview acceptance is not authorization to deploy. Use the existing GitHub Pages workflow only after the owner approves; preserve the prior release as the rollback point.
