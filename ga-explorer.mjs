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

function replayPanel(selected,count,rule) {
  const buttons = threats.map((name,index)=>`<button type="button" data-rule="${index}" aria-pressed="${index===rule}">${name}</button>`).join('');
  return `<div class="ga-switch" role="group" aria-label="Replay disruption">${buttons}</div>
    <div class="ga-stage"><div>${horizons(selected,count,rule)}</div>
    <div class="ga-live"><p class="eyebrow">Saved horizons · ${threats[rule]}</p>
    <div data-readout></div>${transport(count,'Horizon position')}</div></div>
    <p class="ga-note">Each point represents a separate horizon, not a frame in a single run. Solid blue: G. Dashed green: EXP3. Both scores are percentages of the matched Oracle.</p>`;
}

function transport(length,label) {
  return `<div class="ga-transport"><button type="button" data-play>▶ Play</button><input type="range" min="1" max="${length}" value="1" aria-label="${label}"><output></output></div>`;
}

function reversal(scores) {
  const pair=scores.slice(3);
  const changes=pair[0].delta*pair[1].delta<0;
  const endpoints=pair.flatMap(row=>row.values);
  const floor=Math.max(0,Math.min(...endpoints)-4);
  const top=Math.max(...endpoints)+4;
  const y=value=>35+164*(top-value)/(top-floor);
  return `<div class="ga-stage"><div class="ga-slope">
    <svg viewBox="0 0 460 238" role="img" aria-label="Change in policy means between disruption rules. Exact scores are printed at both endpoints.">
    <g fill="#415b70" font-size="13" font-weight="650" text-anchor="middle"><text x="126" y="18">Adaptive</text><text x="334" y="18">OnlineAdaptive</text></g>
    <path d="M126 32V204 M334 32V204" stroke="#cedde5" stroke-width="2"/>
    ${['#2863a5','#117e79'].map((tone,index)=>{
      const heights=pair.map(row=>y(row.values[index]));
      return `<path d="M126 ${heights[0]} L334 ${heights[1]}" stroke="${tone}" stroke-width="4" stroke-dasharray="${index?'8 4':'none'}"/>
      ${pair.map((row,side)=>{
        const height=heights[side];
        const offset=Math.abs(height-y(row.values[1-index]))<23?(row.values[index]>row.values[1-index]||(!row.delta&&!index)?-12:12):0;
        return `<rect x="${side?329:121}" y="${height-5}" width="10" height="10" rx="${index?1:5}" fill="${tone}"/>
        <text x="${side?345:115}" y="${height+offset+5}" font-size="13" text-anchor="${side?'start':'end'}" font-weight="700" fill="${tone}">${policies[index]} ${percent(row.values[index])}</text>`;
      }).join('')}`;
    }).join('')}<text x="230" y="228" text-anchor="middle" fill="#556b80" font-size="12">Mean reward relative to Oracle · scaled to selection</text></svg></div>
    <div class="ga-live"><p class="eyebrow">EXP3 minus G · change in gap</p><strong>${signed(pair[1].delta-pair[0].delta)} pp</strong>
    <h3>${changes?'The lead changes hands':pair.some(row=>row.delta===0)?'At least one tie':'The leader holds'}</h3>
    <p>${pair.map(row=>row.delta===0?`Tie under ${row.name}.`:`${row.delta>0?'EXP3':'G'} leads by ${Math.abs(row.delta).toFixed(2)} points under ${row.name}.`).join(' ')}</p>
    <button type="button" data-view="3">Explore by horizon →</button></div></div>`;
}

