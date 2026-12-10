import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {routeCheckpointSummary,savedRouteAt} from '../p165-route-checkpoints.mjs';
import {createHash} from 'node:crypto';
import {assignmentKey,jointPass,prefixMetrics,recordedFrame,replaySelection,threatRewardDeltas,decisionRouteShares,simulateRouteChoices,recordedPair,replayPrefix} from '../mediation-model.mjs';

const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root));
const data=JSON.parse(read('data/mediation-results.json'));
const history=JSON.parse(read('data/mediation-histories.json'));
const latest=JSON.parse(read('data/latest-findings.json'));
const html=read('index.html').toString();
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.ok(html.includes(`id="mediation-explorer" data-source-sha256="${hash(read('data/mediation-results.json'))}"`));
assert.equal(hash(read('data/mediation-histories.json')),data.native.history.sha256);
assert.equal(read('data/mediation-histories.json').length,data.native.history.bytes);
assert.deepEqual(data.qualifications.replayRules,{'1st':'M2','2nd':'M1','3rd':'M3'});
assert.equal(data.replay.aggregate.length,9);assert.equal(data.replay.stages.length,36);assert.equal(data.replay.cohortEfficiency.length,216);
for(const a of data.replay.aggregate){
  const rows=data.replay.stages.filter(r=>r.model===a.model&&r.strategy===a.strategy);
  assert.equal(rows.length,4);assert.equal(rows.reduce((n,r)=>n+r.count,0),1200);
  for(const key of ['beforeJain','afterJain','beforeReward','afterReward','afterOracleAttainment'])assert.ok(Math.abs(rows.reduce((s,r)=>s+r.count*r[key],0)/1200-a[key])<1e-12);
  assert.ok(a.afterJain>a.beforeJain&&a.afterReward>a.beforeReward);
}
for (const through of [3,5,8,10]) {
  for (const series of replayPrefix(data,through)) {
    const source=data.replay.stages.filter(row=>row.model===series.model && row.strategy===series.strategy &&
      row.through<=through);
    assert.equal(series.count,120*through);
    for (const metric of ['beforeJain','afterJain','beforeReward','afterReward','afterOracleAttainment']) {
      const signedMean=source.reduce((sum,row)=>sum+row[metric]*row.count,0)/series.count;
      assert.ok(Math.abs(series[metric]-signedMean)<1e-12);
    }
  }
}
assert.equal(replaySelection(data,'3').length,9);
assert.ok(replaySelection(data,'5','iCPursuitNeuralUCB').every(r=>r.count===240));
const jain=v=>100*v.reduce((a,b)=>a+b,0)**2/(v.length*v.reduce((a,b)=>a+b*b,0));
for(const study of data.retrospective){
  assert.equal(study.conditions,1200);assert.equal(study.evaluated.length,32);
  assert.equal(new Set(study.evaluated.map(r=>assignmentKey(r,data.threats))).size,32);
  assert.equal(study.evaluated.filter(r=>new Set(Object.values(r.choice)).size>1&&jointPass(r,study.jointObjective)).length,study.qualifiedMixed);
  assert.equal(study.qualifiedMixed,study.pipeline===165?11:1);
  assert.ok(jointPass(study.selection,study.jointObjective));
  if(study.pipeline===165)for(const a of study.evaluated){
    const rows=latest.rows.filter(r=>r.model===a.choice[r.threat]);assert.equal(rows.length,1200);
    const means=data.threats.map(t=>rows.filter(r=>r.threat===t).reduce((s,r)=>s+r.rewardPerFrame,0)/240);
    assert.ok(Math.abs(a.threatJain-jain(means))<1e-11);
    assert.ok(Math.abs(a.oracleGapReduction-rows.reduce((s,r)=>s+r.oracleAttainment,0)/1200)<1e-11);
    assert.ok(Math.abs(a.rewardPerFrame-rows.reduce((s,r)=>s+r.rewardPerFrame,0)/1200)<1e-12);
  }
}
const m4Bytes=read('data/m4-checkpoints.json');
const projected=JSON.parse(m4Bytes);
assert.equal(projected.schema,'quantum-research-m4-checkpoints/v1');
assert.ok(html.includes(hash(m4Bytes)));
for(const [checkpoint,studies] of Object.entries(projected.checkpoints)){
  assert.deepEqual(studies.map(row=>row.pipeline),[165,170]);
  for(const study of studies){
    assert.equal(study.conditions,120*Number(checkpoint));
    const original=data.retrospective.find(row=>row.pipeline===study.pipeline);
    assert.deepEqual(study.evaluated.map(row=>row.choice),original.evaluated.map(row=>row.choice));
    assert.equal(study.qualifiedMixed,study.evaluated.filter(row=>
      new Set(Object.values(row.choice)).size>1&&jointPass(row,study.jointObjective)).length);
    assert.equal(study.jointObjective.oracleGapReduction,Math.max(...study.fixed.map(row=>row.oracleGapReduction)));
    assert.equal(study.jointObjective.threatJain,Math.max(...study.fixed.map(row=>row.threatJain)));
    if(study.pipeline===165)for(const record of study.evaluated){
      const rows=latest.rows.filter(row=>row.position<=Number(checkpoint)&&record.choice[row.threat]===row.model);
      assert.equal(rows.length,study.conditions);
      const means=data.threats.map(threat=>rows.filter(row=>row.threat===threat)
        .reduce((sum,row)=>sum+row.rewardPerFrame,0)/(24*Number(checkpoint)));
      assert.ok(Math.abs(record.threatJain-jain(means))<1e-10);
      assert.ok(Math.abs(record.oracleGapReduction-rows.reduce((sum,row)=>sum+row.oracleAttainment,0)/rows.length)<1e-10);
    }
  }
}
assert.equal(history.frames,10000);assert.equal(history.availability.length,10000);assert.equal(history.traces.length,7);
assert.deepEqual(data.native.network,latest.native.network);
assert.deepEqual(history.traces.find(t=>t.id==='M0').route,history.traces.find(t=>t.id==='M1').route);
assert.deepEqual(recordedFrame(data,history,221),data.native.preview);
assert.deepEqual(recordedFrame(data,null,221),data.native.preview);
assert.throws(()=>recordedFrame(data,null,222));assert.throws(()=>recordedFrame(data,history,0));
assert.equal(data.native.preview.mask,174);
assert.deepEqual([data.native.preview.routes.M0,data.native.preview.routes.M2,data.native.preview.routes.M4v1,data.native.preview.routes.M4v2],[0,5,3,0]);
assert.deepEqual([data.native.preview.v1.pursuit,data.native.preview.v1.epoch,data.native.preview.v2.pursuit,data.native.preview.v2.epoch],[7,3,0,2]);
const preview=recordedFrame(data,history,221);
for (const [strategy,version,id,route,available] of [
  ['M1','v1','M1',0,false], ['M2','v1','M2',5,true], ['M3','v1','M3',0,false],
  ['M4','v1','M4v1',3,true], ['M4','v2','M4v2',0,false]
]) {
  const pair=recordedPair(preview,strategy,version);
  assert.deepEqual(pair.routes, [{id:'M0',route:0,available:false},{id,route,available}]);
  assert.equal(pair.proposals,strategy==='M4'?preview[version]:null);
}
assert.throws(()=>recordedPair(preview,'M0','v1'),RangeError);
for (const page of [html, read('routing.html').toString()]) {
  assert.match(page, /id="native-loop"[^>]*checked/);
  for (const id of ['native-mediation','native-play','native-frame']) assert.ok(page.includes(`id="${id}"`));
}
for(const frames of [1,221,1000,10000]){
  const computed=prefixMetrics(history,frames);
  for(const m of computed){assert.equal(m.routeCounts.reduce((s,n)=>s+n,0),frames);assert.ok(Number.isFinite(m.oracleAttainment));assert.ok(m.routeJain>=12.5&&m.routeJain<=100);}
  if(frames===10000)for(const m of computed){const original=data.native.metrics.find(r=>r.id===m.id);assert.deepEqual(m.routeCounts,original.routeCounts);for(const k of ['routeJain','rewardPerFrame','oracleAttainment'])assert.ok(Math.abs(m[k]-original[k])<1e-12);}
}
assert.equal(data.native.v2Pairs.length,4);assert.ok(data.native.v2Pairs.every(p=>p.evaluation.jointPass===false));
assert.equal(data.qualifications.scientificReruns,0);assert.equal(data.qualifications.prototypeFixturesIncluded,false);
assert.deepEqual(threatRewardDeltas(data).map(row=>[row.threat,Number(row.delta.toFixed(4))]),[
  ['none',.0158],['stochastic',.0173],['markov',-.0247],['adaptive',-.0584],['onlineadaptive',.048]
]);
assert.deepEqual(decisionRouteShares(prefixMetrics(history,10000),1),[
  {id:'M0',chosen:2348,decisions:10000,percent:23.48},
  {id:'Epoch',chosen:9810,decisions:10000,percent:98.1}
]);
const example = simulateRouteChoices([7, 7, 0, 4], [
  {nodes: [1, 8, 14]}, {nodes: [1, 2, 7, 14]}, {nodes: [1, 14]}
], 1);
assert.deepEqual(example.map(frame => [frame.shortest.route, frame.balanced.route]), [
  [2, 2], [2, 0], [null, null], [2, 2]
]);
assert.equal(example[2].unrouted, 1);
assert.deepEqual(example[3].balanced.counts, [1, 0, 2]);
assert.equal(example[3].balanced.meanHops, 4/3);
assert.equal(example[3].balanced.routeJain, 60);
for (const frame of simulateRouteChoices(history.availability, data.native.network.routes, 221)) {
  assert.equal(frame.mask, history.availability[frame.frame - 1]);
  for (const run of [frame.shortest, frame.balanced]) {
    assert.ok(run.route === null || frame.mask & (1 << run.route));
    assert.equal(run.counts.reduce((sum,n)=>sum+n,0) + frame.unrouted, frame.frame - 220);
  }
}
assert.equal(simulateRouteChoices(history.availability, data.native.network.routes, 9999).length, 2);
assert.throws(()=>simulateRouteChoices(history.availability, data.native.network.routes, 0), RangeError);
for (const page of [html, read('routing.html').toString()]) {
  assert.match(page, /id="route-sim-loop"[^>]*checked/);
  for (const id of ['route-simulation','route-sim-run','route-sim-step','route-sim-reset','route-sim-loop','route-sim-maps']) {
    assert.ok(page.includes(`id="${id}"`));
  }
}
const recoveredBytes=read('data/p165-route-checkpoints.json');
const recovered=JSON.parse(recoveredBytes);
for(const page of [html, read('routing.html').toString()]){
  assert.ok(page.includes(`id="native-recording" data-source-sha256="${hash(recoveredBytes)}"`));
}
assert.equal(recovered.records.length,10);
const recoveredPolicies=['iCPursuitNeuralUCB','iCEpochGreedyNeuralUCB'];
for(const row of recovered.records){
  for(const model of recoveredPolicies){
    const metrics=row.metrics[model];
    const prepared=latest.rows.find(r=>r.position===row.position&&r.model===model&&r.allocator==='Default'&&r.replay==='T'&&r.scale===1&&r.threat==='adaptive');
    assert.equal(metrics.reward,prepared.rewardPerFrame);
    assert.ok(Math.abs(metrics.attainment-prepared.oracleAttainment)<1e-10);
    assert.equal(metrics.routeCounts.reduce((sum,n)=>sum+n,0),row.frames);
    assert.equal(metrics.routeJain,100*row.frames**2/(8*metrics.routeCounts.reduce((sum,n)=>sum+n*n,0)));
  }
}
for(const through of [3,5,8,10]){
  const view=recovered.playback[through];
  const summary=routeCheckpointSummary(recovered,through);
  assert.deepEqual(summary.map(row=>row.count),[through,through,...Array(3).fill(Math.max(0,through-3))]);
  assert.equal(Boolean(view.availability),through===5);
  for(const model of recoveredPolicies){
    assert.equal(view.route[model].length,view.frames);
    const values=[...view.route[model]].map(Number);
    assert.deepEqual(Array.from({length:8},(_,index)=>values.filter(route=>route===index).length),recovered.records[through-1].metrics[model].routeCounts);
    const endpoint=savedRouteAt(view,model,view.frames);
    assert.equal(endpoint.route,values.at(-1));
    assert.equal(endpoint.available,view.availability?Boolean(view.availability.at(-1)&(1<<endpoint.route)):null);
    assert.throws(()=>savedRouteAt(view,model,view.frames+1),RangeError);
    assert.equal(view.attainment[model].at(-1),recovered.records[through-1].metrics[model].attainment);
  }
}
assert.equal(new Set([3,5,8,10].map(n=>routeCheckpointSummary(recovered,n)[0].r2)).size,4);
for(const p of ['data/mediation-results.json','data/mediation-histories.json','data/p165-route-checkpoints.json','mediation-model.mjs','mediation-explorer.mjs','MEDIATION-SOURCES.md']){
  const text=read(p).toString();assert.ok(!/\/(?:Users|home|Volumes)\/|127\.0\.0\.1|localhost|drive\.google\.com|provider_id|driveFileId|ya29\.|ghp_|PRIVATE KEY/.test(text),p);
}
for(const id of ['threats','mediation','m4-analysis','decisions','m4-study','med-metric','native-frame','mediation-threat-delta','native-route-share'])assert.ok(html.includes(`id="${id}"`));
console.log('PASS: exact M1–M3 mapping, 36 saved batches, 9 weighted replay means, 64 M4 assignments, all32 P165 recomputations, 7 native histories, recorded decisions/proposals, 4 v2 joint gates, privacy and prototype sections');
