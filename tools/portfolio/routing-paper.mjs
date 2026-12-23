import {buildFairness} from './fairness.mjs';
import {routingFindings} from './routing-findings.mjs';

function between(source, start, end) {
  const left = source.indexOf(start);
  const right = source.indexOf(end,left+start.length);
  if (left<0 || right<0) throw Error('Review Fairness template: '+start);
  return source.slice(left,right);
}

const navigation = [
  ['#problem','Research design'],['#families','RQ1 · Policies'],['#findings','Hybrid P159'],
  ['#threats','RQ2 · Threats'],['#capacity','RQ3 · Replay'],['#cross-testbeds','Testbeds'],
  ['#decisions','Recorded decisions'],['#sources','Open evidence']
];

function opening(template) {
  const header = between(template,'<section class="hero">','<div class="hero-visual')
    .replace(/<h1>[\s\S]*?<\/h1>/,'<h1>Threat-Aware<br>Adaptive Routing<br><span>for Quantum Networks.</span></h1>')
    .replace(/<p class="lead">.*?<\/p>/,'<p class="lead">A routing policy can win fewer than half the comparisons and still lead on average. Explore how disruption, qubit allocation and replay memory change the outcome.</p>')
    .replace(/<span>Advisors:.*?<\/span>/,'')
    .replace('#evidence','#findings').replace('Explore the findings','Explore Hybrid')
    .replace('Understand the problem','Study design');
  return header+`<div class="hero-visual hero-scenario ga-opening">
  <h3>Hybrid · the same win count, a different leader</h3>
  <p class="scenario-intro">Each square shows EXP3 minus G in percentage points. Green favors EXP3; blue favors G. Switch the threat or select a square to see the scores.</p>
  <div class="ga-choice" role="group" aria-label="Opening disruption"><button aria-pressed="true" data-opening="3">Adaptive</button><button aria-pressed="false" data-opening="4">OnlineAdaptive</button></div>
  <div id="ga-opening-stats" class="scenario-summary"></div>
  <div id="ga-tiles"></div><div id="ga-tile-readout" aria-live="polite"></div>
  <p class="scenario-caption">Default allocator · Tb replay · columns show frames · rows show capacity scale. G and EXP3 both use NeuralUCB within each route.</p>
  </div>
  <div class="hero-band"><div class="hero-interpretation"><h3>Why the margin matters</h3><p>EXP3 wins <strong>7 of 15</strong> settings under each rule. It trails G by <strong>5.18 percentage points</strong> on average under Adaptive, but leads by <strong>3.74 points</strong> under OnlineAdaptive.</p></div>
  <p class="band-note">The mean gives each setting equal weight. A large difference in a few settings can shift the mean without changing how often a selector wins. <a href="#findings">Inspect the comparison →</a></p></div></div></section>
  <div class="strip"><div class="wrap"><div class="strip-title"><h3>Follow the research questions</h3><span>Matched comparisons · saved observations</span></div>
  <div class="mediation-strip">
  ${[['RQ1','Stochastic disruption','Compare policies','families'],['RQ2','Changing threats','Find reversals','threats'],['RQ3','Resource choices','Inspect replay scales','capacity'],['↗','Inside a run','Replay 10,000 decisions','decisions']].map(([tag,title,detail,link],index)=>`<a class="mediation-tile m${index+1}" href="#${link}"><span class="med-code">${tag}</span><div><b>${title}</b><small>${detail}</small></div></a>`).join('')}</div>
  <div class="strip-scope"><b>Matched experimental design</b><span>Per testbed · not pooled</span></div><div class="scope-strip">
  ${[['1,200','Settings','600 T · 600 Tb'],['4','Allocators','Three capacity scales'],['5','Threat regimes','Including no disruption'],['10','Horizon positions','4,000 to 22,000 frames']].map(([value,title,detail])=>`<div class="stat"><strong>${value}</strong><b>${title}</b><span>${detail}</span></div>`).join('')}</div></div></div>`;
}

