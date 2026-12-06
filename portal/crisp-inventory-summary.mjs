// Presentation only: complete owner-assigned membership is summarized upstream.
import {preparedPipelineRunCounts} from './prepared-data-client.mjs';
import {completeRunSetsHTML,pipelineRecordReferencesHTML} from './pipeline-record-references.mjs';
const esc=value=>String(value??'Not recorded').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const counts=values=>(values??[]).map(row=>`${esc(row.name)} [${esc(row.count)}]`).join(' · ')||'None';
const frames=value=>(value.frames??[]).map(row=>`${esc(row.value)} [${esc(row.count)}]`).join(', ')||'Not recorded';
const range=value=>value.framesRange?`${esc(value.framesRange[0])} → ${esc(value.framesRange[1])}`:'Not recorded';
const binary=value=>value==null?'<span class="crisp-binary">—</span>':`<span class="crisp-binary crisp-flag-${value?'yes':'no'}">${value?'Y':'N'}</span>`;
const statusRows=(rows,label)=>`<div class="crisp-status-description" role="group" aria-label="${esc(label)}">${rows.filter(Boolean).map(row=>`<p>${row}</p>`).join('')}</div>`;
const modeMembershipBasis='complete-declared-capacity-modes/v1';
const repairMembershipBasis='explicit-repair-recipe/current-whole-assignment/v1';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const positive=value=>Number.isSafeInteger(value)&&value>0;
const ratioHue=ratio=>ratio===null?null:ratio<=0.5?ratio*76:38+(ratio-0.5)*208;
const knownPipelineWork=queue=>queue?.schema==='pipeline-work-queue/v1'&&Number.isSafeInteger(queue.expectedCount)&&queue.expectedCount>0
  &&Number.isSafeInteger(queue.verifiedCount)&&queue.verifiedCount>=0&&Number.isSafeInteger(queue.missingCount)&&queue.missingCount>=0
  &&queue.expectedCount===queue.verifiedCount+queue.missingCount;
const fullPipelineWork=value=>knownPipelineWork(value?.workQueue)&&value.workQueue.scope==='full-pipeline-matrix';
const workflowCompletion=value=>{
  const workflow=value?.workflowStatus,pair=workflow?.stageStatus?.evaluators?.models;
  if(!object(workflow)||!Number.isSafeInteger(pair?.completed)||!Number.isSafeInteger(pair?.expected)
    ||pair.expected<=0||pair.completed<0||pair.completed>pair.expected)return null;
  const ratio=pair.completed/pair.expected;
  return {label:`${pair.completed} / ${pair.expected}`,ratio,hue:ratioHue(ratio),
    description:`Completed: ${pair.completed} accepted model-object evaluations / ${pair.expected} expected in the pinned workflow target. ${workflow.origin==='saved-results-reconstruction'?'Saved-results reconstruction: the denominator is the frozen restored-object roster, not the original planned scientific population. Zero accepted evaluations does not mean zero historical calculations. ':''}Source: ${workflow.reference?.repository}@${workflow.reference?.commit}/${workflow.reference?.path}. Prepared coverage, fairness and scientific completion are independent.`};
};
const missingStatus=(metadata,key)=>({label:'? / ?',ratio:null,hue:null,
  description:`${{spectrum:'Spectrum',fairness:'Fairness',complete:'Completed',prepared:'Prepared'}[key]}: source-bound completed/expected counts are unknown, not published. No zero or denominator is inferred from flags, observed objects or another stage. ${metadata?.statusCountNotice??''}`.trim()});
