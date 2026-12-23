const data = JSON.parse(document.querySelector('#ga-values').content.textContent);
const threats = ['None','Stochastic','Markov','Adaptive','OnlineAdaptive'];
const policies = ['G','EXP3','Pursuit','Informed Pursuit'];
const names = ['Chaudhary','QBGP','QuARC'];
const percent = value => value.toFixed(2)+'%';
const signed = value => (value>0?'+':'')+value.toFixed(2);
const mean = values => values.reduce((sum,value)=>sum+value,0)/values.length;
const bar = (value,index) => `<div class="ga-bar policy-${index}"><b>${policies[index]}</b><span aria-hidden="true"><i style="width:${value/1.4}%"></i></span><strong>${percent(value)}</strong></div>`;
const matrix = (title,headers,rows,dimension='Disruption') => `<div class="ga-scroll" role="region" aria-label="${title}" tabindex="0"><table><caption>${title}</caption>
<thead><tr><th scope="col">${dimension}</th>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
<tbody>${rows.map(([label,...values])=>`<tr><th scope="row">${label}</th>${values.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function horizons(selected, count, threat) {
  const points = Array.from({length:Number(count)}, (_,index)=>{
    const cases = selected.filter(row=>row[3]===threat && row[4]===index+1);
    return [2*(index+2), ...[5,6].map(column=>mean(cases.map(row=>row[column])))];
  });
  const x = index => 38+index*328/(points.length-1);
  const y = value => 156-value;
  const ticks = [0,50,100,140].map(value=>`<path d="M38 ${y(value)}h328" stroke="#d5e2ec"/><text x="31" y="${y(value)+4}" text-anchor="end">${value}</text>`).join('');
  const labels = points.map(([frames],index)=>`<text x="${x(index)}" y="175" text-anchor="middle">${frames}k</text>`).join('');
  const lines = ['#2863a5','#117e79'].map((color,series)=>{
    const coords = points.map((row,index)=>[x(index),y(row[series+1])]);
    return `<polyline points="${coords.join(' ')}" stroke="${color}" stroke-width="2.6" stroke-dasharray="${series?'6 3':'none'}" fill="none"/>${coords.map(([left,top])=>`<circle cx="${left}" cy="${top}" r="3" fill="${color}"/>`).join('')}`;
  }).join('');
  return `<article class="card"><h3>${threats[threat]}</h3>
  <svg viewBox="0 0 390 189" width="100%" role="img" aria-label="${threats[threat]} mean percent of Oracle by frame horizon. Values in the following table." fill="#435969" font-size="12">${ticks}${labels}${lines}</svg>
  <details><summary>Exact horizon values</summary>${matrix('Mean percent of Oracle',['G','EXP3'],points.map(([frames,...values])=>[frames+'k',...values.map(percent)]),'Frames')}</details></article>`;
}

function download(title,headers,rows) {
  const csv = [headers,...rows].map(row=>row.join(',')).join('\r\n');
  return `<a class="btn" download="${title}.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(csv)}">Download selection · CSV ↓</a>`;
}

function hybrid({allocator,replay,count,scale}) {
  const selected = data.hybrid.filter(([strategy,mode,size,,position]) =>
    (allocator==='All'||strategy===allocator) && (replay==='all'||mode===replay) &&
    (scale==='all'||size===Number(scale)) && position<=Number(count));
  const scores = threats.map((name,index)=>{
    const cases = selected.filter(row=>row[3]===index);
    const values = [5,6].map(column=>mean(cases.map(row=>row[column])));
    return {name,values,delta:values[1]-values[0],wins:cases.filter(row=>row[6]>row[5]).length};
  });
  const perThreat = selected.length/5;
  const allocators = ['Default','Dynamic','Random','ThompsonSampling'];
  const heat = allocators.map(strategy=>[strategy,...threats.map((name,index)=>{
    const subset = data.hybrid.filter(([method,mode,size,rule,position])=>
      method===strategy && index===rule && position<=Number(count) &&
      (replay==='all'||mode===replay) && (scale==='all'||size===Number(scale)));
    const gap = mean(subset.map(row=>row[6]-row[5]));
    return `<span class="ga-cell" style="background:rgba(${gap<0?'48,110,184':'20,146,122'},${Math.min(.38,Math.abs(gap)/80)})">${signed(gap)}</span>`;
  })]);
  const exportLink = download('Hybrid-P159',['allocator','replay','scale','threat','position','frames','G_pct','EXP3_pct'],
    selected.map(([method,mode,size,rule,position,baseline,exp])=>[method,mode,size,threats[rule],position,2000*(position+1),baseline,exp]));
  const cards = scores.slice(3).map(({name,values,delta})=>`<article class="card"><h3>${name}</h3>
    <div class="ga-score">${signed(delta)} pp</div><p>EXP3 minus G</p>${values.map(bar).join('')}</article>`).join('');
  return `<p role="status">${selected.length} matched settings · ${perThreat} per threat · mean reward relative to Oracle · bar scale 0–140%</p>
    <div class="grid2">${cards}</div>
    ${matrix('All five threats · same settings for both selectors',['G','EXP3','EXP3 − G','EXP3 wins'],
      scores.map(({name,values,delta,wins})=>[name,...values.map(percent),`<span class="ga-gap" style="--fill:${Math.min(100,Math.abs(delta)*2)}%;--tone:${delta<0?'#dbe9fa':'#c8ede6'}">${signed(delta)} pp</span>`,wins+' / '+perThreat]))}
    <p class="ga-note">Blue gaps favor G; green gaps favor EXP3. A win requires strictly higher reward. The average gap and the number of wins answer different questions.</p>
    ${exportLink}
    ${matrix('Allocator × threat · EXP3 minus G in percentage points',threats,heat,'Allocator')}
    <p class="ga-note">This matrix keeps all four allocators visible. Replay, capacity and position filters apply to every cell. Darker shading indicates a larger absolute gap.</p>
    <h3>How does the gap evolve with the horizon?</h3><p class="ga-note">G (solid blue) and EXP3 (dashed green) · percent of Oracle by frame count. Each point is a separate setting, not a step in a single training run. The Oracle is a reference, not a hard ceiling.</p>
    <div class="grid2">${horizons(selected,count,3)}${horizons(selected,count,4)}</div>`;
}

function external({threat,replay,count}) {
  const sample = Number(count)*(replay==='all'?120:60)/(threat==='0'?1:5);
  const label = threats[Number(threat)-1] ?? 'All threats';
  const summary = [];
  const panels = [165,166,167].map((id,index)=>{
    const scores = data.external[id][count][replay].map(row=>row[Number(threat)]);
    summary.push([id,names[index],replay,count,label,sample,...scores]);
    const ranked = scores.map((score,policy)=>({score,policy})).sort((left,right)=>right.score-left.score);
    return `<article class="card"><p class="eyebrow">P${id} · ${sample} settings</p><h3>${names[index]}</h3>
      <div class="ga-score">${percent(ranked[0].score)}</div><p>${policies[ranked[0].policy]} leads by ${(ranked[0].score-ranked[1].score).toFixed(2)} pp</p>
      ${ranked.map(({score,policy})=>bar(score,policy)).join('')}</article>`;
  });
  const gaps = threats.map((name,index)=>[name,...[165,166,167].map(id=>{
    const models = data.external[id][count][replay];
    const gap = models[3][index+1]-models[1][index+1];
    return `<span class="ga-gap" style="--tone:${gap<0?'#c8ede6':'#e6dff5'};--fill:${Math.min(100,Math.abs(gap)*2)}%">${signed(gap)} pp</span>`;
  })]);
  return `<p role="status">${label} · ${sample} matched settings per testbed · mean reward relative to Oracle · bar scale 0–140%</p>
    <div class="grid3">${panels.join('')}</div>${download("GA-external",["pipeline","testbed","replay","positions_through","threat","settings","G_pct","EXP3_pct","Pursuit_pct","informed_Pursuit_pct"],summary)}${matrix('All threats · informed Pursuit minus EXP3',names,gaps)}
    <p class="ga-note">Positive gaps favor informed Pursuit. The table keeps all five threats visible for the selected replay and positions.</p>`;
}

for (const [selector,render] of [['#ga-hybrid',hybrid],['#ga-external',external]]) {
  const panel = document.querySelector(selector);
  const controls = [...panel.querySelectorAll('select')];
  const refresh = () => {
    panel.querySelector('.ga-output').innerHTML = render(Object.fromEntries(controls.map(control=>[control.name,control.value])));
  };
  panel.addEventListener('change',refresh);
  panel.querySelector('button').addEventListener('click',()=>{
    for (const control of controls) control.selectedIndex=0;
    refresh();
  });
  refresh();
}
