const root = document.getElementById('kernel-explorer');
const methods = ['quantum', 'rbf', 'ridge', 'analytic', 'mean'];
const names = {quantum:'Quantum-kernel SVR',rbf:'RBF-SVR',ridge:'Ridge',analytic:'Analytic plug-in',mean:'Training mean'};
const colors = {quantum:'#7855a0',rbf:'#3b67ad',ridge:'#117e79',analytic:'#b47e2b',mean:'#72818b'};
const state = {coverage:3,noise:0.05,metric:'mae',run:'all',replayNoise:0.05,hops:'all',repeat:'all'};
const fmt = (n,d=5) => n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
let study, replay;

const parameterKeys={coverage:'kcoverage',noise:'knoise',metric:'kmetric',run:'krun',replayNoise:'rnoise',hops:'rhops',repeat:'rseed'};
function remember() {
  const url=new URL(location.href);
  for(const[key,param]of Object.entries(parameterKeys))url.searchParams.set(param,String(state[key]));
  history.replaceState(history.state,'',url);
}
function restore() {
  const params=new URL(location.href).searchParams;
  const allowed={coverage:[1,2,3],noise:[0,.02,.05,.1],metric:['mae','rmse'],run:['all','739','740','741'],replayNoise:[0,.05],hops:['all',...new Set(replay.observations.map(r=>String(r.hops)))],repeat:['all','739','740']};
  for(const[key,param]of Object.entries(parameterKeys)){
    const raw=params.get(param);
    const value=['coverage','noise','replayNoise'].includes(key)?(raw===null?null:Number(raw)):raw;
    if(allowed[key].includes(value))state[key]=value;
  }
  for(const key of ['coverage','noise','metric','run'])document.getElementById('kernel-'+key).value=String(state[key]);
  for(const[id,key]of [['noise','replayNoise'],['hops','hops'],['repeat','repeat']])document.getElementById('replay-'+id).value=String(state[key]);
}

