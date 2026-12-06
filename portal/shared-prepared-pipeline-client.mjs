// One prepared product, independent per-analysis admission and settings.
import {FairnessDatasetClient} from './fairness-dataset-client.mjs';
import {validatePipelineDescriptor} from './prepared-data-client.mjs';

const sourcePurpose='routing-spectrum',evidenceBindings=new WeakMap(),inFlight=new WeakMap();
const key=row=>JSON.stringify([row.datasetId,row.revision]);
const canonical=value=>value===undefined?'null':value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const pin=row=>canonical([row.datasetId,row.revision,row.publicationRef,row.preparation,row.pipeline,row.coverage]);
const aborted=signal=>{if(signal?.aborted)throw signal.reason??new DOMException('Analysis cancelled','AbortError');};
async function waitShared(promise,signal){
  aborted(signal);if(!signal)return promise;
  let cancel;
  try{return await Promise.race([promise,new Promise((_,reject)=>{
    cancel=()=>reject(signal.reason??new DOMException('Analysis cancelled','AbortError'));
    signal.addEventListener('abort',cancel,{once:true});
  })]);}finally{signal.removeEventListener('abort',cancel);}
}
function sharedAdmission(client){
  let pending=inFlight.get(client);
  if(!pending){
    const authority=new FairnessDatasetClient(client);
    pending=authority.catalog({purpose:sourcePurpose,includeLegacy:false}).then(catalog=>({catalog,authority}));
    inFlight.set(client,pending);
    const release=()=>{if(inFlight.get(client)===pending)inFlight.delete(client);};
    pending.then(release,release);
  }
  return pending;
}
export const pipelineEvidenceBinding=handle=>evidenceBindings.get(handle)??null;

export class SharedPreparedPipelineClient{
  #client;#native;#bindings=new Map();#generation=0;
  constructor({client,nativeClient=client}={}){
    if(!client?.catalog||!client?.open||!nativeClient?.catalog||!nativeClient?.open)throw new TypeError('Prepared clients required');
    this.#client=client;this.#native=nativeClient;
  }
  async catalog({purpose,includeLegacy=false,signal}={}){
    const generation=++this.#generation;this.#bindings.clear();aborted(signal);
    if(includeLegacy)throw new Error('Shared pipeline analysis accepts prepared products only');
    // Never mask a native catalog failure with a different measurement family.
    const native=await this.#native.catalog({purpose,includeLegacy:false,signal});aborted(signal);
    // Discovery rows are selector choices, not native measurement capabilities.
    // Re-admit them below only through the existing qualified evidence source.
    const datasets=native.datasets.filter(row=>row.purposes.includes(purpose)).map(row=>{const {analysisBinding,...clean}=row;return clean;});
    const bindings=new Map(datasets.map(row=>[JSON.stringify([purpose,...JSON.parse(key(row))]),{native:true,pin:pin(row)}]));
    if(purpose!==sourcePurpose){
      const {catalog,authority}=await waitShared(sharedAdmission(this.#client),signal);aborted(signal);
      // A rejected native artifact is not an absent measurement. Never turn
      // its validation failure into an apparently usable evidence fallback.
      const seen=new Set([...datasets,...(native.eligibility?.excluded??[]),...(native.crispManagement?.excluded??[])].map(row=>row.datasetId));
      for(const row of catalog.datasets){
        if(seen.has(row.datasetId))continue;
        validatePipelineDescriptor(row);
        const binding=Object.freeze({mode:'pipeline-evidence',requestedPurpose:purpose,sourcePurpose,
          datasetId:row.datasetId,revision:row.revision});
        const {analysisBinding,...clean}=row;
        datasets.push({...clean,purposes:[...new Set([...row.purposes,purpose])],analysisBinding:binding});
        bindings.set(JSON.stringify([purpose,...JSON.parse(key(row))]),{native:false,pin:pin(row),authority,binding});
        seen.add(row.datasetId);
      }
    }
    if(generation!==this.#generation)throw new DOMException('Analysis catalog superseded','AbortError');
    this.#bindings=bindings;
    const evidenceCount=[...bindings.values()].filter(value=>!value.native).length;
    return {...native,datasets,...(native.eligibility?{eligibility:{...native.eligibility,admitted:datasets.length,
      reason:evidenceCount?native.eligibility.reason+' Validated reward-fairness pipelines are also available for source-evidence inspection; unavailable native measurements are explicitly identified.':native.eligibility.reason}}:{}),
      sharedPipelineEvidence:{sourcePurpose,preparedOnly:true,evidenceCount}};
  }
  async open(purpose,options={}){
    const generation=this.#generation;aborted(options.signal);
    const selected=this.#bindings.get(JSON.stringify([purpose,options.datasetId,options.revision]));
    if(!selected)throw new Error('Select an exact dataset and revision from this analysis catalog');
    // This is the ACTUAL reward-fairness gate, including its projection domain.
    const handle=await (selected.native?this.#native.open(purpose,options):selected.authority.open(sourcePurpose,options));aborted(options.signal);
    if(generation!==this.#generation)throw new DOMException('Analysis catalog superseded','AbortError');
    if(pin(handle.metadata)!==selected.pin)throw new Error('Shared prepared publication/preparation/coverage changed');
    if(selected.native)return handle;
    const decorated=Object.freeze({...handle});evidenceBindings.set(decorated,selected.binding);
    return decorated;
  }
}
