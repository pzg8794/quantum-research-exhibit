import {scalarView,edition} from './corrected.mjs';
import {labels,colors,threats,threatLabels,summarize,nativePrefix,routeCheckpoint,loadLatestEvidence} from './latest-model.mjs?v=20261210-fast-checkpoints';
import {checkpoints,fixedCheckpointMarkup,mountCheckpoint} from './checkpoint-cycle.mjs?v=20261210-evidence-plots';

const root=document.getElementById('latest-explorer');
const state={checkpoint:10,view:'tradeoff',allocator:'all',replay:'all',scale:'all',threat:'all',metric:'oracleAttainment',model:'iCPursuitNeuralUCB',frames:10000};
const allowed={view:['tradeoff','threats','learning','routes'],allocator:['all','Default','Dynamic','Random','ThompsonSampling'],replay:['all','T','Tb'],scale:['all','1','1.5','2'],threat:['all',...threats],metric:['oracleAttainment','rewardPerFrame'],model:Object.keys(labels)};
const parameters={view:'view',allocator:'allocation',replay:'replay',scale:'scale',threat:'threat',metric:'metric',model:'policy'};
const svgStart=(label,width=900,height=400)=>`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">`;
const point=(index,cx,cy,size=7)=>{
  const common=`fill="${colors[index]}" stroke="white" stroke-width="1.5"`;
  if(index===0)return `<rect x="${cx-size}" y="${cy-size}" width="${size*2}" height="${size*2}" ${common}/>`;
  if(index===1)return `<path d="M${cx},${cy-size-2}l${size+2},${size+2}l-${size+2},${size+2}l-${size+2},-${size+2}Z" ${common}/>`;
  if(index===2)return `<path d="M${cx},${cy-size-2}l${size+2},${size*2+3}h-${size*2+4}Z" ${common}/>`;
  if(index===4)return `<path d="M${cx-size},${cy-size}h${size*2}v${size*2}h-${size*2}Z" transform="rotate(20 ${cx} ${cy})" ${common}/>`;
  return `<circle cx="${cx}" cy="${cy}" r="${size}" ${common}/>`;
};
const format=(number,digits=2)=>number.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const previousCheckpoint=()=>checkpoints[checkpoints.indexOf(state.checkpoint)-1];
const digitsFor=metric=>metric==='oracleAttainment'?2:5;
const unitFor=metric=>metric==='oracleAttainment'?'%':'';
const metricName=metric=>metric==='oracleAttainment'?'Mean Oracle attainment (%)':'Mean reward / frame';
function delta(value,previous,metric){
  if(previous===undefined)return '—';
  const difference=Number((value-previous).toFixed(digitsFor(metric)));
  return `${difference>0?'+':difference<0?'−':''}${format(Math.abs(difference),digitsFor(metric))}${metric==='oracleAttainment'?' pp':''}`;
}
const deltaHeading=()=>previousCheckpoint()?`Δ vs ${previousCheckpoint()} runs`:'Δ · first checkpoint';
let data;
let defaultCohorts;

