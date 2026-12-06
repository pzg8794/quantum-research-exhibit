import {PipelineWorkflow} from './pipeline-workflow.mjs';

const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const complete=count=>Number.isSafeInteger(count?.completed)&&count.completed>0&&count.completed===count.expected;
const prepared=(mode,number)=>mode?.status==='Done'&&mode.postprocessingVerified!==false
  &&complete(mode.experiment)&&complete(mode.model)
  &&mode.preparedDataset?.datasetId===`Pipeline_${number}:${mode.execution}`
  &&/^sha256:[a-f0-9]{64}$/.test(mode.preparedDataset.revision??'')
  &&mode.preparedDataset.records===mode.model.expected;

export const mediationRoute=hash=>hash==='#crisp/mediation'?{section:'mediation'}:null;

export function completedMediationCatalog(catalog){
  const pipelines={},targets=[];
  for(const [key,entry] of Object.entries(catalog?.pipelines??{})){
    const number=entry.pipelineNumber,table=entry.taeTable;
    if(!Number.isSafeInteger(number)||key!==`Pipeline ${number}`||entry.listPresentation?.archived
      ||!/^[a-f0-9]{40}$/.test(entry.taeWorkflowRef?.commit??''))continue;
    const workflow=new PipelineWorkflow(number,entry.stageStatus,entry.status,entry.readiness,entry.displayName,null,null,table);
    const modes=workflow.layerModes.length?workflow.layerModes:(table?.executions??[]).filter(mode=>mode.runPrefix!==true);
    const eligible=modes.filter(mode=>prepared(mode,number)&&(workflow.layerModes.length
      ?workflow.paper8Objective(mode).validated:workflow.validated));
    if(!eligible.length)continue;
    pipelines[key]=entry;
    targets.push({pipeline:`Pipeline_${number}`,version:entry.taeWorkflowRef.commit,
      wholePipelineEligible:eligible.length===modes.length&&workflow.validated,
      executions:eligible.map(mode=>({execution:mode.execution,label:mode.label,runs:mode.runs,preparedDataset:mode.preparedDataset}))});
  }
  return {catalog:{...catalog,pipelines,archivedPipelines:{},retiredPipelineReferences:[]},targets,
    periods:Object.values(pipelines).map(entry=>({key:`window:pipeline-${entry.pipelineNumber}`,label:`Pipeline ${entry.pipelineNumber}`}))};
}

const presentation=state=>({
  mediated:{state:'idle',rowState:'complete',label:'Mediated'},
  'not-mediated':{state:'warning',rowState:'pending',label:'Not mediated'},
  'in-progress':{state:'running',rowState:'partial',label:'In progress'},
  failed:{state:'warning',rowState:'partial',label:'Failed'},
  unavailable:{state:'unknown',rowState:'unknown',label:'Unavailable'}
}[state]);
const combine=states=>states.includes('unavailable')?'unavailable':states.includes('failed')?'failed'
  :states.includes('in-progress')?'in-progress':states.length&&states.every(state=>state==='mediated')?'mediated':'not-mediated';
const verifiedNotebook=record=>record?.notebook?.verified===true&&/^[a-f0-9]{64}$/.test(record.notebook.sha256??'');
const notebookLink=(record,label='mediation results')=>{
  const notebook=record?.notebook;
  if(!verifiedNotebook(record))return '';
  if(notebook.id)return `<button type="button" class="crisp-text" data-crisp-action="open-mediation-notebook" data-id="${escapeHTML(notebook.id)}">${escapeHTML(label)}</button>`;
  if(typeof notebook.url==='string'&&/^\/api\/[A-Za-z0-9_/?=&%.-]+$/.test(notebook.url))return `<a href="${escapeHTML(notebook.url)}">${escapeHTML(label)}</a>`;
  let url;try{url=new URL(notebook.url);}catch{return '';}
  return ['https:','http:'].includes(url.protocol)?`<a href="${escapeHTML(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`:'';
};

