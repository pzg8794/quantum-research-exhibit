import {grids,scalarView,edition} from './corrected.mjs';
let products;
import {policyNames,strategyNames,threatNames,replayPrefix,jointPass,assignmentKey,recordedFrame,prefixMetrics,threatRewardDeltas,decisionRouteShares,simulateRouteChoices,recordedPair} from './mediation-model.mjs?v=20261210-fast-checkpoints';
import {mountCheckpoint,checkpoints,fixedCheckpointMarkup} from './checkpoint-cycle.mjs?v=20261210-evidence-plots';
import {loadLatestEvidence,summarize} from './latest-model.mjs?v=20261210-fast-checkpoints';
import {routeCheckpointSummary,savedRouteAt} from './p165-route-checkpoints.mjs';

const root=document.getElementById('mediation-explorer');
const P='iCPursuitNeuralUCB',E='iCEpochGreedyNeuralUCB';
const state={policy:'all',stage:10,metric:'Jain',display:'delta',study:165,assignment:0,assignmentCheckpoint:10,routeCheckpoint:10,recording:'checkpoint',frame:221,mediation:'M4',version:'v1'};
const ink={M0:'#72818b',M1:'#00776e',M2:'#2863a5',M3:'#9d590d',M4v1:'#7855a0',M4v2:'#3b67ad',Epoch:'#3b67ad'};
const f=(n,d=2)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const name=m=>policyNames[m]||m.replace('NeuralUCB','-NUCB');
const policyColors=['#007b77','#2863a5','#a6530a'];
const signature=r=>Object.values(r.choice).map(v=>v===P?'P':'E').join(' / ');
const svg=(label,w=760,h=350)=>`<svg class="mediation-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">`;
let data,history,m4Checkpoints,routeEvidence;
const recording=()=>routeEvidence&&state.recording==='checkpoint'?routeEvidence.playback[state.routeCheckpoint]:null;
const isHistorical=()=>!recording();
const replayPosition=()=>isHistorical()?4:state.routeCheckpoint;

function remember(){
  const url=new URL(location.href);
  for(const key of ['policy','metric','display','study','assignment','mediation','version'])url.searchParams.set('med_'+key,String(state[key]));
  historyReplace(url);
}
function historyReplace(url){window.history.replaceState(window.history.state,'',url);}
function currentStudy(){
  if(products?.[state.study]){
    return products[state.study][state.assignmentCheckpoint][document.getElementById('study-mode').value].study;
  }
  const studies=state.assignmentCheckpoint===10?data.retrospective:m4Checkpoints[state.assignmentCheckpoint];
  return studies.find(row=>row.pipeline===state.study);
}
function selectedIndex(study){return study.evaluated.findIndex(r=>assignmentKey(r,data.threats)===assignmentKey(study.selection,data.threats));}