function studyDesign(template) {
  return between(template,'<section class="section" id="problem">','<section class="section" id="families">')
    .replace(/We assess routing utility.*?condition\./,'Compare route selectors under identical experiment settings. Compare each reward to its own Oracle before averaging across settings.')
    .replace('under the same availability','by allocator, replay, scale, threat and horizon')
    .replace("Reward, Oracle reference and Jain's index",'Oracle attainment, signed gaps and wins')
    .replace(/<div class="callout">.*?<\/div>/,'<div class="callout">Why match settings? A policy may appear stronger simply because it faced an easier disruption rule or had more memory.</div>')
    .replace(/<div class="tagline">.*?<\/div>/,`<div class="ga-questions">
      <a href="#families"><b>RQ1</b> How do classical and context-aware bandits perform under stochastic disruption?</a>
      <a href="#threats"><b>RQ2</b> How do policy rankings change as disruption becomes structured and adaptive?</a>
      <a href="#capacity"><b>RQ3</b> How do the policy, allocator and replay budget interact to affect efficiency and stability?</a></div>`)
    .replace(/<div class="formula"><b>Jain.*?<\/div>/,'<div class="formula"><b>Paired gap</b><span class="eq">Δ = score A − score B</span><span class="desc">Compare the two scores in percentage points. Count a win only when the difference is positive.</span></div>');
}

function stochastic(template) {
  const header = between(template,'<section class="section" id="families">','<p class="caption">')
    .replace('Within-family comparisons','RQ1 · Stochastic disruption')
    .replace('Policy performance<br>across eight families','Which policy leads under<br>stochastic disruption?')
    .replace(/ data-source-sha256="[^"]+"/,'')
    .replace(/Positions 1–10\..*?<\/p>/,'Change the checkpoint to compare cumulative positions within each network. Hybrid shows two public controls; the external testbeds show four selectors. No cross-network ranking is implied.</p>');
  return header+`<div class="families" id="ga-leaders"></div><div class="table-scroll" id="ga-rq1-table"></div><p class="callout" id="ga-rq1-answer"></p>
  <p class="caption">All four allocators, both replay types and three capacity scales. One stochastic setting per combination and position. G uses upper confidence; EXP3 uses exponential weights. Pursuit and informed Pursuit appear only on the corrected external grids.</p></section>`;
}

function disruption(template) {
  return between(template,'<section class="prototype-section" id="threats">','<section class="prototype-section" id="mediation"')
    .replace('Disruption sensitivity','RQ2 · Disruption sensitivity')
    .replace(/<p id="p165-threat-scope">.*?<\/p>/,'<p id="ga-threat-scope"></p>')
    .replace('Mean reward / decision frame','Mean % of Oracle')
    .replace('<div id="mediation-threat-chart">','<label>Testbed <select id="ga-network"><option value="159">Hybrid · P159</option><option value="165">Chaudhary · P165</option><option value="166">QBGP · P166</option><option value="167">QuARC · P167</option></select></label><div id="ga-threat-chart">')
    .replace('mediation-threat-delta','ga-deltas')
    .replace(/<p class="caption">.*?<\/p>/,'<p class="caption">The horizontal axis shows disruption categories, not elapsed time. Compare a policy with its own no-disruption baseline in the table.</p>')
    .replace('Direction of the reward difference','Where does each policy struggle?')
    .replace(/<p class="fine">.*?<\/p>/,'<p class="fine">The floor is the lowest of the five threat means, not the worst individual run. The range is the difference between the highest and lowest threat means.</p>');
}

function capacity(template) {
  const header = between(template,'<section class="prototype-section" id="mediation"','<article class="card replay-study-card">')
    .replace('id="mediation" aria-labelledby="mediation-title"','id="capacity" aria-labelledby="capacity-title"')
    .replace('Saved replay · P170 Hybrid','RQ3 · Hybrid P159')
    .replace('id="mediation-title">Changes under M1–M3 mediation','id="capacity-title">Does more replay memory help?')
    .replace('Mediation replay run checkpoints','Capacity checkpoints')
    .replace(/<p>For each policy.*?<\/p>/,'<p>T scales memory with the current horizon. Tb scales it with the 4,000-frame base. Compare all three scales while holding allocator, policy and disruption fixed.</p>');
  return header+`<article class="card replay-study-card">
  <div class="mediation-controls" id="ga-capacity-controls">
    <label>Allocator<select name="method"><option>Default</option><option>Dynamic</option><option>Random</option><option>ThompsonSampling</option></select></label>
    <label>Disruption<select name="rule"><option>None</option><option>Stochastic</option><option>Markov</option><option selected>Adaptive</option><option>OnlineAdaptive</option></select></label>
    <label>Selector<select name="policy"><option>G</option><option selected>EXP3</option></select></label>
    <button type="button" id="ga-cap-export">Download settings · CSV</button>
  </div><div id="ga-capacity"></div>
  <p class="caption">Each column is one horizon, not a repeated trial. The range across horizons describes variation, not uncertainty. Select any cell to compare all six memory configurations at that horizon. Color encodes reward relative to Oracle, not statistical significance.</p></article></section>`;
}