export class PipelineMediationClient{
  constructor({fetch:request=globalThis.fetch,config=async()=>({}),download=null}={}){
    this.request=request.bind(globalThis);this.config=config;this.download=download;this.index=null;this.requests=new Map();
  }
  async json(path,options={}){
    const response=await this.request(path,{credentials:'same-origin',cache:'no-store',...options});
    const raw=await response.text();
    if(new TextEncoder().encode(raw).byteLength>1024*1024)throw new Error('Mediation metadata exceeds its bounded size.');
    let value;try{value=JSON.parse(raw);}catch{throw new Error('Mediation controller response is unavailable.');}
    if(!response.ok)throw new Error(value.error??`Mediation controller unavailable (${response.status}).`);
    return value;
  }
  normalize(value){
    if(value?.schema!=='tae-mediation-index/v1'||!/^sha256:[a-f0-9]{64}$/.test(value.revision??'')
      ||!Array.isArray(value.records)||value.records.length>256)throw new Error('Exact mediation index required.');
    if(value.registryState!=='available')throw new Error(value.notice??'Mediation registry unavailable.');
    const records=value.records.map(row=>{
      if(!/^Pipeline_[1-9]\d*$/.test(row?.pipeline??'')||!/^[a-f0-9]{40}$/.test(row.workflowVersion??'')
        ||typeof row.id!=='string'||typeof row.execution!=='string'||!Number.isSafeInteger(row.runs)||row.runs!==row.runCount
        ||row.sourceState!=='done')throw new Error('Registered mediation scope differs.');
      const completion=row.mediation?.completion;
      const notebookSha256=completion?.notebook?.sha256??completion?.sha256;
      const verified=completion?.status==='verified'&&completion.pipeline===row.pipeline
        &&completion.execution===row.execution&&completion.workflowVersion===row.workflowVersion&&completion.runCount===row.runs
        &&/^[a-f0-9]{64}$/.test(completion.sha256??'');
      const notebook=(row.mediation?.notebooks??[]).find(item=>item.sha256===notebookSha256
        &&(!completion?.notebook?.bytes||item.bytes===completion.notebook.bytes));
      return {pipeline:row.pipeline,version:row.workflowVersion,execution:row.execution,runs:row.runs,id:row.id,
        status:({'running':'in-progress',unknown:'unavailable'})[row.statusState]??row.statusState,
        canProcess:row.canProcess===true&&row.actions?.run?.enabled===true&&row.readiness?.ready===true,
        notebook:verified?{verified:true,sha256:notebookSha256,...(notebook&&row.notebookUrl?{id:row.id,url:row.notebookUrl}:{})}:null};
    });
    this.index=value;return {records};
  }
  async read(){return this.normalize(await this.json('/api/tae-mediation-index'));}
  async token(){
    const config=await this.config();
    if(typeof config?.requestToken!=='string'||!config.requestToken)throw new Error('Existing management authorization unavailable.');
    return config.requestToken;
  }
  async process(target){
    if(!this.index||target.executions?.length!==1)throw new Error('Select one registered completed mediation scope.');
    const scope=target.executions[0];
    const rows=this.index.records.filter(row=>row.pipeline===target.pipeline&&row.workflowVersion===target.version
      &&row.execution===scope.execution&&row.runs===scope.runs&&row.preparedDataset?.datasetId===scope.preparedDataset?.datasetId
      &&row.preparedDataset?.revision===scope.preparedDataset?.revision);
    if(rows.length!==1||rows[0].canProcess!==true||rows[0].actions?.run?.enabled!==true||rows[0].readiness?.ready!==true)
      throw new Error('The existing native mediation controller has not admitted this scope.');
    const row=rows[0],key=row.id+':'+this.index.revision;
    if(!this.requests.has(key))this.requests.set(key,{id:row.id,revision:this.index.revision,requestId:globalThis.crypto.randomUUID()});
    const result=await this.json('/api/tae-mediation-run',{method:'POST',headers:{'Content-Type':'application/json','X-CRISP-Token':await this.token()},body:JSON.stringify(this.requests.get(key))});
    this.requests.delete(key);return result;
  }
  async openNotebook(id){
    const row=this.index?.records.find(item=>item.id===id);
    if(!row||row.notebookUrl!==`/api/tae-mediation-notebook?id=${encodeURIComponent(id)}`)throw new Error('Exact registered notebook selection required.');
    const response=await this.request(row.notebookUrl,{credentials:'same-origin',cache:'no-store',headers:{'X-CRISP-Token':await this.token()}});
    if(!response.ok)throw new Error(`Mediation notebook unavailable (${response.status}).`);
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength>8*1024*1024)throw new Error('Mediation notebook exceeds its existing bounded size.');
    const digest=[...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
    if(!row.mediation?.notebooks?.some(item=>item.sha256===digest&&item.bytes===bytes.byteLength))throw new Error('Mediation notebook bytes differ from their registered receipt.');
    const name=`${row.pipeline}-${row.runs}-run-mediation.ipynb`;
    if(this.download){await this.download(bytes,name);return;}
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/x-ipynb+json'}));
    try{const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();}
    finally{URL.revokeObjectURL(url);}
  }
}

