const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const clone=value=>structuredClone(value);
const completedRosterReference=(value,number)=>{
  const execution=value?.sourceScientificExecutionId;
  if(!object(value)||typeof execution!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(execution)
    ||value.datasetId!==`Pipeline_${number}:${execution}-completed-roster`
    ||typeof value.revision!=='string'||!/^sha256:[a-f0-9]{64}$/.test(value.revision)
    ||!Number.isSafeInteger(value.records)||value.records<=0)return null;
  return Object.fromEntries(['datasetId','revision','records','sourceScientificExecutionId'].map(name=>[name,value[name]]));
};
const currentPaperPipelines=new Set([100,110,120,130,164,165,166,167]);
const supersededPaperPipelines=new Set([10,11,12,13,131,132,133,134,135,163]);
const verifiedCount=pair=>Number.isSafeInteger(pair?.completed)&&Number.isSafeInteger(pair?.expected)
  &&pair.expected>0&&pair.completed>=0&&pair.completed<=pair.expected;
const paper8Objectives=new Map([
  ['paper8_m1_rate_only','Rate Only'],['paper8_m2_balanced','Balanced'],['paper8_m3_fidelity_only','Fidelity Only']
]);
const savedCounter=value=>{
  const pair={completed:value?.current,expected:value?.expected};
  return verifiedCount(pair)?pair:null;
};
const storedStateCounts=value=>{
  if(!object(value))return null;
  return Object.fromEntries(Object.entries({evaluators:['drive','local'],experiments:['git','drive','local'],models:['drive','local']})
    .map(([stage,providers])=>[stage,Object.fromEntries(providers.map(provider=>{
      const count=value[stage]?.[provider];
      return [provider,Number.isSafeInteger(count)&&count>=0?count:null];
    }))]));
};
const storedStateProjection=value=>Object.hasOwn(value,'storedStates')?{storedStates:storedStateCounts(value.storedStates)}:{};
const executionHeartbeat=(executions,execution,now)=>{
  const live=executions?.live?.[execution];
  return ['running','not-running','unknown'].includes(live?.state)&&Number.isSafeInteger(live.checkedAt)
    &&live.checkedAt<=now&&now-live.checkedAt<=35*60?live:null;
};

export function completedRosterLinkReference(entry,mode){
  const number=entry?.pipelineNumber,execution=mode?.execution,primary=mode?.preparedDataset;
  if(!Number.isSafeInteger(number)||number<1||entry?.taeWorkflowRef?.repository!=='pzg8794/TAE_Workflow'
    ||typeof entry.taeWorkflowRef.commit!=='string'||!/^[a-f0-9]{40}$/.test(entry.taeWorkflowRef.commit)
    ||typeof execution!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(execution)
    ||![undefined,false].includes(mode.runPrefix)||!Number.isSafeInteger(mode.runs)||mode.runs<1
    ||mode.status!=='Done'||mode.postprocessingVerified!==true
    ||!verifiedCount(mode.experiment)||mode.experiment.completed!==mode.experiment.expected
    ||!verifiedCount(mode.model)||mode.model.completed!==mode.model.expected
    ||primary?.datasetId!==`Pipeline_${number}:${execution}`
    ||typeof primary.revision!=='string'||!/^sha256:[a-f0-9]{64}$/.test(primary.revision)
    ||primary.records!==mode.model.expected)return null;
  const alternate=completedRosterReference(entry.taeTable?.completedRosterPreparedDataset,number);
  return alternate?.sourceScientificExecutionId===execution?alternate:null;
}

const bindStoredStateInventory=(entry,inventory,now)=>{
  if(!object(inventory)||inventory.version!==entry.taeWorkflowRef?.commit
    ||!Number.isSafeInteger(inventory.checkedAt)||inventory.checkedAt>now
    ||!object(inventory.executions)||Object.keys(inventory.executions).length>100)return entry;
  const scopes=Object.fromEntries(Object.entries(inventory.executions).flatMap(([execution,value])=>{
    const counts=storedStateCounts(value);
    return /^[A-Za-z0-9_-]{1,120}$/.test(execution)&&counts?[[execution,counts]]:[];
  }));
  const table={...entry.taeTable};
  for(const field of ['executions','baseLayers'])if(Array.isArray(table[field])){
    table[field]=table[field].map(mode=>Object.hasOwn(scopes,mode.execution)
      ?{...mode,storedStates:clone(scopes[mode.execution])}:mode);
  }
  const selected=table.selectedExecution??inventory.selectedExecution;
  if(Object.hasOwn(scopes,selected))table.storedStates=clone(scopes[selected]);
  return {...entry,taeTable:table};
};

