import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {labels,colors,threatLabels,selectRows,summarize,nativePrefix,jain,threats,routeCheckpoint} from '../latest-model.mjs';

const root=new URL('../',import.meta.url);
const raw=readFileSync(new URL('data/latest-findings.json',root));
const data=JSON.parse(raw);
const html=readFileSync(new URL('index.html',root),'utf8');
assert.ok(html.includes(`data-source-sha256="${createHash('sha256').update(raw).digest('hex')}"`));
assert.equal(data.rows.length,7200);
const csv=readFileSync(new URL('data/latest-outcomes.csv',root),'utf8').trim().split(/\r?\n/).map(line=>line.split(','));
const fields=csv.shift();
assert.equal(csv.length,7200);
for(const[rowIndex,values]of csv.entries())for(const[fieldIndex,field]of fields.entries()){
  const expected=data.rows[rowIndex][field];
  assert.equal(typeof expected==='number'?Number(values[fieldIndex]):values[fieldIndex],expected);
}
assert.deepEqual(Object.keys(labels),data.models);
const selection={allocator:'all',replay:'all',scale:'all',threat:'all',metric:'oracleAttainment'};
const all=summarize(data,selection);
assert.equal(all.conditions,1200);
assert.deepEqual([all.epoch.wins,all.epoch.ties,all.epoch.losses],[629,0,571]);
assert.deepEqual([all.pursuit.wins,all.pursuit.ties,all.pursuit.losses],[741,0,459]);
assert.ok(Math.abs(all.epoch.delta-5.616030522305588)<1e-10);
assert.equal(all.cells.length,25);
assert.ok(all.cells.every(cell=>cell.count===240));
let checked=0;
for(const allocator of ['Default','Dynamic','Random','ThompsonSampling']){
  for(const replay of ['T','Tb'])for(const scale of ['1','1.5','2'])for(const threat of threats){
    const subset=summarize(data,{...selection,allocator,replay,scale,threat});
    assert.equal(subset.conditions,10);
    assert.equal(subset.rows.length,60);
    assert.equal(subset.cells.length,5);
    assert.ok(subset.cells.every(cell=>cell.count===10));
    checked++;
  }
}
for(const frames of [100,1000,4000,10000]){
  for(const row of nativePrefix(data,frames)){
    assert.equal(row.counts.reduce((sum,value)=>sum+value,0),frames);
    assert.ok(row.routeJain>=12.5&&row.routeJain<=100);
    assert.ok(Number.isFinite(row.oracleAttainment));
  }
}
assert.equal(jain([10,0,0,0,0,0,0,0]),12.5);
assert.equal(jain([1,1,1,1,1,1,1,1]),100);
assert.throws(()=>nativePrefix(data,0));
const final=nativePrefix(data,10000);
for(const model of data.native.models){
  assert.equal(model.route.length,10000);
  assert.equal(model.cumulativeReward.length,10000);
  const derived=final.find(row=>row.model===model.model);
  assert.deepEqual(derived.counts,model.routeCounts);
  assert.equal(derived.routeJain,model.routeJain);
  assert.equal(derived.oracleAttainment,model.oracleAttainment);
  const scalar=selectRows(data,{...selection,allocator:'Default',replay:'T',scale:'1',threat:'adaptive'}).find(row=>row.position===4&&row.model===model.model);
  assert.equal(scalar.reward,model.cumulativeReward.at(-1));
}
for(const name of ['latest-explorer.mjs','latest-model.mjs','data/latest-findings.json','data/latest-outcomes.csv']){
  const body=readFileSync(new URL(name,root),'utf8');
  assert.ok(!/\/(?:Users|home|Volumes)\/|127\.0\.0\.1|localhost|drive\.google\.com|provider_id|driveFileId|ya29\.|ghp_|PRIVATE KEY/.test(body),name);
}
assert.ok(!/WebSocket|localStorage|sessionStorage|setInterval/.test(readFileSync(new URL('latest-explorer.mjs',root),'utf8')));
for(const view of ['tradeoff','threats','learning','routes'])assert.ok(html.includes(`id="tab-${view}"`));
assert.equal(new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1])).size,[...html.matchAll(/\bid="([^"]+)"/g)].length);
for (const [through,horizon] of [[3,8000],[5,12000],[8,18000],[10,22000]]) {
  const {conditions,cells,lastHorizon}=routeCheckpoint(data,through);
  assert.equal(conditions,through);
  assert.equal(lastHorizon,horizon);
  assert.equal(cells.length,5);
  for(const cell of cells){
    const saved=data.rows.filter(row=>row.allocator==='Default'&&row.replay==='T'&&row.scale===1&&
      row.threat==='adaptive'&&row.position<=through&&row.model===cell.model);
    assert.equal(saved.length,through);
    assert.equal(cell.count,through);
    assert.equal(cell.value,saved.reduce((sum,row)=>sum+row.oracleAttainment,0)/through);
    assert.equal(cell.rewardPerFrame,saved.reduce((sum,row)=>sum+row.rewardPerFrame,0)/through);
  }
}
for (const [allocator,threat] of [['Dynamic','markov'],['Random','none'],['ThompsonSampling','onlineadaptive']]) {
  const checkpoint=routeCheckpoint(data,8,allocator,threat);
  assert.equal(checkpoint.conditions,8);
  assert.equal(checkpoint.cells.length,5);
  for (const result of checkpoint.cells) {
    const rows=data.rows.filter(row=>row.allocator===allocator&&row.threat===threat&&row.replay==='T'&&
      row.scale===1&&row.position<=8&&row.model===result.model);
    assert.equal(rows.length,8);
    assert.equal(result.value,rows.reduce((sum,row)=>sum+row.oracleAttainment,0)/8);
  }
}
assert.throws(()=>routeCheckpoint(data,4),RangeError);
const elements=new Map();
const document={getElementById(id){
  if(!elements.has(id))elements.set(id,{innerHTML:'',value:'',setAttribute(){},addEventListener(){},querySelectorAll(){return []}});
  return elements.get(id);
}};
const executable=readFileSync(new URL('latest-explorer.mjs',root),'utf8').replace(/^import[^\n]+\n/gm,'').split('async function load(){')[0];
const context={document,labels,colors,threatLabels,summarize,nativePrefix,threats,routeCheckpoint,fixture:data,results:[]};
runInNewContext(executable+`\ndata=fixture;for(const view of ['tradeoff','threats','learning','routes']){state.view=view;render();results.push({view,html:document.getElementById('latest-panel').innerHTML});}`,context);
assert.equal(context.results.length,4);
assert.ok(context.results.every(row=>row.html.includes('<svg')&&!/undefined|NaN|Infinity/.test(row.html)));
assert.ok(context.results.find(row=>row.view==='learning').html.includes('polyline'));
console.log(`PASS: 7,200 outcomes, ${checked} matched filter cohorts, 5 exact native histories, route Jain, source digest, static controls and public-data sanitization`);
