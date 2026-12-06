// Pure presentation-model reductions over already-calculated interaction data.
// Original source keys, within-replay metrics and input objects remain unchanged.
const clone=value=>structuredClone(value);
const finite=Number.isFinite;
const unique=values=>[...new Set(values)];
const stable=value=>value&&typeof value==='object'?Array.isArray(value)?value.map(stable):Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const signature=value=>JSON.stringify(stable(value));
const coordinate=value=>finite(Number(value))&&value!==null&&value!==''?String(Number(value)):String(value);
const replayOf=group=>group.replayType??group.held?.cap_type??group.held?.replay;
const heldWithout=(held,excluded)=>Object.fromEntries(Object.entries(held??{}).filter(([key])=>!excluded.includes(key)));
const policyId=policy=>policy?.id??policy?.name;
const threatId=threat=>threat?.id??threat?.name;
const PAIR_METHOD='Equal-weight mean of the existing T and Tb means at the same policy, threat, held context and coordinate: (T + Tb) / 2. Both replay counterparts are required; missing support is never zero.';
const SCHEDULE_METHOD='Equal weight per selected allocator, then per selected source/scale cell within allocator, then per selected threat within that cell; retain existing endpoint means. No interpolation or independent-repeat inference.';

function segments(points){
  const result=[];let part=[];
  for(const point of points){if(finite(point.value))part.push(point);else if(part.length){result.push(part);part=[];}}
  if(part.length)result.push(part);
  return result;
}
function describeGroup(group){
  return {id:group.id??null,collectionId:group.collectionId??null,collectionIds:clone(group.collectionIds??[]),contextId:group.contextId??null,contextIds:clone(group.contextIds??[]),conditionId:group.conditionId??null,replayType:replayOf(group),held:clone(group.held??{}),comparisonBoundary:clone(group.comparisonBoundary??null)};
}
function commonHeld(groups){
  const keys=unique(groups.flatMap(group=>Object.keys(group.held??{})));
  return Object.fromEntries(keys.map(key=>[key,groups.every(group=>signature(group.held?.[key])===signature(groups[0]?.held?.[key]))?clone(groups[0]?.held?.[key]):'Selected strata (descriptive mean)']));
}
function pointSupport(points,complete,sourceKey,id){
  const perThreat=unique(points.flatMap(point=>(point?.support?.perThreat??[]).map(row=>row.threatId)));
  const rows=(perThreat.length?perThreat:[id]).map(threat=>{
    const supports=points.map(point=>point?.support?.perThreat?.find(row=>row.threatId===threat));
    const expected=supports.reduce((sum,row)=>sum+(row?.selectedContexts??1),0);
    const used=supports.reduce((sum,row,index)=>sum+(row?.usedContexts??(finite(points[index]?.value)?1:0)),0);
    const exclusions=supports.flatMap((row,index)=>row?.exclusions??(!finite(points[index]?.value)?[{contextId:['T','Tb'][index],reason:'Missing supported replay counterpart.',sourceKey}]:[]));
    return {threatId:threat,usedContexts:used,selectedContexts:expected,exclusions};
  });
  return {available:points.reduce((sum,point)=>sum+(point?.support?.available??(finite(point?.value)?1:0)),0),expected:points.reduce((sum,point)=>sum+(point?.support?.expected??1),0),complete,usedThreats:rows.filter(row=>row.usedContexts===row.selectedContexts).length,selectedThreats:rows.length,perThreat:rows,replayMeansUsed:points.filter(point=>finite(point?.value)).length,replayMeansExpected:2};
}
function pairedGroups(groups,data){
  const buckets=new Map(),order=[];
  for(const group of groups??[]){
    const replay=replayOf(group),key=group.coordinateKey??data.coordinateKey??'scale',coordinates=group.coordinates??group.scales;
    if(!['T','Tb'].includes(replay)||!Array.isArray(coordinates)||!coordinates.length){order.push({original:group});continue;}
    const held=heldWithout(group.held,['cap_type','replay']);
    const boundary=group.replayComparisonScope??{held,family:group.family??data.family??null,collection:group.collectionId??group.source?.collectionId??data.source?.collectionId??null};
    const pin=signature({boundary,coordinateKey:key});
    if(!buckets.has(pin)){const bucket={held,key,coordinates:clone(coordinates),modes:{T:[],Tb:[]}};buckets.set(pin,bucket);order.push({bucket});}
    buckets.get(pin).modes[replay].push(group);buckets.get(pin).coordinates=unique([...buckets.get(pin).coordinates,...coordinates]).sort((a,b)=>Number(a)-Number(b));
  }
  return order.map(({original,bucket},index)=>{
    if(original)return original;
    const members=[...bucket.modes.T,...bucket.modes.Tb],first=members[0];
    const panels=new Map();
    for(const group of members)for(const panel of group.panels??[]){const id=threatId(panel.threat);if(id!=null&&!panels.has(id))panels.set(id,panel.threat);}
    const memberGroups=members.map(describeGroup);
    const combinedPanels=[...panels].map(([id,threat])=>{
      const policies=new Map();
      for(const group of members)for(const panel of group.panels??[])if(threatId(panel.threat)===id)for(const series of panel.series??[]){const key=policyId(series.policy);if(key!=null&&!policies.has(key))policies.set(key,series.policy);}
      const series=[...policies].map(([policyKey,policy])=>{
        const points=bucket.coordinates.map(value=>{
          const originals=['T','Tb'].map(replay=>{
            if(bucket.modes[replay].length!==1)return null;
            const matches=bucket.modes[replay][0].panels?.filter(panel=>threatId(panel.threat)===id).flatMap(panel=>panel.series??[]).filter(item=>policyId(item.policy)===policyKey).flatMap(item=>item.points??[]).filter(point=>coordinate(point[bucket.key])===coordinate(value))??[];
            return matches.length===1?matches[0]:null;
          });
          const complete=originals.every(point=>finite(point?.value)&&point.sourceKey!=null),values=originals.map(point=>finite(point?.value)?point.value:null);
          const mean=complete?(values[0]+values[1])/2:null;
          const candidates=members.flatMap(group=>{
            const found=(group.panels??[]).filter(panel=>threatId(panel.threat)===id).flatMap(panel=>panel.series??[]).filter(item=>policyId(item.policy)===policyKey).flatMap(item=>item.points??[]).filter(point=>coordinate(point[bucket.key])===coordinate(value));
            return found.map(point=>({replayType:replayOf(group),sourceKey:point.sourceKey==null?null:clone(point.sourceKey),value:finite(point.value)?point.value:null}));
          });
          const sourceKey={kind:'replay-presentation-mean',members:originals.map(point=>point?.sourceKey==null?null:clone(point.sourceKey)),values,weights:[.5,.5],value:mean,complete,replays:['T','Tb'],memberGroups:clone(memberGroups),candidates,coordinate:{key:bucket.key,value},policyId:policyKey,threatId:id,method:PAIR_METHOD};
          return {[bucket.key]:value,value:mean,state:complete?'equal-weight-replay-mean':members.length>2?'ambiguous-replay-counterpart':'missing-supported-replay-counterpart',sourceKey,support:pointSupport(originals,complete,sourceKey,id)};
        });
        return {policy:clone(policy),points,segments:segments(points)};
      });
      return {threat:clone(threat),series};
    });
    const {id:originalId,collectionId,contextId,conditionId,...rest}=first;
    return {...rest,id:'replay-presentation-mean:'+index,label:'T + Tb · equal-weight mean',collectionIds:unique(members.flatMap(group=>[group.collectionId,...(group.collectionIds??[])]).filter(id=>id!=null)),contextIds:unique(members.flatMap(group=>[group.contextId,...(group.contextIds??[])]).filter(id=>id!=null)),conditionIds:unique(members.flatMap(group=>[group.conditionId,...(group.conditionIds??[])]).filter(id=>id!=null)),held:heldWithout(commonHeld(members),['cap_type','replay']),replayType:'T + Tb',coordinateKey:bucket.key,coordinates:bucket.coordinates,scales:bucket.key==='scale'?clone(bucket.coordinates):first.scales,panels:combinedPanels,memberGroups,aggregation:{...(first.aggregation??{}),method:PAIR_METHOD,replays:2,memberGroups:clone(memberGroups)},presentation:{...(first.presentation??{}),reduction:PAIR_METHOD}};
  });
}

