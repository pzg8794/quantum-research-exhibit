import {validPipelineExecutionProgress,executionProgressScope} from './pipeline-execution-tracker.mjs';
import {workflowFolders} from './pipeline-workflow-browser.mjs';
import {stagePresentationHTML} from './workflow-stage-presentation.mjs';
import {knownWorkflowExecution,workflowLogHTML} from './workflow-record-presentation.mjs';
import {workflowReadinessHTML} from './workflow-readiness.mjs';
import {pipelineRecordReferencesHTML} from './pipeline-record-references.mjs';
import {pipelineDisplayText} from './pipeline-display-names.mjs?v=portal-v2026.12.03.1';

const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
export const preparedDatasetHTML=(dataset,label='prepared dataset')=>dataset&&typeof dataset.datasetId==='string'&&/^sha256:[a-f0-9]{64}$/.test(dataset.revision??'')?`<a href="index.html?${escapeHTML(new URLSearchParams({
  pipelineSource:'git',dataset:dataset.datasetId,datasetRevision:dataset.revision,datasetProject:'DSCI602'}).toString())}#fairness/spectrum" aria-label="Open prepared dataset">${escapeHTML(label)}</a>`:'';
const workflowEntry=(index,number)=>index?.pipelines?.[`Pipeline ${number}`];
const deferredPipelineRows=new Set([6,7,140,151,152,153,154,155,156,157,160,161,162,168,169]);
const listedWorkflowFolders=(folders,index)=>folders.filter(({number})=>
  !(index?.schema==='tae-workflow-view-catalog/v1'&&deferredPipelineRows.has(number))
  &&!workflowEntry(index,number)?.listPresentation?.archived);
export const currentWorkflowPipelineNumbers=catalog=>listedWorkflowFolders(
  Object.values(catalog?.pipelines??{}).map(entry=>({number:entry.pipelineNumber})),catalog)
  .filter(({number})=>['done','running'].includes(String(workflowEntry(catalog,number)?.status).toLowerCase())
    ||catalog.executionStatuses?.[String(number)]?.state==='running'
    ||workflowEntry(catalog,number)?.taeTable?.executions?.some(mode=>mode.runPrefix!==true&&mode.status==='Running')).map(({number})=>number);
const spectrumTiers=Object.freeze({171:'LOW',172:'MEDIUM',173:'HIGH'});
const spectrumTier=(number,table)=>table?.family==='Hybrid Spectrum'?spectrumTiers[number]:null;
const spectrumGroupKey='hybrid-spectrum';
const spectrumMembers=workflows=>Object.keys(spectrumTiers).map(number=>workflows.find(workflow=>
  workflow.number===Number(number)&&spectrumTier(workflow.number,workflow.table)&&primaryTenRun(workflow.table)));
const stages=Object.freeze([
  Object.freeze({id:'allocator',key:'allocators',label:'Allocators',counters:['Allocators']}),
  Object.freeze({id:'experiment-runner',key:'experiments',label:'Experiments',counters:['Experiments']}),
  Object.freeze({id:'models',key:'models',label:'Models',counters:['Models']}),
  Object.freeze({id:'evaluator',key:'evaluators',label:'Evaluated',counters:['Allocators','Experiments','Models'],percentages:true})
]);
const metadataText=value=>typeof value==='string'?value:JSON.stringify(value??null);
const safeDocumentURL=value=>{
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&['github.com','drive.google.com'].includes(url.hostname))return url.href;
  }catch{}
  return null;
};
const referenceURL=reference=>reference&&/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(reference.repository)&&/^[a-f0-9]{40}$/.test(reference.commit)&&typeof reference.path==='string'
  ?safeDocumentURL(`https://github.com/${reference.repository}/blob/${reference.commit}/${reference.path.split('/').map(encodeURIComponent).join('/')}`):null;
