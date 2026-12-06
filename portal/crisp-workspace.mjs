// Management only. No scientific calculations, persistent datasets or raw analysis.
import {pipelineInventorySummaryHTML,preparedTargetReferencesHTML,primaryPipelineCompletion,primaryPipelineFairness,pipelineStatusRatio} from './crisp-inventory-summary.mjs';
import {PipelineExecutionTracker,invalidPipelineExecutionProgress,latestExecutionJob} from './pipeline-execution-tracker.mjs';
import {PipelineRunObject,pipelineJobStepsHTML,pipelineExecutionProgressHTML,pipelineExecutionLogHTML,validExecutionLogHistory,executionLogTabKey,executionLogTabKeys} from './pipeline-run-object.mjs?v=remote-run-status';
import {renderHierarchy,workflowNodes} from './tae-workflow-monitor.mjs?v=matched-heartbeat';
import {PipelineWorkflowBrowser,preparationDelegate} from './pipeline-workflow-browser.mjs';
import {PipelineWorkflowView,projectSavedExecutionTable,preparedDatasetHTML} from './pipeline-workflow.mjs?v=portal-v2026.12.03.1';
import {PipelineMediationController,mediationRoute} from './pipeline-mediation.mjs';
import {projectTableObservation,unverifiedCohortStatus} from './tae-workflow-table-client.mjs?v=portal-v2026.12.02.16';
import {normalizePipelineFamily,pipelineFamilyLabel} from './pipeline-display-names.mjs?v=family-items-20261202';
import {FamilyStateBrowser,familyStateTypes} from './family-state-browser.mjs';
import {pipelineRecordReferencesHTML} from './pipeline-record-references.mjs';
import {tableSortKeys,compareTableRows,catalogReplayIndex,tableReplay,recordedDatedDirectory,primaryTableAction,tableStatusLabel,crispPipelineLabel} from './crisp-table-sort.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const checkedExecutionLog=(job,selected)=>{
  if(job.id!==selected.id||job.pipelineNumber!==selected.pipelineNumber)throw new Error('Log job identity changed.');
  const log=job.executionLog;
  const identity=log?.executionIdentity;
  const requestId=selected.requestId??selected.id.replace(/^pipeline-execution:/,'');
  const targetRuns=selected.progress?.targetRuns??selected.targetRuns;
  if(identity!==undefined&&(!identity||identity.requestId!==requestId||identity.pipelineNumber!==selected.pipelineNumber
    ||targetRuns!==undefined&&identity.targetRuns!==targetRuns))throw new Error('Log execution identity changed.');
  if(targetRuns!==undefined&&log?.state==='available'&&log.targetRuns!==targetRuns)throw new Error('Log target changed.');
  if(log?.history&&!validExecutionLogHistory(log.history))throw new Error('Invalid log history.');
  if(log&&(!['available','unavailable'].includes(log.state)||typeof log.text!=='string'||new TextEncoder().encode(log.text).length>32768||typeof log.truncated!=='boolean'))throw new Error('Invalid execution log.');
  return log;
};
const readableExecutionLog=log=>log?.state==='available'&&typeof log.text==='string'&&Boolean(log.text.trim());
const projectionKey=job=>JSON.stringify([job?.id,job?.requestId??job?.id?.replace(/^pipeline-execution:/,''),job?.pipelineNumber,
  job?.progress?.targetRuns??job?.targetRuns,...['source','workflowRef','sourceRef'].map(key=>stableProjectionSource(job?.[key]??null)),
  (job?.evidence??[]).filter(row=>row?.url&&row?.sha256).map(row=>[row.url,row.sha256]).sort()]);
const stableProjectionSource=value=>value&&typeof value==='object'?Array.isArray(value)?value.map(stableProjectionSource):Object.fromEntries(Object.keys(value).sort().map(key=>[key,stableProjectionSource(value[key])])):value;
const retainedProjection=(previous,incoming)=>{
  let retained=false;
  const observed=row=>['completed','running','incomplete','resume','waiting','queued','not-run','stopped','failed'].includes(row?.state);
  const rows=(before,after,children)=>Object.fromEntries([...new Set([...Object.keys(before??{}),...Object.keys(after??{})])].map(key=>{
    const old=before?.[key],fresh=after?.[key];
    if(!old)return [key,structuredClone(fresh)];
    if(!fresh){retained=true;return [key,structuredClone(old)];}
    let row=structuredClone(fresh);
    if(!observed(fresh)&&observed(old)){row={...structuredClone(old),...row,state:old.state,current:old.current,expected:old.expected};retained=true;}
    if(children)row[children]=rows(old[children],fresh[children],children==='allocators'?'attacks':null);
    return [key,row];
  }));
  return {groups:rows(previous,incoming,'allocators'),retained};
};
const icon=name=>`<img class="crisp-icon" src="assets/bootstrap-icons/${name}.svg" alt="" width="20" height="20">`;
const folderType='application/vnd.google-apps.folder';
const sourceDocumentURL=row=>{
  if(row.artifactKind!=='source-document')return null;
  try{
    const url=new URL(row.webViewLink);
    if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
    if(url.hostname==='drive.google.com'&&/^\/file\/d\/[A-Za-z0-9_-]+\/view$/.test(url.pathname))return url.href;
    if(url.hostname==='github.com'&&/^\/[A-Za-z0-9-]+\/quantum-pipelines\/blob\/[a-f0-9]{40}\/Pipeline_[1-9][0-9]*\/INVENTORY\.md$/.test(url.pathname))return url.href;
    if(row.documentKind==='pipeline-comparison'&&url.hostname==='github.com'&&/^\/[A-Za-z0-9-]+\/quantum-pipeline-[1-9][0-9]*\/blob\/[a-f0-9]{40}\/COMPARISON\.md$/.test(url.pathname))return url.href;
  }catch{}
  return null;
};
const size=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))?new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(Number(value))+' B':'Not recorded';
const selected=(a,b)=>a===b?' selected':'';
const modeMembershipBasis='complete-declared-capacity-modes/v1';
const preparationFairness=metadata=>metadata?.preparationFairness??metadata?.fairness;
const preparationComplete=metadata=>metadata?.preparationComplete??metadata?.complete;
const fairnessScopeMatches=(value,preparationOnly)=>(value.preparationOnly===undefined?!preparationOnly:value.preparationOnly===preparationOnly)
  &&(value.fairnessGenerationScope===undefined?!preparationOnly:value.fairnessGenerationScope===(preparationOnly?'preparation-eligible':'whole-assignment'));
const fairnessSourceMatches=(reference,source)=>reference&&source&&reference.path===source.path&&reference.sha256===source.sha256
  &&/^[\w.-]+\/[\w.-]+$/.test(reference.repository??'')&&/^[a-f0-9]{40}$/.test(reference.commit??'')
  &&/^[a-f0-9]{64}$/.test(reference.sha256??'')
  &&(source.kind==='management-inventory'||reference.repository===source.repository&&reference.commit===source.commit);