function hybrid({allocator,replay,count,scale},rule=3) {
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
    return `<button type="button" class="ga-cell" data-strategy="${strategy}" data-threat="${index}" aria-label="${strategy} ${name} ${signed(gap)} points" style="background:rgba(${gap<0?'48,110,184':'20,146,122'},${Math.min(.38,Math.abs(gap)/80)})">${signed(gap)}</button>`;
  })]);
  const exportLink = download('Hybrid-P159',['allocator','replay','scale','threat','position','frames','G_pct','EXP3_pct'],
    selected.map(([method,mode,size,rule,position,baseline,exp])=>[method,mode,size,threats[rule],position,2000*(position+1),baseline,exp]));
  const cards = scores.slice(3).map(({name,values,delta})=>`<article class="card"><h3>${name}</h3>
    <div class="ga-score">${signed(delta)} pp</div><p>EXP3 minus G</p>${values.map(bar).join('')}</article>`).join('');
  return `<p role="status">${selected.length} matched settings · ${perThreat} per threat · mean reward relative to Oracle · bar scale 0–140%</p>
    <div data-pane="0">${reversal(scores)}<details><summary>Compare exact scores</summary><div class="grid2">${cards}</div></details></div>
    <div data-pane="1">
    ${matrix('All five threats · same settings for both selectors',['G','EXP3','EXP3 − G','EXP3 wins'],
      scores.map(({name,values,delta,wins})=>[name,...values.map(percent),`<span class="ga-gap" style="--fill:${Math.min(100,Math.abs(delta)*2)}%;--tone:${delta<0?'#dbe9fa':'#c8ede6'}">${signed(delta)} pp</span>`,wins+' / '+perThreat]))}
    <p class="ga-note">Blue gaps favor G; green gaps favor EXP3. A win requires strictly higher reward. The average gap and the number of wins answer different questions.</p>
    </div><div data-pane="2"><p>Choose a cell to inspect that allocator and threat in the horizon replay.</p>
    ${matrix('Allocator × threat · EXP3 minus G in percentage points',threats,heat,'Allocator')}
    <p class="ga-note">This matrix keeps all four allocators visible. Replay, capacity and position filters apply to every cell. Darker shading indicates a larger absolute gap.</p>
    </div><div data-pane="3">${replayPanel(selected,count,rule)}</div>${exportLink}`;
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
    <div data-pane="0"><div class="grid3">${panels.join('')}</div></div><div data-pane="2"><p class="ga-note">Cumulative positions · each checkpoint includes the earlier settings. Bars show mean reward relative to Oracle.</p>${transport(4,"Checkpoint")}<div class="grid3" data-race></div></div><div data-pane="1">${download("GA-external",["pipeline","testbed","replay","positions_through","threat","settings","G_pct","EXP3_pct","Pursuit_pct","informed_Pursuit_pct"],summary)}${matrix('All threats · informed Pursuit minus EXP3',names,gaps)}
    <p class="ga-note">Positive gaps favor informed Pursuit. The table keeps all five threats visible for the selected replay and positions.</p></div>`;
}

for (const [selector,render] of [['#ga-hybrid',hybrid],['#ga-external',external]]) {
  const panel = document.querySelector(selector);
  const controls = [...panel.querySelectorAll('select')];
  let view=0;
  let rule=3;
  let timer;
  const values=()=>Object.fromEntries(controls.map(control=>[control.name,control.value]));
  const output=panel.querySelector('.ga-output');
  const stop=()=>{
    clearInterval(timer);
    timer=null;
    const play=panel.querySelector('[data-play]');
    if (play) play.textContent='▶ Play';
  };
  function seek(position) {
    const {allocator,replay,scale,threat}=values();
    const slider=panel.querySelector('input[type=range]');
    slider.value=position;
    if (selector==='#ga-external') {
      const checkpoint=[3,5,8,10][position-1];
      panel.querySelector('output').textContent='1–'+checkpoint;
      const card=document.createElement('div');
      card.innerHTML=external({count:checkpoint,replay,threat});
      panel.querySelector('[data-race]').innerHTML=card.querySelector('.grid3').innerHTML;
      return;
    }
    const cases=data.hybrid.filter(([strategy,mode,size,disruption,run])=>
      (allocator==='All'||strategy===allocator)&&(replay==='all'||mode===replay)&&
      (scale==='all'||size===Number(scale))&&disruption===rule&&run===position);
    const scores=[5,6].map(column=>mean(cases.map(row=>row[column])));
    const delta=scores[1]-scores[0];
    panel.querySelector('output').textContent=position+' / '+slider.max;
    panel.querySelector('[data-readout]').innerHTML=`<strong>${(position+1)*2},000 frames</strong>
      ${scores.map(bar).join('')}<p>${delta===0?'Tie':(delta>0?'EXP3':'G')+' leads by '+Math.abs(delta).toFixed(2)+' pp'} · ${cases.length} settings</p>`;
    panel.querySelectorAll('[data-pane="3"] circle').forEach((point,index)=>{
      point.setAttribute('r',index%Number(slider.max)===position-1?6:3);
    });
  }
  function refresh() {
    stop();
    output.innerHTML=render(values(),rule);
    panel.querySelectorAll('.ga-tabs button').forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.view)===view));
    panel.querySelectorAll('[data-pane]').forEach(pane=>{pane.hidden=Number(pane.dataset.pane)!==view;});
    if (selector==='#ga-hybrid') {
      controls.find(control=>control.name==='allocator').disabled=view===2;
      if(view===2) {
        panel.querySelector('[role=status]').textContent='All four allocators · blue favors G, green favors EXP3 · select a cell for its saved horizons';
        panel.querySelector('a[download]').remove();
      }
    }
    const racing=selector==='#ga-external'&&view===2;
    const count=controls.find(control=>control.name==='count');
    count.disabled=racing;
    if (racing) {
      panel.querySelector('[role=status]').textContent='Checkpoint race · positions 1–3, 1–5, 1–8 and 1–10 · bar scale 0–140%';
      panel.querySelector('a[download]').remove();
    }
    if (racing||view===3) seek(1);
  }
  panel.addEventListener('change',event=>{if(event?.target?.type!=='range') refresh();});
  panel.addEventListener('input',event=>{
    if(event.target.type==='range'){stop();seek(Number(event.target.value));}
  });
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button) return;
    const action=button.dataset;
    if('play' in action) {
      if(timer) return stop();
      const slider=panel.querySelector('input[type=range]');
      if(slider.value===slider.max) seek(1);
      button.textContent='Ⅱ Pause';
      timer=setInterval(()=>{
        seek(Number(slider.value)+1);
        if(slider.value===slider.max) stop();
      },1700);
      return;
    }
    if('view' in action) view=Number(action.view);
    else if('strategy' in action) {
      controls.find(control=>control.name==='allocator').value=action.strategy;
      rule=Number(action.threat);
      view=3;
    } else if('rule' in action) rule=Number(action.rule);
    else {
      for (const control of controls) control.selectedIndex=0;
      view=0;
      rule=3;
    }
    refresh();
    if('strategy' in action||'view' in action) panel.querySelector('.ga-tabs [aria-pressed=true]').focus();
    if('rule' in action) panel.querySelector('[data-rule][aria-pressed=true]').focus();
  });
  refresh();
}
