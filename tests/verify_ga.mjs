import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {routingData} from '../tools/portfolio/routing-findings.mjs';

import {compareNative,cohortRows,matchedRows,trajectory,paperFigures,selectMatched,routeSummary,commonThreats} from '../ga-analysis.mjs';

const data = routingData();
const {fixedScores,replayMeans,horizonMean}=paperFigures(data.matched);
const all={allocator:'all',replay:'all',scale:'all',threat:'all'};
assert.equal(new Set(data.matched.map(row=>JSON.stringify(row.slice(0,5)))).size,491);
for(const [count,settings,paths,common] of [[3,143,30,22],[5,491,79,90]]) {
  const sample=selectMatched(data.matched,count,all);
  assert.equal(sample.length,settings);
  assert.equal(sample.filter(row=>row[11]).length,paths);
  assert.equal(routeSummary(sample,count,'all').settings,paths);
  const flat=matchedRows(data.matched,count,all);
  assert.equal(flat.length,settings*4);
  assert.equal(matchedRows(data.matched,count,all,true).length,paths*4);
  const scores=[0,1,2,3].map(policy=>(
    flat.filter(row=>row.policy===policy).reduce((total,row)=>total+row.oracleAttainment,0)/settings
  ).toFixed(2));
  assert.deepEqual(scores,count===3?['72.62','73.37','72.59','71.40']:['81.25','80.41','81.54','80.40']);
  const shared=commonThreats(data.matched,count);
  for(const rule of [0,1,2,3,4])assert.equal(shared.filter(row=>row[3]===rule).length,common);
  for(const row of sample){
    assert(row[4]<=count && row.slice(5,10).every(Number.isFinite));
    if(row[11])for(const [index,[shares,points]] of row[11].entries()){
      assert.equal(shares.length,4);
      assert.equal(points.length,4);
      assert(Math.abs(shares.reduce((sum,value)=>sum+value)-100)<1e-7);
      assert(Math.abs(points.reduce((sum,value)=>sum+value)-row[7+index])<1e-7);
    }
  }
  const stochastic=selectMatched(sample,count,{...all,threat:'stochastic'});
  assert(stochastic.length>0 && routeSummary(stochastic,count,'all')===null);
  for(const replay of ['T','Tb','all']){
    for(const allocator of ['Default','Dynamic','ThompsonSampling','Random','all']){
      for(const scale of ['all','1','1.5','2']){
        const cases=selectMatched(sample,count,{allocator,replay,scale,threat:'all'});
        assert(cases.every(row=>(allocator==='all'||row[0]===allocator)&&(replay==='all'||row[1]===replay)&&(scale==='all'||row[2]===+scale)));
        const summary=routeSummary(cases,count,'all');
        assert.equal(summary?.settings??0,cases.filter(row=>row[11]).length);
      }
    }
  }
}
for(const count of [8,10])assert.equal(selectMatched(data.matched,count,all).length,0);
assert.equal(selectMatched(data.matched,3,{...all,allocator:'Default',replay:'Tb'}).length,0);
assert.equal(selectMatched(data.matched,5,{...all,allocator:'Default',replay:'Tb'}).length,75);
assert.equal(data.matched.filter(row=>row[7]>row[8]).length,265);
assert.equal(data.matched.filter(row=>row[8]>row[7]).length,226);
console.log('PASS: 491 four-way settings, 79 paired path attributions, matched 3/5 suites and common threats');
const paper=compareNative(data.native,3);
assert.deepEqual(Object.fromEntries(paper.map(row=>[row.model,row.means[1].toFixed(2)])),{
  CPursuit:'89.92',CEpsilonGreedy:'87.91',iCEpsilonGreedy:'87.75',GNeuralUCB:'85.78',
  EXPNeuralUCB:'78.49',EXPUCB:'75.64',CEXP4:'69.26',CThompsonSampling:'65.72',iCPursuit:'67.18',
  iCThompsonSampling:'65.73',CEpochGreedy:'37.49',iCEpochGreedy:'37.24',iCEXP4:'36.85'
});
for(const [model,average,floor] of [['CPursuit','87.72','77.37'],['iCEpsilonGreedy','86.29','80.98'],['EXPNeuralUCB','81.83','18.01'],['EXPUCB','74.94','68.75']]){
  const match=paper.find(row=>row.model===model);
  assert.equal(match.average.toFixed(2),average);
  assert.equal(match.floor.toFixed(2),floor);
}
assert.deepEqual(fixedScores[1].map((score,index)=>(score-fixedScores[0][index]).toFixed(2)),['0.00','-10.04','8.73','0.65','2.19']);
assert.deepEqual(horizonMean.map(score=>score.toFixed(2)),['84.21','84.12','92.35']);
assert.deepEqual([1,2].map(index=>(horizonMean[index]-horizonMean[index-1]).toFixed(2)),['-0.08','8.23']);
assert(replayMeans[0][0]>replayMeans[0][1] && replayMeans[1][0]<replayMeans[1][1]);
const fullGrid=cohortRows(data.chaudhary);
for(const replay of ['T','Tb','all']){
  for(const scale of ['all','1','1.5','2']) for(const count of [3,5,8,10]){
    const expected=count*(replay==='all'?2:1)*(scale==='all'?3:1);
    const rows=compareNative(data.native,count,replay,scale);
    assert.equal(rows.length,13);
    assert(rows.every(row=>row.count===expected && row.means.every(Number.isFinite) && row.floor<=row.average));
  }
  for (const [index,threat] of ['all','none','stochastic','markov','adaptive','onlineadaptive'].entries()){
    const result=trajectory(fullGrid,{replay,threat,scale:'all',allocator:'all',metric:'oracleAttainment'});
    assert.equal(result.series.length,4);
    for(const series of result.series) for(const point of series.points){
      assert.equal(point.settings,point.count*(replay==='all'?120:60)/(index===0?1:5));
      assert(Math.abs(point.value-data.external[165][point.count][replay][series.policy][index])<1e-9);
    }
  }
}
console.log('PASS: all 13 stochastic means, four adversarial means and floors, Hybrid summary figures and 288 corrected checkpoint scores');
const keys = new Set(data.hybrid.map(row=>JSON.stringify(row.slice(0,5))));
assert.equal(keys.size,1200);
const source = readFileSync(new URL('../data/latest-findings.json',import.meta.url));
const hash = createHash('sha256').update(source).digest('hex');
assert(readFileSync(new URL('../ga-recording.mjs',import.meta.url),'utf8').includes(hash));
const native = JSON.parse(source).native;
const corrected = JSON.parse(readFileSync(new URL('../data/corrected-grids.json',import.meta.url)))['165'];
const rates = corrected.rates.find(([allocator,mode,scale,threat,position]) =>
  allocator==='Default' && mode==='T' && scale===1 && threat==='adaptive' && position===4)[5];
