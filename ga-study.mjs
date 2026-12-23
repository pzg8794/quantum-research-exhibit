import {mountCheckpoint,checkpoints,selectCheckpoint} from './checkpoint-cycle.mjs?v=6';
import {cohortRows,compareNative,representatives,trajectory,fixedScores,replayMeans,horizonMean} from './ga-analysis.mjs';
import {mean} from './latest-model.mjs?v=20261210-fast-checkpoints';
import {recording} from './ga-recording.mjs';

const element = id => document.getElementById(id);
const {hybrid, external, native, chaudhary} = JSON.parse(element('ga-values').content.textContent);
const networks = {159:'Hybrid',165:'Chaudhary',166:'QBGP',167:'QuARC'};
const policies = ['G','EXP3','Pursuit','Informed Pursuit'];
const palette = ['#265d9d','#08756b','#a65915','#76549d'];
const threats = ['None','Stochastic','Markov','Adaptive','OnlineAdaptive'];
const scales = [1,1.5,2];
const pct = value => value.toFixed(2)+'%';
const signed = value => (value>0?'+':'')+value.toFixed(2);
const table = (head,rows) => `<table><thead><tr>${head.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(([first,...rest])=>`<tr><th scope="row">${first}</th>${rest.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;


function pursuit(active) {
  const plot=element('ga-pursuit-bars');
  plot.innerHTML=`<div class="ga-duo-key"><span>Pursuit</span><span>Informed Pursuit</span></div>`+
    threats.map((name,index)=>`<button type="button" data-compare="${index}">
      <span>${name}</span><span class="ga-duo-track">${fixedScores.map(values=>`<i style="width:${values[index]}%"></i>`).join('')}</span>
      <b>${signed(fixedScores[1][index]-fixedScores[0][index])} pp</b></button>`).join('');
  function inspect(index) {
    plot.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.compare)===index));
    const [base,informed]=fixedScores.map(values=>values[index]);
    element('ga-opening-stats').innerHTML=`<div><b>${pct(base)}</b><span>Pursuit</span></div><div><b>${pct(informed)}</b><span>Informed Pursuit</span></div><div><b>${signed(informed-base)} pp</b><span>${threats[index]} gap</span></div>`;
  }
  plot.onclick=event=>{
    const target=event.target.closest('button');
    if(target) inspect(Number(target.dataset.compare));
  };
  inspect(active);
}
pursuit(1);

function replayFigure() {
  const horizons=[...replayMeans,horizonMean];
  const labels=['10k','12k','Mean'];
  const colors=['#245c9b','#08756b','#713e88'];
  const axis=value=>212-(value-75)*9;
  const buttons=element('ga-paper-summary').parentElement.querySelectorAll('button');
  function inspect(active) {
    buttons.forEach((button,index)=>button.setAttribute('aria-pressed',index===active));
    const values=horizons[active];
    element('ga-paper-curves').innerHTML=`<svg viewBox="0 0 455 256" role="img" aria-label="Hybrid efficiency by replay scale for 10k and 12k frames and their mean." fill="#475d71" font-size="13">
    ${[75,80,85,90,95].map(tick=>`<path d="M47 ${axis(tick)}H378" stroke="#d6e0e4"/><text x="39" y="${axis(tick)+4}" text-anchor="end">${tick}%</text>`).join('')}
    ${scales.map((scale,index)=>`<text x="${60+150*index}" y="236" text-anchor="middle">×${scale}</text>`).join('')}
    ${horizons.map((series,index)=>`<g fill="${colors[index]}"><polyline stroke="${colors[index]}" stroke-width="${active===index?3.5:1.8}" stroke-dasharray="${['6 4','none','2 3'][index]}" fill="none" points="${series.map((value,step)=>[60+step*150,axis(value)]).join(' ')}"/>
      ${series.map((value,step)=>`<circle cx="${60+step*150}" cy="${axis(value)}" r="${index===active?5:3}"><title>${labels[index]} · ×${scales[step]} · ${pct(value)}</title></circle>`).join('')}
      <text x="378" y="${axis(series[2])+5}" font-weight="700">${labels[index]}</text></g>`).join('')}</svg>`;
    element('ga-paper-summary').innerHTML=`<p class="eyebrow">${active===2?"Both horizons":labels[active]+" frames"} · mean % of Oracle</p><h3>${values.map(pct).join(' → ')}</h3><p>×1 → ×1.5: <strong>${signed(values[1]-values[0])} pp</strong></p><p>×1.5 → ×2: <strong>${signed(values[2]-values[1])} pp</strong></p>`;
  }
  buttons.forEach((button,index)=>button.onclick=()=>inspect(index));
  inspect(2);
}
replayFigure();

