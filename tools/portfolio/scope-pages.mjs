import {routingFindings} from './routing-findings.mjs';

export function buildScopePages() {
  return [
    {
      name: 'threat-aware-routing.html',
      title: 'Threat-Aware Adaptive Quantum-Network Routing',
      description: 'Compare threat-aware routing decisions on Hybrid, Chaudhary, QBGP and QuARC across five disruption regimes and two replay types.',
      kind: 'threat-aware-routing',
      sections: [
        ['#questions', 'Research Questions'],
        ['#findings', 'Hybrid · P159'],
        ['#cross-testbeds', 'External testbeds'],
        ['#approach', 'Research Approach'],
        ['#sources', 'Evidence & Sources'],
      ],
      styles: ['ga-results.css?v=4'],
      scripts: ['ga-explorer.mjs?v=4'],
      theme: 'evidence',
      body: `<div style="--accent:#2863a5;--tint:#e9eff6">
<section class="hero"><div class="wrap"><div class="hero-copy"><p class="eyebrow">Graduate Assistant Research / Quantum Networks</p><h1>Threat-Aware<br>Adaptive Routing<br><span>for Quantum Networks.</span></h1>
<p class="lead">Which routing policy loses ground when disruption responds to route use? Explore how the answer changes with the allocator, replay capacity and experiment horizon.</p>
<div class="identity"><strong>Piter Garcia</strong><span>Rochester Institute of Technology</span></div><div class="hero-actions"><a class="btn primary" href="#findings">Explore Hybrid ↓</a><a class="btn" href="#questions">Understand the design</a></div></div>
<div class="hero-visual hero-scenario"><h3>Hybrid · P159</h3><p class="scenario-intro">Same network, same allocator, different disruption rules. Compare the reward of two route selectors relative to the Oracle.</p>
<div class="scenario-summary"><div><b>15</b><span>settings per threat</span></div><div><b>3</b><span>capacity scales</span></div><div><b>4k–12k</b><span>frames</span></div></div>
<p class="scenario-baseline-label">Adaptive · Default allocator · Tb replay</p><div class="scenario-baseline"><div><span>G</span><b>89.58%</b><small>NeuralUCB</small></div><div><span>EXP3</span><b>84.40%</b><small>NeuralUCB</small></div><div><span>EXP3 − G</span><b>−5.18 <small>pp</small></b><small>G leads</small></div></div>
<p class="scenario-baseline-label">OnlineAdaptive · Default allocator · Tb replay</p><div class="scenario-baseline"><div><span>G</span><b>88.74%</b><small>NeuralUCB</small></div><div><span>EXP3</span><b>92.48%</b><small>NeuralUCB</small></div><div><span>EXP3 − G</span><b>+3.74 <small>pp</small></b><small>EXP3 leads</small></div></div>
<div class="scenario-detail"><div><p class="scenario-subtitle">Candidate paths · schematic</p>
<svg class="scenario-network" viewBox="0 0 400 132" role="img" aria-label="Conceptual disrupted network and selected route" xmlns="http://www.w3.org/2000/svg">
<line x1="30" y1="66" x2="124" y2="27" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="30" y1="66" x2="124" y2="66" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="30" y1="66" x2="124" y2="105" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="124" y1="27" x2="240" y2="27" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="124" y1="27" x2="240" y2="66" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="124" y1="66" x2="240" y2="27" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="124" y1="66" x2="240" y2="66" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="124" y1="66" x2="240" y2="105" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="124" y1="105" x2="240" y2="66" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="124" y1="105" x2="240" y2="105" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="240" y1="27" x2="350" y2="66" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="240" y1="66" x2="350" y2="66" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="240" y1="105" x2="350" y2="66" stroke="#9bb0bd" stroke-width="1.3" stroke-linecap="round"/>
<line x1="30" y1="66" x2="124" y2="27" stroke="#a5caec" stroke-width="3" stroke-linecap="round"/>
<line x1="124" y1="27" x2="240" y2="27" stroke="#a5caec" stroke-width="3" stroke-linecap="round"/>
<line x1="240" y1="27" x2="350" y2="66" stroke="#a5caec" stroke-width="3" stroke-linecap="round"/>
<line x1="124" y1="66" x2="240" y2="66" stroke="#ffb0aa" stroke-width="3" stroke-linecap="round" stroke-dasharray="5 4"/>
<text x="181" y="57" text-anchor="middle" fill="#ffb0aa" font-size="10">Disrupted</text>
<circle cx="30" cy="66" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="30" y="70" text-anchor="middle" fill="#172c46" font-weight="750">S</text>
<circle cx="124" cy="27" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="124" y="31" text-anchor="middle" fill="#172c46" font-weight="750">1</text>
<circle cx="124" cy="66" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="124" y="70" text-anchor="middle" fill="#172c46" font-weight="750">2</text>
<circle cx="124" cy="105" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="124" y="109" text-anchor="middle" fill="#172c46" font-weight="750">3</text>
<circle cx="240" cy="27" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="240" y="31" text-anchor="middle" fill="#172c46" font-weight="750">A</text>
<circle cx="240" cy="66" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="240" y="70" text-anchor="middle" fill="#172c46" font-weight="750">B</text>
<circle cx="240" cy="105" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="240" y="109" text-anchor="middle" fill="#172c46" font-weight="750">C</text>
<circle cx="350" cy="66" r="12" fill="#fff" stroke="#60798d" stroke-width="1.5"/>
<text x="350" y="70" text-anchor="middle" fill="#172c46" font-weight="750">D</text>
</svg></div><div><p class="scenario-subtitle">One decision at a time</p><p class="scenario-caption">Select a path, allocate qubits and observe the resulting reward. The next decision can affect which route faces disruption.</p></div></div></div>
<div class="hero-band"><div class="hero-interpretation"><h3>The ordering reverses under a different threat</h3><p>EXP3 trails by <strong>5.18 percentage points</strong> under Adaptive but leads by <strong>3.74 points</strong> under OnlineAdaptive. The change in the gap is 8.91 points before rounding.</p></div>
<p class="band-note">The example holds replay type, allocator and horizon positions fixed. The diagram illustrates the decision problem, not a recorded route. <a href="#sources">Check the calculations →</a></p></div></div>
</section><div class="strip"><div class="wrap"><div class="strip-title"><h3>Route selectors</h3><span>Shared within-route learner · NeuralUCB</span></div>
<div class="mediation-strip">
<a class="mediation-tile m1" href="#findings"><span class="med-code">G</span><div><b>Upper confidence</b><small>Hybrid and external grids</small></div></a>
<a class="mediation-tile m2" href="#findings"><span class="med-code">EXP</span><div><b>EXP3</b><small>Hybrid and external grids</small></div></a>
<a class="mediation-tile m3" href="#cross-testbeds"><span class="med-code">CP</span><div><b>Pursuit</b><small>Corrected external grids</small></div></a>
<a class="mediation-tile m4" href="#cross-testbeds"><span class="med-code">iCP</span><div><b>Informed Pursuit</b><small>Corrected external grids</small></div></a></div>
<div class="strip-scope"><b>Matched evaluation</b><span>Per complete testbed</span></div><div class="scope-strip">
<div class="stat"><strong>1,200</strong><b>Settings</b><span>600 T · 600 Tb</span></div><div class="stat"><strong>4</strong><b>Allocators</b><span>Three capacity scales each</span></div><div class="stat"><strong>5</strong><b>Threat regimes</b><span>Including no disruption</span></div><div class="stat"><strong>10</strong><b>Horizon positions</b><span>4,000 to 22,000 frames</span></div></div></div></div>
<section class="section" id="questions" style="--section-color:#2863a5"><div class="wrap"><div class="section-head"><div><p class="eyebrow section-num" data-num="01">Research Questions</p><h2>Three Complementary<br>Routing Questions</h2></div><p>The framework compares routing decisions under matched conditions rather than proposing a new policy.</p></div><div class="grid3">
<article class="card"><p class="eyebrow">RQ1 · Policy</p><h3>Policy Performance</h3><p>How do classical and context-aware bandit policies perform in stochastic quantum-network conditions?</p></article>
<article class="card"><p class="eyebrow">RQ2 · Threats</p><h3>Threat Progression</h3><p>How does performance change as disruptions become structured, adaptive or adversarial?</p></article>
<article class="card"><p class="eyebrow">RQ3 · Interactions</p><h3>Policy, Allocator and Capacity</h3><p>How do routing policy, resource-allocation strategy and replay-capacity semantics interact with efficiency and stability?</p></article></div></div>
</section>
${routingFindings()}
<section class="section" id="approach" style="--section-color:#117e79"><div class="wrap"><div class="section-head"><div><p class="eyebrow section-num" data-num="04">Research Approach</p><h2>From Network Context<br>to Adaptive Decisions</h2></div><p>The policy selects a path, the allocator assigns qubits, and the observed reward informs the next decision.</p></div><div class="grid2">
<article class="card"><h3>Decision and Evaluation Pipeline</h3><div class="roadmap-list"><div class="roadmap-item"><b>01</b><div><h4>Network State and Context</h4><p>Define routes, resource constraints and the observed environment.</p></div></div><div class="roadmap-item"><b>02</b><div><h4>Policy and Allocator</h4><p>Choose an action and allocate resources using the declared strategy.</p></div></div><div class="roadmap-item"><b>03</b><div><h4>Observe and Adapt</h4><p>Record outcomes and update the decision process.</p></div></div><div class="roadmap-item"><b>04</b><div><h4>Matched Comparisons</h4><p>Compare performance across explicitly matched evaluation settings.</p></div></div></div></article>
<article class="card"><h3>Why match the replay setting?</h3><p>A longer experiment can also change how much experience a learner retains. T scales capacity with the current horizon. Tb uses the base horizon. Holding the scale fixed does not make these two memory budgets equivalent.</p><div class="callout"><strong>Check the breakdown.</strong> Compare T and Tb separately under each threat. A pooled mean gives each setting equal weight, not each frame.</div></article></div></div>
</section>
<section class="section" id="sources"><div class="wrap"><div class="section-head"><div><p class="eyebrow section-num" data-num="05">Reproducibility</p><h2>Evidence and calculations</h2></div><p>Use the CSV links inside each explorer to reproduce the active selection. The opening comparison always uses Hybrid, Default, Tb, all scales and positions 1–5.</p></div><div class="grid3">
<article class="card"><h3>1 · Match settings</h3><p>In the <a href="data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz">Hybrid archive (gzip)</a>, group GNeuralUCB, EXPNeuralUCB and Oracle by allocator, threat, replay, scale and position. Verify the same frame count in each group.</p></article>
<article class="card"><h3>2 · Normalize reward</h3><p>Calculate 100 × cumulative reward ÷ matched Oracle reward for each policy. Average those percentages, not the raw totals. Subtract G from EXP3 before rounding to obtain the signed gap.</p></article>
<article class="card"><h3>3 · Check other networks</h3><p>In the <a href="data/corrected-grids.json">corrected grids (JSON)</a>, select 165, 166 or 167, then a position cutoff and replay type. Under models, index 0 is mean attainment and index 3 gives the five threat means in table order.</p></article></div></div>
</section>
</div>`,
    },
    {
      name: 'bioinformatics.html',
      title: 'Bioinformatics and Equitable Clinical Decision Support',
      description: 'Future research questions about information quality, predictive reliability, and equity in bioinformatics and clinical AI.',
      kind: 'bioinformatics',
      sections: [
        ['#direction', 'Proposed Research Direction'],
        ['#validation', 'Research Design'],
        ['#program', 'Connection to the Program'],
      ],
      scripts: [],
      theme: 'portfolio',
      body: `<div style="--accent:#7b6b31;--tint:#f5f0df">
<section class="hero"><div class="wrap"><div class="hero-copy"><p class="eyebrow">Future Research Line / Bioinformatics · Clinical AI</p><h1>Bioinformatics &amp;<br><span>Equitable Clinical<br>Decision Support.</span></h1><p class="lead">How can we evaluate computational models under incomplete or uncertain biological information while accounting for disparities in the populations and outcomes they represent?</p><div class="identity"><strong>Piter Garcia</strong><span>Rochester Institute of Technology</span></div><div class="actions"><a class="btn primary" href="#direction">Explore the future direction ↓</a><a class="btn" href="projects.html">See the research program</a></div></div><div class="hero-visual"><p class="eyebrow">Future domain · proposed framework</p><h3>Information Quality and Unequal Outcomes</h3><p>Biological and clinical data can differ in completeness, measurement quality and representation. Future research must evaluate those conditions and their implications in the actual domain.</p>
<svg class="visual-svg" viewBox="0 0 400 132" role="img" aria-label="Planned biological data to predictive model to equity evaluation workflow" xmlns="http://www.w3.org/2000/svg">
<rect x="10" y="35" width="105" height="55" rx="8" fill="#fff" stroke="#99884b"/>
<text x="62" y="55" text-anchor="middle" fill="#685b2d" font-weight="750">Biological</text>
<text x="62" y="73" text-anchor="middle" fill="#685b2d">data</text>
<line x1="115" y1="62" x2="146" y2="62" stroke="#99884b" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 4"/>
<rect x="146" y="35" width="110" height="55" rx="8" fill="#fff" stroke="#99884b"/>
<text x="201" y="55" text-anchor="middle" fill="#685b2d" font-weight="750">Predictive</text>
<text x="201" y="73" text-anchor="middle" fill="#685b2d">models</text>
<line x1="256" y1="62" x2="284" y2="62" stroke="#99884b" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 4"/>
<rect x="284" y="35" width="105" height="55" rx="8" fill="#fff" stroke="#99884b"/>
<text x="336" y="55" text-anchor="middle" fill="#685b2d" font-weight="750">Equity</text>
<text x="336" y="73" text-anchor="middle" fill="#685b2d">evaluation</text>
<text x="200" y="111" text-anchor="middle" fill="#d8e0c3">Planned research workflow</text>
</svg><div class="steps dark-steps"><div class="step"><span>01</span><b>Qualify data</b><p>Representations and missingness.</p></div><div class="step"><span>02</span><b>Evaluate models</b><p>Matched validation.</p></div><div class="step"><span>03</span><b>Measure equity</b><p>Appropriate group outcomes.</p></div></div><p class="caption">Conceptual future workflow · no patient, molecular or diagnostic measurements are shown.</p></div><div class="hero-band"><h3>Shared principles, separate scientific validation.</h3><p>This future research line extends the questions of uncertainty, robustness and fairness to a new domain. It requires its own qualified data, scientifically appropriate endpoints and validation before any claim about clinical outcomes.</p></div></div>
</section><div class="strip"><div class="wrap"><div class="stat"><strong>Data</strong><b>Biological information</b><small>Future source qualification</small></div><div class="stat"><strong>Models</strong><b>Predictive methods</b><small>To be selected for the task</small></div><div class="stat"><strong>Equity</strong><b>Group-aware evaluation</b><small>Define appropriate denominators</small></div><div class="stat"><strong>Validation</strong><b>Domain-specific evidence</b><small>No clinical results claimed</small></div></div></div>
<section class="section" id="direction" style="--section-color:#7b6b31"><div class="wrap"><div class="section-head"><div><p class="eyebrow"><span class="num">01</span>Proposed Research Direction</p><h2>From Biological Data<br>to Trustworthy Decisions</h2></div><p>These are possible questions for future work, not an approved clinical study or protocol.</p></div><div class="grid3">
<article class="card"><p class="eyebrow">RQ direction 01</p><h3>Information Quality</h3><p>How do missing or uncertain biological measurements affect predictive reliability?</p></article>
<article class="card"><p class="eyebrow">RQ direction 02</p><h3>Performance and Representation</h3><p>Do model errors vary across relevant populations or data conditions?</p></article>
<article class="card"><p class="eyebrow">RQ direction 03</p><h3>Equity-Aware Evaluation</h3><p>Can evaluation and decision criteria reveal disparities that aggregate measures conceal?</p></article></div></div>
</section>
<section class="section" id="validation" style="--section-color:#117e79"><div class="wrap"><div class="section-head"><div><p class="eyebrow"><span class="num">02</span>Research Design</p><h2>Qualify Before Comparing</h2></div><p>No clinical datasets, patient records, diagnoses, measurements or outcomes are presented.</p></div><div class="grid2">
<article class="card"><h3>Proposed Development Path</h3><div class="roadmap-list"><div class="roadmap-item"><b>01</b><div><h4>Define the biological or clinical task</h4><p>Establish the prediction target, population and intended context.</p></div></div><div class="roadmap-item"><b>02</b><div><h4>Qualify data and governance</h4><p>Confirm lineage, authorization, missingness, representation and privacy.</p></div></div><div class="roadmap-item"><b>03</b><div><h4>Design matched evaluation</h4><p>Define independent partitions, baselines, errors and relevant subgroup measures.</p></div></div><div class="roadmap-item"><b>04</b><div><h4>Validate and interpret</h4><p>Assess limitations and external applicability before making domain claims.</p></div></div></div></article>
<article class="card"><h3>Evidence to Be Established</h3><p>Dataset selection, biological and clinical definitions, measured outcomes and appropriate comparators remain future work.</p><div class="callout"><strong>No transfer claim:</strong> route-selection Jain, reservation access and simulator fidelity are not clinical outcome measures. They inform the broader evaluation philosophy only.</div><p class="small-section">This page can evolve into an evidence exhibit when its separate study has qualified results and the appropriate privacy and publication review.</p></article></div></div>
</section>
<section class="section" id="program" style="--section-color:#7855a0"><div class="wrap"><div class="section-head"><div><p class="eyebrow"><span class="num">03</span>Connection to the Program</p><h2>The Same Questions,<br>Different Evidence</h2></div><p>Adaptive decisions, information quality and equitable outcomes are common concerns. Scientific validation remains specific to the biological or clinical task.</p></div><div class="grid2">
<article class="card"><h3>Quantum Research</h3><p>Current primary research studies routing, mediation and simulator fidelity estimation. Its evidence remains in the quantum domain.</p><a class="btn" href="routing.html">See current quantum evidence →</a></article>
<article class="card"><h3>Clinical Research</h3><p>Any future validation would need its own data, target population, outcomes and fairness measures. No clinical study is reported here.</p><a class="btn" href="projects.html">Return to research portfolio</a></article></div></div>
</section>
</div>`,
    },
  ];
}