function drawThreats(profile=data.threatProfile, count=240){
  const order=profile.policyOrder,colors=policyColors;
  document.getElementById('p165-threat-scope').textContent=
    `${edition} · P165 UCB · ${count/24} runs · Mean reward per frame across ${count} matched conditions per attack.`;
  let out=svg('P165: recorded mean reward per frame across five threat regimes.',760,300);
  const x=i=>90+145*i,y=v=>240-390*v;
  for(let i=0;i<=5;i++)out+=`<path d="M70,${y(i/10)}H700" stroke="#e1e8eb"/><text x="57" y="${y(i/10)+4}" text-anchor="end">${(i/10).toFixed(1)}</text>`;
  order.forEach((model,m)=>{
    const points=data.threats.map((t,i)=>`${x(i)},${y(profile.means[t][m])}`).join(' ');
    out+=`<polyline points="${points}" fill="none" stroke="${colors[m]}" stroke-width="3" stroke-dasharray="${['none','10 5','3 5'][m]}"/>`;
    data.threats.forEach((t,i)=>{
      const cx=x(i),cy=y(profile.means[t][m]),color=colors[m];
      const mark=m===0?`<circle cx="${cx}" cy="${cy}" r="4.5" fill="${color}"/>`:m===1?`<rect x="${cx-4.5}" y="${cy-4.5}" width="9" height="9" fill="${color}"/>`:`<path d="M${cx},${cy-6}L${cx-5},${cy+4}L${cx+5},${cy+4}Z" fill="${color}"/>`;
      out+=`<g><title>${name(model)} · ${threatNames[t]}: ${f(profile.means[t][m],6)}</title>${mark}</g>`;
    });
  });
  data.threats.forEach((t,i)=>out+=`<text x="${x(i)}" y="270" text-anchor="middle">${t==='onlineadaptive'?'Online adapt.':threatNames[t]}</text>`);
  out+='</svg>';
  out+=`<div class="legend">${order.map((m,i)=>`<span><i class="dot" style="background:${colors[i]}"></i>${name(m)}</span>`).join('')}</div><div class="table-scroll"><table><caption>Recorded mean reward / frame · ${count} matched conditions per threat</caption><thead><tr><th>Policy</th>${data.threats.map(t=>`<th>${threatNames[t]}</th>`).join('')}</tr></thead><tbody>${order.map((m,i)=>`<tr><th scope="row">${name(m)}</th>${data.threats.map(t=>`<td>${f(profile.means[t][i],3)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  document.getElementById('mediation-threat-chart').innerHTML=out;
  const deltas=threatRewardDeltas({...data,threatProfile:profile});
  document.getElementById('mediation-threat-delta').innerHTML=`<table class="threat-delta"><caption>iCEpochGreedy minus iCPursuit · mean reward / frame</caption><thead><tr><th scope="col">Difference</th>${data.threats.map(threat=>`<th scope="col">${threatNames[threat]}</th>`).join('')}</tr></thead><tbody><tr><th scope="row">Epoch − Pursuit</th>${deltas.map(({delta})=>`<td class="${delta>0?'higher':delta<0?'lower':''}">${delta>0?'+':''}${f(delta,4)}</td>`).join('')}</tr></tbody></table>`;
  const contrasts=[
    ['iCEpochGreedy',deltas.filter(({delta})=>delta>0)],
    ['iCPursuit',deltas.filter(({delta})=>delta<0)],
    ['Equal mean reward',deltas.filter(({delta})=>delta===0)]
  ];
  document.getElementById('threat-contrast-summary').innerHTML=`<dl class="threat-contrasts">${contrasts.filter(([,regimes])=>regimes.length).map(([label,regimes])=>`<div><dt>${label}</dt><dd>${regimes.map(({threat})=>threatNames[threat]).join(' · ')}</dd></div>`).join('')}</dl>`;
}
async function setupThreatCheckpoints(earlier){
  if(!earlier)return;
  try{
    const source=await scalarView(await loadLatestEvidence(earlier.dataset.sourceSha256));
    const order=data.threatProfile.policyOrder;
    const profiles=new Map(checkpoints.map(checkpoint=>{
      const selected={...source,rows:source.rows.filter(row=>row.position<=checkpoint)};
      const {cells}=summarize(selected,{allocator:'all',replay:'all',scale:'all',threat:'all',
        metric:'rewardPerFrame'});
      const means=Object.fromEntries(data.threats.map(threat=>[threat,order.map(model=>
        cells.find(row=>row.model===model&&row.threat===threat).rewardPerFrame)]));
      return [checkpoint,{policyOrder:order,means}];
    }));
    mountCheckpoint(document.getElementById('threat-checkpoints'),document.getElementById('threats'),
      checkpoint=>drawThreats(profiles.get(checkpoint),24*checkpoint));
  }catch(error){console.error(error);}
}
function drawReplay(){
  const rows=replayPrefix(data,state.stage,state.policy),models=data.replay.models.filter(m=>rows.some(r=>r.model===m));
  const key=state.metric,count=rows[0].count,delta=state.display==='delta';
  const groups=models.map(model=>({model,rows:rows.filter(r=>r.model===model).sort((a,b)=>a.strategy.localeCompare(b.strategy))}));
  const values=checkpoints.flatMap(n=>replayPrefix(data,n,state.policy)).flatMap(r=>delta?[r['after'+key]-r['before'+key]]:[r['before'+key],r['after'+key]]);
  const lo=delta?Math.min(0,...values)*1.26:0,upper=Math.max(0,...values);
  const hi=upper>0?upper*(delta?1.26:1.16):lo===0?1:0;
  const width=760,height=groups.length*132+55,left=160,right=688,x=v=>left+(v-lo)/(hi-lo)*(right-left);
  const absoluteLabel=key==='Jain'?'Route-selection Jain (%)':'Mean reward per decision frame';
  const axisLabel=delta?(key==='Jain'?'Change in route-selection Jain (pp)':'Change in reward per decision frame'):absoluteLabel;
  let chart=svg(`P170 saved replay: ${axisLabel}.`,width,height);
  for(let i=0;i<=4;i++){
    const v=lo+(hi-lo)*i/4,xx=x(v);
    chart+=`<path d="M${xx},12V${height-47}" stroke="#e1e8eb"/><text x="${xx}" y="${height-29}" text-anchor="middle">${f(v,key==='Jain'?2:5)}</text>`;
  }
  if(delta)chart+=`<path d="M${x(0)},12V${height-47}" stroke="#8a9fae"/>`;
  groups.forEach((g,index)=>{
    const base=25+index*132;
    chart+=`<text x="8" y="${base-8}" class="label">${name(g.model)}</text>`;
    const items=delta?g.rows.map(r=>({id:r.strategy,value:r['after'+key]-r['before'+key]})):[{id:'M0',value:g.rows[0]['before'+key]},...g.rows.map(r=>({id:r.strategy,value:r['after'+key]}))];
    items.forEach((r,i)=>{
      const y=base+i*27;
      const labelX=r.value<0?x(r.value)-7:x(r.value)+8;
      chart+=`<text x="36" y="${y+13}" text-anchor="end">${r.id}</text><rect x="${Math.min(x(0),x(r.value))}" y="${y}" width="${Math.abs(x(r.value)-x(0))}" height="18" rx="2" fill="${ink[r.id]}"/><text x="${labelX}" y="${y+13}" class="value" text-anchor="${r.value<0?'end':'start'}">${delta&&r.value>0?'+':''}${f(r.value,key==='Jain'?3:7)}</text>`;
    });
  });
  chart+=`<text x="${(left+right)/2}" y="${height-6}" text-anchor="middle">${axisLabel}</text></svg>`;
  document.getElementById('mediation-replay-panel').innerHTML=`<p class="mediation-support checkpoint-readout"><strong>${state.stage} runs · ${count.toLocaleString()} conditions per policy/rule</strong> · positions 1–${state.stage}</p><div class="replay-results-grid">${chart}<div class="table-scroll"><table class="mediation-table"><caption>${absoluteLabel} · saved replay means</caption><thead><tr><th scope="col">Policy</th><th scope="col">M0</th><th scope="col">M1</th><th scope="col">M2</th><th scope="col">M3</th></tr></thead><tbody>${groups.map(g=>`<tr><th scope="row">${name(g.model)}</th><td>${f(g.rows[0]['before'+key],key==='Jain'?5:7)}</td>${g.rows.map(r=>`<td>${f(r['after'+key],key==='Jain'?5:7)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div><p class="mediation-interpretation">These estimates are descriptive means over the selected recorded conditions. Positions identify batches of conditions, not independent replicate trials.</p>`;
}
function fillAssignments(){
  const s=currentStudy(),select=document.getElementById('m4-assignment');
  select.innerHTML=s.evaluated.map((r,i)=>`<option value="${i}">${i+1} · ${signature(r)}${i===selectedIndex(s)?' · checkpoint selection':''}</option>`).join('');
  select.value=String(state.assignment);
}
function drawAssignment(refreshChoices=true){
  const s=currentStudy(),selected=s.evaluated[state.assignment],target=s.jointObjective;
  const x=v=>75+650*v/100,y=v=>330-280*v/100;
  let plot=svg(`P${state.study}: all 32 recorded policy assignments, Oracle attainment versus threat-reward Jain.`,820,390).replace('role="img"','role="group"');
  plot+=`<rect x="${x(target.oracleGapReduction)}" y="${y(100)}" width="${x(100)-x(target.oracleGapReduction)}" height="${y(target.threatJain)-y(100)}" fill="#dfeee6"/>`;
  for(let tick=0;tick<=100;tick+=20)plot+=`<path d="M75,${y(tick)}H725M${x(tick)},50V330" stroke="#e1e8eb"/><text x="63" y="${y(tick)+4}" text-anchor="end">${tick}</text><text x="${x(tick)}" y="351" text-anchor="middle">${tick}</text>`;
  plot+=`<path d="M${x(target.oracleGapReduction)},50V330M75,${y(target.threatJain)}H725" stroke="#117e79" stroke-dasharray="6 5"/>`;
  s.evaluated.forEach((r,i)=>{
    const fixed=new Set(Object.values(r.choice)).size===1,pass=jointPass(r,target),cx=x(r.oracleGapReduction),cy=y(r.threatJain);
    const color=fixed?'#172c46':pass?'#117e79':'#a1abb4';
    plot+=`<g role="button" tabindex="0" data-m4-assignment="${i}" aria-label="Assignment ${i+1}: ${f(r.oracleGapReduction)} percent Oracle attainment, ${f(r.threatJain)} percent threat Jain"><title>${signature(r)} · ${pass?'joint target met':'joint target missed'}</title>${fixed?`<rect x="${cx-5}" y="${cy-5}" width="10" height="10" fill="${color}"/>`:`<circle cx="${cx}" cy="${cy}" r="4.5" fill="${color}"/>`}${i===state.assignment?`<circle cx="${cx}" cy="${cy}" r="10" fill="none" stroke="var(--checkpoint-ink,#7855a0)" stroke-width="3"/>`:''}</g>`;
  });
  plot+='<text x="400" y="383" text-anchor="middle">Mean same-condition Oracle attainment (%)</text><text transform="translate(18 205) rotate(-90)" text-anchor="middle">Threat-reward Jain (%)</text></svg>';
  const mode=document.getElementById('study-mode');
  if(mode)mode.parentElement.hidden=state.study===170;
  const scope=products?.[state.study]?'Corrected · '+mode.selectedOptions[0].text:'Historical';
  const passes=jointPass(selected,target);
  if(refreshChoices)document.getElementById('m4-assignment-controls').innerHTML=data.threats.map(t=>`<label>${threatNames[t]}<select data-choice-threat="${t}" aria-label="M4 policy for ${threatNames[t]}"><option value="${P}" ${selected.choice[t]===P?'selected':''}>Pursuit</option><option value="${E}" ${selected.choice[t]===E?'selected':''}>Epoch-greedy</option></select></label>`).join('');
  document.getElementById('m4-analysis-panel').innerHTML=`<div class="m4-scatter-grid"><div>${plot}<p class="caption">Squares: fixed policies. Green: mixed assignments meeting both targets. Gray: other recorded mixed assignments. Ring: selected point. Dashed lines: strongest fixed-policy targets.</p></div><div><p class="checkpoint-readout"><strong>${state.assignmentCheckpoint} runs</strong> · ${scope} · P${state.study} · ${s.conditions.toLocaleString()} matched conditions</p><p class="caption">${s.qualifiedMixed} of 30 mixed assignments meet both targets.${s.qualifiedMixed?"":" The default is the higher-attainment fixed policy."}</p><h3>${passes?'Both fixed-policy targets met':'Joint target not met'}</h3><div class="m4-score-list"><div><span>Oracle attainment</span><strong>${f(selected.oracleGapReduction)}%</strong><small>Target ${f(target.oracleGapReduction)}%</small></div><div><span>Threat-reward Jain</span><strong>${f(selected.threatJain)}%</strong><small>Target ${f(target.threatJain)}%</small></div><div><span>Reward / frame</span><strong>${f(selected.rewardPerFrame,5)}</strong></div></div><p class="caption">These retrospective scores use matched saved outcomes through the selected checkpoint.</p></div></div><div class="table-scroll"><table class="mediation-table"><caption>Fixed policies and selected assignment · P${state.study} · ${state.assignmentCheckpoint} runs</caption><thead><tr><th>Assignment</th><th>Oracle attainment</th><th>Threat Jain</th><th>Reward/frame</th></tr></thead><tbody>${[...s.fixed.map((r,i)=>({label:i?'Fixed Epoch-greedy':'Fixed Pursuit',...r})),{label:'Selected assignment',...selected}].map(r=>`<tr><th scope="row">${r.label}</th><td>${f(r.oracleGapReduction,5)}%</td><td>${f(r.threatJain,5)}%</td><td>${f(r.rewardPerFrame,7)}</td></tr>`).join('')}</tbody></table></div><details><summary>Inspect all 32 recorded assignments</summary><div class="table-scroll"><table class="mediation-table"><thead><tr><th>No.</th><th>Policies: None / Stochastic / Markov / Adaptive / Online adaptive</th><th>Attainment</th><th>Threat Jain</th><th>Joint gate</th></tr></thead><tbody>${s.evaluated.map((r,i)=>`<tr><td>${i+1}</td><td><button class="assignment-row" type="button" data-m4-assignment="${i}">${signature(r)}</button></td><td>${f(r.oracleGapReduction,5)}</td><td>${f(r.threatJain,5)}</td><td>${jointPass(r,target)?'Met':'Missed'}</td></tr>`).join('')}</tbody></table></div></details>`;
  document.getElementById('m4-assignment').value=String(state.assignment);
}

function networkMap(paths,label){
  const network=data.native.network,xx=network.nodes.map(n=>n[1]),yy=network.nodes.map(n=>n[2]);
  const x=v=>30+400*(v-Math.min(...xx))/(Math.max(...xx)-Math.min(...xx)),y=v=>250-220*(v-Math.min(...yy))/(Math.max(...yy)-Math.min(...yy));
  const nodes=new Map(network.nodes.map(n=>[n[0],[x(n[1]),y(n[2])]]));
  let out=svg(label,460,285);
  for(const[a,b]of network.edges){const A=nodes.get(a),B=nodes.get(b);out+=`<path d="M${A.join(',')}L${B.join(',')}" stroke="#c8d4db" stroke-width="1.2"/>`;}
  const active=new Set();
  paths.forEach(p=>{
    const route=network.routes[p.route].nodes;route.forEach(n=>active.add(n));
    out+=`<polyline points="${route.map(n=>nodes.get(n).join(',')).join(' ')}" fill="none" stroke="${p.color}" stroke-width="${p.dashed?4:5}" stroke-dasharray="${p.dashed?'8 5':'none'}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  for(const[id,pos]of nodes){const endpoint=id===1||id===14;out+=`<circle cx="${pos[0]}" cy="${pos[1]}" r="${endpoint?11:active.has(id)?8:5}" fill="${endpoint?'#172c46':active.has(id)?'#fff':'#e7edef'}" stroke="#8a9fae"/><text x="${pos[0]}" y="${pos[1]+4}" text-anchor="middle" style="fill:${endpoint?'white':'#172c46'};font-weight:700">${endpoint?(id===1?'S':'D'):id}</text>`;}
  return out+'</svg>';
}
function drawNativeFrame(){
  const view=recording();
  if(view){
    const mask=view.availability?.[state.frame-1];
    const disrupted=data.native.network.routes.flatMap((_,i)=>mask&(1<<i)?[]:['R'+(i+1)]);
    const cards=[[P,'M0 · iCPursuit','#117e79'],[E,'Fixed reference · Epoch-greedy','#3b67ad']].map(([model,label,color])=>{
      const choice=savedRouteAt(view,model,state.frame);
      const selected=`R${choice.route+1}${choice.available===null?'':choice.available?' · available':' · disrupted'}`;
      return `<article class="card decision-card"><p class="label">Original policy history</p><h3>${label}</h3>${networkMap([{route:choice.route,color:choice.available===false?'#aa4c4f':color,dashed:choice.available===false}],`${label}: ${selected}`)}<p class="caption"><strong>Selected ${selected}</strong></p></article>`;
    });
    document.getElementById('native-decision-panel').innerHTML=`<p class="native-disruption"><strong>Position ${state.routeCheckpoint} · Decision ${state.frame.toLocaleString()}</strong> · ${mask===undefined?'Shared availability mask unavailable':disrupted.length?disrupted.join(', ')+' disrupted':'all eight routes available'}</p><div class="grid2 native-pair">${cards.join('')}</div>`;
    document.getElementById('native-frame').value=state.frame;
    document.getElementById('native-frame-value').textContent=state.frame.toLocaleString();
    return;
  }
  const current=recordedFrame(data,history,state.frame);
  const pair=recordedPair(current,state.mediation,state.version);
  const labels={M0:'M0 · No mediation',M1:'M1 · Fairness-first',M2:'M2 · Performance-first',
    M3:'M3 · Joint objectives',M4v1:'M4-v1 · Combined policies',M4v2:'M4-v2 · Combined policies'};
  const disabled=data.native.network.routes.flatMap((_,i)=>current.mask&(1<<i)?[]:['R'+(i+1)]);
  const panels=pair.routes.map(({id,route,available})=>{
    const label=labels[id];
    const selection=`R${route+1} · ${available?'available':'disrupted'}`;
    const source=id==='M0'?'Original history':id.startsWith('M4')?'Executed combination':'Saved mediation replay';
    const paths=[{route,color:available?(id==='M0'?'#117e79':ink[id]):'#aa4c4f',dashed:!available}];
    const proposals=id.startsWith('M4')&&pair.proposals
      ? `<p class="caption">Pursuit proposed R${pair.proposals.pursuit+1} · Epoch proposed R${pair.proposals.epoch+1} · ${pair.proposals.reason}</p>`
      : '';
    return `<article class="card decision-card"><p class="label">${source}</p><h3>${label}</h3>${networkMap(paths,label+': '+selection)}<p class="caption"><strong>Selected ${selection}</strong></p>${proposals}</article>`;
  });
  document.getElementById('native-decision-panel').innerHTML=`<p class="native-disruption"><strong>Recorded decision ${current.frame.toLocaleString()}</strong> · ${disabled.length?disabled.join(', ')+' disrupted':'all eight routes available'}</p><div class="grid2 native-pair">${panels.join('')}</div>`;
  document.getElementById('native-frame').value=current.frame;
  document.getElementById('native-frame-value').textContent=current.frame.toLocaleString();
  if(history)drawPrefix(current.frame,'M4'+state.version);
}

function drawNative(){
  const {mediation,version}=state;
  const m4='M4'+version;
  const selected=mediation==='M4'?m4:mediation;
  const fixed=isHistorical();
  document.getElementById('native-version-label').hidden=!fixed||mediation!=='M4';
  document.getElementById('native-mediation-label').hidden=!fixed;
  document.getElementById('load-mediation-history').hidden=!fixed;
  const slider=document.getElementById('native-frame');
  slider.max=recording()?.frames??10000;
  slider.disabled=fixed&&!history;
  document.getElementById('native-recording-scope').innerHTML=fixed
    ?fixedCheckpointMarkup(4,'10,000 saved decisions')
    :`<p class="checkpoint-readout"><strong>Position ${state.routeCheckpoint} · ${Number(slider.max).toLocaleString()} saved decisions</strong> · Latest run in this checkpoint. Position 4 offers the recorded M0–M4 comparison.</p>`;
  drawNativeFrame();
  drawNativeResults(selected,m4,fixed);
}

function drawNativeResults(selected,m4,fixed){
  const {version}=state;
  const metrics=data.native.metrics;
  document.getElementById('native-table-title').textContent=fixed?'Fixed and mediated policies · all 10,000 decisions':'Fixed and mediated policies · checkpoint means';
  document.getElementById('native-route-caption').textContent=fixed?'Share of all 10,000 decisions selecting R2 in this recording.':'Mean of each run’s R2 selection share, with equal weight per run.';
  document.getElementById('native-target-caption').hidden=!fixed;
  if(!fixed){
    drawRecoveredResults();
    drawRecoveredTrajectories(recording());
    return;
  }
  for(const id of ['native-table-scope','native-route-scope','native-target-scope']){
    document.getElementById(id).innerHTML=fixedCheckpointMarkup(4,'Full recording');
  }
  document.getElementById('native-route-share').innerHTML=decisionRouteShares(metrics,1).map((row,index)=>`<div><div class="route-share-label"><span>${index===0?'iCPursuit':'iCEpochGreedy'} · R2</span><strong>${f(row.percent,1)}%</strong></div><meter class="${index===0?'pursuit':'epoch'}" min="0" max="100" value="${row.percent}" aria-label="${index===0?'iCPursuit':'iCEpochGreedy'}: R2 share" title="${row.chosen.toLocaleString()} of ${row.decisions.toLocaleString()} decisions">${f(row.percent,1)}%</meter></div>`).join('');
  document.getElementById('native-final-table').innerHTML=`<div class="table-scroll"><table class="mediation-table"><thead><tr><th>Policy / strategy</th><th>Route Jain</th><th>Reward/frame</th><th>Attainment</th></tr></thead><tbody>${metrics.map(m=>`<tr class="${m.id===selected?'selected-native':''}"><th scope="row">${m.label}</th><td>${f(m.routeJain)}%</td><td>${f(m.rewardPerFrame,5)}</td><td>${f(m.oracleAttainment)}%</td></tr>`).join('')}</tbody></table></div>`;
  const m=metrics.find(r=>r.id===m4),targetA=Math.max(...metrics.filter(r=>['M0','Epoch'].includes(r.id)).map(r=>r.oracleAttainment)),targetJ=Math.max(...metrics.filter(r=>['M0','Epoch'].includes(r.id)).map(r=>r.routeJain));
  const pass=m.oracleAttainment+1e-10>=targetA&&m.routeJain+1e-10>=targetJ;
  document.getElementById('native-joint-result').innerHTML=`<p class="native-gate">M4-${version}: <strong>${pass?'both targets met':'joint target missed'}</strong></p><div class="m4-score-list"><div><span>Recorded Oracle attainment</span><strong>${f(m.oracleAttainment)}%</strong><small>Strongest fixed target ${f(targetA)}%</small></div><div><span>Recorded route Jain</span><strong>${f(m.routeJain)}%</strong><small>Strongest fixed target ${f(targetJ)}%</small></div></div><p class="caption">${version==='v1'?'This original recorded combination falls below the strongest constituent on both objectives.':'Native-feedback v2 exceeds the route-Jain target but falls below the routing target in this case.'} This single-case execution is separate from the retrospective five-threat assignment.</p>`;
  if(!history){
    document.getElementById('native-prefix-panel').innerHTML='';
  }
}

function drawRecoveredResults(){
  const count=state.routeCheckpoint;
  const rows=routeCheckpointSummary(routeEvidence,count);
  const previous=checkpoints[checkpoints.indexOf(count)-1];
  const prior=previous?routeCheckpointSummary(routeEvidence,previous):[];
  const delta=(value,old)=>old===undefined?'':` · ${value>=old?'+':''}${f(value-old)} pp vs ${previous}`;
  const title={...strategyNames,[P]:'M0 · iCPursuit',[E]:'Fixed · Epoch-greedy'};
  const scopes={
    'native-table-scope':`Positions 1–${count} · equal weight per saved run`,
    'native-route-scope':`Positions 1–${count} · mean per-run selection share`,
    'native-target-scope':`Positions 1–${count} · strongest fixed-policy mean on each metric`,
  };
  for(const [id,scope] of Object.entries(scopes))document.getElementById(id).innerHTML=`<p class="checkpoint-readout"><strong>${count} runs</strong> · ${scope}</p>`;
  document.getElementById('native-final-table').innerHTML=`<div class="table-scroll"><table class="mediation-table"><thead><tr><th>Policy / strategy</th><th>Coverage</th><th>Route Jain</th><th>Reward/frame</th><th>Oracle attainment</th></tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${row.id.startsWith('M')?row.id+' · ':''}${title[row.id]}</th><td>${row.count}/${count}${row.count&&row.count<count?` (positions ${row.positions[0]}–${row.positions.at(-1)})`:''}</td>${row.count?`<td>${f(row.mean.routeJain)}%</td><td>${f(row.mean.reward,5)}</td><td>${f(row.mean.attainment)}%</td>`:'<td colspan="3">No matching per-run replay outcomes</td>'}</tr>`).join('')}</tbody></table></div><p class="caption">Saved M1–M3 values use only the listed positions. Compare each to iCPursuit on the same positions.</p>${rows.filter(row=>row.count&&row.id.startsWith('M')).map(row=>`<p class="caption">${row.id} vs matched M0: ${row.mean.routeJain>=row.paired.routeJain?'+':''}${f(row.mean.routeJain-row.paired.routeJain)} pp route Jain · ${row.mean.attainment>=row.paired.attainment?'+':''}${f(row.mean.attainment-row.paired.attainment)} pp Oracle attainment.</p>`).join('')}`;
  document.getElementById('native-route-share').innerHTML=rows.slice(0,2).map((row,i)=>`<div><div class="route-share-label"><span>${title[row.id]} · R2</span><strong>${f(row.r2,1)}%</strong></div><meter class="${i?'epoch':'pursuit'}" min="0" max="100" value="${row.r2}" aria-label="${title[row.id]} mean R2 share">${f(row.r2,1)}%</meter><p class="caption">${count} saved runs${delta(row.r2,prior[i]?.r2)}</p></div>`).join('');
  const best=field=>Math.max(...rows.slice(0,2).map(row=>row.mean[field]));
  document.getElementById('native-joint-result').innerHTML=`<div class="m4-score-list"><div><span>Fixed target · Oracle attainment</span><strong>${f(best('attainment'))}%</strong></div><div><span>Fixed target · route-selection Jain</span><strong>${f(best('routeJain'))}%</strong></div></div><p class="caption">Native M4's executed history is available at Position 4. Select it above to compare the executed result with its matched targets.</p>`;
}

function drawRecoveredTrajectories(view){
  const chart=svg(`Position ${state.routeCheckpoint}: recorded cumulative Oracle attainment`,900,330);
  const series=[P,E].map(id=>view.attainment[id]);
  const upper=Math.max(100,Math.ceil(Math.max(...series.flat().filter(Number.isFinite))/20)*20);
  const x=frame=>70+760*frame/view.frames,y=value=>275-230*value/upper;
  const ticks=Array.from({length:5},(_,i)=>i*upper/4);
  const lines=series.map((values,index)=>{
    const points=values.flatMap((value,i)=>Number.isFinite(value)?[`${x((i+1)*100)},${y(value)}`]:[]);
    return `<polyline points="${points.join(' ')}" fill="none" stroke="${index?'#3b67ad':'#117e79'}" stroke-width="2.5" stroke-dasharray="${index?'7 3':'none'}"/>`;
  }).join('');
  const axes=ticks.map(tick=>`<path d="M70,${y(tick)}H830" stroke="#e1e8eb"/><text x="55" y="${y(tick)+4}" text-anchor="end">${tick}</text>`).join('')+ticks.map((_,i)=>`<text x="${x(i*view.frames/4)}" y="298" text-anchor="middle">${i*view.frames/4000}k</text>`).join('');
  document.getElementById('native-prefix-panel').innerHTML=`<article class="card"><h3>Recorded learning trajectories</h3><p class="checkpoint-readout"><strong>Position ${state.routeCheckpoint}</strong> · ${view.frames.toLocaleString()} recorded decisions</p>${chart}${axes}${lines}<text x="450" y="326" text-anchor="middle">Recorded decision · cumulative Oracle attainment (%)</text></svg><div class="legend"><span><i class="dot"></i>M0 · iCPursuit</span><span><i class="dot blue"></i>Fixed · Epoch-greedy</span></div><p class="caption">Same-condition Oracle denominator at 100-frame intervals. This curve shows the latest position in the checkpoint.</p></article>`;
}
function drawPrefix(frames,m4){
  const metrics=prefixMetrics(history,frames);
  let chart=svg('Original recorded cumulative Oracle attainment trajectories for the single P165 case.',900,330);
  const ids=['M0','M2','Epoch',m4],colors=['#117e79','#b14d05','#3b67ad','#7855a0'];
  for(let tick=0;tick<=100;tick+=20)chart+=`<path d="M70,${275-tick*2.3}H830" stroke="#e1e8eb"/><text x="55" y="${279-tick*2.3}" text-anchor="end">${tick}</text>`;
  ids.forEach((id,j)=>{
    const t=history.traces.find(r=>r.id===id),points=[];
    for(let frame=100;frame<=10000;frame+=100)points.push(`${70+760*frame/10000},${275-230*t.cumulativeReward[frame-1]/history.oracleCumulativeReward[frame-1]}`);
    chart+=`<polyline points="${points.join(' ')}" fill="none" stroke="${colors[j]}" stroke-width="2.5" stroke-dasharray="${j?'7 3':'none'}"/>`;
  });
  chart+=`<path d="M${70+760*frames/10000},45V275" stroke="#172c46" stroke-dasharray="3 3"/>`;
  for(let frame=2000;frame<=10000;frame+=2000)chart+=`<text x="${70+760*frame/10000}" y="298" text-anchor="middle">${frame/1000}k</text>`;
  chart+='<text x="450" y="326" text-anchor="middle">Recorded decision · cumulative Oracle attainment (%)</text></svg>';
  document.getElementById('native-prefix-panel').innerHTML=`<article class="card"><h3>Recorded learning trajectories</h3>${fixedCheckpointMarkup(4,"Inspect the position-4 prefix with the decision slider",true)}${chart}<div class="legend">${ids.map((id,j)=>`<span><i class="dot" style="background:${colors[j]}"></i>${history.traces.find(r=>r.id===id).label}</span>`).join('')}</div><p class="caption">Curves sample the original cumulative rewards every 100 recorded decisions. All original values are in the download. Vertical line: the selected decision.</p><div class="table-scroll"><table class="mediation-table"><caption>Exact recorded prefix · ${frames.toLocaleString()} decisions</caption><thead><tr><th>Strategy</th><th>Route Jain</th><th>Reward/frame</th><th>Attainment</th></tr></thead><tbody>${metrics.map(m=>`<tr><th scope="row">${m.label}</th><td>${f(m.routeJain)}%</td><td>${f(m.rewardPerFrame,5)}</td><td>${f(m.oracleAttainment)}%</td></tr>`).join('')}</tbody></table></div></article>`;
}
async function checked(path,digest,schema,max){
  const response=await fetch(new URL(path,import.meta.url));if(!response.ok)throw Error('Saved mediation evidence is unavailable.');
  const bytes=await response.arrayBuffer();if(bytes.byteLength>max)throw Error('Saved evidence exceeds its bound.');
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(actual!==digest)throw Error('Mediation evidence checksum differs.');
  const value=JSON.parse(new TextDecoder().decode(bytes));if(value.schema!==schema)throw Error('Mediation evidence schema differs.');return value;
}
async function setupM4Checkpoints(){
  const control=document.getElementById('m4-checkpoints');
  try{
    const file=await checked('./data/m4-checkpoints.json',control.dataset.sourceSha256,
      'quantum-research-m4-checkpoints/v1',90000);
    m4Checkpoints=file.checkpoints;
    mountCheckpoint(control,document.getElementById('m4-analysis'),checkpoint=>{
      if(state.assignmentCheckpoint!==checkpoint){state.assignmentCheckpoint=checkpoint;state.assignment=selectedIndex(currentStudy());}
      fillAssignments();
      drawAssignment();
    });
  }catch(error){
    control.textContent='10-run full roster · checkpoint archive unavailable';
    control.hidden=false;
    console.error(error);
  }
}

let historyRequest;
async function loadHistory(){
  if(history) return history;
  if(historyRequest) return historyRequest;
  const button=document.getElementById('load-mediation-history');
  const status=document.getElementById('native-history-status');
  button.disabled=true;
  status.textContent='Reading the saved, hash-verified history…';
  historyRequest=(async()=>{
    try{
      const verified=await checked(data.native.history.path,data.native.history.sha256,'research-mediation-histories/v1',4000000);
      if(verified.frames!==data.native.scope.frames||verified.traces.length!==7||
          verified.availability.length!==verified.frames)throw Error('Saved history scope differs.');
      history=verified;
      document.getElementById('native-frame').disabled=false;
      button.textContent='Saved history loaded';
      drawNative();
      status.textContent='Verified saved history loaded. Play a window of up to 120 decisions starting at the slider.';
      return history;
    }catch(error){
      button.disabled=false;
      status.textContent='Saved history could not load. The verified decision 221 preview remains available.';
      console.error(error);
      return null;
    }finally{
      historyRequest=null;
    }
  })();
  return historyRequest;
}

function setupRecordedPlayback(){
  const play=document.getElementById('native-play');
  const loop=document.getElementById('native-loop');
  const slider=document.getElementById('native-frame');
  const status=document.getElementById('native-history-status');
  let timer, first, last;
  let visible=false, initialPlayback=true, shouldPlay=false, request=0;

  function pause(message){
    request+=1;
    clearInterval(timer);
    timer=undefined;
    play.textContent='Play comparison';
    status.textContent=message;
  }

  async function start(){
    const position=replayPosition();
    const key=++request;
    play.disabled=true;
    const source=recording()??await loadHistory();
    if(key!==request)return;
    play.disabled=false;
    if(!source||position!==replayPosition())return;
    if(first===undefined){
      first=state.frame;
      last=Math.min(first+119,source.frames);
    }
    play.textContent='Pause comparison';
    status.textContent=`Position ${position} · Playing saved decisions ${first.toLocaleString()}–${last.toLocaleString()}.`;
    timer=setInterval(()=>{
      if(!visible||document.hidden)return;
      if(state.frame===last){
        if(!loop.checked){shouldPlay=false;pause('Comparison complete.');first=undefined;return;}
        state.frame=first;
      }else{
        state.frame+=1;
      }
      drawNativeFrame();
    },125);
  }

  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if(!visible||!initialPlayback)return;
    initialPlayback=false;
    shouldPlay=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(shouldPlay)void start();
  });
  observer.observe(document.getElementById('native-decision-panel'));
  play.addEventListener('click',()=>{
    initialPlayback=false;
    shouldPlay=!timer;
    if(shouldPlay)void start();
    else pause('Comparison paused.');
  });
  slider.addEventListener('input',event=>{
    initialPlayback=false;
    shouldPlay=false;
    if(timer)pause('Comparison paused at the selected decision.');
    first=undefined;
    state.frame=Number(event.target.value);
    drawNativeFrame();
  });
  return () => {
    pause('Recording changed.');
    play.disabled=false;
    first=undefined;
    state.frame=221;
    status.textContent=`Position ${replayPosition()} · Ready at decision ${state.frame}.`;
    if(shouldPlay)void start();
  };
}

function setupRouteSimulation(){
  const byId=id=>document.getElementById('route-sim-'+id);
  const run=byId('run'), step=byId('step'), reset=byId('reset'), loop=byId('loop');
  const status=byId('status'), output=byId('output');
  const rules=[
    {id:'shortest', title:'Shortest available', color:ink.M2},
    {id:'balanced', title:'Least-used available', color:ink.M1}
  ];
  let snapshots, next=0, cycle=1, timer, loading=false;

  function updateControls(){
    const complete=snapshots&&next===snapshots.length;
    const unavailable=Boolean(recording()&&!recording().availability);
    run.textContent=timer?'Pause':complete?'Run again':next?'Resume':'Run simulation';
    run.disabled=loading||unavailable;
    step.disabled=loading||unavailable||Boolean(timer)||Boolean(complete);
    reset.disabled=loading||!snapshots;
  }

  function render(snapshot){
    const unavailable=data.native.network.routes.flatMap((_,i)=>snapshot.mask&(1<<i)?[]:['R'+(i+1)]);
    byId('frame').textContent=`Decision ${snapshot.frame.toLocaleString()} · simulated step ${next} of ${snapshots.length}${cycle>1?' · loop '+cycle:''} · ${unavailable.length?'Unavailable: '+unavailable.join(', '):'all routes available'} · ${snapshot.unrouted} unrouted`;
    byId('maps').innerHTML=rules.map(({id,title,color})=>{
      const {route,counts,meanHops,routeJain}=snapshot[id];
      const selection=route===null?'No available route':`Selected R${route+1}`;
      const paths=route===null?[]:[{route,color}];
      return `<div class="card decision-card"><h3>${title}</h3>${networkMap(paths,title+': '+selection)}<p><strong>${selection}</strong> · Mean hops ${meanHops===null?'—':f(meanHops)} · Route Jain ${routeJain===null?'—':f(routeJain,1)+'%'}</p><ul class="route-sim-counts" aria-label="Route selections">${counts.map((count,i)=>`<li>R${i+1} <strong>${count}</strong></li>`).join('')}</ul></div>`;
    }).join('');
    output.hidden=false;
  }

  function pause(message){
    clearInterval(timer);
    timer=undefined;
    status.textContent=message;
    updateControls();
  }

  function advance(){
    if(next===snapshots.length){
      if(!loop.checked){
        pause(`Complete · ${next} simulated decisions under the same availability schedule.`);
        return;
      }
      next=0;
      cycle+=1;
    }
    render(snapshots[next++]);
    if(next===snapshots.length&&(!timer||!loop.checked)){
      pause(`Complete · ${next} simulated decisions under the same availability schedule.`);
    }else{
      updateControls();
    }
  }

  async function prepare(){
    if(snapshots&&next<snapshots.length)return true;
    const start=state.frame;
    const position=replayPosition();
    loading=true;
    status.textContent='Checking the saved availability schedule…';
    updateControls();
    const source=recording()??await loadHistory();
    loading=false;
    if(position!==replayPosition()){updateControls();return false;}
    if(source?.availability){
      snapshots=simulateRouteChoices(source.availability,data.native.network.routes,start);
      next=0;
      cycle=1;
    }else{
      status.textContent='Simulation could not load the saved schedule. Run again to retry.';
    }
    updateControls();
    return Boolean(source?.availability);
  }

  run.addEventListener('click',async()=>{
    if(timer){pause('Simulation paused.');return;}
    if(!await prepare())return;
    status.textContent='Running both rules under the same availability schedule.';
    timer=setInterval(advance,125);
    advance();
  });
  step.addEventListener('click',async()=>{
    if(await prepare()){
      advance();
      if(next<snapshots.length)status.textContent='Advanced one simulated decision.';
    }
  });
  reset.addEventListener('click',()=>{
    snapshots=undefined;
    next=0;
    output.hidden=true;
    cycle=1;
    pause('Ready to start at the selected recorded decision.');
  });
  function changeRecording(){
    snapshots=undefined;
    next=0;
    output.hidden=true;
    cycle=1;
    const view=recording();
    const message=view&&!view.availability?'Shared availability mask unavailable for this position. Choose 5 runs or the Position 4 comparison.':'Ready to start at the selected recorded decision.';
    document.getElementById('route-sim-scope').innerHTML=`<p class="checkpoint-readout"><strong>Position ${replayPosition()}</strong> · ${view&&!view.availability?'Shared mask unavailable':'Saved shared availability mask'}</p>`;
    pause(message);
  }
  changeRecording();
  return changeRecording;
}

async function load(){
  try{
    data=await checked('./data/mediation-results.json',root.dataset.sourceSha256,'research-mediation-results/v1',150000);
    if(data.replay.aggregate.length!==9||data.retrospective.length!==2)throw Error('Mediation result scope differs.');
    products=await grids();
    if(products){
      const menu=document.getElementById('m4-study');
      menu.add(new Option('P166 · QBGP','166'),1);
      menu.add(new Option('P167 · QuARC','167'),2);
      menu.parentElement.insertAdjacentHTML('afterend','<label>Replay<select id="study-mode"><option value="all">Overall · T + Tb</option><option>T</option><option>Tb</option></select></label>');
      const mode=document.getElementById('study-mode');
      mode.value=['T','Tb'].includes(new URL(location.href).searchParams.get('mixMode'))?new URL(location.href).searchParams.get('mixMode'):'all';
      mode.onchange=()=>{
        const url=new URL(location.href);
        url.searchParams.set('mixMode',mode.value);
        window.history.replaceState(null,'',url);
        state.assignment=selectedIndex(currentStudy());
        fillAssignments();drawAssignment();remember();
      };
    }
    const recordChooser=document.getElementById('native-recording');
    try{
      routeEvidence=await checked('./data/p165-route-checkpoints.json',recordChooser.dataset.sourceSha256,'p165-route-checkpoints/v1',800000);
      if(routeEvidence.records.length!==10||!checkpoints.every(count=>routeEvidence.playback[count]?.frames===2000*(count+1)))throw Error('Recovered histories differ from the registered checkpoints.');
    }catch(error){
      routeEvidence=undefined;
      recordChooser.value='position4';
      recordChooser.querySelector('option[value="checkpoint"]').disabled=true;
      console.error(error);
    }
    const query=new URL(location.href).searchParams;
    for(const key of ['policy','metric','display','study','mediation','version']){
      const control=document.getElementById(({policy:'med-policy',metric:'med-metric',display:'med-display',study:'m4-study',mediation:'native-mediation',version:'native-version'})[key]);
      const value=query.get('med_'+key);
      if([...control.options].some(o=>o.value===value)){state[key]=key==='study'?Number(value):value;control.value=value;}
    }
    state.assignment=selectedIndex(currentStudy());
    const chosen=Number(query.get('med_assignment'));
    if(query.has('med_assignment')&&Number.isInteger(chosen)&&chosen>=0&&chosen<32)state.assignment=chosen;
    if(!products)drawThreats();drawReplay();fillAssignments();drawAssignment();drawNative();
    document.getElementById('native-pair-table').innerHTML=`<table class="mediation-table"><thead><tr><th>Constituent pair</th><th>Attainment</th><th>Route Jain</th><th>Routing gate</th><th>Fairness gate</th><th>Joint gate</th></tr></thead><tbody>${data.native.v2Pairs.map(r=>`<tr><th scope="row">${name(r.baseline)} + Epoch-greedy</th><td>${f(r.metrics.attainment)}%</td><td>${f(r.metrics.jain)}%</td><td>${r.evaluation.routingPass?'Met':'Missed'}</td><td>${r.evaluation.fairnessPass?'Met':'Missed'}</td><td>${r.evaluation.jointPass?'Met':'Missed'}</td></tr>`).join('')}</tbody></table>`;
    for(const key of ['policy','metric','display'])document.getElementById('med-'+key).addEventListener('change',event=>{state[key]=event.target.value;remember();drawReplay();});
    document.getElementById('m4-study').addEventListener('change',event=>{state.study=Number(event.target.value);state.assignment=selectedIndex(currentStudy());fillAssignments();drawAssignment();remember();});
    document.getElementById('m4-assignment').addEventListener('change',event=>{state.assignment=Number(event.target.value);drawAssignment();remember();});
    document.getElementById('m4-recommended').addEventListener('click',()=>{state.assignment=selectedIndex(currentStudy());drawAssignment();remember();});
    const choose=event=>{const button=event.target.closest('[data-m4-assignment]');if(button){state.assignment=Number(button.dataset.m4Assignment);drawAssignment();remember();}};
    root.addEventListener('click',choose);root.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)&&event.target.closest('[data-m4-assignment]')){event.preventDefault();choose(event);}});
    document.getElementById('m4-assignment-controls').addEventListener('change',event=>{const threat=event.target.dataset.choiceThreat;if(!threat)return;const choice={...currentStudy().evaluated[state.assignment].choice,[threat]:event.target.value};state.assignment=currentStudy().evaluated.findIndex(r=>data.threats.every(t=>r.choice[t]===choice[t]));drawAssignment();remember();});
    document.getElementById('native-mediation').addEventListener('change',event=>{state.mediation=event.target.value;remember();drawNative();});
    document.getElementById('native-version').addEventListener('change',event=>{state.version=event.target.value;remember();drawNative();});
    document.getElementById('load-mediation-history').addEventListener('click',loadHistory);
    root.querySelectorAll('[disabled]').forEach(control=>{if(control.id!=='native-frame')control.disabled=false;});
    mountCheckpoint(document.getElementById('replay-checkpoints'),document.getElementById('mediation'),checkpoint=>{
      state.stage=checkpoint;
      drawReplay();
    });
    document.querySelectorAll('[data-fixed-checkpoint]').forEach(scope=>{
      scope.innerHTML=fixedCheckpointMarkup(Number(scope.dataset.recordedPosition),scope.dataset.fixedCheckpoint,true);
    });
    setupM4Checkpoints();
    const changePlayback=setupRecordedPlayback();
    const changeSimulation=setupRouteSimulation();
    const updateRecording=()=>{changePlayback();drawNative();changeSimulation();};
    recordChooser.addEventListener('change',()=>{state.recording=recordChooser.value;updateRecording();});
    const decisions=document.getElementById('decisions');
    const updateCheckpoint=()=>{
      const count=Number(decisions.dataset.activeCheckpoint);
      if(!checkpoints.includes(count)||count===state.routeCheckpoint)return;
      state.routeCheckpoint=count;
      if(state.recording==='checkpoint'&&routeEvidence)updateRecording();
    };
    new MutationObserver(updateCheckpoint).observe(decisions,{attributes:true,attributeFilter:['data-active-checkpoint']});
    updateCheckpoint();
    root.dataset.ready='true';document.getElementById('mediation-status').textContent='Verified mediation results · nine full-scope M1–M3 means · 32 retrospective assignments per study · one original P165 native case';
    const restoreAnchor=()=>{
      const id=location.hash.slice(1);
      if(['threats','mediation','m4-analysis','decisions'].includes(id))document.getElementById(id).scrollIntoView({block:'start',behavior:'instant'});
    };
    const earlier=document.getElementById('latest-explorer');
    setupThreatCheckpoints(earlier);
    if(!earlier||earlier.dataset.ready==='true')restoreAnchor();
    else{
      const observer=new MutationObserver(()=>{if(earlier.dataset.ready==='true'){observer.disconnect();restoreAnchor();}});
      observer.observe(earlier,{attributes:true,attributeFilter:['data-ready']});
    }
  }catch(error){document.getElementById('mediation-status').textContent='Mediation evidence could not load. The scientific downloads and source record remain available.';document.getElementById('mediation-status').setAttribute('role','alert');console.error(error);}
}
if(root)load();
