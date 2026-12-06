// Data-access collection only. The injected PreparedDatasetClient owns source
// admission, bounded transport, and record/projection validation. Models receive
// one completed immutable publication, never a handle capable of source I/O.
import {PreparedAnalysisDataset} from './prepared-analysis-dataset.mjs';
import {verifyPreparedManifest,verifyPreparedProjection,verifyPreparedRecord} from './prepared-data-client.mjs';
import {ProjectObjectClient} from './project-object-client.mjs';

const canonical=value=>value===undefined?'null':value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const authority=row=>canonical([row.datasetId,row.revision,row.publicationRef,row.synthetic===true,row.classification,row.preparation,row.pipeline]);
const publication=row=>canonical([authority(row),[...row.purposes].sort()]);
const identity=(id,revision,scope)=>JSON.stringify([id,revision,scope]);
const text=value=>typeof value==='string'&&value.trim().length>0;
const abortError=()=>new DOMException('Prepared collection cancelled or superseded.','AbortError');
const aborted=signal=>{if(signal?.aborted)throw abortError();};
const freeze=value=>{
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const item of Object.values(value))freeze(item);Object.freeze(value);
  }
  return value;
};
const snapshot=value=>freeze(structuredClone(value));
const selection=(catalog,datasetId,revision,purpose)=>{
  const row=catalog.datasets.find(item=>item.datasetId===datasetId&&item.revision===revision);
  if(!row||!Array.isArray(row.purposes)||!row.purposes.includes(purpose))throw new Error('This exact prepared publication has no declared native purpose.');
  if(row.purposes.length>32||new Set(row.purposes).size!==row.purposes.length||row.purposes.some(value=>!text(value)))throw new Error('Prepared publication purpose list is invalid or exceeds its bound.');
  return row;
};