function opening(rule) {
  const rows=hybrid.filter(([allocator,replay,,threat,position])=>
    allocator==='Default' && replay==='Tb' && threat===rule && position<=5);
  const scores=[5,6].map(column=>mean(rows.map(row=>row[column])));
  const wins=rows.filter(row=>row[6]>row[5]).length;
  document.querySelectorAll('[data-opening]').forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.opening)===rule));
  element('ga-pair-stats').innerHTML=`<div><b>${pct(scores[0])}</b><span>G mean</span></div><div><b>${pct(scores[1])}</b><span>EXP3 mean</span></div><div><b>${wins} / 15</b><span>EXP3 wins</span></div>`;
  const ordered=rows.sort((left,right)=>left[2]-right[2] || left[4]-right[4]);
  const cells=element('ga-tiles');
  cells.innerHTML='<span>Scale</span>'+['4k','6k','8k','10k','12k'].map(label=>'<span>'+label+'</span>').join('')+
    ordered.map((row,index)=>{
      const gap=row[6]-row[5];
      return (index%5===0?'<span>×'+row[2]+'</span>':'')+
        `<button data-setting="${index}" aria-label="${2000*(row[4]+1)} frames, scale ${row[2]}, EXP3 minus G ${signed(gap)} points" style="background:${gap>0?'#166e67':'#2b5481'}">${signed(gap)}</button>`;
    }).join('');
  function inspect(index) {
    const [,,scale,,position,baseline,exp]=ordered[index];
    cells.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.setting)===index));
    element('ga-tile-readout').textContent=`${2*(position+1)}k frames · ×${scale} · G ${pct(baseline)} · EXP3 ${pct(exp)}`;
  }
  cells.onclick=event=>{
    if(event.target.matches('button')) inspect(Number(event.target.dataset.setting));
  };
  inspect(ordered.reduce((best,row,index)=>Math.abs(row[6]-row[5])>Math.abs(ordered[best][6]-ordered[best][5])?index:best,0));
}
document.querySelectorAll('[data-opening]').forEach(button=>button.onclick=()=>opening(Number(button.dataset.opening)));
opening(3);

function profiles(id,count) {
  if(id!=='159') return external[id][count].all.map(row=>row.slice(1));
  return [5,6].map(column=>threats.map((name,index)=>mean(hybrid.filter(row=>row[3]===index && row[4]<=count).map(row=>row[column]))));
}

const shades={141:'#285b99',142:'#08756b',143:'#76549d',159:'#a65915'};
const filters=element('ga-native');
const nativeOptions=()=>Object.fromEntries([...filters.querySelectorAll('select')].map(control=>[control.name,control.value]));
const query=new URLSearchParams(location.search);
let picked=query.get('bandit');
function nativeComparison(count) {
  const {mode,size}=nativeOptions();
  return compareNative(native,count,mode,size);
}

