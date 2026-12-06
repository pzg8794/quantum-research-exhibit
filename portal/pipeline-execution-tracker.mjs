const pipelineNumber=value=>/^[1-9]\d{0,8}$/.test(String(value))?String(value):null;
const priority={idle:1,warning:2,running:3};
const stageKeys=['allocators','experiments','models'];
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exactKeys=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const count=value=>Number.isSafeInteger(value)&&value>=0;
const counter=value=>exactKeys(value,['completed','expected','reused'])&&count(value.completed)&&count(value.expected)&&value.expected>0&&value.completed<=value.expected&&count(value.reused)&&value.reused<=value.completed;

export function validPipelineExecutionProgress(progress){
  return exactKeys(progress,['schema','sourceRuns','targetRuns','scope','scopeLabel','stages'])&&progress.schema==='pipeline-execution-progress/v1'
    &&count(progress.sourceRuns)&&progress.sourceRuns>0&&progress.sourceRuns<=1000000
    &&count(progress.targetRuns)&&progress.targetRuns>=progress.sourceRuns&&progress.targetRuns<=1000000
    &&['whole-pipeline','single-set'].includes(progress.scope)&&typeof progress.scopeLabel==='string'&&progress.scopeLabel.trim().length>0&&progress.scopeLabel.length<=240
    &&exactKeys(progress.stages,[...stageKeys,'evaluators'])&&exactKeys(progress.stages.evaluators,stageKeys)
    &&stageKeys.every(key=>counter(progress.stages[key])&&counter(progress.stages.evaluators[key]));
}
export function invalidPipelineExecutionProgress(job){
  const progress=job?.progress;
  if(progress!==undefined&&progress!==null&&!object(progress))return true;
  return object(progress)&&['schema','sourceRuns','targetRuns','scope','scopeLabel','stages'].some(key=>Object.hasOwn(progress,key))&&!validPipelineExecutionProgress(progress);
}
export function executionProgressEntries(progress){
  if(!validPipelineExecutionProgress(progress))return [];
  return [...stageKeys.map(key=>[key,progress.stages[key]]),...stageKeys.map(key=>['Evaluated '+key,progress.stages.evaluators[key]])];
}
export function executionProgressScope(progress){
  if(!validPipelineExecutionProgress(progress))return '';
  const partial=executionProgressEntries(progress).some(([,counts])=>counts.completed<counts.expected);
  return `${progress.scope==='single-set'?'Single-set':'Whole-pipeline'} target: ${progress.targetRuns} runs · source version: ${progress.sourceRuns} runs · ${progress.scopeLabel} · ${partial?'Partial execution; target work remains.':'Reported target counts complete; not a live-status claim.'}`;
}
const progressSignature=job=>JSON.stringify(job?.progress??null);
const activitySignature=job=>JSON.stringify([job?.phase,job?.code,job?.notice]);
const readinessSignature=job=>JSON.stringify([job?.readyForPreparation,job?.preparedComplete,job?.scientificComplete,job?.fairnessComplete,job?.persistenceStatus]);
const jobTime=(job,keys)=>{
  for(const key of keys){
    const value=job?.[key],time=typeof value==='string'?Date.parse(value):NaN;
    if(Number.isFinite(time))return time;
  }
  return null;
};
const progressTime=job=>jobTime(job,['updatedAt','observedAt','finishedAt','createdAt','startedAt']);
const executionStartTime=job=>jobTime(job,['startedAt','createdAt','updatedAt','observedAt','finishedAt']);
const testStageWinner=(job,previous)=>job?.testOnly===true&&previous?.testOnly===true
  &&job.pipelineNumber===153&&previous.pipelineNumber===153?latestExecutionJob([job,previous]):null;