const documentLinkHTML=(url,label)=>url?`<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`:escapeHTML(label);
const referenceHTML=(reference,label)=>reference?`<div class="workflow-reference"><h4>${documentLinkHTML(referenceURL(reference),label)}</h4><dl class="workflow-key-values">${reference.tag?`<dt>Version</dt><dd><code>${escapeHTML(reference.tag)}</code></dd>`:''}<dt>Commit</dt><dd><code>${escapeHTML(reference.commit)}</code></dd><dt>SHA256</dt><dd><code>${escapeHTML(reference.sha256)}</code></dd></dl></div>`:'';
const nextActionsHTML=actions=>`<h4>Next actions</h4>${Array.isArray(actions)&&actions.length?`<ul>${actions.map(action=>`<li>${escapeHTML(metadataText(action))}</li>`).join('')}</ul>`:'<p>No next actions recorded.</p>'}`;
const rowStates=Object.freeze({
  done:{state:'complete',label:'Done'},
  ready:{state:'complete',label:'Ready'},
  resume:{state:'partial',label:'Resume'},
  complete:{state:'complete',label:'Done'},
  idle:{state:'idle',label:'Not running'},
  'not-running':{state:'idle',label:'Not running'},
  'not-started':{state:'idle',label:'Not running'},
  stopped:{state:'idle',label:'Stopped'},
  issue:{state:'idle',label:'Issue'},
  cancelled:{state:'idle',label:'Not running'},
  partial:{state:'partial',label:'resume'},
  incomplete:{state:'partial',label:'resume'},
  paused:{state:'partial',label:'resume'},
  interrupted:{state:'partial',label:'resume'},
  failed:{state:'partial',label:'resume'},
  queued:{state:'partial',label:'Queued · awaiting completion'},
  running:{state:'partial',label:'Running · awaiting completion'}
});
const workflowSortOptions=Object.freeze({family:'Family / configuration (default)',pipeline:'Pipeline number',running:'Status · running first',resume:'Status · resume first',complete:'Status · done first',idle:'Status · not running first'});
const workflowFamilyKey=workflow=>{
  const table=workflow.table??{},configuration=table.configuration??{},settings=table.settings??{};
  const text=values=>values.filter(value=>typeof value==='string').join(' ').toLowerCase().replace(/[_-]+/g,' ');
  const family=text([table.family??configuration.family??settings.family
    ??/^paper\s*\d+/i.exec(table.subtitle??table.displayName??workflow.displayName??'')?.[0]]).trim();
  const paper=/^paper\s*(2|7|8|12)$/.exec(family);
  const variant=text([table.variant,configuration.variant,configuration.role,settings.variant,settings.shared_settings?.family_variant]);
  const description=text([variant,table.subtitle,table.displayName,workflow.displayName,table.selectedExecution]);
  let group=12;
  if(family==='exp3')group=0;
  else if(/^cmabs?$/.test(family))group=1;
  else if(/^icmabs?$/.test(family))group=2;
  else if(paper)group=8+['2','7','8','12'].indexOf(paper[1]);
  else if(['hybrid spectrum','hybrid s'].includes(family)||/\bhybrid s\b/.test(variant)||family==='hybrid'&&settings.spectrum===true){
    const tier=text([table.spectrumTier,table.spectrum_tier,configuration.spectrum_tier,settings.spectrum_tier,description]);
    group=/\blow\b/.test(tier)?4:/\bmedium\b/.test(tier)?5:/\bhigh\b/.test(tier)?6:7;
  }else if(['hybrid','hybrid standard'].includes(family)&&!/\b(?:comparison|epochgreedy)\b/.test(description))group=3;
  if(group===12)return [group];
  const positive=value=>Number.isSafeInteger(value)&&value>0?value:Infinity;
  const role=variant||text([workflow.paper8Variant])||(paper?description:'');
  return [group,/\b(?:base|baseline|original)\b/.test(role)?0:1,
    positive(configuration.base_frames??settings.base_frames),positive(configuration.frame_step??settings.frame_step),
    positive(configuration.runs??settings.runs??table.runs)];
};
const compareWorkflowFamilies=(first,second)=>{
  const firstKey=workflowFamilyKey(first),secondKey=workflowFamilyKey(second);
  for(let index=0;index<Math.min(firstKey.length,secondKey.length);index++){
    if(firstKey[index]!==secondKey[index])return firstKey[index]<secondKey[index]?-1:1;
  }
  return first.number-second.number;
};
export function workflowSortStatus(recorded,execution){
  if(execution?.state==='running'||recorded==='running')return 'running';
  if(['done','complete'].includes(recorded))return 'complete';
  if(recorded==='ready')return 'ready';
  return rowStates[recorded]?.state??'unknown';
}
export function defaultMonitorPipeline(catalog){
  const entries=Object.values(catalog.pipelines).sort((first,second)=>first.pipelineNumber-second.pipelineNumber);
  const status=entry=>workflowSortStatus(entry.status,catalog.executionStatuses?.[entry.pipelineNumber]);
  return (entries.find(entry=>status(entry)==='running')??entries.find(entry=>status(entry)==='complete'))?.pipelineNumber??null;
}
export function projectSavedExecutionTable(catalog,executionStatuses,snapshot){
  const document=snapshot?.document,status=snapshot?.savedTableStatus,execution=snapshot?.savedExecution;
  const number=/^Pipeline_([1-9]\d*)$/.exec(document?.pipeline??'')?.[1];
  const key=`Pipeline ${number}`,entry=catalog?.pipelines?.[key];
  if(!entry||snapshot.source!=='git'||!execution||execution!==document.executionBinding?.executionId
    ||status?.pipeline!==document.pipeline||status.status!==snapshot.runtimeState)return {catalog,executionStatuses};
  if(entry.taeTable?.baseLayers?.length)return {catalog,executionStatuses};
  const main=primaryTenRun(entry.taeTable);
  if((main||entry.taeTable?.runs===10)&&document.plan?.runs!==10
    ||main&&entry.pipelineNumber!==164&&main.execution!==execution
    ||entry.taeTable?.hiddenExecutions?.includes(execution))return {catalog,executionStatuses};
  const pair=count=>count?{completed:count.current,expected:count.expected}:null;
  const stageStatus={allocators:pair(status.allocator),experiments:pair(status.runPositions?.experiment),
    models:pair(status.runPositions?.model),evaluators:status.evaluators};
  const selected={...entry,stageStatus,status:status.status==='not run'?'not-running':status.status,readiness:status.readiness,
    progress:null,liveWorkflowStatus:null,pinnedPipelineStatus:null,taeTable:{...entry.taeTable,runs:document.plan.runs,selectedExecution:execution,
      ...(entry.pipelineNumber===164?{savedExecutionStages:{execution,stageStatus}}:{})}};
  return {catalog:{...catalog,pipelines:{...catalog.pipelines,[key]:selected}},
    executionStatuses:{...executionStatuses,[number]:status.executionStatus}};
}
const executionPresentation=status=>{
  if(['Live status unverified','Unverified','Heartbeat stale'].includes(status?.label))return {...status,state:'unknown',label:'Unknown'};
  return status?.label==='Postprocessing unverified'?{...status,label:'Postprocessing'}:status;
};
const displayExecutionStatus=(status,recordedStatus=null)=>{
  status=executionPresentation(status);
  const recorded={resume:'Resume',partial:'Resume',incomplete:'Issue',issue:'Issue',stopped:'Stopped',ready:'Ready',done:'Done',complete:'Done','not-running':'Not running'}[recordedStatus];
  if(recorded&&(!status||status.label==='Not running'||status.label==='Status unavailable'))status={state:['Ready','Done','Not running'].includes(recorded)?'idle':'warning',label:recorded,notice:status?.notice};
  if(status?.label==='Not running'&&recorded!=='Not running')return null;
  return status;
};
const executionStatusHTML=status=>{
  status=executionPresentation(status);
  const labels={running:['Running','In progress'],idle:['Not running','Ready','Done','Mediated'],unknown:['Unknown','Unavailable'],warning:['Queued','Stopped','Issue','Resume','Status unavailable','Waiting for storage recovery','Waiting for GitHub (retry)','Postprocessing','Dataset pending','Incomplete','Not pinned to Git','Not mediated','Failed']};
  const valid=status?.live!==false&&Object.hasOwn(labels,status?.state)&&labels[status.state].includes(status.label);
  if(!valid||status.label==='Status unavailable')return '<span class="workflow-status-unobserved" aria-label="No recorded pipeline status">—</span>';
  const state=valid?status.state:'warning',label=valid?status.label:'Status unavailable';
  const presentationState=['Stopped','Issue'].includes(label)?'error':state==='idle'&&['Ready','Done','Mediated'].includes(label)?'ready':state;
  const jobId=typeof status?.jobId==='string'?status.jobId:null;
  const notice=[status?.live===false?'Archived observation; live status unavailable.':null,
    typeof status?.notice==='string'?status.notice:null,jobId?'Job ID: '+jobId:null].filter(Boolean).join(' ');
  return `<span class="workflow-execution-status workflow-execution-${presentationState}"${presentationState==='error'?' style="background-color:#fee2e2;color:#991b1b"':''} data-execution-state="${state}" role="status" aria-label="Execution status: ${label}"${notice?` title="${escapeHTML(notice)}"`:''}${jobId?` data-execution-job-id="${escapeHTML(jobId)}"`:''}>${label}</span>`;
};
const milestoneRuns=[3,5,8];
const tenRunParents=table=>(table?.executions??[]).filter(mode=>mode.runs===10&&mode.runPrefix!==true);
const primaryTenRun=table=>{
  const parents=tenRunParents(table);
  return parents.find(mode=>mode.active)??parents.find(mode=>mode.execution===table?.selectedExecution)
    ??(parents.length===1?parents[0]:null);
};
const modeBadge=mode=>executionPresentation({label:mode.status,state:mode.status==='Running'?'running':mode.status==='Unknown'?'unknown':['Not running','Done'].includes(mode.status)?'idle':'warning',notice:mode.executionStatus?.notice});
const sumLayerCounters=counters=>{
  if(counters.length!==3||!counters.every(pair=>Number.isSafeInteger(pair?.completed)&&Number.isSafeInteger(pair?.expected)
    &&pair.expected>0&&pair.completed>=0&&pair.completed<=pair.expected))return null;
  return counters.reduce((total,pair)=>({completed:total.completed+pair.completed,expected:total.expected+pair.expected}),
    {completed:0,expected:0});
};
const scheduleMilestones=(executions,execution)=>milestoneRuns.flatMap(runs=>{
  const mode=executions.find(candidate=>candidate.runPrefix===true&&candidate.runs===runs&&(!execution||candidate.execution===execution));
  return mode?[mode]:[];
});
const workflowTableHead='<colgroup><col class="workflow-name-column"><col class="workflow-status-column"><col><col class="workflow-arrow-column"><col><col class="workflow-arrow-column"><col><col class="workflow-arrow-column"><col class="workflow-evaluator-column"></colgroup><thead><tr><th scope="col">Pipeline</th><th scope="col">Status</th><th scope="col">Allocator Evaluator</th><th aria-label="Next stage"></th><th scope="col">Experiment Runner</th><th aria-label="Next stage"></th><th scope="col">Models</th><th aria-label="Next stage"></th><th scope="col">Evaluator</th></tr></thead>';
const stageDocumentHTML=(document,reference,workflowReference,contextPresentation)=>{
  if(!document)return '<div class="workflow-module-placeholder" aria-label="Stage metadata not connected"></div>';
  const pinnedReference={...workflowReference,...reference};
  return `<p>${documentLinkHTML(referenceURL(pinnedReference),`Open ${reference?.path?.split('/').at(-1)??'stage .md'} in GitHub`)}</p><p><strong>Historical source version · immutable .md</strong></p><p>Source status: ${escapeHTML(document.status)}</p><p>${escapeHTML(metadataText(document.summary))}</p>${stagePresentationHTML(document.presentation,{stage:document.stage,contextPresentation})}<details open><summary>Version provenance</summary>${referenceHTML(pinnedReference,'Pinned stage document')}</details>${nextActionsHTML(document.nextActions)}`;
};