const tableFactStatus=(metadata,key)=>{
  const facts=metadata?.tableFacts,metric=facts?.[key];
  if(facts?.schema!=='pipeline-table-facts/v1'||!['complete','spectrum','fairness','prepared'].includes(key)
    ||!Number.isSafeInteger(metric?.yes)||metric.yes<0||!Number.isSafeInteger(metric?.expected)
    ||metric.expected<metric.yes||!text(metric.unit))return null;
  const ratio=metric.expected>0?metric.yes/metric.expected:null,source=facts.source;
  const reference=source?.repository?`${source.repository}@${source.commit}/${source.path}`:`${source?.kind}:${source?.path}`;
  const percentage=ratio===null?'No eligible sets; 0 / 0 is not completion.':new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:1}).format(ratio)+' availability within eligible saved sets.';
  return {label:`${metric.yes} / ${metric.expected}`,ratio,hue:ratioHue(ratio),
    description:`${{complete:'Completed',spectrum:'Spectrum',fairness:'Fairness',prepared:'Prepared'}[key]}: ${metric.yes} / ${metric.expected} ${metric.unit}. ${percentage} Scope: ${facts.scope}. Source: ${reference}; SHA-256: ${source?.sha256}. Saved-set availability does not establish the full scientific plan, upgrade scientific completion or authorize preparation.`};
};
function scopedStatusRatio(metadata,key){
  const facts=tableFactStatus(metadata,key);
  if(key==='complete'&&object(metadata?.workQueue)){
    const queue=metadata.workQueue,known=knownPipelineWork(queue);
    const ratio=known?queue.verifiedCount/queue.expectedCount:null;
    if(!known&&facts)return facts;
    if(!known&&queue.state==='unknown'&&workflowCompletion(metadata))return workflowCompletion(metadata);
    if(known||queue.state!=='unknown'||metadata.coverageCounts==null)return {label:known?`${queue.verifiedCount} / ${queue.expectedCount}`:'? / ?',ratio,
      hue:ratioHue(ratio),
      description:known?`Completed: ${queue.verifiedCount} verified / ${queue.expectedCount} expected model/attack/run-position work keys; ${queue.missingCount} pending. Prepared evidence is independent.`
        :'Canonical expected-work declaration or pinned completion evidence is unavailable; capture and prepared artifacts do not establish completion.'};
  }
  if(facts)return facts;
  if(key==='complete'&&workflowCompletion(metadata))return workflowCompletion(metadata);
  const coverage=metadata?.coverageCounts;
  if(!['spectrum','fairness','complete','prepared'].includes(key))return null;
  if(coverage==null)return object(metadata?.workQueue)||object(metadata?.workflowStatus)?missingStatus(metadata,key):null;
  const metric=coverage[key],label={spectrum:'Spectrum',fairness:'Fairness',complete:'Completed',prepared:'Prepared'}[key];
  const count=value=>Number.isSafeInteger(value)&&value>=0;
  const expectedKnown=count(metric?.expected);
  const valid=coverage.schema==='pipeline-y-coverage/v1'&&object(metric)&&count(metric.yes)&&count(metric.unknown)
    &&(expectedKnown?metric.yes<=metric.expected&&metric.unknown<=metric.expected-metric.yes:metric.expected==null);
  if(!valid)return {label:'Unknown',ratio:null,hue:null,description:label+': published coverage counts are unavailable or invalid. No percentage is established.'};
  const ratio=expectedKnown&&metric.expected>0?metric.yes/metric.expected:null;
  const hue=ratioHue(ratio);
  const percentage=ratio===null?'Percentage unavailable: expected count is zero or unknown.':new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:1}).format(ratio)+' of expected Ys.';
  const unbound=key==='complete'&&metadata.workQueue?.state==='unknown';
  return {label:metric.yes+' / '+(expectedKnown?metric.expected:'unknown'),ratio,hue,
    description:`${label}: ${metric.yes} Y / ${expectedKnown?metric.expected:'unknown'} expected evaluator source files. ${percentage} ${metric.unknown} unknown; unknowns are not Y. Expected Ys use the current published assigned evaluator scope, not the full scientific campaign. Scope: ${text(coverage.scope)?coverage.scope:'Not recorded'}. ${unbound?'Saved-file completion counts are retained; the full workflow expectation tracker is not connected yet. These counts do not certify whole-pipeline completion.':'These counts do not upgrade whole-pipeline capture or scientific completeness.'}`};
}
export function pipelineStatusRatio(metadata,key){
  const status=scopedStatusRatio(metadata,key);
  if(key!=='complete'||!status||fullPipelineWork(metadata))return status;
  return {...status,hue:null,description:'Saved-source coverage only; the full required pipeline matrix is not bound. This scoped ratio cannot certify whole-pipeline completion. Bind executionPlan.pipelineMatrix requirements and compatible source/cohort groups through completionRecords or workQueueRef and status.tracker. '+status.description};
}
const completeDeclaredSet=(target,{allowCapturedAlias=false}={})=>{
  const receipt=target?.receipt,pipeline=receipt?.pipeline,coverage=target?.coverage;
  return object(target)&&([modeMembershipBasis,repairMembershipBasis].includes(target.membershipBasis)
    ||allowCapturedAlias&&target.membershipBasis==null
      &&target.targetScope==='whole-source-inventory'&&target.matrixComplete===false)
    &&text(target.label)&&object(coverage)&&coverage.complete===true
    &&positive(coverage.expectedMembers)&&coverage.expectedMembers===coverage.observedMembers
    &&positive(coverage.expectedOutcomes)&&coverage.expectedOutcomes===coverage.observedOutcomes
    &&preparedPipelineRunCounts(target).length>0&&object(receipt)&&receipt.status==='verified'
    &&receipt.component==='framework_state'&&object(pipeline)&&pipeline.runCount===target.runCount
    &&JSON.stringify(pipeline.runCounts)===JSON.stringify(target.runCounts)
    &&text(pipeline.definitionId)&&text(pipeline.executionId)
    &&/^sha256:[a-f0-9]{64}$/u.test(target.preparedRevision)&&receipt.dataset_revision===target.preparedRevision
    &&(receipt.metadata?.dataset_revision===undefined||receipt.metadata.dataset_revision===target.preparedRevision)
    &&text(receipt.provider_id)&&text(receipt.drive_root_id)&&text(receipt.storage_version)
    &&/^[a-f0-9]{64}$/u.test(receipt.content_sha256)&&positive(receipt.byte_length)
    &&/^day_\d{8}$/u.test(receipt.storage_day)&&text(receipt.original_filename)
    &&!receipt.original_filename.includes('/')
    &&receipt.path===`quantum_data_lake/framework_state/${receipt.storage_day}/${receipt.original_filename}`;
};
const table=(caption,heads,rows)=>`<div class="crisp-table-scroll"><table class="crisp-table"><caption>${caption}</caption><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const matrix=value=>table('Evaluator files per allocator and Frames',['Allocator','Frames','Evaluator files'],(value.allocatorFrames??[]).map(row=>[esc(row.allocator),esc(row.frames),esc(row.count)]));
const modeNames=values=>(values??[]).map(mode=>esc(typeof mode==='string'?mode:mode.label??mode.mode)).join(', ')||'Not recorded';
const preparationScopeHTML=(scope,value)=>{
  if(scope?.basis!==modeMembershipBasis)return '';
  const groupLabel=mode=>{
    const group=value.groups?.[mode.groupIndex];
    return ['Group '+(mode.groupIndex+1),group?.runs!=null?group.runs+' runs':null,
      group?.family,group?.design,group?.level&&group.level!=='Not recorded'?group.level:null]
      .filter(part=>part!=null&&part!=='').map(esc).join(' · ');
  };
  const missingCells=values=>(values??[]).map(cell=>typeof cell==='string'?esc(cell):[
    cell.allocator,cell.frames==null?null:'Frames '+cell.frames,cell.scale==null?null:'scale '+cell.scale,
    cell.baseCapacity==null?null:['True',true].includes(cell.baseCapacity)?'Tb':['False',false].includes(cell.baseCapacity)?'T':cell.baseCapacity,
    cell.threats?.length?'threats '+cell.threats.join(', '):null].filter(value=>value!=null).map(esc).join(' · ')).join('<br>')||'Not recorded';
  return `<section class="crisp-preparation-scope"><h3>Preparation scope and assigned reference queue</h3>${statusRows([
    `Preparation scope complete: ${binary(value.preparationComplete??value.flags?.complete??false)}`,
    `Preparation fairness: ${binary(value.preparationFairness??value.fairnessReady??false)}`,
    Array.isArray(value.missingPreparationFairnessEvaluators)?`${esc(scope.eligibleEvaluatorFiles-value.missingPreparationFairnessEvaluators.length)} / ${esc(scope.eligibleEvaluatorFiles)} eligible evaluators have linked fairness`:''
  ],'Preparation scope status')}<p>${esc(scope.eligibleEvaluatorFiles)} preparation-eligible evaluator files · ${esc(scope.queuedEvaluatorFiles)} queued references. Only complete capacity modes enter prepared datasets. Queued evaluators remain assigned and visible, but contribute no analysis outcomes until their mode is complete. Fairness is required for every eligible evaluator.</p>${table('Capacity-mode preparation scope',['Compatible group','Mode','Complete','Eligible files','Queued references'],(scope.modeGroups??[]).map(group=>[groupLabel(group),esc(typeof group.baseCapacity==='boolean'?group.baseCapacity?'Tb':'T':'Unknown'),group.present?binary(group.complete):'Not selected',esc(group.eligibleEvaluatorFiles),esc(group.queuedEvaluatorFiles)]))}${scope.queued?.length?`<details><summary>Queued assigned evaluator references (${esc(scope.queuedEvaluatorFiles)})</summary>${table('Excluded from preparation until the capacity mode is complete',['Evaluator','Mode','Reason','Missing declared cells','Exact source reference'],scope.queued.map(row=>{const ref=row.sourceRef??{};return [esc(row.name??ref.original_filename),esc(row.mode),esc(row.reason),missingCells(row.missingCells),`${esc(row.component??ref.component)} · <code>${esc(row.id??ref.provider_id)}</code><br><code>${esc(row.path??ref.path)}</code>`];}))}</details>`:''}</section>`;
};
function distinctPreparedTargets(targets=[]){
  const seen=new Map(),result=[];
  for(const target of targets){
    const receipt=target?.receipt,coverage=target?.coverage;
    if(!completeDeclaredSet(target,{allowCapturedAlias:true})){
      result.push(target);continue;
    }
    const captured=target.targetScope==='whole-source-inventory'&&target.matrixComplete===false;
    const key=JSON.stringify([receipt.provider_id,receipt.storage_version,receipt.content_sha256,
      receipt.path,receipt.component,target.preparedRevision,captured?null:target.membershipBasis,
      target.targetScope,target.matrixComplete,target.runCount,target.runCounts,coverage.complete,
      coverage.expectedMembers,coverage.observedMembers,coverage.expectedOutcomes,coverage.observedOutcomes]);
    if(seen.has(key)){
      const index=seen.get(key);
      if(completeDeclaredSet(target)&&!completeDeclaredSet(result[index]))result[index]=target;
    }else{seen.set(key,result.length);result.push(target);}
  }
  return result;
}
export function preparedTargetReferencesHTML(targets=[]){
  return distinctPreparedTargets(targets).map(target=>{const ref=target.receipt??{};return `<small class="crisp-artifact-path">Prepared dataset: <button class="crisp-text" data-crisp-action="inspect" data-id="${esc(ref.provider_id)}">${esc(target.displayLabel??ref.original_filename??target.label)}</button></small><small>Provider: ${esc(ref.provider_id)} · revision ${esc(target.preparedRevision)}</small>`;}).join('');
}
export function preparedVersionReferencesHTML(references=[]){
  if(!references.length)return '';
  return `<details${references.some(row=>row.receipt?.provider==='github')?' open':''} aria-label="Prepared datasets"><summary>Prepared datasets and versions (${esc(references.length)})</summary><p>Prior sets and versions are retained. A historical source snapshot is not automatically the current whole-pipeline analysis target.</p>${table('Prepared dataset versions',['Prepared dataset','Evaluator sources','Outcomes','Current assigned source IDs','Scope'],references.map(row=>{
    const ref=row.receipt??{};
    return [`<button class="crisp-text" data-crisp-action="inspect" data-id="${esc(ref.provider_id)}">${esc(row.displayLabel??ref.original_filename??row.label)}</button><br><code>${esc(ref.content_sha256)}</code>`,esc(row.coverage?.expectedMembers),esc(row.coverage?.expectedOutcomes),esc(row.currentSourceOverlap),esc(row.scopeLabel??(row.activeCurrentTarget?'Current prepared target':'Retained earlier set/version'))];
  }))}</details>`;
}
export function primaryPipelineFairness(value={}){
  if(!object(value))value={};
  const originalFairness=typeof value.fairness==='boolean'?value.fairness:null;
  const declaredSets=(Array.isArray(value.preparedTargets)?value.preparedTargets:[])
    .filter(completeDeclaredSet).map(target=>({label:target.label,fairness:target.fairnessReady===true}));
  return {fairness:declaredSets.length?declaredSets.every(set=>set.fairness):originalFairness,
    scoped:declaredSets.length>0,originalFairness,declaredSets};
}
export function primaryPipelineCompletion(value={}){
  if(value===null||typeof value!=='object')value={};
  const physicalComplete=(value.flags?.complete??value.complete)===true;
  if(object(value.workQueue)){
    const queue=value.workQueue,known=knownPipelineWork(queue);
    return {complete:fullPipelineWork(value)?queue.missingCount===0:null,physicalComplete,scoped:true,modes:[],
      eligible:known?queue.verifiedCount:0,queued:known?queue.missingCount:null,declaredSets:[],workQueue:queue};
  }
  if(value.matrixDefinitionPending===true||tableFactStatus(value,'complete')||object(value.coverageCounts)||workflowCompletion(value))return {complete:null,physicalComplete,scoped:true,modes:[],eligible:0,queued:null,declaredSets:[]};
  const declaredSets=(Array.isArray(value.preparedTargets)?value.preparedTargets:[])
    .filter(completeDeclaredSet).map(target=>({label:target.label,
      members:target.coverage.observedMembers,outcomes:target.coverage.observedOutcomes}));
  const wholeRepair=(value.preparedTargets??[]).some(target=>completeDeclaredSet(target)
    &&target.membershipBasis===repairMembershipBasis
    &&[undefined,'whole-completed-sets'].includes(target.targetScope));
  const capturedOnly=!wholeRepair&&(value.preparedTargets??[]).some(target=>completeDeclaredSet(target)
    &&target.targetScope==='whole-source-inventory');
  const scoped=['preparationScope','preparationComplete','eligibleEvaluatorFiles',
    'unsupportedPreparationRunCounts','eligibleModeLabels'].some(key=>Object.hasOwn(value,key));
  if(!scoped)return {complete:wholeRepair||!capturedOnly&&physicalComplete,physicalComplete,
    scoped:declaredSets.length>0,modes:[],eligible:0,queued:0,declaredSets};
  const scope=value.preparationScope;
  const hasScope=Object.hasOwn(value,'preparationScope');
  const eligible=hasScope?scope?.eligibleEvaluatorFiles:value.eligibleEvaluatorFiles;
  const queued=hasScope?scope?.queuedEvaluatorFiles:value.queuedEvaluatorFiles;
  let labels=value.eligibleModeLabels,valid=true;
  if(hasScope){
    valid=scope!==null&&typeof scope==='object'&&!Array.isArray(scope)
      &&scope.basis===modeMembershipBasis&&Array.isArray(scope.modeGroups)
      &&scope.modeGroups.every(mode=>mode!==null&&typeof mode==='object'&&!Array.isArray(mode)
        &&typeof mode.complete==='boolean'&&typeof mode.present==='boolean'
        &&typeof mode.baseCapacity==='boolean'
        &&Number.isSafeInteger(mode.eligibleEvaluatorFiles)&&mode.eligibleEvaluatorFiles>=0
        &&Number.isSafeInteger(mode.queuedEvaluatorFiles)&&mode.queuedEvaluatorFiles>=0);
    const complete=valid?scope.modeGroups.filter(mode=>mode.complete===true&&mode.present===true
      &&Number.isSafeInteger(mode.eligibleEvaluatorFiles)&&mode.eligibleEvaluatorFiles>0):[];
    labels=complete.map(mode=>typeof mode.baseCapacity==='boolean'?mode.baseCapacity?'Tb':'T':null);
    valid=valid&&complete.reduce((sum,mode)=>sum+mode.eligibleEvaluatorFiles,0)===eligible;
  }
  valid=valid&&typeof value.preparationComplete==='boolean'&&Number.isSafeInteger(eligible)&&eligible>0
    &&Number.isSafeInteger(queued)&&queued>=0&&Array.isArray(value.unsupportedPreparationRunCounts)
    &&value.unsupportedPreparationRunCounts.length===0&&Array.isArray(labels)&&labels.length>0
    &&labels.every(label=>label==='T'||label==='Tb');
  const modes=valid?[...new Set(labels)].sort():[];
  return {complete:queued===0&&(wholeRepair||!capturedOnly&&valid&&value.preparationComplete===true),physicalComplete,scoped:true,modes,declaredSets,
    eligible:Number.isSafeInteger(eligible)&&eligible>0?eligible:0,
    queued:Number.isSafeInteger(queued)&&queued>=0?queued:0};
}
export function allocatorCoverage(value){
  const facts=tableFactStatus(value,'complete');
  if(object(value.workQueue)){
    const status=pipelineStatusRatio(value,'complete'),known=primaryPipelineCompletion(value).complete!==null;
    if(!known&&(facts||value.workQueue.state==='unknown'&&workflowCompletion(value)))return {runs:[],rank:0,color:'unknown',label:facts?'Scoped saved-set evidence':'Scoped workflow evidence',
      title:status.description+' Full-pipeline expected execution membership is not bound; this scoped ratio cannot certify it.'};
    return {runs:[],rank:known?status.ratio===1?2:status.ratio>=0.5?1:0:0,
      color:known?status.ratio===1?'green':status.ratio>=0.5?'orange':'red':'unknown',
      label:status.label,title:status.description};
  }
  if(facts)return {runs:[],rank:0,color:'unknown',label:'Scoped saved-set evidence',
    title:facts.description+' Full-pipeline expected execution membership is not bound; this scoped ratio cannot certify it.'};
  if(workflowCompletion(value))return {runs:[],rank:0,color:'unknown',label:'Scoped workflow evidence',
    title:workflowCompletion(value).description+' Full-pipeline expected execution membership is not bound; this scoped ratio cannot certify it.'};
  if(value.matrixDefinitionPending===true||object(value.coverageCounts))return {runs:[],rank:0,color:'unknown',label:'Scoped saved-source evidence',
    title:pipelineStatusRatio(value,'complete')?.description??'Full-pipeline expected execution membership is not bound; saved-source coverage cannot certify it.'};
  const runs=(value.runSummaries??[]).map(row=>{
    const groups=(value.groups??[]).filter(group=>group.runs===row.runs);
    const expected=new Set(groups.flatMap(group=>group.expectedAllocators??[]));
    const present=new Set((row.allocators??[]).filter(a=>a.count>0&&expected.has(a.name)).map(a=>a.name));
    const known=Number.isInteger(row.runs)&&row.runs>0&&expected.size>0;
    const configurationsComplete=groups.length>0&&groups.every(group=>typeof group.coverageComplete==='boolean'?group.coverageComplete:group.coverageAvailable===true&&Array.isArray(group.missingCells)&&!group.missingCells.length&&!group.unresolvedThreatFiles);
    const rank=!known?0:present.size===expected.size&&configurationsComplete?2:present.size*2>=expected.size?1:0;
    return {runs:row.runs,present:present.size,total:expected.size,rank,known,configurationsComplete};
  });
  const inventoryRank=runs.length?Math.min(...runs.map(row=>row.rank)):0;
  const rank=inventoryRank===2&&value.flags?.complete===false?1:inventoryRank;
  const primary=primaryPipelineCompletion(value);
  const shownRank=primary.scoped?primary.complete?2:Math.min(rank,1):rank;
  const color=['red','orange','green'][shownRank],label=['Incomplete','Partial','Complete'][shownRank];
  const breakdown=runs.map(row=>`${row.runs??'Unrecorded'} runs: ${row.known?row.present+'/'+row.total+' allocators'+(row.configurationsComplete?', configuration slots covered':', configuration slots missing or unresolved'):'coverage not established'}`).join('; ')||'No assigned evaluator runs';
  return {color,label,runs,title:primary.declaredSets.length?[
    'Complete declared-set coverage: Y.',
    `${primary.declaredSets.length} complete declared sets: ${primary.declaredSets.map(set=>`${set.label} (${set.members} evaluator sources, ${set.outcomes} outcomes)`).join('; ')}.`,
    `${primary.queued} queued assigned references; each completed set retains its own declared scope.`,
    `Whole assigned inventory complete: ${primary.physicalComplete?'Y':'N'}.`,
    'Fairness, running and preparation remain independent; queued references do not enter these sets.'
  ].join('\n'):primary.scoped?[
    `Complete capacity-mode scope: ${primary.complete?'Y':'N'}.`,
    `Covered modes: ${primary.modes.join(', ')||'not established for supported pipeline units'}.`,
    `${primary.eligible} eligible evaluator files; ${primary.queued} queued references.`,
    `Whole assigned inventory complete: ${primary.physicalComplete?'Y':'N'}.`,
    'Queued groups do not erase covered eligible modes; fairness, running and preparation remain independent.'
  ].join('\n'):[`Inventory coverage: ${label}.`,`${breakdown}.`,
    value.flags?.complete===false?'Assigned configuration inventory still has gaps or unresolved slots.':'',
    'Green: all expected allocators and frame targets in at least one complete T or Tb mode; orange: half or more allocators but no fully covered mode; red: below half.',
    'Extra copies do not erase coverage. Lowest run category determines the title.',
    'Recorded inventory only, not verified execution, fairness or proof of unrecorded experiment targets.',
    'Fairness is a separate requirement for preparation.'
  ].filter(Boolean).join('\n')};
}
export function pipelineInventorySummaryHTML(value){
  if(!value)return '';
  const coverage=allocatorCoverage(value);
  const modeScoped=value.preparationScope?.basis===modeMembershipBasis;
  const primary=primaryPipelineCompletion(value);
  const fairness=primaryPipelineFairness(value);
  const numericStatus=['complete','spectrum','fairness','prepared'].map(key=>[key,pipelineStatusRatio(value,key)]);
  const hasNumericStatus=numericStatus.some(([,status])=>status!==null);
  const numericHTML=hasNumericStatus?statusRows(numericStatus.map(([key,status])=>status?`${{complete:'Complete',spectrum:'Spectrum',fairness:'Fairness',prepared:'Prepared'}[key]}: <span class="crisp-status-ratio${status.hue===null?' crisp-status-ratio-neutral':''}"${status.hue===null?'':` style="--crisp-ratio-hue:${status.hue}"`} title="${esc(status.description)}" aria-label="${esc(status.description)}">${esc(status.label)}</span>`:''),'Pipeline numeric status'):'';
  const workflow=value.workflowStatus?.stageStatus;
  const workflowHTML=workflow?`<p>Restored workflow objects: ${['allocators','experiments','models'].map(key=>`${esc(key)} ${esc(workflow[key].completed)} / ${esc(workflow[key].expected)}`).join(' · ')}. Frozen registered target; not original scientific campaign completion.</p>`:'';
  const queueStatus=primary.workQueue&&primary.workQueue.state!=='unknown'?`<p>Verified model outcomes: ${esc(primary.workQueue.verifiedCount)} / ${esc(primary.workQueue.expectedCount)} · ${esc(primary.workQueue.missingCount)} pending outcomes. Preparation remains independent.</p>`:'';
  const targets=distinctPreparedTargets(value.preparedTargets??[]).map(original=>{
    const target={...original,runCount:original.runCount??original.runCounts?.join(' / ')};
    const prefixes=(target.sourceSelections??[]).filter(row=>row.sourceRunCount!==row.selectedRunCount);
    const repaired=target.membershipBasis==='explicit-repair-recipe/current-whole-assignment/v1';
    const modeScoped=target.membershipBasis===modeMembershipBasis;
    const sourceInventory=target.targetScope==='whole-source-inventory';
    return `<section class="crisp-prepared-target"><h3>Prepared analysis target: Complete</h3>${statusRows([
      `Complete: ${binary(true)}`,`Prepared: ${binary(true)}`,
      target.fairnessReady===true?'Fairness: '+binary(true):''
    ],'Prepared target status')}<p>${esc(target.label)} · ${esc(target.runCount)} selected runs · ${esc(target.coverage.observedMembers)} / ${esc(target.coverage.expectedMembers)} evaluator sources · ${esc(target.coverage.observedOutcomes)} / ${esc(target.coverage.expectedOutcomes)} outcomes · verified datalake publication.</p>${sourceInventory?'<p>All saved source outcomes are prepared together. Actual saved settings override filename labels; absent settings remain Unknown. This does not establish a complete scientific T/Tb matrix.</p>':''}<p>${repaired?`Explicit repair matches the entire unchanged original assignment: ${esc(target.originalSourceCount)} selected originals + ${esc(target.donorCount)} donor selections; ${esc(target.excludedPhysicalCount)} excluded originals retained. Donors are not reassigned.`:modeScoped?`Validated complete-mode membership matches the prepared dataset. Prepared modes: ${modeNames(target.preparedModes)}. ${esc(target.queuedEvaluatorFiles??0)} incomplete-mode references remain assigned outside this dataset.`:'Exact current assigned source membership matches the validated prepared dataset.'} Historical saved-result preparation, not a new L/M/H execution. Original source files and recorded run counts remain unchanged.</p>${preparedTargetReferencesHTML([target])}<p><a href="#quantum/response" title="Choose this target in the Prepared pipeline selector">Open analysis</a> · Available in compatible prepared-data analysis views.</p>${prefixes.length?table('Explicit saved-run selections',['Original evaluator','Original runs','Selected runs','Selection'],prefixes.map(row=>[esc(row.sourceRef.original_filename),esc(row.sourceRunCount),esc(row.selectedRunCount),esc(row.selection?.method)])):''}<p>Prepared revision: ${esc(target.preparedRevision)}</p></section>`;
  }).join('');
  const groups=(value.groups??[]).map(group=>`<details class="crisp-inventory-group"><summary>${esc(group.runs)} runs · ${esc(group.family)} · ${esc(group.design)}${group.level!=='Not recorded'?' · '+esc(group.level):''} · ${esc(group.evaluatorFiles)} evaluator files</summary>
    <p>Environment: ${esc(group.environment)} · Base frames: ${esc(group.baseFrames)} · Step: ${esc(group.frameStep)}${group.legacy?' · Legacy filename; scale and Tb not recorded.':''}</p>
    ${group.variant?`<p>Recorded testbed variant: ${esc(group.variant)}</p>`:''}
    ${group.modeCoverage?`<p>Fully covered modes: ${group.modeCoverage.map(mode=>`${esc(mode.label)}: ${mode.present?binary(mode.complete):'not selected'}`).join(' · ')}. One complete mode is sufficient; extra copies and a partial additional mode do not remove coverage.</p>`:''}
    <p>Allocators: ${counts(group.allocators)}. Frames: ${frames(group)} [${range(group)}].</p>${matrix(group)}
    <p>Expected allocator lanes: ${(group.expectedAllocators??[]).map(esc).join(', ')}. Missing allocators: ${(group.missingAllocators??[]).map(esc).join(', ')||'None'}.</p>
    <p>Declared threat targets: ${(group.expectedThreats??[]).map(esc).join(', ')}. “All” declares the suite; it does not verify completed outcomes.</p>
    ${group.coverageAvailable===false?'<p>Coverage comparison unavailable: evaluator schedule requires review. Independently recorded Frames remain counted.</p>':(group.missingCells??[]).length?table('Missing declared allocator / Frames / scale / Tb / threat combinations',['Allocator','Frames','Scale','Tb','Missing declared threats'],group.missingCells.map(row=>[esc(row.allocator),esc(row.frames),row.scale==='None'?'Not recorded':esc(row.scale),row.baseCapacity==='True'?binary(true):row.baseCapacity==='False'?binary(false):'Not recorded',row.threats.map(esc).join(', ')])):'<p>No declared inventory gaps against this group’s observed Frames targets. This is not execution-completeness verification.</p>'}
    <p>Repeated declared slots: ${esc(group.repeatedSlots)} · Files without a resolved threat declaration: ${esc(group.unresolvedThreatFiles)}. Distinct saved files stay counted; no dates or assignments are merged.</p>
  </details>`).join('');
  return `<div class="crisp-inventory-summary" data-pipeline-summary="${esc(value.pipelineNumber)}"><h3><span class="crisp-completion-circle ${coverage.color}" role="img" aria-label="${esc(coverage.title)}" title="${esc(coverage.title)}"></span>Pipeline ${esc(value.pipelineNumber)} inventory summary</h3>
    ${targets}${numericHTML}${workflowHTML}${queueStatus}${hasNumericStatus&&value.flags?`<p>Running: <span class="crisp-descriptor crisp-running-${esc(value.flags.running?.toLowerCase())}">${esc(value.flags.running)}</span></p>`:''}<p>Entire assigned pipeline · independent of table filters and pages.</p><p>${esc(value.notice)}</p>
    ${value.duplicateReview?.groups?`<p class="crisp-duplicate-summary">Duplicate review: ${esc(value.duplicateReview.groups)} groups · ${esc(value.duplicateReview.items)} items · ${esc(value.duplicateReview.candidates)} tagged for move review${value.duplicateReview.unresolved?' · '+esc(value.duplicateReview.unresolved)+' need a date-tie/manual choice':''}. Fairness is preferred, then the oldest copy. Nothing is moved automatically.</p>`:''}
    ${value.flags&&!hasNumericStatus?statusRows([
      `${primary.scoped?'Complete: ':targets?'Original-file inventory coverage: ':'Complete: '}${binary(primary.complete)}`,
      ...(primary.declaredSets.length?[
        `Complete declared sets: ${esc(primary.declaredSets.length)}`,
        ...primary.declaredSets.map(set=>`${esc(set.label)} · ${esc(set.members)} evaluator sources · ${esc(set.outcomes)} outcomes`)
      ]:primary.workQueue?[`Verified model outcomes: ${esc(primary.workQueue.verifiedCount??'—')} / ${esc(primary.workQueue.expectedCount??'—')} expected`]:primary.scoped?[`Covered modes: ${esc(primary.modes.join(', ')||'Not established')} · ${esc(primary.eligible)} eligible evaluator files`]:[]),
      fairness.scoped?`Fairness (complete declared sets): ${binary(fairness.fairness)}`:'',
      `${targets?modeScoped?'Current eligible scope prepared: ':'Prepared target: ':'Prepared: '}${binary(value.flags.prepared)}`,
      `Running: <span class="crisp-descriptor crisp-running-${esc(value.flags.running?.toLowerCase())}">${esc(value.flags.running)}</span>`,
      primary.workQueue?`Pending model outcomes: ${esc(primary.workQueue.missingCount??'—')}`:primary.scoped?`Whole assigned inventory complete: ${binary(primary.physicalComplete)} · ${esc(primary.queued)} queued references.`:'',
      value.missingFairnessEvaluators?.length?`Whole assigned inventory fairness: ${esc(value.missingFairnessEvaluators.length)} evaluators lack linked fairness artifacts (includes queued references). Eligible-scope fairness and preparation blockers are shown separately.`:''
    ],'Pipeline status'):''}
    ${value.showPrepareAction?`<div class="crisp-actions"><button class="primary" data-crisp-action="prepare-numbered-pipeline" ${value.canPrepare?'':'disabled'}>Prepare output for analysis</button></div>`:''}${value.preparationBlockers?.length?`<p class="${targets?'crisp-prepared-note':'crisp-blocker'}">${targets?'Prepared target above is ready for analysis. Separate original-file preparation constraints: ':'Preparation: '}${value.preparationBlockers.map(esc).join(' ')}</p>`:value.showPrepareAction?`<p>Prepare publishes the qualified ${value.preparationScope?.basis===modeMembershipBasis?'complete capacity modes':'whole pipeline'} to the datalake; source integrity and assignment consistency remain protected.</p>`:''}
    ${completeRunSetsHTML(value.runConsolidation)}
    ${preparedVersionReferencesHTML(value.preparedReferences)}
    ${pipelineRecordReferencesHTML(value.pipelineReferences,'Previous pipeline references')}
    ${preparationScopeHTML(value.preparationScope,value)}
    <p><strong>Evaluator files: ${esc(value.evaluatorFiles)}</strong> · RUNS: ${counts(value.runCounts)} · Unique allocators: ${esc((value.allocators??[]).length)} · Evaluators per allocator: ${counts(value.allocators)}</p>
    <p>Frames breakdown: ${frames(value)} [${range(value)}]. Frames is the leading evaluator identifier, not the base-frames schedule.</p>
    ${table('Per-run evaluator inventory',['RUNS','Evaluator files','Allocators [files]','Frames [files]','Frames range'],(value.runSummaries??[]).map(row=>[esc(row.runs),esc(row.evaluatorFiles),counts(row.allocators),frames(row),range(row)]))}
    <details><summary>Allocator Frames count — entire pipeline</summary>${matrix(value)}</details>
    <p>Layer spectrum (separate from allocator spectrum): ${counts(value.levels)}. Layered sweeps and full-roster anchors are separate groups below; these counts do not imply complete L/M/H coverage.</p>
    <p>Coverage by compatible run / family / testbed / layer / environment / schedule group. Allocator targets: Default, Dynamic, Random, ThompsonSampling, plus any observed custom lanes. Frames targets are the observed union in each group—not an inferred full experiment plan.</p>
    ${groups||(value.evaluatorFiles?'<p>Per-configuration grouping is not recorded for these evaluator references.</p>':'<p>No assigned evaluator objects in this pipeline.</p>')}
    <p>Companion exports excluded from evaluator counts: ${esc(value.exportsExcluded)} · Evaluator filenames requiring review: ${esc(value.unparsedFiles)}.</p></div>`;
}
