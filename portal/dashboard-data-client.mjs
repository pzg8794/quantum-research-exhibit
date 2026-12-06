// Generic prepared-data routing: identical methods for every source and analysis.
// No dataset IDs, filenames, tab-specific source branches or preparation.
const copy=value=>structuredClone(value);
const key=(purpose,id,revision)=>JSON.stringify([purpose,id,revision]);
const canonical=value=>value===undefined?'null':value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const pin=row=>canonical([row.datasetId,row.revision,row.publicationRef,row.classification,row.synthetic===true,row.coverage,row.preparation,row.pipeline]);
const authority=row=>canonical([row.datasetId,row.revision,row.publicationRef,row.classification,row.synthetic===true,row.preparation,row.pipeline]);
const aborted=signal=>{if(signal?.aborted)throw signal.reason??new DOMException('Dataset request cancelled','AbortError');};
const text=value=>typeof value==='string'&&value.length>0;
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
async function cancellable(operation,signal){
  aborted(signal);if(!signal)return operation();
  let cancel;
  try{return await Promise.race([Promise.resolve().then(()=>{aborted(signal);return operation();}),new Promise((_,reject)=>{
    cancel=()=>{try{aborted(signal);}catch(error){reject(error);}};signal.addEventListener('abort',cancel,{once:true});
  })]);}finally{signal.removeEventListener('abort',cancel);}
}
export class DashboardDataClient{
  #sources;#purposes;#discovery=new Map();#owners=new Map();#generations=new Map();
  constructor({sources,example,prepared,purposes=[]}={}){
    // Compatibility argument names are source adapters, never routing rules.
    this.#sources=[...(sources??[example,prepared].filter(Boolean))];
    if(!this.#sources.length||this.#sources.some(client=>typeof client?.catalog!=='function'||typeof client?.open!=='function'))throw new TypeError('Prepared dataset source adapters are required');
    if(!Array.isArray(purposes)||purposes.some(value=>!text(value))||new Set(purposes).size>32)throw new TypeError('Discovery requires at most 32 declared analysis purposes');
    this.#purposes=[...new Set(purposes)];
  }
  async #catalog(index,purpose,includeLegacy,signal,fresh=false){
    aborted(signal);const cacheKey=canonical([index,purpose,includeLegacy]),cached=this.#discovery.get(cacheKey);
    if(cached&&!fresh)return cached;
    const catalog=await cancellable(()=>this.#sources[index].catalog({purpose,includeLegacy,signal}),signal);aborted(signal);
    if(!Array.isArray(catalog?.datasets)||catalog.datasets.length>1000)throw new TypeError('Invalid bounded prepared dataset source catalog');
    for(const row of catalog.datasets)if(!text(row?.datasetId)||!text(row.revision)||!Array.isArray(row.purposes)||!row.purposes.includes(purpose))throw new TypeError('Catalog row has no native analysis contract');
    const result=freeze(copy(catalog));this.#discovery.delete(cacheKey);this.#discovery.set(cacheKey,result);
    while(this.#discovery.size>64)this.#discovery.delete(this.#discovery.keys().next().value);
    return result;
  }
  async catalog({purpose,includeLegacy=false,signal}={}){
    if(!text(purpose)||typeof includeLegacy!=='boolean')throw new TypeError('Analysis purpose and explicit legacy setting are required');
    aborted(signal);
    const generation=(this.#generations.get(purpose)??0)+1;this.#generations.set(purpose,generation);
    const catalogs=await Promise.all(this.#sources.map((_,index)=>this.#catalog(index,purpose,includeLegacy,signal,true)));
    aborted(signal);
    if(this.#generations.get(purpose)!==generation)throw new DOMException('Dataset catalog superseded','AbortError');
    const datasets=[],seen=new Map(),owners=new Map();
    catalogs.forEach((catalog,index)=>{
      for(const row of catalog.datasets){
        const previous=seen.get(row.datasetId);
        if(previous){if(pin(previous)!==pin(row))throw new Error('Ambiguous prepared dataset publication');continue;}
        const selected=copy(row);seen.set(selected.datasetId,selected);datasets.push(selected);
        owners.set(key(purpose,selected.datasetId,selected.revision),{client:this.#sources[index],pin:pin(selected)});
      }
    });
    const nativeDatasets=[...datasets],nativeIds=new Set(seen.keys());
    const discoveries=await Promise.all(this.#purposes.filter(value=>value!==purpose).map(async discoveredPurpose=>({purpose:discoveredPurpose,
      catalogs:await Promise.all(this.#sources.map((_,index)=>this.#catalog(index,discoveredPurpose,includeLegacy,signal)))})));
    aborted(signal);
    if(this.#generations.get(purpose)!==generation)throw new DOMException('Dataset catalog superseded','AbortError');
    for(const discovery of discoveries)for(const catalog of discovery.catalogs)for(const row of catalog.datasets){
      // The current native scope is authoritative for its own coverage. Other
      // scopes are selector choices only; their original purposes stay exact.
      if(nativeIds.has(row.datasetId))continue;
      const previous=seen.get(row.datasetId);
      if(previous){if(authority(previous)!==authority(row))throw new Error('Ambiguous discovered prepared dataset publication');continue;}
      const selected=copy(row);seen.set(selected.datasetId,selected);datasets.push(selected);
    }
    for(const identity of this.#owners.keys())if(JSON.parse(identity)[0]===purpose)this.#owners.delete(identity);
    for(const [identity,owner]of owners)this.#owners.set(identity,owner);
    const rank=row=>row.classification==='prepared'&&row.synthetic!==true?0:1;
    const ranked=[...(nativeDatasets.length?nativeDatasets:datasets)].sort((a,b)=>rank(a)-rank(b)
      ||(a.byteLength??a.publicationRef?.byte_length??Infinity)-(b.byteLength??b.publicationRef?.byte_length??Infinity)
      ||(a.coverage?.recordCount??Infinity)-(b.coverage?.recordCount??Infinity)
      ||String(a.label).localeCompare(String(b.label)));
    const declared=catalogs.filter(catalog=>catalog.defaultDatasetId!==undefined&&catalog.defaultDatasetId!==null);
    const declaredDefault=declared.length&&declared.every(catalog=>catalog.datasets.some(row=>row.datasetId===catalog.defaultDatasetId))
      &&new Set(declared.map(catalog=>catalog.defaultDatasetId)).size===1?declared[0].defaultDatasetId:null;
    return {...catalogs[0],schema:'prepared-dataset-catalog/v1',datasets,
      defaultDatasetId:declaredDefault??ranked[0]?.datasetId??null,
      selectionDiscovery:{purposes:[purpose,...this.#purposes.filter(value=>value!==purpose)],nativeDatasetCount:nativeDatasets.length,selectionDatasetCount:datasets.length},
      sourceCatalogs:catalogs.map(({schema,datasets,...metadata})=>({schema,datasetCount:datasets.length,...copy(metadata)}))};
  }
  async open(purpose,{datasetId,revision,signal}={}){
    aborted(signal);
    if(!text(purpose)||!text(datasetId)||!text(revision))throw new TypeError('Select an exact prepared dataset and revision');
    let owner=this.#owners.get(key(purpose,datasetId,revision));
    if(!owner){await this.catalog({purpose,signal});owner=this.#owners.get(key(purpose,datasetId,revision));}
    if(!owner)throw new Error('This prepared dataset does not publish the requested native analysis inputs. No substitute data was loaded.');
    const handle=await owner.client.open(purpose,{datasetId,revision,signal});aborted(signal);
    if(handle?.metadata?.purpose!==purpose||pin(handle.metadata)!==owner.pin)throw new Error('Prepared dataset identity/publication changed during selection');
    return handle;
  }
  async loadPipelineChoices(options){return (await this.catalog(options)).datasets;}
}
