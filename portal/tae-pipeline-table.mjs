import {referenceOnlyPipeline,catalogPipelineReferences} from './pipeline-record-references.mjs';
import {sourceCollectionRows} from './family-crisp-adapter.mjs';
import {pipelineNaming,normalizePipelineFamily} from './pipeline-display-names.mjs';

const esc=value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const recorded=value=>Array.isArray(value)?value.length?value.map(recorded).join(', '):'Unknown':['string','number'].includes(typeof value)?String(value):'Unknown';
const flag=value=>typeof value==='boolean'?value?'Yes':'No':'Unknown';
const state=value=>typeof value==='string'?value:object(value)&&typeof value.state==='string'?value.state:'Pending / unobserved';
const link=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
const pinnedURL=reference=>object(reference)&&/^[-A-Za-z0-9_.]+\/[-A-Za-z0-9_.]+$/.test(reference.repository??'')&&/^[a-f0-9]{40}$/.test(reference.commit??'')&&typeof reference.path==='string'&&!reference.path.split('/').some(part=>!part||part==='.'||part==='..')&&!/[\\\u0000-\u001f]/.test(reference.path)?`https://github.com/${reference.repository}/blob/${reference.commit}/${reference.path.split('/').map(encodeURIComponent).join('/')}`:null;

export function activePipelineRows(catalog){
  if(catalog?.schema!=='git-crisp-catalog/v1'||catalog.repository!=='pzg8794/quantum-pipelines'||!/^[a-f0-9]{40}$/.test(catalog.commit??'')||!Array.isArray(catalog.pipelines)||catalog.pipelines.length>1000)throw new Error('Exact pinned pipeline catalog required');
  const references=catalogPipelineReferences(catalog),collections=new Set(sourceCollectionRows(catalog).map(row=>row.legacyPipelineId));
  const seen=new Set();
  return catalog.pipelines.filter(entry=>{
    if(!Number.isSafeInteger(entry?.pipelineId)||entry.pipelineId<1||seen.has(entry.pipelineId)||!object(entry.status))throw new Error('Unique pipeline identity and recorded status required');
    seen.add(entry.pipelineId);
    return !referenceOnlyPipeline(entry)&&!references[entry.pipelineId]&&!collections.has(entry.pipelineId)&&entry.status.tableFacts?.dataArtifacts!==0;
  });
}

export function pipelineTableHTML(catalog){
  const rows=activePipelineRows(catalog);
  return `<div class="crisp-table-scroll"><table class="crisp-table" aria-label="Active indexed pipelines"><caption>${rows.length} active indexed pipelines · recorded completion metadata, not live execution evidence</caption><thead><tr>${['Pipeline','Name','Family','Runs','Frames','Recorded capture','Fairness','Prepared','Dedicated Drive','Backup index','Workflow','Action'].map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(entry=>{
    const naming=pipelineNaming(entry.status.naming,entry.pipelineId),facts=entry.status.tableFacts,settings=entry.settings??{},infrastructure=entry.infrastructure;
    const reference={...entry.record,repository:catalog.repository,commit:catalog.commit},recordURL=pinnedURL(reference);
    const drive=entry.storage?.pipelineId===String(entry.pipelineId)&&/^[A-Za-z0-9_-]{1,256}$/.test(entry.storage?.driveId??'')?entry.storage.driveId:null;
    const backup=infrastructure?.backupIndex,workflow=infrastructure?.workflow;
    const backupURL=pinnedURL(backup?.reference),workflowURL=pinnedURL(workflow?.reference);
    return `<tr><th scope="row">${recordURL?link(recordURL,`Pipeline ${entry.pipelineId}`):`Pipeline ${entry.pipelineId}`}</th><td>${esc(naming?.name??entry.name??'Unknown')}</td><td>${esc(normalizePipelineFamily(naming?.family??entry.status.tableMetadata?.family??settings.family)??'Unknown')}</td><td>${esc(recorded(facts?.runs??settings.runs))}</td><td>${esc(recorded(facts?.frames??settings.frames??settings.startFrames??settings.base_frames))}</td><td>${flag(entry.status.capture_complete)}</td><td>${flag(entry.status.fairness)}</td><td>${flag(entry.status.prepared)}</td><td>${drive?link(`https://drive.google.com/drive/folders/${drive}`,'Bound Drive'):'Not registered'}</td><td>${backupURL?link(backupURL,state(backup)):esc(state(backup))}</td><td>${workflowURL?link(workflowURL,state(workflow)):esc(state(workflow))}</td><td><button type="button" data-tae-monitor-pipeline="${entry.pipelineId}" aria-label="Monitor Pipeline ${entry.pipelineId}">Monitor</button></td></tr>`;
  }).join('')||'<tr><td colspan="12">No active indexed pipeline rows were returned. Archived and reference-only records are not shown.</td></tr>'}</tbody></table></div>`;
}