export function aggregateReplayComparisons(data,{grouped=true}={}){
  if(!grouped||!data||data.error||data.inspection)return data;
  const result={...data,main:pairedGroups(data.main,data),replayPresentation:{grouped:true,method:PAIR_METHOD}};
  if(Array.isArray(data.displayMain))result.displayMain=pairedGroups(data.displayMain,data);
  return result;
}

export function summarizeReplayComparisons(data){
  if(!data||data.error||data.inspection)return data;
  const buckets=new Map(),retained=[];
  for(const [index,group] of (data.main??[]).entries()){
    const replay=replayOf(group),key=group.coordinateKey??data.coordinateKey??'scale',coordinates=group.coordinates??group.scales;
    if(!['T','Tb'].includes(replay)||!Array.isArray(coordinates)||!coordinates.length){retained.push(group);continue;}
    // The caller's explicit comparisonBoundary pins a compatible prepared
    // collection cohort. Without it, preserve every recorded physical held axis.
    const boundary=group.comparisonBoundary??{held:heldWithout(group.held,['cap_type','replay','allocator']),family:group.family??data.family??null,collection:group.collectionId??group.source?.collectionId??data.source?.collectionId??null};
    const pin=signature([boundary,replay,key]);
    if(!buckets.has(pin))buckets.set(pin,{boundary,replay,key,groups:[]});
    buckets.get(pin).groups.push({...group,_presentationIndex:index});
  }
  const summary=[...buckets.values()].map((bucket,bucketIndex)=>{
    const first=bucket.groups[0],coordinates=unique(bucket.groups.flatMap(group=>group.coordinates??group.scales)).sort((a,b)=>Number(a)-Number(b)),threats=new Map(),policies=new Map();
    for(const group of bucket.groups)for(const panel of group.panels??[]){if(threatId(panel.threat)!=null)threats.set(threatId(panel.threat),panel.threat);for(const series of panel.series??[])if(policyId(series.policy)!=null)policies.set(policyId(series.policy),series.policy);}
    const panels=[...threats].map(([threatKey,threat])=>({threat:clone(threat),series:[...policies].map(([policyKey,policy])=>{
      const points=coordinates.map(value=>{
        const declared=bucket.groups.filter(group=>(group.declaredScales??group.coordinates??group.scales).some(item=>coordinate(item)===coordinate(value)));
        const atoms=declared.map(group=>{
          const matches=(group.panels??[]).filter(panel=>threatId(panel.threat)===threatKey).flatMap(panel=>panel.series??[]).filter(series=>policyId(series.policy)===policyKey).flatMap(series=>series.points??[]).filter(point=>coordinate(point[bucket.key])===coordinate(value));
          const point=matches.length===1?matches[0]:null;
          const identity=signature([group.collectionId??group.source?.collectionId??null,group.id??group.conditionId??group.contextId??group._presentationIndex]);
          return {allocator:group.held?.allocator??'Unrecorded allocator',cell:identity,threatId:threatKey,value:finite(point?.value)?point.value:null,sourceKey:point?.sourceKey==null?null:clone(point.sourceKey),group:describeGroup(group),support:point?.support??null};
        });
        const balance=balancedAtoms(atoms),complete=atoms.length>0&&finite(balance.value),mean=complete?balance.value:null;
        const method='Equal selected-allocator weights, then equal declared source-condition weights, using existing within-replay policy/threat/coordinate means. Only source groups declaring this coordinate contribute. '+SCHEDULE_METHOD;
        const sourceKey={kind:'replay-presentation-mean',members:balance.entries.map(atom=>atom.sourceKey),values:balance.entries.map(atom=>atom.value),weights:balance.entries.map(atom=>atom.weight),value:mean,complete,replays:[bucket.replay],memberGroups:atoms.map(atom=>atom.group),coordinate:{key:bucket.key,value},policyId:policyKey,threatId:threatKey,method,balance:balance.entries.map(({cell,allocator,threatId,value,weight})=>({cell,allocator,threatId,value,weight}))};
        const used=atoms.filter(atom=>finite(atom.value)&&atom.sourceKey!=null).length;
        return {[bucket.key]:value,value:mean,state:complete?'equal-weight-selected-source-mean':'missing-declared-source-cell',sourceKey,support:{available:atoms.reduce((sum,atom)=>sum+(atom.support?.available??(finite(atom.value)?1:0)),0),expected:atoms.reduce((sum,atom)=>sum+(atom.support?.expected??1),0),complete,usedThreats:complete?1:0,selectedThreats:1,perThreat:[{threatId:threatKey,usedContexts:used,selectedContexts:atoms.length,exclusions:atoms.filter(atom=>!finite(atom.value)||atom.sourceKey==null).map(atom=>({contextId:atom.cell,reason:'Missing declared source policy/threat/coordinate cell.',sourceKey:atom.sourceKey??sourceKey}))}]}};
      });
      return {policy:clone(policy),points,segments:segments(points)};
    })}));
    const held=commonHeld(bucket.groups);
    const {_presentationIndex,collectionId,...firstFields}=first;
    return {...firstFields,id:'selected-replay-comparison:'+bucketIndex,collectionIds:unique(bucket.groups.flatMap(group=>[group.collectionId,...(group.collectionIds??[])]).filter(id=>id!=null)),contextId:undefined,conditionId:undefined,contextIds:unique(bucket.groups.flatMap(group=>[group.contextId,...(group.contextIds??[])]).filter(id=>id!=null)),held,replayType:bucket.replay,replayComparisonScope:clone(bucket.boundary),coordinateKey:bucket.key,coordinates,scales:bucket.key==='scale'?clone(coordinates):first.scales,panels,memberGroups:bucket.groups.map(describeGroup),aggregation:{method:'Equal-weight selected allocator and declared source-condition means; threats remain separate panels.',sourceConditions:bucket.groups.length},presentation:{...(first.presentation??{}),landscape:panels.length===1,reduction:'Equal selected-allocator weights; equal declared source-condition weights within allocator. Threat panels and exact original source keys remain distinct.'}};
  });
  const main=[...summary,...retained];
  return {...data,main,displayMain:main,position:data.position?{...data.position,held:commonHeld(data.main??[])}:data.position,replayPresentation:{grouped:false,summarized:true,method:'Existing source means, equal allocator and declared source-condition weights; one panel per original selected threat.'}};
}