function observedExecutions(executions,version,state,fresh,now,spectrum,number){
  if(executions?.version!==version||!object(executions.modes)
    ||!Number.isSafeInteger(executions.checkedAt)||executions.checkedAt>now)return [];
  const verificationTime=spectrum?executions.spectrumEvidence.checkedAt:executions.checkedAt;
  const stale=executions.stale===true||now-verificationTime>60*60;
  // Milestones describe an exact prefix of the same execution, never a prorated
  // or clamped view of the parent's total. Older receipts may lack exact counters.
  const milestoneEvidence=(mode,legacy=false)=>{
    const parents=Object.values(executions.modes).filter(candidate=>candidate?.runs===10
      &&candidate.runPrefix!==true&&candidate.execution===mode.execution);
    const parent=parents[0];
    const receiptOnly=mode.checkpointsReady===true&&mode.experiment==null&&mode.model==null
      &&parent&&verifiedCount(parent.experiment)&&verifiedCount(parent.model)
      &&mode.expectedOutcomes===parent.model.expected*mode.runs/parent.runs;
    const completePrefix=stage=>{
      const expected=parent[stage].expected*mode.runs/parent.runs;
      return {completed:expected,expected};
    };
    const experiment=receiptOnly?completePrefix('experiment'):mode.experiment;
    const model=receiptOnly?completePrefix('model'):mode.model;
    const scoped=[3,5,8].includes(mode.runs)&&parents.length<=1
      &&(parent||mode.execution===executions.active)&&verifiedCount(experiment)&&verifiedCount(model)
      &&(mode.expectedOutcomes===undefined||mode.expectedOutcomes===model.expected)
      &&(!parent||['experiment','model'].every(stage=>verifiedCount(parent[stage])
        &&({experiment,model})[stage].expected*10===parent[stage].expected*mode.runs
        &&({experiment,model})[stage].completed<=parent[stage].completed));
    const declared=mode.checkpointsReady===true
      ||(legacy&&mode.checkpointsReady===undefined&&mode.postprocessingVerified===true);
    const checkpointsReady=Boolean(scoped&&declared
      &&experiment.completed===experiment.expected&&model.completed===model.expected);
    const dataset=mode.preparedDataset;
    const preparedDataset=checkpointsReady
      &&dataset?.datasetId===`Pipeline_${number}:${mode.execution}-milestone-${mode.runs}`
      &&/^sha256:[a-f0-9]{64}$/.test(dataset.revision??'')
      &&dataset.records===model.expected?dataset:null;
    // A legacy false-ready marker could contain clamped counters. Preserve its
    // incomplete status but do not promote those numbers as exact evidence.
    const exact=scoped&&(legacy||mode.prefixCountsExact===true||checkpointsReady);
    return {experiment:exact?experiment:null,model:exact?model:null,checkpointsReady,preparedDataset,
      status:preparedDataset?'Done':checkpointsReady?'Dataset pending':scoped||mode.checkpointsReady===false?'Incomplete':'Not pinned to Git'};
  };
  const modes=Object.values(executions.modes).flatMap(mode=>{
    if(!/^[A-Za-z0-9_-]{1,120}$/.test(mode?.execution??'')||typeof mode.label!=='string'||mode.label.length>40
      ||!Number.isSafeInteger(mode.runs)||mode.runs<1||!verifiedCount(mode.experiment)||!verifiedCount(mode.model))return [];
    if(mode.runPrefix===true)return [{...mode,...storedStateProjection(mode),...milestoneEvidence(mode,true),active:false,stale,
      checkedAt:verificationTime,spectrumEvidence:Boolean(spectrum)}];
    const active=mode.execution===executions.active;
    const count=mode.experiment;
    const observed=executionHeartbeat(executions,mode.execution,now)?.state;
    const done=mode.postprocessingVerified===true&&count.completed===count.expected&&mode.model.completed===mode.model.expected;
    const dataset=mode.preparedDataset;
    const preparedDataset=done&&dataset?.datasetId===`Pipeline_${number}:${mode.execution}`
      &&/^sha256:[a-f0-9]{64}$/.test(dataset.revision??'')&&dataset.records===mode.model.expected?dataset:null;
    const experiment=count,model=mode.model;
    const status=done?'Done':observed==='running'?'Running':observed==='not-running'?'Not running'
      :observed==='unknown'?'Unknown':active&&fresh&&state==='running'?'Running':active&&(!fresh||state==='unknown')
      ?'Unknown':count.completed===count.expected?'Postprocessing':count.completed?'Resume':'Not running';
    return [{...mode,...storedStateProjection(mode),experiment,model,preparedDataset,active,status,stale,checkedAt:verificationTime,
      spectrumEvidence:Boolean(spectrum)}];
  });
  if(!object(executions.milestones))return modes;
  const milestones=Object.values(executions.milestones).flatMap(marker=>{
    if(!/^[A-Za-z0-9_-]{1,120}$/.test(marker?.execution??'')||![3,5,8].includes(marker.runs)
      ||typeof marker.label!=='string'||typeof marker.checkpointsReady!=='boolean'
      ||!Number.isSafeInteger(marker.expectedOutcomes)||marker.expectedOutcomes<=0)return [];
    return [{...marker,...storedStateProjection(marker),...milestoneEvidence(marker),runPrefix:true,active:false,stale,checkedAt:verificationTime,
      spectrumEvidence:Boolean(spectrum)}];
  });
  return [...modes.filter(mode=>mode.runPrefix!==true),...milestones];
}

