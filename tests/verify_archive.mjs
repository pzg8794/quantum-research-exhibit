import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../'+name, import.meta.url),'utf8');
const overview = read('projects.html');
const projects = ['asl','rna','readmission','equitas','diagnosis','smart-meter','java-gui','vacation','road-safety'];
for (const project of projects) {
  const file = project+'.html', body = read(file);
  assert.ok(overview.includes('href="'+file+'"'), file);
  assert.ok(body.includes('href="projects.html#archive"'));
  assert.equal((body.match(/<h1>/g)||[]).length,1);
  assert.ok(body.includes('/'+project+'-cover.png'));
  assert.ok(readFileSync(new URL('../'+project+'-cover.png',import.meta.url)).length>0);
  for (const [,src] of body.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (src.startsWith('#') || src.startsWith('https://')) continue;
    assert.ok(read(src.split('#')[0]).length,src);
  }
}
const access = JSON.parse(read('data/poster-evidence.json')).access;
assert.equal(access.length,4);
for (const row of access) {
  assert.equal(row.offered.steady+row.offered.bursty,250);
  assert.equal(row.awarded.steady+row.awarded.bursty,128);
}
for(const group of ['steady','bursty']){
  const sum = key => access.reduce((total,r)=>total+r[key][group],0);
  const n=sum('awarded'), d=sum('offered');
  assert.ok(overview.includes((100*n/d).toFixed(1)+'% of '+group));
  assert.ok(overview.includes('('+n+'/'+d+')'));
}
const reports=read('readmission.html');
// Class 1 confusion counts from the two archived DSCI 633 V2 reports, not macro averages.
for (const [tn,fp,fn,tp] of [[2393,20,494,41],[2056,357,331,204]]) {
  for(const value of [tp/(tp+fn), tp/(tp+fp), (tp+tn)/(tn+fp+fn+tp)])
    assert.ok(reports.includes('<td>'+(100*value).toFixed(1)+'%</td>'));
}
const predictions=JSON.parse(read('data/kernel-study.json')).predictions.filter(x=>x.coverage===1);
for(const noise of new Set(predictions.map(p=>p.noise))){
  const errors=new Map();
  for(const p of predictions.filter(p=>p.noise===noise)){
    if(!errors.has(p.method)) errors.set(p.method,[]);
    errors.get(p.method).push(Math.abs(p.prediction-p.target));
  }
  const means=Array.from(errors,([method,values])=>{
    assert.equal(values.length,240);
    return [method,values.reduce((a,b)=>a+b)/values.length];
  });
  assert.equal(means.sort((a,b)=>a[1]-b[1])[0][0],'ridge');
}
const rows=read('data/ga-p159-coverage.csv').trim().split('\n').slice(1).map(x=>x.split(',')).filter(r=>r[0]==='full');
for(const [limit,n,leader] of [[5,597,2],[10,1197,4]]){
  const batch=rows.filter(r=>Number(r[5])<=limit);
  assert.equal(batch.length,n);
  const sums=[0,1,2,3,4].map(i=>batch.reduce((s,r)=>s+Number(r[i+7]),0));
  assert.equal(sums.indexOf(Math.max(...sums)),leader);
}
console.log('PASS: 9 archive entries, access rates, readmission denominators, kernel and routing comparisons');
