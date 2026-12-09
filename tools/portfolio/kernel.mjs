import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

function readStudy(name, sha256, schema) {
  const bytes = readFileSync(new URL(`../../data/${name}.json`, import.meta.url));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error(`Published ${name} checksum differs from the original exhibit.`);
  }
  const study = JSON.parse(bytes);
  if (study.schema !== schema) throw new Error(`Published ${name} schema differs.`);
  return study;
}

function originalExplorer(source) {
  const mount = source.match(/(<div id="kernel-explorer" data-source-sha256="([a-f0-9]{64})" data-replay-sha256="([a-f0-9]{64})">)([\s\S]*?)<div class="kernel-findings">[\s\S]*?<div class="replay-study">[\s\S]*?(<div class="kernel-controls">[\s\S]*?)<\/div>\s*<\/div>\s*<div class="downloads">/);
  const script = source.match(/<script type="module" src="(kernel-explorer\.mjs(?:\?[^"<>]+)?)"><\/script>/);
  if (!mount || !script) throw new Error('Original kernel explorer markup changed; review the page adapter.');
  const [, root, studyHash, replayHash, findings, replay] = mount;
  return { root, studyHash, replayHash, findings: findings.trim(), replay: replay.trim(), script: script[1] };
}

const formatCount = value => value.toLocaleString('en-US');

function sectionHeading(number, label, title, description, id = '') {
  return `<div class="section-head"><div><p class="eyebrow"><span class="num">${number}</span>${label}</p><h2${id ? ` id="${id}"` : ''}>${title}</h2></div><p>${description}</p></div>`;
}

const routeSchematic = `<svg class="visual-svg" viewBox="0 0 616 154" role="img" aria-label="Illustrative three-link route: one observed link, one missing link, and one noisy link. The target is final simulator fidelity, not a routing reward.">
<line x1="38" y1="62" x2="218" y2="62" stroke="#9bd6c7" stroke-width="3" stroke-linecap="round"/>
<line x1="218" y1="62" x2="398" y2="62" stroke="#d6c1eb" stroke-width="3" stroke-linecap="round" stroke-dasharray="8 6"/>
<line x1="398" y1="62" x2="578" y2="62" stroke="#ffc68a" stroke-width="3" stroke-linecap="round"/>
${['S', 'R1', 'R2', 'D'].map((label, index) => {
  const center = 38 + 180 * index;
  return `<circle cx="${center}" cy="62" r="17" fill="#24435f" stroke="#bfd1dc" stroke-width="1.5"/><text x="${center}" y="66" text-anchor="middle" fill="#fff" font-weight="750">${label}</text>`;
}).join('')}
${[['Observed', '#9bd6c7'], ['Missing', '#d6c1eb'], ['Noisy', '#ffc68a']].map(([label, color], index) => {
  const center = 128 + 180 * index;
  return `<text x="${center}" y="34" text-anchor="middle" fill="${color}" font-weight="750">${label}</text><text x="${center}" y="87" text-anchor="middle" fill="#c5d6df">Link ${index + 1}</text>`;
}).join('')}
<rect x="36" y="109" width="544" height="37" rx="8" fill="#294963" stroke="#8ea9ba"/>
<text x="308" y="132" text-anchor="middle" fill="#fff" font-weight="750">What is the end-to-end fidelity F<tspan baseline-shift="sub" font-size="9">end</tspan>?</text></svg>`;

function featureCircuit(links, layerCount) {
  const wireCount = links * 2;
  const layers = Array.from({ length: layerCount }, (_, index) => index);
  const rowPosition = index => 40 + 31 * index;
  const wires = Array.from({ length: wireCount }, (_, index) => {
    const row = rowPosition(index);
    const gates = layers.map(layer => {
      const start = 65 + 252 * layer;
      return `<rect x="${start}" y="${row - 11}" width="40" height="22" rx="3" fill="#efe8f5" stroke="#9c90b3"/><text x="${start + 20}" y="${row + 4}" text-anchor="middle" fill="#46375d" font-weight="750">Ry</text><rect x="${start + 58}" y="${row - 11}" width="40" height="22" rx="3" fill="#eaf0f7" stroke="#9c90b3"/><text x="${start + 78}" y="${row + 4}" text-anchor="middle" fill="#46375d" font-weight="750">Rz</text>`;
    }).join('');
    return `<text x="8" y="${row + 4}" fill="#425969" font-weight="650">q${index}</text><line x1="32" y1="${row}" x2="610" y2="${row}" stroke="#acbac4" stroke-width="1.5" stroke-linecap="round"/>${gates}`;
  }).join('');
  const couplings = layers.map(layer => Array.from({ length: wireCount - 1 }, (_, index) => {
    const center = 195 + 252 * layer + 20 * index;
    const top = rowPosition(index);
    const bottom = rowPosition(index + 1);
    return `<line x1="${center}" y1="${top}" x2="${center}" y2="${bottom}" stroke="#536f92" stroke-width="1.8" stroke-linecap="round"/><circle cx="${center}" cy="${top}" r="3.6" fill="#536f92"/><circle cx="${center}" cy="${bottom}" r="3.6" fill="#536f92"/>`;
  }).join('')).join('');
  const headings = layers.map(layer => `<text x="${181 + 252 * layer}" y="20" text-anchor="middle" fill="#7855a0" font-weight="750">Layer ${layer + 1}</text>`).join('');
  return `<svg class="visual-svg" viewBox="0 0 624 232" role="img" aria-label="Conceptual ${wireCount}-qubit feature circuit: each layer applies Ry and Rz rotations on each wire, then CZ gates between adjacent qubits.">${headings}${wires}${couplings}<text x="236" y="220" text-anchor="middle" fill="#536f92">Adjacent CZ gates</text><text x="488" y="220" text-anchor="middle" fill="#536f92">Adjacent CZ gates</text></svg>`;
}

