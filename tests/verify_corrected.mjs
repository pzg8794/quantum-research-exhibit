// Independent checks of the published statistics and the capstone endpoints.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read = file => readFileSync(new URL('../'+file,import.meta.url));
const bytes = read('data/corrected-grids.json');
assert.ok(read('corrected.mjs').toString().includes(createHash('sha256').update(bytes).digest('hex')));
const grids = JSON.parse(bytes);
const endpoints = {165:[0,1,1],166:[0,0,0],167:[6,2,6]};
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-9);
const mean = values => values.reduce((a,b)=>a+b,0)/values.length;
for (const [id, expected] of Object.entries(endpoints)){
  for(const k of [3,5,8,10])for(const [i,mode] of ['T','Tb','all'].entries()){
    const {models,study} = grids[id][k][mode];
    assert.equal(study.conditions,k*(i===2?120:60));
    assert.equal(Object.keys(models).length,5);
    assert.equal(new Set(study.evaluated.map(r=>JSON.stringify(r.choice))).size,32);
    const metrics=['oracleGapReduction','threatJain'];
    const targets=metrics.map(m=>Math.max(...study.fixed.map(f=>f[m])));
    const valid=study.evaluated.filter(row=>new Set(Object.values(row.choice)).size===2 &&
      metrics.every((m,j)=>row[m]>=targets[j]-1e-10));
    assert.equal(valid.length,study.qualifiedMixed);
    if(k===10)assert.equal(valid.length,expected[i]);
    const winner=valid.sort((a,b)=>b.threatJain-a.threatJain||b.oracleGapReduction-a.oracleGapReduction)[0];
    if(winner)assert.deepEqual(study.selection,winner);
    else near(study.selection.oracleGapReduction,targets[0]);
    if(id!=='165')continue;
    const rows=grids[id].rates.filter(r=>r[4]<=k && (mode==='all'||mode===r[1]));
    assert.equal(rows.length,study.conditions);
    for(const [model,[attainment,jain,rate]] of Object.entries(models)){
      const j=grids[id].order.indexOf(model), oracle=grids[id].order.indexOf('Oracle');
      near(mean(rows.map(r=>100*r[5][j]/r[5][oracle])),attainment);
      near(mean(rows.map(r=>r[5][j])),rate);
      const means=[...new Set(rows.map(r=>r[3]))].map(t=>mean(rows.filter(r=>r[3]===t).map(r=>r[5][j])));
      near(100*mean(means)**2/mean(means.map(x=>x*x)),jain);
    }
  }
}
console.log('PASS: 36 checkpoint scopes, 1,152 assignments and all P165 derived measures');