function leaders(count) {
  const {mode,size,group}=nativeOptions();
  const stats=nativeComparison(count);
  const shown=stats.filter(row=>group==='all'||row.pipeline===group);
  const controls=hybrid.filter(([allocator,replay,scale,threat,run])=>allocator==='Default'&&threat===1&&run<=count&&
    (mode==='all'||mode===replay)&&(size==='all'||Number(size)===scale));
  const extra=['GNeuralUCB','EXPNeuralUCB'].map((model,index)=>({
    model,pipeline:'159',means:[null,mean(controls.map(row=>row[5+index]))]
  })).sort((left,right)=>right.means[1]-left.means[1]);
  for(const card of element('native-families').querySelectorAll('.family')){
    const id=card.dataset.familyPipeline;
    const winner=stats.find(row=>row.pipeline===id)??extra[0];
    card.style.setProperty('--family-ink',shades[id]);
    card.querySelector('.f-model span').textContent=winner.model;
    card.querySelector('.f-value').textContent=pct(winner.means[1]);
    card.querySelector('.f-n b').textContent=controls.length;
  }
  element('family-scope-note').textContent=`Fixed allocation · 4k–${2*(count+1)}k frames · ${controls.length} settings per policy. ${count===3?'The paper compares these first three positions.':'Exploration beyond the paper’s 4k–8k comparison.'} The 85% line is a study reference, not a deployment requirement.`;
  element('ga-rq1-answer').textContent=`${shown.filter(row=>row.means[1]>=85).length} of ${shown.length} reach 85%`;
  const limit=Math.ceil(Math.max(100,...shown.map(row=>row.means[1]))/10)*10;
  const ranking=element('ga-ranking');
  ranking.innerHTML=shown.map(({model,pipeline,means})=>`<button type="button" data-model="${model}" style="--series:${shades[pipeline]};--target:${8500/limit}%">
    <span>${model}</span><span><i style="width:${100*means[1]/limit}%"></i></span><b>${pct(means[1])}</b></button>`).join('');
  function inspect(name) {
    const selected=shown.find(row=>row.model===name)??shown[0];
    picked=selected.model;
    ranking.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',button.dataset.model===picked));
    element('ga-picked').innerHTML=`<p class="eyebrow">P${selected.pipeline} · ${selected.model}</p>
      <h3>${signed(selected.means[1]-85)} pp vs. target</h3>
      ${threats.map((label,index)=>`<div><span>${label}</span><b>${pct(selected.means[index])}</b></div>`).join('')}
      <p>Stochastic vs. no attack: <b>${signed(selected.means[1]-selected.means[0])} pp</b></p>
      <a href="#threats">Inspect robustness ↓</a>`;
  }
  ranking.onclick=event=>{
    const button=event.target.closest('button');
    if(button){ pauseStudy(); inspect(button.dataset.model); saveView(); }
  };
  inspect(picked);
}

const rowsByNetwork={
  159:cohortRows(hybrid.map(([allocator,mode,size,rule,run,baseline,exp,oracle])=>
    [allocator,mode,size,rule,run,oracle,baseline*oracle/100,exp*oracle/100])),
  165:cohortRows(chaudhary)
};
const controls = ['network','allocator','replay','scale','threat','metric'];
function plotCheckpoint(count){
  const selection=Object.fromEntries(controls.map(key=>[key,element('latest-'+key).value]));
  const {series,filtered}=trajectory(rowsByNetwork[selection.network],selection);
  const metric=selection.metric;
  const isPct=metric==='oracleAttainment';
  const format=value=>isPct?pct(value):value.toFixed(5);
  const active=checkpoints.indexOf(count);
  const values=series.flatMap(row=>row.points.map(point=>point.value));
  const span=Math.max(...values)-Math.min(...values);
  const padding=Math.max(span*.18,isPct?1:.0001);
  const bottom=Math.min(...values)-padding;
  const vertical=value=>185-157*(value-bottom)/(span+2*padding);
  const horizontal=index=>82+index*80;
  const selected=filtered.filter(row=>row.position<=count);
  const figure=element('latest-checkpoint-plot');
  const label=isPct?'Mean Oracle attainment (%)':'Mean reward per frame';
  const network=networks[selection.network];
  figure.innerHTML=`<div class="checkpoint-figure"><h3>${network} · ${label}</h3>
   <div class="checkpoint-figure-grid"><div class="chart-wrap"><svg viewBox="0 0 360 235" aria-label="Cumulative means by checkpoint. Selected scores in the adjacent table." role="img">
    ${[0,1,2,3,4].map(tick=>{
      const value=bottom+(span+2*padding)*tick/4;
      return `<path d="M74 ${vertical(value)}H345" class="chart-grid"/><text x="66" y="${vertical(value)+4}" text-anchor="end">${format(value)}</text>`;
    }).join('')}
    <path class="checkpoint-guide" d="M${horizontal(active)} 18V185"/>
    ${series.map(({policy,points})=>`<polyline fill="none" stroke="${palette[policy]}" stroke-width="2.2" stroke-dasharray="${['none','6 3','2 3','9 3 2 3'][policy]}" points="${points.map((point,index)=>[horizontal(index),vertical(point.value)]).join(' ')}"/>
    ${points.map(({value},index)=>`<circle cx="${horizontal(index)}" cy="${vertical(value)}" fill="${palette[policy]}" stroke="white" r="${active===index?5:3}"/>`).join('')}`).join('')}
    ${checkpoints.map((limit,index)=>`<text x="${horizontal(index)}" y="205" text-anchor="middle" class="${index===active?'checkpoint-current':''}">${limit}</text>
      <rect x="${horizontal(index)-30}" y="12" width="60" height="201" fill="transparent" data-cut="${limit}"><title>${limit} runs · ${series.map(row=>policies[row.policy]+' '+format(row.points[index].value)).join(' · ')}</title></rect>`).join('')}
    <text x="202" y="231" text-anchor="middle">Horizon positions included</text></svg></div>
    <div class="table-scroll">${table(['Selector',count+' runs',active?'Δ vs '+checkpoints[active-1]:'First checkpoint'],series.map(({policy,points})=>{
      const difference=active?points[active].value-points[active-1].value:0;
      return [`<span style="color:${palette[policy]}">${policies[policy]}</span>`,format(points[active].value),active?(isPct?signed(difference)+' pp':(difference>0?'+':'')+format(difference)):'—'];
    }))}</div></div></div>`;
  figure.onclick=event=>{if(event.target.dataset.cut) selectCheckpoint(Number(event.target.dataset.cut));};
  element('latest-status').textContent=`P${selection.network} · ${series[0].points[active].settings} matched settings per selector · 4k–${2*(count+1)}k frames. The line connects nested averages, not learning within a run.`;
  const csv=['testbed,allocator,replay,scale,threat,position,selector,reward_per_frame,oracle_pct',
    ...selected.map(row=>[network,row.allocator,row.replay,row.scale,row.threat,row.position,policies[row.policy],row.rewardPerFrame,row.oracleAttainment].join(','))];
  element('ga-export').href='data:text/csv;charset=utf-8,'+encodeURIComponent(csv.join('\r\n'));
  element('ga-export').download='P'+selection.network+'-through-'+count+'.csv';
}

