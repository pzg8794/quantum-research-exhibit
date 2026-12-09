import {escapeProgressHTML as escapeHTML,workflowProgressHTML} from './workflow-progress-presentation.mjs';

const schema='rcc-public-saved-progress/v2';
const source='RCC verified saved checkpoints';
const staleAfterSeconds=172800;
const maxBytes=128*1024;
const evidenceLinks=new Set(['index.html#evidence','routing.html','quantum-kernel.html','threat-aware-routing.html']);
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)
  &&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const positive=(value,maximum=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>0&&value<=maximum;
const utcTime=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(value))return NaN;
  const parsed=Date.parse(value);
  return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,19)===value.slice(0,19)?parsed:NaN;
};

export function validatePublicProgress(snapshot,now=Date.now()){
  if(!exact(snapshot,['schema','source','capturedAt','staleAfterSeconds','rows'])||snapshot.schema!==schema
    ||snapshot.source!==source||snapshot.staleAfterSeconds!==staleAfterSeconds||!Array.isArray(snapshot.rows)||snapshot.rows.length>128)
    throw Error('Unrecognized progress snapshot');
  const captured=utcTime(snapshot.capturedAt);
  if(!Number.isFinite(captured)||!Number.isFinite(now)||captured>now)throw Error('Invalid snapshot capture time');
  const ids=new Set();
  for(const row of snapshot.rows){
    if(!exact(row,['publicId','label','runs','expected','evidence','scope','savedExperiments','verifiedAt'])
      ||typeof row.publicId!=='string'||!(/^[a-z][a-z0-9-]{0,63}$/.test(row.publicId))||ids.has(row.publicId)
      ||typeof row.label!=='string'||!(/^[A-Za-z0-9 .()–-]{1,100}$/.test(row.label))
      ||!positive(row.runs,1000)||!positive(row.expected)||!evidenceLinks.has(row.evidence)
      ||!['full','milestone'].includes(row.scope)||row.scope==='milestone'&&![3,5,8].includes(row.runs))
      throw Error('Invalid public progress scope');
    ids.add(row.publicId);
    const counts=row.savedExperiments;
    if(counts===null){
      if(row.verifiedAt!==null)throw Error('Unavailable scope cannot carry a verification time');
      continue;
    }
    const verified=utcTime(row.verifiedAt);
    if(!exact(counts,['completed','expected'])||!Number.isSafeInteger(counts.completed)
      ||counts.completed<0||counts.completed>row.expected||counts.expected!==row.expected
      ||!Number.isFinite(verified)||verified>captured)throw Error('Invalid saved count or scope verification time');
  }
  return snapshot;
}

export function rowFreshness(row,{now=Date.now(),refreshFailed=false}={}){
  const verified=utcTime(row.verifiedAt);
  if(row.savedExperiments===null||!Number.isFinite(verified)||verified>now)return 'unavailable';
  if(refreshFailed||now-verified>staleAfterSeconds*1000)return 'stale';
  return 'verified';
}

const timeHTML=value=>`<time datetime="${escapeHTML(value)}">${new Date(utcTime(value)).toISOString().slice(0,19).replace('T',' ')} UTC</time>`;
const stateLabel=Object.freeze({verified:'Verified counts',stale:'Stale · last verified counts',unavailable:'Unavailable'});

async function snapshotBody(response){
  if(!response.body||Number(response.headers.get('content-length'))>maxBytes)throw Error('Snapshot exceeds its size limit');
  const reader=response.body.getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,text='';
  try{
    for(;;){
      const next=await reader.read();
      if(next.done)return text+decoder.decode();
      bytes+=next.value.byteLength;
      if(bytes>maxBytes){await reader.cancel();throw Error('Snapshot exceeds its size limit');}
      text+=decoder.decode(next.value,{stream:true});
    }
  }finally{
    reader.releaseLock();
  }
}

export function recordedWorkflowProgressHTML(snapshot,options={}){
  const rows=snapshot?.rows??[];
  const tableRows=rows.map(row=>{
    const state=rowFreshness(row,options);
    const counts=state==='unavailable'?null:row.savedExperiments;
    const handoff=row.scope==='milestone'?'Shared checkpoint milestone':'Full execution';
    return `<tr data-progress-scope="${escapeHTML(row.publicId)}" data-progress-state="${state}">
      <th scope="row">${escapeHTML(row.label)} · ${row.runs} runs<small class="workflow-target-scope">${handoff}</small></th>
      <td>${counts?workflowProgressHTML(counts.completed,counts.expected,'Saved experiments',false,false,{inlineHue:false}):`<span class="workflow-progress workflow-progress-placeholder">Not verified / ${row.expected} planned</span>`}</td>
      <td><span class="workflow-execution-status workflow-execution-${state==='verified'?'ready':state==='stale'?'warning':'idle'}">${stateLabel[state]}</span><span class="public-progress-time">${counts?timeHTML(row.verifiedAt):'No verified observation'}</span></td>
      <td><a class="workflow-pipeline-name" href="${escapeHTML(row.evidence)}">Public evidence</a></td>
    </tr>`;
  }).join('');
  return rows.length?`<p class="workflow-caption">Source: ${escapeHTML(snapshot.source)} · Snapshot captured ${timeHTML(snapshot.capturedAt)}. This is not live execution status.</p>
    <div class="workflow-list-scroll" tabindex="0" role="region" aria-label="Saved pipeline progress table">
    <table class="pipeline-workflows-table public-progress-table"><caption>Approved saved experiment scopes</caption>
    <thead><tr><th scope="col">Pipeline and scope</th><th scope="col">Saved / expected</th><th scope="col">Evidence status and time</th><th scope="col">Reproduce</th></tr></thead>
    <tbody>${tableRows}</tbody></table></div>`
    :'<p class="workflow-caption">No verified public progress snapshot is available.</p>';
}

export class PublicProgressReader{
  constructor({fetcher=(...args)=>globalThis.fetch(...args),now=()=>Date.now(),changed=()=>{}}={}){
    Object.assign(this,{fetcher,now,changed,snapshot:null,busy:false,failed:false,disposed:false,controller:null});
  }

  async refresh(){
    if(this.busy||this.disposed)return;
    this.busy=true;
    const controller=new AbortController();
    this.controller=controller;
    const timeout=setTimeout(()=>controller.abort(),10000);
    this.changed(this);
    try{
      const response=await this.fetcher('data/rcc-public-progress.json',{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal});
      if(!response.ok||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??''))throw Error('Snapshot unavailable');
      const body=await snapshotBody(response);
      const next=validatePublicProgress(JSON.parse(body),this.now());
      if(this.snapshot&&utcTime(next.capturedAt)<utcTime(this.snapshot.capturedAt))throw Error('Snapshot regressed');
      if(!this.disposed){this.snapshot=next;this.failed=false;}
    }catch{
      if(!this.disposed)this.failed=true;
    }finally{
      clearTimeout(timeout);
      this.controller=null;
      this.busy=false;
      if(!this.disposed)this.changed(this);
    }
  }

  dispose(){
    this.disposed=true;
    this.controller?.abort();
  }
}
