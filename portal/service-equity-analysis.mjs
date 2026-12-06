// Service presentation over existing prepared reference factors and equity maths.
// Collection, source preparation, mutation and transport stay outside this module.
const finite=Number.isFinite;
const clone=value=>structuredClone(value);
const unique=values=>[...new Set(values)];
const mean=values=>values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
const format=value=>finite(value)?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value):'Unavailable';
const cell=row=>JSON.stringify([row.conditionId,row.threatId,row.experimentId,row.horizon]);

export function serviceEquityViewModel(fairness,analytics,{replayGrouped=false}={}){
  const payload=fairness.payload,visible=fairness.rows(),comparison=fairness.rows(true);
  const policyMap=new Map(payload.policies.map(policy=>[policy.id,policy]));
  const referencePolicies=payload.policies.filter(policy=>policy.role==='reference'),referenceIds=new Set(referencePolicies.map(policy=>policy.id));
  const visiblePolicies=new Set(visible.map(row=>row.policyId));
  const policyIds=fairness.comparison.policyIds.filter(id=>visiblePolicies.has(id)&&!referenceIds.has(id));
  const policies=policyIds.map(id=>policyMap.get(id));
  const rows=comparison.filter(row=>policyIds.includes(row.policyId));
  const conditions=new Map(fairness.catalogs.map(condition=>[condition.id,condition]));
  const allocator=row=>conditions.get(row.conditionId)?.dimensions.allocator??row.context?.allocator??'Unrecorded allocator';
  const replay=row=>conditions.get(row.conditionId)?.dimensions.replay??row.context?.replay??'Unrecorded replay';
  const referenceLabel=referencePolicies.map(policy=>policy.label??policy.id).join(' / ')||'Recorded metadata reference';
  const referenceIndex=new Map();
  for(const row of payload.observations)if(referenceIds.has(row.policyId)){const key=cell(row);if(!referenceIndex.has(key))referenceIndex.set(key,[]);referenceIndex.get(key).push(row);}
  const factors=new Map();
  const factor=row=>{
    if(!factors.has(row.recordId))factors.set(row.recordId,analytics.rewardFactor(row));
    return factors.get(row.recordId);
  };
  const pairedReferences=members=>[...new Map(members.flatMap(row=>referenceIndex.get(cell(row))??[]).map(row=>[row.recordId,row])).values()];
  const balanced=(members,measurement,{pairReplays=replayGrouped}={})=>{
    const modes=pairReplays?['T','Tb']:unique(members.map(replay)).sort();
    const replays=modes.map(mode=>{
      const selected=members.filter(row=>replay(row)===mode),balance=analytics.balancedOutcome(selected,measurement,{separateReplay:true});
      const complete=selected.length>0&&selected.every(row=>finite(measurement(row)))&&finite(balance.value);
      return {replay:mode,weight:1/modes.length,value:complete?balance.value:null,complete,allocators:balance.allocators,method:balance.method};
    });
    const complete=replays.length>0&&replays.every(mode=>mode.complete);
    return {value:complete?replays.reduce((sum,mode)=>sum+mode.weight*mode.value,0):null,complete,replays,missingReplays:replays.filter(mode=>!mode.complete).map(mode=>mode.replay),allocators:replays.flatMap(mode=>(mode.allocators??[]).map(value=>({...value,replay:mode.replay,replayWeight:mode.weight,weight:mode.weight*value.weight}))),method:'Equal selected-replay weights; within replay use existing equal allocator, source-condition and selected-threat means. Every compared policy retains the same original cells.'};
  };
  // Reuse the existing equity implementation with an explicit transient roster
  // and balancing port; neither original calculator nor dataset is modified.
  const context={fairness:{comparison:{policyIds}},rewardFactor:factor,balancedOutcome:balanced,state:{replayGrouping:replayGrouped?'grouped':'separate'}};
  const summarize=(members,{pairReplays=replayGrouped}={})=>{
    const scopedContext=pairReplays===replayGrouped?context:{...context,balancedOutcome:(values,measurement)=>balanced(values,measurement,{pairReplays}),state:{replayGrouping:pairReplays?'grouped':'separate'}};
    const stats=analytics.equityStats.call(scopedContext,members);
    const complete=stats.groups.length>0&&stats.groups.every(group=>group.complete&&finite(group.value));
    const normalized=stats.groups.filter(group=>finite(group.value)).sort((a,b)=>a.value-b.value);
    const worst=complete&&normalized.length?{policyId:normalized[0].policyId,label:policyMap.get(normalized[0].policyId)?.label??normalized[0].policyId,value:normalized[0].value}:null;
    return {...stats,meanAttainment:complete?mean(stats.groups.map(group=>group.value)):null,worst,normalizedPolicyCount:stats.groups.length,denominator:members.length};
  };
  fairness.sources.clear();
  const source=(id,members,details={})=>{
    const references=pairedReferences(members),all=[...new Map([...members,...references].map(row=>[row.recordId,row])).values()];
    return fairness.sourceFor(id,all,{measurement:'Reference-normalized policy outcomes and descriptive fairness/equity',comparisonPolicyIds:[...policyIds],referencePolicyIds:referencePolicies.map(policy=>policy.id),referenceConditionId:fairness.comparison.referenceConditionId??null,referenceRole:'Same-cell normalization reference; not an inferred baseline condition',referenceRecordIds:references.map(row=>row.recordId),factorInputs:members.map(row=>({recordId:row.recordId,policyId:row.policyId,conditionId:row.conditionId,threatId:row.threatId,experimentId:row.experimentId,horizon:row.horizon,factor:clone(factor(row)),pairedReferenceRecordIds:(referenceIndex.get(cell(row))??[]).map(reference=>reference.recordId)})),...details});
  };
  const summary=summarize(rows),expectedCells=unique(rows.map(cell));
  const focusRows=policyIds.map(id=>{
    const policy=policyMap.get(id),members=rows.filter(row=>row.policyId===id),group=summary.groups.find(group=>group.policyId===id);
    const attainment=group?.complete&&finite(group.value)?group.value:null,shortfall=finite(attainment)?Math.max(100-attainment,0):null;
    return {id,label:policy.label??id,attainment,shortfall,referenceRate:100,denominator:members.length,complete:group?.complete===true,metrics:{attainment,shortfall,differenceFromReference:finite(attainment)?attainment-100:null,expectedCells:expectedCells.length},sourceId:source('service-equity:policy:'+id,members,{policyId:id,attainment,shortfall,balance:group?.balance??null,formula:'Attainment is the balanced mean of existing same-cell reference-relative efficiency; shortfall = max(100 - attainment, 0). Values above 100 are retained.'})};
  });
  const pointScopes=new Map();
  for(const row of rows){
    const allocation=allocator(row),mode=replayGrouped?'T + Tb':replay(row),key=JSON.stringify([allocation,mode]);
    if(!pointScopes.has(key))pointScopes.set(key,{allocator:allocation,replay:mode,rows:[]});
    pointScopes.get(key).rows.push(row);
  }
  const points=[...pointScopes.values()].sort((a,b)=>a.allocator.localeCompare(b.allocator)||a.replay.localeCompare(b.replay)).map((scope,index)=>{
    const stats=summarize(scope.rows),label=scope.allocator+' · '+scope.replay;
    const sourceId=source('service-equity:scatter:'+index,scope.rows,{allocator:scope.allocator,replay:scope.replay,summary:stats,formula:'x = equal-weight mean of balanced compared-policy attainments; y = 100 * minimum / maximum policy attainment. Jain and policy gap use the same policy means.'});
    return {id:'service-equity-scope:'+index,label,allocator:scope.allocator,replayType:scope.replay,x:stats.meanAttainment,y:stats.equity,equity:stats.equity,jain:stats.jain,gap:stats.gap,worst:stats.worst,denominator:scope.rows.length,support:stats,shape:['square','triangle','circle','diamond'][index%4],sourceId,description:label+' · mean attainment '+format(stats.meanAttainment)+'% · equity '+format(stats.equity)+'% · Jain '+format(stats.jain)+'% · gap '+format(stats.gap)+' pp · worst '+(stats.worst?stats.worst.label+' '+format(stats.worst.value)+'%':'Unavailable')};
  });
  const horizons=unique(rows.map(row=>row.horizon).filter(finite)).sort((a,b)=>a-b);
  const selectedConditions=fairness.selectedConditions(),conditionOrder=new Map(selectedConditions.map((condition,index)=>[condition.id,index]));
  const threatOrder=new Map(payload.threats.map((threat,index)=>[threat.id,index])),threatLabels=new Map(payload.threats.map(threat=>[threat.id,threat.label??threat.name??threat.id]));
  const pairedConditions=new Map();
  if(replayGrouped){
    const groupingContext=Object.create(analytics);
    groupingContext.state={...analytics.state,replayGrouping:'grouped',learningScaleMode:'grouped'};
    for(const group of analytics.learningGroups.call(groupingContext,selectedConditions))for(const condition of group.members)pairedConditions.set(condition.id,group.condition.id);
  }
  const cells=new Map();
  for(const row of rows){
    const comparisonCondition=replayGrouped?pairedConditions.get(row.conditionId)??row.conditionId:row.conditionId;
    const key=replayGrouped?JSON.stringify([comparisonCondition,allocator(row),row.threatId,row.experimentId,row.horizon]):cell(row);
    if(!cells.has(key))cells.set(key,{cellId:key,members:[]});
    cells.get(key).members.push(row);
  }
  const scheduleOrder=row=>{
    const entry=conditions.get(row.conditionId)?.schedule?.find(position=>(row.scheduleId!=null&&position.id===row.scheduleId)||(position.experimentId===row.experimentId&&position.horizon===row.horizon));
    return entry?.order??Number.MAX_SAFE_INTEGER;
  };
  const orderedCells=[...cells.values()].sort((a,b)=>{
    const ar=a.members[0],br=b.members[0];
    const ac=Math.min(...a.members.map(row=>conditionOrder.get(row.conditionId)??Number.MAX_SAFE_INTEGER)),bc=Math.min(...b.members.map(row=>conditionOrder.get(row.conditionId)??Number.MAX_SAFE_INTEGER));
    return ac-bc||(threatOrder.get(ar.threatId)??Number.MAX_SAFE_INTEGER)-(threatOrder.get(br.threatId)??Number.MAX_SAFE_INTEGER)||scheduleOrder(ar)-scheduleOrder(br)||(ar.horizon??0)-(br.horizon??0)||String(ar.experimentId).localeCompare(String(br.experimentId),undefined,{numeric:true})||a.cellId.localeCompare(b.cellId);
  });
  const cellSummaries=new Map();
  const bins=orderedCells.map(({cellId,members},index)=>{
    const row=members[0],condition=conditions.get(row.conditionId),conditionIds=unique(members.map(member=>member.conditionId));
    const stats=summarize(members,{pairReplays:replayGrouped});
    cellSummaries.set(index,stats);
    const replayLabel=replayGrouped?'T + Tb':replay(row),capacity=condition?.dimensions.capacity;
    const contextLabel=[allocator(row),replayLabel,capacity!=null?'×'+capacity:null,threatLabels.get(row.threatId),'run '+row.experimentId,format(row.horizon)+' frames'].filter(Boolean).join(' · ');
    const total=100;
    return {index,ordinal:index+1,cellId,label:contextLabel,conditionId:conditionIds.length===1?conditionIds[0]:null,conditionIds,threatId:row.threatId,experimentId:row.experimentId,horizon:row.horizon,replayLabel,allocator:allocator(row),equity:stats.equity,disparity:stats.disparity,jain:stats.jain,total,equalityTarget:total,gap:stats.gap,meanAttainment:stats.meanAttainment,denominator:members.length,complete:stats.complete,metrics:{equity:stats.equity,disparity:stats.disparity,jain:stats.jain,gap:stats.gap},sourceId:source('service-equity:cell:'+index,members,{index,cellId,conditionIds,conditionLabels:conditionIds.map(id=>fairness.conditionLabel(conditions.get(id))),threatId:row.threatId,experimentId:row.experimentId,horizon:row.horizon,replayLabel,summary:stats,equalityTarget:total,ordering:'Selected condition order, recorded threat order, original schedule order. This ordinal is descriptive context ordering, not elapsed time or offered requests.',formula:'Equity attained = 100 * min(policy factors) / max(policy factors); complementary equity shortfall = 100 - equity attained. Attained + shortfall = the constant 100% equal-outcome target. The same existing comparison-policy equity formula is recomputed for each original matched cell, or paired compatible T/Tb cell when All Grouped is applied. Jain remains a separate inspectable index.'})};
  });
  const completeBins=bins.filter(bin=>bin.complete&&finite(bin.equity));
  const lowestBin=completeBins.reduce((lowest,bin)=>!lowest||bin.equity<lowest.equity?bin:lowest,null);
  const policyFactor=group=>({policyId:group.policyId,label:policyMap.get(group.policyId)?.label??group.policyId,value:group.value,attainment:group.value,count:group.count,factors:clone(group.factors),balance:clone(group.balance)});
  const lowestGroups=lowestBin?[...cellSummaries.get(lowestBin.index).groups].sort((a,b)=>a.value-b.value):[];
  const explanation={
    selectedCellCount:bins.length,
    completeCellCount:completeBins.length,
    unavailableCellCount:bins.length-completeBins.length,
    range:completeBins.length?{min:Math.min(...completeBins.map(bin=>bin.equity)),max:Math.max(...completeBins.map(bin=>bin.equity))}:null,
    meaning:'100% means the selected compared models have equal reference-relative outcomes in the same matched cell. It does not mean 100% of Oracle reward was attained or that people or requests were served.',
    formula:'Equity = 100 × lowest selected learner attainment / highest selected learner attainment. Red shortfall = 100 − equity; green + red = the blue 100% equality target.',
    lowestEquity:lowestBin?{
      index:lowestBin.index,ordinal:lowestBin.ordinal,label:lowestBin.label,cellId:lowestBin.cellId,sourceId:lowestBin.sourceId,equity:lowestBin.equity,disparity:lowestBin.disparity,
      context:{conditionIds:[...lowestBin.conditionIds],conditionLabels:lowestBin.conditionIds.map(id=>fairness.conditionLabel(conditions.get(id))),allocator:lowestBin.allocator,replay:lowestBin.replayLabel,threatId:lowestBin.threatId,threatLabel:threatLabels.get(lowestBin.threatId),experimentId:lowestBin.experimentId,horizon:lowestBin.horizon},
      lowest:policyFactor(lowestGroups[0]),highest:policyFactor(lowestGroups.at(-1)),comparedPolicies:lowestGroups.map(policyFactor),
      calculationInputs:{minimum:lowestGroups[0].value,maximum:lowestGroups.at(-1).value,equity:lowestBin.equity},calculation:'100 × lowest selected learner attainment / highest selected learner attainment'
    }:null
  };
  const definitions=[`Attainment = 100 × recorded learner reward / the same-condition, same-threat, same-experiment and same-horizon ${referenceLabel} reward.`,`Shortfall = max(100 − attainment, 0). Existing reference factors are balanced across selected replays, allocators, source conditions and threats; above-reference values remain unchanged.`];
  const boundaries=['Policy groups are recorded routing models. These descriptive outcome-fairness measures do not represent reservation requests or measured physical delivery.','Fairness/equity indices require at least two selected comparison policies; a single selected policy retains its attainment row with indices unavailable.'];
  const metrics={...payload.metricContracts,attainment:{label:'Reference-relative attainment',unit:'%',numberFormat:'percent',definition:definitions[0]},equity:{label:'Min/max outcome equity',unit:'%',numberFormat:'percent',definition:'100 × minimum / maximum balanced compared-policy attainment.'},jain:{label:'Jain fairness index',unit:'%',numberFormat:'percent',definition:'100 × squared sum of balanced compared-policy attainments / (policy count × sum of their squares).'}};
  return {family:fairness.family,mode:'service-equity',title:'Routing outcome fairness and equity',reference:{label:referenceLabel,policyIds:referencePolicies.map(policy=>policy.id),role:'reference',referenceConditionId:fairness.comparison.referenceConditionId??null,definition:'Reference policies normalize each matched recorded model outcome. They are excluded from the compared learner roster; no baseline condition is assumed.'},summary:{equity:summary.equity,disparity:summary.disparity,jain:summary.jain,gap:summary.gap,worst:summary.worst,meanAttainment:summary.meanAttainment,comparedPolicies:policyIds.length,denominator:rows.length},cohort:{models:policies.map(policy=>policy.label??policy.id),policies:clone(policies),policyIds:[...policyIds],referenceModels:referencePolicies.map(policy=>policy.label??policy.id),allocators:unique(rows.map(allocator)),replays:unique(rows.map(replay)),conditionIds:unique(rows.map(row=>row.conditionId)),horizons,recordCount:rows.length,visibleRecordCount:visible.length},presentation:{focus:{title:'Which policy outcomes fall short of the paired reference?',positiveLabel:'Reference-relative attainment',nonpositiveLabel:'Shortfall to reference',totalLabel:'Recorded model outcomes'},scatter:{title:'Attainment and outcome equity by allocator and replay'},timeline:{title:'Equity attained + equity shortfall = equal-outcome target',xLabel:'Matched comparison-cell index (0-based; descriptive context order)',yLabel:'Outcome equity (%)',positiveLabel:'Equity attained',nonpositiveLabel:'Equity shortfall',lineLabel:'Equal-outcome target (100%)',definition:'Green equity attained + red complementary equity shortfall = the blue constant 100% equal-outcome target. Each bar is an actual matched comparison cell; this ordering is descriptive, not a request timeline. Original source identities remain inspectable.'}},metricContracts:metrics,meta:{scope:'Whole selected prepared routing scope',comparison:policyIds.length+' selected comparison policies · '+referenceLabel+' normalization reference',preparedAt:payload.dataset.preparedAt,sourceObservedAt:payload.dataset.sourceObservedAt,classMetadata:clone(policies),catalogMetadata:[],referenceLabel},controls:{catalogs:[],selected:'all',draft:'all',pending:false},focus:{mode:'reference-rate',label:'Whole selected scope',referenceLabel,rows:focusRows,domain:[0,Math.max(100,...focusRows.map(row=>row.attainment).filter(finite))],definitions},scatterContract:{title:'Attainment versus outcome equity',definition:'Each point is one selected allocator/replay scope. Both axes use the same balanced, selected comparison-policy outcomes.',xLabel:'Mean reference-relative attainment (%)',yLabel:'Min/max outcome equity (%)',numberFormat:'percent',yBounded:true,boundary:'Equity = 100 × min / max of policy means. Reference policies supply normalization and are excluded from the compared roster.'},points,timeline:{mode:'fairness-factor',available:bins.length>0,label:'Whole selected scope',bins,domain:[0,100],cellCount:bins.length,explanation,replayGrouped,ordering:'Selected condition, recorded threat and original schedule order',note:replayGrouped?'Compatible T/Tb matched cells receive equal replay weights; original source identities are retained.':'Original matched cells; source identities retained. This is descriptive context ordering, not elapsed time or offered requests.',message:'No matched comparison cells match the applied selection.'},boundaries};
}