export function latestExecutionJob(jobs){
  let latestTime=null,candidates=[];
  for(const job of Array.isArray(jobs)?jobs:[]){
    if(!object(job))continue;
    const time=executionStartTime(job);
    if(!candidates.length||time!==null&&(latestTime===null||time>latestTime)){
      candidates=[job];latestTime=time;
    }else if(time===latestTime&&!candidates.some(candidate=>candidate.id===job.id))candidates.push(job);
  }
  if(candidates.length<=1)return candidates[0]??null;
  const stages=candidates.map(job=>{
    if(job.testOnly!==true||job.pipelineNumber!==153)return null;
    const refs=(job.evidence??[]).filter(reference=>reference.label==='registered-test-workflow');
    if(refs.length!==1||!/^[a-f0-9]{64}$/.test(refs[0].sha256??''))return null;
    const source=/^https:\/\/github\.com\/pzg8794\/pipeline_runner\/blob\/[a-f0-9]{40}\/versions\/(p153-test-window-[a-f0-9]+)-r(8|9|10)\/WORKFLOW\.md$/.exec(refs[0].url??'');
    if(!source||Number(source[2])!==job.progress?.targetRuns)return null;
    return {job,chain:source[1],target:Number(source[2])};
  });
  if(stages.some(stage=>!stage||stage.chain!==stages[0]?.chain))return null;
  const target=Math.max(...stages.map(stage=>stage.target));
  const newest=stages.filter(stage=>stage.target===target);
  return newest.length===1?newest[0].job:null;
}

