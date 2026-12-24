import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {families,policies} from '../../ga-analysis.mjs';
import assert from 'node:assert/strict';

function read(path, hash) {
  const bytes = readFileSync(new URL('../../data/' + path, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  return bytes;
}

const threats = ['none','stochastic','markov','adaptive','onlineadaptive'];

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
  const hybrid=settings(159,[policies[0],policies[1],policies[4]],false).map(([allocator,mode,size,rule,run,oracle,...rewards])=>
    [allocator,mode,size,rule,run,...rewards.map(value=>100*value/oracle),oracle/(2000*(run+1))]);
  const corrections = JSON.parse(read('ga-matched.json','10bf295d40ff6feb82f58200bfaff0c661b09c701d89674ea4d20e2d2dae564f'));
  const {original,recovered,singles,repairs}=JSON.parse(read('ga-extension.json','825e6ac4283c877d06bedb0ae4799252a23f2c73d3ddf627160baba93c840885'));
  const controls = new Map(hybrid.map(row=>[JSON.stringify(row.slice(0,5)),row.slice(5)]));
  const traces=JSON.parse(read('ga-control-paths.json','0ac2a563d357a237829c3565a8179e31d1116048f12bc3c5ef35f6a5248a1397'));
  const readbacks=JSON.parse(read('ga-readbacks.json','f3a46e0584d2a9a2e7263c1bab95562f800ff1133d4be12a1f716fd373aa129b'));
  assert.deepEqual([readbacks.pairs.length,readbacks.controls.length,readbacks.singles.length],[218,218,0]);
  traces.pairs.push(...readbacks.pairs);
  traces.controls.push(...readbacks.controls);
  const keyOf=row=>JSON.stringify(row.slice(0,5));
  const histories=new Map(traces.controls.map(row=>[keyOf(row),row.slice(5)]));
  const additions=new Map(traces.pairs.map(row=>[keyOf(row),row]));
  assert.equal(histories.size,1123);
  assert.equal(additions.size,239);
  const matched = [...corrections,...original,...recovered,...traces.pairs].map(([allocator,replay,scale,rule,position,pursuit,informed,short,paths])=>{
    const key=[allocator,replay,scale,rule,position];
    const [baseline,exp,epoch,oracle]=controls.get(JSON.stringify(key));
    assert(controls.delete(JSON.stringify(key)) && position<=(short?3:10));
    const routeData=histories.get(keyOf(key));
    if(paths)assert(routeData?.length===3 && histories.delete(keyOf(key)));
    return [...key,baseline,exp,pursuit,informed,oracle,short,paths?[...paths,...routeData]:null,epoch];
  });
  assert.equal(matched.length,1191);
  assert.equal(histories.size,0);
  const partial=singles.filter(row=>{
    const pair=additions.get(keyOf(row));
    if(!pair)return true;
    assert.equal(row[6],pair[3+row[5]]);
    assert(additions.delete(keyOf(row)));
    return false;
  }).map(([allocator,replay,scale,rule,position,selector,score])=>{
    const key=[allocator,replay,scale,rule,position];
    const [baseline,exp,epoch,oracle]=controls.get(JSON.stringify(key));
    assert(controls.delete(JSON.stringify(key)) && [2,3].includes(selector) && Number.isFinite(score));
    return [...key,baseline,exp,selector===2?score:null,selector===3?score:null,oracle,false,null,epoch];
  });
  const separate=repairs.map(([position,oracle,baseline,exp,standard,informed,epoch])=>{
    const key=['Dynamic','Tb',2,3,position];
    assert(controls.delete(JSON.stringify(key)) && [2,4,5].includes(position) && oracle>0);
    return [...key,baseline,exp,standard,informed,oracle/(2000*(position+1)),false,null,epoch];
  });
  const pending=[...controls.keys()].map(key=>JSON.parse(key));
  assert.deepEqual([partial.length,separate.length,pending.length],[6,3,0]);
  assert.equal(additions.size,8);
  assert(partial.every(row=>row[3]===4 && [6,7].includes(row[4]) && row[7]===null && Number.isFinite(row[8])));
  const grids = JSON.parse(read('corrected-grids.json','bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c'));
  const rates=JSON.parse(read('ga-paper-rates.json','531d0af47f433043473529153ed9702b15d161ffe087ab8a798c1e3391a99bd7'));
  const papers={};
  const external = {};
  for (const id of [165,166,167]) {
    external[id] = {};
    papers[id]=(rates[id]??grids[id].rates).map(([allocator,mode,scale,rule,position,values])=>{
      const models=['Oracle',...policies].map(name=>values[grids[165].order.indexOf(name)]);
      assert(models[0]>0 && models.every(Number.isFinite) && threats.includes(rule));
      return [allocator,mode,scale,threats.indexOf(rule),position,...models];
    });
    assert.equal(papers[id].length,1200);
    assert.equal(new Set(papers[id].map(keyOf)).size,1200);
    for (const count of [3,5,8,10]) {
      const checkpoint = external[id][count] = {};
      for (const replay of ['all','T','Tb']) {
        const {models,study} = grids[id][count][replay];
        assert.equal(study.conditions,count*(replay==='all'?120:60));
        const rows=papers[id].filter(row=>row[4]<=count && (replay==='all'||row[1]===replay));
        assert.equal(rows.length,study.conditions);
        checkpoint[replay] = policies.map((model,index)=>{
          const [overall,,,means] = models[model];
          assert(means.length===5 && Math.abs(overall-means.reduce((sum,value)=>sum+value,0)/5)<1e-8);
          for(const [rule,expected] of means.entries()){
            const group=rows.filter(row=>row[3]===rule);
            assert.equal(group.length,rows.length/5);
            const observed=group.reduce((sum,row)=>sum+100*row[6+index]/row[5],0)/group.length;
            assert(Math.abs(expected-observed)<1e-8, 'Mismatched P'+id+' '+model+' '+rule);
          }
          return [overall,...means];
        });
      }
    }
  }
  const chaudhary=papers[165];
  delete papers[165];
  const replay = JSON.parse(read('ga-replay.json','8e9c92b4e68c9eae81edd360e357236922daed547c41a9f05f35769b2f7844f1'));
  const endpoint = chaudhary.find(([method,mode,size,rule,run])=>
    method==='Default' && mode==='T' && size===1 && rule===3 && run===4);
  for (const [model,frames] of Object.entries(replay)) {
    assert.equal(frames.length,100);
    assert.equal(frames.at(-1)[1]/10000,endpoint[6+policies.indexOf(model)]);
  }
  const scale=JSON.parse(read('ga-scale.json','873cf052624c17ec7f738b6b4c795dd56525a1480f307bd39096511f03061d72'));
  return {hybrid,matched,partial,separate,pending,external,native,chaudhary,papers,replay,scale};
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
  const rules=['None','Stochastic','Markov','Adaptive','OnlineAdaptive'].map((name,index)=>[index,name]);
  const primary = `<section id="ga-controls-study" class="section ga-results">
  <div class="section-head"><div><p class="eyebrow">Routing testbeds · Paired shifts</p><h2>Which selector loses ground?</h2></div>
  <p>Change the disruption rule while holding the allocator, replay type, scale and horizon fixed. Each row compares the same settings before and after the change.</p></div>
  <div class="checkpoint-scale" id="shift-checkpoints" role="group" aria-label="Disruption comparison checkpoints"></div>
  <div id="ga-hybrid" class="ga-panel">
    <div class="ga-controls">
      ${select('from','From',[rules[3],...rules.filter(([rule])=>rule!==3)])}
      ${select('to','To',[rules[4],...rules.slice(0,4)])}
      ${select('network','Testbed',[[159,'Hybrid · P159'],[165,'Chaudhary · P165'],[166,'QBGP · P166'],[167,'QuARC · P167']])}
      ${select('allocator','Allocator',[['all','All allocators'],['Default','Default'],['Dynamic','Dynamic'],['Random','Random'],['ThompsonSampling','Thompson sampling']])}
      ${select('replay','Replay',replays)}
      ${select('scale','Capacity',[['all','All scales'],[1,'×1'],[1.5,'×1.5'],[2,'×2']])}
      <button type="button" data-reverse>Swap rules</button><button type="button" data-reset>Reset</button>
    </div>
    <div class="ga-output"></div>
  </div></section>`;
  const external = `<section class="section ga-results" id="cross-testbeds">
  <div class="section-head"><div><p class="eyebrow section-num" data-num="06">External testbeds</p><h2>Does the pattern travel?</h2></div>
  <p>At ten positions, iCPursuitNeuralUCB leads on QBGP. Including the fifth comparator, iCEpochGreedyNeuralUCB narrowly leads on Chaudhary and QuARC. Select a threat to compare the rankings.</p></div>
  <div id="ga-external" class="ga-panel evidence-panel">${views(["Policy rankings","Threat gaps","Checkpoint race"])}<div class="ga-controls">
  ${select('testbed','Testbed',[[165,'Chaudhary · P165'],[166,'QBGP · P166'],[167,'QuARC · P167'],['all','Compare all three']])}
  ${select('threat','Disruption',['All threats','None','Stochastic','Markov','Adaptive','OnlineAdaptive'].map((title,index)=>[index,title]))}
  ${select('replay','Replay',replays)}${select('count','Positions',positions)}${select('first','Compare', [4,3,2,1,0].map(index=>[index,policies[index]]))}${select('second','Against',[1,3,4,2,0].map(index=>[index,policies[index]]))}<button type="button" data-cycle>Pause cycle</button><button type="button">Reset</button></div>
  <div class="ga-output"><p>iCPursuitNeuralUCB: Chaudhary 75.62%, QBGP 76.58%, QuARC 42.26%.</p></div></div>
  <article class="ga-scale card"><div class="figure-label"><p class="eyebrow">Hybrid-S · ten routes</p>
    <a href="data/ga-scale.json" download>Grouped means · JSON ↓</a></div>
    <h3>What changes at ten routes?</h3>
    <p>Compare the three verified controls on MEDIUM and HIGH. The disruption, replay and position controls above also apply here. Historical Pursuit runs are excluded.</p>
    <div id="ga-scale-result"></div>
    <p class="ga-note">Each testbed uses its own Oracle. These are separate experiments, not a controlled change from four routes to ten.</p></article>
  <details><summary>How to read and reproduce these comparisons</summary><p>Each score is the mean of 100 × policy reward / Oracle reward within matched settings. A setting fixes the allocator, replay type, capacity scale, disruption rule and horizon. T scales replay with the current horizon; Tb uses the base horizon. Positions 1–10 span 4,000–22,000 frames in steps of 2,000. Checkpoints are cumulative, not independent samples.</p>
  <p>Each external grid includes four allocators, three scales, two replay types, five threats and ten positions. All five selectors use NeuralUCB within a route. Compare scores within a testbed; the three populations are not pooled.</p>
  <p>Sources: <a href="data/prepared/objects/ab06f3a5bbe1bd5fd64043454a55a4a34d0454fd65ce585289bcd4de88ebfae7.gz">P159 records (gzip)</a> · <a href="data/corrected-grids.json">Corrected P165–167 grids (JSON)</a>. Only the routing reward measures listed above are used.</p></details>
  <template id="ga-values">${JSON.stringify(data).replaceAll('<','\\u003c')}</template></section>`;
  return {primary,external};
}