function readLocation(){
  const query=new URL(location.href).searchParams;
  for(const[key,parameter]of Object.entries(parameters))state[key]=allowed[key].includes(query.get(parameter))?query.get(parameter):({view:'tradeoff',allocator:'all',replay:'all',scale:'all',threat:'all',metric:'oracleAttainment',model:'iCPursuitNeuralUCB'})[key];
  const frame=Number(query.get('frame'));
  state.frames=Number.isInteger(frame)&&frame>=100&&frame<=10000?frame:10000;
}
function writeLocation(){
  const url=new URL(location.href);
  for(const[key,parameter]of Object.entries(parameters))url.searchParams.set(parameter,state[key]);
  url.searchParams.set('frame',state.frames);
  history.replaceState(history.state,'',url);
}
function legend(){
  return `<div class="model-legend">${data.models.map((model,index)=>`<span>${svgStart('',20,20)}${point(index,10,10,5)}</svg>${labels[model]}</span>`).join('')}</div>`;
}
function tradeoff(){
  const models=nativePrefix(data,10000);
  const left=82,top=40,width=720,height=275,x=value=>left+width*value/100,y=value=>top+height*(1-value/100);
  let plot=svgStart('Matched Adaptive case: iCPursuit has higher route-selection Jain; iCEpochGreedy has higher Oracle attainment.');
  for(let tick=0;tick<=100;tick+=20)plot+=`<path d="M${left},${y(tick)}h${width}" class="chart-grid"/><text x="${left-12}" y="${y(tick)+5}" text-anchor="end">${tick}</text><text x="${x(tick)}" y="${top+height+26}" text-anchor="middle">${tick}</text>`;
  plot+=`<text x="${left+width/2}" y="380" text-anchor="middle">Route-selection Jain (%)</text><text transform="translate(23 185) rotate(-90)" text-anchor="middle">Oracle attainment (%)</text>`;
  const pursuit=models.find(row=>row.model==='iCPursuitNeuralUCB'),epoch=models.find(row=>row.model==='iCEpochGreedyNeuralUCB');
  plot+=`<path d="M${x(pursuit.routeJain)},${y(pursuit.oracleAttainment)}L${x(epoch.routeJain)},${y(pursuit.oracleAttainment)}L${x(epoch.routeJain)},${y(epoch.oracleAttainment)}" class="contrast-line"/>`;
  for(const[row,index]of models.map((row,index)=>[row,index])){
    const offsets=[[8,29],[-8,29],[10,-20],[12,9],[12,-14]][index];
    plot+=`<g><title>${labels[row.model]}: ${format(row.oracleAttainment,5)}% attainment; ${format(row.routeJain,5)}% route Jain</title>${point(index,x(row.routeJain),y(row.oracleAttainment))}<text x="${x(row.routeJain)+offsets[0]}" y="${y(row.oracleAttainment)+offsets[1]}" class="point-label" text-anchor="${index===1?'end':'start'}">${labels[row.model]}</text></g>`;
  }
  return `<div class="insight-grid"><div class="chart-wrap">${plot}</svg>${legend()}</div><aside class="finding-card"><span class="kicker">MATCHED CASE · 10,000 FRAMES · 8 ROUTES</span><h3>Oracle attainment and route-use balance diverge</h3><p>Relative to iCPursuit, iCEpochGreedy achieved <strong>${format(epoch.oracleAttainment-pursuit.oracleAttainment)} pp higher</strong> Oracle attainment and <strong>${format(pursuit.routeJain-epoch.routeJain)} pp lower</strong> route-selection Jain.</p><p>The Jain contrast quantifies the distribution of route choices, not differences in service received by requests.</p><a href="#latest-method">Metric definitions and source lineage ↓</a></aside></div><div class="table-scroll"><table><caption>Matched Adaptive case · Default · T · scale 1 · position 4</caption><thead><tr><th scope="col">Policy</th><th scope="col">Oracle attainment</th><th scope="col">Route Jain</th><th scope="col">Reward / frame</th></tr></thead><tbody>${models.map(row=>`<tr><th scope="row">${labels[row.model]}</th><td>${format(row.oracleAttainment)}%</td><td>${format(row.routeJain)}%</td><td>${format(row.reward/10000,5)}</td></tr>`).join('')}</tbody></table></div>`;
}
function threatView(){
  const summaries=checkpoints.map(through=>summarize({...data,rows:data.rows.filter(row=>row.position<=through)},state));
  const index=checkpoints.indexOf(state.checkpoint),summary=summaries[index];
  const previous=new Map((summaries[index-1]?.cells??[]).map(cell=>[`${cell.model}/${cell.threat}`,cell.value]));
  const change=cell=>delta(cell.value,previous.get(`${cell.model}/${cell.threat}`),state.metric);
  const metricLabel=metricName(state.metric);
  const present=threats.filter(threat=>summary.cells.some(cell=>cell.threat===threat));
  const maximum=Math.max(...summaries.flatMap(result=>result.cells.map(cell=>cell.value)));
  const cells=summary.cells.map(cell=>{
    const x=present.indexOf(cell.threat),y=data.models.indexOf(cell.model), shade=maximum?cell.value/maximum:0;
    const color=shade>.62?'#fff':'#173735';
    return `<g><title>${labels[cell.model]} · ${cell.threat}: ${format(cell.value,6)}, ${change(cell)} change, ${cell.count} matched cells</title><rect x="${235+x*125}" y="${42+y*53}" width="116" height="46" rx="5" fill="hsl(175 34% ${98-62*shade}%)"/><text x="${293+x*125}" y="${61+y*53}" text-anchor="middle" fill="${color}">${format(cell.value,digitsFor(state.metric))}${unitFor(state.metric)}</text><text x="${293+x*125}" y="${78+y*53}" text-anchor="middle" fill="${color}" class="checkpoint-cell-delta">${change(cell)}</text></g>`;
  }).join('');
  const plot=svgStart(metricLabel,900,340)+present.map((threat,index)=>`<text x="${293+index*125}" y="24" text-anchor="middle">${threatLabels[threats.indexOf(threat)]}</text>`).join('')+data.models.map((model,index)=>`<text x="220" y="${70+index*53}" text-anchor="end">${labels[model]}</text>`).join('')+cells+'</svg>';
  const pair=summary.epoch;
  return `<div class="scope-result checkpoint-readout"><strong>${state.checkpoint} runs · ${edition} · ${summary.conditions.toLocaleString()} matched condition cells</strong><span>Positions 1–${state.checkpoint} · 4,000–${format(4000+2000*(state.checkpoint-1),0)} frames · six saved policies including Oracle</span></div><div class="chart-wrap heatmap">${plot}</div><p class="plot-caption">${metricLabel}; each selected condition receives equal weight. All policies are evaluated on the same condition set. Darker cells denote larger values on the same scale across all four checkpoints. <strong>${deltaHeading()}</strong>.</p><div class="comparison-strip"><div><span>iCPursuit vs EXP3</span><strong>${format(summary.pursuit.delta)} pp</strong><small>mean paired Oracle-attainment difference</small></div><div><span>Epoch-greedy vs iCPursuit</span><strong>${pair.delta>=0?'+':''}${format(pair.delta)} pp</strong><small>mean paired Oracle-attainment difference</small></div><div><span>Epoch-greedy paired outcomes</span><strong>${pair.wins} / ${pair.ties} / ${pair.losses}</strong><small>higher / equal / lower reward, ${summary.conditions} cells</small></div></div><p class="plot-caption">These contrasts are descriptive. Successive horizons are not independent replicates, and filtering does not re-estimate any policy.</p><div class="table-scroll"><table><caption>Exact aggregate values for the current filters</caption><thead><tr><th>Policy</th><th>Threat</th><th>${metricLabel}</th><th>${deltaHeading()}</th><th>Conditions</th></tr></thead><tbody>${summary.cells.map(cell=>`<tr><th scope="row">${labels[cell.model]}</th><td>${threatLabels[threats.indexOf(cell.threat)]}</td><td>${format(cell.value,6)}</td><td>${change(cell)}</td><td>${cell.count}</td></tr>`).join('')}</tbody></table></div>`;
}
function learning(){
  const left=75,top=28,width=750,height=272;
  let plot=svgStart('Cumulative recorded reward divided by the same-frame Oracle reward for five policies.');
  for(let tick=0;tick<=100;tick+=20)plot+=`<path d="M${left},${top+height*(1-tick/100)}h${width}" class="chart-grid"/><text x="${left-14}" y="${top+height*(1-tick/100)+5}" text-anchor="end">${tick}</text>`;
  for(let frame=2000;frame<=10000;frame+=2000)plot+=`<text x="${left+width*frame/10000}" y="325" text-anchor="middle">${frame/1000}k</text>`;
  for(const[index,model]of data.native.models.entries()){
    const points=[];
    for(let frame=100;frame<=10000;frame+=100)points.push(`${left+width*frame/10000},${top+height*(1-model.cumulativeReward[frame-1]/data.native.oracleCumulativeReward[frame-1])}`);
    plot+=`<polyline points="${points.join(' ')}" fill="none" stroke="${colors[index]}" stroke-width="2.5" stroke-dasharray="${['2 3','9 3','5 2','none','14 3 2 3'][index]}"/><title>${labels[model.model]}</title>`;
  }
  plot+=`<text x="450" y="370" text-anchor="middle">Recorded frame</text><text transform="translate(23 180) rotate(-90)" text-anchor="middle">Cumulative Oracle attainment (%)</text></svg>`;
  const prefix=nativePrefix(data,state.frames);
  return `<div class="chart-wrap">${plot}${legend()}</div><p class="plot-caption">Each curve divides cumulative policy reward by cumulative Oracle reward at the same decision frame. The chart shows 100-frame intervals; the JSON contains all 10,000 recorded cumulative values per policy.</p>${frameControl()}<div class="table-scroll"><table><caption>Exact recorded prefix through frame ${state.frames.toLocaleString()}</caption><thead><tr><th>Policy</th><th>Oracle attainment</th><th>Route Jain</th></tr></thead><tbody>${prefix.map(row=>`<tr><th scope="row">${labels[row.model]}</th><td>${format(row.oracleAttainment)}%</td><td>${format(row.routeJain)}%</td></tr>`).join('')}</tbody></table></div>`;
}
function frameControl(){return `<label class="frame-control">Inspect recorded frame <input id="recorded-frame" aria-label="Inspect recorded frame" type="range" min="100" max="10000" step="100" value="${state.frames}"><output for="recorded-frame">${state.frames.toLocaleString()}</output></label>`;}
function routes(){
  const prefix=nativePrefix(data,state.frames).find(row=>row.model===state.model),network=data.native.network;
  const mostUsed=prefix.counts.indexOf(Math.max(...prefix.counts));
  const route=network.routes[mostUsed].nodes;
  const xs=network.nodes.map(node=>node[1]),ys=network.nodes.map(node=>node[2]);
  const x=value=>42+370*(value-Math.min(...xs))/(Math.max(...xs)-Math.min(...xs));
  const y=value=>300-245*(value-Math.min(...ys))/(Math.max(...ys)-Math.min(...ys));
  const nodes=new Map(network.nodes.map(node=>[node[0],{x:x(node[1]),y:y(node[2])}]));
  const edgeKey=(first,second)=>[first,second].sort((a,b)=>a-b).join('-');
  const selected=new Set(route.slice(1).map((node,index)=>edgeKey(route[index],node)));
  let plot=svgStart(`Recorded 15-node network. Most-used route R${mostUsed+1} is highlighted.`,460,350);
  for(const[first,second]of network.edges){const from=nodes.get(first),to=nodes.get(second),active=selected.has(edgeKey(first,second));plot+=`<path d="M${from.x},${from.y}L${to.x},${to.y}" stroke="${active?'#00796d':'#d4dfe3'}" stroke-width="${active?4:1.2}"/>`;}
  for(const[id,node]of nodes)plot+=`<circle cx="${node.x}" cy="${node.y}" r="${route.includes(id)?11:8}" fill="${route.includes(id)?'#00796d':'#eff3f5'}" stroke="#8ea4ab"/><text x="${node.x}" y="${node.y+4}" text-anchor="middle" font-size="11" fill="${route.includes(id)?'white':'#233c43'}">${id}</text>`;
  plot+='</svg>';
  return `<div class="decision-controls"><label>Recorded policy <select id="recorded-policy">${data.models.map(model=>`<option value="${model}" ${state.model===model?'selected':''}>${labels[model]}</option>`).join('')}</select></label>${frameControl()}</div><div class="insight-grid"><div class="chart-wrap network-map">${plot}<p class="plot-caption">Original network · 15 nodes · 8 candidate routes. Highlight: most-used route R${mostUsed+1} (${route.join(' → ')}).</p></div><div><h3>Distribution of recorded route selections</h3><p><strong>${format(prefix.routeJain)}% route-selection Jain</strong> through frame ${state.frames.toLocaleString()}.</p><div class="route-bars">${prefix.counts.map((count,index)=>`<div><span>R${index+1}</span><div class="route-track"><span style="width:${100*count/state.frames}%" class="${index===mostUsed?'dominant':''}"></span></div><strong>${format(100*count/state.frames,1)}%</strong><small>${count.toLocaleString()} decisions</small></div>`).join('')}</div></div></div><p class="plot-caption">The route-selection Jain calculation includes all eight candidates, including routes with zero selections. Route-use balance is distinct from request-service equity or reward balance across threats.</p>`;
}
function checkpointPlot(cohorts,models,metric,compareOnly=false){
  const field=metric==='oracleAttainment'?'value':metric;
  const series=models.map(model=>cohorts.map(cohort=>cohort.cells.find(row=>row.model===model)[field]));
  const active=checkpoints.indexOf(state.checkpoint);
  const values=series.flat(), step=metric==='oracleAttainment'?5:.025;
  const minimum=Math.floor(Math.min(...values)/step)*step;
  const maximum=Math.max(minimum+step,Math.ceil(Math.max(...values)/step)*step);
  const x=index=>78+250*index/3;
  const y=value=>185-160*(value-minimum)/(maximum-minimum);
  const title=metricName(metric);
  let plot=svgStart(`${title} through ${state.checkpoint} saved runs. ${deltaHeading()}.`,350,235);
  for(let tick=0;tick<=4;tick++){
    const value=minimum+tick*(maximum-minimum)/4;
    plot+=`<path d="M78,${y(value)}H328" class="chart-grid"/><text x="68" y="${y(value)+4}" text-anchor="end">${format(value,metric==='oracleAttainment'?1:3)}</text>`;
  }
  plot+=`<path d="M${x(active)},24V185" class="checkpoint-guide"/>`;
  checkpoints.forEach((n,i)=>{plot+=`<text x="${x(i)}" y="205" text-anchor="middle" class="${i===active?'checkpoint-current':''}">${n}</text>`;});
  series.forEach((values,row)=>{
    const model=models[row], color=data.models.indexOf(model);
    const start=compareOnly?Math.max(0,active-1):0;
    const points=values.slice(start,active+1).map((value,index)=>[x(index+start),y(value)]);
    plot+=`<g><title>${labels[model]}: ${format(values[active],digitsFor(metric))}${unitFor(metric)} · ${delta(values[active],values[active-1],metric)}</title><polyline points="${points.map(p=>p.join(',')).join(' ')}" fill="none" stroke="${colors[color]}" stroke-width="2" stroke-dasharray="${['2 3','9 3','5 2','none','14 3 2 3'][color]}"/>${points.map(([cx,cy],i)=>point(color,cx,cy,i===points.length-1?5:3)).join('')}</g>`;
  });
  plot+='<text x="203" y="229" text-anchor="middle">Saved runs included</text></svg>';
  return `<div class="checkpoint-figure"><h3>${title}</h3><div class="checkpoint-figure-grid"><div class="chart-wrap">${plot}</div><div class="table-scroll"><table class="checkpoint-delta-table"><thead><tr><th scope="col">Policy</th><th scope="col">${state.checkpoint} runs</th><th scope="col">${deltaHeading()}</th></tr></thead><tbody>${series.map((values,i)=>{
    const index=data.models.indexOf(models[i]);
    return `<tr><th scope="row" style="--policy-color:${colors[index]}"><svg viewBox="0 0 16 16" aria-hidden="true">${point(index,8,8,4)}</svg>${labels[models[i]]}</th><td>${format(values[active],digitsFor(metric))}${unitFor(metric)}</td><td>${delta(values[active],values[active-1],metric)}</td></tr>`;
  }).join('')}</tbody></table></div></div></div>`;
}
function drawCheckpointPlot(){
  const panel=document.getElementById('latest-checkpoint-plot');
  if(state.view==='threats'){
    panel.innerHTML=threatView();
    return;
  }
  defaultCohorts??=checkpoints.map(through=>routeCheckpoint(data,through));
  const routesView=state.view==='routes';
  const comparison=state.view==='tradeoff';
  panel.innerHTML=`<p class="checkpoint-readout"><strong>${state.checkpoint} runs · ${edition} outcomes</strong> · P165 UCB · Default · Adaptive · T · scale ×1. Positions 1–${state.checkpoint} weighted equally.</p>${checkpointPlot(defaultCohorts,routesView?[state.model]:data.models,routesView?'rewardPerFrame':'oracleAttainment',comparison)}`;
}
function render(){
  for(const button of root.querySelectorAll('[data-view]')){
    const selected=button.dataset.view===state.view;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
  }
  const across=state.view==='threats';
  document.getElementById('cohort-controls').hidden=!across;
  drawCheckpointPlot();
  for(const key of ['allocator','replay','scale','threat','metric'])document.getElementById('latest-'+key).value=state[key];
  const panel=document.getElementById('latest-panel');
  panel.setAttribute('aria-labelledby','tab-'+state.view);
  const recording=document.getElementById('latest-native-plot');
  recording.hidden=across;
  if(across){recording.innerHTML='';return;}
  const heading={tradeoff:'Routing utility and route-selection balance',learning:'Recorded learning trajectories',routes:'Recorded route selections'}[state.view];
  recording.innerHTML=`<h3>Historical · ${heading}</h3>${fixedCheckpointMarkup(4,'P165 UCB · Default · Adaptive · T · scale ×1 · 10,000 saved decisions')}${({tradeoff,learning,routes})[state.view]()}`;
  const slider=document.getElementById('recorded-frame');
  if(slider)slider.addEventListener('change',()=>{state.frames=Number(slider.value);writeLocation();render();document.getElementById('recorded-frame').focus();});
  const policy=document.getElementById('recorded-policy');
  if(policy)policy.addEventListener('change',()=>{state.model=policy.value;writeLocation();render();document.getElementById('recorded-policy').focus();});
}
function setupRouteCheckpoint(){
  const control=document.getElementById('route-checkpoint-count');
  if(!control)return;
  const panel=document.getElementById('route-checkpoint-panel');
  const attack=document.getElementById('route-checkpoint-threat');
  const allocator=document.getElementById('route-checkpoint-allocator');
  const policy=document.getElementById('route-checkpoint-policy');
  const options=(items,selected)=>items.map(([value,label])=>
    new Option(label,value,false,value===selected));
  attack.replaceChildren(...options(threats.map((code,i)=>[code,threatLabels[i]]),'adaptive'));
  allocator.replaceChildren(...options(allowed.allocator.slice(1).map(value=>
    [value,value==='ThompsonSampling'?'Thompson sampling':value]),'Default'));
  policy.replaceChildren(...options([['all','All five policies'],...data.models.map(model=>[model,model])],'all'));
  const draw=()=>{
    const cohorts=checkpoints.map(through=>routeCheckpoint(data,through,allocator.value,attack.value));
    const snapshot=cohorts[checkpoints.indexOf(state.checkpoint)];
    const models=policy.value==='all'?data.models:[policy.value];
    panel.innerHTML=`<p class="checkpoint-readout"><strong>${state.checkpoint} runs · ${edition} scalar results</strong> · ${snapshot.conditions} saved positions per policy · 4,000 to ${snapshot.lastHorizon.toLocaleString()} frames</p><div class="checkpoint-chart-pair">${checkpointPlot(cohorts,models,'oracleAttainment')}${checkpointPlot(cohorts,models,'rewardPerFrame')}</div>`;
  };
  mountCheckpoint(control,document.getElementById('decisions'),checkpoint=>{
    state.checkpoint=checkpoint;
    draw();
  });
  for(const field of [attack,allocator,policy]){
    field.disabled=false;
    field.addEventListener('change',draw);
  }
}