function splitDiagram(splitSizes) {
  const total = splitSizes.reduce((sum, count) => sum + count, 0);
  const refitCount = splitSizes[0] + splitSizes[1];
  const boundary = 12 + 546 * refitCount / total;
  const segments = ['Training', 'Validation', 'Test'].map((label, index) => {
    const start = 12 + 546 * splitSizes.slice(0, index).reduce((sum, count) => sum + count, 0) / total;
    const width = 546 * splitSizes[index] / total;
    const center = start + width / 2;
    const [fill, ink] = [['#117e79', '#fff'], ['#b47e2b', '#172c46'], ['#7855a0', '#fff']][index];
    return `<rect x="${start}" y="20" width="${width}" height="48" fill="${fill}"/><text x="${center}" y="40" text-anchor="middle" fill="${ink}" font-weight="750">${splitSizes[index]}</text><text x="${center}" y="57" text-anchor="middle" fill="${ink}">${label}</text>`;
  }).join('');
  return `<svg class="visual-svg" viewBox="0 0 570 125" role="img" aria-label="Per seed, ${total} parents are partitioned into ${splitSizes[0]} training, ${splitSizes[1]} validation and ${splitSizes[2]} held-out test parents. The partitions are disjoint.">${segments}<path d="M12 80V87H${boundary}V80" fill="none" stroke="#536979"/><text x="${(12 + boundary) / 2}" y="103" text-anchor="middle" fill="#536979">Select on validation; refit on ${refitCount} parents</text><text x="${(boundary + 558) / 2}" y="103" text-anchor="middle" fill="#7855a0" font-weight="750">Hold out</text></svg>`;
}