const descriptions=[
  'No added interruption. Quantum success is still probabilistic.',
  'Routes face independent interruptions.',
  'Interruptions persist across frames, producing bursts of unavailability.',
  'The disruption targets routes with high recent usage.',
  'Outage bursts combine with targeting of the most recently selected route.'
];
let highlight=3;
element('ga-rules').innerHTML=threats.map((name,index)=>`<button type="button" value="${index}">${name}</button>`).join('');
element('ga-rules').onclick=event=>{
  if(!event.target.matches('button')) return;
  pauseStudy();
  highlight=Number(event.target.value);
  sensitivity(activeCount());
};

function sensitivity(count) {
  const id=element('ga-network').value;
  const stats=nativeComparison(count);
  const paper=id==='native'?representatives.map(model=>stats.find(row=>row.model===model)):null;
  const series=paper?paper.map(row=>row.means):profiles(id,count);
  const labels=paper?representatives:policies.slice(0,series.length);
  const {mode,size}=nativeOptions();
  const population=paper?`Fixed allocation · ${mode==='all'?'T + Tb':mode} · ${size==='all'?'all scales':'×'+size} · ${paper[0].count}`:`${networks[id]} · ${count*24}`;
  element('ga-threat-scope').textContent=`${population} settings per threat. ${paper?'Compare four representatives from RQ1. The replay and scale filters above carry through.':'All allocators, scales and replay types.'}`;
  element('ga-floor-note').textContent=paper?'Floor = lowest individual score across Markov, Adaptive and OnlineAdaptive. The mean uses those same settings.':'This view compares the five threat means, not individual minima. Range = highest minus lowest threat mean.';
  element('ga-rules').querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',Number(button.value)===highlight));
  const current=series.map(scores=>scores[highlight]);
  const leaders=labels.filter((name,index)=>current[index]===Math.max(...current));
  element('ga-rule-detail').textContent=descriptions[highlight]+' Highest mean: '+leaders.join(' and ')+' ('+pct(Math.max(...current))+').';
  const x=index=>80+index*134;
  const ceiling=Math.max(100,Math.ceil(Math.max(...series.flat())/25)*25);
  const y=value=>268-value*235/ceiling;
  element('ga-threat-chart').innerHTML=`<div class="ga-key">${series.map((values,index)=>`<b style="color:${palette[index]}">${labels[index]}</b>`).join('')}</div>
    <svg viewBox="0 0 710 310" role="img" aria-label="Mean percent of Oracle by threat. All values in the table below." font-size="14" fill="#46576a">
    <rect x="${x(highlight)-45}" y="15" width="90" height="260" rx="6" fill="#e6f1f3"/>
    ${Array.from({length:ceiling/25+1},(_,tick)=>tick*25).map(tick=>`<path d="M55 ${y(tick)}H630" stroke="#d3e1e8"/><text x="45" y="${y(tick)+5}" text-anchor="end">${tick}%</text>`).join('')}
    ${threats.map((name,index)=>`<text x="${x(index)}" y="294" text-anchor="middle">${name}</text>`).join('')}
    ${paper?paper.map(({floor,model,worst,means},index)=>{
      const center=x(worst[2])+(index-1.5)*10;
      return `<path d="M${center} ${y(means[worst[2]])}V${y(floor)}" stroke="${palette[index]}" stroke-width="1.8" stroke-dasharray="3 4"/><path transform="translate(${center},${y(floor)})" d="M-6 0L0 -6L6 0L0 6Z" fill="white" stroke="${palette[index]}" stroke-width="2"><title>${model} · minimum ${pct(floor)}</title></path>`;
    }).join(''):''}
    ${series.map((values,index)=>`<polyline points="${values.map((value,position)=>[x(position),y(value)]).join(' ')}" stroke="${palette[index]}" stroke-width="3" stroke-dasharray="${['none','8 4','2 3','10 4 3 4'][index]}" fill="none"/>
    ${values.map((value,position)=>`<circle cx="${x(position)}" cy="${y(value)}" r="5" fill="${palette[index]}" stroke="white"><title>${labels[index]} · ${threats[position]} · ${pct(value)}</title></circle>`).join('')}`).join('')}</svg>`;
  element('ga-deltas').innerHTML=table(['Threat',...labels],threats.map((name,index)=>[name,...series.map(values=>pct(values[index])+(index?`<small>${signed(values[index]-values[0])} pp</small>`:''))]));
  element('threat-contrast-summary').innerHTML=series.map((values,index)=>{
    if(paper){
      const {model,average,floor,worst:[replay,scale,rule,run]}=paper[index];
      return `<div class="ga-floor"><b>${model}</b><span>${pct(average)} mean · <strong>${pct(floor)} floor</strong></span><small>${threats[rule]} · ${replay} ×${scale} · ${(run+1)*2}k frames</small></div>`;
    }
    const floor=Math.min(...values);
    return `<div class="ga-floor"><b>${labels[index]} · ${threats[values.indexOf(floor)]}</b><span>${pct(floor)} lowest mean · ${(Math.max(...values)-floor).toFixed(2)} pp range</span></div>`;
  }).join('');
}

