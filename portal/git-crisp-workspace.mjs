import {CrispClient} from './crisp-workspace.mjs';

const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const moduleNames={DC:'Collected data',DP:'Prepared data',DM:'Mined data / project objects'};
const flag=value=>typeof value==='boolean'?`<span class="crisp-badge${value?' verified':''}">${value?'Y':'N'}</span>`:'—';
const safeLink=value=>/^https:\/\/(github\.com|drive\.google\.com)\//.test(value??'')?escapeHTML(value):null;

export class GitCrispClient {
  constructor({fetch=globalThis.fetch}={}){this.fetch=fetch.bind(globalThis);this.cache=new Map();}
  async call(operation,parameters={},refresh=false){
    if(!['catalog','browse','inspect'].includes(operation))throw new Error('Unknown Git management operation.');
    const query=new URLSearchParams(parameters),url=`/api/git-crisp/${operation}${query.size?'?'+query:''}`;
    if(refresh)this.cache.clear();
    if(!this.cache.has(url)){
      const pending=(async()=>{
        const response=await this.fetch(url,{credentials:'same-origin',headers:{Accept:'application/json'}});
        if(!response.ok)throw new Error(`Git management request failed (${response.status}).`);
        const text=await response.text();
        if(text.length>4*1024*1024)throw new Error('Management metadata exceeds its bound.');
        return JSON.parse(text);
      })();
      this.cache.set(url,pending);
      pending.catch(()=>{if(this.cache.get(url)===pending)this.cache.delete(url);});
    }
    return structuredClone(await this.cache.get(url));
  }
}