export class PipelineMediationController{
  constructor({client=null,onChange=()=>{}}={}){
    this.client=client;this.onChange=onChange;this.selection=completedMediationCatalog(null);
    this.records=[];this.state='idle';this.error=null;this.pending=new Set();this.disposed=false;this.generation=0;
  }
  setCatalog(catalog){this.selection=completedMediationCatalog(catalog);return this.selection;}
  async refresh(){
    if(this.disposed||this.state==='loading')return;
    if(!this.client?.read){this.state='error';this.error='The mediation controller is unavailable.';return;}
    const generation=++this.generation;this.state='loading';this.error=null;this.onChange();
    try{
      const value=await this.client.read();
      if(!Array.isArray(value?.records))throw new Error('Mediation registry records are unavailable.');
      if(this.disposed||generation!==this.generation)return;
      this.records=value.records;this.state='ready';
    }catch(error){if(!this.disposed&&generation===this.generation){this.state='error';this.error=error.message;}}
    if(!this.disposed&&generation===this.generation)this.onChange();
  }
  stateFor(number,mode=null){
    if(this.state!=='ready')return 'unavailable';
    const target=this.selection.targets.find(item=>item.pipeline===`Pipeline_${number}`);
    if(!target)return 'unavailable';
    const modes=mode?[mode]:target.executions;
    const state=combine(modes.map(scope=>{
      const records=this.records.filter(row=>row.pipeline===target.pipeline&&row.version===target.version
        &&row.execution===scope.execution&&row.runs===scope.runs);
      if(records.length>1)return 'unavailable';
      const record=records[0];
      if(!record)return 'not-mediated';
      if(record.status==='mediated'&&!verifiedNotebook(record))return 'unavailable';
      return ['mediated','not-mediated','in-progress','failed'].includes(record.status)?record.status:'unavailable';
    }));
    return !mode&&!target.wholePipelineEligible&&state==='mediated'?'not-mediated':state;
  }
  statusFor(workflow,mode=null){
    return {...presentation(workflow.members?combine(workflow.members.map(member=>this.stateFor(member.number))):this.stateFor(workflow.number,mode)),
      evaluatorFooter:this.resultLinks(workflow,mode)};
  }
  resultLinks(workflow,mode=null){
    if(workflow.members)return workflow.members.map(member=>this.resultLinks(member)).filter(Boolean).join(' ');
    const target=this.selection.targets.find(item=>item.pipeline===`Pipeline_${workflow.number}`);
    return (mode?[mode]:target?.executions??[]).map(scope=>{
      const records=this.records.filter(row=>row.pipeline===target?.pipeline&&row.version===target?.version
        &&row.execution===scope.execution&&row.runs===scope.runs);
      if(records.length!==1||!verifiedNotebook(records[0]))return '';
      const label=!mode&&target.executions.length>1?`${scope.label} mediation results`:'mediation results';
      return notebookLink(records[0],label)||'<small>Mediation results unavailable</small>';
    }).filter(Boolean).join(' ');
  }
  async openNotebook(id){
    if(!this.client?.openNotebook||!this.records.some(row=>row.id===id&&this.selection.targets.some(target=>target.pipeline===row.pipeline&&target.version===row.version&&target.executions.some(scope=>scope.execution===row.execution))))return;
    try{await this.client.openNotebook(id);}catch(error){this.error=error.message;this.onChange();}
  }
  async process(number,execution=null){
    const target=this.selection.targets.find(item=>item.pipeline===`Pipeline_${number}`);
    if(this.disposed||!target||this.pending.has(number)||this.state!=='ready'||!this.client?.process)return false;
    const scope=execution===null?null:target.executions.find(mode=>mode.execution===execution);
    if(execution!==null&&!scope||execution===null&&!target.wholePipelineEligible)return false;
    const state=this.stateFor(number,scope);
    if(['mediated','in-progress','unavailable'].includes(state))return false;
    this.pending.add(number);this.error=null;this.onChange();
    try{await this.client.process(structuredClone({...target,...(scope?{executions:[scope]}:{})}));await this.refresh();return true;}
    catch(error){this.error=error.message;return false;}
    finally{this.pending.delete(number);if(!this.disposed)this.onChange();}
  }
  rowSupplement(workflow){
    if(workflow.members)return '';
    const number=workflow.number,target=this.selection.targets.find(item=>item.pipeline===`Pipeline_${number}`);
    const buttons=(target?.executions??[]).map(scope=>{
      const state=this.stateFor(number,scope);
      const record=this.records.find(row=>row.pipeline===target.pipeline&&row.version===target.version&&row.execution===scope.execution&&row.runs===scope.runs);
      const disabled=!this.client?.process||this.state!=='ready'||record?.canProcess!==true||this.pending.has(number)||['mediated','in-progress','unavailable'].includes(state);
      return `<button type="button" data-crisp-action="process-mediation" data-number="${number}" data-execution="${escapeHTML(scope.execution)}"${disabled?' disabled':''}>Process ${escapeHTML(scope.label)} mediation</button>`;
    });
    return `<tr data-mediation-pipeline="${number}"><td colspan="9"><div class="crisp-actions">${buttons.join(' ')}</div></td></tr>`;
  }
  render(catalog,view,{state='ready',error=null}={}){
    const selected=this.setCatalog(catalog);
    return `<div class="crisp-actions"><button type="button" data-crisp-action="refresh-mediation"${this.state==='loading'?' disabled':''}>Refresh mediation</button></div>`
      +view.render(selected.periods,{state,error:error??this.error,tableCatalog:selected.catalog,executionStatuses:catalog?.executionStatuses??{},
        heading:'Pipeline Mediation',caption:'Verified completed scientific pipelines and prepared datasets. Status shows mediation progress; the workflow stages retain their recorded scientific evidence.',
        presentation:(workflow,mode)=>this.statusFor(workflow,mode),rowSupplement:workflow=>this.rowSupplement(workflow),
        modeVisible:(workflow,mode)=>selected.targets.find(target=>target.pipeline===`Pipeline_${workflow.number}`)?.executions.some(scope=>scope.execution===mode.execution)===true});
  }
  dispose(){this.disposed=true;this.generation++;}
}
