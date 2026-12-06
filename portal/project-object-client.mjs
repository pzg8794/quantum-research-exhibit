import {PROJECT_MODEL_TYPES,validateProjectObject} from './project-object-contract.mjs';

const canonical=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const abortError=()=>new DOMException('Project collection cancelled.','AbortError');
const aborted=signal=>{if(signal?.aborted)throw abortError();};
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
const commit=value=>typeof value==='string'&&/^[a-f0-9]{40}$/u.test(value);
const repository=value=>typeof value==='string'?value.replace(/^https:\/\/github\.com\//u,''):null;
const preparedSource=row=>/^github:\/\/([A-Za-z0-9][A-Za-z0-9-]*\/quantum-pipeline-([1-9][0-9]*))\/([A-Za-z0-9][A-Za-z0-9_.-]*)$/u.exec(row?.gitSource?.id??'');

export function projectReference(row,projectId){
  const reference=row?.projectRefs?.[projectId],source=row?.gitSource,prepared=preparedSource(row);
  const separated=prepared&&reference?.repository===prepared[1]+'-mined';
  const directories=separated&&projectId==='quantum_fairness_routing'?['quantum_fairness','quantum_fairness_routing']:[projectId];
  const revisionDigest=/^sha256:([a-f0-9]{64})$/u.exec(row?.revision??'')?.[1];
  if(prepared&&!separated&&reference?.preparedRepository===prepared[1]&&revisionDigest)
    directories.push(`analysis-projects/${revisionDigest}/${projectId}`);
  const directory=reference?.directory;
  if(!Object.hasOwn(PROJECT_MODEL_TYPES,projectId)||!reference||!source
    ||reference.projectId!==projectId||reference.modelType!==PROJECT_MODEL_TYPES[projectId]
    ||!Number.isSafeInteger(reference.pipelineId)||reference.pipelineId<1
    ||!prepared||reference.pipelineId!==Number(prepared[2])||!commit(source.version)
    ||!commit(reference.commit)||(separated?reference.preparedRepository!==prepared[1]:reference.repository!==prepared[1]||reference.commit!==source.version)
    ||!directories.includes(directory)||reference.object?.path!==directory+'/project.json'
    ||reference.object.schema!=='quantum-pipeline-project/v1'||!digest(reference.object.sha256)
    ||!Number.isSafeInteger(reference.object.bytes)||reference.object.bytes<1||reference.object.bytes>1024*1024
    ||reference.index?.path!==directory+'/PROJECT.md'||!digest(reference.index.sha256)
    ||!Number.isSafeInteger(reference.index.bytes)||reference.index.bytes<1||reference.index.bytes>1024*1024
    ||typeof reference.availability?.ready!=='boolean'||typeof reference.availability.reason!=='string'
    ||!reference.availability.reason.trim()||!Array.isArray(reference.pages)||reference.pages.length>64
    ||reference.pages.some(page=>typeof page!=='string'||!page.trim())||new Set(reference.pages).size!==reference.pages.length)
    throw new TypeError('An exact hash-pinned registered project reference is required.');
  if(projectId==='quantum_kernel'&&reference.availability.ready)throw new TypeError('Native kernel measurements are unavailable.');
  return reference;
}

export async function verifyProjectResponse(response,row,projectId,{signal}={}){
  aborted(signal);
  const reference=projectReference(row,projectId),expected={repository:reference.repository,commit:reference.commit,
    path:reference.object.path,bytes:reference.object.bytes,sha256:reference.object.sha256};
  if(response?.schema!=='quantum-pipeline-project-response/v1'||response.projectId!==projectId
    ||response.pipelineId!==reference.pipelineId||response.datasetId!==row.datasetId||response.revision!==row.revision
    ||canonical(response.receipt)!==canonical(expected)||typeof response.contentBase64!=='string'
    ||response.contentBase64.length>Math.ceil(reference.object.bytes/3)*4)
    throw new TypeError('Saved project receipt or selected dataset mismatch.');
  const bytes=Uint8Array.from(atob(response.contentBase64),character=>character.charCodeAt(0));
  if(bytes.byteLength!==reference.object.bytes)throw new TypeError('Saved project byte length mismatch.');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
  aborted(signal);
  if(hash!==reference.object.sha256)throw new TypeError('Saved project content SHA256 mismatch.');
  const document=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  validateProjectObject(document,{projectId,modelType:reference.modelType});
  if(canonical(document)!==canonical(response.document)||document.pipelineId!==reference.pipelineId
    ||canonical(document.availability)!==canonical(reference.availability)
    ||canonical(Object.keys(document.pages).sort())!==canonical([...reference.pages].sort()))
    throw new TypeError('Saved project identity, availability or pages differ from registration.');
  const prepared=document.preparedRef;
  for(const page of Object.values(document.pages))if(page.available&&(projectId==='quantum_kernel'||!row.purposes.includes(page.purpose)))
    throw new TypeError('An available project page requires native prepared measurements.');
  if(prepared!==null){
    if(prepared.datasetId!==row.datasetId||prepared.revision!==row.revision
      ||repository(prepared.artifact.repository)!==preparedSource(row)[1]
      ||prepared.artifact.path!==preparedSource(row)[3]
      ||prepared.artifact.sha256!==row.gitSource.sha256
      ||(prepared.artifact.decodedSha256!==undefined&&prepared.artifact.decodedSha256!==row.gitSource.decoded_sha256))
      throw new TypeError('Project immutable prepared-data reference mismatch.');
  }
  return freeze(structuredClone({document,receipt:response.receipt}));
}

export class ProjectObjectClient{
  #client;#cache=new Map();#pending=new Map();#disposed=false;
  constructor({client}={}){this.#client=client;}
  async load(row,projectId,{signal}={}){
    aborted(signal);
    if(this.#disposed)throw new Error('Project collection is disposed.');
    const reference=projectReference(row,projectId),key=canonical([row.datasetId,row.revision,row.publicationRef,row.gitSource,reference]);
    if(this.#cache.has(key))return this.#cache.get(key);
    let pending=this.#pending.get(key);
    if(pending?.controller.signal.aborted){this.#pending.delete(key);pending=null;}
    if(!pending){
      if(typeof this.#client?.projectObject!=='function')throw new Error('Selected project-object collection is unavailable.');
      if(this.#pending.size>=6)throw new Error('Selected project collection exceeds its bound.');
      pending={controller:new AbortController(),waiters:new Set(),settled:false,promise:null};
      this.#pending.set(key,pending);
      pending.promise=Promise.resolve().then(async()=>{
        const requestSignal=pending.controller.signal;
        const response=await this.#client.projectObject({projectId,datasetId:row.datasetId,revision:row.revision,signal:requestSignal});
        const collected=await verifyProjectResponse(response,row,projectId,{signal:requestSignal});
        aborted(requestSignal);
        if(this.#disposed)throw abortError();
        this.#cache.set(key,collected);
        while(this.#cache.size>6)this.#cache.delete(this.#cache.keys().next().value);
        return collected;
      }).finally(()=>{pending.settled=true;if(this.#pending.get(key)===pending)this.#pending.delete(key);});
      pending.promise.catch(()=>{});
    }
    const waiter={};pending.waiters.add(waiter);
    return new Promise((resolve,reject)=>{
      let settled=false;
      const finish=(callback,value)=>{
        if(settled)return;settled=true;signal?.removeEventListener('abort',cancel);pending.waiters.delete(waiter);
        if(!pending.settled&&!pending.waiters.size)pending.controller.abort();callback(value);
      };
      const cancel=()=>finish(reject,abortError());
      signal?.addEventListener('abort',cancel,{once:true});
      pending.promise.then(value=>finish(resolve,value),error=>finish(reject,error));
      if(signal?.aborted)cancel();
    });
  }
  dispose(){this.#disposed=true;for(const pending of this.#pending.values())pending.controller.abort();this.#pending.clear();this.#cache.clear();}
}