for (const name of ['Oracle','GNeuralUCB','EXPNeuralUCB']) {
  const trace = native.models.find(row=>row.model===name);
  const totals = name==='Oracle'?native.oracleCumulativeReward:trace.cumulativeReward;
  assert.equal(totals.length,10000);
  assert(Math.abs(totals.at(-1)/10000-rates[corrected.order.indexOf(name)])<1e-12);
  if(name!=='Oracle') {
    assert.equal(trace.route.length,10000);
    assert(trace.route.every(index=>native.network.routes[index]));
  }
}
for (const [threat,delta] of [[3,'-5.18'],[4,'3.74']]) {
  const pairs=data.hybrid.filter(([method,replay,,rule,run])=>method==='Default'&&replay==='Tb'&&rule===threat&&run<=5);
  assert.equal(pairs.length,15);
  assert.equal(pairs.filter(row=>row[6]>row[5]).length,7);
  assert.equal((pairs.reduce((sum,row)=>sum+row[6]-row[5],0)/15).toFixed(2),delta);
}
for (const cutoff of [3,5,8,10]) {
  for (const method of ['Default','Dynamic','Random','ThompsonSampling']) for(let rule=0;rule<5;rule++) {
    const selection=data.hybrid.filter(([allocator,,,threat,run])=>method===allocator&&rule===threat&&run<=cutoff);
    assert.equal(selection.length,6*cutoff);
  }
}
const panels = {};
globalThis.document = {querySelector(selector) {
  if (selector==='#ga-values') return {content:{textContent:JSON.stringify(data)}};
  const panel = panels[selector] = {controls:Object.entries({replay:"all",count:"10",threat:"0",allocator:"All",scale:"all"}).map(([name,value])=>({name,value})), output:{}};
  return {
    querySelectorAll:target=>target==="select"?panel.controls:[],
    querySelector:target=>target==='button'?{addEventListener(){}}:panel.output,
    addEventListener(event,listener){panel[event]=listener;}
  };
}};
await import('../ga-explorer.mjs');
function render(selector,values) {
  const panel = panels[selector];
  for (const control of panel.controls) control.value=String(values[control.name]);

  panel.change();
  assert.doesNotMatch(panel.output.innerHTML,/NaN|Infinity|undefined/);
  return panel.output.innerHTML;
}
for (const replay of ['T','Tb','all']) for (const count of [3,5,8,10]) {
  for (const allocator of ['All','Random','Dynamic','Default','ThompsonSampling']) for (const scale of ['all',1,1.5,2]) {
    const html = render('#ga-hybrid',{replay,count,allocator,scale});
    assert.equal(html.match(/class="ga-cell"/g).length,20);
    const csv = decodeURIComponent(html.match(/charset=utf-8,([^"]+)/)[1]);
    const expected = 5*count*(allocator==='All'?4:1)*(scale==='all'?3:1)*(replay==='all'?2:1);
    assert.equal(csv.split('\r\n').length,expected+1);
    assert.equal(html.match(/<circle /g).length,2*count);
  }
  for (let threat=0;threat<=5;threat++) {
    const html = render('#ga-external',{replay,count,threat});
    assert.equal(html.match(/ga-bar policy-/g).length,12);
  }
}
const home = render('#ga-hybrid',{replay:'Tb',count:5,allocator:'Default',scale:'all'});
for (const score of ['89.58','84.40','88.74','92.48']) assert(home.includes(score+'%'));
const full = render('#ga-external',{replay:'all',count:10,threat:0});
for (const score of ['75.62','76.58','42.26']) assert(full.includes(score+'%'));
console.log('PASS: 240 Hybrid selections and 72 cross-testbed selections');

const timers=new Set();
const callbacks=new Map();
class Control {
  constructor() { this.dataset={}; }
  setAttribute(name,value) { this[name]=value; }
  addEventListener(name,handler) { this[name]=handler; }
  replaceChildren(...items) { this.items=items; }
}
globalThis.document={createElement:()=>new Control(),addEventListener(){}};
globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
globalThis.IntersectionObserver=class {
  constructor(callback) { this.callback=callback; }
  observe(zone) { callbacks.set(zone,visible=>this.callback([{target:zone,isIntersecting:visible}])); }
  unobserve(zone) { callbacks.delete(zone); }
};
globalThis.setInterval=(handler,duration)=>{
  assert.equal(duration,3500);
  timers.add(handler);
  return handler;
};
globalThis.clearInterval=handler=>timers.delete(handler);
const {createCheckpointCycle,mountCheckpoint}=await import('../checkpoint-cycle.mjs');
const pairedClock=createCheckpointCycle([3,5]);
const zone=new Control();
const fullZone=new Control();
const panel=new Control();
const unmount=pairedClock.mountCheckpoint(panel,zone,()=>{});
mountCheckpoint(new Control(),fullZone,()=>{});
assert.equal(timers.size,0);
callbacks.get(zone)(true);
callbacks.get(fullZone)(true);
const tick=()=>timers.forEach(handler=>handler());
tick();
assert.equal(zone.dataset.activeCheckpoint,3);
assert.equal(fullZone.dataset.activeCheckpoint,3);
tick();
assert.equal(zone.dataset.activeCheckpoint,5);
assert.equal(fullZone.dataset.activeCheckpoint,5);
panel.items[1].click();
tick();
assert.equal(zone.dataset.activeCheckpoint,3);
assert.equal(fullZone.dataset.activeCheckpoint,8);
panel.items.at(-1).click();
tick();
assert.equal(zone.dataset.activeCheckpoint,5);
assert.equal(fullZone.dataset.activeCheckpoint,10);
unmount();
callbacks.get(fullZone)(false);
assert.equal(timers.size,0);
assert.throws(()=>pairedClock.selectCheckpoint(8),RangeError);
console.log('PASS: independent 3/5 and 3/5/8/10 cycles, pause, restart, visibility and teardown');