async function load(){
  try{
    data=await scalarView(await loadLatestEvidence(root.dataset.sourceSha256));
    readLocation();render();
    root.dataset.ready='true';
    setupRouteCheckpoint();
    mountCheckpoint(document.getElementById('latest-checkpoints'),
      document.getElementById('evidence'),checkpoint=>{
        state.checkpoint=checkpoint;
        drawCheckpointPlot();
      });
    document.getElementById('latest-status').textContent=edition+' · 7,200 scalar outcomes · 5 historical policy histories';
    for(const control of root.querySelectorAll('[disabled]'))control.disabled=false;
    const tabs=[...root.querySelectorAll('[data-view]')];
    tabs.forEach((button,index)=>{
      button.addEventListener('click',()=>{state.view=button.dataset.view;writeLocation();render();});
      button.addEventListener('keydown',event=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
        event.preventDefault();const target=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length;
        tabs[target].click();tabs[target].focus();
      });
    });
    for(const key of ['allocator','replay','scale','threat','metric'])document.getElementById('latest-'+key).addEventListener('change',event=>{state[key]=event.target.value;writeLocation();render();});
    document.getElementById('latest-reset').addEventListener('click',()=>{for(const key of ['allocator','replay','scale','threat'])state[key]='all';state.metric='oracleAttainment';writeLocation();render();});
    addEventListener('popstate',()=>{readLocation();render();});
  }catch(error){
    document.getElementById('latest-status').textContent='Interactive evidence could not load. The measured finding and downloads remain available. Reload to retry.';
    document.getElementById('latest-status').setAttribute('role','alert');
    const checkpoint=document.getElementById('route-checkpoint-panel');
    if(checkpoint)checkpoint.textContent='Recorded checkpoint summaries could not load. Reload to retry.';
    console.error(error);
  }
}
load();