function balancedAtoms(atoms){
  const allocators=new Map();
  for(const atom of atoms){
    if(!allocators.has(atom.allocator))allocators.set(atom.allocator,new Map());
    const cells=allocators.get(atom.allocator);
    if(!cells.has(atom.cell))cells.set(atom.cell,new Map());
    const threats=cells.get(atom.cell);
    if(!threats.has(atom.threatId))threats.set(atom.threatId,[]);
    threats.get(atom.threatId).push(atom);
  }
  const entries=[];
  for(const [allocator,cells] of allocators)for(const [cell,threats] of cells)for(const [threat,members] of threats)for(const atom of members)entries.push({...atom,weight:1/allocators.size/cells.size/threats.size/members.length});
  return {value:entries.length&&entries.every(atom=>finite(atom.value)&&atom.sourceKey!=null)?entries.reduce((sum,atom)=>sum+atom.weight*atom.value,0):null,entries};
}

export function selectedReplaySchedules(data,{grouped=false}={}){
  if(!data||data.error||data.inspection)return [];
  const buckets=new Map();
  for(const [groupIndex,group] of (data.main??[]).entries()){
    const replay=replayOf(group);if(!['T','Tb'].includes(replay))continue;
    const held=heldWithout(group.held,['frames','horizon','cap_type','replay','allocator','capacity','scale','multiplier','t_scale']);
    const physical=signature(group.comparisonBoundary??{held,family:group.family??data.family??null,collection:group.collectionId??group.source?.collectionId??data.source?.collectionId??null});
    const key=signature([physical,replay]);
    if(!buckets.has(key))buckets.set(key,{replay,held,physical,atoms:[],groups:[],policies:new Map(),threats:new Map()});
    const bucket=buckets.get(key);bucket.groups.push(describeGroup(group));
    for(const panel of group.panels??[]){
      const threat=threatId(panel.threat);if(threat==null)continue;bucket.threats.set(threat,panel.threat);
      for(const series of panel.series??[]){
        const policy=policyId(series.policy);if(policy==null)continue;bucket.policies.set(policy,series.policy);
        for(const point of series.points??[]){
          if(group.declaredScales&&point.scale!==undefined&&!group.declaredScales.some(scale=>coordinate(scale)===coordinate(point.scale)))continue;
          const horizon=Number(point.horizon??group.held?.frames??group.held?.horizon);if(!finite(horizon))continue;
          const scale=point.scale??group.held?.capacity??group.held?.scale??null;
          const identity=group.id??group.conditionId??group.contextId??'source-context:'+groupIndex;
          bucket.atoms.push({horizon,scale,allocator:group.held?.allocator??'Unrecorded allocator',cell:signature([group.collectionId??group.source?.collectionId??null,identity,scale,horizon]),threatId:threat,policyId:policy,value:finite(point.value)?point.value:null,sourceKey:point.sourceKey==null?null:clone(point.sourceKey),group:describeGroup(group),originalExperimentId:point.originalExperimentId??group.held?.experiment??null});
        }
      }
    }
  }
  const schedules=[...buckets.values()].map((bucket,index)=>{
    const horizons=unique(bucket.atoms.map(atom=>atom.horizon)).sort((a,b)=>a-b),scales=unique(bucket.atoms.map(atom=>atom.scale)).sort((a,b)=>Number(a)-Number(b));
    const scaleLabel=scales.length===1?(scales[0]==null?'Recorded scale':'×'+scales[0]):'Mean of selected scales ('+scales.map(scale=>scale==null?'unrecorded':'×'+scale).join(', ')+')';
    const series=[...bucket.policies].map(([id,policy])=>{
      const points=horizons.map(horizon=>{
        const expected=bucket.atoms.filter(atom=>atom.horizon===horizon),selected=expected.filter(atom=>atom.policyId===id),cell=atom=>signature([atom.cell,atom.threatId]);
        const required=unique(expected.map(cell)),available=new Set(selected.filter(atom=>finite(atom.value)&&atom.sourceKey!=null).map(cell));
        const complete=required.length>0&&required.every(key=>available.has(key)),balance=balancedAtoms(selected),value=complete?balance.value:null;
        const pointGroups=[...new Map(balance.entries.map(atom=>[signature(atom.group),atom.group])).values()];
        const sourceKey={kind:'replay-presentation-mean',members:balance.entries.map(atom=>atom.sourceKey),values:balance.entries.map(atom=>atom.value),weights:balance.entries.map(atom=>atom.weight),value,complete,replays:[bucket.replay],memberGroups:clone(pointGroups),horizon,policyId:id,scaleLabel,method:SCHEDULE_METHOD,balance:balance.entries.map(({sourceKey,value,weight,cell,allocator,threatId})=>({cell,allocator,threatId,value,weight}))};
        return {horizon,value,state:complete&&finite(value)?'selected-source-schedule-mean':'missing-selected-source-support',sourceKey,originalExperimentId:unique(selected.map(atom=>atom.originalExperimentId).filter(id=>id!=null)).join(' / '),support:{available:available.size,expected:required.length,complete:complete&&finite(value)}};
      });
      return {policy:clone(policy),points,segments:segments(points)};
    });
    const threats=[...bucket.threats],allocators=unique(bucket.atoms.map(atom=>atom.allocator));
    return {id:'selected-replay-schedule:'+index,replayType:bucket.replay,replayComparisonScope:signature([bucket.physical,threats.map(([id])=>id).sort(),scales]),held:bucket.held,coordinateKey:'horizon',coordinates:horizons,scale:scales.length===1?scales[0]:null,scaleLabel,threatId:threats.length===1?threats[0][0]:'__selected__',threatName:threats.length===1?threats[0][1].name??threats[0][1].label??threats[0][0]:'Mean across '+threats.length+' selected threats',conditionLabel:scaleLabel+' · '+allocators.join(' / '),positions:horizons.map(frames=>({frames,originalExperimentId:unique(bucket.atoms.filter(atom=>atom.horizon===frames).map(atom=>atom.originalExperimentId).filter(id=>id!=null)).join(' / ')})),series,sourceGroups:clone(bucket.groups),domain:clone(data.mainDomain??data.schedule?.domain??[0,100]),metricContract:data.metricContract??data.schedule?.metricContract,method:SCHEDULE_METHOD};
  });
  if(!grouped)return schedules.sort((a,b)=>(a.replayType==='Tb'?0:1)-(b.replayType==='Tb'?0:1));
  const chartGroups=schedules.map(schedule=>({...schedule,panels:[{threat:{id:signature([schedule.threatId,schedule.threatName]),name:schedule.threatName},series:schedule.series}]}));
  return pairedGroups(chartGroups,data).map(group=>{
    const members=schedules.filter(schedule=>group.memberGroups?.some(member=>member.id===schedule.id)),first=members[0]??group,series=group.panels?.[0]?.series??[];
    return {...first,id:group.id,replayType:group.replayType,held:group.held,series,positions:(group.coordinates??[]).map(frames=>({frames,originalExperimentId:unique(members.flatMap(schedule=>schedule.positions.filter(position=>position.frames===frames).map(position=>position.originalExperimentId))).join(' / ')})),conditionLabel:'T + Tb · equal-weight mean · '+first.scaleLabel,sourceGroups:group.memberGroups??first.sourceGroups,method:PAIR_METHOD+' '+SCHEDULE_METHOD};
  });
}