let position=1;
function capacity(count) {
  position=Math.min(count,position);
  const [allocator,threat,policy]=[...element('ga-capacity-controls').querySelectorAll('select')].map(select=>select.value);
  const selected=hybrid.filter(row=>row[0]===allocator && row[3]===threats.indexOf(threat) && row[4]<=count);
  const score=(mode,scale,run)=>selected.find(row=>row[1]===mode && row[2]===scale && row[4]===run)[5+policies.indexOf(policy)];
  const runs=Array.from({length:count},(_,index)=>index+1);
  const spread=values=>Math.max(...values)-Math.min(...values);
  const ranges=['T','Tb'].flatMap(mode=>scales.map(scale=>({
    label:mode+' ×'+scale,range:spread(runs.map(run=>score(mode,scale,run)))
  }))).sort((left,right)=>left.range-right.range);
  const rows=['T','Tb'].flatMap(mode=>scales.map(scale=>[`${mode} ×${scale}`,...runs.map(run=>{
    const value=score(mode,scale,run);
    return `<button data-run="${run}" aria-label="${mode} scale ${scale} at ${2*(run+1)}k frames, ${pct(value)}" style="background:rgba(19,135,118,${Math.min(.58,value/180)})">${value.toFixed(2)}</button>`;
  })]));
  const panel=element('ga-capacity');
  panel.innerHTML=`<div class="table-scroll">${table(['% Oracle',...runs.map(run=>2*(run+1)+'k')],rows)}</div><div class="grid2" id="ga-scale-compare"></div>
    <p class="callout">Across the first ${count} horizons, ${policy} has the smallest observed range at ${ranges[0].label} (${ranges[0].range.toFixed(2)} pp) and the largest at ${ranges.at(-1).label} (${ranges.at(-1).range.toFixed(2)} pp). A narrow range need not mean high performance.</p>`;
  function inspect(run) {
    position=run;
    panel.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.run)===run));
    element('ga-scale-compare').innerHTML=['T','Tb'].map(mode=>{
      const values=scales.map(scale=>score(mode,scale,run));
      return `<div><h3>${mode} · ${2*(run+1)}k frames</h3>
        ${values.map((value,index)=>`<div class="ga-bar policy-${index}"><b>×${scales[index]}</b><span><i style="width:${value/1.4}%"></i></span><strong>${pct(value)}</strong></div>`).join('')}
        <p>×1 → ×1.5: <b>${signed(values[1]-values[0])} pp</b> · ×1.5 → ×2: <b>${signed(values[2]-values[1])} pp</b></p></div>`;
    }).join('');
  }
  panel.onclick=event=>{
    if(!event.target.matches('button'))return;
    pauseStudy();
    inspect(Number(event.target.dataset.run));
    saveView();
  };
  inspect(position);
  element('ga-cap-export').onclick=()=>{
    const link=document.createElement('a');
    link.download='Hybrid-capacity.csv';
    const csv=['allocator,replay,scale,threat,position,frames,G_pct,EXP3_pct',...selected.map(([method,mode,size,,run,baseline,exp])=>[method,mode,size,threat,run,2000*(run+1),baseline,exp].join(','))];
    link.href='data:text/csv;charset=utf-8,'+encodeURIComponent(csv.join('\r\n'));
    link.click();
  };
}