export class GitCrispWorkspace {
  constructor({client=new GitCrispClient(),operations=new CrispClient(),onChange=()=>{}}={}){
    this.client=client;this.operations=operations;this.onChange=onChange;
    this.catalog=null;this.pipelineId=6;this.entity='ROOT';this.path='';this.directory=null;
    this.inspection=null;this.error='';this.notice='';this.busy=false;this.overview=false;
    this.sequence=0;this.job=null;
  }
  get selected(){return this.catalog?.pipelines.find(row=>row.pipelineId===this.pipelineId);}
  async open(refresh=false){
    const sequence=++this.sequence;this.busy=true;this.error='';this.onChange();
    try{
      const catalog=await this.client.call('catalog',{},refresh);
      if(sequence!==this.sequence)return;
      if(catalog.schema!=='git-crisp-catalog/v1'||!Array.isArray(catalog.pipelines))throw new Error('Invalid Git management catalog.');
      this.catalog=catalog;
      if(!this.selected)this.pipelineId=catalog.defaultPipeline;
      this.busy=false;await this.navigate(this.pipelineId,this.entity,this.path);
    }catch(error){if(sequence===this.sequence){this.error=error.message;this.busy=false;this.onChange();}}
  }
  async navigate(pipelineId,entity='ROOT',path=''){
    if(!this.catalog?.pipelines.some(row=>row.pipelineId===pipelineId)||!['ROOT','DC','DP','DM'].includes(entity))return;
    const sequence=++this.sequence;this.pipelineId=pipelineId;this.entity=entity;this.path=path;
    this.directory=null;this.inspection=null;this.error='';this.overview=false;this.busy=true;this.onChange();
    try{
      const directory=await this.client.call('browse',{pipelineId:String(pipelineId),entity,path});
      if(sequence!==this.sequence)return;
      if(directory.schema!=='git-crisp-directory/v1'||!Array.isArray(directory.entries))throw new Error('Invalid Git directory.');
      this.directory=directory;
    }catch(error){if(sequence===this.sequence)this.error=error.message;}
    finally{if(sequence===this.sequence){this.busy=false;this.onChange();}}
  }
  async inspect(path){
    const sequence=++this.sequence;this.busy=true;this.error='';this.onChange();
    try{
      const inspection=await this.client.call('inspect',{pipelineId:String(this.pipelineId),entity:this.entity,path});
      if(sequence===this.sequence)this.inspection=inspection;
    }catch(error){if(sequence===this.sequence)this.error=error.message;}
    finally{if(sequence===this.sequence){this.busy=false;this.onChange();}}
  }
  change(){}
  async click(control){
    const action=control.dataset.gitAction;
    if(action==='pipeline')return this.navigate(Number(control.dataset.pipeline));
    if(action==='module')return this.navigate(this.pipelineId,control.dataset.entity);
    if(action==='browse')return this.entity==='ROOT'&&Object.hasOwn(moduleNames,control.dataset.path)?this.navigate(this.pipelineId,control.dataset.path):this.navigate(this.pipelineId,this.entity,control.dataset.path);
    if(action==='inspect')return this.inspect(control.dataset.path);
    if(action==='refresh')return this.open(true);
    if(action==='overview'){++this.sequence;this.busy=false;this.overview=true;this.onChange();}
    if(action==='prepare'||action==='fairness')return this.startOperation(action,Number(control.dataset.pipeline??this.pipelineId));
    if(action==='job')return this.pollJob();
  }
  async startOperation(action,pipelineId){
    if(this.job?.active||!this.catalog?.pipelines.some(row=>row.pipelineId===pipelineId))return;
    this.job={active:true,pipelineId};this.notice='Requesting the existing live job service…';this.error='';this.onChange();
    try{
      await this.operations.call('config');
      const operation=action==='prepare'?'prepare-numbered-pipeline':'generate-numbered-pipeline-fairness';
      const result=await this.operations.call(operation,{},action==='prepare'?{pipelineNumber:String(pipelineId),replace:true}:{pipelineNumber:String(pipelineId),preparationOnly:true});
      this.job={...this.job,id:result.job?.id??result.id,active:false,result};
      this.notice='Live operation requested. Git status remains the dated published snapshot until its evidence is published.';
    }catch(error){this.job={...this.job,active:false};this.error=error.message;this.notice='';}
    this.onChange();
  }
  async pollJob(){
    if(!this.job?.id||this.job.active)return;
    this.job.active=true;this.onChange();
    try{this.job.result=await this.operations.call('job',{id:this.job.id});}
    catch(error){this.error=error.message;}
    finally{this.job.active=false;this.onChange();}
  }
  operationButtons(row){
    const status=row.status??{},ready=status.capture_complete===true&&status.fairness===true;
    return `${ready?`<button data-git-action="prepare" data-pipeline="${row.pipelineId}"${this.job?.active?' disabled':''}>Prepare pipeline</button>`:''}${status.capture_complete===true&&status.fairness===false?`<button data-git-action="fairness" data-pipeline="${row.pipelineId}"${this.job?.active?' disabled':''}>Generate fairness</button>`:''}`;
  }
  analysisLink(){
    const reference=this.directory?.record?.analysisRef;
    if(reference?.project==='DSCI602'&&reference.purpose==='routing-spectrum'&&typeof reference.datasetId==='string'&&reference.datasetId){
      const query=new URLSearchParams({pipelineSource:'git',dataset:reference.datasetId,datasetProject:'DSCI602'});
      return `<a href="index.html?${escapeHTML(query.toString())}#fairness/spectrum">Open Pipeline ${this.pipelineId} analysis</a>`;
    }
    return '<a href="index.html?pipelineSource=git#quantum">Open analysis · choose a prepared pipeline</a>';
  }
  render(){
    const rows=this.catalog?.pipelines??[],selected=this.selected,status=selected?.status??{};
    const sources=selected?.sourceRefs??[];
    const overview=`<div class="crisp-table-scroll"><table class="crisp-table"><thead><tr><th>Pipeline</th><th>Capture complete</th><th>Fairness</th><th>Prepared</th><th>Scientific matrix</th><th>Git modules</th><th>Operations</th></tr></thead><tbody>${rows.map(row=>`<tr><td><button data-git-action="pipeline" data-pipeline="${row.pipelineId}">${escapeHTML(row.name??`Pipeline ${row.pipelineId}`)}</button></td><td>${flag(row.status?.capture_complete)}</td><td>${flag(row.status?.fairness)}</td><td>${flag(row.status?.prepared)}</td><td>${flag(row.status?.scientific_matrix_complete)}</td><td>${Object.keys(moduleNames).filter(key=>row.modules?.[key]).join(' · ')||'Not registered in Git'}</td><td>${this.operationButtons(row)}</td></tr>`).join('')}</tbody></table></div>`;
    const entries=this.directory?.entries??[];
    const files=`<div class="crisp-table-scroll"><table class="crisp-table"><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Pinned Git identity</th></tr></thead><tbody>${entries.map(entry=>`<tr><td>${entry.type!=='file'?`<button data-git-action="browse" data-path="${escapeHTML(entry.path)}">${escapeHTML(entry.name)}/</button>`:entry.readable?`<button data-git-action="inspect" data-path="${escapeHTML(entry.path)}">${escapeHTML(entry.name)}</button>`:escapeHTML(entry.name)}</td><td>${escapeHTML(entry.type)}${entry.type==='file'&&!entry.readable?' · metadata only':''}</td><td>${Number.isSafeInteger(entry.bytes)?entry.bytes.toLocaleString()+' B':'—'}</td><td><code>${escapeHTML(entry.sha)}</code></td></tr>`).join('')||'<tr><td colspan="4">No registered files at this path. Existing Drive data has not been removed.</td></tr>'}</tbody></table></div>`;
    const scope=`<div class="crisp-status"><div>Capture complete: ${flag(status.capture_complete)}</div><div>Fairness: ${flag(status.fairness)}</div><div>Prepared: ${flag(status.prepared)}</div><div>Scientific matrix: ${flag(status.scientific_matrix_complete)}</div><p>${escapeHTML(status.scope_label??'Published evidence snapshot; missing Git registration does not mean missing source data.')} ${escapeHTML(status.as_of??'')}</p></div>`;
    return `<section class="crisp-workspace" id="workspace"><h1 class="page-title">CRISP · pipeline management</h1><div class="crisp-toolbar"><strong>Git-backed management</strong><small>Load metadata first. Open only the selected module. No evaluator or prepared-dataset download to browse.</small><button data-git-action="overview">All pipelines</button><button data-git-action="refresh"${this.busy?' disabled':''}>Refresh metadata</button><a href="management.html?pipelineSource=drive#crisp">Live Drive operations</a></div>${this.error?`<p class="crisp-error" role="alert">${escapeHTML(this.error)}</p>`:''}${this.notice?`<p class="crisp-notice" role="status">${escapeHTML(this.notice)}</p>`:''}<div class="crisp-grid"><nav class="crisp-components" aria-label="Pipeline catalog"><h2>Pipelines</h2>${rows.map(row=>`<button data-git-action="pipeline" data-pipeline="${row.pipelineId}" class="${row.pipelineId===this.pipelineId&&!this.overview?'selected':''}">${escapeHTML(row.name??`Pipeline ${row.pipelineId}`)}</button>`).join('')}<p>DC: collected · DP: prepared · DM: mined. Each has an independent repository.</p></nav><div class="crisp-browser" aria-busy="${this.busy}"><div class="crisp-browser-head"><div class="crisp-breadcrumbs"><button data-git-action="pipeline" data-pipeline="${this.pipelineId}">Pipeline ${this.pipelineId}</button>${this.entity!=='ROOT'?` / <button data-git-action="module" data-entity="${this.entity}">${this.entity}</button>`:''}${this.path?` / ${escapeHTML(this.path)}`:''}</div><div class="crisp-actions">${selected?this.operationButtons(selected):''}</div></div>${this.busy?'<p role="status">Loading selected Git metadata…</p>':''}${this.overview?overview:`${scope}<div class="crisp-toolbar">${Object.entries(moduleNames).map(([key,label])=>`<button data-git-action="module" data-entity="${key}"${selected?.modules?.[key]?'':' disabled'}>${key} · ${label}</button>`).join('')}${this.analysisLink()}</div>${files}`}<p class="crisp-file-title">${escapeHTML(this.directory?.repository??this.catalog?.repository)} @ <code>${escapeHTML(this.directory?.commit??this.catalog?.commit)}</code></p>${this.inspection?`<section class="crisp-inspector"><h2>${escapeHTML(this.inspection.path)}</h2><small>SHA-256 ${escapeHTML(this.inspection.sha256)} · ${this.inspection.bytes} bytes</small><pre>${escapeHTML(this.inspection.text)}</pre></section>`:''}${sources.length?`<details><summary>Evidence references</summary><ul>${sources.map(source=>`<li>${safeLink(source.url)?`<a href="${safeLink(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(source.label??source.url)}</a>`:escapeHTML(source.label??source.path??JSON.stringify(source))}${source.sha256?` · SHA-256 <code>${escapeHTML(source.sha256)}</code>`:''}</li>`).join('')}</ul></details>`:''}${this.job?`<section class="crisp-inspector"><h2>Explicit live operation</h2>${this.job.id?'<button data-git-action="job">Check job status</button>':''}<pre>${escapeHTML(JSON.stringify(this.job.result??this.job,null,2))}</pre></section>`:''}</div></div></section>`;
  }
}