export function errors(rows) {
  if (!rows.length) return null;
  const absolute = rows.map(r=>Math.abs(r.prediction-r.target));
  return {mae:absolute.reduce((a,b)=>a+b,0)/rows.length,rmse:Math.sqrt(absolute.reduce((a,b)=>a+b*b,0)/rows.length),count:rows.length};
}
function selected(noise=state.noise) {
  return study.predictions.filter(r=>r.coverage===state.coverage&&r.noise===noise&&(state.run==='all'||r.run===Number(state.run)));
}
function scores(rows) {
  return methods.map(method=>({method,...errors(rows.filter(r=>r.method===method))}));
}
function svg(label,w=640,h=300) {
  return `<svg class="kernel-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">`;
}
function bars(rows) {
  const max=Math.max(...rows.map(r=>r[state.metric]))*1.15||1;
  let out=svg('Held-out prediction errors for all five estimators. Lower is better.');
  for(let i=0;i<=4;i++){
    const x=184+350*i/4;
    out+=`<path d="M${x},18V248" stroke="#dbe4e8"/><text x="${x}" y="275" text-anchor="middle">${fmt(max*i/4,3)}</text>`;
  }
  rows.forEach((r,i)=>{
    const y=30+i*43;
    out+=`<text x="170" y="${y+19}" text-anchor="end">${names[r.method]}</text><rect x="184" y="${y}" width="${350*r[state.metric]/max}" height="27" rx="3" fill="${colors[r.method]}"/><text class="value" x="${194+350*r[state.metric]/max}" y="${y+19}">${fmt(r[state.metric])}</text>`;
  });
  return out+'</svg>';
}
function sensitivity() {
  const noises=[0,.02,.05,.1];
  const table=noises.map(noise=>scores(selected(noise)));
  const max=Math.max(...table.flat().map(r=>r[state.metric]))*1.1||1;
  let out=svg('Error at the four measured sensor-noise levels for the selected coverage and run scope.',640,310);
  const x=n=>65+490*n/.1,y=n=>245-210*n/max;
  for(let i=0;i<=4;i++)out+=`<path d="M65,${y(max*i/4)}H555" stroke="#dbe4e8"/><text x="54" y="${y(max*i/4)+4}" text-anchor="end">${fmt(max*i/4,3)}</text>`;
  methods.forEach((method,index)=>{
    const points=noises.map((noise,i)=>`${x(noise)},${y(table[i][index][state.metric])}`).join(' ');
    out+=`<polyline points="${points}" fill="none" stroke="${colors[method]}" stroke-width="2.5" stroke-dasharray="${index===0?'none':`${8-index} 3`}"/>`;
    noises.forEach((noise,i)=>out+=`<circle cx="${x(noise)}" cy="${y(table[i][index][state.metric])}" r="4" fill="${colors[method]}"><title>${names[method]}: σ ${noise}, ${fmt(table[i][index][state.metric])}</title></circle>`);
  });
  noises.forEach(noise=>out+=`<text x="${x(noise)}" y="269" text-anchor="middle">${noise.toFixed(2)}</text>`);
  return out+'<text x="310" y="302" text-anchor="middle">Measured sensor noise σ</text></svg>';
}
function legend() {
  return `<div class="legend">${methods.map(m=>`<span><i class="dot" style="background:${colors[m]}"></i>${names[m]}</span>`).join('')}</div>`;
}
function render() {
  const result=scores(selected());
  const best=result.reduce((a,b)=>a[state.metric]<=b[state.metric]?a:b);
  const rows=result.map(r=>{
    const times=study.timings.filter(t=>t.method===r.method&&t.coverage===state.coverage&&t.noise===state.noise&&(state.run==='all'||t.run===Number(state.run)));
    const seconds=times.reduce((a,t)=>a+t.selection_seconds+t.fit_seconds+t.predict_seconds,0)/times.length;
    return `<tr class="${r.method===best.method?'best':''}"><th scope="row">${names[r.method]}</th><td>${fmt(r[state.metric])}</td><td>${r.count}</td><td>${fmt(seconds,5)}</td></tr>`;
  }).join('');
  const target=document.getElementById('kernel-panel');
  target.innerHTML=`<div class="kernel-grid"><article class="card"><p class="eyebrow">Matched held-out comparison</p><h3>${state.metric.toUpperCase()} · ${state.coverage} observed ${state.coverage===1?'link':'links'} · σ ${state.noise.toFixed(2)}</h3>${bars(result)}<p class="caption">${result[0].count} held-out parents per estimator · ${state.run==='all'?'seeds 739, 740 and 741':`seed ${state.run}`} · lower error is better.</p></article><article class="card"><p class="eyebrow">Observation sensitivity</p><h3>Four recorded noise settings</h3>${sensitivity()}${legend()}<p class="caption">Lines connect measured settings. No intermediate noise results are generated.</p></article></div><div class="kernel-insight"><strong>${names[best.method]}</strong> has the lowest ${state.metric.toUpperCase()} in this selected condition: <strong>${fmt(best[state.metric])}</strong>. The comparison queries saved predictions and never fits a model.</div><div class="table-scroll"><table class="kernel-table"><caption>Exact error and recorded local cost · current condition</caption><thead><tr><th>Estimator</th><th>${state.metric.toUpperCase()}</th><th>Test parents</th><th>Mean total seconds / run</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function renderReplay() {
  const rows=replay.observations.filter(r=>r.noise===state.replayNoise&&(state.hops==='all'||r.hops===Number(state.hops))&&(state.repeat==='all'||r.repeat===Number(state.repeat)));
  const metric=errors(rows);
  let chart=svg('Recorded analytic predictions versus simulator fidelity targets for the selected saved-route observations.',640,300);
  const values=rows.flatMap(r=>[r.target,r.prediction]);
  const lo=Math.max(0,Math.floor((Math.min(...values)-.04)*10)/10),hi=Math.min(1,Math.ceil((Math.max(...values)+.04)*10)/10),range=hi-lo||1;
  const x=v=>70+(v-lo)/range*470,y=v=>245-(v-lo)/range*220;
  for(let i=0;i<=4;i++){
    const v=lo+range*i/4;
    chart+=`<path d="M70,${y(v)}H540" stroke="#e0e7eb"/><text x="60" y="${y(v)+4}" text-anchor="end">${v.toFixed(2)}</text><text x="${x(v)}" y="268" text-anchor="middle">${v.toFixed(2)}</text>`;
  }
  chart+=`<path d="M${x(lo)},${y(lo)}L${x(hi)},${y(hi)}" stroke="#8e9ca7" stroke-dasharray="5 4"/>`;
  rows.forEach(r=>chart+=`<circle cx="${x(r.target)}" cy="${y(r.prediction)}" r="5" fill="#117e79" opacity=".75"><title>Route ${r.routeId}, ${r.hops} hops, draw ${r.repeat}: target ${fmt(r.target,6)}, prediction ${fmt(r.prediction,6)}</title></circle>`);
  chart+='<text x="310" y="298" text-anchor="middle">Simulator target fidelity</text><text transform="translate(16 150) rotate(-90)" text-anchor="middle">Analytic prediction</text></svg>';
  document.getElementById('replay-panel').innerHTML=`<div class="kernel-grid"><article class="card">${chart}<p class="caption">Each point is a recorded observation. The dashed line marks exact agreement; overlapping observations share coordinates.</p></article><div><div class="replay-values"><div><strong>${rows.length}</strong><span>selected observations</span></div><div><strong>${fmt(metric.mae)}</strong><span>MAE</span></div><div><strong>${fmt(metric.rmse)}</strong><span>RMSE</span></div></div><p class="research-note">${new Set(rows.map(r=>r.routeId)).size} saved routes · one shared-physics component · σ ${state.replayNoise.toFixed(2)}.</p><details><summary>Inspect the selected observations</summary><div class="table-scroll"><table class="kernel-table"><thead><tr><th>Route</th><th>Hops</th><th>Draw</th><th>Target</th><th>Prediction</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r.routeId}</td><td>${r.hops}</td><td>${r.repeat}</td><td>${fmt(r.target,6)}</td><td>${fmt(r.prediction,6)}</td></tr>`).join('')}</tbody></table></div></details></div></div>`;
}
async function checked(url,expected,schema) {
  const response=await fetch(new URL(url,import.meta.url));
  if(!response.ok)throw Error('Scientific export unavailable.');
  const body=await response.arrayBuffer();
  if(body.byteLength>3000000)throw Error('Scientific export exceeds its bound.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',body)),x=>x.toString(16).padStart(2,'0')).join('');
  if(digest!==expected)throw Error('Scientific export checksum differs.');
  const result=JSON.parse(new TextDecoder().decode(body));
  if(result.schema!==schema)throw Error('Scientific export schema differs.');
  return result;
}
async function load() {
  try {
    [study,replay]=await Promise.all([
      checked('./data/kernel-study.json',root.dataset.sourceSha256,'research-exhibit-kernel/v1'),
      checked('./data/saved-route-study.json',root.dataset.replaySha256,'research-exhibit-replay/v1')
    ]);
    if(study.predictions.length!==14400||study.parents.length!==768||replay.observations.length!==32)throw Error('Scientific scope differs.');
    const select=document.getElementById('replay-hops');
    [...new Set(replay.observations.map(r=>r.hops))].sort((a,b)=>a-b).forEach(h=>select.add(new Option(`${h} ${h===1?'hop':'hops'}`,String(h))));
    restore();
    for(const key of ['coverage','noise','metric','run'])document.getElementById('kernel-'+key).addEventListener('change',event=>{state[key]=['coverage','noise'].includes(key)?Number(event.target.value):event.target.value;remember();render();});
    for(const [id,key] of [['noise','replayNoise'],['hops','hops'],['repeat','repeat']])document.getElementById('replay-'+id).addEventListener('change',event=>{state[key]=key==='replayNoise'?Number(event.target.value):event.target.value;remember();renderReplay();});
    render();renderReplay();
    root.querySelectorAll('[disabled]').forEach(control=>control.disabled=false);
    root.dataset.ready='true';
    document.getElementById('kernel-status').textContent='Verified scientific exports · 14,400 held-out predictions · 32 analytic route observations';
  } catch(error) {
    document.getElementById('kernel-status').textContent='The recorded study could not load. Download the scientific exports below or reload to retry.';
    document.getElementById('kernel-status').setAttribute('role','alert');
    console.error(error);
  }
}
if(root)load();