function decisions(template) {
  const header = between(template,'<section class="prototype-section" id="decisions">','<div class="mediation-controls">')
    .replace('Historical · Recorded decisions','Decision replay · P165')
    .replace('Recorded route choices<br>and mediation','Inside a routing decision')
    .replace(/<div class="checkpoint-scale".*?<\/div>/,'')
    .replace(/<p>P165 UCB.*?<\/p>/,'<p>Chaudhary · Default · Adaptive · T · ×1 · position 4. Step through the same frame for G and EXP3. The network shows the selected route, not a predicted path or attack.</p>');
  return header+`<article class="card" id="ga-recording"><p>Loading saved routing decisions…</p></article>
  <p class="caption">One saved 10,000-frame recording per selector. Cumulative attainment uses the Oracle through the selected frame. The two endpoints match the corrected P165 control scores. These traces are not Hybrid or Pursuit runs.</p></section>`;
}

function sources(template) {
  return between(template,'<section class="section" id="sources">','<ol class="repro-steps">')+`
  <ol class="repro-steps"><li><h3>Inspect a result</h3><p>Choose a <a href="#findings">Hybrid setting</a>, a <a href="#capacity">memory scale</a> or a <a href="#decisions">recorded decision</a>.</p></li>
  <li><h3>Match the denominator</h3><p>Divide cumulative reward by the Oracle reward for the same condition. Multiply by 100 before averaging. A policy can exceed the reference.</p></li>
  <li><h3>Recalculate</h3><p>Use the selection CSVs or the data below. The 3, 5, 8 and 10 checkpoints overlap. They must not be added together.</p></li></ol>
  <div class="sources-list">
  <a href="data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz" download>Hybrid P159 · gzip<small>G, EXP3 and Oracle only; ignore historical Pursuit</small></a>
  <a href="data/corrected-grids.json" download>External testbeds · JSON<small>P165, P166, P167 · corrected reward summaries</small></a>
  <a href="data/latest-findings.json" download>Chaudhary recording · JSON<small>Network, G and EXP3 decisions and Oracle history</small></a>
  <a href="GA-EVIDENCE.md">Reproduction guide<small>Source hashes, exclusions and calculation rules</small></a></div>
  <p class="research-note">These are public, matched subsets of the study. No private corrected Hybrid Pursuit outcomes, other model families or ten-route extrapolations are inferred from them.</p></div></section>`;
}

export function buildRoutingPaper(source) {
  const base=buildFairness(source);
  const template=base.body;
  const {primary,external}=routingFindings();
  const body=[opening(template),'<div class="wrap" id="routing">',studyDesign(template),stochastic(template),
    primary,disruption(template),capacity(template),external,
    decisions(template),'</div>',sources(template)].join('\n');
  if (/Jain|M1–M3|M4 |P170|reservation access|fairness-aware/i.test(body)) throw Error('Unexpected unrelated evidence');
  return {...base,name:'threat-aware-routing.html',title:'Threat-Aware Adaptive Quantum-Network Routing',
    description:'Investigate stochastic disruption, adaptive threats and replay capacity on Hybrid, Chaudhary, QBGP and QuARC.',
    kind:'routing-project threat-aware-routing',body,sections:navigation,
    scripts:['ga-explorer.mjs?v=5','ga-study.mjs?v=5'],styles:['ga-results.css?v=5']};
}
