import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {families} from '../../ga-analysis.mjs';
import assert from 'node:assert/strict';

function read(path, hash) {
  const bytes = readFileSync(new URL('../../data/' + path, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  return bytes;
}

const threats = ['none','stochastic','markov','adaptive','onlineadaptive'];
const policies = ['GNeuralUCB','EXPNeuralUCB','CPursuitNeuralUCB','iCPursuitNeuralUCB'];

const nativePins = {
  141:'4583f71f6f822e6d308ad61cecb7aed83eabe7aae0fa0c8ea58a4cde632fccb2',
  142:'264f92572d228f96f0b0714110f8702e14a11729fb438f8242ab6d33eeb47dc0',
  143:'cdb21ed70679ef58b778922d87222ab627bcca48875a96a3bf0c362591d5b80e',
  159:'647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d'
};
const routes = JSON.parse(readFileSync(new URL('../../data/prepared/routes.json',import.meta.url))).routes;

export function archive(pipeline) {
  const source = Object.values(routes).find(row=>row.gzipSha256===nativePins[pipeline]);
  assert(/^objects\/[0-9a-f]{64}\.gz$/.test(source.object));
  return 'prepared/'+source.object;
}

function settings(pipeline, models, fixed) {
  const source = read(archive(pipeline),nativePins[pipeline]);
  const cells = new Map();
  for (const line of gunzipSync(source).toString().trim().split('\n')) {
    const {dimensions:row,outcome} = JSON.parse(line);
    if (fixed && row.allocator!=='Default') continue;
    if (row.policy!=='Oracle' && !models.includes(row.policy)) continue;
    const run=Number(row.run);
    assert(Number.isInteger(run) && run>=1 && run<=10 && row.horizon===2000*(run+1));
    assert(['T','Tb'].includes(row.replay) && [1,1.5,2].includes(row.capacity) && threats.includes(row.threat));
    assert(['Default','Random','Dynamic','ThompsonSampling'].includes(row.allocator));
    const key=JSON.stringify([row.allocator,row.replay,row.capacity,threats.indexOf(row.threat),run]);
    if(!cells.has(key)) cells.set(key,{});
    const cell=cells.get(key);
    assert(!Object.hasOwn(cell,row.policy) && Number.isFinite(outcome.reward));
    cell[row.policy]=outcome.reward;
  }
  assert.equal(cells.size,fixed?300:1200);
  return [...cells].map(([key,cell])=>{
    assert(cell.Oracle>0 && Object.keys(cell).length===models.length+1);
    return [...JSON.parse(key),cell.Oracle,...models.map(model=>cell[model])];
  });
}

export function routingData() {
  const native=Object.fromEntries(Object.entries(families).map(([pipeline,models])=>[
    pipeline,settings(pipeline,models,true).map(([,mode,size,rule,run,oracle,...rewards])=>
      [mode,size,rule,run,...rewards.map(value=>100*value/oracle)])
  ]));
  const hybrid=settings(159,policies.slice(0,2),false).map(([allocator,mode,size,rule,run,oracle,...rewards])=>
    [allocator,mode,size,rule,run,...rewards.map(value=>100*value/oracle),oracle/(2000*(run+1))]);
  const corrections = JSON.parse(read('ga-matched.json','6122cbede0ff7d119cb8ec7282b14489f4419443ed3e152010beb9b45a7a2742'));
  const controls = new Map(hybrid.map(row=>[JSON.stringify(row.slice(0,5)),row.slice(5)]));
  const matched = corrections.map(([allocator,replay,scale,rule,position,pursuit,informed,short,paths])=>{
    const key=[allocator,replay,scale,rule,position];
    const [baseline,exp,oracle]=controls.get(JSON.stringify(key));
    assert(controls.delete(JSON.stringify(key)) && position<=(short?3:5));
    return [...key,baseline,exp,pursuit,informed,oracle,short,paths];
  });
  assert.equal(matched.length,491);
  const grids = JSON.parse(read('corrected-grids.json','bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c'));
  const external = {};
  for (const id of [165,166,167]) {
    external[id] = {};
    for (const count of [3,5,8,10]) {
      const checkpoint = external[id][count] = {};
      for (const replay of ['all','T','Tb']) {
        const {models,study} = grids[id][count][replay];
        assert.equal(study.conditions,count*(replay==='all'?120:60));
        checkpoint[replay] = policies.map(model=>{
          const [overall,,,means] = models[model];
          assert(means.length===5 && Math.abs(overall-means.reduce((sum,value)=>sum+value,0)/5)<1e-8);
          return [overall,...means];
        });
      }
    }
  }
  const chaudhary = grids[165].rates.map(([allocator,mode,size,threat,run,rates])=>{
    const scores=['Oracle',...policies].map(model=>rates[grids[165].order.indexOf(model)]);
    assert(scores[0]>0 && scores.every(Number.isFinite) && threats.includes(threat));
    return [allocator,mode,size,threats.indexOf(threat),run,...scores];
  });
  assert.equal(new Set(chaudhary.map(row=>JSON.stringify(row.slice(0,5)))).size,1200);
  return {hybrid,matched,external,native,chaudhary};
}

const select = (name,label,options) => `<label>${label}<select name="${name}">${options.map(([value,title])=>`<option value="${value}">${title}</option>`).join('')}</select></label>`;
const positions = [10,8,5,3].map(value=>[value,'1–'+value]);
const replays = [['all','T + Tb'],['T','T'],['Tb','Tb']];

function views(labels) {
  return `<div class="evidence-tabs ga-tabs" role="group" aria-label="Finding views">${labels.map((label,index)=>
    `<button type="button" data-view="${index}" aria-pressed="${!index}">${label}</button>`).join('')}</div>`;
}

export function routingFindings() {
  const data = routingData();
  const primary = `<section id="ga-controls-study" class="section latest-section ga-results">
  <div class="section-head"><div><p class="eyebrow">Hybrid controls · P159</p><h2>Which selector loses ground?</h2></div>
  <p>At five positions with fixed allocation and Tb replay, EXP3 wins seven of fifteen settings under each adaptive rule, yet the mean lead reverses. Both use NeuralUCB within each route. This panel has separate controls. Play the horizons to see when the lead changes.</p></div>
  <details class="ga-guide"><summary>Explore the 15 paired settings</summary>
  <div class="hero-visual hero-scenario ga-opening ga-pairs"><h3>EXP3 minus G · percentage points</h3>
  <p class="scenario-intro">Teal favors EXP3; blue favors G. Select a setting to inspect both scores. This example fixes allocation, Tb replay and positions 1–5.</p>
  <div class="ga-choice" role="group" aria-label="Paired disruption"><button aria-pressed="true" data-opening="3">Adaptive</button><button aria-pressed="false" data-opening="4">OnlineAdaptive</button></div>
  <div id="ga-pair-stats" class="scenario-summary"></div>
  <div id="ga-tiles"></div><div id="ga-tile-readout" aria-live="polite"></div></div></details>
  <details><summary>Compare the two controls through 10 positions</summary><div class="ga-panel evidence-panel" id="ga-hybrid">${views(["Policy reversal","Across threats","Allocator map","Horizon replay"])}<div class="cohort-controls ga-controls">
  ${select('allocator','Allocator',['Default','Dynamic','Random','ThompsonSampling','All'].map(value=>[value,value]))}
  ${select('replay','Replay',[replays[2],replays[1],replays[0]])}
  ${select('count','Positions',[positions[2],positions[3],positions[1],positions[0]])}
  ${select('scale','Capacity scale',[['all','All scales'],[1,'×1'],[1.5,'×1.5'],[2,'×2']])}
  <button type="button">Reset</button></div>
  <div class="ga-output"><p>At positions 1–5 across all scales, G scores 89.58% versus 84.40% for EXP3 under Adaptive, and 88.74% versus 92.48% under OnlineAdaptive.</p></div></div>
  <p class="ga-note">This extended control series draws from 1,200 matched Hybrid settings. It uses G, EXP3 and the same-setting Oracle only. The historical Hybrid Pursuit rows are not corrected results and are excluded.</p></details></section>`;
  const external = `<section class="section ga-results" id="cross-testbeds">
  <div class="section-head"><div><p class="eyebrow section-num" data-num="06">External testbeds</p><h2>Does the pattern travel?</h2></div>
  <p>At ten positions, informed Pursuit leads the four policies on average on all three testbeds. Its margin over the runner-up is smallest on QuARC. Select a threat to see where the ordering changes.</p></div>
  <div id="ga-external" class="ga-panel evidence-panel">${views(["Policy rankings","Threat gaps","Checkpoint race"])}<div class="ga-controls">
  ${select('threat','Disruption',['All threats','None','Stochastic','Markov','Adaptive','OnlineAdaptive'].map((title,index)=>[index,title]))}
  ${select('replay','Replay',replays)}${select('count','Positions',positions)}<button type="button">Reset</button></div>
  <div class="ga-output"><p>Informed Pursuit: Chaudhary 75.62%, QBGP 76.58%, QuARC 42.26%.</p></div></div>
  <details><summary>How to read and reproduce these comparisons</summary><p>Each score is the mean of 100 × policy reward / Oracle reward within matched settings. A setting fixes the allocator, replay type, capacity scale, disruption rule and horizon. T scales replay with the current horizon; Tb uses the base horizon. Positions 1–10 span 4,000–22,000 frames in steps of 2,000. Checkpoints are cumulative, not independent samples.</p>
  <p>Each external grid includes four allocators, three scales, two replay types, five threats and ten positions. All four selectors use NeuralUCB within a route. Compare scores within a testbed; the three populations are not pooled.</p>
  <p>Sources: <a href="data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz">P159 records (gzip)</a> · <a href="data/corrected-grids.json">Corrected P165–167 grids (JSON)</a>. Only the routing reward measures listed above are used.</p></details>
  <template id="ga-values">${JSON.stringify(data).replaceAll('<','\\u003c')}</template></section>`;
  return {primary,external};
}
