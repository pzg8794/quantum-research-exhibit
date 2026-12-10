# M1–M4 mediation — scientific records and reproduction

The public exhibit follows the owner's v6 prototype: threat profiles and a P165 M4 finding, four M1–M4 strategy cards, the P170 before/after replay comparison, the P170 M4 finding, an interactive assignment plot, and a paired decision-network view. Its experiment results come from verified saved scientific records. Section 07 also includes a labeled, browser-based route-choice example.

## Download the actual scientific data

- [Mediation results](data/mediation-results.json): nine full-scope and 36 disjoint-batch M1–M3 summaries; 216 recorded cohort-efficiency cells; all 64 P165/P170 M4 assignment evaluations; the recorded native preview and endpoint metrics; source hashes.
- [Full native histories](data/mediation-histories.json): seven original 10,000-decision route and cumulative-reward traces, the Oracle reference, availability masks, and M4-v1/v2 proposals and selection reasons.
- [Original P165 outcomes](data/latest-outcomes.csv): the public 7,200-row product used to independently reconstruct all 32 P165 retrospective assignments and the plotted threat means.
- [Public implementation and checks](https://github.com/pzg8794/quantum-research-exhibit): `mediation-model.mjs`, `mediation-explorer.mjs`, and `tests/verify_mediation.mjs`.

These public exports are sufficient to inspect and recalculate the displayed comparisons without an account. Private account/storage identifiers, native checkpoint bodies, operational plans and filesystem paths are excluded. Original saved scientific sources remain unchanged.

## Three distinct evidence populations

### P170 M1–M3 saved-history replay

Three focal policies each have 1,200 matched conditions per rule. Four hash-verified original notebooks contain disjoint batches for positions 1–3, 4–5, 6–8 and 9–10. The public batch summaries preserve their reported numeric precision. The original six-row comparison table in each notebook was parsed and matched exactly to its registered source; all nine full-scope means reproduce by condition-count weighting.

M1 is native rule `2nd` (fairness-first), M2 is `1st` (performance-first), and M3 is `3rd` (blend with fallback). The mapping is explicit: their numbers are never exchanged to match display order. M1 requires a switched candidate to gain at least five route-Jain percentage points and has no two-percent reward-loss floor. M2 retains at least 98% of a positive baseline reward and strictly improves route Jain. M3 accepts a qualifying replayed switch-union blend or uses the documented higher-reward fallback; a fallback is not guaranteed to satisfy both floors.

The notebook comparison tables report route Jain and reward at finite precision. Cohort-efficiency percentages are recorded to two decimals, and their weighted means retain that source precision. These are recorded summary observations, not newly reconstructed per-condition outcomes. The exhibit does not invent finer-grained allocator/threat replay rows.

### P165 and P170 retrospective M4 assignments

Each study evaluates all 32 ways to assign Pursuit or Epoch-greedy across five threat regimes, using 1,200 saved conditions. Thirty assignments mix the policies; two retain one policy everywhere. A mixed assignment meets the joint gate only when it reaches both the strongest fixed-policy Oracle-attainment score and the strongest fixed-policy threat-reward Jain, using the source tolerance of `1e-10` percentage points.

- **P165:** 11 mixed assignments meet both targets. The source-selected assignment uses Pursuit for four threats and Epoch-greedy for Online Adaptive. It yields `78.50903196671113%` Oracle attainment, `90.87004024404025%` threat-reward Jain and `0.26548924452496614` reward/frame. All 32 assignment scores and the 15 plotted policy/threat means independently reproduce from the unchanged public P165 outcome rows.
- **P170:** one mixed assignment meets both targets. It uses Pursuit for Adaptive and Epoch-greedy for the other four threats: `57.785996393419495%` Oracle attainment, `78.37689585894009%` threat-reward Jain and `0.16395436695420854` reward/frame.

The source labels Oracle attainment as “Oracle Gap Reduction.” Here it is the mean of each condition's saved policy/Oracle percentage. Threat-reward Jain uses five mean reward/frame values. These retrospective evaluations select among completed outcomes; they do not establish that an online combined policy achieved the same gains.

### P165 recorded native M4-v1/v2

The recorded example is P165, Default, S1T, Adaptive, position 4, seed 21688: one network, one archived availability schedule and 10,000 decisions. It retains route choices that fail or remain disrupted.

The decision viewer pairs the original M0 choice with one selected M1–M4 strategy at the same decision. M1–M3 come from the saved mediation replay. M4-v1 and M4-v2 show their executed histories and recorded proposals. Playback advances both panels through up to 120 consecutive decisions from the selected starting point and loops by default.

The original learner histories retain their P120 lineage within the registered P165 comparison. Epoch-greedy and the combined M4 protocols have their separately matched source records. Source hashes retain that lineage; this registration does not create another independent experiment.

At decision 221 (zero-based frame 220), availability mask 174 marks R1, R5 and R7 disrupted. M0/M1/M3 use R1; M2 uses R6. M4-v1 receives Pursuit's R8 and Epoch's R4 proposals and applies R4 for the recorded `expected-reward-floor` reason. The separately executed v2 protocol receives its own R1/R3 proposals and applies R1 at that frame. The viewer never substitutes fixed-policy advice for the combined protocol's actual proposals.

M4-v1 ends at `71.14747219818113%` Oracle attainment and `27.20748826693393%` route Jain. The focal native-feedback v2 pair ends at `68.32627572651815%` attainment and `83.92663871797696%` route Jain. Its joint targets are `75.73334685249529%` attainment and `83.15854515921468%` route Jain, so it improves the fairness target but misses the routing target. All four source-verified v2 constituent pairs miss their joint gate in this one case. Negative results remain visible.

The 3-, 5- and 8-run assignment views use the same assignments and gate, recalculated on the first run positions of the pinned P165 and P170 rosters. The 10-run view uses the existing verified full-roster scores. `tools/build_m4_checkpoints.py` reproduces `data/m4-checkpoints.json` and checks all full-roster scores against the earlier public export.

The assignment plot's threat-reward Jain and the native trace's route-selection Jain are different measurements over different populations. Neither alone establishes request-service equity or a universal policy ranking.

### Recorded checkpoint snapshots and route-choice simulation

The saved outcome snapshot fixes P165 replay T and scale ×1 and supports attack, allocator and policy filters. The separate route-history views fix Default and Adaptive as well. At checkpoint 3, 5, 8 or 10, **Follow checkpoint** plays the original iCPursuit and Epoch-greedy routes from that position. The learning curves show cumulative reward divided by the same-condition Oracle, sampled every 100 decisions. Route Jain and R2 share average the first N positions with equal weight per position. In the policy table, the recovered M1–M3 outcomes cover positions 4–10. Their means and differences use the explicitly listed positions and the corresponding iCPursuit baseline. The first three positions have original-policy histories and grouped mediation output, with per-run mediation outcomes unqualified for this slice.

The checkpoint cards show the strongest fixed-policy mean for each native M4 objective. The executed M4 result and its matched targets are available in **Position 4 · M0–M4**. M1–M3 aggregate outcomes and offline threat assignments carry separate evidence from ordered, executed mediation traces.

The public [route checkpoint projection](data/p165-route-checkpoints.json) came from the immutable `S1T` checkpoint commit `aedc02ac05c704e26de95220e3a79677c1a7d918`. The original five results per position (Oracle and four learners) match the ordered choices and cumulative rewards in the Drive ten-run evaluator across all ten positions. The Position 4 runner matches its Drive copy byte-for-byte. The three original mediation archives from Drive match their registered SHA-256 digests. The projection was generated with `tools/build_p165_route_checkpoints.py`, cross-checking endpoint rewards against the public prepared roster and verifying each published route mapping against the saved eight-route catalog. The early runtimes use evaluator-derived original results and the saved topology context. The published JSON contains only chart values, route indices, the verified shared availability mask where available, and source digests.

The interactive illustration uses the shared mask archived at position 5 or in the separate Position 4 recording. Positions 3, 8 and 10 show the saved choices and mark the shared mask unavailable. The illustration starts at the selected recorded decision and uses the next 120 saved masks, or the remaining masks at the end of the run. The shortest rule chooses the available route with the fewest hops. The least-used rule chooses the available route selected fewest times in its own window, breaking ties by hop count. Both rules break remaining ties by route ID and count a decision with no available route as unrouted.

Playback loops by default and resets the counters at the start of each pass. The display computes mean hops over routed decisions and Jain over all eight route counters. The example uses rule-based choices under an archived schedule. The original evaluation below it supplies learned-policy reward, Oracle attainment, and native M0–M4 results.

## Integrity and provenance

`sources` in the results export records exact original bytes, SHA-256 values and immutable Git pins for the source registers, poster scientific projections, four completed notebooks, native replay/M4 artifacts and ten v2 decision shards. Important bindings include:

| Original scientific source | SHA-256 |
| --- | --- |
| Accepted family/prepared mediation source | `819940a03f706ca34af2666d33cf1040d600c63df4c3f0de51a5923a9713bb08` |
| P165 recorded M0–M3 playback | `9fbb9bd0131a7e98564930cafc84737fb1d51e7064d5a1c9ea358770d056b1c1` |
| P165 original M4-v1 | `6010cdf788a4b2ef55f6625d4ca34deebfca615aa610f67c7518b1b269a39779` |
| P165 focal M4-v2 pair | `e55ce0a31fd04e8ae74257769a046296406acda1fea3a8fbadaf815d2874c305` |

The notebook and poster source register is pinned to `cb29bc8c23434c203f53a404c0731c95f088b91d`; the retained poster scientific record is byte-equal to its object at `955a64de9a71a2582a6fc5098429528bf3dfa3ad`. Source access does not substitute for the direct numerical checks.

## Recalculate from the public export

```sh
node tests/verify_mediation.mjs
python3 tests/verify_research.py
```

The mediation check validates source bindings, weighted replay means, all 32 independent P165 assignment recomputations, both study gates, exact native routes/proposals/availability at decision 221, all seven full-history endpoint metrics, and representative recorded prefixes. The browser independently verifies the downloaded product checksum before enabling controls; full histories are fetched and checked only when requested. No operational portal or scientific worker is contacted.