const settings=[...filters.querySelectorAll('select'), ...controls.map(key=>element('latest-'+key)),
  element('ga-network'),...element('ga-capacity-controls').querySelectorAll('select')];
const keyFor=control=>control.id||control.name;
for(const control of settings) {
  const value=query.get(keyFor(control));
  if([...control.options].some(option=>option.value===value)) control.value=value;
}
const activeCount=()=>Number(element('families').dataset.activeCheckpoint);
function saveView() {
  const url=new URL(location.href);
  for(const control of settings) url.searchParams.set(keyFor(control),control.value);
  url.searchParams.set('runs',activeCount());
  url.searchParams.set('bandit',picked);
  url.searchParams.set('position',position);
  history.replaceState(history.state,'',url);
  element('ga-share').textContent='Copy view link';
}
function pauseStudy(){
  const play=element('family-checkpoints').querySelector('.checkpoint-play');
  if(play.textContent==='Pause cycle') play.click();
}
const navigation=[...document.querySelectorAll('.portfolio-sections a')];
const sections=navigation.map(link=>document.getElementById(link.hash.slice(1)));
function locateSection(){
  const current=sections.findLastIndex(section=>section.getBoundingClientRect().top<=135);
  navigation.forEach((link,index)=>{
    if(index===current) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  });
}
locateSection();
window.addEventListener('scroll',locateSection,{passive:true});
const start=Number(query.get('runs'));
selectCheckpoint(checkpoints.includes(start)?start:3);
const requested=Number(query.get('position'));
if(Number.isInteger(requested)&&requested>0&&requested<=10) position=requested;
for (const [control,zone,render] of [['family-checkpoints','families',leaders],['latest-checkpoints','findings',plotCheckpoint],['threat-checkpoints','threats',sensitivity],['replay-checkpoints','capacity',capacity]]) {
  mountCheckpoint(element(control),element(zone),render);
  element(control).addEventListener('click',saveView);
}
function refreshSelection(){
  selectCheckpoint(activeCount());
  saveView();
}
settings.forEach(control=>control.addEventListener('change',refreshSelection));
element('latest-checkpoint-plot').addEventListener('click',event=>{if(event.target.dataset.cut)saveView();});
element('ga-reset-study').onclick=()=>{
  filters.querySelectorAll('select').forEach(control=>control.selectedIndex=0);
  element('ga-network').selectedIndex=0;
  picked='CPursuit';
  selectCheckpoint(3);
  saveView();
};
element('latest-reset').onclick=()=>{
  controls.forEach(key=>element('latest-'+key).selectedIndex=0);
  refreshSelection();
};
element('ga-share').onclick=async()=>{
  pauseStudy();
  saveView();
  const url=new URL(location.href);
  url.hash='findings';
  try {
    await navigator.clipboard.writeText(url.href);
    element('ga-share').textContent='Link copied';
  } catch {
    history.replaceState(history.state,'',url);
    element('ga-share').textContent='Copy the address bar';
  }
};
recording(element('ga-recording')).catch(()=>{
  element('ga-recording').textContent='Recording unavailable. Reload to verify the source before playback.';
});