export function workflowRoute(hash){
  const match=/^#crisp\/run(?:\/([1-9]\d{0,8})(?:\/(allocator|experiment-runner|models|evaluator))?)?$/.exec(hash??'');
  return match?{number:match[1]?Number(match[1]):null,stage:match[2]??null}:null;
}

export function workflowProgressHTML(completed,expected,label,percentage=false,execution=false){
  const valid=Number.isSafeInteger(completed)&&Number.isSafeInteger(expected)&&expected>0&&completed>=0&&completed<=expected;
  const fraction=percentage?(valid?`${Math.floor(100*completed/expected)}%`:'—%'):(valid?`${completed} / ${expected}`:expected===null&&Number.isSafeInteger(completed)&&completed>=0?`${completed} / —`:'— / —');
  const accessible=valid?`${completed} / ${expected} · ${Math.floor(100*completed/expected)}%`:fraction;
  const extra=execution&&!percentage&&valid?`<small class="workflow-progress-extra">${Math.floor(100*completed/expected)}%</small>`:'';
  const state=valid?(completed===expected?'complete':completed===0?'pending':'partial'):'placeholder';
  const style=valid?` style="--workflow-hue:${120*completed/expected}"`:'';
  return `<span class="workflow-progress workflow-progress-${state}${percentage?' workflow-progress-percent':''}"${style} title="${escapeHTML(label)}${percentage?' evaluated':''}: ${accessible}"><span>${escapeHTML(percentage?label.charAt(0):label)}</span><strong aria-label="${escapeHTML(label)}${percentage?' evaluated':''}: ${accessible}${valid?'':'; not connected yet'}">${fraction}${extra}</strong></span>`;
}

const workflowCaptionText=(runs,family,reference)=>{
  const name=/^(?:hybrid[ _-]+)?(?:s|spectrum)$/i.test(family)?'Hybrid S':pipelineDisplayText(family);
  return [runs.length?`${runs.join(', ')} ${runs.length===1&&runs[0]===1?'run':'runs'}`:'',name,pipelineDisplayText(reference)].filter(Boolean).join(' - ');
};
const workflowValidationCaption=checkedAt=>{
  if(!Number.isSafeInteger(checkedAt)||checkedAt<0)return '';
  const date=new Date(checkedAt*1000);
  return Number.isFinite(date.getTime())?date.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:true}).toLowerCase():'';
};
const validStoredCount=count=>Number.isSafeInteger(count)&&count>=0;
const storageMode=workflow=>workflow.objective??primaryTenRun(workflow.table)
  ??workflow.table?.executions?.find(mode=>mode.runPrefix!==true&&mode.active)
  ??workflow.table?.executions?.find(mode=>mode.runPrefix!==true&&mode.execution===workflow.table?.selectedExecution);
const storedStateCounts=(workflow,mode=null)=>{
  if(mode&&Object.hasOwn(mode,'storedStates'))return mode.storedStates;
  if(mode){
    if(mode.runPrefix===true)return null;
    const execution=storageMode(workflow)?.execution??workflow.table?.selectedExecution;
    return !workflow.paper8Variant&&mode.execution===execution?storedStateCounts(workflow):null;
  }
  if(workflow.paper8Variant||workflow instanceof PipelineWorkflowGroup){
    const layers=workflow.layerModes;
    return Object.fromEntries(['evaluators','experiments','models'].map(stage=>[stage,
      Object.fromEntries((stage==='experiments'?['git','drive','local']:['drive','local']).map(provider=>{
        const counts=layers.map(layer=>layer.storedStates?.[stage]?.[provider]);
        const total=counts.length===3&&counts.every(validStoredCount)?counts.reduce((sum,count)=>sum+count,0):null;
        return [provider,validStoredCount(total)?total:null];
      }))]));
  }
  const selected=storageMode(workflow);
  if(selected&&Object.hasOwn(selected,'storedStates'))return selected.storedStates;
  if(workflow.objective||selected&&workflow.table?.selectedExecution&&selected.execution!==workflow.table.selectedExecution)return null;
  return workflow.table?.storedStates;
};
const workflowBackfillCount=(workflow,mode=null)=>{
  if(workflow instanceof PipelineWorkflowGroup){
    const counts=workflow.members.map(member=>workflowBackfillConfigured(member)?workflowBackfillCount(member):0);
    return counts.every(validStoredCount)?counts.reduce((sum,count)=>sum+count,0):null;
  }
  if(workflow.paper8Variant&&!mode)return null;
  const backfill=workflow.table?.backfill;
  const execution=(mode??storageMode(workflow))?.execution??workflow.table?.selectedExecution;
  if(workflow.objective&&mode&&mode.execution!==workflow.objective.execution
    ||typeof execution!=='string'||!execution||backfill?.execution!==execution
    ||!['iCEpochGreedyNeuralUCB','iCEpochGreedyNUCB'].includes(backfill.model)
    ||!validStoredCount(backfill.completed)||!Number.isSafeInteger(backfill.expected)
    ||backfill.expected<=0||backfill.completed>backfill.expected)return null;
  if(mode?.runPrefix===true){
    const cap=mode.experiment?.expected;
    return Number.isSafeInteger(cap)&&cap>0?Math.min(backfill.completed,cap):null;
  }
  return backfill.completed;
};
const workflowBackfillConfigured=(workflow,mode=null)=>{
  if(workflow instanceof PipelineWorkflowGroup)return workflow.members.some(member=>workflowBackfillConfigured(member));
  if(workflow.paper8Variant&&!mode)return false;
  const backfill=workflow.table?.backfill;
  if(!backfill)return false;
  const execution=(mode??storageMode(workflow))?.execution??workflow.table?.selectedExecution;
  return !backfill.execution||!execution||backfill.execution===execution;
};
const workflowStorageCaption=(workflow,stage,mode=null)=>{
  if(!['allocators','evaluators','experiments','models'].includes(stage))return '';
  const display=(count,width=1)=>validStoredCount(count)?String(count).padStart(width,'0'):'--';
  if(stage==='evaluators')return `${workflowBackfillConfigured(workflow,mode)?display(workflowBackfillCount(workflow,mode)):'NBF'} iCEGNUCB`;
  const counts=storedStateCounts(workflow,mode)?.[stage==='allocators'?'evaluators':stage];
  return `${stage==='experiments'?`${display(counts?.git)} Git, `:''}${display(counts?.drive)} Drive, ${display(counts?.local,2)} Local`;
};
const workflowStorageHTML=(workflow,stage,mode=null)=>{
  const caption=workflowStorageCaption(workflow,stage,mode);
  return caption?`<small class="workflow-progress-extra">${escapeHTML(caption)}</small>`:'';
};
const evaluatorFooterHTML=(workflow,mode,dataset,content=null)=>{
  const prepared=preparedDatasetHTML(dataset);
  return `<span class="workflow-evaluator-footer">${content??workflowStorageHTML(workflow,'evaluators',mode)}${prepared?`<span aria-hidden="true">|</span>${prepared}`:''}</span>`;
};