export function resolveReplayPresentationSource(request,resolveSource){
  if(typeof request==='string'){try{request=JSON.parse(request);}catch{return null;}}
  if(request?.kind!=='replay-presentation-mean')return null;
  return {schema:'replay-presentation-mean/v1',derived:true,value:request.value??null,complete:request.complete===true,method:request.method,replays:clone(request.replays??[]),weights:clone(request.weights??[]),memberGroups:clone(request.memberGroups??[]),coordinate:clone(request.coordinate??null),horizon:request.horizon??null,policyId:request.policyId??null,threatId:request.threatId??null,balance:clone(request.balance??null),candidates:clone(request.candidates??[]),members:(request.members??[]).map((key,index)=>({sourceKey:clone(key),value:request.values?.[index]??null,weight:request.weights?.[index]??null,evidence:key==null?{status:'missing',reason:'No supported counterpart in the applied selection.'}:resolveReplayPresentationSource(key,resolveSource)??(typeof resolveSource==='function'?resolveSource(key):null)}))};
}

// Keep exact mean inputs in the transient Model, rather than repeating them in SVG attributes.
export function compactReplaySources(data,registry,prefix){
  const byObject=new WeakMap();
  const visit=value=>{
    if(!value||typeof value!=='object')return value;
    if(value.kind==='replay-presentation-mean'){
      if(!byObject.has(value)){const id=prefix+':'+registry.size;registry.set(id,value);byObject.set(value,{kind:'replay-model-summary',id});}
      return byObject.get(value);
    }
    if(Array.isArray(value))return value.map(visit);
    return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,visit(item)]));
  };
  return visit(data);
}