export function buildKernel(source) {
  const explorer = originalExplorer(source);
  const study = readStudy('kernel-study', explorer.studyHash, 'research-exhibit-kernel/v1');
  const replay = readStudy('saved-route-study', explorer.replayHash, 'research-exhibit-replay/v1');
  const { seeds, links, split_sizes: splitSizes, coverages, noise, fidelity_range: fidelityRange, feature_layers: layerCount } = study.config;
  const conditionCount = coverages.length * noise.length;
  const methodCount = new Set(study.predictions.map(row => row.method)).size;
  const routeCount = new Set(replay.observations.map(row => row.routeId)).size;
  const testCount = study.parents.filter(parent => parent.split === 'test').length;
  const sections = [['#problem', '01 Problem'], ['#method', '02 Method'], ['#design', '03 Evaluation'], ['#findings', '04 Findings'], ['#replay', '05 Saved Routes'], ['#sources', '06 Evidence']];

  return {
    name: 'quantum-kernel.html',
    title: 'End-to-End Entanglement Fidelity Estimation With a Quantum Kernel',
    description: 'A fixed-route fidelity-estimation study with recorded held-out predictions and a separate analytic replay on saved routes.',
    theme: 'portfolio',
    kind: 'portfolio-kernel',
    sections,
    scripts: [explorer.script],
    styles: ['portfolio-kernel.css'],
    body: `<div class="kernel-portfolio">
<section class="hero"><div class="wrap">
  <div class="hero-copy"><p class="eyebrow">Quantum Machine Learning · Fidelity Estimation</p><h1>Estimating Entanglement<br><span>Fidelity With a<br>Quantum Kernel.</span></h1><p class="lead">How accurately and efficiently can a quantum-kernel regressor estimate the final entanglement fidelity of a route from incomplete or noisy link observations?</p><div class="identity"><strong>Piter Garcia</strong><span>Rochester Institute of Technology</span></div><div class="actions"><a class="btn primary" href="#findings">Explore the findings ↓</a><a class="btn" href="#method">Understand the method</a></div></div>
  <div class="hero-visual"><p class="eyebrow">The operational problem</p><h3>Imperfect Measurements, Uncertain Fidelity</h3><p>When only some link estimates are available, a controller may not know the quality of the entanglement produced along a route.</p>${routeSchematic}<p class="caption">Illustrative fixed three-link route · not a recorded observation.</p><p class="kernel-hero-reference">Explore the five estimators and their recorded wall-clock costs in the <a href="#findings">interactive findings</a>.</p></div>
  <div class="hero-band"><h3>More complex models are not automatically better.</h3><p>The analytic formula is exact with complete, noiseless information. Under missingness and sensor noise, estimator rankings can change. The study compares this fixed quantum feature map against classical and analytic references rather than assuming an advantage.</p></div>
</div></section>
<div class="strip"><div class="wrap">
  <div class="stat"><strong>${formatCount(study.parents.length)}</strong><b>Latent configurations</b><small>${seeds.length} recorded seeds</small></div>
  <div class="stat"><strong>${conditionCount}</strong><b>Observation conditions</b><small>${coverages.length} coverage levels × ${noise.length} noise settings</small></div>
  <div class="stat"><strong>${methodCount}</strong><b>Compared estimators</b><small>Quantum, analytic and classical</small></div>
  <div class="stat"><strong>${formatCount(study.predictions.length)}</strong><b>Held-out predictions</b><small>${formatCount(testCount)} parents per condition, per estimator</small></div>
</div></div>
<section class="section" id="problem"><div class="wrap">
  ${sectionHeading('01', 'Research Problem', 'Distinguishing Fidelity<br>From Observations', 'The target is simulator final fidelity. The quantum kernel measures similarity between encoded inputs; it is not itself the physical target.')}
  <div class="grid2"><article class="card"><p class="eyebrow">Physical model</p><h3>One Fixed Three-Link Route</h3><p>For each latent configuration, link fidelities are sampled in [${fidelityRange.join(', ')}]. The simulator applies one purification round per link with unit rates and unit swap-success attributes.</p>
    <div class="formula">F′<sub>i</sub> = F<sub>i</sub><sup>2</sup> / [F<sub>i</sub><sup>2</sup> + (1 − F<sub>i</sub>)<sup>2</sup>]<small>Purification of the i-th latent link.</small></div>
    <div class="formula">F<sub>end</sub> = [1 + 3 ∏<sub>i=1</sub><sup>${links}</sup> ((4F′<sub>i</sub> − 1) / 3)] / 4<small>End-to-end simulator target; each factor in the product is divided by 3.</small></div>
  </article><article class="card"><p class="eyebrow">Observation model</p><h3>Incomplete and Noisy Inputs</h3><p>Add Gaussian sensor noise, clip to [0, 1], and mask unobserved links. Imputation uses training-derived information. Observed values and masks form the input.</p><div class="steps">
    <div class="step"><span>01</span><b>Link coverage</b><p>${[...coverages].sort((left, right) => left - right).join(', ')} observed links.</p></div>
    <div class="step"><span>02</span><b>Noise settings</b><p>σ = ${noise.join(', ')}.</p></div>
    <div class="step"><span>03</span><b>${links * 2} inputs</b><p>${links} link values + ${links} observation masks.</p></div>
  </div><div class="callout">True labels, identifiers and seeds are not features. Observation derivatives preserve the parent split.</div></article></div>
</div></section>
<section class="section" id="method"><div class="wrap">
  ${sectionHeading('02', 'Learning Architecture', 'Encode Observations.<br>Compare Their States.', 'The fixed quantum feature map supplies a positive-semidefinite overlap kernel. A classical SVR uses this kernel; the circuit is not variationally trained.')}
  <div class="compare-panel"><article class="card"><p class="eyebrow">Fixed six-qubit feature map</p><h3>Two Repeated Rotation and Entanglement Layers</h3><div class="diagram-card">${featureCircuit(links, layerCount)}</div><p class="caption">Conceptual circuit: Ry(πz<sub>j</sub>), Rz(πz<sub>j</sub>), then adjacent CZ gates in each layer. No hardware execution is implied.</p></article>
  <article class="card"><p class="eyebrow">State overlap</p><h3>Quantum Similarity Kernel</h3><div class="formula">|φ(z)⟩ = U<sub>φ</sub>(z)|0⟩<sup>⊗${links * 2}</sup></div><div class="formula">K(z,z′) = |⟨φ(z)|φ(z′)⟩|²<small>Equivalent to Tr(ρ(z)ρ(z′)); a Gram kernel.</small></div><p>A classical support-vector regressor is fitted on the precomputed training kernel. No trainable quantum circuit parameters are optimized.</p></article></div>
  <div class="callout"><strong>Feature-map limitation:</strong> Holding the imputed values fixed, flipping q4 or q5 can change only global phase in the specified circuit. Distinct masks need not produce distinguishable states.</div>
</div></section>
<section class="section" id="design"><div class="wrap">
  ${sectionHeading('03', 'Matched Evaluation', 'Separate the Parent<br>From Its Observations', `Every estimator sees the same ${formatCount(testCount)} held-out parents within a condition. Different observation views of a parent are not independent parents.`)}
  <div class="grid2"><article class="card"><p class="eyebrow">Per seed · ${formatCount(splitSizes.reduce((sum, count) => sum + count, 0))} parents</p><h3>Partition Before Observation</h3>${splitDiagram(splitSizes)}<p class="caption">Seeds ${seeds.join(', ')}. All observation derivatives remain in their parent partition.</p></article>
  <article class="card"><p class="eyebrow">Matched estimators</p><h3>Compare Against Strong References</h3><ul class="kernel-baselines"><li><strong>Quantum-kernel SVR</strong> — fixed feature-map overlap with classical SVR</li><li><strong>Analytic plug-in</strong> — known simulator formula on imputed inputs</li><li><strong>RBF-SVR</strong> — classical radial-basis kernel SVR</li><li><strong>Ridge</strong> — regularized linear regression</li><li><strong>Training mean</strong> — a constant mean of the targets used for fitting</li></ul><p class="caption">Validation MAE selects learned-model settings. The final held-out evaluation is separate.</p></article></div>
</div></section>
${explorer.root}
<section class="section kernel-study-section" id="findings"><div class="wrap">
  ${sectionHeading('04', 'Recorded Findings · K1/K2', 'Accuracy Depends on<br>Available Information', 'Compare MAE and RMSE, change coverage or the selected seed, and inspect the exact error and recorded local cost for the current condition.', 'quantum-kernel')}
  ${explorer.findings}
  <div class="grid2 kernel-interpretation"><article class="card"><p class="eyebrow">Observation sensitivity</p><h3>Different Conditions, Different Leaders</h3><p>At full coverage, the analytic plug-in is exact with no noise. At the highest measured noise, ridge has lower pooled MAE than either the quantum kernel or the analytic plug-in. With one observed link, ridge leads on pooled MAE at each measured noise level.</p></article><article class="card"><p class="eyebrow">Recorded local timings</p><h3>Accuracy Is Not the Only Cost</h3><p>The table combines saved hyperparameter selection, final fit and test inference time per run. These are local ideal-simulator timings, not a hardware benchmark or evidence of quantum advantage.</p></article></div>
</div></section>
<section class="section kernel-study-section" id="replay"><div class="wrap">
  ${sectionHeading('05', 'Separate Analytic Replay · K3', 'Analytic Sensitivity<br>on Native Saved Routes', 'This is not a learned-model evaluation. The analytic formula uses full-link sensor observations; latent link values supply the simulator target.')}
  <div class="callout"><strong>${formatCount(routeCount)} saved routes · ${formatCount(replay.observations.length)} recorded observations.</strong> Repeated sensor draws on one shared-physics component do not test learned-model generalization on independent routes.</div>
  ${explorer.replay}
</div></section>
</div>
<section class="section" id="sources"><div class="wrap">
  ${sectionHeading('06', 'Evidence &amp; Next Questions', 'From Estimation Evidence<br>to Future Decision Studies', 'The present project is an estimation study, not proof of a kernel-assisted routing or fairness intervention.')}
  <div class="grid2"><article class="card"><h3>Public Scientific Evidence</h3><div class="source-links"><a href="index.html#quantum-kernel">Original combined kernel explorer<small>Coverage, noise, metric and seed filters; separate saved-route replay</small></a><a href="data/kernel-study.json" download>Kernel predictions and split manifest · JSON<small>Held-out predictions, split assignments, timings and diagnostics</small></a><a href="data/saved-route-study.json" download>Analytic saved-route observations · JSON<small>Original public K3 predictions and simulator targets</small></a><a href="RESEARCH-SOURCES.md">Public source and methodology record<small>Scientific definitions and instructions for recalculating without training</small></a><a href="data/research-source-manifest.json" download>Scientific export manifest · JSON<small>Saved-source and public export checksums</small></a></div></article>
  <article class="card"><h3>What Still Needs Testing</h3><p>Learned-model generalization on native routes requires independent qualified source populations. A future study could test whether fidelity estimates improve routing decisions or service outcomes. Neither the controlled study nor the analytic replay establishes those effects.</p></article></div>
  <div class="link-band"><div><h3>Related Research: Fairness-Aware Routing</h3><p>Explore the separate routing utility, route-selection balance and service-access measurements.</p></div><a class="btn" href="routing.html">Explore fairness →</a></div>
</div></section>
</div>`
  };
}
