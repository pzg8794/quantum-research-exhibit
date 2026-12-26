import {buildRoutingPaper} from './routing-paper.mjs';

export function buildScopePages(source) {
  return [
    buildRoutingPaper(source),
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
<section class="hero"><div class="wrap"><div class="hero-copy"><p class="eyebrow">Future Research Line / Bioinformatics · Clinical AI</p><h1>Bioinformatics &amp;<br><span>Equitable Clinical<br>Decision Support.</span></h1><p class="lead">If a clinic can follow up with only a fraction of its patients, whose needs might a model overlook when records arrive late?</p><div class="identity"><strong>Piter Garcia</strong><span>Rochester Institute of Technology</span></div><div class="actions"><a class="btn primary" href="#direction">Explore the future direction ↓</a><a class="btn" href="projects.html">See the research program</a></div></div><div class="hero-visual"><p class="eyebrow">Future domain · proposed framework</p><h3>Information Quality and Unequal Outcomes</h3><p>Biological and clinical data can differ in completeness, measurement quality and representation. Future research must evaluate those conditions and their implications in the actual domain.</p>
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
<article class="card"><p class="eyebrow">RQ direction 01</p><h3>Information Quality</h3><p>At the time a follow-up decision is made, which measurements are available? I would distinguish tests never ordered from results that arrived later.</p></article>
<article class="card"><p class="eyebrow">RQ direction 02</p><h3>Performance and Representation</h3><p>I would compare recall and the rate of false alarms across groups with different patterns of missing data, reporting sample sizes and uncertainty.</p></article>
<article class="card"><p class="eyebrow">RQ direction 03</p><h3>Equity-Aware Evaluation</h3><p>At a fixed number of follow-up slots, does checking uncertain records first change who receives attention? Historical records alone cannot establish patient benefit.</p></article></div></div>
</section>
<section class="section" id="validation" style="--section-color:#117e79"><div class="wrap"><div class="section-head"><div><p class="eyebrow"><span class="num">02</span>Research Design</p><h2>Qualify Before Comparing</h2></div><p>No clinical datasets, patient records, diagnoses, measurements or outcomes are presented.</p></div><div class="grid2">
<article class="card"><h3>Proposed Development Path</h3><div class="roadmap-list"><div class="roadmap-item"><b>01</b><div><h4>Define the biological or clinical task</h4><p>Establish the prediction target, population and intended context.</p></div></div><div class="roadmap-item"><b>02</b><div><h4>Qualify data and governance</h4><p>Confirm lineage, authorization, missingness, representation and privacy.</p></div></div><div class="roadmap-item"><b>03</b><div><h4>Design matched evaluation</h4><p>Define independent partitions, baselines, errors and relevant subgroup measures.</p></div></div><div class="roadmap-item"><b>04</b><div><h4>Validate and interpret</h4><p>Assess limitations and external applicability before making domain claims.</p></div></div></div></article>
<article class="card"><h3>Evidence to Be Established</h3><p>Dataset selection, biological and clinical definitions, measured outcomes and appropriate comparators remain future work.</p><div class="callout"><strong>No transfer claim:</strong> route-selection Jain, reservation access and simulator fidelity are not clinical outcome measures. They inform the broader evaluation philosophy only.</div><p class="small-section">This page can evolve into an evidence exhibit when its separate study has qualified results and the appropriate privacy and publication review.</p></article></div></div>
</section>
<section class="section" id="program" style="--section-color:#7855a0"><div class="wrap"><div class="section-head"><div><p class="eyebrow"><span class="num">03</span>Connection to the Program</p><h2>The Same Questions,<br>Different Evidence</h2></div><p>Adaptive decisions, information quality and equitable outcomes are common concerns. Scientific validation remains specific to the biological or clinical task.</p></div><div class="grid2">
<article class="card"><h3>Quantum Research</h3><p>Current primary research studies routing, mediation and simulator fidelity estimation. Its evidence remains in the quantum domain.</p><a class="btn" href="routing.html">See current quantum evidence →</a></article>
<article class="card"><h3>Clinical Research</h3><p>Any future validation would need its own data, target population, outcomes and fairness measures. My <a href="readmission.html">readmission coursework</a> illustrates the cost of missed cases; <a href="equitas.html">EQUITAS</a> asks how a patient can challenge incorrect information. Neither is a clinical trial.</p><a class="btn" href="projects.html">Return to research portfolio</a></article></div></div>
</section>
</div>`,
    },
  ];
}