export function unverifiedCohortStatus(reporting,status){
  if(reporting!=='cohort-boundary'||status?.label==='Done')return null;
  return {state:'unknown',label:'Unknown',notice:'The runner reports at cohort boundaries. The saved Git record does not confirm whether it is still running.'};
}

export function projectTableObservation(catalog,observation,{now=Date.now()/1000}={}){
  if(!catalog||observation?.schema!=='tae-table-observation/v1'||!object(observation.rows)
    ||!Number.isSafeInteger(observation.checkedAt)||observation.checkedAt>now)return catalog;
  const pipelines={...catalog.pipelines},executionStatuses={...catalog.executionStatuses};
  const fresh=now-observation.checkedAt<=35*60;
  const checkedAt=new Date(observation.checkedAt*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  for(const [number,row] of Object.entries(observation.rows)){
    const key=`Pipeline ${number}`,entry=pipelines[key];
    if(!entry||entry.listPresentation?.archived||!object(row)||!['local','docker-cloud','recorded'].includes(row.host))continue;
    if(catalog.capturedAt&&(row.host!=='recorded'||row.state!=='unknown'||row.executions?.live!=null))continue;
    const counts=row.counts;
    let spectrumVerified=false;
    if(counts?.version===entry.taeWorkflowRef?.commit&&Number.isSafeInteger(counts?.checkedAt)&&counts.checkedAt<=now){
      const stageStatus={...entry.stageStatus},progress=entry.progress?{...entry.progress}:null;
      const evidence=row.executions?.spectrumEvidence;
      const spectrum=counts.source==='verified-spectrum-evidence'&&['171','172','173'].includes(number)&&verifiedCount(counts.experiment)
        &&row.executions?.version===counts.version&&evidence?.checkedAt===counts.checkedAt
        &&Number.isSafeInteger(evidence.backed)&&0<=evidence.backed&&evidence.backed<=counts.experiment?.completed
        &&Number.isSafeInteger(evidence.gitPinned)&&0<=evidence.gitPinned&&evidence.gitPinned<=evidence.backed;
      if(counts.source==='verified-spectrum-evidence'&&!spectrum)continue;
      const verified=counts.source==='verified-git-pins'||spectrum;
      const shared=row.executions?.sharedParent;
      const active=row.executions?.active;
      const parents=Object.values(row.executions?.modes??{}).filter(mode=>mode?.execution===active
        &&mode.runs===10&&mode.runPrefix!==true);
      const parent=verified&&row.executions?.version===counts.version&&parents.length===1?parents[0]:null;
      const parentVerified=parent&&parent.runs===10&&parent.execution===active&&parent.runPrefix!==true
        &&['experiment','model'].every(stage=>verifiedCount(counts[stage])
          &&counts[stage].completed===parent[stage]?.completed&&counts[stage].expected===parent[stage]?.expected);
      spectrumVerified=Boolean(spectrum&&parentVerified);
      const sharedSchedule=Boolean(parentVerified&&shared===active);
      const stageEvidence=parentVerified?parent.sharedStageEvidence:null;
      const allocatorEvidence=verifiedCount(stageEvidence?.allocators)
        &&Number.isSafeInteger(stageEvidence.allocatorsWithResults)
        &&stageEvidence.allocatorsWithResults>=stageEvidence.allocators.completed
        &&stageEvidence.allocatorsWithResults<=stageEvidence.allocators.expected?clone(stageEvidence):null;
      if(parentVerified){
        const sameScope=stageStatus.experiments?.expected===parent.experiment.expected
          &&stageStatus.models?.expected===parent.model.expected;
        if(allocatorEvidence)stageStatus.allocators=clone(allocatorEvidence.allocators);
        else if(!sameScope)stageStatus.allocators=null;
        if(stageStatus.evaluators?.experiments?.expected!==parent.experiment.expected
          ||stageStatus.evaluators?.models?.expected!==parent.model.expected)stageStatus.evaluators=null;
      }
      for(const [name,stage] of [['experiment','experiments'],['model','models']]){
        const pair=counts[name],prior=stageStatus[stage];
        if(!verifiedCount(pair)||(!parentVerified&&prior?.expected!=null&&prior.expected!==pair.expected)
          ||!verified&&(prior?.completed??0)>pair.completed)continue;
        stageStatus[stage]=clone(pair);
        if(progress)progress[stage]=clone(pair);
      }
      const taeTable=verified?{...entry.taeTable,verifiedCountsAt:counts.checkedAt,
        ...(spectrum?{spectrumEvidence:{backed:evidence.backed,dockerOnly:counts.experiment.completed-evidence.backed}}:{}),
        ...(parentVerified?{runs:10,selectedExecution:active,allocatorEvidence}:{}),
        ...(sharedSchedule?{sharedSchedule}:{}),
        verifiedCountsStale:counts.stale===true||now-counts.checkedAt>60*60}:entry.taeTable;
      pipelines[key]={...entry,progress,stageStatus,taeTable};
    }
    const backfill=row.backfill;
    if(backfill?.version===entry.taeWorkflowRef?.commit&&typeof backfill?.model==='string'
      &&/^[A-Za-z0-9_-]{1,80}$/.test(backfill.model)&&Number.isSafeInteger(backfill.completed)
      &&Number.isSafeInteger(backfill.expected)&&backfill.expected>0
      &&0<=backfill.completed&&backfill.completed<=backfill.expected){
      const current=pipelines[key];
      const label=backfill.completed===backfill.expected?'Published'
        :!fresh||row.state==='unknown'?'Unknown'
        :row.state==='running'?'Running':'Resume';
      pipelines[key]={...current,taeTable:{...current.taeTable,
        backfill:{model:backfill.model,completed:backfill.completed,expected:backfill.expected,label,
          ...(/^[A-Za-z0-9_-]{1,120}$/.test(backfill.execution??'')?{execution:backfill.execution}:{})}}};
    }
    const executions=observedExecutions(row.executions,entry.taeWorkflowRef?.commit,row.state,fresh,now,spectrumVerified,number);
    if(executions.length){
      const current=pipelines[key];
      const duplicate=number==='100'&&executions.find(mode=>mode.execution==='p100-standard-4000-2000-10-paper7-t'
        &&mode.runs===10&&mode.runPrefix!==true&&mode.experiment.completed===0&&mode.model.completed===0
        &&mode.status==='Not running');
      const visible=duplicate?executions.filter(mode=>mode.execution!==duplicate.execution):executions;
      pipelines[key]={...current,taeTable:{...current.taeTable,executions:visible.length?visible:current.taeTable?.executions??[],
        ...(duplicate?{hiddenExecutions:[duplicate.execution]}:{})}};
    }
    pipelines[key]=bindStoredStateInventory(pipelines[key],row.storage,now);
    const active=executions.find(mode=>mode.active&&mode.runPrefix!==true);
    const live=active?executionHeartbeat(row.executions,active.execution,now):null;
    const runtimeState=live?.state??row.state,runtimeAt=live?.checkedAt??observation.checkedAt;
    const runtimeFresh=live!==null||fresh;
    if(row.host==='recorded'||entry.driveStatusUpdated!=null&&(!runtimeFresh||runtimeState==='unknown'||runtimeAt<entry.driveStatusUpdated))continue;
    const status=executionStatuses[number],terminal=['Done','Ready'].includes(status?.label)||['done','ready','complete'].includes(entry.status);
    const host=row.host==='local'?'local runner':'Docker Cloud runner';
    const runtimeTime=live?new Date(runtimeAt*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):checkedAt;
    if(runtimeFresh&&runtimeState==='running')executionStatuses[number]={state:'running',label:'Running',notice:`Observed ${host} at ${runtimeTime}.`};
    else if(runtimeFresh&&runtimeState==='not-running'&&!terminal)executionStatuses[number]={state:'warning',label:'Stopped',notice:`No active work in the registered ${host} at ${runtimeTime}.`};
    else if(runtimeFresh&&runtimeState==='not-running'&&terminal&&status?.state==='running')delete executionStatuses[number];
    else if(!terminal&&(!runtimeFresh||runtimeState==='unknown'))executionStatuses[number]={state:'unknown',label:'Unknown',notice:`A current ${host} observation is unavailable. Counts are last recorded.`};
  }
  return {...catalog,pipelines,executionStatuses};
}

export function taeWorkflowCatalog(value){
  if(value?.schema!=='tae-workflow-index/v1'||value.repository!=='pzg8794/TAE_Workflow'||typeof value.revision!=='string'||!value.revision||value.revision.length>256||!object(value.index)||Object.keys(value.index).length>1000)throw new Error('Exact bounded TAE workflow index required');
  const capturedAt=typeof value.capturedAt==='string'&&Number.isFinite(Date.parse(value.capturedAt))?value.capturedAt:null;
  const executionStatuses={};
  const pipelines=Object.fromEntries(Object.entries(value.index).map(([key,entry])=>{
    const match=/^Pipeline_([1-9]\d{0,8})$/.exec(key);
    if(!match||!object(entry)||!/^[a-f0-9]{40}$/.test(entry.version??''))throw new Error('Exact TAE pipeline key and immutable version required');
    const pipelineNumber=Number(match[1]),table=entry.table;
    if(table!=null&&(!object(table)||table.pipelineNumber!==pipelineNumber))throw new Error('TAE table pipeline identity differs from index key');
    if(table!=null&&((table.displayName!==null&&typeof table.displayName!=='string')||typeof table.displayName==='string'&&table.displayName.length>300||table.status!==null&&typeof table.status!=='string'||table.stageStatus!==null&&!object(table.stageStatus)||table.readiness!==null&&!object(table.readiness)))throw new Error('Recorded TAE table values required; missing values must remain null');
    if(!capturedAt&&table?.executionStatus!=null){
      if(!object(table.executionStatus)||typeof table.executionStatus.state!=='string'||typeof table.executionStatus.label!=='string')throw new Error('Published TAE execution status object required');
      executionStatuses[String(pipelineNumber)]=clone(table.executionStatus);
    }
    const reported=capturedAt?null:entry.runnerStatus;
    const fromDrive=entry.statusSource==='drive-backup';
    let reportedExecution=null;
    if(reported?.pipeline===key&&['running','done','stopped','stale'].includes(reported.state)){
      const now=Date.now()/1000,timeout=reported.heartbeatTimeout??180;
      const age=now-reported.updated;
      const state=reported.state==='running'&&(!Number.isFinite(age)||!Number.isFinite(timeout)||timeout<=0||timeout>3600||age<0||age>timeout)?'stale':reported.state;
      const unverified=state==='stale'&&unverifiedCohortStatus(reported.reporting,executionStatuses[String(pipelineNumber)]);
      if(state!=='stale'){
        reportedExecution={state:{running:'running',done:'idle',stopped:'warning'}[state],label:{running:'Running',done:'Done',stopped:'Stopped'}[state],notice:fromDrive?'Status from the Shared Drive backup':'Last status published by the runner to Git'};
        executionStatuses[String(pipelineNumber)]=reportedExecution;
      }else if(unverified){
        executionStatuses[String(pipelineNumber)]=unverified;
      }else if(!['Done','Ready'].includes(executionStatuses[String(pipelineNumber)]?.label)){
        executionStatuses[String(pipelineNumber)]={state:'unknown',label:'Unknown',notice:'Runner report expired; showing saved Git counts'};
      }
    }
    const status=entry.pipelineStatus;
    const progress=object(status?.allocators)?Object.fromEntries([
      ['allocators',status.allocator],['cohorts',status.cohort],
      ['experiments',status.runPositions?.experiment],['models',status.runPositions?.model]
    ].filter(([,count])=>object(count)).map(([key,count])=>[key,{completed:count.current,expected:count.expected}])):
      object(entry.progress)?clone(entry.progress):null;
    const stageStatus=progress?{...clone(table?.stageStatus??{}),...progress}:clone(table?.stageStatus??null);
    if(stageStatus&&status?.pipeline===key&&table?.runs===10){
      for(const [axis,stage] of [['experiment','experiments'],['model','models']]){
        const position=status.runPositions?.[axis],pair={completed:position?.current,expected:position?.expected};
        if(verifiedCount(pair))stageStatus[stage]=pair;
      }
    }
    const listPresentation=supersededPaperPipelines.has(pipelineNumber)?{archived:true}:
      currentPaperPipelines.has(pipelineNumber)?{subtitle:table?.displayName??null}:null;
    const taeTable=clone(table??null);
    if(taeTable&&Object.hasOwn(taeTable,'completedRosterPreparedDataset')){
      const reference=completedRosterReference(taeTable.completedRosterPreparedDataset,pipelineNumber);
      if(reference)taeTable.completedRosterPreparedDataset=reference;
      else delete taeTable.completedRosterPreparedDataset;
    }
    return [`Pipeline ${pipelineNumber}`,{pipelineNumber,displayName:table?.displayName??(table==null?'Table metadata unavailable':null),status:table?.status??null,stageStatus,progress,readiness:clone(table?.readiness??null),scope:clone(table?.scope??null),taeTable,reportedExecution,reporting:reported?.reporting??null,latest:null,pipelineRef:null,history:[],nextActions:[],taeWorkflowRef:{repository:value.repository,commit:entry.version,path:'workflow.json'},taeTableAvailable:table!=null,...(fromDrive&&Number.isFinite(reported?.updated)?{driveStatusUpdated:reported.updated}:{}),...(listPresentation?{listPresentation}:{})}];
  }));
  return {schema:'tae-workflow-view-catalog/v1',repository:value.repository,revision:value.revision,pipelines,executionStatuses,...(capturedAt?{capturedAt}:{})};
}

export class TAEWorkflowTableClient{
  pipelineStatus(pipeline){
    return this.pipelineStatuses?.get(pipeline);
  }
  constructor({fetch:fetcher=(...args)=>globalThis.fetch(...args)}={}){
    this.fetcher=fetcher;this.indexPromise=null;this.indexBusy=false;this.indexCatalog=null;this.indexETag=null;this.statuses=new Map();this.statusBusy=new Set();this.selected=new Map();this.selectedSource=null;this.selectionEpoch=0;
    this.config=Object.freeze({components:[],maxImportBytes:0,pipelineExecutionSupported:false,pipelineRunMonitoringSupported:false,pipelineWorkflowSupported:false});
  }
  async workflowCatalog({refresh=false}={}){
    if(!refresh&&this.indexCatalog)return clone(this.indexCatalog);
    await this.fetchIndex({refresh});
    return clone(this.indexCatalog);
  }
  async reconcileProgress(){
    const settings=await this.fetcher('/api/crisp/config',{cache:'no-store'});
    if(!settings.ok)throw new Error('Management authorization unavailable');
    const {requestToken}=await settings.json();
    if(!requestToken)throw new Error('Management authorization unavailable');
    const result=await this.fetcher('/api/tae-pipelines/reconcile',{method:'POST',
      headers:{'Content-Type':'application/json','X-CRISP-Token':requestToken},body:'{}'});
    if(!result.ok)throw new Error(`Git reconciliation failed (${result.status})`);
    return result.json();
  }
  async loadPaper8BaseLayers(catalog,index,{refresh}){
    const pipeline='Pipeline_130',entry=catalog.pipelines['Pipeline 130'];
    if(catalog.capturedAt||!entry?.taeTable)return;
    const version=entry.taeWorkflowRef.commit;
    if(refresh||this.paper8Base?.version!==version||this.paper8Base?.live){
      const get=async(execution='')=>{
        const response=await this.fetcher('/api/tae-workflow?'+new URLSearchParams({
          pipeline,...(execution?{execution}:{}),...(refresh?{refresh:'1'}:{})
        }),{cache:'no-store',signal:AbortSignal.timeout(30000)});
        if(!response.ok)throw new Error('Paper 8 base workflow unavailable');
        return response.json();
      };
      const saved=await get().catch(()=>null),document=saved?.document;
      const trusted=saved?.source==='git'&&saved.revision===version
        ||saved?.source==='live'&&saved.runtime?.pipeline===pipeline;
      if(trusted&&document?.pipeline===pipeline&&document.plan?.runs===1){
        const layers=await Promise.all([...paper8Objectives].map(async([physics,label])=>{
          const matches=Object.entries(document.registeredExecutions??{}).filter(([id,registered])=>
            /^[A-Za-z0-9_-]{1,120}$/.test(id)&&registered.executionBinding?.executionId===id
            &&registered.plan?.runs===1&&!registered.historicalOnly&&registered.settings?.physics_model===physics
            &&registered.settings.base_frames===document.settings?.base_frames
            &&registered.settings.frame_step===document.settings?.frame_step);
          if(matches.length!==1)return null;
          const execution=matches[0][0],active=document.executionBinding?.executionId===execution;
          let status=active?index[pipeline].pipelineStatus:null;
          let observedExecution=null,statusError=null;
          if(active&&saved.source==='live'&&saved.runtime?.pipeline===pipeline){
            if(saved.runtimeState==='active'&&saved.runtime.state==='running')observedExecution={state:'running',label:'Running'};
            else if(saved.runtimeState==='stopped'||saved.runtime.state==='stopped')observedExecution={state:'warning',label:'Stopped'};
            if(observedExecution){
              try{
                const current=await this.readPipelineStatus(130,{catalog,refresh,fresh:true,retry:false});
                if(current.source==='live')status=current.pipelineStatus;
              }catch(error){statusError=error.message;}
              observedExecution.notice=`Matched local process for ${execution}.${statusError?' Counter refresh unavailable; indexed counts retained: '+statusError:''}`;
            }
          }
          if(!active){
            const selected=await get(execution).catch(()=>null);
            if(selected?.source==='git'&&selected.revision?.startsWith(version+':'+execution+':')
              &&selected.savedExecution===execution&&selected.document?.executionBinding?.executionId===execution
              &&selected.document.pipeline===pipeline)status=selected.savedTableStatus;
          }
          if(status?.pipeline!==pipeline)status=null;
          const experiment=savedCounter(status?.runPositions?.experiment),model=savedCounter(status?.runPositions?.model);
          const recorded=status?.executionStatus?.label;
          const labelFromStatus=observedExecution?.label??(['Done','Ready','Resume','Not running','Stopped','Issue'].includes(recorded)?recorded:'Status unavailable');
          const registered=matches[0][1],registration=registered.preparedRegistration,source=registration?.source;
          const preparedDataset=registration?.datasetId===`${pipeline}:${execution}`
            &&/^sha256:[a-f0-9]{64}$/.test(registration.revision??'')&&source?.revision===registration.revision
            &&/^[a-f0-9]{40}$/.test(registration.catalogCommit??'')&&/^[a-f0-9]{40}$/.test(source.commit??'')
            &&/^[a-f0-9]{64}$/.test(source.sha256??'')&&Number.isSafeInteger(source.bytes)&&source.bytes>0
            &&verifiedCount(experiment)&&verifiedCount(model)
            &&experiment?.completed===experiment?.expected&&model?.completed===model?.expected
            &&registered.checkpointVerification?.experiments===experiment?.expected
            &&registered.checkpointVerification?.modelOutcomes===model?.expected
            ?{datasetId:registration.datasetId,revision:registration.revision,records:model.expected}:null;
          return {label,runs:1,execution,active,experiment,model,
            status:labelFromStatus==='Done'&&!(status.readiness?.fairnessComplete&&status.readiness?.preparedComplete)
              ?'Postprocessing':labelFromStatus,
            stageStatus:{allocators:savedCounter(status?.allocator),evaluators:status?.evaluators??null},
            readiness:clone(status?.readiness??null),readinessState:status?.readinessState??status?.status??null,
            ...(observedExecution?{executionStatus:observedExecution}:{}),...(statusError?{statusError}:{}),
            ...(preparedDataset?{preparedDataset}:{})};
        }));
        if(layers.every(Boolean))this.paper8Base={version,layers,live:saved.source==='live'};
      }else if(this.paper8Base?.version===version&&this.paper8Base.live){
        this.paper8Base={...this.paper8Base,layers:this.paper8Base.layers.map(layer=>layer.active?{
          ...layer,status:'Unknown',executionStatus:{state:'unknown',label:'Unknown',
            notice:'Local runtime refresh unavailable; previously loaded counts retained.'}
        }:layer)};
      }
    }
    if(this.paper8Base?.version===version)Object.assign(entry.taeTable,{
      runs:1,family:'Paper 8',baseLayers:clone(this.paper8Base.layers)
    });
    const observed=entry.taeTable.baseLayers?.find(layer=>layer.active)?.executionStatus;
    if(observed)catalog.executionStatuses['130']=clone(observed);
  }
  async fetchIndex({refresh=false}={}){
    if(!this.indexPromise){this.indexBusy=true;this.indexPromise=(async()=>{
      const headers=this.indexETag?{'If-None-Match':this.indexETag}:{};
      const response=await this.fetcher('/api/tae-workflow-index'+(refresh?'?refresh=1':''),{cache:'no-store',headers});
      if(response.status===304){
        if(!this.indexCatalog)throw new Error('TAE workflow index returned 304 without a saved snapshot');
        const catalog=taeWorkflowCatalog(this.indexValue);
        await this.loadPaper8BaseLayers(catalog,this.indexValue.index,{refresh});
        this.indexCatalog=catalog;
        return;
      }
      if(!response.ok)throw new Error(`TAE workflow index unavailable (${response.status})`);
      const value=await response.json();
      const catalog=taeWorkflowCatalog(value);
      await this.loadPaper8BaseLayers(catalog,value.index,{refresh});
      this.indexValue=value;
      this.pipelineStatuses=new Map(Object.entries(value.index).map(([key,entry])=>[key,entry.pipelineStatus]));
      for(const key of this.statuses.keys()){
        const [number,version]=key.split(':');
        if(catalog.pipelines[`Pipeline ${number}`]?.taeWorkflowRef.commit!==version)this.statuses.delete(key);
      }
      this.indexCatalog=catalog;
      this.indexETag=response.headers?.get('ETag')??null;
    })().finally(()=>{this.indexBusy=false;this.indexPromise=null;});}
    return this.indexPromise;
  }
  async checkIndex(){
    const previous=this.indexCatalog;
    await this.fetchIndex();
    return {changed:previous?.revision!==this.indexCatalog.revision||JSON.stringify(previous?.executionStatuses)!==JSON.stringify(this.indexCatalog.executionStatuses)
      ||JSON.stringify(previous?.pipelines?.['Pipeline 130']?.taeTable?.baseLayers)!==JSON.stringify(this.indexCatalog.pipelines?.['Pipeline 130']?.taeTable?.baseLayers),catalog:clone(this.indexCatalog)};
  }
  async readPipelineStatus(number,{refresh=false,fresh=false,retry=true,catalog:loadedCatalog=null}={}){
    const catalog=loadedCatalog??await this.workflowCatalog(),entry=catalog.pipelines[`Pipeline ${number}`];
    if(!entry)throw new Error('Selected pipeline is not in the TAE workflow index');
    const version=entry.taeWorkflowRef.commit,key=`${number}:${version}`;
    if((refresh||fresh)&&!this.statusBusy.has(key))this.statuses.delete(key);
    if(!this.statuses.has(key)){
      this.statusBusy.add(key);
      const pending=(async()=>{
        const response=await this.fetcher(`/api/tae-pipeline-status?pipeline=Pipeline_${number}&version=${version}`+(refresh?'&refresh=1':''),{cache:'no-store',signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Object.assign(new Error(`Pipeline status unavailable (${response.status})`),{status:response.status});
        const value=await response.json(),status=value.pipelineStatus;
        if(value.schema!=='tae-pipeline-status/v1'||value.pipeline!==`Pipeline_${number}`||value.version!==version||!object(status))throw new Error('Exact pinned pipeline status required');
        for(const name of ['allocator','experiment','model']){
          const counter=status[name];
          if(counter!==null&&(!object(counter)||!['current','expected'].every(field=>counter[field]===null||Number.isSafeInteger(counter[field])&&counter[field]>=0)||counter.current!==null&&counter.expected!==null&&counter.current>counter.expected))throw new Error('Producer pipeline status counters required');
        }
        if(status.executionStatus!==undefined&&status.executionStatus!==null&&(!object(status.executionStatus)||typeof status.executionStatus.state!=='string'||typeof status.executionStatus.label!=='string'))throw new Error('Producer execution status required');
        if(status.status!==undefined&&status.status!==null&&typeof status.status!=='string')throw new Error('Producer pipeline state required');
        this.pipelineStatuses?.set(value.pipeline,clone(status));
        return clone(value);
      })().finally(()=>{this.statusBusy.delete(key);});
      this.statuses.set(key,pending);
      pending.catch(()=>{if(this.statuses.get(key)===pending)this.statuses.delete(key);});
    }
    try{return clone(await this.statuses.get(key));}
    catch(error){
      if(error.status!==409||!retry)throw error;
      await this.workflowCatalog({refresh:true});
      return this.readPipelineStatus(number,{refresh,fresh:true,retry:false});
    }
  }
  async readWorkflow(number,{execution=null,version=null,select=true}={}){
    if(execution!==null&&(typeof execution!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(execution)))throw new Error('Exact registered execution required');
    if(version!==null&&(typeof version!=='string'||!/^[a-f0-9]{40}$/.test(version)))throw new Error('Exact pinned workflow version required');
    if(version!==null&&execution!==null)throw new Error('Select a pinned version or registered execution, not both');
    const epoch=select?++this.selectionEpoch:null;
    const index=await this.workflowCatalog(),entry=index.pipelines[`Pipeline ${number}`];
    if(!entry)throw new Error('Selected pipeline is not in the TAE workflow index');
    if(version!==null&&version!==entry.taeWorkflowRef?.commit)throw new Error('Selected pinned workflow version differs from index');
    const key=version!==null?`${number}:version:${version}`:execution===null?number:`${number}:${entry.taeWorkflowRef.commit}:${execution}`;
    if(!this.selected.has(key))this.selected.set(key,(async()=>{
      const parameters=new URLSearchParams({pipeline:`Pipeline_${number}`,...(version!==null?{version}:execution?{execution}:{})});
      const response=await this.fetcher('/api/tae-workflow?'+parameters,{cache:'no-store'});
      if(!response.ok)throw new Error(`Selected TAE workflow unavailable (${response.status})`);
      const value=await response.json();
      if(value.document?.pipeline!==`Pipeline_${number}`||!['live','local','git'].includes(value.source)||typeof value.revision!=='string')throw new Error('Selected TAE workflow identity differs');
      if(version!==null&&(value.source!=='git'||value.revision!==version))throw new Error('Selected pinned TAE workflow identity differs');
      if(execution!==null&&value.document.executionBinding?.executionId!==execution)throw new Error('Selected TAE execution identity differs');
      return {...value,indexedVersion:entry.taeWorkflowRef.commit};
    })().catch(error=>{this.selected.delete(key);throw error;}));
    const selected=clone(await this.selected.get(key));
    if(select&&epoch===this.selectionEpoch)this.selectedSource=selected;
    return clone(selected);
  }
  async call(operation){
    if(operation!=='config')throw new Error('This TAE table does not use legacy management data or execution operations');
    return clone(this.config);
  }
}