const familyLabel=value=>Array.isArray(value)?[...new Set(value.map(pipelineFamilyLabel))].join(' / '):typeof value==='string'?pipelineFamilyLabel(value):'';
const familyFacetAliases=[['CMAB','CMABs'],['iCMAB','iCMABs'],...['2','7','8','12'].map(number=>['Paper '+number,'Paper'+number]),['Hybrid'],['EXP3']];
const familyFacetGroup=value=>familyFacetAliases.find(aliases=>aliases.some(alias=>alias.toLowerCase()===String(normalizePipelineFamily(value)).toLowerCase()));
const familyFacetName=value=>familyFacetGroup(value)?.[0]??normalizePipelineFamily(value);
const familyReferenceHTML=(reference,label='Pinned metadata')=>{
  if(!reference||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(reference.repository??'')||!/^[a-f0-9]{40}$/.test(reference.commit??'')
    ||!(/^[a-f0-9]{64}$/.test(reference.sha256??'')||reference.repository==='pzg8794/TAE_Workflow'&&reference.path==='workflow.json')||typeof reference.path!=='string'||/[\\\u0000-\u001f\u007f]/.test(reference.path)
    ||reference.path.split('/').some(part=>!part||part==='.'||part==='..'))return '';
  return `<a class="crisp-text" href="https://github.com/${esc(reference.repository)}/blob/${reference.commit}/${reference.path.split('/').map(encodeURIComponent).join('/')}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
};
export class FamilyRunPipeline {
  constructor(family,members){this.id='family-runs:'+family+':3,5';this.family=family;this.runCounts=[3,5];this.members=members;this.name=family+' · 3, 5-run pipeline';this.executionEnabled=false;}
}
export function pipelineRunGroups(family,rows){
  if(['Mixed / recovery','Unclassified'].includes(family))return rows;
  if(rows.some(row=>row.tableMetadata?.runConsolidation?.schema==='pipeline-run-consolidation/v1'))return rows;
  const counts=row=>row.tableMetadata?.runCounts??(row.tableMetadata?.runs==null?[]:[row.tableMetadata.runs]);
  const members=rows.filter(row=>counts(row).length&&counts(row).every(value=>value===3||value===5));
  const observed=new Set(members.flatMap(counts));
  if(members.length<2||!observed.has(3)||!observed.has(5))return rows;
  const selected=new Set(members),combined=new FamilyRunPipeline(family,members);
  return rows.flatMap(row=>!selected.has(row)?[row]:row===members[0]?[combined]:[]);
}
export class FamilyPipeline {
  constructor(family){this.id='family-pipeline:'+family;this.family=family;this.kind=['Mixed / recovery','Unclassified'].includes(family)?'recovery-collection':'family-pipeline';this.sets=[];this.executionScope='all-family-sets';this.executionEnabled=false;}
  get rows(){return this.sets;}
}
export function pipelineFamilyGroups(rows){
  const groups=new Map();
  for(const row of rows){
    const familyPattern=/^(HYBRID|EXP3|i?CMABS?|PAPER\s*(?:12|2|7|8))\b/i;
    const label=familyLabel(row.tableMetadata?.familyName)||familyLabel(row.tableMetadata?.family),publishedName=String(row.tableMetadata?.pipelineName??row.name??row.label??'').replace(/^Pipeline\s+\d+\s*[·:—-]\s*/i,'');
    const match=familyPattern.exec(label.trim())??familyPattern.exec(publishedName.trim());
    const family=/mixed/i.test(row.tableMetadata?.pipelineName??row.name??row.label??'')?'Mixed / recovery':match?match[1].replace(/\s/g,'').toUpperCase().replace(/CMABS$/,'CMAB').replace(/^ICMAB$/,'iCMAB'):'Unclassified';
    if(!groups.has(family))groups.set(family,new FamilyPipeline(family));
    groups.get(family).rows.push(row);
  }
  return [...groups.values()];
}
const metadataBasis=(metadata,key)=>{
  const basis=metadata?.bases?.[key];
  return Array.isArray(basis)?basis.map(value=>typeof value==='string'?value:JSON.stringify(value)).join('; '):typeof basis==='string'?basis:basis?JSON.stringify(basis):'No recorded descriptor evidence.';
};
const tableMetadataHTML=(row,group=false,overview=false,composed=false)=>{
  if(row.artifactKind==='source-document')return `<td class="crisp-descriptor">${esc(familyLabel(row.tableMetadata?.family)||'Unknown')}</td>`+Array.from({length:composed?2:6},()=>'<td class="crisp-descriptor" aria-label="Not applicable to source document">N/A</td>').join('');
  if(row.mimeType===folderType&&!group)return Array.from({length:composed?3:7},(entry,index)=>'<td class="crisp-descriptor">'+esc(composed&&index===2&&['Baseline','Standard','Spectrum'].includes(row.configuration)?row.configuration:'N/A')+'</td>').join('');
  const metadata=row.tableMetadata;
  const referenceOnly=row.readOnly&&['family-child','family-source'].includes(row.kind);
  const cell=(key,value,meaning,detail='')=>{
    const coverage=group&&overview?pipelineStatusRatio(metadata,key):null;
    if(coverage)return `<td class="crisp-descriptor crisp-status-ratio${coverage.hue===null?' crisp-status-ratio-neutral':''}"${coverage.hue===null?'':` style="--crisp-ratio-hue:${coverage.hue}"`} title="${esc(coverage.description)}" aria-label="${esc(coverage.description)}">${esc(coverage.label)}</td>`;
    return `<td class="crisp-descriptor${Array.isArray(detail)?' crisp-complete-cell':''}${['spectrum','fairness','complete','prepared'].includes(key)&&['Y','N'].includes(value)?' crisp-flag-'+(value==='Y'?'yes':'no')+(key==='fairness'?' crisp-fairness-'+(value==='Y'?'yes':'no'):''):key==='running'&&['Y','N','S'].includes(value)?' crisp-running-'+value.toLowerCase():''}" title="${esc(meaning+(Array.isArray(detail)?'\nBasis: ':' Basis: ')+metadataBasis(metadata,key))}">${esc(value)}${Array.isArray(detail)?detail.map(line=>`<small class="crisp-complete-detail">${esc(line)}</small>`).join(''):detail?'<small>'+esc(detail)+'</small>':''}</td>`;
  };
  const family=familyLabel(metadata?.family),frames=metadata?.frames??row.declaredSchedule?.capId??metadata?.frameStart;
  const frameValue=value=>value>=1000?`${value/1000}k`:String(value);
  const frameLabel=composed&&Array.isArray(frames)&&frames.length===2?frames.map(frameValue).join(' - '):Array.isArray(frames)?frames.length>1?`${frames[0]}–${frames.at(-1)}`:frames[0]??'Unknown':frames??'Unknown';
  const groupMeaning=group?' For this pipeline, Y means at least one exact assigned member; it does not assert whole-pipeline coverage.':'';
  const primary=group?primaryPipelineCompletion(metadata):null;
  const declaredSets=primary?.declaredSets??[];
  const fairness=group?primaryPipelineFairness(metadata):null;
  const fairnessValue=group?fairness.fairness:metadata?.fairness;
  return cell('family',row.sourceCollection?'N/A — source collection':family||'Unknown',row.sourceCollection?'Reference-only source collection, not a scientific family. Original metadata is retained.':'Recorded family. Canonical iCMAB is the informed-CMAB family requested as iCAB.')+
    cell('frames',frameLabel,composed?'Recorded base/end frame schedule; not evidence of completed execution.':row.kind==='family-child'?'Declared base/end frame schedule with step '+row.settings.stepFrames+'; not evidence of execution.':group&&metadata?.tableFacts?`${metadata.tableFacts.framesBasis} Values: ${metadata.tableFacts.frames.join(', ')}.`:'Evaluator leading numeric identifier, not base_frames or a schedule range.'+(group?' Lowest recorded Frames identifier among this pipeline’s members.':''))+
    (composed?cell('configuration',['Baseline','Standard','Spectrum'].includes(metadata?.configurationLabel??row.configuration)?metadata?.configurationLabel??row.configuration:'N/A','Recorded Baseline, Standard or Spectrum pipeline configuration; never a scientific result flag.'):
      cell('spectrum',typeof metadata?.spectrum==='boolean'?metadata.spectrum?'Y':'N':'Unknown','Y: recorded participation at any spectrum level; not necessarily a multi-level sweep. N: no such designation in this indexed record.'+groupMeaning))+
    (composed?'':cell('fairness',typeof fairnessValue==='boolean'?fairnessValue?'Y':'N':'Unknown',fairness?.scoped?
      'Fairness for complete declared sets: Y requires explicit fairness evidence on every qualified current target. Original-reference linked fairness is a separate inventory diagnostic.':
      'Y: linked fairness artifacts. N: none recorded in this linked inventory, not absence from uncollected sources.'+groupMeaning,
      fairness?.scoped?[`Complete declared sets: ${fairness.declaredSets.length}`,
        ...fairness.declaredSets.map(set=>`${set.label} · fairness ${set.fairness?'Y':'N'}`),
        `Original-reference linked fairness: ${fairness.originalFairness===null?'Unknown':fairness.originalFairness?'Y':'N'}`]:'')+
    cell('complete',composed&&typeof metadata?.complete!=='boolean'?'Unknown':referenceOnly&&typeof metadata?.complete!=='boolean'?'Unknown':metadata?(primary?.complete??metadata.complete)===true?'Y':'N':'Unknown',declaredSets.length?
      'At least one current verified declared set has complete coverage. Each set retains its stated scope.\nFairness and preparation are independent.\nWhole assigned inventory basis:':primary?.scoped?
      `Complete supported capacity modes: ${primary.modes.join(', ')||'not established'}.\n${primary.eligible} eligible evaluator files.\nFairness and preparation are independent.\nWhole assigned inventory basis:`:
      'Pipeline Y: at least one complete T or Tb mode in every compatible configuration group. Fairness and preparation readiness are separate.',
      primary?.scoped?[...(declaredSets.length?[`Complete declared sets: ${declaredSets.length}`,
        ...declaredSets.map(set=>`${set.label} · ${set.members} evaluator sources · ${set.outcomes} outcomes`)]:[
        `Covered modes: ${primary.modes.join(', ')||'Not established'}`,`${primary.eligible} eligible evaluator files`]),
        `Whole assigned inventory complete: ${primary.physicalComplete?'Y':'N'} · ${primary.queued} queued references`]:''))+
    (composed?'':cell('prepared',referenceOnly&&typeof metadata?.prepared!=='boolean'?'Unknown':metadata?metadata.prepared===true?'Y':'N':'Unknown','Y: validated prepared revision. A shortened donor does not mark its original larger source prepared.'))+
    (composed?'':cell('running',metadata&&['Y','N','S'].includes(metadata.running)?metadata.running:referenceOnly?'Unknown':metadata?'N':'Unknown','Y: recorded running; S: saved/completed state, which may be partial; N: neither recorded.'));
};
const tableStatusHTML=(row,pipelineFolder=false)=>{
  if(row.mimeType===folderType&&!pipelineFolder)return '<span aria-label="Not applicable">N/A</span>';
  const queue=row.preparationQueue;
  const queueHTML=queue&&['eligible','queued'].includes(queue.state)?`<small><span class="crisp-badge crisp-lifecycle-${queue.state==='queued'?'orange':'green'}" title="${esc(queue.reason??(queue.state==='queued'?'Assigned reference only; excluded from preparation until its mode is complete.':'Part of a complete capacity mode; preparation still requires qualified fairness and source evidence.'))}">${queue.state==='queued'?'Queued reference':'Preparation eligible'}${queue.mode?' · '+esc(queue.mode):''}</span></small>`:'';
  const status=row.tableMetadata?.lifecycle;
  const label=esc(tableStatusLabel(row));
  if(status?.state==='blocked')return queueHTML+`<span class="crisp-badge crisp-lifecycle-red" title="${esc(status.notice)}">${label}</span>`+(pipelineFolder?preparedTargetReferencesHTML(row.tableMetadata?.preparedTargets):'');
  if(pipelineFolder)return `<span class="crisp-badge" title="${esc(status?.notice??'Pipeline membership')}">${label}</span>`+preparedTargetReferencesHTML(row.tableMetadata?.preparedTargets);
  return queueHTML+`<span class="crisp-badge${row.status==='verified'||row.contentVerified?' verified':''}">${label}</span>`;
};
const datedDirectoryHTML=row=>{
  const {directory,label}=recordedDatedDirectory(row);
  return `<td class="crisp-dated-directory">${label?.startsWith('day_')?`<code>${esc(label)}</code>`:`<span>${esc(label??'Not recorded')}</span>`}${directory?`<small class="crisp-artifact-path" title="${esc(directory)}">${esc(directory)}</small>`:''}</td>`;
};
const artifactProvenanceHTML=row=>{
  const process=String(row.path??'').split('/').find(part=>/^(?:none|stochastic|adaptive|onlineadaptive|markov)(?:[_-].*)?$/i.test(part));
  const checksum=row.sha256Checksum??row.content_sha256??row.md5Checksum;
  return `${process?`<small>Recorded process state: ${esc(process)}</small>`:''}${checksum?`<small class="crisp-artifact-checksum">${row.sha256Checksum||row.content_sha256?'SHA-256':'MD5'}: ${esc(checksum)}</small>`:''}`;
};
const duplicateReviewHTML=row=>{
  const review=row.duplicateReview;
  if(!review)return '';
  const state=review.candidate===true?'review':review.candidate===false?'preferred':'undecided';
  const label=review.candidate===true?'Duplicate · review move':review.candidate===false?'Duplicate · preferred copy':'Duplicate · choose copy';
  const meaning=`${review.reason??''}. ${review.copies??''} copies in this pipeline. ${review.dateBasis??''}${review.date?': '+review.date:''}. ${review.notice??''}`;
  return `<small class="crisp-duplicate-tag crisp-duplicate-${state}" title="${esc(meaning)}">${esc(label)}</small><small class="crisp-duplicate-reason">${esc(review.reason)}${review.date?' · '+esc(review.date):''}</small>`;
};
const hierarchyHTML=reference=>{
  if(!reference)return '';
  let href=null;try{const url=new URL(reference.webViewLink);if(url.protocol==='https:'&&['drive.google.com','docs.google.com'].includes(url.hostname)&&!url.username&&!url.password)href=url.href;}catch{}
  return `<details class="crisp-hierarchy-reference"><summary>Pipeline hierarchy reference</summary>${href?`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(reference.name??'Recorded hierarchy')}</a>`:`<span>${esc(reference.name??'Recorded hierarchy')}</span>`}<p>Reference index: ${esc(reference.allocatorCount??'Not recorded')} allocators · ${esc(reference.evaluatorCount??'Not recorded')} evaluators</p>${reference.sha256?`<code>${esc(reference.sha256)}</code>`:''}</details>`;
};
const selectedHierarchyHTML=row=>{
  if(!row.mandatoryComponentCounts&&!row.confirmedWindowComponentCounts&&!row.requiredComponentExistenceCounts&&!row.hierarchyStatus&&!row.unresolvedTimestampComponents&&!row.missingMandatoryComponents&&!row.componentLinkageBasis)return '';
  const producerBased=row.componentLinkageBasis==='producer-keys-and-original-period';
  const linked=producerBased?(row.mandatoryComponentCounts??row.confirmedWindowComponentCounts):(row.confirmedWindowComponentCounts??row.mandatoryComponentCounts);
  const counts=(values,label)=>values?`<small>${label}: ${['evaluators','runners','models'].map(key=>`${esc(values[key]??'Not recorded')} ${key}`).join(' · ')}</small>`:'';
  return `<div class="crisp-hierarchy-status">${row.hierarchyStatus?`<small>Hierarchy status: ${esc(row.hierarchyStatus)}</small>`:''}${counts(linked,producerBased?'Linked components':'Timestamp-linked')}${counts(row.requiredComponentExistenceCounts,'Matching files present')}${row.componentLinkageBasis?`<small>Linkage basis: ${esc(row.componentLinkageBasis)} · artifact stamps remain inspectable; relationships are not independent outcomes.</small>`:''}${row.unresolvedTimestampComponents?.length?`<small>${esc(row.unresolvedTimestampComponents.length)} components have unresolved timestamp ${producerBased?'evidence; linkage uses producer keys and original period.':'membership; matching files are not added to this window.'}</small>`:''}${row.missingMandatoryComponents?.length?`<small>Recorded mandatory-component gaps: ${row.missingMandatoryComponents.map(value=>esc(typeof value==='string'?value:JSON.stringify(value))).join(' · ')}</small>`:''}</div>`;
};
const runsText=row=>(row.runCounts?.length?row.runCounts.join(' / '):row.runCount??'Unrecorded')+'-run';
const groupLabel=value=>String(value??'').replace(/\bT1[-–]2\b/g,'T');
const executionLabel=row=>groupLabel(row.displayLabel??((row.sourcePeriod?'Source dates: '+row.sourcePeriod.label+' · ':'')+(row.label??row.id)+(row.sourcePeriod?' · '+row.id.slice(-8):'')));
const validPipelineNumber=value=>/^[1-9]\d{0,8}$/.test(String(value));
const itemPipelineHTML=row=>{
  if(row.mimeType===folderType)return '<span aria-label="Not applicable">N/A</span>';
  const direct=row.pipeline_no;
  const values=direct!=null?[String(direct)]:row.evaluatorAssignment?[]:row.pipelineNumbers??[];
  const numbers=[...new Set(values.filter(value=>typeof value==='string'&&validPipelineNumber(value)))].sort((a,b)=>Number(a)-Number(b));
  return numbers.length?numbers.map(number=>`<span class="crisp-badge">Pipeline ${esc(number)}</span>`).join(' '):'<span class="crisp-unassigned">Unassigned</span>';
};
const itemRunsHTML=row=>{
  const counts=row.tableMetadata?.runCounts??(row.tableMetadata?.runs!=null?[row.tableMetadata.runs]:row.declaredSchedule?.runs!=null?[row.declaredSchedule.runs]:row.runCounts??[]);
  const values=[...new Set(counts.filter(value=>Number.isSafeInteger(value)&&value>=0))].sort((first,second)=>first-second);
  const basis=values.includes(0)?'0 saved run positions; empty saved capture.':row.tableMetadata?.bases?.runs??'Recorded run schedule length; not the assigned pipeline number';
  return `<span title="${esc(basis)}">${values.length?values.map(esc).join(', '):'Unknown'}</span>`;
};
const parentPeriodOptions=catalog=>{
  const options=new Map();
  for(const row of [...(catalog.periods??[]),...(catalog.items??[]),...(catalog.executionOptions??[])]){
    const number=row.pipelineGroup?.pipelineNumber??row.pipelineNumber??/^window:pipeline-([1-9]\d{0,8})$/.exec(row.key??'')?.[1];
    if(!validPipelineNumber(number))continue;
    const key='window:pipeline-'+number;
    const pipelineName=row.pipelineName??row.tableMetadata?.pipelineName??options.get(key)?.pipelineName;
    const merged={...row,...options.get(key),key,pipelineName};
    options.set(key,{...merged,label:crispPipelineLabel(number,{family:merged.family,runCounts:merged.runCounts,...merged.tableMetadata})});
  }
  return [...options.values()].sort((a,b)=>Number(a.key.replace('window:pipeline-',''))-Number(b.key.replace('window:pipeline-','')));
};
const pipelineGroupHTML=row=>{
  const group=row?.pipelineGroup,span=row?.pipelineWindow;if(!group)return '';
  const list=values=>Array.isArray(values)?(values.length?values.map(esc).join(' · '):'None recorded'):'Not recorded';
  return `<div class="crisp-pipeline-group"><strong>Pipeline allocator coverage</strong><small>Original source dates: ${esc(group.sourcePeriod?.label??row.sourcePeriod?.label??'Not recorded')} · ${esc(group.runCount??row.runCount??'Unrecorded')}-run</small>${span?`<small>Recorded artifact span: ${esc(span.startInclusive??'Not recorded')} → ${esc(span.endInclusive??'Not recorded')}</small><small>Span basis: ${esc(span.basis??'Not recorded')} · not measured execution runtime</small>`:''}<small>Allocators present: ${list(group.allocatorsPresent)}</small><small>Expected allocator spectrum: ${list(group.expectedAllocators)}</small><small>Missing allocator branches: ${list(group.missingAllocators)}</small>${group.evaluatorCount!=null?`<small>Evaluator entries: ${esc(group.evaluatorCount)}</small>`:''}</div>`;
};
const windowHTML=row=>{
  const window=row?.window??row,entries=[['windowLabel','Window'],['stamp','Artifact stamp'],['startExclusive','After (exclusive)'],['endInclusive','Through (inclusive)'],['stampBasis','Stamp basis'],['timestampBasis','Timestamp basis'],['sourcePath','Source path']].filter(([key])=>window?.[key]!=null);
  return entries.length?`<details class="crisp-stamp-details"><summary>Artifact stamp and pipeline window</summary><dl>${entries.map(([key,label])=>`<dt>${label}</dt><dd>${esc(typeof window[key]==='object'?JSON.stringify(window[key]):window[key])}</dd>`).join('')}</dl></details>`:'';
};
const scheduleHTML=row=>row.declaredSchedule?(()=>{const s=row.declaredSchedule;return `<small class="crisp-artifact-path">Declared: ${esc(s.runs)} runs · frames ${esc(s.frameStart)} → ${esc(s.frameEnd)} (step ${esc(s.frameStep)}) · ×${esc(s.scale)} · ${s.baseCapacity?'Tb':'T'} capacity ${esc(s.capacityStart)} → ${esc(s.capacityEnd)}</small><small class="crisp-artifact-path">Filename declaration only; observed completion is checked upstream.</small>`;})():'';
const statusHTML=row=>{
  const coverage=row.coverage??{},parts=[row.status,row.grain];
  const present=row.fairnessArtifacts?.present??row.fairness?.status==='Y';
  if(coverage.completedCaptures!=null)parts.push(`${coverage.completedCaptures}${coverage.plannedCaptures!=null?'/'+coverage.plannedCaptures:''} captures`);
  if(coverage.outcomeRecords!=null)parts.push(coverage.outcomeRecords+' outcome records');
  if(coverage.topologyScope)parts.push(coverage.topologyScope);
  return `<small class="crisp-management-status">${parts.filter(Boolean).map(esc).join(' · ')}</small><small><span class="crisp-badge${present?' verified':''}" title="Artifacts recorded for this entry in the linked inventory">Fairness artifacts: ${present?'Present':'Not present'}</span></small>${row.sourcePeriod?`<small>Source dates: ${esc(row.sourcePeriod.label)} · Current storage dates: ${esc(row.storagePeriod?.label??'Not recorded')}</small>`:''}${row.asOf?`<small>As of ${esc(row.asOf)}</small>`:''}${row.sourceRef?`<button class="crisp-text" data-crisp-action="inspect-pipeline-source" data-id="${esc(row.id)}">Inspect source evidence</button>`:''}<span class="crisp-actions">${Object.entries(row.componentCounts??{}).filter(([,count])=>count>0).map(([component,count])=>`<button class="crisp-text" data-crisp-action="pipeline-artifacts" data-component="${esc(component)}" data-id="${esc(row.id)}">${esc(component)} artifacts (${esc(count)})</button>`).join('')}</span>`;
};

export class CrispClient {
  constructor({fetch:request=globalThis.fetch,signal}={}){this.request=request.bind(globalThis);this.signal=signal;this.config=null;}
  async call(operation,params={},body){
    const query=new URLSearchParams(params),url='/api/crisp/'+operation+(query.size?'?'+query:'');
    const options={signal:this.signal,credentials:'same-origin',cache:'no-store',headers:{}};
    if(body!==undefined){options.method='POST';options.headers={'Content-Type':'application/json','X-CRISP-Token':this.config?.requestToken??''};options.body=JSON.stringify(body);}
    const response=await this.request(url,options);
    const text=await response.text();
    // The complete metadata catalogue is larger than a 100-row artifact page.
    // Keep both bounded; never truncate entries or loosen raw/inspect limits.
    const maximumBytes=(operation==='pipelines'?4:1)*1024*1024;
    if(new TextEncoder().encode(text).byteLength>maximumBytes)throw new Error('Management response exceeds its bounded size.');
    let result;try{result=JSON.parse(text);}catch{throw new Error('Data-management connection is unavailable.');}
    if(!response.ok)throw new Error(result.error??'Data-management request failed.');
    if(operation==='config')this.config=result;
    return result;
  }
  async importFile(component,file,day){
    if(!file||file.size<1||file.size>(this.config?.maxImportBytes??0))throw new Error('Choose a nonempty artifact up to 64 MiB.');
    const response=await this.request('/api/crisp/import?'+new URLSearchParams({component,filename:file.name,day}),{
      method:'POST',credentials:'same-origin',signal:this.signal,
      headers:{'Content-Type':'application/octet-stream','X-CRISP-Token':this.config.requestToken},body:file});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error??'Import failed; original file is preserved.');
    return result;
  }
}

export class CrispWorkspace {
  constructor({client=new CrispClient(),onChange=()=>{},onCatalogChange=()=>{},renderSubsections=()=>''}={}){
    this.renderSubsections=renderSubsections;
    this.client=client;this.onChange=onChange;this.onCatalogChange=onCatalogChange;
    this.component='framework_state';this.stage='raw';this.runs='all';this.family='all';this.execution='all';this.folder=null;this.browseFolders=true;
    this.artifactScope='component';this.period='all';this.periods=[];this.executionOptions=[];this.directoryOrder='newest';this.pipelinesView=false;this.pipelineFolder=null;this.pipelinePicker=false;
    this.sortBy=null;this.sortOrder='asc';this.tableReplayIndex=Object.create(null);
    this.inventoryPage=1;this.inventoryCursors=[null];
    this.pipelineListPage=1;
    this.expandedPipelineFamilies=new Set();
    this.expandedRunPipelines=new Set();
    this.familyTable=null;this.familyChildren=new Map();this.familyChildDetails=new Map();this.familyTableEpoch=0;this.familyInspectionEpoch=0;
    this.familyStateBrowser=new FamilyStateBrowser();
    this.familyStateInventory=new Map();this.familyInventoryEpoch=0;this.familyInventoryTimer=null;this.familyInventoryCursor=0;
    this.sourceCollectionIndex=new Map();this.sourceCollectionBlockedNumbers=new Set();this.sourceAssignmentIndex=new Map();this.reconciledChildIndex=new Map();this.reconciledRequests=new Map();
    this.familyUpdateRequest=null;this.familyUpdateNotice='';
    this.allocator='all';this.environment='all';this.attack='all';this.scale='all';this.baseCapacity='all';this.facets={};
    this.windowInventory=null;
    this.hierarchyReference=null;
    this.showEvaluators=true;this.showRunners=true;this.showRegistry=false;
    this.catalogScope=null;this.collection=[];
    this.pipelines=[];this.families=[];this.executionIds=new Set();
    this.inventory=null;this.prepared=[];this.inspection=null;this.item=null;
    this.status='idle';this.error=null;this.notice=null;this.config=null;this.generation=0;
    this.importOpen=false;this.file=null;this.storageDate=new Date().toISOString().slice(0,10);
    this.disposed=false;this.job=null;this.timer=null;this.busy=false;
    this.runOpen=false;this.runConfig=null;this.runError=null;this.runJob=null;this.runBusy=false;this.runBackend='local';this.runTimer=null;this.runPipelineNumber=null;this.runRequest=null;this.runView=false;this.runKind='regular';this.runProfileId=null;this.runPeriods=[];this.runCatalogState='idle';this.runCatalogError=null;this.runConfigEpoch=0;
    this.navigationExpanded={composed:true,pipelines:false,runner:false};
    this.runHistory=null;this.runHistoryError=null;this.runHistoryBusy=false;this.runHistoryTimer=null;this.runHistoryEpoch=0;this.runHistoryPipeline='all';this.runHistoryFilter='all';this.runHistorySelection=null;this.runHistoryStale=false;
    this.executionTracker=new PipelineExecutionTracker();
    this.executionLogPage=null;this.executionLogPageEpoch=0;this.executionLogPageBusy=false;this.executionLogPageError='';
    this.executionLog=null;this.executionLogJobId=null;this.executionLogBusy=false;this.executionLogEpoch=0;this.executionLogStale=false;this.executionLogFollow=true;
    this.executionLogRetained=null;this.executionLogFallbackAttempt=null;
    this.runObject=null;this.runObjectBusy=false;this.runObjectError=null;this.runObjectEpoch=0;this.runObjectJob=null;this.runPreparationBusy=false;this.runObjectTimer=null;this.runObjectNotice='';this.runObjectArtifact=null;
    this.workflowBrowser=new PipelineWorkflowBrowser({client:{call:(...args)=>this.workflowCall(...args)},onChange:()=>this.notify()});this.workflowPreparationQueue=[];this.workflowBatchActive=false;
    this.workflowView=new PipelineWorkflowView();
    this.mediationView=false;this.mediation=new PipelineMediationController({onChange:()=>this.notify()});
    this.workflowCatalogBusy=false;this.workflowCatalogRefreshAt=0;
    this.preparationChecks=new Map();
    this.fairnessPlans=new Map();this.eligibleFairnessPlans=new Map();this.fairnessJob=null;this.fairnessBusy=false;
    this.fairnessError=null;this.fairnessTimer=null;this.fairnessEpoch=0;
    this.fairnessRerunSource=null;
    this.assignmentNumber='';this.assignmentState='idle';this.assignmentError=null;this.assignmentEpoch=0;
    this.batchSelection=new Map();this.batchNumber='';this.batchState='idle';this.batchError=null;this.batchNotice=null;this.batchRevision=0;
    this.scrollRevision=0;
    this.statusRegistryRevision=0;this.statusRegistryApplied=0;this.statusRegistryRefreshing=false;this.statusRegistryError=null;
    this.unsubscribeStatusRegistry=this.client.subscribeStatusRegistry?.(()=>{
      if(this.disposed)return;
      this.statusRegistryRevision++;void this.refreshStatusMetadata();
    });
  }
  notify(){if(!this.disposed){this.onChange();void this.refreshStatusMetadata();}}
  canonicalFamilyOverview(){return this.config?.canonicalFamilyTableSupported===true&&this.pipelinesView&&!this.pipelineFolder&&!this.pipelinePicker&&!this.runView;}
  sourceCollection(number){return this.sourceCollectionIndex.get(String(number));}
  familyBrowsing(){return this.pipelinesView&&!this.pipelineFolder&&!this.pipelinePicker&&!this.runView;}
  async inspectReconciledChild(identity){
    if(!this.familyBrowsing()||this.status!=='ready')return;
    const row=this.reconciledChildIndex.get(identity);if(!row)return;
    if(this.familyChildDetails.has(identity)){this.familyChildDetails.delete(identity);this.notify();return;}
    const generation=this.generation,current=()=>!this.disposed&&generation===this.generation&&this.reconciledChildIndex.get(identity)===row&&this.familyBrowsing();
    const pending=this.reconciledRequests.get(identity);
    if(pending?.generation===generation&&pending.row===row)return pending.promise;
    const entry={generation,row,promise:null};
    row.error=null;
    const request=(async()=>{
      try{
        const detail=await Promise.resolve().then(()=>this.client.call('family-child',{family:row.family,variant:row.variant,key:row.key}));
        if(!current())return;
        if(['repository','commit','path','sha256','bytes'].some(field=>detail.reference?.[field]!==row.reference[field]))throw new Error('Assigned family child revision changed; refresh before opening.');
        const matches=(source,member)=>String(source.legacyPipelineId)===String(member.collection)&&source.provider_id===member.id&&source.sha256===member.sha256&&source.bytes===member.bytes;
        for(const member of row.members)if((detail.sources??[]).filter(source=>matches(source,member)).length!==1)throw new Error('Assigned family child does not retain exact original provider/hash/length membership.');
        const members=new Set(row.members.map(member=>JSON.stringify([String(member.collection),member.id,member.sha256,member.bytes])));
        const sourceRows=detail.sourceRows??[];
        const assigned=sourceRows.filter(source=>members.has(JSON.stringify([String(source.sourceRecord?.legacyPipelineId),source.sourceIdentity?.providerId,source.sha256Checksum,source.size])));
        if(assigned.length!==members.size)throw new Error('Assigned evaluator projection is incomplete; original references preserved.');
        this.familyChildDetails.set(identity,{...detail,sourceRows});
      }catch(error){if(current())row.error=error.message;}
      finally{if(this.reconciledRequests.get(identity)===entry){this.reconciledRequests.delete(identity);this.notify();}}
    })();
    entry.promise=request;this.reconciledRequests.set(identity,entry);this.notify();return request;
  }
  sourceAssignmentHTML(row){
    const identity=JSON.stringify([String(this.pipelineFolder),row.id,row.sha256Checksum,row.size]);
    const targets=this.sourceAssignmentIndex.get(identity);
    return targets?.map(target=>`<small class="crisp-source-assignment">${familyReferenceHTML(target,`Assigned to ${target.variant} · ${target.key}`)}</small>`).join('')??'';
  }
  sourceCollectionDispatchBlocked(number){return this.sourceCollectionBlockedNumbers.has(String(number));}
  numberedFamilyGroups(rows){
    const isCollection=row=>Boolean(this.sourceCollection(row.pipelineNumber??row.key?.replace('window:pipeline-','')??String(row.id).replace('pipeline-folder:','')));
    const groups=pipelineFamilyGroups(rows.filter(row=>!isCollection(row))),collections=rows.filter(isCollection);
    const selected=(Array.isArray(this.family)?this.family:[this.family]).map(value=>String(familyFacetName(value)).replace(/\s/g,'').toUpperCase());
    for(const child of this.reconciledChildIndex.values()){
      if(!selected.includes('ALL')&&!selected.includes(child.family.toUpperCase())&&!selected.includes(child.variant.toUpperCase()))continue;
      let group=groups.find(group=>group.family===child.family);
      if(!group){group={family:child.family,rows:[]};groups.push(group);}
      group.rows.push(child);
    }
    if(collections.length)groups.push({family:'Source collections — reference only',kind:'source-collections',rows:collections});
    return groups;
  }
  sourceCollectionLinksHTML(number){
    const row=this.sourceCollection(number);if(!row)return '';
    return `<details data-crisp-source-collection="${esc(number)}" data-disclosure="source-collection:${esc(number)}:assigned-children"><summary>Exact assigned family children · reference only</summary><p>Evaluators are listed under their assigned families. Original Pipeline ${esc(number)} retains provenance references only; no aggregate dispatch.</p>${familyReferenceHTML(row.reference,'Original pinned collection record')}<ul>${Object.entries(row.replacementFamilyChildren).map(([identity,target])=>`<li><button class="crisp-text" data-crisp-action="family-replacement" data-number="${esc(number)}" data-identity="${esc(identity)}">Open ${esc(target.variant)} · ${esc(target.key)}</button> ${familyReferenceHTML(target,identity)} · ${target.members.length} original references<details data-disclosure="source-collection:${esc(number)}:members:${esc(identity)}"><summary>Original provider/hash/length membership</summary><pre>${esc(JSON.stringify(target.members,null,2))}</pre></details></li>`).join('')}</ul></details>`;
  }
  canonicalFamilyRows(){
    const selected=new Set((Array.isArray(this.family)?this.family:this.family==='all'?[]:[this.family]).map(value=>String(familyFacetName(value)).replace(/\s/g,'').toUpperCase().replace(/-S$/,'')));
    const rows=(this.familyTable?.items??[]).filter(row=>(!selected.size||selected.has(row.family.toUpperCase()))
      &&(!this.familyStateBrowser.pipeline||row.family===this.familyStateBrowser.pipeline.family));
    return this.sortBy?this.sortRows([...rows]):rows;
  }
  async loadFamilyTable({refresh=false}={}){
    const generation=this.generation,epoch=++this.familyTableEpoch;
    this.familyInspectionEpoch++;
    if(refresh){this.familyChildren.clear();this.familyChildDetails.clear();this.familyStateBrowser.clear();this.familyStateInventory.clear();this.familyInventoryEpoch++;clearTimeout(this.familyInventoryTimer);}
    this.familyTable={...this.familyTable,status:'loading',error:null};this.notify();
    try{
      const result=await this.client.call('family-table',refresh?{refresh:'true'}:{});
      if(this.disposed||generation!==this.generation||epoch!==this.familyTableEpoch||!this.canonicalFamilyOverview())return;
      this.familyTable={...result,status:result.error?'error':'ready'};this.notify();
      for(const family of this.expandedPipelineFamilies)void this.loadFamilyChildren(family);
    }catch(error){
      if(!this.disposed&&generation===this.generation&&epoch===this.familyTableEpoch&&this.canonicalFamilyOverview()){
        this.familyTable={items:[],sourceCollections:[],status:'error',error:error.message};this.notify();
      }
    }
  }
  async loadFamilyChildren(family){
    if(!this.canonicalFamilyOverview()||!this.familyTable?.items?.some(row=>row.family===family))return;
    const existing=this.familyChildren.get(family);
    if(existing?.status==='ready')return existing;
    if(existing?.status==='loading'&&existing.generation===this.generation&&existing.epoch===this.familyTableEpoch)return existing.promise;
    const generation=this.generation,epoch=this.familyTableEpoch,state={status:'loading',items:[],error:null,generation,epoch};
    this.familyChildren.set(family,state);
    const current=()=>!this.disposed&&generation===this.generation&&epoch===this.familyTableEpoch&&this.canonicalFamilyOverview();
    state.promise=(async()=>{
      try{
        const result=await this.client.call('family-children',{family});
        if(current()){const loaded={...result,status:'ready'};this.familyChildren.set(family,loaded);return loaded;}
      }catch(error){if(current())this.familyChildren.set(family,{status:'error',items:[],error:error.message});}
      finally{
        if(!current()&&this.familyChildren.get(family)===state)this.familyChildren.delete(family);
        if(current())this.notify();
      }
    })();this.notify();return state.promise;
  }
  async inspectFamilyChild(identity,{sourceCollection=null,sourceProjection=null}={}){
    if(!this.canonicalFamilyOverview()||this.status!=='ready')return;
    const row=[...this.familyChildren.values()].flatMap(value=>value.items??[]).find(value=>value.id===identity);
    if(!row)return;
    const generation=this.generation,epoch=++this.familyInspectionEpoch;
    this.item=row;this.inspection=null;this.error=null;this.resetAssignment();this.notify();
    try{
      const metadata=this.familyChildDetails.get(identity)??await this.client.call('family-child',row.workflowSelection?{id:row.id}:{family:row.family,variant:row.variant,key:row.key,...(sourceProjection?{sourceProjection}:{})});
      if(this.disposed||generation!==this.generation||epoch!==this.familyInspectionEpoch||this.item!==row||!this.canonicalFamilyOverview())return;
      if(sourceCollection&&sourceCollection.target.members.some(member=>(metadata.sources??[]).filter(source=>String(source.legacyPipelineId)===String(sourceCollection.number)&&source.provider_id===member.id&&source.sha256===member.sha256&&source.bytes===member.bytes).length!==1))throw new Error('Assigned child does not retain the exact original collection provider/hash/length membership.');
      this.familyChildDetails.set(identity,metadata);
      if(row.workflowSelection)row.settings={...row.settings,...metadata.settings,runs:row.settings.runs};
      this.inspection={metadata:row,contentVerified:false,canPrepare:false,canRegister:false,
        notice:'Pinned family child metadata only. Source references and context counts do not establish execution or scientific completion.',preview:JSON.stringify(metadata,null,2)};
      this.notify();
    }catch(error){if(!this.disposed&&generation===this.generation&&epoch===this.familyInspectionEpoch&&this.item===row&&this.canonicalFamilyOverview()){this.error=error.message;this.notify();}}
  }
  inspectFamilySource(identity){
    if(!this.familyBrowsing())return;
    const row=[...this.familyChildDetails.values()].flatMap(value=>value.sourceRows??[]).find(value=>value.id===identity);
    if(!row)return;
    this.familyInspectionEpoch++;this.item=row;this.resetAssignment();
    this.inspection={metadata:row,contentVerified:false,canPrepare:false,canRegister:false,notice:'Read-only source reference; original namespace, context and consolidation retained. No partition execution is enabled.',preview:JSON.stringify(row,null,2)};
    this.notify();
  }
  async openFamilyPipeline(identity){
    await this.inspectFamilyChild(identity,{sourceProjection:'pinned'});
    const row=[...this.familyChildren.values()].flatMap(value=>value.items??[]).find(value=>value.id===identity);
    if(!row||!this.familyChildDetails.has(identity)||!this.canonicalFamilyOverview())return;
    this.familyStateBrowser.open(row);this.expandedPipelineFamilies.add(row.family);this.item=null;this.inspection=null;this.notify();
  }
  async inspectFamilyState(identity){
    const browser=this.familyStateBrowser,detail=this.familyChildDetails.get(browser.pipeline?.id);
    const state=this.familyStateInventory.get(`${browser.pipeline?.id}:${browser.type}:${this.familyInventoryCursor}`);
    const row=(state?.items??browser.rows(detail)).find(value=>value.id===identity);
    if(!row)return;
    const generation=this.generation,epoch=++this.familyInspectionEpoch;
    this.item=row;this.inspection=null;this.error=null;this.notify();
    try{
      const result=await this.client.call('family-state',{id:identity,type:browser.type});
      if(this.disposed||generation!==this.generation||epoch!==this.familyInspectionEpoch||this.item!==row)return;
      this.inspection=result;this.notify();
    }catch(error){if(!this.disposed&&generation===this.generation&&epoch===this.familyInspectionEpoch&&this.item===row){this.error=error.message;this.item=null;this.notify();}}
  }
  async openFamilyStateType(type,{cursor=0,retry=false}={}){
    clearTimeout(this.familyInventoryTimer);
    if(this.disposed||!this.canonicalFamilyOverview())return;
    this.familyStateBrowser.select(type);this.familyInventoryCursor=cursor;this.item=null;this.inspection=null;this.error=null;
    const row=this.familyStateBrowser.pipeline;
    if(!row.workflowSelection||!this.client.familyWorkflow){this.notify();return;}
    const key=`${row.id}:${type}:${cursor}`,epoch=++this.familyInventoryEpoch,generation=this.generation;
    const previous=this.familyStateInventory.get(key);
    if(previous?.status==='ready'&&!retry){this.notify();return;}
    this.familyStateInventory.set(key,{status:'loading',items:previous?.items??[]});this.notify();
    try{
      const result=await this.client.call('family-state-items',{id:row.id,type,cursor});
      if(this.disposed||!this.canonicalFamilyOverview()||epoch!==this.familyInventoryEpoch||generation!==this.generation||this.familyStateBrowser.pipeline?.id!==row.id||this.familyStateBrowser.type!==type)return;
      this.familyStateInventory.set(key,result);
      if(result.status==='loading')this.familyInventoryTimer=setTimeout(()=>{void this.openFamilyStateType(type,{cursor,retry:true});},Math.min(10000,Math.max(1000,(result.retryAfter??2)*1000)));
      this.notify();
    }catch(error){if(!this.disposed&&epoch===this.familyInventoryEpoch&&generation===this.generation){this.familyStateInventory.set(key,{status:'error',items:[],error:error.message});this.notify();}}
  }
  backFamilyState(){
    clearTimeout(this.familyInventoryTimer);this.familyInventoryEpoch++;
    this.familyInspectionEpoch++;
    if(!this.item)this.familyStateBrowser.back();
    this.item=null;this.inspection=null;this.error=null;this.notify();
  }
  async openFamilyReplacement(number,identity){
    const target=(this.sourceCollection(number)??this.familyTable?.sourceCollections?.find(row=>String(row.legacyPipelineId)===String(number)))?.replacementFamilyChildren?.[identity];
    if(!target)return;
    if(!this.canonicalFamilyOverview()){
      if(!this.familyBrowsing())await this.navigatePipelines();
      this.expandedPipelineFamilies.add(target.family);
      await this.inspectReconciledChild(`reconciled:${identity}`);return;
    }
    const generation=this.generation,epoch=this.familyTableEpoch;
    this.expandedPipelineFamilies.add(target.family);
    const detail=await this.loadFamilyChildren(target.family);
    if(generation!==this.generation||epoch!==this.familyTableEpoch||!this.canonicalFamilyOverview())return;
    const row=detail?.items.find(row=>row.variant===target.variant&&row.key===target.key);
    if(!row||['repository','commit','path','sha256','bytes'].some(field=>row.reference[field]!==target[field])){
      this.error='Source collection target does not match current pinned child metadata. Original reference retained; refresh metadata.';this.notify();return;
    }
    await this.inspectFamilyChild(row.id,{sourceCollection:{number,target}});
  }
  async refreshStatusMetadata(){
    if(this.disposed||this.statusRegistryRefreshing||this.statusRegistryApplied===this.statusRegistryRevision||this.status!=='ready'||this.busy||this.fairnessBusy||this.runView||!this.pipelinesView||this.pipelinePicker||!this.inventory||this.canonicalFamilyOverview())return;
    this.statusRegistryRefreshing=true;
    const revision=this.statusRegistryRevision,generation=this.generation,inventory=this.inventory,scope=this.queryScope(),scopeKey=JSON.stringify(scope),number=this.pipelineFolder;
    const current=()=>!this.disposed&&revision===this.statusRegistryRevision&&generation===this.generation&&inventory===this.inventory&&scopeKey===JSON.stringify(this.queryScope())&&this.status==='ready'&&!this.busy&&!this.fairnessBusy&&!this.runView&&this.pipelinesView&&!this.pipelinePicker;
    try{
      const catalog=await this.client.call('pipelines',scope);
      if(!current())return;
      let summary;
      if(number){
        const result=await this.client.call('pipeline-artifacts',{...this.artifactFilters(),component:this.component,stage:this.stage,directoryScope:'true',assignedOnly:'true'});
        if(!current())return;
        if(String(result.pipelineSummary?.pipelineNumber)!==number)throw new Error('Pipeline status identity changed; refresh its inventory.');
        summary=result.pipelineSummary;
      }
      this.acceptCatalog(catalog,scopeKey);
      if(number)this.inventory={...inventory,pipelineSummary:summary};
      else{
        const metadata=new Map(this.periods.map(row=>['pipeline-folder:'+row.key.replace('window:pipeline-',''),row.tableMetadata]));
        const items=inventory.items.map(row=>metadata.has(row.id)?{...row,tableMetadata:metadata.get(row.id)}:row);
        if(this.sortBy)this.sortRows(items);
        this.inventory={...inventory,items};
      }
      if(this.error===this.statusRegistryError)this.error=null;
      this.statusRegistryError=null;this.statusRegistryApplied=revision;this.notify();
    }catch(error){
      if(current()){this.statusRegistryApplied=revision;this.statusRegistryError='Pipeline status metadata could not be refreshed. '+error.message;this.error=this.statusRegistryError;this.notify();}
    }finally{
      this.statusRegistryRefreshing=false;
      if(!this.disposed&&this.statusRegistryApplied!==this.statusRegistryRevision)void this.refreshStatusMetadata();
    }
  }
  async open(){
    try{this.config??=await this.client.call('config');await this.refresh();}
    catch(error){this.fail(error);}
  }
  fail(error){if(this.disposed||error?.name==='AbortError')return;this.status='error';this.error=error.message;this.busy=false;this.notify();}
  filterScope(){
    let family=this.family;
    if(this.config?.multiFamilyFilteringSupported&&family!=='all'){
      const aliases=[...new Set((Array.isArray(family)?family:[family]).flatMap(value=>familyFacetGroup(value)??[value]))];
      family=Array.isArray(family)||aliases.length>1?aliases:aliases[0];
    }
    return {runs:this.runs,family,execution:this.execution,...Object.fromEntries(['allocator','environment','attack','scale','baseCapacity','period'].filter(key=>this[key]!=='all').map(key=>[key,this[key]]))};
  }
  familyFilterHTML(){
    const values=new Set((Array.isArray(this.family)?this.family:this.family==='all'?[]:[this.family]).map(familyFacetName));
    const options=new Map(this.families.map(row=>{const key=familyFacetName(row.key);return [key,pipelineFamilyLabel(familyFacetGroup(row.key)?key:row.label??key)];}));
    for(const value of values)if(!options.has(value))options.set(value,value);
    const label=values.size===0?'All families':values.size===1?options.get([...values][0]):`${values.size} families selected`;
    return `<div class="crisp-family-control"><span id="crisp-family-label">Family</span><details class="crisp-family-filter" data-crisp-family-filter data-disclosure="family-filter"><summary aria-labelledby="crisp-family-label crisp-family-value"><span id="crisp-family-value">${esc(label)}</span></summary><div class="crisp-family-options" role="group" aria-label="Families"><label><input type="checkbox" data-crisp-field="family-option" value="all" ${values.size?'':'checked'}>All families</label>${[...options].map(([key,label])=>`<label><input type="checkbox" data-crisp-field="family-option" value="${esc(key)}" ${values.has(key)?'checked':''}>${esc(label)}</label>`).join('')}</div></details></div>`;
  }
  hasFilters(){return Object.values(this.filterScope()).some(value=>value!=='all');}
  artifactFilters(){return {...this.filterScope(),...(this.pipelinePicker?{period:'all',execution:'all'}:{})};}
  sortParams(){return ['name','family','frames','spectrum','fairness','complete','prepared','running'].includes(this.sortBy)?{sortBy:this.sortBy,sortOrder:this.sortOrder}:{};}
  sortRows(rows){
    const names=new Map(this.pipelines.filter(row=>!row.managementOnly).map(row=>[row.id,row.displayLabel??row.label]));
    const context={pipelinesView:this.pipelinesView,stage:this.stage,replayIndex:this.tableReplayIndex,displayName:row=>row.mimeType===folderType&&String(row.id).startsWith('pipeline-folder:')?'Pipeline '+(row.pipelineNumber??row.id.slice('pipeline-folder:'.length)):names.get(row.pipeline?.id)??row.label??row.name};
    return rows.sort((first,second)=>compareTableRows(first,second,this.sortBy,this.sortOrder,context));
  }
  async sortTable(key){
    if(!tableSortKeys.includes(key)||this.busy)return;
    this.sortOrder=this.sortBy===key&&this.sortOrder==='asc'?'desc':'asc';this.sortBy=key;
    this.pipelineListPage=1;
    if(this.status==='ready'&&this.inventory){this.notify();return;}
    this.inventory=null;await this.refresh();
  }
  queryScope(){return {...this.artifactFilters(),scopeComponent:this.component,scopeStage:this.stage,...(this.folder?{scopeFolder:this.folder}:{}),...(this.pipelinesView?{assignedOnly:this.pipelinePicker?'false':'true'}:{})};}
  async navigateScope(component,stage,folder=null){
    this.runView=false;this.mediationView=false;this.pauseRunHistory();
    this.pipelinesView=false;this.pipelineFolder=null;this.pipelinePicker=false;this.clearBatch();this.resetAssignment();this.scrollRevision++;this.component=component;this.stage=stage;this.folder=folder;this.artifactScope='component';this.browseFolders=!this.hasFilters();this.executionIds.clear();this.item=null;this.inspection=null;this.importOpen=false;this.file=null;this.inventory=null;await this.refresh();
  }
  async syncComposedPipeline(pipeline=this.pipelineFolder??this.runHistoryPipeline){
    if(this.composedSyncBusy)return;
    const selected=validPipelineNumber(pipeline)?Number(pipeline):null;
    this.composedSyncBusy=true;this.composedSyncNotice=selected===null?'Checking staged pipelines…':`Syncing Pipeline ${selected}…`;this.notify();
    try{
      const config=await fetch('/api/crisp/config',{cache:'no-store'});
      if(!config.ok)throw new Error('Management authorization unavailable.');
      const {requestToken}=await config.json();
      if(!requestToken)throw new Error('Management authorization unavailable.');
      const response=await fetch('/api/tae-pipelines/sync',{method:'POST',headers:{'Content-Type':'application/json','X-CRISP-Token':requestToken},body:JSON.stringify({pipelineId:selected})});
      if(!response.ok)throw new Error('Sync pending. Check UofR Drive access and retry.');
      const result=await response.json();
      const rows=Object.values(result.pipelines??{});
      const messages={synced:`Moved ${result.verified} evaluators and verified ${result.gitArtifacts} Git artifacts.${result.logsPending?' Some logs remain in Git.':''}`,batch:`${rows.filter(row=>row.status==='synced').length} pipelines synced; ${rows.filter(row=>row.status==='pending').length} pending.`,busy:'A sync is already running. Retry when it finishes.','nothing-staged':'No evaluator files are staged.','not-staged':'This pipeline does not use shared staging.'};
      this.composedSyncNotice=messages[result.status]??'No sync result was verified.';
      if(result.status==='synced'||rows.some(row=>row.status==='synced')){this.catalogScope=null;await this.refresh();}
    }catch(error){this.composedSyncNotice=error.message;}
    finally{this.composedSyncBusy=false;this.notify();}
  }
  async navigatePipelines(number=null,{picker=false}={}){
    if(number!==null&&!validPipelineNumber(number))return;
    this.runView=false;this.mediationView=false;this.pauseRunHistory();this.familyStateBrowser.clear();
    this.clearBatch();this.resetAssignment();this.scrollRevision++;this.pipelinesView=true;this.component='all';this.stage='all';this.folder=null;this.artifactScope='component';this.browseFolders=false;
    this.pipelineFolder=number===null?null:String(number);this.pipelinePicker=picker&&number!==null;
    this.period=this.pipelineFolder?'window:pipeline-'+this.pipelineFolder:'all';
    this.execution='all';this.catalogScope=null;this.executionIds.clear();this.item=null;this.inspection=null;this.importOpen=false;this.file=null;this.inventory=null;this.resumeRunHistory();await this.refresh();
  }
  acceptCatalog(catalog,scopeKey,gitCatalog=null){
    const sourceCollections=catalog.sourceCollections??[],sourceAssignments=new Map(),reconciledChildren=new Map();
    const previous=this.reconciledChildIndex;
    for(const collection of sourceCollections)for(const target of Object.values(collection.replacementFamilyChildren))for(const member of target.members){
      const identity=JSON.stringify([String(collection.legacyPipelineId),member.id,member.sha256,member.bytes]);
      const targets=sourceAssignments.get(identity)??[];targets.push(target);sourceAssignments.set(identity,targets);
      const childId=`reconciled:${target.family}/${target.variant}/${target.key}`;
      let child=reconciledChildren.get(childId);
      if(!child){child={id:childId,kind:'reconciled-family-child',family:target.family,variant:target.variant,key:target.key,name:target.key,reference:target,members:[]};reconciledChildren.set(childId,child);}
      if(['repository','commit','path','sha256','bytes'].some(field=>child.reference[field]!==target[field]))throw new Error('Conflicting assigned family child revisions.');
      child.members.push({...member,collection:collection.legacyPipelineId});
    }
    if(gitCatalog)this.tableReplayIndex=catalogReplayIndex(gitCatalog);
    this.pipelines=catalog.items??[];this.families=catalog.families??[];this.pipelineDiscovery=catalog.discovery;
    this.retiredPipelineReferences=catalog.retiredPipelineReferences??{};
    this.sourceCollections=sourceCollections;this.sourceCollectionErrors=catalog.sourceCollectionErrors??[];
    this.sourceCollectionIndex=new Map(sourceCollections.map(row=>[String(row.legacyPipelineId),row]));
    this.sourceAssignmentIndex=sourceAssignments;this.reconciledChildIndex=reconciledChildren;
    for(const [identity,child] of this.reconciledChildIndex){
      const prior=previous.get(identity);
      if(prior&&JSON.stringify([prior.reference,prior.members])===JSON.stringify([child.reference,child.members]))this.reconciledChildIndex.set(identity,prior);
      else this.familyChildDetails.delete(identity);
    }
    for(const identity of previous.keys())if(!this.reconciledChildIndex.has(identity))this.familyChildDetails.delete(identity);
    this.sourceCollectionBlockedNumbers=new Set([...this.sourceCollectionIndex.keys(),...this.sourceCollectionErrors.map(row=>String(row.pipelineNumber))]);
    this.periods=parentPeriodOptions(catalog);this.executionOptions=catalog.executionOptions??this.pipelines;this.facets=catalog.facets??{};
    this.windowInventory=catalog.windowInventory??null;this.hierarchyReference=catalog.hierarchyReference??null;this.collection=catalog.collection??[];
    this.executionIds=new Set([...this.executionIds].filter(id=>this.pipelines.some(row=>row.id===id)));this.catalogScope=scopeKey;
  }
  resetAssignment(){this.assignmentEpoch++;this.assignmentNumber='';this.assignmentState='idle';this.assignmentError=null;}
  evaluatorBinding(item,binding=item?.evaluatorAssignment){
    if(!item||item.mimeType===folderType||!binding||binding.component!=='framework_state'||binding.component!==(item.component??this.component)||binding.artifactId!==item.id||typeof binding.evaluatorId!=='string'||!binding.evaluatorId.trim())return null;
    if(binding.assignmentStatus==='ASSIGNED'&&typeof binding.pipelineNumber==='string'&&validPipelineNumber(binding.pipelineNumber))return binding;
    return binding.assignmentStatus==='UNASSIGNED'&&binding.pipelineNumber===null?binding:null;
  }
  assignmentBinding(){return this.evaluatorBinding(this.item,this.inspection?.evaluatorAssignment);}
  batchKey(binding){return JSON.stringify([binding.component,binding.artifactId]);}
  invalidateBatch(){this.batchRevision++;this.batchState='idle';this.batchError=null;this.batchNotice=null;}
  clearBatch(){this.batchSelection.clear();this.invalidateBatch();}
  invalidatePreparationReadiness(){
    this.generation++;this.preparationChecks.clear();this.fairnessPlans.clear();this.eligibleFairnessPlans.clear();this.catalogScope=null;
    if(this.inventory?.pipelineSummary)this.inventory.pipelineSummary={...this.inventory.pipelineSummary,
      canPrepare:false,preparationBlockers:['Pipeline assignments changed or are being saved; refresh inventory to establish preparation readiness.']};
  }
  updateVerifiedBindings(items,number){
    this.invalidatePreparationReadiness();
    const selected=new Set(items.map(item=>JSON.stringify([item.component,item.id]))),value=number===null?null:Number(number),updated=binding=>({...binding,pipelineNumber:number===null?null:String(number),assignmentStatus:number===null?'UNASSIGNED':'ASSIGNED'});
    for(const row of this.inventory?.items??[]){
      const binding=this.evaluatorBinding(row);if(selected.has(JSON.stringify([row.component??this.component,row.id]))){row.pipeline_no=value;if(binding)row.evaluatorAssignment=updated(binding);}
      if(Array.isArray(row.pipelineMemberships)){
        row.pipelineMemberships=row.pipelineMemberships.map(parent=>selected.has(JSON.stringify([parent.component,parent.id]))?{...parent,pipeline_no:value}:parent);
        row.pipelineNumbers=[...new Set(row.pipelineMemberships.map(parent=>parent.pipeline_no).filter(value=>value!=null&&validPipelineNumber(value)).map(String))].sort((a,b)=>Number(a)-Number(b));
      }
    }
    for(const [key,binding]of this.batchSelection)if(selected.has(key))this.batchSelection.set(key,updated(binding));
  }
  async refreshCachedCatalog(){
    const scope=this.queryScope(),scopeKey=JSON.stringify(scope);this.catalogScope=null;
    const catalog=await this.client.call('pipelines',scope);
    if(!this.disposed&&scopeKey===JSON.stringify(this.queryScope()))this.acceptCatalog(catalog,scopeKey);
  }
  async refreshSavedPipelines(isCurrent){
    await this.refreshCachedCatalog();
    if(this.disposed||!this.pipelinesView||!isCurrent())return;
    if(!this.pipelineFolder&&this.period!=='all'&&!this.periods.some(row=>row.key===this.period)){this.period='all';this.execution='all';this.catalogScope=null;}
    await this.refresh();
  }
  async assignBatch({remove=false}={}){
    if(this.disposed||this.busy||this.status!=='ready')return;
    const selection=[...this.batchSelection.values()].map(binding=>({...binding})),revision=this.batchRevision,number=remove?null:this.pipelinePicker?this.pipelineFolder:String(this.batchNumber).trim();
    if(!selection.length||!remove&&!validPipelineNumber(number)||selection.length>1000){this.batchState='error';this.batchError='Select items and enter a pipeline number.';this.notify();return;}
    const items=selection.map(binding=>({component:binding.component,id:binding.artifactId}));
    this.invalidatePreparationReadiness();
    this.busy=true;this.batchState='saving';this.batchError=null;this.batchNotice=null;this.notify();
    try{
      const expected=number===null?null:Number(number),result=await this.client.call('assign-pipeline',{}, {items,pipelineNumber:expected});
      if(this.disposed)return;
      if(result.status!=='saved'||result.pipeline_no!==expected)throw new Error('Pipeline assignment could not be saved.');
      this.updateVerifiedBindings(items,number);
      if(this.batchRevision===revision){this.batchState='saved';this.batchNotice=number===null?'Assignment removed for '+items.length+' items.':'Pipeline '+number+' saved for '+items.length+' items.';}
      if(number!==null)this.rememberPipeline(number);
      if(this.pipelinesView&&this.batchRevision===revision){
        this.batchSelection.clear();this.batchRevision++;
        if(this.item&&items.some(row=>row.id===this.item.id&&row.component===(this.item.component??this.component))){
          this.item.pipeline_no=expected;this.inspection={...this.inspection,evaluatorAssignment:{...this.assignmentBinding(),pipelineNumber:number,assignmentStatus:number===null?'UNASSIGNED':'ASSIGNED'}};
        }
        if(this.pipelinePicker){this.pipelinePicker=false;this.catalogScope=null;}
        if(this.item&&this.pipelineFolder&&String(expected)!==this.pipelineFolder){this.item=null;this.inspection=null;this.resetAssignment();}
        const savedRevision=this.batchRevision;
        try{
          await this.refreshSavedPipelines(()=>this.batchRevision===savedRevision);
        }catch(error){if(!this.disposed&&this.pipelinesView&&this.batchRevision===savedRevision)this.batchError='Assignment saved; refreshed list unavailable: '+error.message;}
      }
    }catch(error){if(!this.disposed&&this.batchRevision===revision){this.batchState='error';this.batchError=error.message;}}
    finally{if(!this.disposed){this.busy=false;this.notify();}}
  }
  rememberPipeline(number){
    const key='window:pipeline-'+number;
    if(!this.periods.some(row=>row.key===key))this.periods.push({key,label:'Pipeline '+number});
    this.periods.sort((a,b)=>Number(a.key.replace('window:pipeline-',''))-Number(b.key.replace('window:pipeline-','')));
    this.catalogScope=null;
  }
  async changeInventoryPage(direction){
    if(this.status!=='ready'||this.busy)return;
    if(this.pipelinesView&&!this.pipelineFolder){
      if(direction!==1&&direction!==-1)return;
      const pages=Math.max(1,Math.ceil((this.canonicalFamilyOverview()?this.canonicalFamilyRows():this.config?.familyPipelineGroupingSupported?this.numberedFamilyGroups(this.rows()):this.rows()).length/10)),target=Math.min(pages,Math.max(1,this.pipelineListPage+direction));
      if(target!==this.pipelineListPage){this.pipelineListPage=target;this.notify();}
      return;
    }
    const target=this.inventoryPage+direction;
    if(target<1||direction!==1&&direction!==-1)return;
    const cursor=direction===1?this.inventory?.nextPage:this.inventoryCursors[target-1];
    if(direction===1&&!cursor||direction===-1&&cursor===undefined)return;
    const generation=this.generation+1;
    await this.refresh({cursor,pageNumber:target});
    if(this.generation===generation&&this.status==='error'&&this.inventory){this.status='ready';this.notify();}
  }
  async updateFamilyNames(){
    if(this.familyUpdateRequest||this.busy||this.status==='loading')return;
    const request=Symbol('family-update'),generation=this.generation+1;
    this.familyUpdateRequest=request;this.familyUpdateNotice='';
    try{
      await this.refresh({metadataRefresh:true,cursor:this.inventoryCursors[this.inventoryPage-1],pageNumber:this.inventoryPage});
      if(!this.disposed&&this.generation===generation&&this.status==='ready')
        this.familyUpdateNotice='Family names updated from recorded DataLoader metadata. Unidentified families remain unassigned; raw files and pipeline assignments are unchanged.';
    }finally{
      if(this.familyUpdateRequest===request){this.familyUpdateRequest=null;this.notify();}
    }
  }
  async refresh({append=false,fresh=false,metadataRefresh=false,cursor=undefined,pageNumber=1,failureOwner='preparation'}={}){
    if(this.assignmentState==='saving'||this.batchState==='saving')return;
    this.fairnessPlans.clear();
    this.eligibleFairnessPlans.clear();
    if(fresh||metadataRefresh)this.preparationChecks.clear();
    if(fresh){this.clearBatch();this.scrollRevision++;}
    const generation=++this.generation;this.status='loading';this.error=null;this.notify();
    try{
      const scope=this.queryScope();
      const scopeKey=JSON.stringify(scope);
      if(this.canonicalFamilyOverview()){
        this.preparationChecks.clear();
        this.inventory={items:[],breadcrumbs:[{id:'pipelines',name:'Pipelines'}]};
        this.inventoryPage=1;this.inventoryCursors=[null];
        this.status='ready';this.notify();
        await this.loadFamilyTable({refresh:fresh||metadataRefresh});return;
      }
      const browsingComposedFolders=this.client===this.composedClient&&this.browseFolders&&!this.pipelinesView;
      if(browsingComposedFolders&&(fresh||metadataRefresh))this.composedClient.refresh();
      if(!browsingComposedFolders&&(fresh||metadataRefresh||this.catalogScope!==scopeKey)){
        const catalog=await this.client.call('pipelines',{...scope,...(fresh||metadataRefresh?{refresh:'true'}:{})});
        const gitCatalog=typeof this.client.catalog==='function'?await this.client.catalog():null;
        if(this.disposed||generation!==this.generation)return;
        this.acceptCatalog(catalog,scopeKey,gitCatalog);
      }
      if(this.pipelinesView&&!this.pipelineFolder){
        this.preparationChecks.clear();
        const items=this.periods.map(row=>({id:'pipeline-folder:'+row.key.replace('window:pipeline-',''),
          name:row.label,mimeType:folderType,path:'Pipelines/'+row.label,pipelineNumber:row.key.replace('window:pipeline-',''),tableMetadata:row.tableMetadata}));
        if(this.sortBy)this.sortRows(items);
        this.inventory={items,breadcrumbs:[{id:'pipelines',name:'Pipelines'}]};
        this.inventoryPage=1;this.inventoryCursors=[null];
        this.status='ready';this.notify();
        if(this.disposed||generation!==this.generation||!this.pipelinesView||this.pipelineFolder!==null)return;
        if(this.canonicalFamilyOverview()){await this.loadFamilyTable({refresh:fresh||metadataRefresh});return;}
        const checks=await Promise.all(items.filter(row=>!this.sourceCollectionDispatchBlocked(row.pipelineNumber)&&preparationComplete(row.tableMetadata)===true&&preparationFairness(row.tableMetadata)===true).map(async row=>{
          const number=row.pipelineNumber;
          try{
            const result=await this.client.call('pipeline-artifacts',{component:'all',stage:'all',runs:'all',family:'all',execution:'all',period:'window:pipeline-'+number,directoryScope:'true',assignedOnly:'true'});
            const summary=result.pipelineSummary;
            if(String(summary?.pipelineNumber)!==number)throw new Error('Pipeline readiness identity changed; refresh its inventory.');
            const blockers=[...(summary.preparationBlockers??[])];
            const modeScoped=summary.preparationScope?.basis===modeMembershipBasis;
            const missing=modeScoped?summary.missingPreparationFairnessEvaluators??[]:summary.missingFairnessEvaluators??[];
            const evaluatorFiles=modeScoped?summary.preparationScope.eligibleEvaluatorFiles:summary.evaluatorFiles;
            if(missing.length)blockers.push(missing.length+' of '+evaluatorFiles+(modeScoped?' eligible':'')+' evaluators lack linked fairness evidence.');
            const ready=summary.canPrepare===true&&(summary.preparationComplete??summary.flags?.complete)===true&&!blockers.length;
            if(!ready&&!blockers.length)blockers.push('Pipeline preparation readiness is not established.');
            return[number,{ready,blockers,missingFairness:missing.length,evaluatorFiles,modeScoped}];
          }catch(error){return[number,{ready:false,blockers:[error.message]}];}
        }));
        if(this.disposed||generation!==this.generation||!this.pipelinesView||this.pipelineFolder!==null)return;
        this.preparationChecks=new Map(checks);
        this.notify();
        if(this.disposed||generation!==this.generation||!this.pipelinesView||this.pipelineFolder!==null)return;
        if(this.sortBy)this.sortRows(this.inventory.items);
        await this.loadFairnessPlans(items.map(row=>row.pipelineNumber),generation);
        if(this.disposed||generation!==this.generation)return;
        this.status='ready';this.notify();return;
      }
      if(this.stage==='prepared'&&!append){
        const result=await this.client.call('prepared');
        if(this.disposed||generation!==this.generation)return;
        this.prepared=result.items;this.discovery=result.discovery;
      }
      const params={component:this.component,stage:this.stage,...this.sortParams(),...(!this.browseFolders?{...this.artifactFilters(),directoryScope:'true'}:{})};if(this.folder)params.folder=this.folder;
      if(this.pipelinesView)params.assignedOnly=this.pipelinePicker?'false':'true';
      if(this.browseFolders&&this.directoryOrder!=='newest')params.directoryOrder=this.directoryOrder;
      if(!this.showEvaluators||!this.showRunners)params.sourceTypes=this.showEvaluators?'evaluators':this.showRunners?'runners':'neither';
      if(this.pipelinePicker)params.sourceTypes='evaluators';
      if(this.showRegistry)params.includeRegistry='true';
      if(append&&this.inventory?.nextPage)params.page=this.inventory.nextPage;
      if(cursor!==undefined&&cursor!==null)params.page=cursor;
      const result=await this.client.call(this.browseFolders?'inventory':'pipeline-artifacts',params);
      if(this.disposed||generation!==this.generation)return;
      this.inventory=append?{...result,items:[...this.inventory.items,...result.items]}:result;
      if(!append){
        this.inventoryPage=pageNumber;
        if(pageNumber===1)this.inventoryCursors=[null];
        else this.inventoryCursors[pageNumber-1]=cursor;
      }
      if(this.pipelinesView&&this.pipelineFolder&&!this.pipelinePicker)
        await this.loadFairnessPlans([this.pipelineFolder],generation);
      if(this.disposed||generation!==this.generation)return;
      this.status='ready';this.notify();
    }catch(error){if(generation===this.generation){
      if(failureOwner==='fairness'&&!this.disposed){this.status='error';this.fairnessError=error.message;this.notify();}
      else this.fail(error);
    }}
  }
  async browse(identity){
    if(identity==='composed_datalake')return this.navigateScope('all','all');
    if(identity==='pipelines')return this.navigatePipelines();
    if(typeof identity==='string'&&identity.startsWith('pipeline-folder:'))return this.navigatePipelines(identity.slice(16));
    if(typeof identity==='string'&&identity.startsWith('component:'))return this.navigateScope(identity.slice(10),'all');
    if(typeof identity==='string'&&identity.startsWith('dictionary:')){const [,component,branch,...path]=identity.split(':');const stage=['raw','prepared'].includes(branch)?branch:this.stage;return this.navigateScope(component,stage,path.length||branch!==stage?identity:null);}
    return this.navigateScope(this.component,this.stage,identity||null);
  }
  rows(){const rows=(this.inventory?.items??[]).map(row=>{
    const registered=this.stage==='prepared'&&this.prepared.find(item=>item.id===row.id);
    return registered?{...row,...registered}:row;
  }).filter(row=>!this.pipelinesView||this.pipelinePicker||!this.sourceCollection(this.pipelineFolder)||!this.sourceAssignmentIndex.has(JSON.stringify([String(this.pipelineFolder),row.id,row.sha256Checksum,row.size])));return this.sortBy?this.sortRows(rows):rows;}
  async assignPipeline(){
    if(this.disposed||this.busy||this.status!=='ready'||this.pipelinePicker)return;
    const binding=this.assignmentBinding(),item=this.item,epoch=this.assignmentEpoch,number=String(this.assignmentNumber).trim();
    if(!binding||!validPipelineNumber(number)){this.assignmentError='Select an evaluator item and enter a pipeline number.';this.assignmentState='error';this.notify();return;}
    const items=[{component:binding.component,id:binding.artifactId}];
    this.invalidatePreparationReadiness();
    this.busy=true;this.assignmentState='saving';this.assignmentError=null;this.notify();
    try{
      const result=await this.client.call('assign-pipeline',{}, {items,pipelineNumber:Number(number)});
      if(this.disposed)return;
      if(result.status!=='saved'||result.pipeline_no!==Number(number))throw new Error('Pipeline number could not be saved.');
      this.updateVerifiedBindings(items,number);this.rememberPipeline(number);
      if(this.item===item&&this.assignmentEpoch===epoch){
        this.item.pipeline_no=Number(number);this.inspection={...this.inspection,evaluatorAssignment:{...binding,pipelineNumber:number,assignmentStatus:'ASSIGNED'}};this.assignmentState='saved';this.notice='Pipeline '+number+' saved.';
        if(this.pipelinesView&&this.pipelineFolder&&number!==this.pipelineFolder){this.item=null;this.inspection=null;this.assignmentNumber='';}
        if(this.pipelinesView)try{await this.refreshSavedPipelines(()=>(!this.item||this.item===item)&&this.assignmentEpoch===epoch);}
        catch(error){if(this.item===item&&this.assignmentEpoch===epoch)this.assignmentError='Assignment saved; refreshed list unavailable: '+error.message;}
      }
    }catch(error){if(!this.disposed&&this.item===item&&this.assignmentEpoch===epoch){this.assignmentState='error';this.assignmentError=error.message;}}
    finally{if(!this.disposed){this.busy=false;this.notify();}}
  }
  async prepareSelection(){
    if(this.busy||this.status!=='ready')return;
    const executionIds=this.pipelines.filter(row=>!row.managementOnly&&this.executionIds.has(row.id)).map(row=>row.id);
    if(!executionIds.length)return;
    this.busy=true;this.error=null;this.notice=null;this.job={state:'resolving-selection',analysisReady:false,notice:'Checking the selected exact pipeline definitions and artifact versions before preparation. This may take a few minutes; raw originals remain unchanged.'};this.notify();
    try{const result=await this.client.call('prepare-selection',{}, {executionIds,replace:true,...(this.period!=='all'?{period:this.period}:{})});
      if(this.disposed)return;this.job=result;void this.poll(result.id);
    }catch(error){if(this.disposed)return;this.job={state:'request-unavailable',analysisReady:false,notice:'Selection request status is unavailable. Review the reported error before retrying.'};this.fail(error);}
  }
  async inspect(identity){
    if(this.disposed||this.status!=='ready')return;
    const targets=[...(this.inventory?.pipelineSummary?.preparedTargets??[]),...this.rows().flatMap(row=>row.tableMetadata?.preparedTargets??[])];
    const target=targets.find(row=>row.receipt?.provider_id===identity),ref=target?.receipt;
    const prepared=(this.inventory?.pipelineSummary?.preparedReferences??[]).find(row=>row.artifact?.id===identity)?.artifact;
    const item=this.rows().find(row=>row.id===identity)??prepared??(ref?{id:ref.provider_id,component:ref.component??'framework_state',name:ref.original_filename,mimeType:'application/json',size:ref.byte_length,path:ref.path,status:'verified'}:null);if(!item)return;
    if(item.mimeType===folderType)return this.browse(item.id);
    this.resetAssignment();const generation=++this.generation;this.item={...item,component:item.component??this.component};this.inspection=null;this.error=null;this.notify();
    try{
      const result=this.stage==='prepared'&&item.status==='verified'?{metadata:item,contentVerified:true,
        documentSchema:'prepared-pipeline-dataset/v1',notice:'Verified registered prepared revision. Analysis settings are unchanged.',
        preview:JSON.stringify(item,null,2)}:await this.client.call('inspect',{component:item.component??this.component,id:identity});
      if(this.disposed||generation!==this.generation)return;this.inspection=result;if(result.contentVerified)item.contentVerified=true;this.assignmentNumber=this.assignmentBinding()?.pipelineNumber??'';this.notify();
    }catch(error){if(generation===this.generation)this.fail(error);}
  }
  async inspectPipelineSource(identity){
    if(this.disposed||this.status!=='ready')return;
    const row=this.pipelines.find(item=>item.id===identity),source=row?.sourceRef;
    if(!source?.component||!source.provider_id)return;
    this.resetAssignment();const generation=++this.generation;this.item={id:source.provider_id,name:source.original_filename,component:source.component};
    this.inspection=null;this.error=null;this.notify();
    try{
      const result=await this.client.call('inspect',{component:source.component,id:source.provider_id});
      if(this.disposed||generation!==this.generation)return;
      const meta=result.metadata??{};
      if(meta.id!==source.provider_id||meta.name!==source.original_filename||String(meta.version)!==String(source.storage_version)||meta.sha256Checksum!==source.content_sha256||Number(meta.size)!==source.byte_length)throw new Error('Source evidence changed after this catalogue revision. Refresh before inspecting it.');
      this.inspection={...result,canPrepare:false,canRegister:false};this.assignmentNumber=this.assignmentBinding()?.pipelineNumber??'';this.notify();
    }catch(error){if(generation===this.generation)this.fail(error);}
  }
  async manage(action){
    if(this.busy||!this.item)return;
    const allowed=action==='prepare'?this.inspection?.canPrepare:this.inspection?.canRegister;
    if(!allowed)return;
    this.busy=true;this.error=null;this.notice=null;this.job=null;this.notify();
    try{
      const result=await this.client.call(action,{}, {component:this.item.component??this.component,id:this.item.id});
      if(this.disposed)return;
      if(action==='prepare'){this.job=result;void this.poll(result.id);}
      else{this.notice=result.status==='already-registered'?'This exact pipeline revision is already registered.':'Prepared pipeline validated and added to the analysis catalogue.';this.onCatalogChange();this.busy=false;this.notify();}
    }catch(error){this.fail(error);}
  }
  async prepareNumberedPipeline(value=this.pipelineFolder){
    const number=String(value??''),root=this.pipelineFolder===null;
    if(this.sourceCollectionDispatchBlocked(number))return;
    if(this.disposed||this.busy||this.status!=='ready'||!this.pipelinesView||this.pipelinePicker||!validPipelineNumber(number))return;
    const row=root?this.rows().find(item=>item.id==='pipeline-folder:'+number):null;
    if(root?preparationComplete(row?.tableMetadata)!==true||preparationFairness(row?.tableMetadata)!==true||this.preparationChecks.get(number)?.ready!==true:
      number!==String(this.pipelineFolder)||this.inventory?.pipelineSummary?.canPrepare!==true)return;
    this.busy=true;this.error=null;this.notice=null;
    this.job={state:'queued',analysisReady:false,notice:'Preparing Pipeline '+number+' from its qualified preparation scope; queued references remain assigned.'};this.notify();
    try{
      const result=await this.client.call('prepare-numbered-pipeline',{}, {pipelineNumber:number,replace:true});
      if(this.disposed)return;this.job=result;void this.poll(result.id);
    }catch(error){if(!this.disposed)this.fail(error);}
  }
  async openWorkflowShell(){
    if(this.disposed)return;
    this.mediationView=false;
    this.runView=true;this.runOpen=true;this.navigationExpanded.runner=true;
    this.pauseRunHistory();this.runCatalogState='loading';this.runCatalogError=null;
    this.workflowView.index=null;this.workflowView.indexError=null;this.workflowView.indexState=typeof this.client.workflowIndex==='function'?'loading':'idle';
    this.workflowView.detail=null;this.workflowView.detailError=null;this.workflowView.detailState='idle';this.workflowView.detailGeneration++;
    const epoch=++this.runConfigEpoch;this.workflowCatalogRefreshAt=Date.now()+60000;this.notify();this.resumeRunHistory();
    if(typeof this.client.workflowCatalog==='function'){
      await this.refreshWorkflowCatalog({refresh:false});return;
    }
    if(typeof this.client.workflowIndex==='function'){
      this.runPeriods=[];
      try{
        const registry=await this.client.workflowIndex();
        if(this.disposed||epoch!==this.runConfigEpoch)return;
        this.workflowView.index=registry;this.workflowView.indexState='ready';
        this.runPeriods=Object.entries(registry.pipelines).sort(([,first],[,second])=>first.pipelineNumber-second.pipelineNumber).map(([label,entry])=>({key:'window:pipeline-'+entry.pipelineNumber,label}));
        this.runCatalogState='ready';
      }catch(error){
        if(this.disposed||epoch!==this.runConfigEpoch)return;
        this.runPeriods=[];this.runCatalogState='error';this.runCatalogError=error.message;
        this.workflowView.indexState='error';this.workflowView.indexError=error.message;
      }
      this.notify();return;
    }
    const names=(async()=>{
      try{
        const catalog=typeof this.client.pipelineNames==='function'?await this.client.pipelineNames():await this.client.call('pipelines',{runs:'all',family:'all',execution:'all',period:'all'});
        if(this.disposed||epoch!==this.runConfigEpoch)return;
        this.runPeriods=parentPeriodOptions(catalog);this.runCatalogState='ready';
      }catch(error){if(!this.disposed&&epoch===this.runConfigEpoch){this.runPeriods=[];this.runCatalogState='error';this.runCatalogError=error.message;}}
      if(!this.disposed&&epoch===this.runConfigEpoch)this.notify();
    })();
    await names;
  }
  async refreshWorkflowCatalog({refresh=true}={}){
    if(this.disposed||!this.runView||!this.runOpen||this.workflowCatalogBusy||typeof this.client.workflowCatalog!=='function')return;
    const epoch=++this.runConfigEpoch;this.workflowCatalogBusy=true;this.workflowCatalogRefreshAt=Date.now()+60000;
    try{
      const registry=await this.client.workflowCatalog({refresh});
      if(this.disposed||!this.runView||epoch!==this.runConfigEpoch)return;
      this.workflowView.index=registry;this.workflowView.indexState='ready';this.workflowView.indexError=null;
      this.runPeriods=Object.entries(registry.pipelines).sort(([,first],[,second])=>first.pipelineNumber-second.pipelineNumber).map(([label,entry])=>({key:'window:pipeline-'+entry.pipelineNumber,label}));
      this.runCatalogState='ready';this.runCatalogError=null;
      if(this.workflowView.route.number)void this.openWorkflowDetail();
    }catch(error){
      if(this.disposed||!this.runView||epoch!==this.runConfigEpoch)return;
      if(!this.workflowView.index)this.runPeriods=[];
      this.runCatalogState=this.workflowView.index?'ready':'error';this.runCatalogError=error.message;
      this.workflowView.indexState=this.workflowView.index?'ready':'error';this.workflowView.indexError=error.message;
    }finally{
      this.workflowCatalogBusy=false;this.workflowCatalogRefreshAt=Date.now()+60000;
      if(!this.disposed&&this.runView&&epoch===this.runConfigEpoch)this.notify();
    }
  }
  async openWorkflowDetail(){
    if(this.disposed)return;
    const view=this.workflowView,number=view.route.number,epoch=++view.detailGeneration;
    view.detail=null;view.detailError=null;view.detailState='idle';
    const entry=view.index?.pipelines?.[`Pipeline ${number}`]??view.index?.archivedPipelines?.[`Pipeline ${number}`];
    if(!number||!entry?.latest||entry.stageStatus==null&&entry.detailSchema!=='pipeline-workflow-version/v2'||typeof this.client.workflowDetail!=='function')return;
    view.detailState='loading';this.notify();
    try{
      const detail=await this.client.workflowDetail(number);
      if(this.disposed||!this.runView||epoch!==view.detailGeneration||view.route.number!==number)return;
      view.detail=detail;view.detailState='ready';
    }catch(error){if(!this.disposed&&this.runView&&epoch===view.detailGeneration&&view.route.number===number){view.detailState='error';view.detailError=error.message;}}
    if(!this.disposed&&this.runView&&epoch===view.detailGeneration&&view.route.number===number)this.notify();
  }
  mediationRoute(hash){return mediationRoute(hash);}
  async openMediation(){
    if(this.disposed)return;
    this.runView=true;this.runOpen=true;this.mediationView=true;
    this.workflowView.navigate('#crisp/run');this.pauseRunHistory();this.pauseTAEMonitor();
    this.mediation.setCatalog(projectTableObservation(this.runTable?.catalog,this.tableObservation));
    await this.mediation.refresh();
    if(!this.disposed&&this.mediationView)this.notify();
  }
  workflowPanelHTML(){
    const executionStatuses=this.pipelineExecutionStatuses();
    for(const row of this.runPeriods){const number=row.key.replace('window:pipeline-','');executionStatuses[number]??=this.executionTracker.get(number);}
    const activeNumbers=new Set(this.runPeriods.map(row=>row.key.replace('window:pipeline-','')));
    const outsideJobs=(this.runHistory?.jobs??[]).filter(job=>!activeNumbers.has(String(job.pipelineNumber))&&['queued','running'].includes(job.state));
    const number=this.workflowView.route.number,catalog=projectTableObservation(this.runTable?.catalog,this.tableObservation);
    if(catalog?.capturedAt)return this.workflowView.render(this.runTable.periods??[],{
      state:this.runTable.state,error:this.runTable.error,tableCatalog:catalog,executionStatuses:catalog.executionStatuses
    });
    const indexed=number&&catalog?.pipelines?.[`Pipeline ${number}`];
    const snapshot=this.taeMonitor?.snapshot;
    const exact=snapshot?.document.pipeline===`Pipeline_${number}`&&!this.taeMonitor.stale;
    const localRuntime=this.runtimeStoppedStatuses?.[number];
    const scheduled=catalog?.executionStatuses?.[number];
    if(indexed&&localRuntime){
      executionStatuses[number]=localRuntime;
    }else if(indexed&&scheduled!==this.runTable.catalog.executionStatuses?.[number]&&!snapshot?.savedExecution){
      executionStatuses[number]=scheduled;
    }else if(exact&&snapshot.source==='git'&&snapshot.runtime?.heartbeatKey){
      const labels={running:['running','Running'],stale:['warning','Heartbeat stale'],stopped:['warning','Stopped'],done:['idle','Done']};
      const reported=labels[snapshot.runtimeState];
      const saved=catalog?.executionStatuses?.[number];
      if(reported)executionStatuses[number]=(snapshot.runtimeState==='stale'&&
        (unverifiedCohortStatus(snapshot.runtime.reporting,saved)||(saved?.label==='Done'&&saved)))||
        {state:reported[0],label:reported[1],notice:'Runner status published to TAE_Workflow in Git.'};
    }else if(indexed){
      const saved=catalog.executionStatuses?.[number];
      if(exact&&snapshot.source==='live'&&snapshot.runtimeState==='active')
        executionStatuses[number]={state:'running',label:'Running',notice:'Matched local TAE workflow process.'};
      else if(exact&&snapshot.runtimeState==='stopped')
        executionStatuses[number]={state:'warning',label:'Stopped'};
      else executionStatuses[number]=saved;
    }
    const table=!number?this.runTable:null;
    const tableView=table?projectSavedExecutionTable(catalog,catalog?.executionStatuses,snapshot):null;
    const tableStatuses=tableView?{...tableView.executionStatuses,...this.runtimeStoppedStatuses}:null;
    return this.workflowView.render(table?table.periods??[]:indexed?this.runTable.periods:this.runPeriods,table
      ?{state:table.state,error:table.error,executionStatuses:tableStatuses,tableCatalog:tableView.catalog??{},tableActions:{...table,heartbeatNotice:this.runtimeHeartbeatNotice}}
      :{state:this.runCatalogState,error:this.runCatalogError,executionStatuses,tableCatalog:indexed?catalog:null})+
      (outsideJobs.length?`<p role="status">${outsideJobs.length} queued/running job observations are outside the active catalog. They remain in the execution history; archived observations are not proof of liveness.</p>`:'')+
      (typeof this.client.workflowCatalog==='function'?`<details data-disclosure="workflow-job-history"${this.runTable||this.runHistoryLinked||this.runHistoryPipeline!=='all'?' open':''}><summary>All execution job receipts · active and archived pipelines</summary>${this.runHistoryHTML()}${this.runHistorySelection&&this.selectedRunMonitor()?`<p>Job ${esc(this.selectedRunMonitor().id)} · ${this.selectedRunMonitor().live?'Service observation':'Last recorded'} ${esc(this.selectedRunMonitor().state)}</p>${pipelineJobStepsHTML(this.selectedRunMonitor())}<details><summary>Original job receipt</summary><pre tabindex="0" aria-label="Pipeline run evidence">${esc(JSON.stringify(this.selectedRunMonitor(),null,2))}</pre></details>`:''}</details>`:'')+
      (this.workflowView.route.number===Number(this.fairnessJob?.pipelineNumber)?this.fairnessJobHTML():'');
  }
  pipelineExecutionStatuses(){
    return this.executionTracker.update(this.runHistory,{enabled:this.config?.pipelineRunMonitoringSupported===true,stale:this.runHistoryStale,error:this.runHistoryError,
      observations:[{job:this.fairnessJob,error:this.fairnessError},{job:this.runJob,error:this.runError},{job:this.job,error:this.error}]});
  }
  async syncRunMonitoring(){
    if(this.disposed)return;
    try{this.config??=await this.client.call('config');}
    catch(error){this.runHistoryError=error.message;this.runHistoryStale=true;this.notify();return;}
    this.resumeRunHistory();
  }
  monitoringVisible(){return !this.disposed&&(this.runView&&this.runOpen||this.pipelinesView&&!this.pipelinePicker);}
  async openRun(){
    if(this.disposed)return;
    this.mediationView=false;
    this.runView=true;this.runOpen=true;this.navigationExpanded.runner=true;
    this.runPipelineNumber=this.runRequest?.pipelineNumber??this.runPipelineNumber??(validPipelineNumber(this.pipelineFolder)?Number(this.pipelineFolder):null);
    this.runError=null;this.runCatalogError=null;this.runCatalogState='loading';
    this.catalogScope=null;
    const epoch=++this.runConfigEpoch;this.notify();
    this.resumeRunHistory();
    const results=await Promise.allSettled([this.client.call('execution-config'),this.client.call('pipelines',{runs:'all',family:'all',execution:'all',period:'all'})]);
    if(this.disposed||epoch!==this.runConfigEpoch)return;
    if(results[0].status==='fulfilled'){this.runConfig=results[0].value;this.syncRunProfile();}
    else{this.runConfig=null;this.runError=results[0].reason?.message??'Execution configuration is unavailable.';}
    if(results[1].status==='fulfilled'){this.runPeriods=parentPeriodOptions(results[1].value);this.runCatalogState='ready';}
    else{this.runPeriods=[];this.runCatalogState='error';this.runCatalogError=results[1].reason?.message??'Registered pipeline catalog is unavailable.';}
    this.notify();
  }
  pauseRunHistory(){
    this.executionLogPageEpoch++;this.executionLogPageBusy=false;
    this.executionLogEpoch++;this.executionLogBusy=false;this.executionLogStale=true;
    clearTimeout(this.runHistoryTimer);this.runHistoryTimer=null;this.runHistoryEpoch++;this.runHistoryBusy=false;if(this.runHistory)this.runHistoryStale=true;
  }
  resumeRunHistory(){
    if(this.runView&&this.taeMonitor)return;
    if(this.config?.pipelineRunMonitoringSupported&&this.monitoringVisible()&&!this.runHistoryBusy&&!this.runHistoryTimer)void this.loadRunHistory();
  }
  async loadRunHistory(){
    if(!this.monitoringVisible()||this.runHistoryBusy||!this.config?.pipelineRunMonitoringSupported)return;
    clearTimeout(this.runHistoryTimer);this.runHistoryTimer=null;
    const epoch=++this.runHistoryEpoch,number='all';
    const fingerprint=()=>JSON.stringify([this.runHistory,this.runHistoryError,this.runHistoryStale],(key,value)=>key==='observedAt'?undefined:value);
    const before=fingerprint();
    this.runHistoryBusy=true;if(!this.runHistory)this.onChange({source:'run-history'});
    try{
      const result=await this.client.call('pipeline-runs',{pipelineNumber:number});
      if(!this.monitoringVisible()||epoch!==this.runHistoryEpoch)return;
      if(result?.schema!=='crisp-pipeline-runs/v1'||!Array.isArray(result.jobs)||result.jobs.length>500||!Array.isArray(result.pipelines)||result.pipelines.length>500||result.pipelines.some(row=>!row||!validPipelineNumber(row.pipelineNumber))||new Set(result.jobs.map(job=>job?.id)).size!==result.jobs.length||result.jobs.some(job=>!job||typeof job.id!=='string'||!job.id||job.id.length>256||typeof job.state!=='string'||typeof job.live!=='boolean'||!validPipelineNumber(job.pipelineNumber)))throw new Error('Run history metadata is invalid.');
      if(result.jobs.some(invalidPipelineExecutionProgress))throw new Error('Run history execution progress is invalid.');
      const cold=['pending','loading','unavailable'].includes(result.git?.state);
      const missing=cold?(this.runHistory?.jobs??[]).filter(job=>!result.jobs.some(row=>row.id===job.id)):[];
      const jobs=missing.length?[...(this.runHistory?.jobs??[]).map(job=>result.jobs.find(row=>row.id===job.id)??job),...result.jobs.filter(job=>!this.runHistory.jobs.some(row=>row.id===job.id))].slice(0,500):result.jobs;
      this.runHistory={...result,jobs};this.runHistoryError=null;this.runHistoryStale=missing.length>0;
      if(fingerprint()!==before)this.pipelineExecutionStatuses();
      void this.loadExecutionLog();
    }catch(error){
      if(!this.monitoringVisible()||epoch!==this.runHistoryEpoch)return;
      this.runHistoryError=this.runView&&this.taeMonitor?'Historical job receipts could not be loaded. Workflow status and logs use a separate source.':'Run history is unavailable; retained rows are last-known observations. '+error.message;this.runHistoryStale=true;
    }finally{
      if(this.monitoringVisible()&&epoch===this.runHistoryEpoch){this.runHistoryBusy=false;if(fingerprint()!==before)this.onChange({source:'run-history-poll'});if(!(this.runView&&this.taeMonitor))this.runHistoryTimer=setTimeout(()=>{this.runHistoryTimer=null;void this.loadRunHistory();},1000);}
    }
  }
  selectedRunMonitor(){
    if(!this.runHistorySelection)return this.runJob;
    const job=this.runHistory?.jobs.find(row=>row.id===this.runHistorySelection);
    return job?{...job,live:job.live&&!this.runHistoryStale}:null;
  }
  executionLogJob(){
    if(!this.runView&&!this.runHistoryLinked&&this.runHistoryPipeline==='all'&&!this.runHistorySelection)return null;
    if(this.runHistorySelection)return this.selectedRunMonitor();
    const matches=job=>this.runHistoryPipeline==='all'||String(job.pipelineNumber)===this.runHistoryPipeline;
    if(this.runJob&&matches(this.runJob)&&['queued','running'].includes(this.runJob.state))return this.runJob;
    const jobs=this.runHistory?.jobs.filter(matches)??[];
    const active=jobs.filter(job=>job.live&&['queued','running'].includes(job.state));
    return active.length?latestExecutionJob(active)
      :latestExecutionJob(jobs.filter(job=>job.operation==='pipeline-execution'||job.id.startsWith('pipeline-execution:')));
  }
  async loadExecutionLog(){
    const selected=this.executionLogJob();
    if(!this.monitoringVisible()||!selected)return;
    const selectionKey=projectionKey(selected);
    const clearProjection=()=>{
      this.executionLog=null;this.executionLogRetained=null;this.executionLogStale=true;
      this.executionLogPageEpoch++;this.executionLogPage=null;this.executionLogPageBusy=false;this.executionLogPageError='';
    };
    if(this.executionLogJobId===selected.id&&this.executionLogSelectionKey!==undefined&&this.executionLogSelectionKey!==selectionKey){
      this.executionLogEpoch++;this.executionLogBusy=false;clearProjection();
    }
    this.executionLogSelectionKey=selectionKey;
    if(this.executionLogJobId!==selected.id){
      if(this.executionLogRetained?.job.id===this.executionLogJobId&&readableExecutionLog(this.executionLogPage))this.executionLogRetained.displayLog=structuredClone(this.executionLogPage);
      this.executionLogEpoch++;this.executionLogBusy=false;this.executionLog=null;this.executionLogJobId=selected.id;this.executionLogPageEpoch++;this.executionLogPage=null;this.executionLogPageBusy=false;this.executionLogPageError='';
    }
    if(this.executionLogBusy)return;
    const epoch=this.executionLogEpoch,identity=selected.id;
    const fingerprint=()=>JSON.stringify([this.executionLog,this.executionLogStale,this.executionLogRetained],(key,value)=>['observedAt','readAt'].includes(key)?undefined:value);
    const before=fingerprint();
    this.executionLogBusy=true;
    try{
      const job=await this.client.call('job',{id:identity});
      if(!this.monitoringVisible()||epoch!==this.executionLogEpoch||projectionKey(this.executionLogJob())!==selectionKey)return;
      let log=checkedExecutionLog(job,selected);
      const retained=this.executionLogRetained;
      const sourceBound=['source','workflowRef','sourceRef'].some(key=>typeof job[key]?.repository==='string'&&typeof job[key]?.path==='string'&&/^[a-f0-9]{40}$/.test(job[key]?.commit??'')&&/^[a-f0-9]{64}$/.test(job[key]?.sha256??''))||(job.evidence??[]).some(row=>typeof row?.url==='string'&&/^[a-f0-9]{64}$/.test(row?.sha256??''));
      const same=retained&&projectionKey(retained.job)===projectionKey(job)
        &&Object.keys(retained.log.setGroups??{}).length>0
        &&(sourceBound||!log?.setGroups&&log?.source===undefined&&retained.log.source===undefined)
        &&Number.isSafeInteger(job.progress?.targetRuns??job.targetRuns??log?.targetRuns)
        &&(job.progress?.targetRuns??job.targetRuns??log?.targetRuns)>0
        &&(job.progress?.targetRuns??job.targetRuns??log?.targetRuns)===(retained.job.progress?.targetRuns??retained.job.targetRuns??retained.log.targetRuns)
        &&(sourceBound&&log?.source===undefined||log?.source===retained.log.source);
      let reused=false;
      if(same&&log){const projection=retainedProjection(retained.log.setGroups,log.setGroups);log={...log,setGroups:projection.groups};if(retained.log.source!==undefined&&log.source===undefined)log.source=retained.log.source;reused=projection.retained;}
      if(same&&readableExecutionLog(this.executionLog)&&!readableExecutionLog(log)){log={...log,state:'available',text:this.executionLog.text,truncated:this.executionLog.truncated};reused=true;}
      if(retained&&(projectionKey(retained.job)!==projectionKey(job)||log?.source!==undefined&&retained.log.source!==log.source)){this.executionLog=null;this.executionLogRetained=null;}
      if(this.executionLog?.state==='available'&&this.executionLog.text.trim()&&(!log||log.state!=='available'||!log.text.trim())){
        this.executionLogStale=true;
      }else{
        this.executionLog=log??{state:'unavailable',text:''};this.executionLogStale=reused;
      }
      if(readableExecutionLog(log)&&(this.executionLogRetained?.job.id!==selected.id||!this.executionLogRetained?.log.setGroups||log.setGroups))this.executionLogRetained={job:{...job,executionLog:undefined},log:structuredClone(log),readAt:reused?retained.readAt:new Date().toISOString()};
    }catch(error){
      if(this.monitoringVisible()&&epoch===this.executionLogEpoch&&this.executionLogJob()?.id===identity)this.executionLogStale=true;
    }finally{
      if(epoch===this.executionLogEpoch){
        if(this.monitoringVisible()&&projectionKey(this.executionLogJob())!==selectionKey)clearProjection();
        this.executionLogBusy=false;if(this.monitoringVisible()&&fingerprint()!==before)this.onChange({source:'run-history-poll'});
      }
    }
  }
  retainedExecutionLog(){
    if(!this.runView&&!this.runHistoryLinked&&this.runHistoryPipeline==='all'&&!this.runHistorySelection)return null;
    const retained=this.executionLogRetained,job=this.executionLogJob();
    if(!retained)return null;
    if(job?.id!==retained.job.id)return null;
    if(job&&String(job.pipelineNumber)!==String(retained.job.pipelineNumber))return null;
    if(!job&&this.runHistoryPipeline!=='all'&&String(this.runHistoryPipeline)!==String(retained.job.pipelineNumber))return null;
    const current=job?.id===this.executionLogJobId&&readableExecutionLog(this.executionLog)&&(!retained.log.setGroups||this.executionLog.setGroups);
    return !current||this.executionLogStale||this.runHistoryStale?retained:null;
  }
  selectedTAEMonitor(){
    return this.runView&&this.runHistoryPipeline!=='all'?this.taeMonitor:null;
  }
  pauseTAEMonitor(){
    if(!this.taeMonitor)return;
    this.taeMonitor.clearTimer();this.taeMonitor.epoch++;this.taeMonitor.controller?.abort();
    this.taeMonitor.pipeline='';this.taeMonitor.snapshot=null;this.taeMonitor.etag=null;
  }
  executionLogHTML(){
    if(!this.runView&&!this.runHistoryLinked&&this.runHistoryPipeline==='all'&&!this.runHistorySelection)return '';
    const tae=this.selectedTAEMonitor();
    if(tae){
      const snapshot=tae.snapshot;
      if(!snapshot)return pipelineExecutionLogHTML(null,null)+(tae.error?`<p role="status">${esc(tae.error)}</p>`:'');
      const number=Number(this.runHistoryPipeline);
      const observed=snapshot.source==='git'&&!snapshot.savedExecution&&snapshot.runtimeState!=='stopped'
        &&snapshot.runtimeState!=='done'&&projectTableObservation(this.runTable?.catalog,this.tableObservation)
        ?.pipelines?.[`Pipeline ${number}`]?.taeTable?.executions?.find(mode=>mode.active&&mode.status==='Running'
          &&mode.execution===snapshot.document.executionBinding?.executionId);
      const remoteRunning=!tae.stale&&snapshot.source==='git'&&snapshot.runtimeState==='running'
        &&snapshot.runtime?.pipeline===snapshot.document.pipeline&&snapshot.runtime?.reporting!=='cohort-boundary'
        &&Boolean(snapshot.runtime?.execution)&&snapshot.runtime.execution===snapshot.document.executionBinding?.executionId;
      const job={id:snapshot.document.pipeline,pipelineNumber:number,
        state:observed?'running':snapshot.runtimeState??'saved',live:snapshot.source==='live'&&!tae.stale,
        remoteRunning:remoteRunning||Boolean(observed),
        notice:snapshot.runtime?.backupPending?'Backup pending':
          snapshot.savedExecution?`${snapshot.executionProgress.current}/${snapshot.executionProgress.expected} saved runs · ${snapshot.savedExecution}`:
          observed?`Docker kernel verified · ${observed.experiment.completed}/${observed.experiment.expected} saved experiments in Git`:
          remoteRunning?'Remote runner heartbeat · progress from Git checkpoints':
          snapshot.source==='git'?'Pinned TAE_Workflow snapshot':
          snapshot.source==='drive-backup'?'Shared Drive status backup':'Local TAE workflow status'};
      const log={...snapshot.log,...tae.projectLog(snapshot)};
      const nodes=tae.workflowNodes?.(snapshot)??workflowNodes(snapshot.document,{runtimeState:snapshot.runtimeState,runtime:snapshot.runtime});
      const hierarchyHTML=renderHierarchy(nodes,new Set(),{pipeline:snapshot.document.pipeline,stale:tae.stale});
      const activeExecution=snapshot.activeExecution??snapshot.document.executionBinding?.executionId;
      const savedExecutions=Object.entries(snapshot.document.registeredExecutions??{}).filter(([id])=>id!==activeExecution);
      const executionSelection=savedExecutions.length?`<div class="crisp-toolbar"><label>Monitor execution <select data-crisp-field="run-history-execution" aria-label="Monitor execution"><option value="">Active Git selection · ${esc(activeExecution??'unknown')}</option>${savedExecutions.map(([id,version])=>`<option value="${esc(id)}"${selected(tae.execution,id)}>${esc(id)} · ${esc(version.plan?.runs??'—')} runs per threat</option>`).join('')}</select></label></div>`:'';
      return executionSelection+pipelineExecutionLogHTML(job,log,{follow:this.executionLogFollow,stale:tae.stale,browsing:tae.logOffset!==null,hierarchyHTML});
    }
    const retained=this.retainedExecutionLog?.();
    if(retained){
      const selected=this.executionLogJob(),displayed=selected?.id===retained.job.id?(this.executionLogPage??retained.log):(retained.displayLog??retained.log);
      const notice=`<p role="status">Retained output from source job ${esc(retained.job.id)} · Pipeline ${esc(retained.job.pipelineNumber)} · recorded status ${esc(retained.job.state)} · last successful log read ${esc(retained.readAt)}. ${selected?`Selected job ${esc(selected.id)} · ${esc(selected.state)}.`:'Current job selection is unavailable.'} This is last-known source output, not a current/live claim. Saved navigation is paused.</p>`;
      return notice+pipelineExecutionLogHTML({...retained.job,live:false},displayed,{follow:false,stale:true,navigationDisabled:true,latest:retained.log});
    }
    const job=this.executionLogJob(),current=job?.id===this.executionLogJobId;
    const selectedTab=this.executionLogTabJobId===job?.id?this.executionLogSelectedTab:null;
    let displayed=current?(this.executionLogPage??this.executionLog):null;
    const attackSelection=this.executionLogAttack?.jobId===job?.id?this.executionLogAttack:null;
    if(displayed&&validExecutionLogHistory(this.executionLog?.history))displayed={...displayed,history:{...(displayed.history??this.executionLog.history),logs:this.executionLog.history.logs}};
    if(selectedTab&&displayed&&executionLogTabKey(displayed.setId)!==selectedTab)displayed={...displayed,state:'unavailable',text:'',setId:null,emptySelectedGroup:selectedTab,history:displayed.history?{...displayed.history,firstCursor:null,previousCursor:null,nextCursor:null}:null};
    if(attackSelection&&displayed?.setId!==attackSelection.setId)displayed={...displayed,state:'unavailable',text:'',setId:null};
    const revision=this.runHistory?.git?.commit;
    const selection=attackSelection?`<p role="status">Selected attack: ${esc(attackSelection.attack)} · ${esc(attackSelection.setId)}. Allocator log includes other attacks; it is not an attack-only excerpt.</p><p>Execution: ${esc(job.id)}${job.versionTag?` · Workflow version: ${esc(job.versionTag)}`:''}${/^[a-f0-9]{40}$/.test(revision??'')?` · Git status revision: ${esc(revision)}`:''}. Timestamps below indicate observation, not immutable log capture.</p>`:'';
    const latest=current?this.executionLog:null;
    return selection+pipelineExecutionLogHTML(job,displayed,{follow:this.executionLogFollow,stale:current&&(this.executionLogStale||this.runHistoryStale),browsing:current&&Boolean(this.executionLogPage),pageBusy:this.executionLogPageBusy,pageError:current?this.executionLogPageError:'',latest,selectedTab});
  }
  async loadExecutionLogPage(cursor,setId){
    if(this.retainedExecutionLog?.())return;
    const selected=this.executionLogJob(),history=(this.executionLogPage??this.executionLog)?.history;
    if(!this.monitoringVisible()||!selected||this.executionLogPageBusy||!validExecutionLogHistory(history))return;
    const latestHistory=validExecutionLogHistory(this.executionLog?.history)?this.executionLog.history:null;
    const admitted=(latestHistory?.logs??history.logs).find(row=>row.setId===setId);
    if(!admitted||!cursor||![history.firstCursor,history.previousCursor,history.nextCursor,admitted.firstCursor].includes(cursor))return;
    const epoch=++this.executionLogPageEpoch,identity=selected.id;
    this.executionLogPageBusy=true;this.executionLogPageError='';this.onChange({source:'run-history'});
    try{
      let job;
      for(let attempt=0;attempt<6;attempt++){
        if(!this.monitoringVisible()||epoch!==this.executionLogPageEpoch||this.executionLogJob()?.id!==identity)return;
        job=await this.client.call('job',{id:identity,logCursor:cursor,logSetId:setId});
        if(job.id!==identity||job.pipelineNumber!==selected.pipelineNumber)throw new Error('Saved log job identity changed.');
        if(job.executionLog?.state!=='unavailable'||job.executionLog?.pending!==true)break;
        if(attempt===5)throw new Error('Saved log read is still pending.');
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
      if(!this.monitoringVisible()||epoch!==this.executionLogPageEpoch||this.executionLogJob()?.id!==identity)return;
      const log=checkedExecutionLog(job,selected);
      if(job.id!==identity||job.pipelineNumber!==selected.pipelineNumber||log?.state!=='available'||log.setId!==setId||log.targetRuns!==admitted.targetRuns||typeof log.text!=='string'||new TextEncoder().encode(log.text).length>32768||!validExecutionLogHistory(log.history))throw new Error('Saved page is unavailable or changed. Return to latest output and retry.');
      this.executionLogPage=log;
    }catch(error){
      if(epoch===this.executionLogPageEpoch&&this.executionLogJob()?.id===identity)this.executionLogPageError='Saved output could not be read. Return to latest output and retry.';
    }finally{
      if(epoch===this.executionLogPageEpoch){this.executionLogPageBusy=false;if(this.monitoringVisible())this.onChange({source:'run-history'});}
    }
  }
  runHistoryHTML(){
    if(!this.config?.pipelineRunMonitoringSupported)return '';
    const history=this.runHistory,jobs=history?.jobs??[],active=job=>job.live&&!this.runHistoryStale&&['queued','running'].includes(job.state);
    const monitorPeriods=new Map((this.runTable?.periods??this.runPeriods)
      .map(row=>[row.key.replace('window:pipeline-',''),row]));
    for(const number of [...jobs.map(job=>String(job.pipelineNumber)),...(history?.pipelines??[]).map(row=>String(row.pipelineNumber)),this.runHistoryPipeline]){
      if(validPipelineNumber(number)&&!monitorPeriods.has(number))monitorPeriods.set(number,{key:'window:pipeline-'+number,label:'Pipeline '+number+' · retained history'});
    }
    const shown=jobs.filter(job=>(this.runHistoryPipeline==='all'||String(job.pipelineNumber)===this.runHistoryPipeline)&&(this.runHistoryFilter==='active'?(this.runHistoryStale?['queued','running'].includes(job.state):active(job)):this.runHistoryFilter==='finished'?['complete','failed','partial'].includes(job.state):true)).sort((first,second)=>Number(active(second))-Number(active(first))||first.id.localeCompare(second.id));
    const phase=(job,key)=>{const value=job[key]??job.results?.[0]?.[key];return typeof value==='boolean'?value?'Y':'N':'—';};
    const state=job=>!job.live||this.runHistoryStale?'Last recorded '+job.state:job.state;
    const observed=job=>job.updatedAt??job.observedAt??job.createdAt??'Not recorded';
    const testLabel=job=>{
      const targetRuns=job.progress?.targetRuns??job.targetRuns;
      return job.testOnly===true?` · TEST${job.pipelineNumber===153&&Number.isSafeInteger(targetRuns)&&targetRuns>0&&targetRuns<=1000000?` · target runs ${targetRuns}`:''}`:'';
    };
    const sourceLink=reference=>reference?.repository==='pzg8794/quantum-pipelines'&&/^[a-f0-9]{40}$/.test(reference.commit)&&/^Pipeline_[1-9][0-9]*\/PIPELINE\.md$/.test(reference.path)?`https://github.com/${reference.repository}/blob/${reference.commit}/${reference.path}`:null;
    const flag=value=>typeof value==='boolean'?value?'Y':'N':'—';
    const git=history?.git,commit=/^[a-f0-9]{40}$/.test(git?.commit??'')?git.commit:null;
    const receiptStatus=commit?`${jobs.length} job receipts`:git?.state==='loading'?'Git history loading':git?.state==='disabled'?'Git history disabled':'Git history unavailable';
    const noRows=commit?'No jobs match this filter. Pipeline evidence snapshots below are not execution jobs.':git?.state==='loading'?'Reading recorded history from Git…':'Recorded history is unavailable; absence of past runs is not inferred.';
    return `<section class="crisp-pipelines" aria-label="Running and previous pipeline runs"><div class="crisp-actions"><h2>Running &amp; previous runs</h2><a href="https://github.com/pzg8794/pipeline_runner" target="_blank" rel="noopener noreferrer">Pipeline Runner · GitHub</a><button style="margin-left:auto" data-crisp-action="refresh-run-history">Refresh status</button></div><p>${this.runView&&this.taeMonitor?'Live local status takes precedence. Remote heartbeat and saved progress come from Git.':'Live service status refreshes every second while this page is open. Git preserves meaningful state changes; an archived running receipt is not proof of a live process.'}</p>
      ${this.executionLogHTML()}
      <div class="crisp-toolbar"><label>Monitor pipeline <select data-crisp-field="run-history-pipeline" aria-label="Monitor pipeline"><option value="all"${selected(this.runHistoryPipeline,'all')}>All pipelines · including history</option>${[...monitorPeriods.values()].map(row=>{const number=row.key.replace('window:pipeline-','');return `<option value="${number}"${selected(this.runHistoryPipeline,number)}>${esc(row.label)}</option>`;}).join('')}</select></label><label>Show <select data-crisp-field="run-history-filter" aria-label="Run status filter"><option value="all"${selected(this.runHistoryFilter,'all')}>All recorded jobs</option><option value="active"${selected(this.runHistoryFilter,'active')}>Live queued / running</option><option value="finished"${selected(this.runHistoryFilter,'finished')}>Completed / failed</option></select></label></div>
      ${this.runHistoryError?`<p class="crisp-error" role="status">${esc(this.runHistoryError)}</p>`:''}${history?`<p role="status">${this.runHistoryStale?(this.runHistoryBusy?'Refreshing live activity · last-known records only':'Live activity unavailable · last-known records only'):`${jobs.filter(active).length} live queued/running`} · ${esc(receiptStatus)} · service read ${esc(history.observedAt??'Not supplied')}.</p><p>Git history: ${esc(git?.state??'Not supplied')}${commit?` · <a href="https://github.com/pzg8794/pipeline_runner/blob/${commit}/RUNS.md" target="_blank" rel="noopener noreferrer">${commit.slice(0,12)}</a>`:''}${git?.errorCode?` · ${esc(git.errorCode)}`:''}. Scientific, fairness and prepared flags below are reported for each job's own scope.</p>
      ${this.runHistoryPipeline!=='all'?pipelineExecutionProgressHTML(this.pipelineExecutionStatuses()[this.runHistoryPipeline]?.progress):''}<div class="crisp-table-scroll"><table class="crisp-table" aria-label="Pipeline execution history"><thead><tr><th>Pipeline / job</th><th>Operation</th><th>State</th><th>Source</th><th>Scientific / Fairness / Prepared</th><th>Last observed</th><th>Actions</th></tr></thead><tbody>${shown.map(job=>`<tr><td><button class="crisp-text" data-crisp-action="open-run-pipeline" data-number="${esc(job.pipelineNumber)}">Pipeline ${esc(job.pipelineNumber)}</button>${testLabel(job)}<small><button class="crisp-text" data-crisp-action="monitor-run" data-job-id="${esc(job.id)}">${esc(job.id)}</button></small></td><td>${esc(job.results?.[0]?.preparationOnly?'Preparation only':job.kind??'Recorded job')}</td><td><span class="crisp-badge ${job.state==='complete'?'verified':job.state==='failed'?'crisp-job-failed':active(job)?'crisp-job-active':''}">${esc(state(job))}</span></td><td>${active(job)?'Live service':job.live&&!this.runHistoryStale?'Service receipt':'Git / last-known receipt'}</td><td>${phase(job,'scientificComplete')} / ${phase(job,'fairnessComplete')} / ${phase(job,'preparedComplete')}</td><td>${esc(observed(job))}</td><td><button data-crisp-action="monitor-run" data-job-id="${esc(job.id)}">Monitor / inspect</button></td></tr>`).join('')||`<tr><td colspan="7">${esc(noRows)}</td></tr>`}</tbody></table></div>
      <details data-disclosure="runner-pipeline-evidence"><summary>Recorded pipeline evidence references (${commit?history.pipelines.length:'not yet loaded'}) · not live jobs</summary><p>These retain the existing Git pipeline scope and status definitions. They are not independent run counts or fresh process observations.</p><div class="crisp-table-scroll"><table class="crisp-table" aria-label="Recorded pipeline evidence"><thead><tr><th>Pipeline</th><th>Existing evidence scope</th><th>Capture / Fairness / Prepared</th><th>Recorded as of</th><th>Source</th></tr></thead><tbody>${history.pipelines.map(row=>{const link=sourceLink(row.record),status=row.status??{};return `<tr><td><button class="crisp-text" data-crisp-action="open-run-pipeline" data-number="${esc(row.pipelineNumber)}">Pipeline ${esc(row.pipelineNumber)}</button></td><td>${esc(status.scope_label??'Refer to the original record')}</td><td>${flag(status.capture_complete)} / ${flag(status.fairness)} / ${flag(status.prepared)}</td><td>${esc(status.as_of??'Not recorded')}</td><td>${link?`<a href="${link}" target="_blank" rel="noopener noreferrer">Pinned pipeline record</a>`:'No exact reference supplied'}</td></tr>`;}).join('')}</tbody></table></div></details>`:this.runHistoryBusy?'<p role="status">Reading live jobs and Git run receipts…</p>':'<p>No run history has been returned. No activity is inferred.</p>'}</section>`;
  }
  async openRunPipeline(number){
    if(this.disposed||!validPipelineNumber(String(number)))return;
    const epoch=++this.runObjectEpoch;this.runObject=null;this.runObjectArtifact=null;this.runObjectError=null;this.runObjectBusy=true;this.notify();
    try{
      const document=await this.client.call('pipeline-object',{pipelineNumber:String(number)});
      if(this.disposed||epoch!==this.runObjectEpoch)return;
      if(document.pipelineNumber!==Number(number))throw new Error('Pipeline detail identity changed.');
      this.runObject=new PipelineRunObject(document);
    }catch(error){if(!this.disposed&&epoch===this.runObjectEpoch)this.runObjectError=error.message;}
    finally{if(!this.disposed&&epoch===this.runObjectEpoch){this.runObjectBusy=false;this.notify();}}
  }
  async openWorkflow(number){
    number=Number(number);
    if(this.disposed||!this.runPeriods.some(row=>row.key==='window:pipeline-'+number))return;
    void this.workflowBrowser.open(number);
    await this.openRunPipeline(number);
  }
  async workflowCall(operation,params={},body){
    if(this.disposed||!['pipeline-versions','workflow-run'].includes(operation))throw new Error('Workflow operation unavailable.');
    const client=this.client.liveClient??this.client;
    if(body!==undefined&&this.client.liveClient&&!client.config)await client.call('config');
    if(this.disposed)throw new Error('Workflow view was disposed.');
    if(body!==undefined&&client.config?.pipelineWorkflowSupported===false)throw new Error('Workflow reconstruction is not configured; no legacy fallback was used.');
    return client.call(operation,params,body);
  }
  async runWorkflow(operation,{fromSelection=false}={}){
    const number=this.workflowBrowser.number,terminal=['complete','failed','partial'].includes(this.runJob?.state);
    this.pipelineExecutionStatuses();
    if(this.config?.pipelineRunMonitoringSupported===true&&this.executionTracker.get(number).blocked)return;
    if(this.disposed||!['reconstruct','resume'].includes(operation)||!this.runPeriods.some(row=>row.key==='window:pipeline-'+number)||this.runBusy||this.runPreparationBusy||this.workflowBatchActive&&!fromSelection||['queued','running'].includes(this.runJob?.state))return;
    if(this.runRequest&&!terminal&&(!this.runRequest.operation||this.runRequest.pipelineNumber!==number||this.runRequest.operation!==operation||this.runRequest.fairness!==this.workflowBrowser.fairness||this.runRequest.spectrum!==(this.runKind==='spectrum')))return;
    if(terminal)this.runRequest=null;
    this.runRequest??={pipelineNumber:number,requestId:globalThis.crypto.randomUUID(),operation,fairness:this.workflowBrowser.fairness,spectrum:this.runKind==='spectrum'};
    const request=this.runRequest;this.runJob=null;this.runBusy=true;this.runError=null;this.runHistorySelection=null;this.notify();
    try{
      if(operation==='resume'){
        const response=await fetch('/api/tae-pipelines/resume-plan?pipeline=Pipeline_'+number,{cache:'no-store'});
        if(!response.ok)throw new Error('Pinned resume metadata could not be verified.');
        const plan=await response.json();
        if(plan.kind==='git'){
          if(plan.running)throw new Error('This pipeline already has a live run. No second copy was started.');
          const config=await fetch('/api/crisp/config',{cache:'no-store'});
          if(!config.ok)throw new Error('Management authorization unavailable.');
          const {requestToken}=await config.json();
          if(!requestToken)throw new Error('Management authorization unavailable.');
          const launch=await fetch('/api/tae-pipelines/resume',{method:'POST',
            headers:{'Content-Type':'application/json','X-CRISP-Token':requestToken},
            body:JSON.stringify({pipeline:'Pipeline_'+number,requestId:request.requestId,fairness:request.fairness,spectrum:request.spectrum})});
          const receipt=await launch.json();
          if(!launch.ok)throw new Error(receipt.error??'Pinned Git resume not confirmed.');
          if(receipt.pipeline!=='Pipeline_'+number||receipt.requestId!==request.requestId||receipt.executionStarted!==true
            ||receipt.allowLocalFallback!==false)throw new Error('Pinned launch receipt identity differs.');
          this.runRequest=null;this.runBusy=false;this.runObjectNotice='Resume started from pinned Git checkpoints.';this.notify();
          return;
        }
      }
      const job=await this.workflowCall('workflow-run',{},request);
      if(this.disposed)return;
      if(job.id!=='pipeline-workflow:'+request.requestId||job.pipelineNumber!==number||job.kind!=='pipeline-workflow')throw new Error('Workflow request identity or scope changed.');
      this.runJob=job;void this.pollRun(job.id);
    }catch(error){if(!this.disposed){this.runBusy=false;this.workflowPreparationQueue=[];this.workflowBatchActive=false;this.workflowCurrent=null;this.runError='Workflow request was not confirmed. Retry keeps the same request ID. '+error.message;this.notify();}}
  }
  async prepareWorkflowSelected(){
    if(this.disposed||this.workflowBatchActive||this.runSettingsLocked())return;
    const available=new Set(this.runPeriods.map(row=>Number(row.key.replace('window:pipeline-',''))));
    const selected=this.workflowBrowser.number===null?[...this.workflowBrowser.selection]:[this.workflowBrowser.number].filter(number=>this.workflowBrowser.selection.has(number));
    this.workflowPreparationQueue=selected.filter(number=>available.has(number));
    if(!this.workflowPreparationQueue.length)return;
    this.workflowBatchActive=true;await this.prepareNextWorkflow();
  }
  async prepareNextWorkflow(){
    if(this.disposed||!this.workflowBatchActive)return;
    const number=this.workflowPreparationQueue.shift();
    if(number===undefined){this.workflowBatchActive=false;this.workflowCurrent=null;this.notify();return;}
    this.workflowCurrent=number;
    void this.openWorkflow(number);
    await this.runWorkflow('reconstruct',{fromSelection:true});
  }
  async prepareRunPipeline(){
    if(this.disposed||this.runObjectBusy||this.runPreparationBusy||this.runSettingsLocked()||!this.runObject?.canPrepare)return;
    const number=this.runObject.number;this.runPreparationBusy=true;this.runObjectError=null;this.runPreparationDelegates=new Set();this.runObjectAdmissionJob=null;this.runObjectNotice='Requesting whole Pipeline '+number+' preparation through the existing finalizer.';this.notify();
    try{
      const job=await this.client.call('prepare-numbered-pipeline',{}, {pipelineNumber:String(number),replace:false});
      if(this.disposed)return;this.runObjectJob={...job,pipelineNumber:number};
      if(!this.disposed)void this.pollRunPreparation(this.runObjectJob.id,number);
    }catch(error){if(!this.disposed){this.runObjectError=error.message;this.runPreparationBusy=false;this.workflowPreparationQueue=[];this.workflowBatchActive=false;this.notify();}}
  }
  async pollRunPreparation(identity,number){
    if(this.disposed||this.runObjectJob?.id!==identity)return;
    try{
      const job=await this.client.call('job',{id:identity});if(this.disposed||this.runObjectJob?.id!==identity)return;
      if(job.id!==identity||job.pipelineNumber!==undefined&&job.pipelineNumber!==number)throw new Error('Preparation job identity or pipeline scope changed.');
      this.runPreparationDelegates??=new Set();
      const delegate=preparationDelegate(job,identity,this.runPreparationDelegates);
      if(delegate){
        this.runPreparationDelegates.add(identity);this.runObjectAdmissionJob=job;
        this.runObjectJob={id:job.delegateJobId,pipelineNumber:number,state:'queued'};
        this.runObjectNotice='Whole Pipeline '+number+' admission complete; following its preparation job.';this.notify();
        return this.pollRunPreparation(job.delegateJobId,number);
      }
      this.runObjectJob={...job,pipelineNumber:number};this.notify();
      if(job.notice)this.runObjectNotice=job.notice;
      if(['queued','running'].includes(job.state)){this.runObjectTimer=setTimeout(()=>void this.pollRunPreparation(identity,number),1000);return;}
      this.runPreparationBusy=false;this.runObjectNotice='Whole Pipeline '+number+' preparation '+job.state+'. See the original job results below.';
      if(this.runObject?.number===number)await this.openRunPipeline(number);
    }catch(error){if(!this.disposed){this.runPreparationBusy=false;this.workflowPreparationQueue=[];this.workflowBatchActive=false;this.runObjectError=error.message;}}
    if(!this.disposed)this.notify();
  }
  canResumeRun(job=this.selectedRunMonitor()){
    const profile=this.selectedRunProfile(),result=job?.results?.find(value=>value.completionSha256);
    return Boolean(job&&['complete','failed'].includes(job.state)&&job.pipelineNumber===profile?.pipelineNumber&&profile?.stage==='resume-completed-set'&&profile.setId==='completed-set:'+result?.completionSha256&&!this.runSettingsLocked()&&!this.runBlockers().length);
  }
  async resumeSavedRun(){
    if(!this.canResumeRun())return;
    this.runRequest=null;this.runJob=null;await this.runPipeline();
  }
  runObjectHTML(){
    return `${this.runObjectBusy&&!this.runObject?'<section class="crisp-pipelines" role="status">Loading pipeline object…</section>':''}${this.runObjectError&&!this.runObject?`<p role="alert" class="crisp-error">${esc(this.runObjectError)}</p>`:''}${this.runObject?.render({busy:this.runObjectBusy||this.runPreparationBusy||this.workflowBrowser.number===this.runObject.number&&!this.workflowBrowser.selection.has(this.runObject.number),notice:this.runObjectNotice,error:this.runObjectError,job:this.runObjectJob?.pipelineNumber===this.runObject.number?this.runObjectJob:null})??''}${this.runObjectArtifact?`<section class="crisp-pipelines"><h3>Prepared dataset object</h3><pre>${esc(JSON.stringify(this.runObjectArtifact,null,2))}</pre></section>`:''}${this.runObjectJob?`<details data-disclosure="run-object-preparation"><summary>Whole-pipeline preparation result</summary><pre>${esc(JSON.stringify(this.runObjectJob,null,2))}</pre></details>`:''}`;
  }
  runProfiles(){
    return (this.runConfig?.profiles??[]).filter(row=>typeof row.id==='string'&&row.id&&row.pipelineNumber===this.runPipelineNumber&&(row.kind??'regular')===this.runKind);
  }
  syncRunProfile(){
    const profiles=this.runProfiles();
    if(!profiles.some(row=>row.id===this.runProfileId))this.runProfileId=profiles.length===1?profiles[0].id:null;
  }
  selectedRunProfile(){
    const profiles=this.runProfiles();
    return profiles.find(row=>row.id===this.runProfileId)??(profiles.length===1?profiles[0]:null);
  }
  runSettingsLocked(){
    return this.runBusy||this.runPreparationBusy||['queued','running'].includes(this.runJob?.state)||Boolean(this.runRequest&&!['complete','failed','partial'].includes(this.runJob?.state));
  }
  runBlockers(){
    const profile=this.selectedRunProfile(),backend=this.runConfig?.backends?.[this.runBackend],reasons=[];
    if(this.runCatalogState!=='ready')reasons.push(this.runCatalogState==='loading'?'Loading all registered pipeline periods…':'The all-period registered pipeline catalog is unavailable.');
    else if(!this.runPeriods.some(row=>row.key==='window:pipeline-'+this.runPipelineNumber))reasons.push('Select a pipeline from the registered catalog.');
    if(!profile)reasons.push(this.runProfiles().length?'Select a registered profile / SET.':'No qualified '+(this.runKind==='spectrum'?'Spectrum':'Regular')+' profile / SET is registered for this pipeline. No settings will be guessed.');
    if(profile?.available===false||profile?.qualified===false)reasons.push(profile.reason??profile.notice??'This registered profile is not qualified for execution.');
    if(backend?.available!==true)reasons.push((this.runBackend==='github'?'GitHub':'Local')+' is not configured.');
    reasons.push(...(backend?.requirements??[]),...(profile?.requirements??[]));
    if(this.busy||this.fairnessBusy)reasons.push('Another pipeline management operation is active.');
    if(this.runPreparationBusy)reasons.push('Whole-pipeline preparation is active.');
    if(this.workflowBatchActive)reasons.push('Selected workflow preparation is active.');
    return reasons;
  }
  runActionLabel(profile=this.selectedRunProfile()){
    return profile?.actionLabel??(profile?.stage==='prepare-completed-set'?'Prepare completed set':'Start registered set');
  }
  async runPipeline(){
    const profile=this.selectedRunProfile();
    if(this.disposed||this.runBusy||['queued','running'].includes(this.runJob?.state)||this.runBlockers().length)return;
    if(this.runRequest&&(this.runRequest.pipelineNumber!==this.runPipelineNumber||this.runRequest.backend!==this.runBackend||this.runRequest.profile!==profile.id))return;
    this.runBusy=true;this.runError=null;this.runHistorySelection=null;this.notify();
    this.runRequest??={pipelineNumber:this.runPipelineNumber,backend:this.runBackend,profile:profile.id,requestId:globalThis.crypto.randomUUID()};
    this.runJob=null;
    try{
      const job=await this.client.call('run-pipeline',{},this.runRequest);
      if(this.disposed)return;this.runJob=job;void this.pollRun(job.id);
    }catch(error){if(!this.disposed){this.runBusy=false;this.runError='Run request was not confirmed. Retry keeps the same request ID. '+error.message;this.notify();}}
  }
  async pollRun(identity){
    if(this.disposed)return;
    try{
      const job=await this.client.call('job',{id:identity});if(this.disposed||this.runJob?.id!==identity)return;
      if(job.id!==identity||!['queued','running','complete','failed','partial'].includes(job.state)||identity.startsWith('pipeline-workflow:')&&(job.kind!=='pipeline-workflow'||job.pipelineNumber!==this.runRequest?.pipelineNumber))throw new Error('Pipeline job identity or state changed.');
      this.runJob=job;
      this.runBusy=['queued','running'].includes(this.runJob.state);this.notify();
      if(this.runBusy)this.runTimer=setTimeout(()=>void this.pollRun(identity),1000);
      else if(job.kind==='pipeline-workflow'){
        if(this.workflowBrowser.number===job.pipelineNumber)void this.workflowBrowser.open(job.pipelineNumber);
        if(this.workflowBatchActive&&this.workflowCurrent===job.pipelineNumber){
          if(job.state==='complete'){void this.prepareNextWorkflow();}
          else{this.workflowPreparationQueue=[];this.workflowBatchActive=false;this.workflowCurrent=null;this.notify();}
        }
      }
    }catch(error){if(!this.disposed){this.runBusy=false;this.workflowPreparationQueue=[];this.workflowBatchActive=false;this.workflowCurrent=null;this.runError='Run status unavailable. Do not relaunch until the existing job is checked. '+error.message;this.notify();}}
  }
  runPanelHTML(){
    if(!this.runOpen&&!this.runJob)return '';
    const workflowRoot=this.workflowBrowser.number===null;
    const profile=this.selectedRunProfile(),profiles=this.runProfiles(),locked=this.runSettingsLocked();
    const ready=Boolean(!this.runBlockers().length&&!this.runBusy&&!['queued','running'].includes(this.runJob?.state));
    const monitored=this.selectedRunMonitor(),phaseValues=monitored?.phases;
    const phases=Array.isArray(phaseValues)?phaseValues.map(phase=>[phase.label??phase.name??phase.id,phase.state??phase.status]):phaseValues&&typeof phaseValues==='object'?Object.entries(phaseValues).map(([name,value])=>[name,value?.state??value?.status??value]):[];
    for(const [name,key]of [['Scientific','scientificStatus'],['Fairness','fairnessStatus'],['Prepared','preparationStatus']])if(monitored?.[key]!==undefined&&!phases.some(([label])=>String(label).toLowerCase()===name.toLowerCase()))phases.push([name,monitored[key]]);
    for(const [name,key]of [['Scientific','scientificComplete'],['Fairness','fairnessComplete'],['Prepared','preparedComplete']]){const reported=monitored?.[key]??monitored?.results?.[0]?.[key];if(typeof reported==='boolean'&&!phases.some(([label])=>String(label).toLowerCase()===name.toLowerCase()))phases.push([name,reported?'Complete':'Not complete']);}
    const bounds=profile?.bounds??profile?.expected??this.runConfig?.expected;
    const retryWorkflow=this.runRequest?.operation&&!this.runJob&&this.runRequest.pipelineNumber===this.workflowBrowser.number;
    return `${workflowRoot?this.workflowBrowser.rootHTML(this.runPeriods,{state:this.runCatalogState,error:this.runCatalogError,busy:locked||this.workflowBatchActive}):this.workflowBrowser.detailHTML({kind:this.runKind,busy:locked||this.workflowBatchActive})}${retryWorkflow?`<p role="status">Workflow request ${esc(this.runRequest.requestId)} was not confirmed. <button data-crisp-action="workflow-retry" ${this.runBusy?'disabled':''}>Retry same workflow request</button></p>`:''}<details data-disclosure="workflow-native-settings"><summary>Registered native TEST/profile settings · separate scope</summary><section class="crisp-pipelines" aria-label="Pipeline runner settings"><h2>Run Pipelines · native profile settings</h2><p>Only its reviewed bounds apply. This profile is not a substitute for the selected historical workflow; missing native plans remain explicit.</p>
      <fieldset ${locked?'disabled':''}><legend>Settings</legend><div class="crisp-toolbar" style="flex-wrap:wrap"><label>Pipeline <select data-crisp-field="run-pipeline" aria-label="Runner pipeline"><option value="">Select registered pipeline</option>${this.runPeriods.map(row=>{const number=Number(row.key.replace('window:pipeline-',''));return `<option value="${number}"${selected(this.runPipelineNumber,number)}>${esc(row.label)}</option>`;}).join('')}</select></label><label>Type <select data-crisp-field="run-kind" aria-label="Pipeline type"><option value="regular"${selected(this.runKind,'regular')}>Regular</option><option value="spectrum"${selected(this.runKind,'spectrum')}>Spectrum</option></select></label><label>Location <select data-crisp-field="run-backend" aria-label="Execution location"><option value="local"${selected(this.runBackend,'local')}>Local</option><option value="github"${selected(this.runBackend,'github')}>GitHub</option></select></label><label>Registered profile / SET <select data-crisp-field="run-profile" aria-label="Registered profile or SET"><option value="">Select registered profile / SET</option>${profiles.map(row=>`<option value="${esc(row.id)}"${selected(profile?.id,row.id)}>${esc(row.label??row.id)}</option>`).join('')}</select></label></div></fieldset>
      ${this.runCatalogError?`<p class="crisp-error" role="alert">${esc(this.runCatalogError)}</p>`:''}${this.runBlockers().length?`<ul aria-label="Execution requirements">${this.runBlockers().map(reason=>`<li>${esc(reason)}</li>`).join('')}</ul>`:''}
      ${profile?`<section aria-label="Reviewed plan bounds"><h3>Reviewed profile: ${esc(profile.label??profile.id)}</h3><p>Pipeline ${esc(profile.pipelineNumber)} · ${esc(profile.kind??'regular')} · SET ${esc(profile.setId??profile.set?.id??'Not supplied')} · stage ${esc(profile.stage??'Not supplied')}</p>${profile.stage==='prepare-completed-set'?'<p><strong>Prepare completed set.</strong> Science is already complete. This action prepares the saved SET; it does not start models.</p>':''}<pre tabindex="0" aria-label="Read-only exact plan bounds">${esc(bounds===undefined?'No exact bounds supplied by the registered profile.':JSON.stringify(bounds,null,2))}</pre>${profile.testOnly===true||this.runConfig?.testOnly===true?'<p><strong>TEST · isolated output; no production registration.</strong></p>':''}</section>`:''}
      ${this.runError?`<p class="crisp-error" role="alert">${esc(this.runError)}</p>`:''}${this.runRequest&&!['complete','failed'].includes(this.runJob?.state)?`<p>Request ID: ${esc(this.runRequest.requestId)}. Settings stay locked until this request is resolved; an uncertain request is retried with this same ID.</p>`:''}
      <div class="crisp-actions"><button class="primary" data-crisp-action="start-run" ${ready?'':'disabled'}>${esc(this.runBusy?'Operation in progress…':this.runActionLabel(profile))}</button><button data-crisp-action="open-run-pipeline" data-number="${esc(this.runPipelineNumber)}">Inspect pipeline</button><button data-crisp-action="close-run">Back to Pipelines</button></div></section></details>
      ${this.runObjectHTML()}${this.runHistoryHTML()}<section class="crisp-pipelines" aria-label="Live pipeline job monitor" aria-live="polite"><h2>Pipeline job details · Live job monitor</h2>${monitored?`<strong>${this.runHistorySelection&&!monitored.live?'Last recorded job':'Job'}: ${esc(monitored.state)}</strong><p>Job ID: ${esc(monitored.id)}</p>${this.runHistorySelection?'<p>Inspection only; launch settings and request identity are unchanged.</p>':this.runRequest?.requestId?`<p>Request ID: ${esc(this.runRequest.requestId)}</p>`:''}${monitored.executionId?`<p>Execution ID: ${esc(monitored.executionId)}</p>`:''}<p>${esc(monitored.notice??'')}</p><button data-crisp-action="refresh-run">Refresh job status</button>${this.canResumeRun(monitored)?'<button data-crisp-action="resume-saved-run">Resume this saved SET</button>':''}<button data-crisp-action="open-run-pipeline" data-number="${esc(monitored.pipelineNumber)}">Open parent pipeline</button>${pipelineJobStepsHTML(monitored)}${this.runHistorySelection&&this.runJob?'<button data-crisp-action="monitor-own-run">Show current launch request</button>':''}${phases.length?`<ul aria-label="Reported execution phases">${phases.map(([name,value])=>`<li><strong>${esc(name)}:</strong> ${esc(typeof value==='object'?JSON.stringify(value):value)}</li>`).join('')}</ul>`:''}${monitored.error?`<p class="crisp-error" role="alert">${esc(typeof monitored.error==='string'?monitored.error:JSON.stringify(monitored.error))}</p>`:''}${monitored.errorType?`<p>Error type: ${esc(monitored.errorType)}</p>`:''}<details${this.runBusy?'':' open'}><summary>Job IDs, errors, results and preparation evidence</summary><pre tabindex="0" aria-label="Pipeline run evidence">${esc(JSON.stringify(monitored,null,2))}</pre></details>`:this.runHistorySelection?'<p>The selected receipt is not present in the current monitor scope. Choose a listed job.</p>':'<p>No job selected. Select an existing receipt above, or explicitly start a qualified set.</p>'}</section>`;
  }
  runNavigationHTML(components,numberedTree){
    const expanded=this.navigationExpanded;
    const group=(key,label,body,active=false)=>`<button class="crisp-composed-root crisp-directory-toggle${active?' selected':''}" data-crisp-action="toggle-navigation" aria-label="${label}" data-group="${key}" aria-expanded="${expanded[key]}" aria-controls="crisp-navigation-${key}">${icon('folder')}<span>${key==='composed'?'composed_datalake':label}</span><span class="crisp-directory-disclosure" aria-hidden="true">${expanded[key]?'▾':'▸'}</span></button><div class="crisp-directory-children" id="crisp-navigation-${key}" role="group" aria-label="${label}" ${expanded[key]?'':'hidden'}>${body}</div>`;
    const composed=`<div class="crisp-root-children">${components.map(row=>['framework_state','model_state'].includes(row.key)?`<div class="crisp-component-group"><button data-crisp-action="component" data-component="${row.key}" aria-pressed="${this.component===row.key&&this.stage==='all'&&!this.folder}" class="${this.component===row.key&&this.stage==='all'&&!this.folder?'selected':''}" ${row.available?'':'disabled'}>${icon('folder')}<span>${row.key}</span></button><div class="crisp-branches">${['raw','prepared'].map(stage=>`<button data-crisp-action="component" data-component="${row.key}" data-stage="${stage}" aria-label="${row.key} → ${stage}" aria-pressed="${this.component===row.key&&this.stage===stage}" class="${this.component===row.key&&this.stage===stage?'selected':''}" ${row.available?'':'disabled'}>${icon('folder')}<span>${stage}</span></button>`).join('')}</div></div>`:`<button data-crisp-action="component" data-component="${row.key}" aria-pressed="${this.component===row.key}" ${row.available?'':'disabled'} class="${this.component===row.key?'selected':''}">${icon('folder')}<span>${row.key}</span></button>`).join('')}</div>`;
    const syncControls=`<button data-crisp-action="composed-sync" ${this.composedSyncBusy?'disabled':''}>Sync</button><span role="status">${esc(this.composedSyncNotice??'Sync staged evaluators and pinned Git artifacts.')}</span>`;
    const pipelines=numberedTree;
    const runner=`<button data-crisp-action="open-run" aria-pressed="${this.runView&&!this.mediationView}" class="${this.runView&&!this.mediationView?'selected':''}">${icon('database')}<span>Run Pipelines</span></button>`;
    const mediation=`<button class="crisp-composed-root${this.mediationView?' selected':''}" data-crisp-action="open-mediation" aria-pressed="${this.mediationView}">${icon('folder')}<span>Pipeline Mediation</span></button>`;
    return `<nav class="crisp-components" aria-label="Datalake components"><h2>Composite datalake</h2>${group('composed','Composed datalake',composed+syncControls,!this.runView&&!this.pipelinesView&&this.component==='all'&&this.stage==='all'&&!this.folder)}${group('pipelines','Pipelines',pipelines,!this.runView&&this.pipelinesView)}${group('runner','Pipeline runner',runner,this.runView&&!this.mediationView)}${mediation}<p>Raw and prepared use separate dictionary branches. Original files remain unchanged.</p></nav>`;
  }
  pipelineTreeHTML(){
    if(this.config?.canonicalFamilyTableSupported&&this.familyTable)return `<div class="crisp-branches">${(this.familyTable.items??[]).map(row=>{
      const expanded=this.expandedPipelineFamilies.has(row.family),children=this.familyChildren.get(row.family)?.items??[];
      return `<button class="crisp-directory-toggle" data-crisp-action="toggle-pipeline-family" data-family="${esc(row.family)}" aria-expanded="${expanded}">${icon('folder')}<span>${esc(row.name)}</span></button>${expanded?`<div class="crisp-branches">${children.map(child=>`<button data-crisp-action="open-family-pipeline" data-id="${esc(child.id)}">${icon('folder')}<span>${esc(child.name)}</span></button>`).join('')}</div>`:''}`;
    }).join('')}</div>`;
    if(!this.config?.familyPipelineGroupingSupported)return `<div class="crisp-branches">${this.periods.map(row=>{const number=row.key.replace('window:pipeline-','');return `<button data-crisp-action="pipeline-folder" data-number="${esc(number)}" aria-pressed="${this.pipelinesView&&this.pipelineFolder===number}" class="${this.pipelinesView&&this.pipelineFolder===number?'selected':''}">${icon('folder')}<span>${esc(row.label)}</span></button>`;}).join('')}</div>`;
    return `<div class="crisp-branches">${this.numberedFamilyGroups(this.periods).map(({family,rows})=>{
      const expanded=this.expandedPipelineFamilies.has(family)||rows.some(row=>row.key==='window:pipeline-'+this.pipelineFolder);
      const leaf=row=>{if(row.kind==='reconciled-family-child')return `<button data-crisp-action="family-replacement" data-number="${esc(row.members[0].collection)}" data-identity="${esc(`${row.family}/${row.variant}/${row.key}`)}">${icon('folder')}<span>${esc(row.variant)} · ${esc(row.key)}</span></button>`;const number=row.key.replace('window:pipeline-','');return `<button data-crisp-action="pipeline-folder" data-number="${esc(number)}" aria-pressed="${this.pipelinesView&&this.pipelineFolder===number}" class="${this.pipelinesView&&this.pipelineFolder===number?'selected':''}">${icon('folder')}<span>${esc(row.label)}</span></button>`;};
      const children=rows.map(leaf).join('');
      return `<button class="crisp-directory-toggle" data-crisp-action="toggle-pipeline-family" data-family="${esc(family)}" aria-expanded="${expanded}">${icon('folder')}<span>${esc(family)}</span><span class="crisp-directory-disclosure" aria-hidden="true">${expanded?'▾':'▸'}</span></button>${expanded?`<div class="crisp-branches">${children}</div>`:''}`;
    }).join('')}</div>`;
  }
  runViewHTML(){
    const components=this.config?.components??['framework_state','model_state','notebooks','quantum_logs'].map(key=>({key,available:false}));
    const numberedTree=this.pipelineTreeHTML();
    const label=this.mediationView?'Pipeline Mediation':'Pipeline runner';
    const panel=this.mediationView?this.mediation.render(projectTableObservation(this.runTable?.catalog,this.tableObservation),this.workflowView,{state:this.runTable?.state??'loading',error:this.runTable?.error}):this.workflowPanelHTML();
    return `<section class="crisp-workspace" aria-label="CRISP data management"><h1 class="page-title" tabindex="-1">CRISP</h1><p class="subtitle">${label} · workflows</p>${this.renderSubsections()}<div class="crisp-grid">${this.runNavigationHTML(components,numberedTree)}<section class="crisp-browser" aria-label="${label}">${panel}</section></div></section>`;
  }
  async poll(id){
    if(this.disposed)return;
    try{
      const job=await this.client.call('job',{id});if(this.disposed)return;this.job=job;
      this.busy=['queued','running'].includes(this.job.state);this.notify();
      if(this.busy)this.timer=setTimeout(()=>void this.poll(id),1500);
      else if(this.job.analysisReady||(this.job.results??[]).some(row=>row.state==='complete')){
        this.notice=this.job.analysisReady?'Prepared JSON verified in the datalake and registered for analysis.':'Completed pipeline revisions are available for analysis. Other selected pipelines remain unresolved; see the preparation results.';
        this.onCatalogChange();
        if(this.pipelinesView&&!this.pipelinePicker){
          this.catalogScope=null;
          await this.refresh({cursor:this.inventoryCursors[this.inventoryPage-1],pageNumber:this.inventoryPage});
        }
        this.notify();}
    }catch(error){this.fail(error);}
  }
  async loadFairnessPlans(numbers,generation){
    if(this.config?.fairnessGenerationSupported!==true)return;
    const load=async(value,preparationOnly=false)=>{
      const number=String(value);
      try{
        const plan=await this.client.call('fairness-generation-plan',{pipelineNumber:number,...(preparationOnly?{preparationOnly:'true'}:{})});
        if(String(plan.pipelineNumber)!==number||!Number.isSafeInteger(plan.evaluatorFiles)||
          plan.evaluatorFiles<0||!Number.isSafeInteger(plan.missingFairness)||plan.missingFairness<0||plan.missingFairness>plan.evaluatorFiles||
          !fairnessScopeMatches(plan,preparationOnly)||
          (preparationOnly&&(plan.preparationOnly!==true||plan.fairnessGenerationScope!=='preparation-eligible'||
            !Number.isSafeInteger(plan.assignedEvaluatorFiles)||!Number.isSafeInteger(plan.queuedEvaluatorFiles)||
            plan.queuedEvaluatorFiles<0||plan.assignedEvaluatorFiles!==plan.evaluatorFiles+plan.queuedEvaluatorFiles)))
          throw new Error('Fairness-generation plan identity or counts changed.');
        return[number,{...plan,canGenerate:plan.canGenerate===true&&!(plan.blockers?.length)}];
      }catch(error){return[number,{pipelineNumber:number,canGenerate:false,blockers:[error.message]}];}
    };
    const eligible=numbers.filter(value=>{
      const row=this.rows().find(row=>row.id==='pipeline-folder:'+value);
      const count=row?.tableMetadata?.eligibleEvaluatorFiles??(String(this.pipelineFolder)===String(value)?this.inventory?.pipelineSummary?.preparationScope?.eligibleEvaluatorFiles:0);
      return Number.isSafeInteger(count)&&count>0;
    });
    const [plans,eligiblePlans]=await Promise.all([Promise.all(numbers.map(value=>load(value))),Promise.all(eligible.map(value=>load(value,true)))]);
    if(!this.disposed&&generation===this.generation){this.fairnessPlans=new Map(plans);this.eligibleFairnessPlans=new Map(eligiblePlans);}
  }
  fairnessRerunFacts(number){
    if(this.config?.fairnessRerunSupported!==true||!validPipelineNumber(String(number)))return null;
    const metadata=String(this.pipelineFolder)===String(number)?this.inventory?.pipelineSummary
      :this.rows().find(row=>row.id==='pipeline-folder:'+number)?.tableMetadata;
    const facts=metadata?.tableFacts,status=pipelineStatusRatio(metadata,'fairness');
    if(facts?.schema!=='pipeline-table-facts/v1'||!status||status.ratio===null||!Number.isSafeInteger(facts.fairness?.yes)
      ||!Number.isSafeInteger(facts.fairness?.expected)||facts.fairness.yes<0||facts.fairness.yes>=facts.fairness.expected
      ||typeof facts.fairness.unit!=='string'||!facts.fairness.unit.trim()
      ||!/^[a-f0-9]{64}$/.test(facts.source?.sha256??'')
      ||(facts.source.kind==='management-inventory'?facts.source.path!==`Pipeline_${number}/INVENTORY.md`
        :facts.source.path!=='PIPELINE.md'||!fairnessSourceMatches(facts.source,facts.source)))return null;
    return facts;
  }
  fairnessActionState(value){
    const number=String(value),matches=job=>String(job?.pipelineNumber)===number;
    this.pipelineExecutionStatuses();
    const execution=this.executionTracker.get(number);
    if(execution.state==='running')return {tone:'running',label:'Running',blocked:true};
    const ownPreflight=matches(this.fairnessJob)&&this.fairnessJob.state==='preflight'&&!this.fairnessJob.id;
    if(execution.blocked&&this.config?.pipelineRunMonitoringSupported===true&&!(ownPreflight&&execution.label==='Checking status'))return {tone:'warning',label:execution.label,blocked:true};
    const metadata=String(this.pipelineFolder)===number?this.inventory?.pipelineSummary
      :this.rows().find(row=>row.id==='pipeline-folder:'+number)?.tableMetadata;
    const checking=ownPreflight;
    const warning=checking||execution.state==='warning'&&Object.hasOwn(this.executionTracker.statuses,number)
      ||metadata?.lifecycle?.state==='blocked'||[this.fairnessPlans.get(number),this.eligibleFairnessPlans.get(number)].some(plan=>plan?.blockers?.length)
      ||this.status!=='ready'||this.busy||this.fairnessBusy||this.runBusy||this.disposed||!this.pipelinesView||this.pipelinePicker;
    return {tone:warning?'warning':'idle',label:checking?'Checking fairness…':'Re-run for fairness',blocked:false};
  }
  async rerunPipelineFairness(value=this.pipelineFolder){
    const number=String(value??''),facts=this.fairnessRerunFacts(number);
    if(this.disposed||this.busy||this.fairnessBusy||this.runBusy||this.status!=='ready'||!this.pipelinesView||this.pipelinePicker||!facts||this.fairnessActionState(number).blocked)return;
    const epoch=++this.fairnessEpoch;this.fairnessBusy=true;this.fairnessError=null;this.fairnessRerunSource=null;
    this.fairnessJob={pipelineNumber:number,kind:'fairness-generation',state:'preflight',analysisReady:false,
      notice:'Checking this exact Git-pinned saved source and any required restoration. Missing fairness only; no training, fresh experiment or automatic preparation.'};this.notify();
    try{
      const plan=await this.client.call('fairness-generation-plan',{pipelineNumber:number,sourceRef:structuredClone(facts.source)});
      if(this.disposed||epoch!==this.fairnessEpoch)return;
      if(String(plan.pipelineNumber)!==number||!fairnessSourceMatches(plan.sourceRef,facts.source)||plan.savedStateOnly!==true
        ||plan.fairnessRequested!==true||plan.targetMissingOnly!==true||typeof plan.canGenerate!=='boolean'
        ||typeof plan.restorationRequired!=='boolean'||!['native-saved-evaluator','historical-csv'].includes(plan.sourceKind)
        ||!Array.isArray(plan.blockers)||!plan.blockers.every(value=>typeof value==='string')
        ||!Number.isSafeInteger(plan.missingFairness)||plan.missingFairness<0||!Number.isSafeInteger(plan.evaluatorFiles)
        ||plan.evaluatorFiles<plan.missingFairness||plan.evaluatorFiles>facts.fairness.expected
        ||plan.missingFairness>facts.fairness.expected-facts.fairness.yes||!fairnessScopeMatches(plan,false))throw new Error('Fairness preflight source, counts or saved-state boundary changed.');
      const reconciliation=plan.action==='reconcile-publication'&&plan.publicationOnly===true&&plan.publicationRequired===true
        &&plan.missingFairness===0&&plan.gitMissingFairness===facts.fairness.expected-facts.fairness.yes
        &&Array.isArray(plan.targetSourceRefs)&&plan.targetSourceRefs.length===0&&Array.isArray(plan.reuseSourceRefs)
        &&plan.reuseSourceRefs.length>0&&plan.workSourceSets===plan.reuseSourceRefs.length
        &&Number.isSafeInteger(plan.linkedFairness)&&plan.linkedFairness>=plan.workSourceSets;
      if((plan.publicationOnly===true||plan.action==='reconcile-publication')&&!reconciliation)throw new Error('Fairness publication retry does not match the bound Git deficit and verified reuse plan.');
      if(!plan.canGenerate||plan.blockers.length||plan.missingFairness===0&&!reconciliation){
        this.fairnessBusy=false;this.fairnessJob={...this.fairnessJob,state:'blocked',sourceRef:plan.sourceRef,
          notice:[plan.restorationRequired?'Saved-state restoration is required before fairness generation.':'Saved-state fairness preflight did not admit execution.',plan.notice,...plan.blockers].filter(Boolean).join(' ')};
        this.notify();return;
      }
      if(this.fairnessRerunFacts(number)!==facts)throw new Error('Pipeline view changed during fairness preflight; retry from the current source.');
      if(this.fairnessActionState(number).blocked)throw new Error('An existing pipeline job is active or its status needs verification; no duplicate fairness job was requested.');
      this.fairnessRerunSource=structuredClone(plan.sourceRef);
      if(reconciliation){this.fairnessJob={...this.fairnessJob,state:'queued',publicationOnly:true,sourceRef:plan.sourceRef,
        notice:'Reusing verified source-bound fairness artifacts and retrying atomic Git publication only; no regeneration, training or client-side count changes.'};this.notify();}
      const job=await this.client.call('generate-numbered-pipeline-fairness',{}, {pipelineNumber:number,sourceRef:structuredClone(plan.sourceRef)});
      if(this.disposed||epoch!==this.fairnessEpoch)return;
      if(job.kind!=='fairness-generation'||String(job.pipelineNumber)!==number||typeof job.id!=='string'||!job.id
        ||job.analysisReady!==false||!fairnessScopeMatches(job,false)||!fairnessSourceMatches(job.sourceRef,plan.sourceRef))throw new Error('Fairness job identity or admitted source changed.');
      this.fairnessJob=job;this.notify();void this.pollFairness(job.id,number,epoch);
    }catch(error){if(!this.disposed&&epoch===this.fairnessEpoch){this.fairnessBusy=false;this.fairnessError=error.message;this.notify();}}
  }
  async generateNumberedPipelineFairness(value=this.pipelineFolder,preparationOnly=false){
    if(typeof preparationOnly!=='boolean')return;
    const number=String(value??''),plan=(preparationOnly?this.eligibleFairnessPlans:this.fairnessPlans).get(number);
    if(this.disposed||this.busy||this.fairnessBusy||this.status!=='ready'||!this.pipelinesView||this.pipelinePicker||
      !validPipelineNumber(number)||plan?.canGenerate!==true||plan.blockers?.length||!(plan.missingFairness>0)||this.fairnessActionState(number).blocked||
      (this.pipelineFolder===null?!this.rows().some(row=>row.id==='pipeline-folder:'+number):number!==String(this.pipelineFolder)))return;
    const epoch=++this.fairnessEpoch;this.fairnessBusy=true;this.fairnessError=null;this.fairnessRerunSource=null;
    this.fairnessJob={pipelineNumber:number,kind:'fairness-generation',state:'queued',analysisReady:false,
      ...(preparationOnly?{preparationOnly:true,fairnessGenerationScope:'preparation-eligible',assignedEvaluatorFiles:plan.assignedEvaluatorFiles,queuedEvaluatorFiles:plan.queuedEvaluatorFiles}:{}),
      notice:preparationOnly?'Generating fairness for preparation-eligible modes only; queued references are not processed. No training or automatic preparation.':'Generating fairness from saved results only; no training or automatic preparation.'};this.notify();
    try{
      const job=await this.client.call('generate-numbered-pipeline-fairness',{}, {pipelineNumber:number,...(preparationOnly?{preparationOnly:true}:{})});
      if(this.disposed||epoch!==this.fairnessEpoch)return;
      if(job.kind!=='fairness-generation'||String(job.pipelineNumber)!==number||typeof job.id!=='string'||!job.id||job.analysisReady!==false||
        !fairnessScopeMatches(job,preparationOnly))
        throw new Error('Fairness job identity changed.');
      this.fairnessJob=job;void this.pollFairness(job.id,number,epoch,preparationOnly);
    }catch(error){if(!this.disposed&&epoch===this.fairnessEpoch){this.fairnessBusy=false;this.fairnessError=error.message;this.notify();}}
  }
  async pollFairness(id,number,epoch=this.fairnessEpoch,preparationOnly=false){
    if(this.disposed||epoch!==this.fairnessEpoch)return;
    try{
      const job=await this.client.call('job',{id});
      if(this.disposed||epoch!==this.fairnessEpoch)return;
      if(job.id!==id||job.kind!=='fairness-generation'||String(job.pipelineNumber)!==number||job.analysisReady!==false||
        !fairnessScopeMatches(job,preparationOnly)||this.fairnessRerunSource&&!fairnessSourceMatches(job.sourceRef,this.fairnessRerunSource))
        throw new Error('Fairness job identity or analysis boundary changed.');
      this.fairnessJob=job;this.fairnessBusy=['queued','running'].includes(job.state);this.notify();
      if(this.fairnessBusy)this.fairnessTimer=setTimeout(()=>void this.pollFairness(id,number,epoch,preparationOnly),1500);
      else if(!this.runView){
        this.catalogScope=null;
        await this.refresh({cursor:this.inventoryCursors[this.inventoryPage-1],pageNumber:this.inventoryPage,failureOwner:'fairness',...(this.fairnessRerunSource?{metadataRefresh:true}:{})});
      }
    }catch(error){if(!this.disposed&&epoch===this.fairnessEpoch){this.fairnessBusy=false;this.fairnessError=error.message;this.notify();}}
  }
  async monitorFairnessJob(id,number){
    if(this.disposed||typeof id!=='string'||!id||id.length>256||!validPipelineNumber(number))return;
    clearTimeout(this.fairnessTimer);this.fairnessTimer=null;
    const epoch=++this.fairnessEpoch;
    if(this.fairnessJob?.id!==id||String(this.fairnessJob.pipelineNumber)!==number){
      this.fairnessRerunSource=null;
      this.fairnessJob={pipelineNumber:number,kind:'fairness-generation',state:'loading',analysisReady:false,
        notice:'Reading existing fairness job '+id+'. No new execution is requested.'};
    }
    this.fairnessBusy=true;this.fairnessError=null;this.notify();
    await this.pollFairness(id,number,epoch);
  }
  fairnessRunnerLinkHTML(number){
    const job=this.fairnessJob;
    if(job?.kind!=='fairness-generation'||String(job.pipelineNumber)!==String(number)||!validPipelineNumber(number)
      ||job.analysisReady!==false||!fairnessScopeMatches(job,false))return '';
    const accepted=typeof job.id==='string'&&Boolean(job.id)&&job.id.length<=256;
    if(!accepted&&(job.id!==undefined||!['preflight','blocked','queued'].includes(job.state)))return '';
    const query=new URLSearchParams(globalThis.location?.search??'');
    query.delete('fairnessJob');query.delete('fairnessPipeline');
    if(accepted){query.set('fairnessJob',job.id);query.set('fairnessPipeline',String(number));}
    return `<a href="?${esc(query.toString())}#crisp/run/${esc(number)}">Open in Pipeline Runner</a>${accepted?`<small>Job ID: ${esc(job.id)}</small>`:'<small>Preflight only · no job accepted.</small>'}`;
  }
  fairnessActionHTML(number){
    if(this.sourceCollectionDispatchBlocked(number))return '';
    const facts=this.fairnessRerunFacts(number),runnerLink=this.fairnessRunnerLinkHTML(number),state=this.fairnessActionState(number);
    if(facts)return `<button class="crisp-fairness-${state.tone}" data-crisp-action="rerun-pipeline-fairness" data-number="${esc(number)}" aria-label="${esc(state.label)} for Pipeline ${esc(number)}" title="${state.blocked?'Existing job is active or needs status verification; duplicate re-run is disabled. ':''}Preflight the exact saved source for ${esc(facts.fairness.expected-facts.fairness.yes)} missing fairness source sets; restore saved state first if needed. Local only; no training or fresh experiment." ${this.status==='ready'&&!this.busy&&!this.fairnessBusy&&!this.runBusy&&!state.blocked?'':'disabled'}>${esc(state.label)}</button>${runnerLink}`;
    return [false,true].map(preparationOnly=>{
      const plan=(preparationOnly?this.eligibleFairnessPlans:this.fairnessPlans).get(String(number));
      if(plan?.canGenerate!==true||plan.blockers?.length||!(plan.missingFairness>0))return '';
      return `<button class="crisp-fairness-${state.tone}" data-crisp-action="generate-numbered-pipeline-fairness${preparationOnly?'-eligible':''}" data-number="${esc(number)}" aria-label="Generate fairness${preparationOnly?' for preparation-eligible modes':''} for Pipeline ${esc(number)}" title="Derive fairness for ${esc(plan.missingFairness)} unlinked ${preparationOnly?'eligible ':''}saved evaluators; ${preparationOnly?'queued references are not processed; ':''}no retraining" ${this.status==='ready'&&!this.busy&&!this.fairnessBusy&&!state.blocked?'':'disabled'}>${state.blocked||state.label==='Checking fairness…'?esc(state.label):preparationOnly?'Generate fairness for preparation-eligible modes':'Generate fairness'}</button>`;
    }).join('')+runnerLink;
  }
  fairnessResultHTML(row){
    const id=row.receipt?.provider_id;
    const receipt=typeof id==='string'&&/^[A-Za-z0-9_-]+$/.test(id)?` · <a href="https://drive.google.com/file/d/${esc(id)}/view" target="_blank" rel="noopener noreferrer">Verified receipt</a>`:'';
    return `<p>${esc(row.sourceRef?.original_filename??row.label??row.sourceId??row.id??'Saved evaluator')} · ${esc(row.state??row.status??'')}${row.notice?`: ${esc(row.notice)}`:''}${receipt}</p>`;
  }
  fairnessJobHTML(){
    const job=this.fairnessJob;
    if(!job&&!this.fairnessError)return '';
    const publication=job?.publicationStatus,receipt=job?.publicationReceipt;
    const publicationHTML=(job?.publicationOnly===true?'<p>Publication-only reconciliation: reuse verified fairness artifacts; no regeneration or training.</p>':'')+(publication?`<p role="status">Git facts publication: ${esc(publication)}${receipt?.readback===true&&/^[a-f0-9]{40}$/.test(receipt.commit??'')?` · ${esc(receipt.commit)} · readback verified`:''}.</p>${publication==='failed'?`<p class="crisp-error" role="alert">${esc(job.publicationError??'Fairness artifacts are not yet reflected in the Git table facts.')}</p>`:''}`:'');
    return `<section class="crisp-status" aria-label="Fairness generation job" aria-live="polite"><h2>Fairness generation · Pipeline ${esc(job?.pipelineNumber??'')}</h2><div class="crisp-actions">${this.fairnessRunnerLinkHTML(job?.pipelineNumber)}</div><p>${esc(job?.state??'failed')} · Saved results only; no training. Prepare remains a separate action.</p>${this.fairnessError?`<p class="crisp-error" role="alert">${esc(this.fairnessError)}</p>`:''}${job?.notice?`<p>${esc(job.notice)}</p>`:''}${publicationHTML}${job?.progress?`<p>${esc(job.progress.completed)} / ${esc(job.progress.total)} sources verified · ${esc(job.progress.reused)} reused · ${esc(job.progress.generated)} generated · ${esc(job.progress.failed)} failed</p>`:''}${(job?.results??[]).map(row=>this.fairnessResultHTML(row)).join('')}</section>`;
  }
  async upload(){
    if(this.busy||!this.file)return;
    this.busy=true;this.error=null;this.notify();
    try{
      const result=await this.client.importFile(this.component,this.file,'day_'+this.storageDate.replaceAll('-',''));
      this.notice=result.status==='verified'?`Import verified in ${result.component} / ${result.storage_day}. Original filename preserved. Preparation is still required.`:result.notice;
      this.file=null;this.importOpen=false;this.busy=false;await this.refresh();
    }catch(error){this.fail(error);}
  }
  change(target){
    if(target.dataset?.crispField==='execution-log-set'){const row=(this.executionLog?.history??this.executionLogPage?.history)?.logs.find(row=>row.setId===target.value);if(row)void this.loadExecutionLogPage(row.firstCursor,row.setId);return true;}
    if(target.dataset?.crispField==='execution-log-follow'){this.executionLogFollow=target.checked===true;this.onChange({source:'run-history'});return true;}
    if(target.dataset.crispField==='workflow-sort'){
      if(this.runView&&this.workflowView.setSort(target.value))this.notify();
      return true;
    }
    const field=target.dataset.crispField;if(!field)return false;
    if(field==='family-option'){
      if(!this.config?.multiFamilyFilteringSupported)return false;
      const values=new Set((Array.isArray(this.family)?this.family:this.family==='all'?[]:[this.family]).map(familyFacetName));
      if(target.value==='all')values.clear();else if(target.checked)values.add(familyFacetName(target.value));else values.delete(familyFacetName(target.value));
      return this.change({dataset:{crispField:'family'},value:values.size?[...values]:'all'});
    }
    if(field==='workflow-select'){if(!this.runSettingsLocked()&&!this.workflowBatchActive){this.workflowBrowser.select(Number(target.dataset.number),target.checked);this.notify();}return true;}
    if(field==='workflow-fairness'){if(!this.runSettingsLocked()&&!this.workflowBatchActive){this.workflowBrowser.fairness=Boolean(target.checked);this.notify();}return true;}
    if(field==='run-history-execution'){
      const monitor=this.selectedTAEMonitor();
      if(!monitor||target.value&&!/^[A-Za-z0-9_-]{1,120}$/.test(target.value))return false;
      void monitor.refresh(this.runHistoryPipeline,{explicit:true,execution:target.value||null});
      return true;
    }
    if(field==='run-history-pipeline'){if(target.value!=='all'&&!validPipelineNumber(target.value))return false;this.runHistoryPipeline=target.value;this.runHistorySelection=null;this.runHistory=null;this.runHistoryError=null;this.runHistoryStale=false;this.pauseRunHistory();
      this.runHistoryChoiceMade=true;
      const tae=this.selectedTAEMonitor();
      if(tae){void tae.refresh(target.value);return true;}
      else this.pauseTAEMonitor();
      void this.loadRunHistory();return true;}
    if(field==='run-history-filter'){if(!['all','active','finished'].includes(target.value))return false;this.runHistoryFilter=target.value;this.notify();return true;}
    if(['run-backend','run-kind','run-pipeline','run-profile'].includes(field)){
      if(this.runSettingsLocked()||this.workflowBatchActive)return true;
      if(field==='run-backend'&&!['local','github'].includes(target.value)||field==='run-kind'&&!['regular','spectrum'].includes(target.value)||field==='run-pipeline'&&target.value!==''&&!validPipelineNumber(target.value)||field==='run-profile'&&target.value!==''&&!this.runProfiles().some(row=>row.id===target.value))return true;
      const property={'run-backend':'runBackend','run-kind':'runKind','run-pipeline':'runPipelineNumber','run-profile':'runProfileId'}[field],value=field==='run-pipeline'?(target.value===''?null:Number(target.value)):target.value||null;
      if(this[property]!==value){this[property]=value;this.runRequest=null;this.runError=null;this.syncRunProfile();this.notify();}return true;
    }
    if(field==='date'){this.storageDate=target.value;return true;}
    if(field==='file'){this.file=target.files?.[0]??null;this.notify();return true;}
    if(field==='batch-number'){this.batchNumber=target.value;this.invalidateBatch();this.notify();return true;}
    if(field==='batch-item'){
      if(this.status!=='ready')return true;
      const row=this.rows().find(item=>item.id===target.dataset.crispItemId&&(item.component??this.component)===target.dataset.component),binding=this.evaluatorBinding(row);
      if(!binding)return true;
      if(target.checked)this.batchSelection.set(this.batchKey(binding),{...binding});else this.batchSelection.delete(this.batchKey(binding));
      this.invalidateBatch();this.notify();return true;
    }
    if(field==='batch-all'){
      if(this.status!=='ready')return true;
      this.batchSelection.clear();if(target.checked)for(const row of this.rows()){const binding=this.evaluatorBinding(row);if(binding)this.batchSelection.set(this.batchKey(binding),{...binding});}
      this.invalidateBatch();this.notify();return true;
    }
    if(field==='assignment-number'){const binding=this.assignmentBinding();if(!binding||target.dataset.crispItemId!==binding.artifactId)return true;this.assignmentNumber=target.value;this.assignmentError=null;this.notify();return true;}
    if(field==='period'&&this.pipelinesView){if(this.pipelinePicker)return true;const number=/^window:pipeline-([1-9]\d{0,8})$/.exec(target.value)?.[1];void this.navigatePipelines(number??null);return true;}
    if(['directory-order','show-evaluators','show-runners','show-registry','artifact-scope','runs','family','allocator','environment','attack','scale','baseCapacity','period','execution'].includes(field))this.clearBatch();
    if(['show-evaluators','show-runners','show-registry','artifact-scope','runs','family','allocator','environment','attack','scale','baseCapacity','period','execution'].includes(field))this.resetAssignment();
    if(field==='directory-order'){if(!['newest','oldest'].includes(target.value))return true;this.scrollRevision++;this.directoryOrder=target.value;this.inventory=null;void this.refresh();return true;}
    if(['show-evaluators','show-runners','show-registry'].includes(field)){this[{'show-evaluators':'showEvaluators','show-runners':'showRunners','show-registry':'showRegistry'}[field]]=target.checked;this.item=null;this.inspection=null;this.inventory=null;void this.refresh();return true;}
    if(field==='artifact-scope'){void this.navigateScope(target.value==='pipeline'?'all':this.component,target.value==='pipeline'?'all':this.stage);return true;}
    if(['runs','family','allocator','environment','attack','scale','baseCapacity','period','execution'].includes(field)){this.scrollRevision++;this[field]=target.value;if(field!=='execution'){this.execution='all';this.pipelines=[];this.executionOptions=[];this.catalogScope=null;}this.browseFolders=!this.pipelinesView&&!this.hasFilters();this.artifactScope='component';this.executionIds.clear();this.item=null;this.inspection=null;this.inventory=null;void this.refresh();return true;}
    if(field==='pipeline'){if(this.status!=='ready'||!this.pipelines.some(row=>row.id===target.value&&!row.managementOnly))return true;
      if(target.checked)this.executionIds.add(target.value);else this.executionIds.delete(target.value);this.notify();return true;}
    if(field==='all-pipelines'){if(this.status==='ready')this.executionIds=target.checked?new Set(this.pipelines.filter(row=>!row.managementOnly).map(row=>row.id)):new Set();this.notify();return true;}
    return false;
  }
  click(target){
    const action=target.dataset.crispAction;if(!action)return false;
    if(action==='open-mediation'){void this.openMediation();return true;}
    if(action==='refresh-mediation'){if(this.mediationView)void this.mediation.refresh();return true;}
    if(action==='open-mediation-notebook'){if(this.mediationView)void this.mediation.openNotebook(target.dataset.id);return true;}
    if(action==='process-mediation'){if(this.mediationView){this.mediation.setCatalog(projectTableObservation(this.runTable?.catalog,this.tableObservation));void this.mediation.process(Number(target.dataset.number),target.dataset.execution??null);}return true;}
    const tae=this.selectedTAEMonitor();
    if(tae&&action==='refresh-run-history'){void tae.refresh(this.runHistoryPipeline,{explicit:true});return true;}
    if(tae&&action==='execution-log-latest'){void tae.refresh(undefined,{logSetId:null,logOffset:null});return true;}
    if(tae&&['execution-log-attack','execution-log-tab','execution-log-page'].includes(action)){
      const log=tae.snapshot?.log,history=log?.history;
      if(!validExecutionLogHistory(history))return true;
      if(action==='execution-log-page'){
        const direction=target.dataset.logDirection;
        const cursor=['firstCursor','previousCursor','nextCursor'].includes(direction)?history[direction]:null;
        if(cursor!=null&&log.setId)void tae.refresh(undefined,{logSetId:log.setId,logOffset:cursor});
      }else{
        const row=history.logs.find(item=>target.dataset.logSet?item.setId===target.dataset.logSet
          :executionLogTabKey(item.setId)===target.dataset.logTab);
        if(row?.firstCursor!=null)void tae.refresh(undefined,{logSetId:row.setId,logOffset:row.firstCursor});
      }
      return true;
    }
    if(action==='execution-log-attack'){
      if(this.executionLogPageBusy)return true;
      const setId=target.dataset.logSet,attack=target.dataset.logAttack,key=executionLogTabKey(setId);
      const group=this.executionLog?.setGroups?.[key];
      const member=Object.values(group?.allocators??{}).find(row=>row.setId===setId);
      if(!member?.attacks||!Object.hasOwn(member.attacks,attack))return true;
      const row=this.executionLog?.history?.logs?.find(row=>row.setId===setId&&row.firstCursor);
      this.executionLogAttack={jobId:this.executionLogJob()?.id,setId,attack};
      this.executionLogSelectedTab=key;this.executionLogTabJobId=this.executionLogJob()?.id;
      this.executionLogPage=null;
      if(row)void this.loadExecutionLogPage(row.firstCursor,setId);
      else{
        this.executionLogPage={...this.executionLog,state:'unavailable',text:'',setId:null};
        this.executionLogPageError='No saved output for the selected allocator and attack.';
      }
      this.onChange({source:'run-history'});return true;
    }
    if(action==='execution-log-tab'){
      this.executionLogAttack=null;
      const key=target.dataset.logTab;
      if(!executionLogTabKeys.includes(key)||this.executionLogPageBusy)return true;
      const history=this.executionLog?.history??this.executionLogPage?.history;
      const row=history?.logs?.find(row=>executionLogTabKey(row.setId)===key&&row.firstCursor&&(!target.dataset.logSet||row.setId===target.dataset.logSet));
      this.executionLogSelectedTab=key;this.executionLogTabJobId=this.executionLogJob()?.id;
      if(row)void this.loadExecutionLogPage(row.firstCursor,row.setId);
      this.onChange({source:'run-history'});
      return true;
    }
    if(action==='execution-log-page'){const log=this.executionLogPage??this.executionLog,key=target.dataset.logDirection;if(['firstCursor','previousCursor','nextCursor'].includes(key))void this.loadExecutionLogPage(log?.history?.[key],log?.setId);return true;}
    if(action==='execution-log-latest'){this.executionLogAttack=null;this.executionLogSelectedTab=null;this.executionLogTabJobId=null;this.executionLogPageEpoch++;this.executionLogPage=null;this.executionLogPageBusy=false;this.executionLogPageError='';void this.loadExecutionLog();this.onChange({source:'run-history'});return true;}
    if(action==='toggle-pipeline-family'){const family=target.dataset.family;if(this.expandedPipelineFamilies.has(family))this.expandedPipelineFamilies.delete(family);else{this.expandedPipelineFamilies.add(family);if(this.canonicalFamilyOverview())void this.loadFamilyChildren(family);}this.notify();return true;}
    if(action==='inspect-family-child'){void this.inspectFamilyChild(target.dataset.id);return true;}
    if(action==='open-family-pipeline'){void this.openFamilyPipeline(target.dataset.id);return true;}
    if(action==='open-family-state-type'){void this.openFamilyStateType(target.dataset.type);return true;}
    if(action==='family-state-retry'){void this.openFamilyStateType(this.familyStateBrowser.type,{cursor:this.familyInventoryCursor,retry:true});return true;}
    if(action==='family-state-page'){void this.openFamilyStateType(this.familyStateBrowser.type,{cursor:Number(target.dataset.cursor)});return true;}
    if(action==='open-family-state'){void this.inspectFamilyState(target.dataset.id);return true;}
    if(action==='back-family-state'){this.backFamilyState();return true;}
    if(action==='inspect-reconciled-child'){void this.inspectReconciledChild(target.dataset.id);return true;}
    if(action==='inspect-family-source'){this.inspectFamilySource(target.dataset.id);return true;}
    if(action==='family-replacement'){void this.openFamilyReplacement(target.dataset.number,target.dataset.identity);return true;}
    if(action==='retry-family'){void this.loadFamilyChildren(target.dataset.family);return true;}
    if(action==='toggle-run-pipeline'){const identity=target.dataset.id;if(this.expandedRunPipelines.has(identity))this.expandedRunPipelines.delete(identity);else this.expandedRunPipelines.add(identity);this.notify();return true;}
    if(action==='workflow-toggle-details'){if(this.runView&&this.workflowView.setExpanded(target.dataset.group??Number(target.dataset.number),target.dataset.expanded!=='true'))this.notify();return true;}
    if(action==='workflow-list-previous'||action==='workflow-list-next'){const selected=this.mediationView?this.mediation.selection:null;if(this.runView&&this.workflowView.movePage(action==='workflow-list-next'?1:-1,selected?.periods??this.runTable?.periods??this.runPeriods,selected?.catalog??this.runTable?.catalog??this.workflowView.index))this.notify();return true;}
    if(action==='workflow-open'){void this.openWorkflow(target.dataset.number);return true;}
    if(action==='workflow-home'){this.runObjectEpoch++;this.runObject=null;this.runObjectArtifact=null;this.workflowBrowser.home();return true;}
    if(action==='workflow-reconstruct'||action==='workflow-resume'){void this.runWorkflow(action==='workflow-resume'?'resume':'reconstruct');return true;}
    if(action==='workflow-retry'){if(this.runRequest?.operation)void this.runWorkflow(this.runRequest.operation);return true;}
    if(action==='workflow-prepare'){void this.prepareWorkflowSelected();return true;}
    if(action==='composed-sync'){void this.syncComposedPipeline(this.pipelineFolder??(validPipelineNumber(this.runHistoryPipeline)?this.runHistoryPipeline:this.composedPipeline));return true;}
    if(action==='toggle-navigation'){const key=target.dataset.group;if(Object.hasOwn(this.navigationExpanded,key)){this.navigationExpanded[key]=!this.navigationExpanded[key];if(this.navigationExpanded[key]&&key==='composed'){const pipeline=this.pipelineFolder??this.runHistoryPipeline;this.composedPipeline=pipeline;void this.navigateScope('all','all').then(()=>this.syncComposedPipeline(pipeline));}else if(this.navigationExpanded[key]&&key==='pipelines')void this.navigatePipelines();else this.notify();}return true;}
    if(action==='open-run-pipeline'){void this.openWorkflow(target.dataset.number??this.runPipelineNumber);return true;}
    if(action==='close-run-pipeline'){this.runObjectEpoch++;this.runObject=null;this.runObjectArtifact=null;this.runObjectError=null;this.workflowBrowser.home();this.notify();return true;}
    if(action==='choose-run-pipeline'&&!this.runSettingsLocked()){this.runPipelineNumber=Number(target.dataset.number);this.runRequest=null;this.syncRunProfile();this.notify();return true;}
    if(action==='prepare-run-pipeline'){if(this.workflowBrowser.number===null)void this.prepareRunPipeline();else if(this.workflowBrowser.selection.has(this.runObject?.number))void this.prepareWorkflowSelected();return true;}
    if(action==='resume-saved-run'){void this.resumeSavedRun();return true;}
    if(action==='inspect'&&this.runView&&this.runObject){const artifact=this.runObject.document.summary.preparedReferences?.find(row=>row.receipt?.provider_id===target.dataset.id);if(artifact){this.runObjectArtifact=artifact;this.notify();return true;}}
    if(action==='open-run'){void this.openRun();return true;}
    if(action==='start-run'){void this.runPipeline();return true;}
    if(action==='close-run'){this.runView=false;this.mediationView=false;this.runOpen=false;this.pauseRunHistory();this.notify();return true;}
    if(action==='refresh-run'){if(this.runHistorySelection)void this.loadRunHistory();else if(this.runJob?.id){clearTimeout(this.runTimer);this.runError=null;void this.pollRun(this.runJob.id);}return true;}
    if(action==='refresh-run-history'){void this.loadRunHistory();return true;}
    if(action==='monitor-run'){if(this.runHistory?.jobs.some(job=>job.id===target.dataset.jobId)){this.runHistorySelection=target.dataset.jobId;void this.loadExecutionLog();this.notify();}return true;}
    if(action==='monitor-own-run'){this.runHistorySelection=null;void this.loadExecutionLog();this.notify();return true;}
    if(action==='sort-table'){void this.sortTable(target.dataset.sortBy);return true;}
    if(['component','stage','pipeline-artifacts'].includes(action))this.clearBatch();
    if(action==='batch-clear'){this.clearBatch();this.notify();}
    if(action==='batch-assign')void this.assignBatch();
    if(action==='batch-remove')void this.assignBatch({remove:true});
    if(action==='pipelines-root')void this.navigatePipelines();
    if(action==='pipeline-folder')void this.navigatePipelines(target.dataset.number);
    if(action==='pipeline-add'&&this.pipelineFolder)void this.navigatePipelines(this.pipelineFolder,{picker:true});
    if(action==='pipeline-add-cancel'&&this.pipelineFolder)void this.navigatePipelines(this.pipelineFolder);
    if(action==='composed-root')void this.navigateScope('all','all');
    if(action==='component')void this.navigateScope(target.dataset.component,target.dataset.stage??'all');
    if(action==='stage')void this.navigateScope(this.component,target.dataset.stage);
    if(action==='prepare-selection')void this.prepareSelection();
    if(action==='assign-pipeline'&&target.dataset.crispItemId===this.assignmentBinding()?.artifactId)void this.assignPipeline();
    if(action==='select-prepared'){const row=this.rows().find(row=>row.id===target.dataset.id),id=row?.pipeline?.id;
      if(this.status==='ready'&&this.pipelines.some(pipeline=>pipeline.id===id&&!pipeline.managementOnly)){this.executionIds.add(id);this.notify();}}
    if(action==='browse')void this.browse(target.dataset.id);
    if(action==='inspect')void this.inspect(target.dataset.id);
    if(action==='inspect-pipeline-source')void this.inspectPipelineSource(target.dataset.id);
    if(action==='pipeline-artifacts'){
      const row=this.pipelines.find(item=>item.id===target.dataset.id);
      if(this.status==='ready'&&row?.componentCounts?.[target.dataset.component]>0){
        this.execution=row.id;void this.navigateScope(target.dataset.component,'raw');
      }
    }
    if(action==='refresh')void this.refresh({fresh:true,...(this.composedClient&&this.client===this.composedClient?{cursor:this.inventoryCursors[this.inventoryPage-1],pageNumber:this.inventoryPage}:{})});
    if(action==='update-family-names')void this.updateFamilyNames();
    if(action==='more')void this.refresh({append:true});
    if(action==='inventory-next')void this.changeInventoryPage(1);
    if(action==='inventory-previous')void this.changeInventoryPage(-1);
    if(action==='import'){this.importOpen=true;this.notify();}
    if(action==='cancel-import'){this.importOpen=false;this.file=null;this.notify();}
    if(action==='upload')void this.upload();
    if(action==='prepare'||action==='register')void this.manage(action);
    if(action==='prepare-numbered-pipeline')void this.prepareNumberedPipeline(target.dataset.number??this.pipelineFolder);
    if(action==='rerun-pipeline-fairness')void this.rerunPipelineFairness(target.dataset.number??this.pipelineFolder);
    if(action==='generate-numbered-pipeline-fairness')void this.generateNumberedPipelineFairness(target.dataset.number??this.pipelineFolder);
    if(action==='generate-numbered-pipeline-fairness-eligible')void this.generateNumberedPipelineFairness(target.dataset.number??this.pipelineFolder,true);
    return true;
  }
  render(){
    if(this.runView)return this.runViewHTML();
    const allRows=this.rows(),info=this.inspection,overview=this.pipelinesView&&!this.pipelineFolder;
    const canonicalOverview=this.canonicalFamilyOverview();
    const composedInventory=Boolean(this.composedClient&&this.client===this.composedClient&&!this.pipelinesView);
    const familyOverview=overview&&this.config?.familyPipelineGroupingSupported===true;
    const familyGroups=canonicalOverview?this.canonicalFamilyRows().map(row=>({...row,rows:this.familyChildren.get(row.family)?.items??[]})):familyOverview?this.numberedFamilyGroups(allRows):[];
    const total=overview?(familyOverview?familyGroups.length:allRows.length):this.inventory?.totalItems,pageSize=overview?10:100;
    const pages=Number.isSafeInteger(total)?Math.max(1,Math.ceil(total/pageSize)):null;
    const page=overview?Math.min(this.pipelineListPage,pages):this.inventoryPage;
    if(overview&&this.status==='ready')this.pipelineListPage=page;
    const visibleFamilies=familyGroups.slice((page-1)*pageSize,page*pageSize);
    const rows=familyOverview?visibleFamilies.flatMap(group=>group.rows):overview?allRows.slice((page-1)*pageSize,page*pageSize):allRows;
    const paged=overview?pages>1:this.inventory?.nextPage||page>1,nextPage=overview?page<pages:Boolean(this.inventory?.nextPage);
    const pagination=where=>paged?`<nav class="crisp-actions" aria-label="${overview?'Pipeline':'Inventory'} pages ${where}"><button data-crisp-action="inventory-previous" ${page>1&&this.status==='ready'&&!this.busy?'':'disabled'}>Previous page</button><span role="status">Page ${page}${pages?' of '+pages:''} · ${rows.length} ${overview?'pipelines':'items'} on this page${Number.isSafeInteger(total)?' · '+total+' matching '+(overview?'pipelines':'items'):''}</span><button data-crisp-action="inventory-next" ${nextPage&&this.status==='ready'&&!this.busy?'':'disabled'}>Next page</button></nav>`:'';
    const sortHeader=(key,label)=>`<th aria-sort="${this.sortBy===key?(this.sortOrder==='asc'?'ascending':'descending'):'none'}"><button class="crisp-sort-header" data-crisp-action="sort-table" data-sort-by="${key}" aria-label="Sort by ${label} ${this.sortBy===key&&this.sortOrder==='asc'?'descending':'ascending'}" ${this.busy?'disabled':''}>${label}${this.sortBy===key?(this.sortOrder==='asc'?' ↑':' ↓'):''}</button></th>`;
    const showDatedDirectory=this.pipelinesView&&this.pipelineFolder!==null;
    const familyType=familyStateTypes.find(item=>item.key===this.familyStateBrowser.type);
    const familyFolders=canonicalOverview&&this.familyStateBrowser.pipeline&&!familyType;
    const tableColumns=canonicalOverview?9:composedInventory?6:showDatedDirectory?14:13;
    const tableHeaders=canonicalOverview?sortHeader('name',this.familyStateBrowser.pipeline?'Name':'Family')+sortHeader('runs','Runs')+sortHeader('frames','Frames')+'<th scope="col">Config</th>'+sortHeader('size','Size')+'<th scope="col">Prep Set</th><th scope="col">Git</th><th scope="col">Drive</th><th scope="col">Server</th>'
      :composedInventory?sortHeader('name','Name')+sortHeader('family','Family')+sortHeader('frames','Frames')+'<th scope="col">Config</th>'+sortHeader('size','Size')+sortHeader('actions','Actions')
      :sortHeader('name','Name')+(showDatedDirectory?sortHeader('datedDirectory','Dated directory'):'')+sortHeader('replay','Replay')
        +sortHeader(this.pipelinesView?'runs':'pipeline',this.pipelinesView?'Runs':'Pipeline')+sortHeader('family','Family')+sortHeader('frames','Frames')
        +sortHeader('spectrum','Spectrum')+sortHeader('fairness','Fairness')+sortHeader('complete','Complete')+sortHeader('prepared','Prepared')
        +sortHeader('running','Running')+sortHeader('status','Status')+sortHeader(this.stage==='prepared'?'purposes':'size',this.stage==='prepared'?'Analysis purposes':'Size')+sortHeader('actions','Actions');
    const replayHTML=row=>{const replay=tableReplay(row,this.tableReplayIndex),evidence=row.tableMetadata?.replayEvidence,basis=row.tableMetadata?.bases?.replay??'Recorded replay modes only; not a completeness assertion';return `<td title="${esc(basis)}">${esc(replay??(row.artifactKind==='source-document'?'N/A':'Not recorded'))}${evidence?.conflict?' <small role="note">⚠ conflict</small>':evidence?.recordedRuntimeReplay&&!evidence.declaredReplay?' <small role="note">(runtime)</small>':''}</td>`;};
    const loadedBindings=rows.map(row=>this.evaluatorBinding(row)).filter(Boolean),selectedVersions=new Set([...this.batchSelection.values()].map(binding=>binding.evaluatorId));
    const batchHTML=`<section class="crisp-batch" aria-label="Assign selected evaluator items"><div class="crisp-actions"><label><input type="checkbox" data-crisp-field="batch-all" ${loadedBindings.length&&loadedBindings.every(binding=>this.batchSelection.has(this.batchKey(binding)))?'checked':''} ${loadedBindings.length&&this.status==='ready'?'':'disabled'}> Select all loaded evaluators</label><span>${this.batchSelection.size} items selected · ${selectedVersions.size} unique evaluator versions</span><button data-crisp-action="batch-clear" ${this.batchSelection.size?'':'disabled'}>Clear selection</button><label for="crisp-batch-number">Pipeline number <input id="crisp-batch-number" type="number" min="1" max="999999999" step="1" data-crisp-field="batch-number" value="${esc(this.batchNumber)}" ${this.busy?'disabled':''}></label><button class="primary" data-crisp-action="batch-assign" ${this.batchSelection.size&&validPipelineNumber(this.batchNumber)&&!this.busy&&this.status==='ready'?'':'disabled'}>${this.pipelinesView?'Move to pipeline number':'Apply pipeline number'}</button>${this.pipelinesView?`<button data-crisp-action="batch-remove" ${this.batchSelection.size&&!this.busy&&this.status==='ready'?'':'disabled'}>Remove assignment</button>`:''}</div>${this.batchState==='checking'?'<p role="status">Verifying every selected physical evaluator item before one batch assignment…</p>':this.batchState==='saving'?'<p role="status">Saving one batch assignment…</p>':''}${this.batchNotice?`<p role="status">${esc(this.batchNotice)}</p>`:''}${this.batchError?`<p class="crisp-error" role="alert">${esc(this.batchError)}</p>`:''}<small>Loaded eligible evaluator items only; unseen pages are not selected. Selection and typing do not write.</small></section>`;
    const batchCheckbox=row=>{const binding=this.evaluatorBinding(row);return binding?`<input class="crisp-evaluator-check" type="checkbox" data-crisp-field="batch-item" data-crisp-item-id="${esc(binding.artifactId)}" data-component="${esc(binding.component)}" aria-label="Select evaluator ${esc(row.name??binding.artifactId)}" ${this.batchSelection.has(this.batchKey(binding))?'checked':''} ${this.status==='ready'?'':'disabled'}>`:'';};
    const editingHTML=!this.pipelinesView?batchHTML:!this.pipelineFolder?'':this.pipelinePicker?`<section class="crisp-batch" aria-label="Add evaluator items"><strong>Destination: Pipeline ${esc(this.pipelineFolder)}</strong><p>Choose evaluator items across the datalake. Adding an already assigned item moves its assignment; raw files are unchanged.</p><label><input type="checkbox" data-crisp-field="batch-all" ${loadedBindings.length&&loadedBindings.every(binding=>this.batchSelection.has(this.batchKey(binding)))?'checked':''} ${loadedBindings.length&&this.status==='ready'&&!this.busy?'':'disabled'}> Select all loaded evaluators</label><span>${this.batchSelection.size} items selected</span><button class="primary" data-crisp-action="batch-assign" ${this.batchSelection.size&&!this.busy&&this.status==='ready'?'':'disabled'}>Add selected to Pipeline ${esc(this.pipelineFolder)}</button><button data-crisp-action="pipeline-add-cancel" ${this.busy?'disabled':''}>Cancel</button>${this.batchError?`<p role="alert" class="crisp-error">${esc(this.batchError)}</p>`:''}${this.batchState==='saving'?'<p role="status">Saving selected assignments…</p>':''}</section>`:batchHTML.replace('Remove assignment','Remove from Pipeline '+esc(this.pipelineFolder));
    const assignmentBinding=this.pipelinePicker?null:this.assignmentBinding();
    const assignmentEditor=assignmentBinding?`<div class="crisp-assignment"><label for="crisp-assignment-number">Pipeline number <input id="crisp-assignment-number" type="number" min="1" max="999999999" step="1" data-crisp-field="assignment-number" data-crisp-item-id="${esc(assignmentBinding.artifactId)}" value="${esc(this.assignmentNumber)}" ${this.busy?'disabled':''}></label><button data-crisp-action="assign-pipeline" data-crisp-item-id="${esc(assignmentBinding.artifactId)}" ${validPipelineNumber(this.assignmentNumber)&&!this.busy&&this.status==='ready'?'':'disabled'}>${this.assignmentState==='saving'?'Saving assignment…':'Save pipeline number'}</button><small>${esc(assignmentBinding.assignmentStatus)} · ${esc(assignmentBinding.evaluatorId)}${this.assignmentState==='saved'?' · Saved and verified':''}</small>${this.assignmentError?`<p class="crisp-error" role="alert">${esc(this.assignmentError)}</p>`:''}</div>`:'';
    const selectedEvaluator=this.execution!=='all'?this.pipelines.find(row=>row.id===this.execution):null;
    const selectedParent=selectedEvaluator??(this.period!=='all'?(this.pipelines.find(row=>row.windowKey===this.period||'window:'+(row.pipelineGroupId??row.pipelineGroup?.id)===this.period)??this.periods.find(row=>row.key===this.period&&row.pipelineGroup)):null);
    const selectedEvidence=selectedParent?`<section class="crisp-selection" aria-label="Selected pipeline evidence">${pipelineGroupHTML(selectedParent)}${selectedEvaluator?`<strong>${selectedEvaluator.pipelineGroup?'Exact evaluator: ':''}${esc(executionLabel(selectedEvaluator))}</strong>${statusHTML(selectedEvaluator)}${selectedHierarchyHTML(selectedEvaluator)}${windowHTML(selectedEvaluator)}<small>Fairness indicator describes this entry's linked inventory. Reruns are separate dated executions; source data is never overwritten.</small>`:''}</section>`:'';
    const stampDetails=windowHTML({...this.item,...info?.metadata});
    const facetHTML=(field,label,values)=>{
      const normalize=value=>field==='attack'&&this.config?.multiFamilyFilteringSupported?String(value).toLowerCase():value;
      const current=normalize(this[field]),visible=[...new Set(values.map(normalize))];
      if(current!=='all'&&!visible.some(value=>String(value)===current))visible.push(current);
      return `<label for="crisp-${field}">${label} <select id="crisp-${field}" data-crisp-field="${field}"><option value="all"${selected(current,'all')}>All</option>${visible.filter(value=>String(value).trim().toLowerCase()!=='all').map(value=>`<option value="${esc(String(value))}"${selected(current,String(value))}>${esc(field==='baseCapacity'?(value===true||value==='true'?'Y':value===false||value==='false'?'N':value):value)}</option>`).join('')}</select></label>`;
    };
    const registered=info?.documentSchema==='prepared-pipeline-dataset/v1'&&info.contentVerified&&!info.canRegister;
    const canImport=this.component!=='all'&&this.config?.components.find(row=>row.key===this.component)?.importSupported;
    const components=this.composedClient?.components??this.config?.components??['framework_state','model_state','notebooks','quantum_logs'].map(key=>({key,available:false}));
    const rawBreadcrumbs=this.inventory?.breadcrumbs??[];
    const componentIndex=rawBreadcrumbs.findIndex((row,n)=>row.name===this.component&&rawBreadcrumbs[n-1]?.name==='quantum_data_lake');
    const breadcrumbs=this.pipelinesView?[{id:'pipelines',name:'Pipelines'},...(this.pipelineFolder?[{id:'pipeline-folder:'+this.pipelineFolder,name:'Pipeline '+this.pipelineFolder}]:[]),...(this.pipelinePicker?[{name:'Add items'}]:[])]:[{id:'composed_datalake',name:'composed_datalake'},...(componentIndex>=0?rawBreadcrumbs.slice(componentIndex):rawBreadcrumbs.filter(row=>!['quantum_data_lake','composed_datalake'].includes(row.name)))];
    if(breadcrumbs.length===1&&this.component!=='all')breadcrumbs.push({id:'component:'+this.component,name:this.component},...(this.stage!=='all'?[{id:'dictionary:'+this.component+':'+this.stage,name:this.stage}]:[]),...(this.folder?[{name:this.folder}]:[]));
    const retainedOption=(value,options,key,label)=>value!=='all'&&!options.some(row=>row[key]===value)?`<option value="${esc(value)}" selected>${esc(label)} · outside current scope</option>`:'';
    const pipelineRows=rows=>[...rows].sort((a,b)=>(a.grain==='reported-workflow-group'?-1:0)-(b.grain==='reported-workflow-group'?-1:0)).map(row=>`<li><label>${row.managementOnly?'':`<input type="checkbox" data-crisp-field="pipeline" value="${esc(row.id)}" ${this.executionIds.has(row.id)?'checked':''} ${this.status==='ready'&&!this.busy?'':'disabled'}>`}<span><strong>${esc(groupLabel(row.label??row.id))}</strong><small>${esc(runsText(row))} · ${esc(row.family?.label??'Unknown / unassigned family')} · ${esc(row.artifactCount??'Unrecorded')} linked artifacts${row.prepared?' · Prepared JSON exists':''}</small>${statusHTML(row)}</span></label>${row.canPrepare?'':`<p class="crisp-blocker">${row.managementOnly?'Analysis preparation not ready':'Preparation blocked'}: ${esc((row.blockers??[]).map(value=>typeof value==='string'?value:value?.notice??value?.reason??value?.code??'Unresolved source evidence').join('; ')||'Required source evidence is unavailable.')}</p>`}</li>`).join('');
    const selectable=this.pipelines.filter(row=>!row.managementOnly);
    const monitoring=this.pipelines.filter(row=>row.managementOnly);
    const summary=this.pipelinesView&&this.pipelineFolder&&!this.pipelinePicker?this.inventory?.pipelineSummary:null;
    const records=monitoring.length?`<p>${monitoring.length} source-bound management entries. Workflow groups, processes and saved versions are different units; do not add their counts. Reports retain their original as-of times, not a claim of live VM monitoring.</p><ul data-crisp-scroll-key="monitoring">${pipelineRows(monitoring)}</ul>`:'';
    const monitoringHTML=summary||monitoring.length?`<section class="crisp-pipelines" aria-label="Pipeline management and monitoring"><h2>Pipeline inventory and CRISP status</h2>${pipelineInventorySummaryHTML(summary?{...summary,showPrepareAction:summary.canPrepare===true&&!this.sourceCollectionDispatchBlocked(this.pipelineFolder),canPrepare:summary.canPrepare===true&&!this.sourceCollectionDispatchBlocked(this.pipelineFolder)&&this.status==='ready'&&!this.busy}:null)}${summary&&records?`<details><summary>Source-bound records (${monitoring.length})</summary>${records}</details>`:records}</section>`:'';
    const preparationHTML=`<details class="crisp-preparation"><summary>Prepare pipelines</summary><section class="crisp-pipelines" aria-label="Pipeline executions"><div class="crisp-actions"><label><input type="checkbox" data-crisp-field="all-pipelines" ${selectable.length&&selectable.every(row=>this.executionIds.has(row.id))?'checked':''} ${this.status==='ready'&&selectable.length&&!this.busy?'':'disabled'}>Select all matching pipelines</label><span>${this.executionIds.size} selected</span><button class="primary" data-crisp-action="prepare-selection" ${this.executionIds.size&&this.status==='ready'&&!this.busy?'':'disabled'}>Prepare selected pipelines · replace prepared JSON</button></div><p>All collected data is visible for management. Only source-bound whole executions can be selected for preparation. Replacement affects derived prepared JSON, not raw originals.</p><ul data-crisp-scroll-key="preparation">${pipelineRows(selectable)||`<li role="status">${this.status==='loading'?'Reading pipeline executions…':'No matching pipeline executions.'}</li>`}</ul>${this.pipelineDiscovery?.notice?`<p role="status">${esc(this.pipelineDiscovery.notice)}</p>`:''}${this.pipelineDiscovery?.findings?.length?`<details><summary>Pipeline discovery findings (${this.pipelineDiscovery.findings.length})</summary><ul>${this.pipelineDiscovery.findings.map(finding=>`<li>${esc(typeof finding==='string'?finding:JSON.stringify(finding))}</li>`).join('')}</ul></details>`:''}</section></details>`;
    const directoryOrderHTML=this.browseFolders?`<label class="crisp-directory-order" for="crisp-directory-order">Date order <select id="crisp-directory-order" data-crisp-field="directory-order" ${this.busy||this.status==='loading'?'disabled':''}><option value="newest"${selected(this.directoryOrder,'newest')}>Newest first</option><option value="oldest"${selected(this.directoryOrder,'oldest')}>Oldest first</option></select></label>`:'';
    const prepareTitle=this.pipelineFolder?'Prepares all complete capacity modes with source-bound fairness; incomplete modes remain assigned reference-only queue entries.':'Open a pipeline or choose its Pipeline number to prepare its output for analysis.';
    const pipelineTools=this.pipelinesView?`${this.pipelineFolder&&!this.sourceCollectionDispatchBlocked(this.pipelineFolder)?`<button data-crisp-action="${this.pipelinePicker?'pipeline-add-cancel':'pipeline-add'}" ${this.busy?'disabled':''}>${this.pipelinePicker?'Cancel adding items':'Add items'}</button>`:''}${!this.pipelinePicker&&summary?.canPrepare===true&&!this.sourceCollectionDispatchBlocked(this.pipelineFolder)?`<button class="primary" data-crisp-action="prepare-numbered-pipeline" aria-label="Prepare Pipeline ${esc(this.pipelineFolder)}" title="${esc(prepareTitle)}" ${this.status==='ready'&&!this.busy?'':'disabled'}>Prepare</button>`:''}${this.pipelineFolder&&!this.pipelinePicker?this.fairnessActionHTML(this.pipelineFolder):''}`:'';
    const numberedTree=this.pipelineTreeHTML();
    const prepareRowHTML=row=>{
      const number=String(row.id).slice('pipeline-folder:'.length),metadata=row.tableMetadata;
      if(this.sourceCollectionDispatchBlocked(number))return this.sourceCollectionLinksHTML(number)||'<small role="alert">Source reconciliation invalid; original navigation retained, aggregate dispatch blocked.</small>';
      const candidate=preparationComplete(metadata)===true&&preparationFairness(metadata)===true,check=this.preparationChecks.get(number);
      const readiness=metadata?.workflowStatus?.readiness;
      const reason=readiness?.state==='import'?'Preparation blocked: evaluator identities and an eligible preparation target are not bound. '+readiness.nextAction:preparationComplete(metadata)!==true?typeof metadata?.preparationComplete==='boolean'?'No complete capacity mode is eligible for preparation.':'Configuration inventory is incomplete.':preparationFairness(metadata)!==true?'Fairness evidence is not recorded.':'Checks the complete-mode preparation scope; table filters do not limit the pipeline.';
      const blocked=check?.missingFairness?'Unresolved fairness links: '+check.missingFairness+' of '+check.evaluatorFiles+(check.modeScoped?' eligible':'')+' evaluators.':check?.blockers?.join(' ');
      const scope=Number.isSafeInteger(metadata?.eligibleEvaluatorFiles)&&Number.isSafeInteger(metadata?.queuedEvaluatorFiles)?`<small>${esc(metadata.eligibleEvaluatorFiles)} eligible · ${esc(metadata.queuedEvaluatorFiles)} queued references</small>`:'';
      return `<div class="crisp-row-preparation">${candidate&&check?.ready===true?`<button class="primary" data-crisp-action="prepare-numbered-pipeline" data-number="${esc(number)}" aria-label="Prepare Pipeline ${esc(number)}" title="Prepare the qualified scope; incomplete modes stay queued" ${this.status==='ready'&&!this.busy?'':'disabled'}>Prepare</button>`:''}${scope}${this.fairnessActionHTML(number)}${check?.blockers?.length?`<small class="crisp-blocker" role="status" title="${esc(check.blockers.join(' '))}">${esc(blocked)}</small>`:!candidate?`<small class="crisp-blocker" title="${esc(reason)}">${esc(readiness?.state==='import'?'Evaluator binding needed.':reason)}</small>`:check?.ready!==true?'<small class="crisp-blocker">Checking preparation readiness…</small>':''}</div>`;
    };
    const renderRow=row=>{
      if(row.kind==='reconciled-family-child'){
        const detail=this.familyChildDetails.get(row.id),loading=this.reconciledRequests.has(row.id);
        const sources=detail?.sourceRows??[];
        const filtered=typeof this.client.filter==='function'?this.client.filter(sources,{...this.queryScope(),family:'all'}):sources;
        const visible=filtered.filter(source=>(source.sourceKind!=='historical-master-selection'&&Boolean(source.projectionNotice))||(source.isEvaluator?this.showEvaluators:source.sourceKind==='experiment-runner'?this.showRunners:this.showRegistry));
        const active=[],aliases=[],seenContent=new Set();
        for(const source of visible){
          const content=source.sha256Checksum&&Number.isSafeInteger(source.size)&&source.size>0?JSON.stringify([source.sha256Checksum,source.size]):null;
          if(source.originalProjection?.referenceConsolidation||content&&seenContent.has(content))aliases.push(source);
          else{active.push(source);if(content)seenContent.add(content);}
        }
        const aliasHTML=aliases.length?`<tr><td colspan="13"><details data-disclosure="${esc(row.id)}:aliases"><summary>Duplicate references · ${aliases.length} · not additional executions</summary><ul>${aliases.map(source=>`<li><button class="crisp-text" data-crisp-action="inspect-family-source" data-id="${esc(source.id)}">${esc(source.name)}</button> · SHA-256 ${esc(source.sha256Checksum)} · retained original provider ${esc(source.sourceIdentity.providerId)} · ${familyReferenceHTML(source.reference)}</li>`).join('')}</ul></details></td></tr>`:'';
        return `<tr><td colspan="13"><button class="crisp-artifact-name crisp-directory-toggle" data-crisp-action="inspect-reconciled-child" data-id="${esc(row.id)}" aria-expanded="${Boolean(detail)}" ${loading?'disabled':''}>${icon('folder')}<span>${esc(row.variant)} · ${esc(row.key)}</span><span aria-hidden="true">${detail?'▾':'▸'}</span></button><small>${detail?sources.length:row.members.length} ${detail?'linked':'reconciled'} source references · ${familyReferenceHTML(row.reference)}${detail?` · Base ${esc(detail.settings.baseFrames)} · Step ${esc(detail.settings.stepFrames)} · End ${esc(detail.settings.endFrames)} · Runs ${esc(detail.settings.runs)}`:''}</small>${loading?'<span role="status">Reading selected pipeline metadata…</span>':''}${row.error?`<span role="alert">${esc(row.error)}</span>`:''}</td></tr>${detail?this.sortRows([...active]).map(renderRow).join('')+aliasHTML:''}`;
      }
      if(['family-child','family-source'].includes(row.kind)){
        const child=row.kind==='family-child',action=child?'open-family-pipeline':this.familyStateBrowser.type?'open-family-state':'inspect-family-source';
        const view={...row,mimeType:'application/octet-stream',...(child?{tableMetadata:{...row.tableMetadata,frames:[...new Set([row.settings.baseFrames,row.settings.endFrames])]}}:{})};
        const number=row.originalPipelineNumber??row.sourceRecord?.legacyPipelineId;
        return `<tr class="${this.item?.id===row.id?'crisp-row-selected':''}"><td><button class="crisp-artifact-name" data-crisp-action="${action}" data-id="${esc(row.id)}">${icon(child?'folder':'file-earmark-code')}<span>${esc(row.name)}</span></button><small>${child?'Settings key '+esc(row.key):'Original source reference'+(row.sourceRecord?.contextId?' · '+esc(row.sourceRecord.contextId):'')}</small>${row.originalProjection?.referenceConsolidation?'<small>Retained alias — not an additional execution</small>':''}${row.projectionNotice?`<small role="status">${esc(row.projectionNotice)}</small>`:''}</td>${replayHTML(view)}<td>${itemRunsHTML(view)}</td>${tableMetadataHTML(view)}<td>Reference only</td><td>${child?'N/A':esc(size(row.size))}</td><td><button class="crisp-text" data-crisp-action="${action}" data-id="${esc(row.id)}">Inspect metadata</button>${familyReferenceHTML(row.reference)}${!child&&validPipelineNumber(number)?`<button class="crisp-text" data-crisp-action="pipeline-folder" data-number="${esc(number)}">Original Pipeline ${esc(number)}</button>`:''}</td></tr>`;
      }
      const documentURL=sourceDocumentURL(row);
      const execution=this.pipelines.find(pipeline=>pipeline.id===row.pipeline?.id&&!pipeline.managementOnly);
      const pipelineFolder=row.mimeType===folderType&&String(row.id).startsWith('pipeline-folder:');
      if(pipelineFolder){const number=row.pipelineNumber??row.id.slice('pipeline-folder:'.length),sourceCollection=this.sourceCollection(number);row={...row,sourceCollection,label:sourceCollection?'Source collection '+number+' · reference only':'Pipeline '+number};}
return `<tr class="${this.item?.id===row.id?'crisp-row-selected':''}"><td>${batchCheckbox(row)}<button class="crisp-artifact-name" data-crisp-action="inspect" data-id="${esc(row.id)}">${icon(row.mimeType===folderType?'folder':'file-earmark-code')}<span>${esc(composedInventory&&row.mimeType!==folderType?String(row.name??'').replace(/^(?:MultiRunEvaluator|QuantumExperimentRunner|ExperimentRunner)[_-]+/,''):execution?.displayLabel??execution?.label??row.label??row.name)}</span></button>${this.pipelinesView&&!this.pipelinePicker?duplicateReviewHTML(row):''}${scheduleHTML(row)}${pipelineFolder?'<small class="crisp-artifact-path">Open to manage items</small>':row.path&&!composedInventory?`<small class="crisp-artifact-path">${esc(row.component??this.component)}${row.dataStage?' · '+esc(row.dataStage):''} · ${esc(row.path)}</small>`:''}${composedInventory?'':artifactProvenanceHTML(row)}${this.pipelinesView?this.sourceAssignmentHTML(row):''}</td>${showDatedDirectory?datedDirectoryHTML(row):''}${composedInventory?'':replayHTML(row)}${composedInventory?'':`<td class="crisp-item-pipeline">${row.artifactKind==='source-document'?'N/A':this.pipelinesView?itemRunsHTML(row):itemPipelineHTML(row)}</td>`}${tableMetadataHTML(row,pipelineFolder,this.pipelinesView&&this.pipelineFolder===null,composedInventory)}${composedInventory?'':`<td>${tableStatusHTML(row,pipelineFolder)}</td>`}<td>${pipelineFolder?'N/A':this.stage==='prepared'&&!this.pipelinesView&&row.status==='verified'?esc((row.purposes??[]).join(', ')):esc(size(row.size))}</td><td><button class="crisp-text" data-crisp-action="inspect" data-id="${esc(row.id)}">${primaryTableAction(row)}</button>${composedInventory?preparedDatasetHTML(row.preparedDataset,'Open prepared dataset'):''}${documentURL?`<a class="crisp-text" href="${esc(documentURL)}" target="_blank" rel="noopener noreferrer">Open source</a>`:''}${pipelineFolder?prepareRowHTML(row):''}${this.stage==='prepared'&&this.artifactScope!=='pipeline'&&row.mimeType!==folderType&&!composedInventory?`<button class="crisp-text" data-crisp-action="select-prepared" data-id="${esc(row.id)}" ${execution&&this.status==='ready'&&!this.busy?'':'disabled'}>${this.executionIds.has(execution?.id)?'Selected for replacement':'Select for replacement'}</button>${execution?'':'<small>Exact execution binding unavailable.</small>'}`:''}</td></tr>`;
    };
    const familyRowHTML=row=>{
      const context=row.kind==='family-child'||row.kind==='family-type'?row:this.familyStateBrowser.pipeline;
      const folder=['family-child','family-type'].includes(row.kind),record=row.sourceRecord??{};
      const reference=row.driveRef??record.originalRef??record.sourceRef??record.source?.original_evaluator_ref;
      const drive=folder?context.structure?.storage?.driveId??context.preparedDataset?.preparedBinding?.drive_root_id:reference?.provider_id??reference?.id;
      const driveURL=/^[A-Za-z0-9_-]+$/.test(drive??'')?`https://drive.google.com/${folder?'drive/folders/':'file/d/'}${drive}${folder?'':'/view'}`:null;
      const action=row.kind==='family-type'?'open-family-state-type':folder?'open-family-pipeline':'open-family-state';
      const selector=row.kind==='family-type'?`data-type="${esc(row.itemType)}"`:`data-id="${esc(row.id)}"`;
      const settings=context?.settings??{},configuration=context?.configuration??'--',selection=context?.workflowSelection;
      const git=folder?context.reference:row.gitRef??record.gitRef;
      const server=selection?`<a href="#crisp/run/${selection.pipelineNumber}" title="Server workflow">Link</a>`:'--';
      const frames=settings.baseFrames==null||settings.endFrames==null?'--':esc(settings.baseFrames)+'–'+esc(settings.endFrames);
      return `<tr><td><button class="crisp-artifact-name" data-crisp-action="${action}" ${selector}>${icon(folder?'folder':'file-earmark-code')}<span>${esc(row.name)}</span></button></td><td title="Selected pipeline view">${esc(settings.runs??'--')}</td><td title="Selected pipeline view">${frames}</td><td>${esc(configuration)}</td><td${Number.isSafeInteger(row.size)?' title="'+row.size+' bytes"':''}>${row.size==null?'--':esc(size(row.size))}</td><td>${preparedDatasetHTML(row.preparedDataset,'Metadata')||'--'}</td><td>${familyReferenceHTML(git,'Link')||'--'}</td><td>${driveURL?`<a href="${esc(driveURL)}" target="_blank" rel="noopener noreferrer">Link</a>`:'--'}</td><td>${server}</td></tr>`;
    };
    const range=values=>values?.length?esc(values.length===1?values[0]:values[0]+'–'+values.at(-1)):'--';
    const rowHTML=canonicalOverview?visibleFamilies.map(({family,name,...summary})=>{
      const expanded=this.expandedPipelineFamilies.has(family),state=this.familyChildren.get(family),members=state?.items??[];
      const selectedFamilies=(Array.isArray(this.family)?this.family:[this.family]).map(value=>String(familyFacetName(value)).replace(/\s/g,'').toUpperCase());
      const children=this.sortRows(members.filter(row=>(this.runs==='all'||String(row.settings.runs)===String(this.runs))&&(selectedFamilies.includes('ALL')||selectedFamilies.includes(row.family.toUpperCase())||selectedFamilies.includes(row.variant.toUpperCase()))));
      const loaded=children.map(row=>{
        if(this.familyStateBrowser.pipeline){
          if(row.id!==this.familyStateBrowser.pipeline.id)return '';
          const detail=this.familyChildDetails.get(row.id),type=this.familyStateBrowser.type;
          if(type){
            const state=this.familyStateInventory.get(`${row.id}:${type}:${this.familyInventoryCursor}`);
            const items=state?.items??this.familyStateBrowser.rows(detail);
            const message=state?.status==='loading'?'Reading saved-state metadata…':state?.status==='error'?state.error:'No saved items are listed for this state type.';
            const notice=state?.status==='error'?`<button data-crisp-action="family-state-retry">Retry metadata</button>`:'';
            const pages=state?.status==='ready'&&(this.familyInventoryCursor>0||state.nextCursor!=null)?`<tr><td colspan="${tableColumns}"><nav class="crisp-actions" aria-label="Saved state pages"><button data-crisp-action="family-state-page" data-cursor="${Math.max(0,this.familyInventoryCursor-100)}" ${this.familyInventoryCursor>0?'':'disabled'}>Previous</button><span>${this.familyInventoryCursor+1}–${this.familyInventoryCursor+items.length} of ${esc(state.total)}</span><button data-crisp-action="family-state-page" data-cursor="${esc(state.nextCursor??0)}" ${state.nextCursor==null?'disabled':''}>Next</button></nav></td></tr>`:'';
            return (items.map(familyRowHTML).join('')||`<tr><td colspan="${tableColumns}" role="status">${esc(message)} ${notice}</td></tr>`)+pages;
          }
          return familyStateTypes.map(item=>familyRowHTML({...row,kind:'family-type',name:item.label,itemType:item.key,storage:item.key==='experiments'?'Git / Drive':'Drive'})).join('');
        }
        return familyRowHTML(row);
      }).join('');
      const toggle=`<button class="crisp-artifact-name crisp-directory-toggle" data-crisp-action="toggle-pipeline-family" data-family="${esc(family)}" aria-expanded="${expanded}">${icon('folder')}<span>${esc(name)}</span><span class="crisp-directory-disclosure" aria-hidden="true">${expanded?'▾':'▸'}</span></button>`;
      const storage=summary.reference?.storage;
      const familyDrive=storage?.kind==='shared-drive'&&storage.scope==='family'&&/^[A-Za-z0-9_-]+$/.test(storage.id??'')
        &&storage.url===`https://drive.google.com/drive/folders/${storage.id}`?`<a href="${esc(storage.url)}" title="${esc(storage.name)}" target="_blank" rel="noopener noreferrer">Link</a>`:'--';
      const group=`<td>${toggle}</td><td>${range(summary.runs)}</td><td>${range(summary.frames)}</td><td>All</td><td>--</td><td>--</td><td>${familyReferenceHTML(summary.reference,'Link')}</td><td>${familyDrive}</td><td>--</td>`;
      return `<tr class="crisp-family-group" data-family="${esc(family)}">${group}</tr>${expanded?(state?.status==='ready'?loaded||`<tr><td colspan="${tableColumns}">No completed or running pipelines in this family.</td></tr>`:state?.status==='error'?`<tr><td colspan="${tableColumns}" role="alert">${esc(state.error)} <button data-crisp-action="retry-family" data-family="${esc(family)}">Retry metadata</button></td></tr>`:`<tr><td colspan="${tableColumns}" role="status">Reading selected family metadata…</td></tr>`):''}`;
    }).join(''):familyOverview?visibleFamilies.map(({family,kind,rows:members})=>{
      const expanded=this.expandedPipelineFamilies.has(family);
      const count=members.length;
      return `<tr><td colspan="13"><button class="crisp-artifact-name crisp-directory-toggle" data-crisp-action="toggle-pipeline-family" data-family="${esc(family)}" aria-expanded="${expanded}">${icon('folder')}<span>${esc(family)}${kind==='source-collections'||['Mixed / recovery','Unclassified'].includes(family)?'':' family pipeline'} · ${count} ${kind==='source-collections'?'collections':count===1?'set':'sets'}</span><span class="crisp-directory-disclosure" aria-hidden="true">${expanded?'▾':'▸'}</span></button></td></tr>${expanded?members.map(renderRow).join(''):''}`;
    }).join(''):rows.map(renderRow).join('');
    return `<section class="crisp-workspace" aria-label="CRISP data management">
      <h1 class="page-title" tabindex="-1">CRISP</h1><p class="subtitle">Inspect, prepare and publish pipeline data</p>
      ${this.renderSubsections()}
      ${this.pipelinesView&&this.pipelineFolder&&!this.pipelinePicker&&this.config?.pipelineExecutionSupported&&!this.sourceCollectionDispatchBlocked(this.pipelineFolder)?`<div class="crisp-actions"><button data-crisp-action="open-run" ${this.status==='ready'&&!this.runBusy?'':'disabled'}>Run pipeline</button></div>`:''}
      ${this.collection.length?`<p class="crisp-collection" role="status">Current DataLoader inventory: ${this.collection.map(row=>`${esc(row.component)}: ${esc(row.artifactCount)} artifacts`).join(' · ')}. All provider pages read; metadata only. As of ${esc(this.collection.map(row=>row.capturedAt).sort().at(-1))}. Refresh to update.</p>`:''}
      ${this.windowInventory?`<p class="crisp-collection" role="status">${esc(this.windowInventory.evaluatorVersions)} unique evaluator versions · ${esc(this.windowInventory.assignedArtifacts)} component artifacts assigned · ${esc(this.windowInventory.unassignedArtifacts)} unassigned artifacts remain browseable</p>`:''}
      ${hierarchyHTML(this.hierarchyReference)}
      <div class="crisp-toolbar">
      <label for="crisp-runs">Runs <select id="crisp-runs" data-crisp-field="runs"><option value="all"${selected(this.runs,'all')}>All runs</option>${[1,3,5,8,10].map(n=>`<option value="${n}"${selected(this.runs,String(n))}>${n}-run</option>`).join('')}</select></label>
      ${this.config?.multiFamilyFilteringSupported?this.familyFilterHTML():`<label for="crisp-family">Family <select id="crisp-family" data-crisp-field="family"><option value="all"${selected(this.family,'all')}>All families</option>${retainedOption(this.family,this.families,'key',this.family)}${this.families.map(row=>`<option value="${esc(row.key)}"${selected(this.family,row.key)}>${esc(row.label??'Family not recorded')}</option>`).join('')}</select></label>`}
      ${facetHTML('allocator','Allocator',this.facets.allocators??[])}
      ${facetHTML('environment','Environment',this.facets.environments??[])}${facetHTML('attack','Threat/Attack',this.facets.attacks??[])}${facetHTML('scale','Scale',this.facets.scales??[])}${facetHTML('baseCapacity','Tb (Y/N)',this.facets.baseCapacities??[])}
      <label for="crisp-period">Pipeline number <select id="crisp-period" data-crisp-field="period" ${this.pipelinePicker?'disabled':''}><option value="all"${selected(this.period,'all')}>All pipelines</option>${this.pipelinesView?'':`<option value="unassigned"${selected(this.period,'unassigned')}>Unassigned</option>`}${this.pipelineFolder&&!this.periods.some(row=>row.key===this.period)?`<option value="${esc(this.period)}" selected>Pipeline ${esc(this.pipelineFolder)} · open folder</option>`:this.period==='unassigned'?'':retainedOption(this.period,this.periods,'key',this.period.replace('window:pipeline-','Pipeline '))}${this.periods.map(row=>`<option value="${esc(row.key)}"${selected(this.period,row.key)}>${esc(row.label)}</option>`).join('')}</select></label>
      <label for="crisp-execution">Execution <select id="crisp-execution" data-crisp-field="execution"><option value="all"${selected(this.execution,'all')}>All matching executions</option>${retainedOption(this.execution,this.executionOptions,'id',this.execution)}${this.executionOptions.map(row=>`<option value="${esc(row.id)}"${selected(this.execution,row.id)}>${esc(executionLabel(row))}</option>`).join('')}</select></label>
      </div>
      <fieldset class="crisp-source-types"><legend>Visible source objects</legend><label><input type="checkbox" data-crisp-field="show-evaluators" ${this.showEvaluators?'checked':''}> Evaluators</label><label><input type="checkbox" data-crisp-field="show-runners" ${this.showRunners?'checked':''}> Experiment runners</label><label><input type="checkbox" data-crisp-field="show-registry" ${this.showRegistry?'checked':''}> Backup registry</label><small>View only. Fairness files and pipeline requirements remain intact.</small></fieldset>
      <p class="crisp-scope">Filter scope: ${breadcrumbs.map(row=>esc(row.name)).join(' / ')}</p>
      ${selectedEvidence}
      <div class="crisp-grid">${this.runNavigationHTML(components,numberedTree)}
      <section class="crisp-browser" aria-label="Pipeline artifact browser"><div class="crisp-browser-head"><div class="crisp-breadcrumbs" aria-label="Datalake path">${breadcrumbs.map(row=>row.id?`<button data-crisp-action="browse" data-id="${esc(row.id)}">${esc(row.name)}</button>`:`<strong>${esc(row.name)}</strong>`).join('<span aria-hidden="true">/</span>')}</div><div class="crisp-actions">${directoryOrderHTML}<button data-crisp-action="refresh" aria-label="Refresh datalake inventory">${icon('arrow-clockwise')}</button><button data-crisp-action="import" ${canImport&&this.stage==='raw'&&!this.busy?'':'disabled'}>${icon('upload')}Import to Drive</button>${info?.canRegister?`<button class="primary" data-crisp-action="register" ${!this.busy?'':'disabled'}>Register prepared pipeline</button>`:this.browseFolders&&this.stage==='raw'?`<button data-crisp-action="prepare" ${!this.busy&&info?.canPrepare?'':'disabled'}>Prepare this pipeline</button>`:''}${pipelineTools}</div></div>
      ${this.error?`<p class="crisp-error" role="alert">${esc(this.error)}</p>`:''}${this.notice?`<p class="${this.job?.state==='blocked'?'crisp-error':'crisp-notice'}" role="status">${esc(this.notice)}</p>`:''}${this.stage==='prepared'&&this.discovery?.remaining?'<p role="status">More prepared candidates remain to validate. Refresh to continue bounded discovery.</p>':''}${this.stage==='prepared'&&this.discovery?.notice?`<p role="status">${esc(this.discovery.notice)}</p>`:''}
      ${this.importOpen?`<section class="crisp-import" aria-label="Import local artifact"><h3>Import local artifact to Drive</h3><p>The existing loader preserves the original filename and verifies durable dated storage. Import does not make an artifact analysis-ready.</p><label>Local artifact<input type="file" data-crisp-field="file" ${this.busy?'disabled':''}></label>${this.file?`<p>${esc(this.file.name)} · ${esc(size(this.file.size))}</p>`:''}<label>Storage date (UTC)<input type="date" data-crisp-field="date" value="${esc(this.storageDate)}" ${this.busy?'disabled':''}></label><div class="crisp-actions"><button class="primary" data-crisp-action="upload" ${this.file&&!this.busy&&this.file.size<=this.config.maxImportBytes?'':'disabled'}>${this.busy?'Verifying import…':'Import and verify'}</button><button data-crisp-action="cancel-import" ${this.busy?'disabled':''}>Cancel</button></div></section>`:''}
      ${this.sourceCollection(this.pipelineFolder)?'':editingHTML}
      <div class="crisp-actions"><button data-crisp-action="update-family-names" ${this.familyUpdateRequest||this.busy||this.status==='loading'?'disabled':''}>${this.familyUpdateRequest?'Updating family names…':'Update family names'}</button></div>
      ${this.familyUpdateNotice?`<p class="crisp-notice" role="status">${esc(this.familyUpdateNotice)}</p>`:''}
      ${pagination('above table')}
      ${canonicalOverview&&this.familyStateBrowser.pipeline?`<nav class="crisp-actions" aria-label="Family state navigation"><button data-crisp-action="back-family-state">Back</button><span>${esc(pipelineFamilyLabel(this.familyStateBrowser.pipeline.family))} / ${esc(this.familyStateBrowser.pipeline.name)}${this.familyStateBrowser.type?' / '+esc(familyStateTypes.find(item=>item.key===this.familyStateBrowser.type).label):''}</span></nav>`:''}
      ${(this.sourceCollectionErrors??[]).map(row=>`<p role="alert">Pipeline ${esc(row.pipelineNumber)} source reconciliation unavailable: ${esc(row.error)} Original records remain visible; aggregate dispatch is blocked.</p>`).join('')}
      ${this.pipelinesView&&this.pipelineFolder?this.sourceCollectionLinksHTML(this.pipelineFolder):''}
      <div class="crisp-table-scroll" data-crisp-scroll-key="artifacts"><table class="crisp-table"><thead><tr>${tableHeaders}</tr></thead><tbody>${rowHTML||`<tr><td colspan="${tableColumns}"><div class="crisp-empty" role="status">${this.status==='loading'?'Reading the datalake…':this.status==='error'?'Inventory unavailable; no substitute data.':this.stage==='prepared'?'No verified registered prepared pipeline in this component.':this.inventory?.emptyNotice??(this.browseFolders?'No artifacts in this folder.':'No matching pipeline artifacts in this location. Clear filters to browse its unassigned inventory.')}</div></td></tr>`}</tbody></table></div>
      ${pagination('below table')}
      ${canonicalOverview&&this.familyTable?.sourceCollectionsNotice?`<p role="status">${esc(this.familyTable.sourceCollectionsNotice)} Family metadata remains available.</p>`:''}
      ${canonicalOverview?`<p role="status">${this.client.familyWorkflow?'Family → current pipeline → Evaluator | Experiment | Model. The 3-, 5- and 8-run checkpoints share their registered 10-run execution.':'Family → direct settings children → retained source references. Membership does not establish scientific completion.'}</p>${this.familyTable?.status==='loading'?'<p role="status">Reading family catalog…</p>':''}${this.familyTable?.error?`<p role="alert">${esc(this.familyTable.error)}</p>`:''}${this.familyTable?.review?`<p>Unassigned review: ${esc(this.familyTable.review.count)} references · ${familyReferenceHTML(this.familyTable.review,'Pinned review')}</p>`:''}<section aria-label="Source collections reference only"><h3>Source collections — reference only</h3>${(this.familyTable?.sourceCollections??[]).map(row=>`<details><summary>${esc(row.name)} · reference only</summary><button class="crisp-text" data-crisp-action="pipeline-folder" data-number="${esc(row.legacyPipelineId)}">Original Pipeline ${esc(row.legacyPipelineId)}</button> ${familyReferenceHTML(row.reference,'Original pinned record')}${row.replacementStatus==='not-recorded'?'<p>Exact child assignments are not published in this catalog. Originals remain available.</p>':`<ul>${Object.entries(row.replacementFamilyChildren).map(([identity,target])=>`<li><button class="crisp-text" data-crisp-action="family-replacement" data-number="${esc(row.legacyPipelineId)}" data-identity="${esc(identity)}">${esc(identity)}</button> · ${target.members.length} original references · ${familyReferenceHTML(target,'Exact assigned child')}<details><summary>Original provider/hash/length membership</summary><pre>${esc(JSON.stringify(target.members,null,2))}</pre></details></li>`).join('')}</ul>`}</details>`).join('')}</section><details><summary>Original numbered pipelines and consolidated identities</summary>${allRows.map(row=>`<button class="crisp-text" data-crisp-action="pipeline-folder" data-number="${esc(row.pipelineNumber)}">${esc(row.name)}</button>`).join(' ')}</details>`:''}
      ${overview?pipelineRecordReferencesHTML(this.retiredPipelineReferences):''}
      ${this.inventory?.scope?`<p role="status">${esc(this.inventory.scope)}</p>`:''}
      <section class="crisp-inspector" aria-label="Artifact inspector"><div class="crisp-inspector-heading"><h2>${icon('file-earmark-code')}Artifact inspector</h2><small>Original artifact read-only</small></div>${stampDetails}${this.item?`<p class="crisp-file-title">${esc(this.item.name)}</p>${assignmentEditor}${info?`<p>${esc(info.notice)}${/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view$/.test(info.driveFileURL??'')?` <a href="${esc(info.driveFileURL)}" target="_blank" rel="noopener noreferrer">Open or download in Drive</a>`:''}${info.previewTruncated?' Preview truncated; original bytes are unchanged.':''}</p><pre tabindex="0" data-crisp-scroll-key="inspection:${esc(this.item.component??this.component)}:${esc(this.item.id)}" aria-label="Read-only artifact JSON">${esc(info.preview??JSON.stringify(info.metadata,null,2))}</pre>`:'<p role="status">Inspecting selected artifact…</p>'}`:'<p>Select an artifact to inspect its metadata or bounded original JSON. Serialized objects are never executed.</p>'}</section>
      ${monitoringHTML}${preparationHTML}
      </section></div>
      ${this.fairnessJobHTML()}
      <section class="crisp-status" aria-label="Preparation and catalogue status" aria-live="polite"><div>${icon(this.job?.analysisReady||registered?'check-circle':'exclamation-circle')}<strong>Preparation status:</strong> <span>${esc(this.job?.state??(info?.documentSchema==='prepared-pipeline-dataset/v1'?'Prepared pipeline':'Select pipeline executions'))}</span></div><div><strong>Analysis catalogue:</strong> <span>${this.job?.analysisReady?'Verified and registered':registered?'Verified registered revision':info?.documentSchema==='prepared-pipeline-dataset/v1'?'Validation required before registration':'Prepared revisions only'}</span></div>${this.job?.notice?`<p role="status">${esc(this.job.notice)}</p>`:''}${(this.job?.results??[]).map(row=>`<p>${esc(row.label)} · ${esc(row.state)}${row.notice?`: ${esc(row.notice)}`:''}</p>`).join('')}<p>Original files and prepared pipeline JSON stay in the datalake. Upstream tools perform preparation; analysis receives only verified prepared revisions through DataLoader.</p><details><summary>Preparation and import requirements</summary><p>Select recorded executions; the existing loader resolves their complete definitions, expected members and exact artifact references. Existing prepared JSON can be selected for replacement without authoring a manifest. Standalone evaluators or fairness reports are not whole pipelines. Browse folders retains inspection, original manifest preparation and prepared-pipeline registration. Browser imports are bounded at 64 MiB per artifact into framework_state or model_state; use the existing upstream publisher for larger files and other components.</p></details></section>
      </section>`;
  }
  dispose(){this.disposed=true;this.mediation.dispose();this.unsubscribeStatusRegistry?.();this.unsubscribeStatusRegistry=null;this.workflowBrowser.dispose();this.generation++;this.fairnessEpoch++;this.familyInventoryEpoch++;clearTimeout(this.familyInventoryTimer);clearTimeout(this.timer);clearTimeout(this.fairnessTimer);clearTimeout(this.runTimer);clearTimeout(this.runObjectTimer);this.runObjectEpoch++;this.pauseRunHistory();this.file=null;this.inspection=null;}
}
