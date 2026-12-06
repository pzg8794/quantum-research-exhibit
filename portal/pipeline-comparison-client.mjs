const clone=value=>structuredClone(value);
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const commit=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
const canonical=value=>JSON.stringify(ordered(value));
const checkSignal=signal=>{if(signal?.aborted)throw new DOMException('Comparison request cancelled.','AbortError');};
const validCoverage=value=>Number.isSafeInteger(value?.verified)&&Number.isSafeInteger(value?.total)&&value.verified>0&&value.verified<=value.total&&value.total<=20000;
const awaitShared=(promise,signal)=>{
  checkSignal(signal);
  if(!signal)return promise;
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(new DOMException('Comparison request cancelled.','AbortError'));
    signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{signal.removeEventListener('abort',abort);resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});
  });
};
export class PipelineComparisonClient{
  constructor({fetchImpl=globalThis.fetch,baseURL=globalThis.location?.href??'http://127.0.0.1/'}={}){
    this.request=fetchImpl.bind(globalThis);this.origin=new URL(baseURL).origin;this.index=null;this.expires=0;this.profiles=new Map();this.catalogPending=null;this.profilePending=new Map();this.catalogGeneration=0;
  }
  async read(path,{signal,maxBytes=8*1024*1024}={}){
    checkSignal(signal);
    const url=new URL('/api/prepared/pipeline-comparisons/'+path,this.origin);
    const response=await this.request(url,{signal,headers:{Accept:'application/json'}});
    if(!response.ok)throw new Error(`Prepared comparison access failed (${response.status}). No example data is substituted.`);
    const length=response.headers.get('Content-Length');
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes)){await response.body?.cancel();throw new Error('Comparison response exceeds byte bound.');}
    const reader=response.body?.getReader();
    if(!reader)throw new Error('A bounded comparison byte stream is required.');
    let bytes=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
    try{while(true){checkSignal(signal);const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>maxBytes)throw new Error('Comparison response exceeds byte bound.');text+=decoder.decode(next.value,{stream:true});}text+=decoder.decode();}
    finally{try{await reader.cancel();}finally{reader.releaseLock();}}
    checkSignal(signal);return JSON.parse(text);
  }
  async catalog({refresh=false,signal}={}){
    checkSignal(signal);
    if(!refresh&&this.catalogPending)return clone(await awaitShared(this.catalogPending,signal));
    if(!refresh&&this.index&&Date.now()<this.expires)return {...clone(this.index),pipelines:Object.values(clone(this.index.pipelines))};
    const generation=++this.catalogGeneration;
    const pending=this.loadCatalog(generation);
    this.catalogPending=pending;
    const clear=()=>{if(this.catalogPending===pending)this.catalogPending=null;};
    pending.then(clear,clear);
    return clone(await awaitShared(pending,signal));
  }
  async loadCatalog(generation){
    const index=await this.read('catalog',{maxBytes:256*1024});
    if(index.schema!=='pipeline-fairness-comparison-index/v1'||!/^[-A-Za-z0-9]+\/quantum-pipelines$/.test(index.repository??'')||!commit(index.commit)||!index.pipelines||Array.isArray(index.pipelines)||Object.keys(index.pipelines).length>50||!Object.hasOwn(index.pipelines,String(index.defaultBaseline)))throw new Error('Registered pinned comparison catalog required.');
    const owner=index.repository.split('/')[0];
    if(index.defaultPipelines!==undefined&&(!Array.isArray(index.defaultPipelines)||!index.defaultPipelines.includes(index.defaultBaseline)||new Set(index.defaultPipelines).size!==index.defaultPipelines.length||index.defaultPipelines.some(id=>!Number.isSafeInteger(id)||!Object.hasOwn(index.pipelines,String(id)))))throw new Error('Invalid default comparison selection.');
    for(const [key,entry] of Object.entries(index.pipelines)){
      const sourceRepository=`${owner}/quantum-pipeline-${key}`;
      const audited=entry.capacityCoverage!==undefined;
      const delivery=audited?entry.repository===index.repository&&entry.path===`fairness_comparison_profile_${key}.json`&&validCoverage(entry.capacityCoverage):entry.repository===sourceRepository&&entry.path==='fairness_comparison_profile.json';
      if(!/^[1-9]\d{0,8}$/.test(key)||entry.pipelineId!==Number(key)||!delivery||!commit(entry.commit)||!hash(entry.sha256)||!Number.isSafeInteger(entry.bytes)||entry.bytes<1||entry.bytes>4*1024*1024||typeof entry.family!=='string'||!entry.family||!entry.source||entry.source.repository!==sourceRepository||!commit(entry.source.commit)||!hash(entry.source.sha256)||!Number.isSafeInteger(entry.source.bytes)||entry.source.bytes<1||!/^sha256:[a-f0-9]{64}$/.test(entry.source.revision??'')||!/^[A-Za-z0-9][A-Za-z0-9_.-]*\.json(?:\.gz)?$/.test(entry.source.path??'')||entry.source.path.includes('..'))throw new Error('Invalid registered comparison repository or artifact pin.');
    }
    if(index.identities){
      const {pipelines,models}=index.identities,shapes=new Set(['circle','square','triangle','diamond','star','pentagon','hexagon','cross','x','bowtie','triangle-down','triangle-left','triangle-right','octagon','asterisk']);
      if(!pipelines||Array.isArray(pipelines)||!models||Array.isArray(models)||Object.keys(pipelines).length!==Object.keys(index.pipelines).length||Object.keys(index.pipelines).some(id=>!/^#[a-f0-9]{6}$/i.test(pipelines[id]?.color??'')||typeof pipelines[id]?.label!=='string')||Object.keys(models).length>100||Object.entries(models).some(([name,value])=>!name||name==='Oracle'||!shapes.has(value?.shape)))throw new Error('Invalid registered comparison identities.');
    }
    if(generation===this.catalogGeneration){this.index=clone(index);this.expires=Date.now()+60000;}
    return {...clone(index),pipelines:Object.values(clone(index.pipelines))};
  }
  async preparedDatasets({signal}={}){
    const result=await this.read('prepared-datasets',{signal,maxBytes:256*1024});
    if(result.schema!=='pipeline-comparison-prepared-datasets/v1'||!Array.isArray(result.datasets)||result.datasets.some(row=>typeof row.datasetId!=='string'||!row.datasetId||!/^sha256:[a-f0-9]{64}$/.test(row.revision)||typeof row.label!=='string'||!Number.isSafeInteger(row.pipelineId)||!Number.isSafeInteger(row.records)||![true,false,null].includes(row.comparisonReady)||(row.capacityCoverage!==undefined&&(!validCoverage(row.capacityCoverage)||row.capacityCoverage.total!==row.records))))throw new Error('Invalid prepared dataset catalog.');
    return result.datasets;
  }
  async profile(pipelineId,{signal,catalogCommit}={}){
    const catalog=await this.catalog({signal});
    checkSignal(signal);
    if(catalog.commit!==this.index?.commit||catalogCommit&&catalogCommit!==catalog.commit)throw new Error('Comparison catalog changed during loading. Refresh sources to use one pinned revision.');
    const entry=this.index.pipelines[String(pipelineId)];
    if(!entry)throw new Error('Comparison pipeline is not registered.');
    const key=canonical(entry);
    if(this.profiles.has(key))return clone(this.profiles.get(key));
    let pending=this.profilePending.get(key);
    if(!pending){
      pending=this.loadProfile(pipelineId,clone(entry),key);
      this.profilePending.set(key,pending);
      const clear=()=>{if(this.profilePending.get(key)===pending)this.profilePending.delete(key);};
      pending.then(clear,clear);
    }
    return clone(await awaitShared(pending,signal));
  }
  async loadProfile(pipelineId,entry,key){
    const response=await this.read('profile?pipelineId='+encodeURIComponent(pipelineId));
    if(response.schema!=='pipeline-fairness-comparison-response/v1'||canonical(response.entry)!==canonical(entry)||typeof response.content!=='string')throw new Error('Comparison profile pin changed during the request. Refresh the catalog.');
    const profile=await this.validateProfile(response,entry);
    if(this.profiles.size>=64)this.profiles.delete(this.profiles.keys().next().value);
    this.profiles.set(key,clone(profile));return profile;
  }
  async variantProfile(pipelineId,variant,{signal}={}){
    const index=await this.catalog({signal});
    const original=index.pipelines.find(entry=>entry.pipelineId===pipelineId);
    if(!original||!/^[a-z0-9][a-z0-9-]{0,39}$/.test(variant))throw new Error('Select a registered comparison variant.');
    const response=await this.read('profile?'+new URLSearchParams({pipelineId,variant}),{signal});
    const entry=response.entry,source=entry?.source,repo=original.source.repository;
    if(response.schema!=='pipeline-fairness-comparison-response/v1'||response.variant!==variant||typeof response.label!=='string'||!response.label.trim()||response.label.length>120||!entry||entry.pipelineId!==pipelineId||entry.family!==original.family||entry.repository!==repo||entry.path!==`fairness_comparison_profile_${variant}.json`||!commit(entry.commit)||!hash(entry.sha256)||!Number.isSafeInteger(entry.bytes)||entry.bytes<1||entry.bytes>4*1024*1024||!validCoverage(entry.capacityCoverage)||!source||source.repository!==repo||!commit(source.commit)||!hash(source.sha256)||!Number.isSafeInteger(source.bytes)||source.bytes<1||!/^sha256:[a-f0-9]{64}$/.test(source.revision??'')||canonical(source)===canonical(original.source)||typeof response.content!=='string')throw new Error('Invalid pinned comparison variant.');
    const profile=await this.validateProfile(response,entry);
    return {profile,entry,label:response.label,modelIdentities:response.modelIdentities};
  }
  async validateProfile(response,entry){
    const raw=new TextEncoder().encode(response.content);
    if(raw.byteLength!==entry.bytes)throw new Error('Comparison profile byte count mismatch.');
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))].map(value=>value.toString(16).padStart(2,'0')).join('');
    if(digest!==entry.sha256)throw new Error('Comparison profile hash mismatch.');
    const profile=JSON.parse(response.content);
    if(profile.schema!=='pipeline-fairness-profile/v1'||profile.pipelineId!==entry.pipelineId||profile.family!==entry.family||canonical(profile.source)!==canonical(entry.source)||canonical(profile.capacityCoverage)!==canonical(entry.capacityCoverage)||!Array.isArray(profile.rows)||profile.rows.length>20000)throw new Error('Comparison profile source identity mismatch.');
    return profile;
  }
}
