// Consumer admission only. Existing CRISP inventory remains the authority;
// this class neither loads datasets nor persists another registry.
import {preparedPipelineRunCounts} from './prepared-data-client.mjs';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const revision=value=>typeof value==='string'&&/^sha256:[a-f0-9]{64}$/u.test(value);
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
const fail=message=>{throw new Error('CRISP prepared admission: '+message);};
const canonical=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const copy=value=>JSON.parse(JSON.stringify(value));
const aborted=signal=>{if(signal?.aborted)throw signal.reason??new DOMException('Prepared admission cancelled','AbortError');};
async function wait(promise,signal){
  aborted(signal);if(!signal)return promise;
  let cancel;
  try{return await Promise.race([promise,new Promise((_,reject)=>{
    cancel=()=>reject(signal.reason??new DOMException('Prepared admission cancelled','AbortError'));
    signal.addEventListener('abort',cancel,{once:true});
  })]);}finally{signal.removeEventListener('abort',cancel);}
}
function coverage(value){
  return object(value)&&value.complete===true&&Number.isSafeInteger(value.expectedMembers)&&value.expectedMembers>0
    &&value.expectedMembers===value.observedMembers&&Number.isSafeInteger(value.expectedOutcomes)
    &&value.expectedOutcomes>0&&value.expectedOutcomes===value.observedOutcomes;
}
function targetPin(target){
  const receipt=target?.receipt,pipeline=receipt?.pipeline;
  if(!object(target)||!object(receipt)||receipt.status!=='verified'||receipt.component!=='framework_state'
    ||!object(pipeline)||!text(pipeline.definitionId)||!text(pipeline.executionId)
    ||!preparedPipelineRunCounts(pipeline).length||pipeline.runCount!==target.runCount
    ||JSON.stringify(pipeline.runCounts)!==JSON.stringify(target.runCounts)
    ||!revision(target.preparedRevision)||receipt.dataset_revision!==target.preparedRevision
    ||(receipt.metadata?.dataset_revision!==undefined&&receipt.metadata.dataset_revision!==target.preparedRevision)
    ||!text(receipt.path)||!text(receipt.storage_version)||!digest(receipt.content_sha256)
    ||!text(receipt.provider_id)||!text(receipt.drive_root_id)||!coverage(target.coverage))fail('invalid current prepared target');
  return {datasetId:pipeline.definitionId+':'+pipeline.executionId,revision:target.preparedRevision,
    definitionId:pipeline.definitionId,executionId:pipeline.executionId,runCount:target.runCount,
    ...(pipeline.runCounts?{runCounts:copy(pipeline.runCounts)}:{}),
    coverage:copy(target.coverage),publicationRef:{id:receipt.path,version:receipt.storage_version,
      sha256:receipt.content_sha256,provider_id:receipt.provider_id,drive_root_id:receipt.drive_root_id}};
}
function descriptorPin(row){
  const pipeline=row?.pipeline;
  if(!object(row)||row.classification!=='prepared'||row.synthetic===true||!object(pipeline)
    ||pipeline.schema!=='prepared-pipeline-dataset/v1'||!revision(row.revision)||pipeline.revision!==row.revision
    ||!preparedPipelineRunCounts(pipeline).length||!coverage(pipeline.coverage)
    ||row.coverage?.recordCount!==pipeline.coverage.observedOutcomes
    ||(row.coverage?.pipeline!==undefined&&canonical(row.coverage.pipeline)!==canonical(pipeline.coverage)))return null;
  const ref=row.publicationRef;
  if(!object(ref)||!text(ref.id)||!text(ref.version)||!digest(ref.sha256)||!text(ref.provider_id)||!text(ref.drive_root_id))return null;
  return {datasetId:row.datasetId,revision:row.revision,definitionId:pipeline.definitionId,
    executionId:pipeline.executionId,runCount:pipeline.runCount,coverage:copy(pipeline.coverage),
    ...(pipeline.runCounts?{runCounts:copy(pipeline.runCounts)}:{}),
    publicationRef:{id:ref.id,version:ref.version,sha256:ref.sha256,provider_id:ref.provider_id,drive_root_id:ref.drive_root_id}};
}

