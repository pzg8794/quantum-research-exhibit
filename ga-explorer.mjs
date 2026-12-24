const data = JSON.parse(document.querySelector('#ga-values').content.textContent);
const threats = ['None','Stochastic','Markov','Adaptive','OnlineAdaptive'];
import {policies,palette,selectMatched,scoresFor,commonThreats} from './ga-analysis.mjs?v=10';
const names = ['Chaudhary','QBGP','QuARC'];
const percent = value => value.toFixed(2)+'%';
const signed = value => (value>0?'+':'')+value.toFixed(2);
const mean = values => values.reduce((sum,value)=>sum+value,0)/values.length;
const bar = (value,index) => `<div class="ga-bar policy-${index}"><b>${policies[index]}</b><span aria-hidden="true"><i style="width:${value/1.4}%"></i></span><strong>${percent(value)}</strong></div>`;
const matrix = (title,headers,rows,dimension='Disruption') => `<div class="ga-scroll" role="region" aria-label="${title}" tabindex="0"><table><caption>${title}</caption>
<thead><tr><th scope="col">${dimension}</th>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
<tbody>${rows.map(([label,...values])=>`<tr><th scope="row">${label}</th>${values.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function download(title,headers,rows) {
  const csv = [headers,...rows].map(row=>row.join(',')).join('\r\n');
  return `<a class="btn" download="${title}.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(csv)}">Download selection · CSV ↓</a>`;
}

function transport(length,label) {
  return `<div class="ga-transport"><span>Checkpoint</span><input type="range" min="1" max="${length}" value="1" aria-label="${label}"><output></output></div>`;
}

export function shifts(matched,count,filters,active){
  const {from,to}=filters;
  const sample=selectMatched(matched,count,{...filters,threat:'all'});
  const common=commonThreats(sample,count,[Number(from),Number(to)]);
  const pairs=common.filter((row,index)=>index%2===0).map((row,index)=>({
    key:row.slice(0,5),start:scoresFor(row),end:scoresFor(common[2*index+1])
  }));
  if(!pairs.length)return '<p role="status">No shared settings for these two rules and filters. Reset to see all matched pairs.</p>';
  const names=[threats[from],threats[to]];
  const stats=policies.map((model,index)=>{
    const start=mean(pairs.map(pair=>pair.start[index]));
    const end=mean(pairs.map(pair=>pair.end[index]));
    const losses=pairs.filter(pair=>pair.end[index]<pair.start[index]).length;
    return {model,index,start,end,losses,delta:end-start};
  });
  const maxDelta=Math.max(1,...stats.map(row=>Math.abs(row.delta)));
  const largest=stats.reduce((least,next)=>least.delta<next.delta?least:next);
  const headline=largest.delta<0?`${largest.model} loses the most on average: ${signed(largest.delta)} pp.`:'None of the five means falls.';
  const series=Array.from({length:count},(_,index)=>{
    const rows=pairs.filter(pair=>pair.key[4]===index+1);
    const gap=rows.length?mean(rows.map(row=>row.end[active]-row.start[active])):null;
    return {size:rows.length,gap};
  });
  const range=Math.max(1,...series.map(({gap})=>Math.abs(gap)));
  const exportLink=download('P'+(filters.network??159)+'-shifts-'+count,['allocator','replay','scale','position','from','to','model','from_pct','to_pct','change_pp'],
    pairs.flatMap(({key,start,end})=>policies.map((model,index)=>[...key.slice(0,3),key[4],...names,model,start[index],end[index],end[index]-start[index]])));
  return `<p role="status"><strong>${pairs.length} matched pairs per model · ${count} runs.</strong> ${headline}</p>
    <div class="ga-shifts">
      <div class="ga-shift-head"><b>NeuralUCB model</b><span>${names[0]}</span><span>${names[1]}</span><span>Loss ← 0 → Gain</span><span>Change</span><span>Losses</span></div>
      ${stats.map(({index,model,start,end,delta,losses})=>`<button type="button" data-shift="${index}" aria-pressed="${active===index}" style="--series:${palette[index]}">
        <b>${model}</b><span>${percent(start)}</span><span>${percent(end)}</span>
        <i><em style="width:${50*Math.abs(delta)/maxDelta}%;${delta<0?'right:50%;background:#ac483f':'left:50%;background:#11766d'}"></em></i>
        <strong>${signed(delta)} pp</strong><small>${losses} / ${pairs.length}</small></button>`).join('')}
    </div>
    <div class="ga-breakdown"><p><strong>${policies[active]}</strong> · ${names[1]} minus ${names[0]} by horizon</p>
    <div class="ga-shift-series">${series.map(({size,gap},index)=>`<div><b>${2*(index+2)}k</b><i><em style="${size?`height:${Math.abs(gap)*50/range}%;${gap<0?'top:50%;background:#eb9482':'bottom:50%;background:#65d2c2'}`:'display:none'}"></em></i>
      <strong>${size?signed(gap):'—'}</strong><small>n = ${size}</small></div>`).join('')}</div></div>
    <p class="ga-note">Select a model to inspect its change in percentage points. Losses count settings with lower scores. Dashes indicate no pair at that horizon.</p>${exportLink}`;
}

export function mountShifts(populations,cycle) {
  const panel=document.getElementById('ga-hybrid');
  const controls=[...panel.querySelectorAll('select')];
  const output=panel.querySelector('.ga-output');
  let active=4;
  function render(count){
    const filters=Object.fromEntries(controls.map(control=>[control.name,control.value]));
    for(const control of controls.slice(0,2)){
      const other=control.name==='from'?filters.to:filters.from;
      for(const option of control.options)option.disabled=option.value===other;
    }
    output.innerHTML=shifts(populations[filters.network],count,filters,active);
  }
  cycle.mountCheckpoint(document.getElementById('shift-checkpoints'),document.getElementById('ga-controls-study'),render);
  panel.onchange=()=>{cycle.pause();render(cycle.current());};
  panel.onclick=event=>{
    const button=event.target.closest('button');
    if(!button)return;
    if(button.hasAttribute('data-reverse')){
      [controls[0].value,controls[1].value]=[controls[1].value,controls[0].value];
    }else if(button.hasAttribute('data-reset')){
      for(const control of controls)control.selectedIndex=0;
      active=4;
    }else active=Number(button.dataset.shift);
    cycle.pause();
    render(cycle.current());
    if(button.dataset.shift)output.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  };
}

function external({testbed='all',threat,replay,count,first=4,second=1}) {
  const selected=testbed==='all'?[165,166,167]:[Number(testbed)];
  const heading=selected.map(id=>names[id-165]);
  const layout=selected.length===1?'grid3 ga-single':'grid3';
  const sample = Number(count)*(replay==='all'?120:60)/(threat==='0'?1:5);
  const label = threats[Number(threat)-1] ?? 'All threats';
  const summary = [];
  const panels = selected.map(id=>{
    const index=id-165;
    const scores = data.external[id][count][replay].map(row=>row[Number(threat)]);
    summary.push([id,names[index],replay,count,label,sample,...scores]);
    const ranked = scores.map((score,policy)=>({score,policy})).sort((left,right)=>right.score-left.score);
    return `<article class="card"><p class="eyebrow">P${id} · ${sample} settings</p><h3>${names[index]}</h3>
      <div class="ga-score">${percent(ranked[0].score)}</div><p>${policies[ranked[0].policy]} leads by ${(ranked[0].score-ranked[1].score).toFixed(2)} pp</p>
      ${ranked.map(({score,policy})=>bar(score,policy)).join('')}</article>`;
  });
  const gaps = threats.map((name,index)=>[name,...selected.map(id=>{
    const models = data.external[id][count][replay];
    const gap = models[first][index+1]-models[second][index+1];
    return `<span class="ga-gap" style="--tone:${gap<0?'#c8ede6':'#e6dff5'};--fill:${Math.min(100,Math.abs(gap)*2)}%">${signed(gap)} pp</span>`;
  })]);
  return `<p role="status">${label} · ${sample} matched settings per testbed · mean reward relative to Oracle · bar scale 0–140%</p>
    <div data-pane="0"><div class="${layout}">${panels.join('')}</div></div><div data-pane="2"><p class="ga-note">Cumulative positions · each checkpoint includes the earlier settings. Bars show mean reward relative to Oracle.</p>${transport(4,"Checkpoint")}<div class="${layout}" data-race></div></div><div data-pane="1">${download("GA-external",["pipeline","testbed","replay","positions_through","threat","settings",...policies.map(name=>name+'_pct')],summary)}${matrix('All threats · '+policies[first]+' minus '+policies[second],heading,gaps)}
    <p class="ga-note">Positive gaps favor ${policies[first]}. The table keeps all five threats visible for the selected replay and positions.</p></div>`;
}

{
  const selector='#ga-external';
  const scalePanel=document.querySelector('#ga-scale-result');
  function showScale({count,replay,threat}){
    const settings=Number(count)*(replay==='all'?120:60)/(threat==='0'?1:5);
    const header=[0,1,4].map(index=>`<span style="color:${palette[index]}">${policies[index]}</span>`);
    const rows=['172','173'].map((id,index)=>{
      const scores=data.scale[id][count][replay][threat];
      return [[`MEDIUM · P172`,`HIGH · P173`][index],...scores.map(percent),signed(scores[2]-scores[1])+' pp'];
    });
    const title=`${threats[Number(threat)-1]??'All threats'} · ${replay==='all'?'T + Tb':replay} · ${count} runs · ${settings} settings each · mean % of Oracle`;
    scalePanel.innerHTML=matrix(title,[...header,'Epoch − EXP3'],rows,'Hybrid-S');
  }
  const panel = document.querySelector(selector);
  const controls = [...panel.querySelectorAll('select')];
  let view=0;
  let timer;
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let playing=!motion?.matches;
  let visible=false;
  const values=()=>Object.fromEntries(controls.map(control=>[control.name,control.value]));
  const output=panel.querySelector('.ga-output');
  const countControl=controls.find(control=>control.name==='count');
  const cuts=[3,5,8,10];
  function sync(){
    clearInterval(timer);
    panel.querySelector('[data-cycle]').textContent=playing?'Pause cycle':'Play cycle';
    if(!playing||!visible||document.hidden)return;
    timer=setInterval(()=>{
      const current=cuts.indexOf(Number(countControl.value));
      countControl.value=String(cuts[(current+1)%cuts.length]);
      refresh();
    },3500);
  }
  if(globalThis.IntersectionObserver){
    new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting;
      sync();
    }).observe(panel);
    document.addEventListener('visibilitychange',sync);
    motion.addEventListener('change',event=>{playing=!event.matches;sync();});
  }
  function refresh() {
    output.innerHTML=external(values());
    showScale(values());
    panel.querySelectorAll('.ga-tabs button').forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.view)===view));
    panel.querySelectorAll('[data-pane]').forEach(pane=>{pane.hidden=Number(pane.dataset.pane)!==view;});
    const racing=view===2;
    controls.filter(control=>['first','second'].includes(control.name)).forEach(control=>{
      control.closest('label').hidden=view!==1;
      const other=values()[control.name==='first'?'second':'first'];
      for(const option of control.options)option.disabled=option.value===other;
    });
    if(racing){
      const slider=panel.querySelector('input[type=range]');
      slider.value=cuts.indexOf(Number(countControl.value))+1;
      panel.querySelector('output').textContent='1–'+countControl.value;
      panel.querySelector('[data-race]').innerHTML=panel.querySelector('[data-pane="0"] .grid3').innerHTML;
    }
    sync();
  }
  panel.addEventListener('change',event=>{
    if(event?.target===countControl)playing=false;
    if(event?.target?.type!=='range')refresh();
  });
  panel.addEventListener('input',event=>{
    if(event.target.type!=='range')return;
    playing=false;
    countControl.value=String(cuts[Number(event.target.value)-1]);
    sync();
    const sample=values();
    showScale(sample);
    const card=document.createElement('div');
    card.innerHTML=external(sample);
    panel.querySelector('[data-race]').innerHTML=card.querySelector('.grid3').innerHTML;
    panel.querySelector('output').textContent='1–'+countControl.value;
    panel.querySelector('[role=status]').textContent=card.querySelector('[role=status]').textContent;
  });
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button) return;
    const action=button.dataset;
    if('cycle' in action) {
      playing=!playing;
      sync();
      return;
    }
    if('view' in action) view=Number(action.view);
    else {
      for (const control of controls) control.selectedIndex=0;
      view=0;
    }
    refresh();
    if('view' in action) panel.querySelector('.ga-tabs [aria-pressed=true]').focus();
  });
  refresh();
}