export class PreparedDatasetRepository {
  #client;#projects;#maxDatasets;#maxCatalogs;#catalogs=new Map();#cache=new Map();#pending=new Map();#catalogEpoch=0;#disposed=false;
  constructor({client,maxDatasets=2,maxCatalogs=8}={}){
    if(typeof client?.catalog!=='function'||typeof client?.open!=='function')throw new TypeError('PreparedDatasetClient catalog/open access is required.');
    if(![1,2].includes(maxDatasets)||!Number.isInteger(maxCatalogs)||maxCatalogs<1||maxCatalogs>32)throw new TypeError('Prepared repository cache bounds are invalid.');
    this.#client=client;this.#maxDatasets=maxDatasets;this.#maxCatalogs=maxCatalogs;
    this.#projects=new ProjectObjectClient({client});
  }
  #active(){if(this.#disposed)throw new Error('Prepared repository is disposed.');}
  #rememberCatalog(key,catalog){
    for(const row of catalog.datasets){
      for(const [cachedKey,cached] of this.#cache)if(cached.row.datasetId===row.datasetId&&publication(cached.row)!==publication(row))this.#cache.delete(cachedKey);
      for(const pending of this.#pending.values())if(pending.row.datasetId===row.datasetId&&publication(pending.row)!==publication(row))pending.controller.abort();
    }
    this.#catalogs.delete(key);this.#catalogs.set(key,catalog);
    while(this.#catalogs.size>this.#maxCatalogs)this.#catalogs.delete(this.#catalogs.keys().next().value);
    return catalog;
  }
  async #readCatalog({purpose,includeLegacy=false,signal,datasetId},fresh=false){
    this.#active();aborted(signal);
    if(!text(purpose)||typeof includeLegacy!=='boolean'||(datasetId!==undefined&&!text(datasetId)))throw new TypeError('A prepared purpose, optional exact dataset identity and explicit legacy setting are required.');
    const key=JSON.stringify([purpose,includeLegacy]),cached=datasetId===undefined?this.#catalogs.get(key):null;
    if(cached&&!fresh)return cached;
    const epoch=this.#catalogEpoch,catalog=snapshot(await this.#client.catalog({purpose,includeLegacy,signal,...(datasetId===undefined?{}:{datasetId})}));
    this.#active();aborted(signal);
    if(epoch!==this.#catalogEpoch)return this.#readCatalog({purpose,includeLegacy,signal,datasetId},true);
    if(!Array.isArray(catalog.datasets))throw new Error('Prepared catalog dataset list is required.');
    if(datasetId!==undefined){
      if(catalog.datasets.some(row=>row.datasetId!==datasetId))throw new Error('Selected catalog returned a different dataset identity.');
      return catalog; // Ephemeral freshness fence, never a full-catalog cache.
    }
    return this.#rememberCatalog(key,catalog);
  }
  catalog(options={}){return this.#readCatalog(options);}

  async #collect(row,requestedPurpose,pending){
    const signal=pending.controller.signal,views=[],authorities=new Map();
    // Routing's five GA analyses consume one exact native routing publication.
    // Fairness retains its established multi-purpose dataset collection.
    const purposes=requestedPurpose==='routing'?['routing']:row.purposes;
    for(const purpose of purposes){
      aborted(signal);
      const catalog=await this.#readCatalog({purpose,includeLegacy:row.classification==='legacy',signal,datasetId:row.datasetId},true);
      const scoped=selection(catalog,row.datasetId,row.revision,purpose);
      if(publication(scoped)!==publication(row))throw new Error('Prepared publication changed while collecting its native purposes.');
      const handle=await this.#client.open(purpose,{datasetId:row.datasetId,revision:row.revision,signal});aborted(signal);
      authorities.set(purpose,handle);
      const metadata=handle?.metadata;
      if(metadata?.purpose!==purpose||authority(metadata)!==authority(scoped)||metadata.coverage?.recordCount!==scoped.coverage?.recordCount)throw new Error('Prepared scope identity, publication authority or coverage changed during acquisition.');
      await verifyPreparedManifest(metadata,{required:true,signal});
      const projections=Object.create(null),keys=Object.keys(metadata.projections??{});
      if(keys.length>128)throw new Error('Prepared projection declaration exceeds its bound.');
      for(const key of keys){
        const payload=await handle.projection(key,{signal});
        await verifyPreparedProjection(payload,key,metadata,{signal});projections[key]=payload;
      }
      const records=[];
      for await(const record of handle.records({signal})){
        aborted(signal);
        if(records.length>=metadata.coverage.recordCount)throw new Error('Prepared scope exceeded its declared record count.');
        await verifyPreparedRecord(record,metadata,{signal});records.push(record);
      }
      if(records.length!==metadata.coverage.recordCount)throw new Error('Prepared scope has an incomplete record stream.');
      views.push({metadata,projections,records});
    }
    // Recheck the selected descriptor after all scopes are complete. A changed
    // publication or cancelled partial collection never becomes a cached DTO.
    const last=selection(await this.#readCatalog({purpose:requestedPurpose,includeLegacy:row.classification==='legacy',signal,datasetId:row.datasetId},true),row.datasetId,row.revision,requestedPurpose);
    if(publication(last)!==publication(row))throw new Error('Prepared publication changed before collection completed.');
    this.#active();aborted(signal);
    const preparedDataset=new PreparedAnalysisDataset({views}),handles=new Map();
    for(const purpose of purposes){
      const input=preparedDataset.getView(purpose);
      const assertCurrent=async({signal:readSignal}={})=>{
        this.#active();aborted(readSignal);
        await authorities.get(purpose).assertCurrent?.({signal:readSignal});
        this.#active();aborted(readSignal);
      };
      handles.set(purpose,Object.freeze({metadata:input.metadata,preparedDataset,
        assertCurrent,
        async *records({signal:readSignal}={}){
          await assertCurrent({signal:readSignal});let first=true;
          for(const record of input.records){aborted(readSignal);if(first){await assertCurrent({signal:readSignal});first=false;}yield record;}
          if(first)await assertCurrent({signal:readSignal});
          await assertCurrent({signal:readSignal});
        },
        async projection(key,{signal:readSignal}={}){
          await assertCurrent({signal:readSignal});
          if(!Object.hasOwn(input.metadata.projections??{},key)||!Object.hasOwn(input.projections,key))throw new Error('Projection is outside this prepared purpose.');
          await assertCurrent({signal:readSignal});
          return input.projections[key];
        }}));
    }
    const entry={row,preparedDataset,handles};
    this.#cache.delete(pending.key);this.#cache.set(pending.key,entry);
    while(this.#cache.size>this.#maxDatasets)this.#cache.delete(this.#cache.keys().next().value);
    return entry;
  }

  #wait(pending,signal){
    if(signal?.aborted){if(!pending.settled&&!pending.waiters.size)pending.controller.abort();throw abortError();}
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
  async open(purpose,{datasetId,revision,signal}={}){
    this.#active();aborted(signal);
    if(!text(datasetId)||!text(revision))throw new TypeError('Select an exact prepared dataset and revision.');
    const catalog=await this.catalog({purpose,signal});aborted(signal);
    let row=selection(catalog,datasetId,revision,purpose);
    if(row.gitSource)row=selection(await this.#readCatalog({purpose,datasetId,signal},true),datasetId,revision,purpose);
    const key=identity(datasetId,revision,purpose==='routing'?'routing-only':'full');
    let cached=this.#cache.get(key);
    if(cached&&publication(cached.row)!==publication(row)){this.#cache.delete(key);cached=null;}
    if(cached){this.#cache.delete(key);this.#cache.set(key,cached);const handle=cached.handles.get(purpose);await handle.assertCurrent({signal});return this.#projectHandle(handle,row);}
    let pending=this.#pending.get(key);
    if(pending?.controller.signal.aborted){this.#pending.delete(key);pending=null;}
    if(pending&&publication(pending.row)!==publication(row))throw new Error('A different publication is already being acquired for this revision.');
    if(!pending){
      if(this.#pending.size>=this.#maxDatasets)throw new Error('The bounded prepared repository is already acquiring its maximum selected datasets.');
      pending={key,row,controller:new AbortController(),waiters:new Set(),settled:false,promise:null};
      this.#pending.set(key,pending);
      pending.promise=this.#collect(row,purpose,pending).finally(()=>{pending.settled=true;if(this.#pending.get(key)===pending)this.#pending.delete(key);});
      pending.promise.catch(()=>{}); // A pre-join cancellation may leave no waiter.
    }
    const entry=await this.#wait(pending,signal);this.#active();aborted(signal);
    const handle=entry.handles.get(purpose);
    if(!handle)throw new Error('The selected publication did not collect this native purpose.');
    await handle.assertCurrent({signal});
    return this.#projectHandle(handle,row);
  }
  #projectHandle(handle,row){
    if(!row.gitSource)return handle;
    const selected=snapshot(row);
    return Object.freeze({...handle,gitSource:selected.gitSource,projectRefs:selected.projectRefs??Object.freeze({}),
      projectObject:(projectId,options={})=>this.#projects.load(selected,projectId,options)});
  }
  async refresh({purpose,datasetId,includeLegacy=false,signal}={}){
    this.#active();aborted(signal);
    if(!text(purpose)||typeof includeLegacy!=='boolean')throw new TypeError('Refresh requires a prepared purpose and explicit legacy setting.');
    if(datasetId!==undefined&&!text(datasetId))throw new TypeError('Refresh dataset identity must be nonempty.');
    this.#catalogEpoch++;this.#catalogs.clear();
    for(const [key,entry] of this.#cache)if(datasetId===undefined||entry.row.datasetId===datasetId)this.#cache.delete(key);
    for(const pending of this.#pending.values())if(datasetId===undefined||pending.row.datasetId===datasetId)pending.controller.abort();
    return this.#readCatalog({purpose,includeLegacy,signal},true);
  }
  dispose(){
    if(this.#disposed)return;this.#disposed=true;this.#catalogEpoch++;
    for(const pending of this.#pending.values())pending.controller.abort();
    this.#catalogs.clear();this.#cache.clear();
    this.#projects.dispose();
  }
}
