const main = '<main id="main">';
const kernelBoundary = '<section class="section kernel-section" id="quantum-kernel">';
const sections = [
  ['#problem', 'Research design'],
  ['#families', 'Policy families'],
  ['#evidence', 'Trade-offs'],
  ['#threats', 'Threat sensitivity'],
  ['#mediation', 'M1–M3 replay'],
  ['#m4-analysis', 'M4 assignments'],
  ['#decisions', 'Recorded decisions'],
  ['#sources', 'Open evidence'],
];

const sources = `<section class="section" id="sources"><div class="wrap" id="reproducibility">
<div class="section-head"><div><p class="eyebrow section-num" data-num="08">Open evidence</p><h2>Evidence, provenance<br>and verification</h2></div><p>Inspect the saved observations, read the matching rules and reproduce the displayed comparisons without an account or a new experiment.</p></div>
<ol class="repro-steps">
<li><h3>Inspect a comparison</h3><p>Try a <a href="#evidence">P165 view</a>, the separate <a href="#p159-comparison">P159 comparison and matrices</a>, or the <a href="#m4-analysis">retrospective M4 assignments</a>.</p></li>
<li><h3>Share your settings</h3><p>After changing routing filters, replay settings or an M4 assignment, copy the page URL to share that selection.</p></li>
<li><h3>Check the source</h3><p>Download the public projections and use the method and verification records to check populations, units and source hashes.</p></li>
</ol>
<div class="sources-list">
<a href="data/corrected-grids.json" download>Corrected statistics · JSON<small>UCB, QBGP and QuARC</small></a>
<a href="data/poster-evidence.json" download>Historical · Poster evidence · JSON<small>M0 reservation counts, within-family leaders and matched P159 comparisons</small></a>
<a href="data/latest-outcomes.csv" download>Historical · P165 routing outcomes · CSV<small>Saved outcomes with same-condition Oracle references</small></a>
<a href="data/latest-findings.json" download>Historical · P165 routing histories and topology · JSON<small>Saved trajectories, candidate routes and network coordinates</small></a>
<a href="data/mediation-results.json" download>Historical · Mediation comparisons · JSON<small>P170 M1–M3 replay and P165/P170 retrospective M4 assignments</small></a>
<a href="data/mediation-histories.json" download>Historical · Recorded decisions · JSON<small>Native routes, availability, proposals and applied decisions</small></a>
<a href="data/research-source-manifest.json" download>Scientific export manifest · JSON<small>Public export and saved-source digests</small></a>
<a href="RESEARCH-SOURCES.md">Research source record<small>Measurement definitions, scope and reproduction</small></a>
<a href="MEDIATION-SOURCES.md">Mediation source record<small>Replay, retrospective assignments and native traces</small></a>
<a href="VALIDATION.md">Verification record<small>Checks performed on the existing evidence</small></a>
<a href="https://github.com/pzg8794/quantum-research-exhibit">Public implementation<small>Source code, exhibits and verification scripts</small></a>
</div>
<p class="research-note">Route-selection balance, reward balance across threats and reservation access measure different outcomes. Increasing-horizon cells are not independent trials. Retrospective M4 assignments and recorded native M4 executions are separate; neither establishes a prospective joint gain or improved request-service equity.</p>
<div class="scope-disclosures"><h3>Related research</h3><div class="sources-list">
<a href="threat-aware-routing.html">Threat-aware routing<small>Manuscript scope and the adaptive routing problem</small></a>
<a href="quantum-kernel.html">Quantum-kernel fidelity estimation<small>A separate study of noisy and incomplete link observations</small></a>
<a href="bioinformatics.html">Bioinformatics<small>A proposed research direction, not a clinical result</small></a>
<a href="projects.html">Research portfolio<small>Browse all projects</small></a>
<a href="index.html#evidence">Original combined exhibit<small>Open the existing public evidence page</small></a>
</div></div></div></section>`;

export function buildFairness(source){
  const mainStart = source.indexOf(main);
  const start = mainStart + main.length;
  const boundary = source.indexOf(kernelBoundary, start);
  const routing = source.slice(start, boundary).trim();
  if(mainStart === -1 || boundary <= start || !routing.includes('<div class="wrap" id="routing">')){
    throw new Error('Combined exhibit structure changed: review fairness extraction.');
  }

  const body = routing
    .replace(/<a href="https:\/\/github\.com\/pzg8794\/quantum-pipelines\/[^"]+">Scope definition \(private\)<\/a>/,
      '<a href="#problem">Public study design</a>')
    .replace(/href="https:\/\/github\.com\/pzg8794\/quantum-pipeline-(\d+)\/[^"]+" aria-label="Prepared source for P\1"/g,
      'href="data/poster-evidence.json" aria-label="Public poster evidence for P$1"');
  if(/\bhref\s*=\s*["']\s*(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(body)){
    throw new Error('Unreviewed external link in fairness extraction.');
  }

  const scripts = [...source.slice(0, mainStart).matchAll(/<script type="module" src="((?:family-checkpoints|(?:latest|mediation)-explorer)\.mjs(?:\?[^"]+)?)"><\/script>/g)]
    .map(match => match[1]);
  if(new Set(scripts.map(src => src.split('?')[0])).size !== 3 || scripts.length !== 3){
    throw new Error('Combined exhibit modules changed: review fairness extraction.');
  }

  return {
    name:'routing.html',
    title:'Fairness-Aware Adaptive Routing for Quantum Networks',
    description:'Matched routing comparisons, fairness-aware mediation and recorded network decisions from public saved evidence.',
    kind:'routing-project',
    body:body + '</div>\n' + sources,
    sections,
    scripts,
    styles:[],
    theme:'evidence',
  };
}
