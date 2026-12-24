import {policies} from '../../ga-analysis.mjs';
import {buildFairness} from './fairness.mjs';
import {routingFindings,archive} from './routing-findings.mjs';

function between(source, start, end) {
  const left = source.indexOf(start);
  const right = source.indexOf(end,left+start.length);
  if (left<0 || right<0) throw Error('Review Fairness template: '+start);
  return source.slice(left,right);
}

const navigation = [
  ['#problem','Research design'],['#families','RQ1 · Policies'],['#findings','Hybrid P159'],
  ['#ga-controls-study','Losses'],['#threats','RQ2 · Threats'],['#capacity','RQ3 · Replay'],['#cross-testbeds','Testbeds'],
  ['#decisions','Recorded decisions'],['#sources','Open evidence']
];

const testbeds = [[159,'Hybrid'],[165,'Chaudhary'],[166,'QBGP'],[167,'QuARC']];
const paperOptions = testbeds.slice(1).map(([id,title])=>`<option value="${id}">${title} · P${id}</option>`).join('');

function mapComparison(){
  return `<div data-part="ga-map-models"></div><p data-part="ga-map-note" class="scenario-caption"></p>`;
}

function networkPanel(hero) {
  return `<div class="hero-visual hero-scenario ga-opening ga-map" id="${hero?'ga-map':'ga-detail-map'}">
  <div class="ga-map-head"><div><p class="scenario-subtitle">HYBRID · P159</p><h3>Where does reward come from?</h3></div>
    ${hero?'<div class="checkpoint-scale" id="map-checkpoints" role="group" aria-label="Network checkpoints"></div>':''}</div>
  <div class="ga-map-controls">
    <div class="ga-choice" role="group" aria-label="Route selector">${[4,1,3,0,2].map((selector,index)=>`<button type="button" data-selector="${selector}">${['iCEpochGreedy','iCPursuit','EXP3','CPursuit','G'][index]}<small> + NeuralUCB</small></button>`).join('')}</div>
    ${hero?'<select id="map-disruption" aria-label="Network disruption"><option value="all">All rules</option><option value="0">No attack</option><option value="1">Stochastic</option><option value="2">Markov</option><option value="3" selected>Adaptive</option><option value="4">OnlineAdaptive</option></select><select id="map-replay" aria-label="Network replay"><option value="all">T + Tb</option><option>T</option><option>Tb</option></select>':''}
  </div>
  <div class="ga-route-label"><strong data-part="ga-model"></strong><span data-part="ga-rule"></span></div>
  <div data-part="ga-topology"></div>
  <div data-part="ga-paths" role="group" aria-label="Choose a route"></div>
  <div class="scenario-summary" data-part="ga-path-summary"></div>
  ${hero?'':mapComparison()}</div>`;
}

