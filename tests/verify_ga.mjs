import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {routingData} from '../tools/portfolio/routing-findings.mjs';

const data = routingData();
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
