import {routeSummary,policies,pathOrder,palette} from './ga-analysis.mjs?v=10';

const element=id=>document.getElementById(id);
const pct=value=>value.toFixed(2)+'%';
const signed=value=>(value>0?'+':'')+value.toFixed(2);

export function networkPanel(root,options={}) {
  const part=name=>(root.querySelector('[data-part="'+name+'"]')??options.legend?.querySelector('[data-part="'+name+'"]'));
  const paths=[
    ['S → B → D','#62e3ce','M40 108 Q130 22 240 24 Q350 22 440 108',129,31],
    ['S → C → D','#ffc47e','M40 108 Q130 194 240 192 Q350 194 440 108',345,188],
    ['S → B → C → D','#cbb0ff','M40 108 Q155 74 240 24 Q210 108 240 192 Q325 142 440 108',167,112],
    ['S → C → B → D','#86caff','M40 108 Q155 142 240 192 Q270 108 240 24 Q325 74 440 108',308,112]
  ];
  const selectors=[...root.querySelectorAll('[data-selector]')];
  const legend=part('ga-paths');
  const map=part('ga-topology');
  let selected=selectors.some(button=>button.dataset.selector===options.selector)?Number(options.selector):4;
  for(const button of selectors){
    const model=policies[pathOrder[Number(button.dataset.selector)]];
    button.title=model;
    button.setAttribute('aria-label',model+(model==='EXPNeuralUCB'?' · EXP3 baseline':''));
  }
  let route=Number(options.path);
  if(!paths[route])route=0;
  legend.innerHTML=paths.map(([label,color],index)=>`<button type="button" style="--path:${color}" data-path="${index}">
    <b>P${index+1}</b><span>${label}</span><strong></strong></button>`).join('');
  let summary;
  function render() {
    root.dataset.selectorIndex=selected;
    root.dataset.pathIndex=route;
    const {settings,results,count,means}=summary;
    const {routes,score}=results[selected];
    const current=routes[route];
    const reference=selected===3?4:3;
    const rule=summary.rule;
    const disrupted=rule && rule!=='No attack' && rule!=='All rules';
    part('ga-model').textContent=policies[pathOrder[selected]];
    part('ga-rule').textContent=disrupted?'Disruption · '+rule:rule??'All rules';
    root.dataset.disrupted=String(Boolean(disrupted));
    selectors.forEach(button=>button.setAttribute('aria-pressed',Number(button.dataset.selector)===selected));
    map.innerHTML=`<svg viewBox="0 0 480 216" role="img" aria-label="Hybrid routes from S to D. Line width increases with selection share. Route shares listed below.">
      <defs><pattern id="${root.id}-dots" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".9" fill="#a8cde5" opacity=".25"/></pattern></defs>
      <rect width="480" height="216" fill="url(#${root.id}-dots)"/>
      ${paths.map(([label,color,line,left,top],index)=>`<g data-path="${index}" stroke="${color}" style="--path:${color}" opacity="${route===index?1:.85}">
        <path d="${line}" fill="none" stroke-width="${2+routes[index].share*.083}"/>
        <path class="ga-flow" d="${line}" stroke="${route===index?'#fff':'transparent'}" fill="none" stroke-width="2"/>
        <path d="${line}" fill="none" stroke="transparent" stroke-width="18"/>
        <rect x="${left-19}" y="${top-16}" width="38" height="24" rx="9" fill="#102b41"/>
        <text x="${left}" y="${top+1}" stroke="none" fill="${color}">P${index+1}</text>
        <title>${label} · ${pct(routes[index].share)} selected · ${routes[index].points.toFixed(2)} pp</title></g>`).join('')}
      ${[['S',40,108],['B',240,24],['C',240,192],['D',440,108]].map(([name,left,top])=>`<g transform="translate(${left} ${top})"><circle r="20" fill="#0b253b" stroke="#a9cbde" stroke-width="1.5"/><text y="6" fill="#fff" font-size="18">${name}</text></g>`).join('')}
      <text x="40" y="146">Source</text><text x="440" y="146">Target</text></svg>`;
    legend.querySelectorAll('button').forEach((button,index)=>{
      button.setAttribute('aria-pressed',route===index);
      button.querySelector('strong').textContent=pct(routes[index].share);
    });
    part('ga-path-summary').innerHTML=`<div><b>${pct(score)}</b><span>Mean % of Oracle</span></div>
      <div><b>${current.points.toFixed(2)} pp</b><span>P${route+1} contribution</span></div>
      <div><b>${signed(current.points-results[reference].routes[route].points)} pp</b><span>P${route+1} vs ${reference===3?'EXP3':'iCEpochGreedy'}</span></div>`;
    part('ga-map-models').innerHTML='<strong>Same settings · mean % of Oracle</strong>'+means.map((value,index)=>({value,index})).sort((left,right)=>right.value-left.value).map(({value,index})=>
      `<div style="--model:${palette[index]}" data-current="${index===pathOrder[selected]}"><span>${policies[index]}</span><i style="--score:${Math.min(value,100)}%"></i><b>${pct(value)}</b></div>`).join('');
    part('ga-map-note').textContent=`${count}-run suite · ${settings} settings with all five route histories. Width shows how often a route was chosen. Select a path to see its contribution to the mean score. EXP3 is the baseline. Red identifies the disruption rule, not an observed attack on a specific link.`;
  }
  selectors.forEach(button=>button.onclick=()=>{selected=Number(button.dataset.selector);render();});
  legend.onclick=map.onclick=event=>{
    const target=event.target.closest('[data-path]');
    if(!target) return;
    route=Number(target.dataset.path);
    render();
  };
  return next=>{ summary=next; render(); };
}

export function mountNetwork(matched,cycle) {
  const replay=element('map-replay');
  const rule=element('map-disruption');
  const update=networkPanel(element('ga-map'),{legend:element('map-summary')});
  const render=count=>{
    const sample=matched.filter(row=>rule.value==='all'||row[3]===Number(rule.value));
    const summary=routeSummary(sample,count,replay.value);
    update({...summary,rule:rule.selectedOptions[0].textContent});
  };
  rule.onchange=replay.onchange=()=>render(cycle.current());
  cycle.mountCheckpoint(element('map-checkpoints'),element('ga-map'),render);
}