export class PipelineExecutionTracker{
  constructor(){this.signature=[];this.statuses=Object.create(null);this.progresses=Object.create(null);this.history=null;this.historyJobs=null;this.sequence=0;this.historyVersion=0;this.observations=[];this.fallback={state:'warning',label:'Status unavailable',notice:'Live job monitoring is not connected.',blocked:false};}
  update(history,{enabled=false,stale=false,error=null,observations=[]}={}){
    const signature=[history,history?.jobs,enabled,stale,error,...(history?.jobs??[]).flatMap(job=>[progressSignature(job),activitySignature(job),readinessSignature(job),progressTime(job),executionStartTime(job),job.state,job.live,job.publicationStatus]),...observations.flatMap(({job,error})=>[job,job?.pipelineNumber,job?.state,job?.live,job?.publicationStatus,activitySignature(job),readinessSignature(job),progressSignature(job),progressTime(job),executionStartTime(job),error])];
    if(signature.length===this.signature.length&&signature.every((value,index)=>Object.is(value,this.signature[index])))return this.statuses;
    this.signature=signature;this.statuses=Object.create(null);
    if(history!==this.history||history?.jobs!==this.historyJobs){this.history=history;this.historyJobs=history?.jobs;this.historyVersion=++this.sequence;}
    const fresh=Boolean(history)&&!stale&&!error;
    this.fallback=fresh?{state:'idle',label:'Not running',notice:'No live job is reported for this pipeline.',blocked:false}
      :{state:'warning',label:error||stale?'Status unavailable':enabled?'Checking status':'Status unavailable',notice:error??'A fresh live job observation is required.',blocked:enabled};
    const selected=Object.create(null);
    const add=(job,issue=null,own=false)=>{
      const number=pipelineNumber(job?.pipelineNumber);if(!number)return;
      const live=own?job.live!==false:job.live===true;
      let status;
      if(issue){status={state:'warning',label:'Check job status',notice:issue,blocked:['queued','running'].includes(job.state)};}
      else if(live&&job.state==='running'&&job.phase==='github-read-retry'){status={state:'warning',label:'Waiting for GitHub (retry)',notice:'The controller is alive; its last reported phase is a GitHub read retry, not verified learner training.',blocked:true};}
      else if(live&&job.state==='running'&&['storage-recovery','storage-retry'].includes(job.phase)){status={state:'warning',label:'Waiting for storage recovery',notice:'The controller is alive; learner training is not reported during storage recovery.',blocked:true};}
      else if(live&&job.state==='running'){status={state:'running',label:'Running',notice:job.notice??'A live pipeline job is running.',blocked:true};}
      else if(live&&job.state==='queued'){status={state:'warning',label:'Queued',notice:'The job is accepted and waiting to run.',blocked:true};}
      else if(['preflight','loading'].includes(job.state)){status={state:'warning',label:'Checking status',notice:job.notice??'Checking the requested pipeline before execution.',blocked:true};}
      else if(!live&&['queued','running'].includes(job.state)){status={state:'warning',label:'Interrupted',notice:'Not running: this is a last-recorded job receipt, not a live process.',blocked:false};}
      else if(['failed','blocked'].includes(job.state)||job.publicationStatus==='failed'||job.progress?.failed>0){status={state:'warning',label:'Issue',notice:job.notice??'Not running; the recorded job has an issue to review.',blocked:false};}
      else if(job.state==='partial'){status={state:'warning',label:'Resume',notice:job.notice??'Partial execution succeeded; whole-pipeline work remains. Resume remaining work.',blocked:false};}
      else if(['pending-publication','pending-registration'].includes(job.state)){status={state:'warning',label:'Processing',notice:job.notice??'Execution is awaiting publication or registration.',blocked:true};}
      else if(job.state==='complete'&&(job.readyForPreparation===true||job.preparedComplete===true)&&job.scientificComplete===true&&job.fairnessComplete===true&&job.persistenceStatus==='verified'){status={state:'idle',label:'Ready',notice:job.notice??(job.preparedComplete===true?'Verified execution, fairness and upstream preparation are complete.':'Verified execution and fairness are ready for upstream preparation; prepared data is separate.'),blocked:false};}
      else{status={state:'idle',label:'Not running',notice:job.notice??'No active execution is reported.',blocked:false};}
      if(typeof job.id==='string'&&job.id)status.jobId=job.id;
      const previous=selected[number],rank=live&&job.state==='running'&&!issue?3:status.blocked?2:1,time=executionStartTime(job);
      const stageWinner=previous&&time===previous.time?testStageWinner(job,previous.job):null;
      const newer=!previous||rank!==previous.rank?(!previous||rank>previous.rank)
        :time!==previous.time?(time!==null&&(previous.time===null||time>previous.time))
        :stageWinner?stageWinner.id===job.id
        :priority[status.state]!==priority[previous.status.state]?priority[status.state]>priority[previous.status.state]
        :String(status.jobId??'').localeCompare(String(previous.status.jobId??''))>0;
      if(newer){this.statuses[number]=status;selected[number]={rank,time,status,job};}
    };
    const candidates=new Map((history?.jobs??[]).map(job=>[job.id,{job,issue:!fresh&&job.live===true?'Live job status could not be refreshed.':null,own:false,version:this.historyVersion}]));
    const progressCandidates=[...candidates.values()];
    observations.forEach(({job,error:issue},index)=>{
      const signature=[job,job?.pipelineNumber,job?.state,job?.live,job?.publicationStatus,activitySignature(job),readinessSignature(job),progressSignature(job),progressTime(job),executionStartTime(job),issue];
      const previous=this.observations[index],changed=!previous||signature.some((value,position)=>!Object.is(value,previous.signature[position]));
      if(changed)this.observations[index]={signature,version:++this.sequence};
      if(!job)return;
      const version=this.observations[index].version,key=job.id??`local:${index}`,reported=candidates.get(key);
      progressCandidates.push({job,version});
      const time=progressTime(job),reportedTime=progressTime(reported?.job);
      const newer=!reported||(time!==null&&reportedTime!==null?time>reportedTime||time===reportedTime&&version>reported.version:version>reported.version);
      if(newer)candidates.set(key,{job,issue:issue??(!fresh&&!changed&&['queued','running'].includes(job.state)?'Live job status could not be refreshed.':null),own:true,version});
    });
    for(const {job,issue,own}of candidates.values())add(job,issue,own);
    for(const {job,version}of progressCandidates){
      const number=pipelineNumber(job?.pipelineNumber);
      if(!number||invalidPipelineExecutionProgress(job)||!validPipelineExecutionProgress(job.progress)||job.progress.scope!=='whole-pipeline')continue;
      const previous=this.progresses[number],time=progressTime(job);
      const stageWinner=previous&&time===previous.time?testStageWinner(job,previous.job):null;
      const newer=stageWinner?stageWinner.id===job.id:!previous||(time!==null&&previous.time!==null?time>previous.time||time===previous.time&&version>=previous.version:version>=previous.version);
      if(newer)this.progresses[number]={progress:structuredClone(job.progress),jobId:job.id,time,version,job};
    }
    for(const {job,issue,version}of candidates.values()){
      const number=pipelineNumber(job?.pipelineNumber),status=this.statuses[number];
      const previous=this.progresses[number],time=progressTime(job),current=previous?.jobId!==job.id||time===null||previous.time===null||time>=previous.time;
      if(current&&!issue&&job.live===true&&['running','queued'].includes(job.state)&&status?.jobId===job.id&&validPipelineExecutionProgress(job.progress)&&job.progress.scope==='whole-pipeline')
        this.progresses[number]={progress:structuredClone(job.progress),jobId:job.id,time:progressTime(job),version,job};
    }
    for(const [number,record]of Object.entries(this.progresses))this.statuses[number]={...(this.statuses[number]??this.fallback),progress:record.progress,progressJobId:record.jobId};
    return this.statuses;
  }
  get(number){return this.statuses[String(number)]??this.fallback;}
}
