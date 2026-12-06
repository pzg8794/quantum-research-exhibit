// Read-only descriptions of the selected SourceModel. No collection, storage,
// source re-normalization, settings changes, or transfer of paper acceptance.
import {previewEvidence} from './source-model.mjs';

const paperPath='updates/F14_CLAIM_EVIDENCE_INTEGRATION_2026-10-18.md';
const paperRevision='70e143e24f4a2b724bb844f02a65650ef35bf9d2';
const paper=(id,label,line)=>({id,label,path:paperPath,revision:paperRevision,line,
  href:`https://github.com/pzg8794/QuantumFaultTolerant/blob/${paperRevision}/${paperPath}#L${line}`});
const refs={
  capacity:paper('F14-C03','Capacity changes are conditional on the recorded configuration',57),
  horizon:paper('F14-C08','Endpoint changes do not establish convergence',62),
  comparison:paper('F14-C11','Policy rankings depend on context, window and metric',65),
  oracle:paper('F14-C12','Oracle gaps are descriptive comparator gaps',66),
  scale:paper('F14-C13','Historical 100-node cause remains unresolved',67)
};
const finite=value=>Number.isFinite(value)?value:null;
const fmt=value=>value===null?'unavailable':value===0?'0':Math.abs(value)<0.0001?
  value.toExponential(3):new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(value);
const signed=value=>value===null?'unavailable':`${value>0?'+':''}${fmt(value)}`;
const label=value=>value?.name??value?.id??'Unspecified';
const difference=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:null;
const ids=values=>(values??[]).map(value=>value.id);

// Keep every exact member locator supplied by the model's existing evidence port.
// A missing locator stays missing; neither CSV record numbers nor identities are
// synthesized here. Oracle records remain distinct from pinned model records.
function memberLocators(evidence){
  const members=new Map();
  const visit=item=>{
    if(!item||typeof item!=='object')return;
    if(typeof item.source_locator==='string'){
      const member={sourceId:item.source_id??item.sourceId??null,locator:item.source_locator,
        sha256:item.source_sha256??null,record:item.source_record??item.record??null,
        contextId:item.context_id??item.context??null,policy:item.policy??null,threat:item.threat??null,
        scale:item.scale??null,referenceLocator:item.reference_locator??null,
        aggregationWeight:item.aggregation_weight??null};
      members.set(JSON.stringify([member.locator,member.contextId,member.policy,member.threat,member.scale]),member);
    }
    for(const child of Object.values(item))visit(child);
  };
  visit(evidence);return [...members.values()];
}

function sourceReference(model,metadata,evidence=[]){
  const summary=model.data.sourceSummary??{},collection=model.bundle?.collections?.[model._role]??{};
  return previewEvidence({datasetId:metadata?.datasetId??null,revision:metadata?.revision??null,
    publicationRef:metadata?.publicationRef??null,
    sourceId:summary.source_id??collection.source_id??model.data.id??null,
    sourceSha256:summary.source_sha256??collection.source_sha256??null,role:model._role??null,
    synthetic:typeof model.data.synthetic==='boolean'?model.data.synthetic:null,
    context:model.data.context??null,heldContext:model.data.heldContext??null,
    contexts:model.data.selectedContexts??null,
    settings:{view:model.view??null,policies:ids(model.policies),threats:ids(model.threats),
      scales:[...(model.positions??[])],threatScope:model.threatScope??null,
      capacityScope:model.capacityScope??null,coordinate:model.coordinate??null,
      responseFrame:model.responseFrame??null,reference:model.reference??null,contrast:model.contrast??null,
      fingerprintThreat:model.fingerprintThreat??null,fingerprintPolicy:model.fingerprintPolicy??null,
      mediumThreatScope:model.mediumThreatScope??null,mediumThreat:model.mediumThreat??null,
      mediumPolicy:model.mediumPolicy??null,mediumReference:model.mediumReference??null},
    metric:model.data.metricLabel??null,aggregation:model.data.aggregationSemantics??null,
    memberSemantics:model.data.memberSemantics??null,memberLocators:memberLocators(evidence),
    evidence:evidence.map(item=>item?{source:item.source??null,context:item.context??null,
      heldContext:item.held_context??item.pinned_configuration??null,frame:item.frame??null,
      scale:item.scale??item.capacity??null,selectedContexts:item.selected_contexts??null,
      aggregation:item.context_aggregation??item.aggregation??null,
      method:item.aggregation_method??item.method??null,
      support:item.points?.map(point=>({policy:point.policy,support:point.support,weights:point.weights}))??null,
      boundary:item.comparisonScope??item.boundary??item.validation??null}:null)});
}