function opening(template) {
  const header = between(template,'<section class="hero">','<div class="hero-visual')
    .replace(/<h1>[\s\S]*?<\/h1>/,'<h1>Threat-Aware<br>Adaptive Routing<br><span>for Quantum Networks.</span></h1>')
    .replace(/<p class="lead">.*?<\/p>/,'<p class="lead">Which route should a quantum network choose when outages respond to the paths it uses? Compare routing policies under matched threats, qubit budgets and replay memory.</p>')
    .replace(/<span>Advisors:.*?<\/span>/,'')
    .replace('#evidence','#findings').replace('Explore the findings','Explore Hybrid')
    .replace('Understand the problem','Study design');
  return header+`${networkPanel(true)}
  <div class="ga-reading" id="map-summary">${mapComparison()}</div>
  <div class="hero-band"><div class="hero-interpretation"><h3>The disruption rule reverses the lead</h3><p>At 6k frames with fixed allocation and T ×2, iCPursuitNeuralUCB trails CPursuitNeuralUCB by <strong>10.04 percentage points</strong> under stochastic disruption but leads by <strong>8.73 points</strong> under Markov bursts. <a href="#ga-example">Compare all five threats →</a></p></div>
  <p class="band-note">The evaluation holds the resource budget fixed and changes the rule that disrupts routes. <a href="#capacity">What happens when memory changes instead? →</a></p></div></div></section>
  <div class="strip"><div class="wrap"><div class="strip-title"><h3>Follow the research questions</h3><span>Matched comparisons · saved observations</span></div>
  <div class="mediation-strip">
  ${[['RQ1','Stochastic disruption','Compare policies','families'],['RQ2','Changing threats','Find reversals','threats'],['RQ3','Resource choices','Inspect replay scales','capacity'],['↗','Inside a run','Replay 10,000 decisions','decisions']].map(([tag,title,detail,link],index)=>`<a class="mediation-tile m${index+1}" href="#${link}"><span class="med-code">${tag}</span><div><b>${title}</b><small>${detail}</small></div></a>`).join('')}</div>
  <div class="strip-scope"><b>Three external testbeds · P165, P166 and P167</b><span>Per testbed · not pooled</span></div><div class="scope-strip">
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
    .replace('Policy performance<br>across eight families','Which policies reach<br>85% of Oracle reward?')
    .replace(/ data-source-sha256="[^"]+"/,'')
    .replace(/Positions 1–10\..*?<\/p>/,'Fixed allocation · 4k, 6k and 8k frames. Each policy faces the same set of replay and scale choices. The 85% line is a study reference, not a deployment requirement.</p>');
  const cards = [141,142,143,...testbeds.map(([id])=>id)].map(id=>{
    const marker = 'data-family-pipeline="'+id+'"';
    const card=between(template,marker,'</article>');
    return '<article class="family" '+card
      .replace(/href="[^"]+" aria-label="[^"]+"/,()=>{
        if(id===159)return 'href="#findings" aria-label="Explore matched P159 settings"';
        if(id>=165)return 'href="#cross-testbeds" aria-label="Review corrected P'+id+' testbed results"';
        return 'href="data/'+archive(id)+'" download aria-label="Download P'+id+' records"';
      })
      .replace('<strong>UCB</strong>','<strong>Chaudhary</strong>')
      .replace(/<div class="f-model.*?<div class="f-result">/,'<div class="f-model"><i class="policy-marker"></i><span></span></div><div class="f-result">')
      .replace(/<b class="f-value">.*?<\/b>/,'<b class="f-value"></b>')
      .replace(/<div class="f-n"><b>.*?<\/b>/,'<div class="f-n"><b></b>')+'<button type="button" class="ga-family-pick">Rank P'+id+' models</button></article>';
  }).join('');
  return header+`<div class="family-group"><b>Stochastic means · highest within each family</b><span>Select a family to explore its ranking</span></div>
  <div id="native-families" class="families">${cards}</div>
  <div class="cohort-controls" id="ga-native">
  <label>Policies<select name="group"><option value="159">Hybrid · 5 NeuralUCB models</option>${paperOptions}<option value="native">P141–143 · 13 native policies</option><option value="141">EXP family</option><option value="142">CMAB · contextual</option><option value="143">iCMAB · informed</option></select></label>
  <label>Replay<select name="mode"><option value="all">T + Tb</option><option>T</option><option>Tb</option></select></label>
  <label>Capacity scale<select name="size"><option value="all">All scales</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
  <button id="ga-reset-study" type="button">Reset RQ1–2</button></div>
  <div class="threat-section"><article class="card"><div class="figure-label"><p class="eyebrow">Stochastic disruption</p><span class="unit">Mean % of Oracle · reference at 85%</span></div>
    <div id="ga-ranking"></div></article>
    <aside class="finding"><div><p class="eyebrow">Read the comparison</p><h3 id="ga-rq1-answer"></h3><div id="ga-picked"></div></div>
    <p class="fine">Select a model to compare threats. P142 CPursuit and P143 iCPursuit are standalone policies, not the Hybrid NeuralUCB models.</p></aside></div>
  <p class="caption">Hybrid and the three paper testbeds each rank five NeuralUCB policies on their own matched Stochastic settings. P141–143 use their native policies. These are separate comparisons, not a pooled leaderboard. Replay and scale selections also apply to the native RQ2 comparison.</p></section>`;
}

function explorer(template) {
  const controls=between(template,'<div class="cohort-controls" id="cohort-controls"','<div class="evidence-panel" id="latest-panel"')
    .replace(' hidden','').replaceAll(' disabled','')
    .replace('All four allocators','All allocators').replace('Oracle attainment (%)','% of Oracle')
    .replace('<label>Allocation',`<label>Testbed<select id="latest-network"><option value="159">Hybrid · P159</option>${paperOptions}</select></label><label>Allocation`);
  const header=between(template,'<section class="section latest-section" id="evidence"','<div class="downloads">')
    .replace('id="evidence"','id="findings"').replace('P165 · UCB noisy-link testbed','Routing explorer · Hybrid and three paper testbeds')
    .replace('Routing utility and route-selection balance','Which selector leads on the same settings?')
    .replace('P165 run checkpoints','Routing explorer checkpoints');
  return header+`<div class="downloads"><a id="ga-export" download="routing.csv">Selection · CSV ↓</a><button id="ga-share" type="button">Copy view link</button></div></div>
    <p>All five models use NeuralUCB within a route. Select a reference model, then compare scores and wins on the same settings. The explorer includes iCEpochGreedyNeuralUCB alongside the four models in the paper’s comparison.</p>
    <details class="ga-guide"><summary>Which algorithms do these labels identify?</summary>
    <p>All five models select actions within a route using NeuralUCB. GNeuralUCB chooses routes by simple UCB. EXPNeuralUCB uses EXP3 and is the comparison baseline. iCEpochGreedyNeuralUCB uses informed epoch-greedy selection.</p>
    <p>CPursuitNeuralUCB uses contextual Pursuit (cmab); iCPursuitNeuralUCB uses informed Pursuit (icmab). These are recorded model classes, not aliases for the standalone CPursuit or iCPursuit policies. The network uses the settings where all five have recorded path histories.</p></details>
    <p id="ga-ledger-link"><a href="#ga-ledger">See how all 1,200 Hybrid settings break down ↓</a></p>
    <div id="latest-explorer">${controls}
    <label class="ga-sample">P159 coverage <select id="ga-sample"><option value="all">Historical matches</option><option value="paper">Paper subset · 143 matches at 3 runs</option></select></label>
    <div class="ga-coverage" id="ga-coverage" aria-label="Matched coverage through each checkpoint"></div>
    <div class="evidence-panel" id="latest-panel">
    <div class="evidence-tabs ga-tabs" id="ga-lenses" role="group" aria-label="Explore routing performance">
      <button type="button" data-lens="selectors">Policy comparison</button><button type="button" data-lens="routes">Route network</button><button type="button" data-lens="threat">Threat matrix</button>
      <button type="button" data-lens="allocator">Allocator map</button><button type="button" data-lens="position">Horizons</button>
      <button type="button" data-lens="trajectory">Checkpoints</button>
    </div><div id="latest-checkpoint-plot"></div>
    <div class="ga-network-detail" hidden>${networkPanel(false)}<div id="ga-path-table"></div></div></div>
    <p class="source-status" id="latest-status"></p></div>
    <div class="ga-panel" id="ga-ledger">
      <div class="ga-ledger-title"><div><p class="eyebrow">Hybrid · P159</p>
        <h3>Which settings can we compare?</h3></div><button class="btn" id="ga-ledger-save" type="button">Coverage · CSV ↓</button></div>
      <p id="ga-ledger-status"></p>
      <div class="ga-ledger-strip" aria-hidden="true"></div>
      <div class="ga-ledger-tabs" role="group" aria-label="Inspect matched evidence">
        <button type="button" data-group="full">All five models</button>
        <button type="button" data-group="standard">CPursuitNeuralUCB + controls</button>
        <button type="button" data-group="informed">iCPursuitNeuralUCB + controls</button>
        <button type="button" data-group="repairs">Separate repairs</button>
        <button type="button" data-group="pending">Neither selector verified</button>
      </div>
      <div id="ga-ledger-detail" aria-live="polite"></div>
    </div>
    <details class="ga-guide"><summary>Which comparisons are available?</summary><p>Positions 1–3, 1–5, 1–8 and 1–10 include 359, 597, 957 and 1,197 historical five-model settings. Of these, 319, 529, 889 and 1,129 have five verified route histories. The original three-position paper subset has 143 matches. These windows overlap. The CSV also includes one matched repair through position 3 and three through positions 5, 8 and 10. Each uses its own Oracle. Each of Chaudhary, QBGP and QuARC has 1,200 settings at ten runs.</p></details>
    </section>`;
}

function disruption(template) {
  return between(template,'<section class="prototype-section" id="threats">','<section class="prototype-section" id="mediation"')
    .replace('Disruption sensitivity','RQ2 · Disruption sensitivity')
    .replace(/<p id="p165-threat-scope">.*?<\/p>/,'<p id="ga-threat-scope"></p>')
    .replace('Mean reward / decision frame','Mean % of Oracle')
    .replace('<div id="mediation-threat-chart">','<label>Comparison <select id="ga-network"><option value="159">Hybrid · five NeuralUCB models</option><option value="native">P141–143 · four paper representatives</option><option value="165">Chaudhary · P165</option><option value="166">QBGP · P166</option><option value="167">QuARC · P167</option></select></label><div id="ga-threat-chart">')
    .replace('<div id="ga-threat-chart">','<label id="ga-support">Coverage <select><option value="all">All matched settings per rule</option><option value="common">Same settings across all rules</option></select></label><div id="ga-rules" role="group" aria-label="Inspect a disruption rule"></div><p id="ga-rule-detail" aria-live="polite"></p><div id="ga-threat-chart">')
    .replace('Within-threat contrast','Robustness under disruption')
    .replace('<div class="table-scroll" id="mediation-threat-delta"></div>','')
    .replace('</aside></div></section>', '</aside></div><div class="card ga-threat-table"><h3>Scores by disruption rule</h3><div class="table-scroll" id="ga-deltas" role="region" aria-label="Threat scores and changes" tabindex="0"></div></div></section>')
    .replace(/<p class="caption">.*?<\/p>/,'<p class="caption">The horizontal axis shows threat categories, not time. Changes from no disruption appear only for shared settings. Hollow diamonds mark individual minima in the paper comparison.</p>')
    .replace('Direction of the reward difference','How low does performance fall?')
    .replace(/<p class="fine">.*?<\/p>/,'<p class="fine"><span id="ga-floor-note"></span></p>');
}

function capacity(template) {
  const header = between(template,'<section class="prototype-section" id="mediation"','<article class="card replay-study-card">')
    .replace('id="mediation" aria-labelledby="mediation-title"','id="capacity" aria-labelledby="capacity-title"')
    .replace('Saved replay · P170 Hybrid','RQ3 · Hybrid P159')
    .replace('id="mediation-title">Changes under M1–M3 mediation','id="capacity-title">Does more replay memory help?')
    .replace('Mediation replay run checkpoints','Capacity checkpoints')
    .replace(/<p>For each policy.*?<\/p>/,'<p>T scales replay memory with the current horizon. Tb scales it with the 4,000-frame base. Compare all three scales while holding allocator, policy and disruption fixed.</p>');
  return header+`<article class="card ga-paper">
  <div class="figure-label"><p class="eyebrow">Matched four-policy comparison</p><span class="unit">Thompson allocation · OnlineAdaptive · Tb</span></div>
  <h3>Only the 10k curve dips</h3>
  <div class="ga-stage"><div id="ga-paper-curves"></div><div class="ga-live"><div id="ga-paper-summary" aria-live="polite"></div>
  <div class="ga-switch" role="group" aria-label="Inspect capacity by horizon"><button data-horizon="0">10k</button><button data-horizon="1">12k</button><button data-horizon="2">Mean</button></div></div></div>
  <p class="caption">The paper averages GNeuralUCB, EXPNeuralUCB, CPursuitNeuralUCB and iCPursuitNeuralUCB. The mean gives equal weight to the two horizons. Changes use unrounded scores. The checkpoint buttons control the individual settings below, not this fixed figure.</p>
  </article><article class="card replay-study-card">
  <div class="figure-label"><p class="eyebrow">Explore matched Hybrid settings</p><span class="unit">Five NeuralUCB models</span></div>
  <div class="mediation-controls" id="ga-capacity-controls">
    <label>Allocator<select name="method"><option>Default</option><option>Dynamic</option><option>Random</option><option value="ThompsonSampling">Thompson sampling</option></select></label>
    <label>Disruption<select name="rule"><option>None</option><option>Stochastic</option><option>Markov</option><option selected>Adaptive</option><option>OnlineAdaptive</option></select></label>
    <label>Selector<select name="policy">${policies.map((model,index)=>'<option'+(index===4?' selected':'')+'>'+model+'</option>').join('')}</select></label>
    <button type="button" id="ga-cap-export">Download settings · CSV</button>
  </div><div id="ga-capacity"></div>
  <p class="caption">Each column is one horizon, not a repeated trial. The range across horizons describes variation, not uncertainty. Select any cell to compare all six memory configurations at that horizon. Color encodes reward relative to Oracle, not statistical significance.</p></article></section>`;
}

function decisions(template) {
  const header = between(template,'<section class="prototype-section" id="decisions">','<div class="mediation-controls">')
    .replace('Historical · Recorded decisions','Decision replay · P165')
    .replace('Recorded route choices<br>and mediation','Inside a routing decision')
    .replace(/<div class="checkpoint-scale".*?<\/div>/,'')
    .replace(/<p>P165 UCB.*?<\/p>/,'<p>Chaudhary · Default · Adaptive · T · ×1 · position 4. Compare any two of the five NeuralUCB models every 100 frames. The network shows the selected route, not a predicted path or attack.</p>');
  return header+`<article class="card" id="ga-recording"><p>Loading saved routing decisions…</p></article>
  <p class="caption">Each model’s score uses cumulative reward and the same Oracle through the selected frame. All five endpoints match corrected P165 results. Single-frame controls are available for models with full public recordings.</p></section>`;
}

function sources(template) {
  return between(template,'<section class="section" id="sources">','<ol class="repro-steps">')+`
  <ol class="repro-steps"><li><h3>Inspect a result</h3><p>Choose a <a href="#findings">routing setting</a> and copy its link, a <a href="#capacity">memory scale</a> or a <a href="#decisions">recorded decision</a>.</p></li>
  <li><h3>Match the denominator</h3><p>Divide cumulative reward by the Oracle reward for the same condition. Multiply by 100 before averaging. A policy can exceed the reference.</p></li>
  <li><h3>Recalculate</h3><p>Use the selection CSVs or the data below. The 3, 5, 8 and 10 checkpoints overlap. They must not be added together.</p></li></ol>
  <div class="sources-list">
  ${[141,142,143].map((id,index)=>`<a href="data/${archive(id)}" download>${["EXP","CMAB","iCMAB"][index]} · P${id}<small>Fixed allocation · native policy records · gzip</small></a>`).join("")}
  <a href="data/ga-p159-coverage.csv" download>Hybrid · all 1,200 settings (CSV)<small>Five policy scores and Oracle reward per frame · 1,197 historical + 3 separate repairs</small></a>
  <a href="data/ga-matched.json" download>Hybrid · matched scores, part 1 (JSON)<small>620 settings · 552 paired route histories</small></a>
  <a href="data/ga-extension.json" download>Hybrid · matched scores, part 2 (JSON)<small>332 matches · prior single-selector scores · 3 separate repairs</small></a>
  <a href="data/ga-control-paths.json" download>Hybrid · recovered comparisons (JSON)<small>21 additional matches · 905 sets of G, EXP3 and Epoch path summaries</small></a>
  <a href="data/ga-readbacks.json" download>Hybrid · additional matched settings (JSON)<small>224 matches · five route histories per setting</small></a>
  <a href="data/ga-paper-rates.json" download>QBGP and QuARC · JSON<small>Per-frame rewards by matched setting, in P165 model order</small></a>
  <a href="data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz" download>Hybrid · controls (gzip)<small>G, EXP, informed Epoch with NeuralUCB and Oracle; use only verified Pursuit scores from the matched and recovered score files</small></a>
  <a href="data/corrected-grids.json" download>External testbeds · JSON<small>P165, P166, P167 · corrected reward summaries</small></a>
  <a href="data/ga-replay.json" download>Chaudhary · corrected Pursuit snapshots<small>Both NeuralUCB variants · 100-frame intervals</small></a>
  <a href="data/latest-findings.json" download>Chaudhary recording · JSON<small>Network, G, EXP, informed Epoch and Oracle only</small></a>
  <a href="https://github.com/pzg8794/quantum-research-exhibit/blob/main/GA-EVIDENCE.md">Reproduction guide<small>Source hashes, matching rules and figure calculations</small></a></div>
  <p class="research-note">All 1,200 Hybrid settings have five policy scores and a matching Oracle. Rankings use 1,197 historical settings. Three Dynamic Adaptive repairs (Tb ×2, positions 2, 4 and 5) are available separately in the coverage table and CSV. The four windows overlap. No results are extrapolated to a different route count.</p></div></section>`;
}

export function buildRoutingPaper(source) {
  const base=buildFairness(source);
  const template=base.body;
  const {primary,external}=routingFindings();
  const body=[opening(template),'<div class="wrap" id="routing">',studyDesign(template),stochastic(template),
    explorer(template),`<details class="ga-guide" id="ga-example"><summary>Fixed allocation at 6k · compare the five disruptions</summary><div class="hero-visual hero-scenario ga-opening ga-pairs">
  <p class="scenario-subtitle">HYBRID · P159 &nbsp; / &nbsp; SELECT A DISRUPTION</p>
  <h3>When does predictive context help?</h3>
  <p class="scenario-intro">Compare CPursuitNeuralUCB with iCPursuitNeuralUCB. Select a threat to compare their shares of Oracle reward. Gaps show informed minus standard Pursuit.</p>
  <div id="ga-pursuit-bars" role="group" aria-label="Compare Hybrid threat settings"></div>
  <div class="scenario-summary" id="ga-opening-stats" aria-live="polite"></div>
  <div id="ga-fixed-models"></div>
  <p class="scenario-caption">Fixed allocation · 6,000 frames · T ×2 · five-position suite. Each row shows a single setting, not a testbed average.</p></div>
</details>`,primary,disruption(template),capacity(template),external,
    decisions(template),'</div>',sources(template)].join('\n');
  if (/Jain|M1–M3|M4 |P170|reservation access|fairness-aware/i.test(body)) throw Error('Unexpected unrelated evidence');
  return {...base,name:'threat-aware-routing.html',title:'Threat-Aware Adaptive Quantum-Network Routing',
    description:'Investigate stochastic disruption, adaptive threats and replay capacity on Hybrid, Chaudhary, QBGP and QuARC.',
    kind:'routing-project threat-aware-routing',body,sections:navigation,
    scripts:['ga-study.mjs?v=11'],styles:['ga-results.css?v=10']};
}