export class TAEPipelineTable{
  constructor({fetch:fetcher=(...args)=>globalThis.fetch(...args),onChange=()=>{}}={}){
    this.fetcher=fetcher;this.onChange=onChange;this.catalog=null;this.html='';this.error='';this.busy=false;this.epoch=0;this.disposed=false;this.controller=null;
  }
  async refresh({explicit=false}={}){
    if(this.disposed)return;
    this.controller?.abort();this.controller=new AbortController();const epoch=++this.epoch;
    this.busy=true;this.error='';this.onChange(this,{render:false});
    try{
      const response=await this.fetcher(`/api/tae-pipelines${explicit?'?refresh=1':''}`,{signal:this.controller.signal,cache:'no-store'});
      if(!response.ok)throw new Error(`Catalog request failed (${response.status})`);
      const catalog=await response.json();
      if(epoch!==this.epoch||this.disposed)return;
      const html=pipelineTableHTML(catalog);
      const render=html!==this.html;
      this.catalog=catalog;this.html=html;this.busy=false;this.onChange(this,{render});
    }catch(error){
      if(epoch!==this.epoch||this.disposed)return;
      this.error=error.message||'Catalog unavailable';this.busy=false;this.onChange(this,{render:false});
    }
  }
  dispose(){this.disposed=true;++this.epoch;this.controller?.abort();}
}

export function mountPipelineTable(document){
  const host=document.querySelector('#tae-pipeline-table'),notice=document.querySelector('#tae-catalog-notice'),refresh=document.querySelector('#tae-catalog-refresh');
  const form=document.querySelector('#tae-controls'),input=document.querySelector('#tae-pipeline');
  let selecting=false;
  const table=new TAEPipelineTable({onChange:(state,{render})=>{
    refresh.disabled=state.busy;
    if(render)host.innerHTML=state.html;
    const text=state.error?`${state.error}. ${state.catalog?'Previous catalog rows retained (stale).':'No catalog observed yet.'}`:state.busy?'Reading pipeline catalog…':`Catalog ${state.catalog?.commit??'not observed'} · Infrastructure status is separate from recorded scientific completion.`;
    if(notice.textContent!==text)notice.textContent=text;
  }});
  refresh.addEventListener('click',()=>table.refresh({explicit:true}));
  form.addEventListener('submit',()=>{if(!selecting)table.refresh({explicit:true});});
  host.addEventListener('click',event=>{
    const button=event.target.closest('[data-tae-monitor-pipeline]');
    if(!button||!host.contains(button)||!activePipelineRows(table.catalog).some(row=>String(row.pipelineId)===button.dataset.taeMonitorPipeline))return;
    input.value=button.dataset.taeMonitorPipeline;selecting=true;
    try{form.requestSubmit();}finally{selecting=false;}
  });
  document.defaultView.addEventListener('pagehide',event=>{
    if(!event.persisted){table.dispose();return;}
    table.controller?.abort();++table.epoch;table.busy=false;refresh.disabled=false;
  });
  table.refresh();
  return table;
}