export class CrispPreparedAdmission{
  #client;#inFlight=new Map();#proofs=new WeakMap();#routes=new Map();#pipelineNumbers;
  constructor({client,pipelineNumbers=null}={}){
    if(typeof client?.call!=='function')throw new TypeError('Existing CRISP client required');
    if(pipelineNumbers!==null&&(!Array.isArray(pipelineNumbers)||!pipelineNumbers.length||pipelineNumbers.length>1000
      ||pipelineNumbers.some(number=>typeof number!=='string'||!/^\d+$/u.test(number)||!Number.isSafeInteger(Number(number))||Number(number)<1||String(Number(number))!==number)))throw new TypeError('Explicit current pipeline numbers required');
    this.#client=client;
    this.#pipelineNumbers=pipelineNumbers===null?null:Object.freeze([...new Set(pipelineNumbers)]);
  }
  async #targets(signal,number=null){
    aborted(signal);
    const route=number??'all';
    if(!this.#inFlight.has(route)){
      const pending=Promise.resolve().then(()=>number===null?this.#client.call('pipelines',{
        scopeComponent:'all',scopeStage:'all',assignedOnly:true}):this.#client.call('pipeline-artifacts',{
        component:'framework_state',stage:'all',sourceTypes:'evaluators',period:'window:pipeline-'+number,
        directoryScope:true,assignedOnly:true})).then(catalog=>{
        let periods;
        if(number===null){
          if(catalog?.schema!=='crisp-pipeline-catalogue/v1'||!Array.isArray(catalog.periods)||catalog.periods.length>1000)fail('current pipeline catalog is unavailable');
          periods=catalog.periods;
        }else{
          const summary=catalog?.pipelineSummary;
          if(catalog?.schema!=='crisp-inventory/v1'||summary?.schema!=='pipeline-inventory-summary/v1'||String(summary.pipelineNumber)!==number)fail('current selected pipeline authority is unavailable');
          periods=[{key:'window:pipeline-'+number,tableMetadata:summary}];
        }
        const targets=new Map(),seen=new Set(),routes=new Map();
        for(const period of periods){
          if(!/^window:pipeline-[1-9]\d*$/u.test(period?.key??''))continue;
          if(seen.has(period.key)||!object(period.tableMetadata))fail('invalid numbered pipeline catalog');
          seen.add(period.key);
          const values=period.tableMetadata.preparedTargets??[];
          if(!Array.isArray(values)||values.length>1000)fail('invalid prepared target roster');
          for(const target of values){
            const pin=targetPin(target),key=canonical(pin);targets.set(key,pin);
            if(!routes.has(key))routes.set(key,new Set());
            routes.get(key).add(period.key.slice('window:pipeline-'.length));
          }
        }
        // Routing hints only: every admission still fetches current target pins.
        if(number===null)this.#routes=routes;
        return targets;
      });
      this.#inFlight.set(route,pending);
      const release=()=>{if(this.#inFlight.get(route)===pending)this.#inFlight.delete(route);};
      pending.then(release,release);
    }
    return wait(this.#inFlight.get(route),signal);
  }
  async filterCatalog(catalog,{signal,datasetId}={}){
    if(datasetId!==undefined&&(!text(datasetId)||catalog.datasets.length>1||catalog.datasets.some(row=>row.datasetId!==datasetId)))fail('selected catalog must contain only the exact requested dataset');
    const selectedPin=datasetId===undefined||!catalog.datasets.length?null:descriptorPin(catalog.datasets[0]);
    const selectedRoutes=selectedPin?this.#routes.get(canonical(selectedPin)):null;
    let targets;
    if(datasetId!==undefined&&!catalog.datasets.length)targets=new Map();
    else if(selectedRoutes?.size){
      const groups=await Promise.all([...selectedRoutes].map(number=>this.#targets(signal,number)));
      targets=new Map(groups.flatMap(group=>[...group]));
    }
    else if(this.#pipelineNumbers===null)targets=await this.#targets(signal);
    else{
      // Discover only explicitly requested pipelines through the same current
      // metadata authority. A pipeline number is never itself an admission pin.
      const groups=await Promise.all(this.#pipelineNumbers.map(number=>this.#targets(signal,number)));
      aborted(signal);
      targets=new Map();const routes=new Map();
      groups.forEach((group,index)=>{for(const [key,pin]of group){
        targets.set(key,pin);if(!routes.has(key))routes.set(key,new Set());
        routes.get(key).add(this.#pipelineNumbers[index]);
      }});
      this.#routes=routes;
    }
    aborted(signal);
    const datasets=[],excluded=[];
    for(const row of catalog.datasets){
      const pin=descriptorPin(row);
      if(pin&&targets.has(canonical(pin)))datasets.push(row);
      else excluded.push({datasetId:row.datasetId,label:row.label,reason:'Not an exact currently managed CRISP prepared target.'});
    }
    return {...catalog,datasets,crispManagement:{required:true,admitted:datasets.length,excluded,
      reason:'Only currently CRISP-managed prepared pipelines are available for analysis.'}};
  }
  async admit(row,{signal,proof}={}){
    const pin=descriptorPin(row),key=pin&&canonical(pin);
    if(!key||(proof!==undefined&&this.#proofs.get(proof)!==key))fail('dataset is not an exact managed prepared target');
    const routes=this.#routes.get(key);
    const groups=routes?.size?await Promise.all([...routes].map(number=>this.#targets(signal,number))):[await this.#targets(signal)];
    aborted(signal);
    if(!groups.some(targets=>targets.has(key)))fail('dataset is no longer an exact currently managed CRISP prepared target; open CRISP to manage it');
    if(proof!==undefined)return proof;
    const issued=Object.freeze({});this.#proofs.set(issued,key);return issued;
  }
}
