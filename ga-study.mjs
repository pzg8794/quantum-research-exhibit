import {mountCheckpoint} from './checkpoint-cycle.mjs';
import {recording} from './ga-recording.mjs';

const element = id => document.getElementById(id);
const {hybrid, external} = JSON.parse(element('ga-values').content.textContent);
const networks = {159:'Hybrid',165:'Chaudhary',166:'QBGP',167:'QuARC'};
const policies = ['G','EXP3','Pursuit','Informed Pursuit'];
const palette = ['#265d9d','#08756b','#a65915','#76549d'];
const threats = ['None','Stochastic','Markov','Adaptive','OnlineAdaptive'];
const scales = [1,1.5,2];
const mean = values => values.reduce((sum,value)=>sum+value,0)/values.length;
const pct = value => value.toFixed(2)+'%';
const signed = value => (value>0?'+':'')+value.toFixed(2);
const table = (head,rows) => `<table><thead><tr>${head.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(([first,...rest])=>`<tr><th scope="row">${first}</th>${rest.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

function opening(rule) {
  const rows=hybrid.filter(([allocator,replay,,threat,position])=>
    allocator==='Default' && replay==='Tb' && threat===rule && position<=5);
  const scores=[5,6].map(column=>mean(rows.map(row=>row[column])));
  const wins=rows.filter(row=>row[6]>row[5]).length;
  document.querySelectorAll('[data-opening]').forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.opening)===rule));
  element('ga-opening-stats').innerHTML=`<div><b>${pct(scores[0])}</b><span>G mean</span></div><div><b>${pct(scores[1])}</b><span>EXP3 mean</span></div><div><b>${wins} / 15</b><span>EXP3 wins</span></div>`;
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

function leaders(count) {
  const rows=[];
  const comparisons=[];
  element('ga-leaders').innerHTML=Object.entries(networks).map(([id,name])=>{
    const scores=profiles(id,count).map(values=>values[1]);
    const policy=scores.indexOf(Math.max(...scores));
    if(id!=='159') comparisons.push(name+' '+signed(scores[3]-scores[1]));
    rows.push([name,...policies.map((label,index)=>scores[index]===undefined?'—':pct(scores[index]))]);
    return `<article class="family" style="border-top:4px solid ${palette[policy]}"><div class="f-top"><strong>${name}</strong><a class="id" href="${id==='159'?'#findings':'#cross-testbeds'}">P${id}</a></div>
    <div class="f-desc">Highest of ${scores.length} displayed means</div>
    <div class="f-model" style="color:${palette[policy]}">${policies[policy]}</div>
    <div class="f-result"><div class="f-main"><span>Oracle attainment</span><b class="f-value">${pct(scores[policy])}</b></div><div class="f-n"><b>${24*count}</b><span>settings</span></div></div></article>`;
  }).join('');
  element('ga-rq1-answer').textContent='Informed Pursuit minus EXP3 under stochastic disruption (percentage points): '+comparisons.join(' · ')+'. The dashes for Hybrid mean the corrected Pursuit scores are not in this public comparison.';
  element('ga-rq1-table').innerHTML=table(['Stochastic · positions 1–'+count,...policies],rows);
}

function sensitivity(count) {
  const id=element('ga-network').value;
  const series=profiles(id,count);
  element('ga-threat-scope').textContent=`${networks[id]} · ${count*24} matched settings per threat. Compare the same selectors across all five regimes. Higher means are better.`;
  const x=index=>80+index*134;
  const y=value=>268-value*2.35;
  element('ga-threat-chart').innerHTML=`<div class="ga-key">${series.map((values,index)=>`<b style="color:${palette[index]}">${policies[index]}</b>`).join('')}</div>
    <svg viewBox="0 0 710 310" role="img" aria-label="Mean percent of Oracle by threat. All values in the table below." font-size="14" fill="#46576a">
    ${[0,25,50,75,100].map(tick=>`<path d="M55 ${y(tick)}H630" stroke="#d3e1e8"/><text x="45" y="${y(tick)+5}" text-anchor="end">${tick}%</text>`).join('')}
    ${threats.map((name,index)=>`<text x="${x(index)}" y="294" text-anchor="middle">${name}</text>`).join('')}
    ${series.map((values,index)=>`<polyline points="${values.map((value,position)=>[x(position),y(value)]).join(' ')}" stroke="${palette[index]}" stroke-width="3" stroke-dasharray="${['none','8 4','2 3','10 4 3 4'][index]}" fill="none"/>
    ${values.map((value,position)=>`<circle cx="${x(position)}" cy="${y(value)}" r="5" fill="${palette[index]}" stroke="white"><title>${policies[index]} · ${threats[position]} · ${pct(value)}</title></circle>`).join('')}`).join('')}</svg>`;
  element('ga-deltas').innerHTML=table(['Threat',...policies.slice(0,series.length)],threats.map((name,index)=>[name,...series.map(values=>pct(values[index])+(index?`<small>${signed(values[index]-values[0])} pp</small>`:''))]));
  element('threat-contrast-summary').innerHTML=series.map((values,index)=>{
    const floor=Math.min(...values);
    return `<div class="ga-floor"><b>${policies[index]} · ${threats[values.indexOf(floor)]}</b><span>${pct(floor)} floor · ${(Math.max(...values)-floor).toFixed(2)} pp range</span></div>`;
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
    const cycle=element('replay-checkpoints').querySelector('.checkpoint-play');
    if(cycle.textContent==='Pause cycle') cycle.click();
    inspect(Number(event.target.dataset.run));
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

for (const [control,zone,render] of [['family-checkpoints','families',leaders],['threat-checkpoints','threats',sensitivity],['replay-checkpoints','capacity',capacity]]) {
  mountCheckpoint(element(control),element(zone),render);
}
element('ga-network').onchange=()=>sensitivity(Number(element('threats').dataset.activeCheckpoint));
element('ga-capacity-controls').onchange=()=>capacity(Number(element('capacity').dataset.activeCheckpoint));
recording(element('ga-recording')).catch(()=>{
  element('ga-recording').textContent='Recording unavailable. Reload to verify the source before playback.';
});