/**
 * Up to three descriptors for the current view and selected compatible cohort.
 * finding/evidence/limitation are display strings; values and reference retain
 * exact numeric values, publication identity, context and member provenance.
 * status is availability, never scientific approval. Inputs are never mutated.
 */
export function routingReviewInsights(model,{metadata}={}){
  if(!model?.data||!model.policies?.length)return [];
  const descriptors=[];
  const add=(id,title,finding,evidence,limitation,paperRefs,values={},sources=[],available=true)=>{
    descriptors.push({id,title,status:available?'available':'unavailable',finding,evidence,limitation,
      values:previewEvidence(values),reference:{paper:paperRefs.map(ref=>({...ref})),source:sourceReference(model,metadata,sources)}});
  };
  const synthetic=model.data.synthetic===true;
  add('reference-meaning','Two different reference lines',
    '100% is the Oracle-normalization guide; 0 pp is equality with the pinned comparison model.',
    `Metric: ${model.data.metricLabel??'not declared'}. Values retain the selected source recipe; a pinned-model gap is policy efficiency minus pinned-model efficiency.`,
    `${synthetic?'This is an illustrative fixture, not research evidence. ':''}Neither line measures physical delivery or service access. A zero model gap does not establish equality with Oracle. Paper review guidance does not confer acceptance on this dataset.`,
    [refs.oracle,refs.comparison],{oracleGuidePercent:100,pinnedModelEqualityPP:0});

  if(model.view==='medium'){
    const row=model.selectedMedium;
    if(!row)return descriptors;
    const value=finite(row.value),referenceValue=finite(row.referenceValue),gap=difference(value,referenceValue);
    const source=model.mediumSource?.(row.threat,row.policy.id)??null;
    const observation=model.recordedObservationMode===true;
    add('selected-model-gap','Selected model difference',
      gap===null?`The ${label(row.policy)} versus ${label(row.reference)} comparison is unavailable for ${label(row.threat)}.`:
        `${label(row.policy)} is ${signed(gap)} pp relative to ${label(row.reference)} for ${label(row.threat)} in the selected cohort.`,
      `${label(row.policy)}: ${fmt(value)}%; ${label(row.reference)}: ${fmt(referenceValue)}%. ${observation?'Recorded endpoint schedule means':'Original source-context means'} use the model’s declared complete-support aggregation.`,
      `${observation?'Recorded horizons and schedule entries are not independent blocks or within-run learning. ':''}This scoped difference does not establish a stable global winner, statistical significance, or a node-count explanation.`,
      [refs.comparison,refs.scale],{policyId:row.policy.id,referenceId:row.reference?.id??null,threatId:row.threat.id,
        policyEfficiencyPercent:value,referenceEfficiencyPercent:referenceValue,gapPP:gap,
        observationMode:model.observationMode??null},source?[source]:[],gap!==null);
    return descriptors;
  }

  const patterns=model.view==='patterns',point=patterns?model.selectedFingerprint:null;
  const policy=point?.policy??model.selectedContrast??model.policies.find(p=>p.id===model.contrast)??model.policies[0];
  const threat=point?.threat??model.displayThreat??model.focused;
  if(!policy||!threat)return descriptors;
  const progression=!patterns?model.responseProgression?.():null;
  if(progression?.kind==='horizon'){
    const series=progression.series?.find(item=>item.policy.id===policy.id),points=series?.points??[];
    const first=points[0],last=points.at(-1),start=finite(first?.value),end=finite(last?.value);
    const comparable=points.length>=2&&points.every(item=>Number.isFinite(item.value));
    const change=comparable?difference(end,start):null;
    const sources=[first,last].filter((item,index,all)=>item&&all.indexOf(item)===index)
      .map(item=>model.responseHorizonSource?.(item.frame,policy.id)).filter(Boolean);
    add('recorded-horizon','Recorded horizon endpoints',
      change===null?`${label(policy)} has no complete multi-endpoint comparison in the displayed horizon schedule.`:
        `${label(policy)} changes by ${signed(change)} pp between recorded horizons ${first.frame} and ${last.frame}, with ${progression.scale===null?'the mean across selected replay multipliers':'replay multiplier ×'+progression.scale} held.`,
      `Selected ${label(threat)} scope: ${fmt(start)}% at ${first?.frame??'unavailable'} frames; ${fmt(end)}% at ${last?.frame??'unavailable'} frames. ${points.filter(item=>Number.isFinite(item.value)).length}/${points.length} displayed endpoints have complete support.`,
      'These are recorded endpoint comparisons, not a within-run learning trajectory, a convergence test, or independent same-horizon replications. No causal effect of a longer horizon is inferred.',
      [refs.horizon],{policyId:policy.id,threatId:threat.id,replayScale:progression.scale,selectedScales:progression.selectedScales??[progression.scale],
        horizons:points.map(item=>({frame:item.frame,efficiencyPercent:finite(item.value),support:item.support??null})),
        firstHorizon:first?.frame??null,lastHorizon:last?.frame??null,changePP:change},sources,change!==null);
    const selected=points.find(item=>item.frame===progression.selected),reference=model.data.policies?.find(p=>p.id===model.reference);
    const referencePoint=progression.series?.find(item=>item.policy.id===reference?.id)?.points.find(item=>item.frame===progression.selected);
    const selectedValue=finite(selected?.value),referenceValue=finite(referencePoint?.value),gap=difference(selectedValue,referenceValue);
    const gapSources=[policy.id,reference?.id].filter(Boolean).map(id=>model.responseHorizonSource?.(progression.selected,id)).filter(Boolean);
    add('selected-model-gap','Selected model difference',
      gap===null?'The pinned-model difference is unavailable at the selected horizon.':
        `${label(policy)} is ${signed(gap)} pp relative to ${label(reference)} at the selected ${progression.selected}-frame endpoint.`,
      `${label(threat)}; ${progression.scale===null?'mean across selected replay multipliers':'×'+progression.scale+' replay'}. ${label(policy)}: ${fmt(selectedValue)}%; ${label(reference)}: ${fmt(referenceValue)}%.`,
      'The comparison applies only to this endpoint and compatible source cohort; it does not establish a global winner or a causal learning-rate difference.',
      [refs.comparison,refs.oracle],{policyId:policy.id,referenceId:reference?.id??null,threatId:threat.id,
        frame:progression.selected,replayScale:progression.scale,selectedScales:progression.selectedScales??[progression.scale],policyEfficiencyPercent:selectedValue,
        referenceEfficiencyPercent:referenceValue,gapPP:gap},gapSources,gap!==null);
    return descriptors;
  }

  const scales=[...(patterns?model.fingerprintScales:model.visiblePositions??model.positions??[])].filter(Number.isFinite).sort((a,b)=>a-b);
  const points=scales.map(scale=>({scale,efficiencyPercent:finite(model.replayValue?.(policy.id,scale,threat))}));
  const complete=points.length>=2&&points.every(item=>item.efficiencyPercent!==null);
  const changes=points.slice(1).map((item,i)=>({from:points[i].scale,to:item.scale,deltaPP:complete?difference(item.efficiencyPercent,points[i].efficiencyPercent):null}));
  const nonmonotonic=complete&&changes.some(item=>item.deltaPP>0)&&changes.some(item=>item.deltaPP<0);
  const sourcePoints=points.map(item=>model.source?.(threat,policy.id,item.scale)).filter(Boolean);
  add('replay-response','Selected replay response',
    !complete?`${label(policy)} has insufficient complete replay coordinates to describe a response pattern for ${label(threat)}.`:
      `${label(policy)} ${nonmonotonic?'has both increases and decreases':'has no direction reversal'} across the displayed replay multipliers for ${label(threat)}.`,
    points.length?points.map(item=>`×${item.scale}: ${fmt(item.efficiencyPercent)}%`).join('; ')+'.':'No selected numeric replay coordinates.',
    'This describes the displayed source configuration. It does not reproduce the historical capacity paradox in another corpus, isolate an allocator mechanism, or establish that larger replay is generally better or worse.',
    [refs.capacity],{policyId:policy.id,threatId:threat.id,points,changes,nonmonotonic:complete?nonmonotonic:null},sourcePoints,complete);

  const reference=model.data.policies?.find(p=>p.id===model.reference);
  const contrast=patterns?(model.selectedContrast??policy):policy;
  if(patterns){
    const first=scales[0],last=scales.at(-1);
    const a=finite(model.replayValue?.(contrast.id,first,threat)),b=reference?finite(model.replayValue?.(reference.id,first,threat)):null;
    const c=finite(model.replayValue?.(contrast.id,last,threat)),d=reference?finite(model.replayValue?.(reference.id,last,threat)):null;
    const start=difference(a,b),end=difference(c,d),change=scales.length>=2?difference(end,start):null;
    const sources=scales.length?[...new Set([first,last])].flatMap(scale=>[contrast,reference].filter(Boolean).map(p=>model.source?.(threat,p.id,scale))).filter(Boolean):[];
    add('pinned-gap-change','Change relative to the pinned model',
      change===null?'The endpoint change in the pinned-model gap is unavailable.':
        `${label(contrast)} minus ${label(reference)} changes by ${signed(change)} pp from ×${first} to ×${last} for ${label(threat)}.`,
      `Initial signed gap: ${signed(start)} pp; final signed gap: ${signed(end)} pp. A zero change means the difference is unchanged, not that the two efficiencies are equal.`,
      'This endpoint difference of model gaps is descriptive within the selected configuration. It does not identify a causal replay effect or a stable policy ranking.',
      [refs.capacity,refs.comparison],{policyId:contrast.id,referenceId:reference?.id??null,threatId:threat.id,
        from:first??null,to:last??null,policyStartPercent:a,referenceStartPercent:b,policyEndPercent:c,
        referenceEndPercent:d,startGapPP:start,endGapPP:end,changePP:change},sources,change!==null);
  }else{
    const coordinate=scales.includes(model.coordinate)?model.coordinate:scales[0]??null;
    const value=coordinate===null?null:finite(model.replayValue?.(policy.id,coordinate,threat));
    const referenceValue=reference&&coordinate!==null?finite(model.replayValue?.(reference.id,coordinate,threat)):null,gap=difference(value,referenceValue);
    const sources=coordinate===null?[]:[policy,reference].filter(Boolean).map(p=>model.source?.(threat,p.id,coordinate)).filter(Boolean);
    add('selected-model-gap','Selected model difference',
      gap===null?'The pinned-model difference is unavailable at the selected replay coordinate.':
        `${label(policy)} is ${signed(gap)} pp relative to ${label(reference)} at ×${coordinate} replay for ${label(threat)}.`,
      `${label(policy)}: ${fmt(value)}%; ${label(reference)}: ${fmt(referenceValue)}%.`,
      'This difference applies only to the selected coordinate and compatible cohort. It does not establish a global winner, statistical significance, or a causal model advantage.',
      [refs.comparison,refs.oracle],{policyId:policy.id,referenceId:reference?.id??null,threatId:threat.id,
        replayScale:coordinate,policyEfficiencyPercent:value,referenceEfficiencyPercent:referenceValue,gapPP:gap},sources,gap!==null);
  }
  return descriptors;
}