export class PipelineWorkflow{
  constructor(number,stageStatus=null,status=null,readiness=null,displayName=null,progress=null,positions=null,table=null,objective=null){
    if(!Number.isSafeInteger(number)||number<1||number>999999999)throw new Error('Invalid pipeline number.');
    this.progress=validPipelineExecutionProgress(progress)?progress:null;
    this.positions=positions;
    this.table=table;
    this.objective=objective;
    this.number=number;this.stageStatus=stageStatus;this.status=status;this.readiness=readiness;this.displayName=typeof displayName==='string'&&displayName.length<=300?displayName:null;
  }
  get label(){return this.objective?.label??'Pipeline '+this.number;}
  get key(){return this.number;}
  get navigable(){return true;}
  get followsExecutionStatus(){return !this.objective;}
  get layerModes(){return this.paper8Tiers;}
  get rowIdentity(){return this.objective?`data-workflow-execution="${escapeHTML(this.objective.execution)}" data-workflow-parent="${this.number}" data-workflow-layer=""`:`data-workflow-number="${this.number}"`;}
  get disclosureIdentity(){return `data-number="${this.number}"`;}
  get url(){return (this.objective?this.monitorURL.split('#')[0]:'')+'#crisp/run/'+this.number;}
  get monitorURL(){
    const execution=this.objective?.execution??primaryTenRun(this.table)?.execution??this.table?.executions?.find(mode=>mode.runPrefix!==true&&mode.active)?.execution??this.table?.selectedExecution;
    return `management.html?pipelineSource=git&runHistoryPipeline=${this.number}${execution?`&runHistoryExecution=${encodeURIComponent(execution)}`:''}#crisp/run`;
  }
  get counts(){
    if(this.layerModes.length){
      const layers=this.layerModes;
      return {allocators:sumLayerCounters(layers.map(layer=>layer.stageStatus?.allocators)),
        experiments:sumLayerCounters(layers.map(layer=>layer.experiment)),models:sumLayerCounters(layers.map(layer=>layer.model)),
        evaluators:Object.fromEntries(['allocators','experiments','models'].map(stage=>
          [stage,sumLayerCounters(layers.map(layer=>layer.stageStatus?.evaluators?.[stage]))]))};
    }
    const counts={...(this.progress?.stages??this.stageStatus)};
    for(const [axis,stage] of [['experiment','experiments'],['model','models']]){
      const count=this.positions?.[axis];
      if(Number.isSafeInteger(count?.current)&&Number.isSafeInteger(count?.expected))counts[stage]={completed:count.current,expected:count.expected};
      if(this.table?.verifiedCountsAt&&this.stageStatus?.[stage])counts[stage]=this.stageStatus[stage];
    }
    const main=this.table?.executions?.find(mode=>mode===this.objective)??primaryTenRun(this.table);
    if(main){
      counts.experiments=main.experiment;counts.models=main.model;
      counts.allocators=main.stageStatus?.allocators??main.sharedStageEvidence?.allocators??counts.allocators;
      const evaluated=main.stageStatus?.evaluators??counts.evaluators;
      counts.evaluators=main.experiment&&main.model&&evaluated?.experiments?.expected===main.experiment.expected
        &&evaluated?.models?.expected===main.model.expected?evaluated:null;
    }
    return counts;
  }
  get rowStatus(){if(['done','ready','resume','issue','stopped','not-running'].includes(this.status))return rowStates[this.status];if(this.progress)return stages.every(stage=>this.stageState(stage)==='complete')?rowStates.complete:rowStates.partial;return typeof this.status==='string'&&Object.hasOwn(rowStates,this.status)?rowStates[this.status]:{state:'unknown',label:'—'};}
  sectionId(stage){return `pipeline-workflow-${this.number}-${stage}`;}
  stageState(stage,document=null){
    if(!this.objective&&!this.progress&&typeof document?.status==='string'&&Object.hasOwn(rowStates,document.status))return rowStates[document.status].state;
    const counts=stage.percentages?stage.counters.map(label=>this.counts?.evaluators?.[label.toLowerCase()]):[this.counts?.[stage.key]];
    const valid=counts.every(pair=>Number.isSafeInteger(pair?.completed)&&Number.isSafeInteger(pair?.expected)&&pair.expected>0&&pair.completed>=0&&pair.completed<=pair.expected);
    if(!valid)return 'idle';
    return counts.every(pair=>pair.completed===pair.expected)?'complete':counts.some(pair=>pair.completed>0)?'partial':'idle';
  }
  stageHTML(stage,document=null,mode=null,preparedDataset=null,evaluatorContent=null){
    const counters=stage.counters.map(label=>{const counts=stage.percentages?this.counts?.evaluators?.[label.toLowerCase()]:this.counts?.[stage.key];return workflowProgressHTML(counts?.completed,counts?.expected,label,stage.percentages,Boolean(this.progress));}).join('');
    const identity=`class="workflow-stage" data-workflow-stage="${stage.id}" data-workflow-state="${this.stageState(stage,document)}"`;
    const navigation=`href="${escapeHTML(this.url)}/${stage.id}" aria-label="${escapeHTML(this.label)}: ${stage.label}"`;
    const summary=`<span class="workflow-stage-summary">${stage.percentages?`<span class="workflow-evaluations">${counters}</span>`:counters}${stage.percentages?'':workflowStorageHTML(this,stage.key,mode)}</span>`;
    const body=this.navigable?`<a class="workflow-stage-link" ${navigation}>${summary}</a>`:summary;
    return stage.percentages?`<div ${identity}>${body}${evaluatorFooterHTML(this,mode,preparedDataset,evaluatorContent)}</div>`
      :this.navigable?`<a ${identity} ${navigation}>${summary}</a>`:`<div ${identity}>${summary}</div>`;
  }
  get validated(){
    if(this.layerModes.length)return this.layerModes.length===3&&this.layerModes.every(mode=>this.paper8Objective(mode).validated);
    const selected=this.objective??primaryTenRun(this.table)??this.table?.executions?.find(mode=>mode.runPrefix!==true&&mode.active);
    return (selected?.status==='Done'||!selected&&['done','complete'].includes(this.status))
      &&Boolean(preparedDatasetHTML(selected?.preparedDataset))&&stages.every(stage=>this.stageState(stage)==='complete');
  }
  rowHTML(executionStatus=null,tableSubtitle=null,disclosure=null,presentation=null){
    const layers=this.layerModes;
    const main=this.objective??(layers.length?null:primaryTenRun(this.table));
    const layerLabels=layers.map(layer=>modeBadge(layer).label);
    const layerStatus=layerLabels.includes('Running')?{state:'running',label:'Running'}
      :layers.length===3&&layerLabels.every(label=>label==='Done')?{state:'complete',label:'Done'}
      :layerLabels.some(label=>label==='Unknown'||label==='Status unavailable')?{state:'unknown',label:'Unknown'}
      :layerLabels.includes('Postprocessing')?{state:'partial',label:'Postprocessing'}
      :layers.length===3&&layerLabels.every(label=>label==='Not running')?{state:'idle',label:'Not running'}
      :{state:'partial',label:'Resume'};
    executionStatus=main&&this.followsExecutionStatus&&executionStatus?.state==='running'&&main.status!=='Done'?executionStatus:main?{...modeBadge(main),...(this.objective&&main.stale?{
      notice:`Stale · last Git pin verification: ${new Date(main.checkedAt*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}`}:{})}
      :displayExecutionStatus(executionStatus,this.status);
    const saved=this.rowStatus;
    if(layers.length)executionStatus={label:layerStatus.label,state:layerStatus.state==='complete'||layerStatus.state==='idle'
      ?'idle':layerStatus.state==='running'?'running':layerStatus.state==='unknown'?'unknown':'warning'};
    if(presentation)executionStatus=presentation;
    const status=presentation?{state:presentation.rowState??presentation.state,label:presentation.label}:layers.length?layerStatus:!main&&saved.state==='complete'?saved:executionStatus?.state==='running'?{state:'running',label:'Running'}
      :main?{state:{Done:'complete','Not running':'idle',Unknown:'unknown'}[executionStatus.label]??'partial',label:executionStatus.label}
      :executionStatus?.label==='Unknown'?{state:'unknown',label:'Unknown'}:saved;
    const selected=layers.length?null:this.objective??main??this.table?.executions?.find(mode=>mode.runPrefix!==true&&mode.active);
    const composed=this.table?.composedPreparedDataset;
    const components=composed?.componentDatasets;
    const parentPrepared=layers.length>1&&Array.isArray(components)&&components.length===layers.length
      &&composed.records===layers.reduce((total,layer)=>total+(layer.model?.expected??0),0)
      &&layers.every(layer=>layer.status==='Done'&&components.some(component=>
        component.datasetId===layer.preparedDataset?.datasetId&&component.revision===layer.preparedDataset?.revision
        &&component.records===layer.preparedDataset?.records))?composed:null;
    const recordedRuns=main?.runs??(this.table?.runs===10?10:selected?.runs??this.progress?.targetRuns??this.table?.runs);
    const runs=(Array.isArray(recordedRuns)?recordedRuns:[recordedRuns]).filter(value=>Number.isSafeInteger(value)&&value>0);
    const family=this.table?.family??this.table?.configuration?.family??this.table?.settings?.family
      ??/^Paper\s*\d+/i.exec(tableSubtitle??this.displayName??'')?.[0]??'';
    const reference=spectrumTier(this.number,this.table)??this.objective?.label
      ??this.table?.spectrumTier??this.table?.variant??this.table?.configuration?.variant??this.table?.settings?.variant
      ??this.paper8Variant??(/Paper base/i.test(tableSubtitle??'')?'Paper base':/testbed/i.test(tableSubtitle??'')?'Testbed'
        :selected&&!/^\d+ runs?$/.test(selected.label??'')?selected.label:'');
    const schedule=workflowCaptionText(runs,family,reference);
    const subtitle=schedule||pipelineDisplayText(tableSubtitle);
    const validated=workflowValidationCaption(selected?.checkedAt??this.table?.verifiedCountsAt??this.table?.checkedAt);
    const scope=(subtitle?`<small class="workflow-target-scope">${escapeHTML(subtitle)}</small>`:'')
      +(validated?`<small class="workflow-target-scope">${escapeHTML(validated)}</small>`:'');
    const toggle=disclosure?`<button type="button" class="workflow-pipeline-toggle" data-crisp-action="workflow-toggle-details" data-crisp-field="workflow-details-${this.key}" ${this.disclosureIdentity} data-expanded="${disclosure.expanded}" aria-expanded="${disclosure.expanded}" aria-controls="${escapeHTML(disclosure.id)}" aria-label="${disclosure.expanded?'Collapse':'Expand'} ${escapeHTML(this.label)} details">${disclosure.expanded?'Collapse':'Expand'}</button>`:'';
    const name=`${this.objective?'↳ ':''}${escapeHTML(pipelineDisplayText(this.label))}`;
    const nameHTML=this.navigable?`<a class="workflow-pipeline-name" href="${escapeHTML(this.url)}">${name}</a>`:`<span class="workflow-pipeline-name">${name}</span>`;
    const statusHTML=this.navigable&&!presentation?`<a href="${this.monitorURL}" aria-label="${escapeHTML(this.label)} execution monitor">${executionStatusHTML(executionStatus)}</a>`:executionStatusHTML(executionStatus);
    return `<tr ${this.rowIdentity} data-workflow-state="${status.state}" title="Workflow status: ${status.label}"><th scope="row">${nameHTML}${scope}<span class="workflow-screen-reader"> · ${status.label}</span></th><td class="workflow-status-cell">${statusHTML}${toggle}</td>${stages.map((stage,index)=>`${index?'<td class="workflow-connector" aria-hidden="true">→</td>':''}<td>${this.stageHTML(stage,null,null,stage.percentages?parentPrepared??selected?.preparedDataset:null,presentation?.evaluatorFooter??null)}</td>`).join('')}</tr>`;
  }
  get paper8Variant(){
    if(this.objective||this.table?.family!=='Paper 8')return null;
    return this.number===130?'Base':this.number===164?'Standard':null;
  }
  get paper8Tiers(){
    return this.paper8Variant==='Standard'?tenRunParents(this.table):this.paper8Variant==='Base'?this.table.baseLayers??[]:[];
  }
  get selectedPaper8Tier(){
    const requested=new URLSearchParams(globalThis.location?.search??'').get('runHistoryExecution');
    return this.paper8Tiers.find(mode=>mode.execution===requested)
      ??this.paper8Tiers.find(mode=>mode.active)??primaryTenRun(this.table);
  }
  paper8Objective(mode){
    const saved=this.table.savedExecutionStages;
    return new PipelineWorkflow(this.number,mode.stageStatus??(saved?.execution===mode.execution?saved.stageStatus:null),null,null,null,null,null,
      {family:'Paper 8',executions:[mode],backfill:this.table.backfill},mode);
  }
  paper8LayerRowsHTML({milestones=false,presentation=null,modeVisible=null}={}){
    return this.paper8Tiers.filter(mode=>!modeVisible||modeVisible(mode)).map(mode=>{
      const workflow=this.paper8Objective(mode);
      const children=milestones?scheduleMilestones(this.table.executions??[],mode.execution):[];
      return workflow.rowHTML(null,null,null,presentation?.(mode))+workflow.executionRowsHTML(children,presentation,modeVisible);
    }).join('');
  }
  executionRowsHTML(visible=null,presentation=null,modeVisible=null){
    const executions=this.table?.executions??[];
    const main=primaryTenRun(this.table);
    if(!visible){
      const scope=main?.execution??this.table?.selectedExecution;
      const tenRun=main||this.table?.runs===10||executions.some(mode=>mode.runPrefix===true);
      visible=tenRun?scheduleMilestones(executions,scope)
        :executions.filter(mode=>mode.runPrefix!==true&&!mode.active&&mode.execution!==scope);
    }
    return visible.filter(mode=>!modeVisible||modeVisible(mode)).map(mode=>{
      const url=mode.runPrefix===true?this.url:`management.html?pipelineSource=git&runHistoryPipeline=${this.number}&runHistoryExecution=${encodeURIComponent(mode.execution)}#crisp/run`;
      const status=presentation?.(mode)??modeBadge(mode);
      const verifiedAt=new Date(mode.checkedAt*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
      const notice=presentation?status.notice:`${mode.stale?'Stale · last':'Last'} ${mode.spectrumEvidence?'checkpoint':'Git pin'} verification: ${verifiedAt}`;
      const scope=mode.runPrefix===true?'Cumulative milestone':`${mode.runs} runs`;
      const destination=mode.runPrefix===true?'parent workflow':'execution monitor';
      const identity=mode.runPrefix===true?`${mode.execution}-milestone-${mode.runs}`:mode.execution;
      const label=this.objective&&mode.runPrefix===true?`${mode.runs} runs`:mode.label;
      if(mode.runPrefix===true){
        const covered={experiments:mode.experiment,models:mode.model};
        const shared={...mode.stageStatus,...covered};
        const workflow=new PipelineWorkflow(this.number,shared,null,null,null,null,null,
          {selectedExecution:mode.execution,backfill:this.table?.backfill},this.objective);
        const cells=stages.map((stage,index)=>`${index?'<td class="workflow-connector" aria-hidden="true">→</td>':''}<td>${workflow.stageHTML(stage,null,mode,stage.percentages?mode.preparedDataset:null,status.evaluatorFooter??null)}</td>`).join('');
        return `<tr data-workflow-execution="${escapeHTML(identity)}" data-workflow-parent="${this.number}" data-workflow-milestone="${mode.runs}"><th scope="row"><a class="workflow-pipeline-name" href="${escapeHTML(url)}">↳ ${escapeHTML(label)}</a><small class="workflow-target-scope">${scope}</small></th><td>${executionStatusHTML({...status,notice})}</td>${cells}</tr>`;
      }
      return `<tr data-workflow-execution="${escapeHTML(identity)}" data-workflow-parent="${this.number}"><th scope="row"><a class="workflow-pipeline-name" href="${escapeHTML(url)}" aria-label="Pipeline ${this.number}: ${escapeHTML(label)} ${destination}">${mode.runPrefix===true?'↳ ':''}${escapeHTML(label)}</a><small class="workflow-target-scope">${scope}</small></th><td>${executionStatusHTML({...status,notice})}</td><td colspan="2">${workflowStorageHTML(this,'allocators',mode)}</td><td>${workflowProgressHTML(mode.experiment.completed,mode.experiment.expected,'Experiments',false,true)}${workflowStorageHTML(this,'experiments',mode)}${mode.stale?`<small class="workflow-progress-extra">${escapeHTML(notice)}</small>`:''}</td><td></td><td>${workflowProgressHTML(mode.model.completed,mode.model.expected,'Models',false,true)}${workflowStorageHTML(this,'models',mode)}</td><td colspan="2">${evaluatorFooterHTML(this,mode,mode.preparedDataset,status.evaluatorFooter??null)}</td></tr>`;
    }).join('');
  }
  paper8DetailsHTML(){
    return `<section class="pipeline-workflows"><nav class="workflow-breadcrumb" aria-label="Workflow breadcrumbs"><a href="#crisp/run">Run Pipelines</a></nav><h2>${this.label} · DQN Full Spectrum · ${this.paper8Variant}</h2><div class="workflow-list-scroll"><table class="pipeline-workflows-table">${workflowTableHead}<tbody>${this.paper8LayerRowsHTML({milestones:true})}</tbody></table></div></section>`;
  }
  detailHTML({entry=null,detail=null,state='idle',error=null,executionStatus=null,stage=null}={}){
    if(this.paper8Tiers.length){
      if(!stage)return this.paper8DetailsHTML();
      const mode=this.selectedPaper8Tier;
      if(mode)return this.paper8Objective(mode).detailHTML({stage,detail,state,error,executionStatus:modeBadge(mode)});
    }
    executionStatus=displayExecutionStatus(executionStatus,this.status);
    const workflow=detail?.workflow;
    const metadata=workflowLogHTML({entry,workflow,executionStatus,referenceHTML,nextActionsHTML})+workflowReadinessHTML(entry?.readiness??this.readiness);
    const caption=this.progress?escapeHTML(executionProgressScope(this.progress)):!entry?.latest&&knownWorkflowExecution(executionStatus)?'Static workflow metadata is unavailable; refer to the admitted execution status and progress.':'Saved-capture reconstruction · not a live run.';
    const label=escapeHTML(this.label);
    return `<section class="pipeline-workflows" aria-label="${label} workflow"><nav class="workflow-breadcrumb" aria-label="Workflow breadcrumbs"><a href="#crisp/run">Run Pipelines</a><span aria-hidden="true">/</span>${this.objective?`<a href="${escapeHTML(this.url)}">${label}</a>`:`<span>${label}</span>`}</nav><h2>${label} workflow</h2><p class="workflow-execution-detail"><strong>Live status:</strong> ${executionStatusHTML(executionStatus)}</p>${this.displayName?`<p class="workflow-caption">${escapeHTML(this.displayName)}</p>`:''}<p class="workflow-caption">${caption} Click a stage to go to its section. Pinned documents below remain the historical source version.</p>${metadata}${state==='loading'?'<p role="status">Reading pinned workflow and stage documents…</p>':''}${error?`<p class="crisp-error" role="alert">${escapeHTML(error)}</p>`:''}<div class="workflow-diagram-scroll"><div class="workflow-diagram"><div class="workflow-stages">${stages.map((stage,index)=>`${index?'<span class="workflow-connector" aria-hidden="true">→</span>':''}${this.stageHTML(stage,detail?.stages?.[stage.key])}`).join('')}</div><svg class="workflow-repeat" viewBox="0 0 1000 56" preserveAspectRatio="none" role="img" aria-label="Repeat for the next scheduled run or allocator"><path d="M 885 1 V 26 Q 885 38 873 38 H 127 Q 115 38 115 26 V 1 M 109 9 L 115 1 L 121 9"/><text x="500" y="29" text-anchor="middle">Repeat for the next scheduled run / allocator</text></svg></div></div><div class="workflow-module-sections">${stages.map(stage=>`<section id="${this.sectionId(stage.id)}" class="workflow-module" data-workflow-state="${this.stageState(stage,detail?.stages?.[stage.key])}" data-workflow-stage="${stage.id}" tabindex="-1" aria-labelledby="${this.sectionId(stage.id)}-heading"><details data-disclosure="workflow-stage:${this.number}:${stage.id}"><summary><h3 style="display:inline" id="${this.sectionId(stage.id)}-heading">${stage.label}</h3>${this.progress?`<p>Current target progress: ${stage.counters.map(label=>{const counts=stage.percentages?this.counts.evaluators[label.toLowerCase()]:this.counts[stage.key];return `${escapeHTML(label)} ${counts.completed} / ${counts.expected} · ${Math.floor(100*counts.completed/counts.expected)}% · ${counts.expected-counts.completed} remaining · ${counts.reused} reused`;}).join('; ')}</p>`:''}</summary>${stageDocumentHTML(detail?.stages?.[stage.key],workflow?.stageDocuments?.[stage.key],detail?.reference,detail?.stages?.experiments?.presentation)}</details></section>`).join('')}</div></section>`;
  }
}

class SpectrumLayerWorkflow extends PipelineWorkflow{
  constructor(workflow){
    super(workflow.number,workflow.stageStatus,workflow.status,workflow.readiness,workflow.displayName,workflow.progress,
      workflow.positions,workflow.table,primaryTenRun(workflow.table));
  }
  get label(){return `Pipeline ${this.number}`;}
  get followsExecutionStatus(){return true;}
}

export class PipelineWorkflowGroup extends PipelineWorkflow{
  constructor(members,executionStatuses={}){
    if(members.length!==3||members.some((member,index)=>member?.number!==Number(Object.keys(spectrumTiers)[index])
      ||!spectrumTier(member.number,member.table)||!primaryTenRun(member.table)))throw new Error('Hybrid S requires three registered ten-run layers.');
    super(members[0].number,null,null,null,null,null,null,{family:'Hybrid S',runs:10});
    this.members=members;
    this.executionStatuses=executionStatuses;
  }
  get key(){return spectrumGroupKey;}
  get label(){return 'Hybrid S';}
  get navigable(){return false;}
  get rowIdentity(){return `data-workflow-group="${this.key}"`;}
  get disclosureIdentity(){return `data-group="${this.key}"`;}
  get layerModes(){return this.members.map(member=>{
    const mode=primaryTenRun(member.table),live=this.executionStatuses?.[String(member.number)];
    return {...mode,stageStatus:member.counts,...(live?.state==='running'&&mode.status!=='Done'?{status:'Running'}:{})};
  });}
  get validated(){return this.members.every(member=>member.validated);}
  childRowsHTML(presentation=null){return this.members.map(member=>new SpectrumLayerWorkflow(member).rowHTML(this.executionStatuses?.[String(member.number)],null,null,presentation?.(member,null))).join('');}
}

export class PipelineWorkflowView{
  constructor(){this.route={number:null,stage:null};this.page=1;this.pageSize=10;this.sortOrder='family';this.index=null;this.indexState='idle';this.indexError=null;this.detail=null;this.detailError=null;this.detailState='idle';this.detailGeneration=0;this.expandedPipelines=new Map([[141,false],[164,false],[130,false],[100,false],[110,false],[120,false],[165,false],[166,false],[167,false],[171,false],[172,false],[173,false],[spectrumGroupKey,false]]);}
  setExpanded(number,expanded){
    if(number!==spectrumGroupKey&&(!Number.isSafeInteger(number)||number<1||number>999999999)||typeof expanded!=='boolean')return false;
    this.expandedPipelines.set(number,expanded);return true;
  }
  isExpanded(workflow,executionStatus=null){
    return this.expandedPipelines.get(workflow.key??workflow.number)??(!workflow.validated||executionStatus?.state==='running');
  }
  setSort(order){
    if(!Object.hasOwn(workflowSortOptions,order))return false;
    this.sortOrder=order;this.page=1;return true;
  }
  navigate(hash){
    const route=workflowRoute(hash)??{number:null,stage:null};
    if(route.number!==this.route.number){this.detailGeneration++;this.detail=null;this.detailError=null;this.detailState='idle';}
    this.route=route;
  }
  get targetId(){return this.route.number&&this.route.stage?new PipelineWorkflow(this.route.number).sectionId(this.route.stage):null;}
  movePage(direction,periods,tableCatalog=this.index){
    if(this.route.number||![-1,1].includes(direction))return false;
    const folders=listedWorkflowFolders(workflowFolders(periods),tableCatalog);
    const group=Object.keys(spectrumTiers).every(number=>folders.some(folder=>folder.number===Number(number))
      &&spectrumTier(Number(number),workflowEntry(tableCatalog,number)?.taeTable)&&primaryTenRun(workflowEntry(tableCatalog,number)?.taeTable));
    const pages=Math.max(1,Math.ceil((folders.length+Number(group))/this.pageSize));
    const next=Math.min(pages,Math.max(1,this.page+direction));
    if(next===this.page)return false;
    this.page=next;return true;
  }
  render(periods,{state='ready',error=null,executionStatuses={},tableCatalog=null,tableActions=null,heading='Run Pipelines',caption=null,presentation=null,rowSupplement=null,modeVisible=null}={}){
    const rowIndex=tableCatalog??this.index;
    const capturedAt=rowIndex?.capturedAt;
    const captureNotice=capturedAt?'<p role="status">Read-only workflow snapshot · captured '+escapeHTML(capturedAt)+' · not live.</p>':'';
    if(capturedAt)tableActions=null;
    const folders=workflowFolders(periods);
    const workflows=(this.route.number?folders:listedWorkflowFolders(folders,rowIndex)).map(row=>{const entry=workflowEntry(rowIndex,row.number);return new PipelineWorkflow(row.number,entry?.stageStatus,entry?.status,entry?.readiness,entry?.displayName,executionStatuses?.[String(row.number)]?.progress,entry?.progress||entry?.taeTable?.verifiedCountsAt?null:entry?.liveWorkflowStatus?.runPositions??entry?.pinnedPipelineStatus?.pipelineStatus?.runPositions,entry?.taeTable);});
    if(this.sortOrder==='family')workflows.sort(compareWorkflowFamilies);
    else if(this.sortOrder!=='pipeline'){
      const order=this.sortOrder==='running'?['running','complete','ready','partial','idle','unknown']
        :this.sortOrder==='complete'?['complete','ready','running','partial','idle','unknown']
        :this.sortOrder==='idle'?['idle','partial','complete','ready','running','unknown']
        :['partial','running','complete','ready','idle','unknown'];
      const rank=row=>order.indexOf(workflowSortStatus(row.status,executionStatuses?.[String(row.number)]));
      workflows.sort((first,second)=>rank(first)-rank(second)||first.number-second.number);
    }
    if(this.route.number){
      const archived=this.index?.archivedPipelines?.[`Pipeline ${this.route.number}`];
      const workflow=workflows.find(row=>row.number===this.route.number)??(archived?new PipelineWorkflow(archived.pipelineNumber,archived.stageStatus,archived.status,archived.readiness,archived.displayName,executionStatuses?.[String(archived.pipelineNumber)]?.progress):null);
      if(workflow){
        const entry=archived??workflowEntry(rowIndex,workflow.number),detail=this.detail?.pipelineNumber===workflow.number&&['repository','commit','tag','path','sha256'].every(key=>this.detail.reference?.[key]===entry?.latest?.[key])?this.detail:null;
        return captureNotice+(archived||entry?.listPresentation?.archived?'<p role="status">Archived workflow evidence · not shown in the current pipeline table. Original history and job receipts are retained.</p>':'')+workflow.detailHTML({entry,detail,stage:this.route.stage,state:this.detailState,error:this.indexError??this.detailError,executionStatus:executionStatuses?.[String(workflow.number)]});
      }
      return `<section class="pipeline-workflows"><a href="#crisp/run">Back to Run Pipelines</a><p role="status">${state==='loading'?'Loading pipeline list…':'This pipeline is not in the current list.'}</p></section>`;
    }
    const members=spectrumMembers(workflows);
    if(members.every(Boolean))workflows.splice(workflows.findIndex(workflow=>members.includes(workflow)),0,new PipelineWorkflowGroup(members,executionStatuses));
    const pages=Math.max(1,Math.ceil(workflows.length/this.pageSize));
    this.page=Math.min(this.page,pages);
    const start=(this.page-1)*this.pageSize,visible=workflows.slice(start,start+this.pageSize);
    const archived=[...Object.values(this.index?.archivedPipelines??{}),...folders.map(({number})=>workflowEntry(rowIndex,number)).filter(entry=>entry?.listPresentation?.archived)];
    const archiveHTML=(archived.length?`<details data-disclosure="archived-workflows"><summary>Archived workflow evidence (${archived.length})</summary><p>Historical versions remain inspectable; no records or job receipts were deleted.</p><ul>${archived.map(entry=>`<li><a href="#crisp/run/${entry.pipelineNumber}">Pipeline ${entry.pipelineNumber} · ${escapeHTML(entry.listPresentation?.archived&&entry.displayName||'archived workflow')}</a></li>`).join('')}</ul></details>`:'')+pipelineRecordReferencesHTML(this.index?.retiredPipelineReferences);
    const sorting=`<label class="${tableActions?'':'crisp-toolbar'}">Sort workflows <select data-crisp-field="workflow-sort" aria-label="Sort workflows">${Object.entries(workflowSortOptions).map(([value,label])=>`<option value="${value}"${this.sortOrder===value?' selected':''}>${label}</option>`).join('')}</select></label>`;
    const toolbar=tableActions?`<div class="crisp-toolbar" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap">${sorting}<div class="crisp-actions"><button type="button" data-tae-table-refresh ${tableActions.pending?'disabled':''}>Refresh pipelines</button><button type="button" data-tae-table-create aria-haspopup="dialog">Create pipeline</button></div></div>${tableActions.notice?`<p role="status">${escapeHTML(tableActions.notice)}</p>`:''}`:sorting;
    const pagination=position=>position==='top'?captureNotice+toolbar:pages>1?`<nav class="crisp-actions workflow-pagination" aria-label="Workflow pages ${position}"><button data-crisp-action="workflow-list-previous" data-crisp-field="workflow-list-previous-${position}" ${this.page===1?'disabled':''}>Previous</button><span>${start+1}–${start+visible.length} of ${workflows.length} pipelines · Page ${this.page} of ${pages}</span><button data-crisp-action="workflow-list-next" data-crisp-field="workflow-list-next-${position}" ${this.page===pages?'disabled':''}>Next</button></nav>`:'';
    const rows=visible.map(workflow=>{
      const entry=workflow instanceof PipelineWorkflowGroup?null:workflowEntry(rowIndex,workflow.number);
      const subtitle=entry?.listPresentation?.subtitle??(entry?.taeTableAvailable===false?entry.displayName:null);
      const statusForMode=presentation?mode=>presentation(workflow,mode):null;
      const visibleMode=modeVisible?mode=>modeVisible(workflow,mode):null;
      const children=workflow instanceof PipelineWorkflowGroup?workflow.childRowsHTML(presentation):workflow.paper8Variant?workflow.paper8LayerRowsHTML({milestones:Boolean(presentation),presentation:statusForMode,modeVisible:visibleMode}):workflow.executionRowsHTML(null,statusForMode,visibleMode);
      const executionStatus=workflow instanceof PipelineWorkflowGroup?null:executionStatuses?.[String(workflow.number)];
      const disclosure=children?{id:`workflow-children-${workflow.key}`,expanded:this.isExpanded(workflow,executionStatus)}:null;
      return `<tbody>${workflow.rowHTML(executionStatus,subtitle,disclosure,presentation?.(workflow,null))}${rowSupplement?.(workflow,entry)??''}</tbody>${disclosure?`<tbody id="${disclosure.id}"${disclosure.expanded?'':' hidden'}>${children}</tbody>`:''}`;
    }).join('');
    const legend=presentation?'<div class="workflow-legend" aria-label="Mediation status colors"><span><i class="workflow-color-pending" aria-hidden="true"></i>Not mediated</span><span><i class="workflow-color-partial" aria-hidden="true"></i>In progress</span><span><i class="workflow-color-complete" aria-hidden="true"></i>Mediated</span></div>':'<div class="workflow-legend" aria-label="Workflow row status colors"><span><i class="workflow-color-pending" aria-hidden="true"></i>Not running</span><span><i class="workflow-color-partial" aria-hidden="true"></i>resume</span><span><i class="workflow-color-complete" aria-hidden="true"></i>Done</span><small>Row shade · not running / resume / done</small></div>';
    return `<section class="pipeline-workflows" aria-label="Pipeline workflows"><h2>${escapeHTML(heading)}</h2><p class="workflow-caption">${escapeHTML(caption??'Each ten-run row tracks one execution. The 3-, 5- and 8-run rows are milestones of that same work, not separate jobs. Counts represent verified present checkpoints, not inferred parent thresholds. Done requires a verified prepared dataset. Live status is separate.')}</p>${this.index?.catalogRef?'<p>Active Git catalog · refreshes automatically every 60 seconds. Archived evidence and all job receipts remain available below.</p>':''}${legend}${[error,tableCatalog?null:this.indexError].filter(Boolean).map(message=>`<p class="crisp-error" role="alert">${escapeHTML(message)}</p>`).join('')}${pagination('top')}<div class="workflow-list-scroll"><table class="pipeline-workflows-table"><caption class="workflow-screen-reader">Pipeline workflow stages. Each stage opens its section.</caption>${workflowTableHead}${rows||`<tbody><tr><td colspan="9">${state==='loading'?'Loading pipeline list…':error?'Pipeline list could not be loaded.':'No pipelines listed.'}</td></tr></tbody>`}</table></div>${pagination('bottom')}${archiveHTML}</section>`;
  }
}
