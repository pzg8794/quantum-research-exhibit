import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

function read(path, hash) {
  const bytes = readFileSync(new URL('../../data/' + path, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  return bytes;
}

const threats = ['none','stochastic','markov','adaptive','onlineadaptive'];
const policies = ['GNeuralUCB','EXPNeuralUCB','CPursuitNeuralUCB','iCPursuitNeuralUCB'];

export function routingData() {
  const source = read('prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz',
    '647338b933ebcd27f0fddef7c373163b00912b792e9d47726031534521a1a55d');
  const cells = new Map();
  for (const line of gunzipSync(source).toString().trim().split('\n')) {
    const {dimensions: row, outcome} = JSON.parse(line);
    if (!['Oracle', ...policies.slice(0,2)].includes(row.policy)) continue;
    assert.equal(row.horizon, 2000*(Number(row.run)+1));
    const key = JSON.stringify([row.allocator,row.replay,row.capacity,threats.indexOf(row.threat),Number(row.run)]);
    if (!cells.has(key)) cells.set(key,{});
    const cell = cells.get(key);
    assert(!Object.hasOwn(cell,row.policy) && Number.isFinite(outcome.reward));
    cell[row.policy] = outcome.reward;
  }
  assert.equal(cells.size,1200);
  const hybrid = [...cells].map(([key,cell]) => {
    assert(cell.Oracle>0 && Object.keys(cell).length===3);
    return [...JSON.parse(key),...policies.slice(0,2).map(model=>100*cell[model]/cell.Oracle)];
  });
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
  return {hybrid,external};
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
  const primary = `<section id="findings" class="section latest-section ga-results">
  <div class="section-head"><div><p class="eyebrow section-num" data-num="03">RQ2 · Hybrid P159</p><h2>Which selector loses ground?</h2></div>
  <p>With the default allocator and base-horizon replay, EXP3 trails G under Adaptive disruption but leads under OnlineAdaptive disruption. Both use NeuralUCB within each route. Try another allocator, or play the saved horizons to see when the lead changes.</p></div>
  <div class="ga-panel evidence-panel" id="ga-hybrid">${views(["Policy reversal","Across threats","Allocator map","Horizon replay"])}<div class="cohort-controls ga-controls">
  ${select('allocator','Allocator',['Default','Dynamic','Random','ThompsonSampling','All'].map(value=>[value,value]))}
  ${select('replay','Replay',[replays[2],replays[1],replays[0]])}
  ${select('count','Positions',[positions[2],positions[3],positions[1],positions[0]])}
  ${select('scale','Capacity scale',[['all','All scales'],[1,'×1'],[1.5,'×1.5'],[2,'×2']])}
  <button type="button">Reset</button></div>
  <div class="ga-output"><p>At positions 1–5 across all scales, G scores 89.58% versus 84.40% for EXP3 under Adaptive, and 88.74% versus 92.48% under OnlineAdaptive.</p></div></div>
  <p class="ga-note">The explorer draws from 1,200 matched Hybrid settings. It uses G, EXP3 and the same-setting Oracle only. The historical Hybrid Pursuit rows are not corrected results and are excluded.</p></section>`;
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
