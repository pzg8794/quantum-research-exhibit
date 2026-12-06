export const FAMILY_KEYS=Object.freeze(['EXP3','CMAB','iCMAB','HYBRID','PAPER2','PAPER7','PAPER8','PAPER12']);
export const SPECTRUM_LEVELS=Object.freeze(['LOW','MEDIUM','HIGH']);
export const FRAME_RUN_FIELDS=Object.freeze(['baseFrames','stepFrames','endFrames','runs']);

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const collection=value=>Array.isArray(value)||object(value);
const own=(value,key)=>object(value)&&Object.hasOwn(value,key);
const requireValue=(condition,message)=>{if(!condition)throw new Error(message);};
const repository=value=>typeof value==='string'&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value);
const commit=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const relativePath=value=>typeof value==='string'&&value.length>0&&!/[\\\u0000-\u001f]/.test(value)&&!value.split('/').some(part=>!part||part==='.'||part==='..');
const familyValid=family=>FAMILY_KEYS.includes(family);
const variantValid=(family,variant)=>familyValid(family)&&(variant===family||variant===family+'-S');
const keyValid=key=>typeof key==='string'&&/^[1-9]\d{3,63}$/.test(key);
const validateCounts=(value,fields)=>{
  if(value===undefined)return;
  requireValue(object(value),'Invalid metadata counts.');
  for(const field of fields)if(value[field]!==undefined&&value[field]!==null)requireValue(Number.isSafeInteger(value[field])&&value[field]>=0,`Invalid ${field} metadata count.`);
};

export function frameRunTuple(settings){
  requireValue(object(settings),'Four explicit frame/run settings are required.');
  return FRAME_RUN_FIELDS.map(field=>{
    const value=settings[field];
    const digits=typeof value==='number'&&Number.isSafeInteger(value)?String(value):value;
    requireValue(own(settings,field)&&typeof digits==='string'&&/^(0|[1-9]\d*)$/.test(digits)
      &&Number.isSafeInteger(Number(digits))&&(field==='stepFrames'||Number(digits)>0),`Invalid ${field} setting.`);
    return digits;
  });
}

export function frameRunKey(settings){return frameRunTuple(settings).join('');}

export function validateFrameRunKey(key,settings){
  requireValue(keyValid(key)&&key===frameRunKey(settings),'Numeric string key does not match its four explicit settings.');
  return key;
}

const validateReference=(reference,{family=false}={})=>{
  requireValue(object(reference)&&relativePath(reference.path)&&/^[a-f0-9]{64}$/.test(reference.sha256??'')
    &&Number.isSafeInteger(reference.bytes)&&reference.bytes>0,'Invalid pinned metadata reference.');
  if(family)requireValue(repository(reference.repository)&&commit(reference.commit)&&reference.path==='FAMILY.md'
    &&relativePath(reference.submodulePath),'Invalid pinned family reference.');
  if(reference.repository!==undefined)requireValue(repository(reference.repository),'Invalid reference repository.');
  if(reference.commit!==undefined)requireValue(commit(reference.commit),'Invalid reference commit.');
};

const matchReference=(actual,expected)=>{
  validateReference(actual);
  for(const field of ['path','sha256','bytes','repository','commit','submodulePath']){
    if(expected[field]!==undefined)requireValue(actual[field]===expected[field],`Selected metadata reference changed (${field}); refresh metadata.`);
  }
};

export function validateFamilyCatalog(data){
  requireValue(object(data)&&data.schema==='crisp-families/v1'&&repository(data.repository)&&commit(data.commit)
    &&object(data.families),'Invalid family catalog wrapper.');
  const names=Object.keys(data.families);
  requireValue(names.length>=1&&names.length<=FAMILY_KEYS.length&&names.every(familyValid)
    &&familyValid(data.defaultFamily)&&own(data.families,data.defaultFamily),'Invalid canonical family roster or default.');
  for(const reference of Object.values(data.families)){
    validateReference(reference,{family:true});validateCounts(reference.summary,['pipelineCount','sourceCount','preparedReferenceCount']);
  }
  if(data.review!==undefined){
    validateReference(data.review);
    requireValue(Number.isSafeInteger(data.review.count)&&data.review.count>=0,'Invalid unassigned review reference count.');
  }
  return data;
}

export function validateFamilyDetail(data,family,reference){
  requireValue(familyValid(family)&&object(data)&&data.schema==='crisp-family-detail/v1'&&data.family===family
    &&object(data.record)&&data.record.schema==='crisp-family-record/v1'&&data.record.family===family,'Invalid family detail wrapper.');
  matchReference(data.reference,reference);
  const variants=data.record.variants;
  requireValue(object(variants)&&Object.keys(variants).length===2&&own(variants,family)&&own(variants,family+'-S'),'Regular and -S variant dictionaries are required.');
  const tuples=new Map();
  for(const [variant,entry] of Object.entries(variants)){
    requireValue(variantValid(family,variant)&&object(entry)&&entry.spectrum===(variant===family+'-S')&&object(entry.pipelines),'Invalid family variant.');
    for(const [key,child] of Object.entries(entry.pipelines)){
      validateReference(child);validateFrameRunKey(key,child.settings);validateCounts(child,['sourceCount','preparedReferenceCount']);
      const tuple=JSON.stringify(frameRunTuple(child.settings));
      requireValue(!tuples.has(key)||tuples.get(key)===tuple,`Numeric key collision for ${family}/${key}.`);
      tuples.set(key,tuple);
    }
  }
  requireValue(collection(data.record.review),'A visible review collection is required.');
  return data;
}

export function validateFamilyPipeline(data,family,variant,key,reference){
  requireValue(variantValid(family,variant)&&object(data)&&data.schema==='crisp-family-pipeline-detail/v1'
    &&data.family===family&&data.variant===variant&&data.key===key&&object(data.record),'Invalid family pipeline detail wrapper.');
  matchReference(data.reference,reference);
  const record=data.record;
  requireValue(record.schema==='crisp-family-pipeline/v1'&&record.family===family&&record.variant===variant&&record.key===key,'Selected pipeline identity changed.');
  validateFrameRunKey(key,record.settings);
  requireValue(JSON.stringify(frameRunTuple(record.settings))===JSON.stringify(frameRunTuple(reference.settings)),'Selected pipeline settings tuple changed.');
  requireValue(object(record.requiredSettings)&&collection(record.contexts)&&Array.isArray(record.sources)
    &&Array.isArray(record.preparedReferences)&&collection(record.legacyRecords),'Invalid child metadata collections.');
  if(variant===family+'-S')requireValue(object(record.levels)&&Object.keys(record.levels).length===SPECTRUM_LEVELS.length
    &&SPECTRUM_LEVELS.every(level=>own(record.levels,level)&&object(record.levels[level])),'Spectrum requires independent LOW, MEDIUM and HIGH metadata.');
  return data;
}

export class StaleFamilyMetadataError extends Error {
  constructor(){super('Family metadata was refreshed while this request was loading.');this.name='StaleFamilyMetadataError';}
}

export class FamilyMetadata {
  constructor(){
    this.catalog=null;this.families=new Map();this.pipelines=new Map();this.requests=new Map();this.workflowRows=new Map();this.generation=0;
  }
  get revision(){return this.catalog?.commit??null;}
  accept(endpoint,parameters,document){
    if(endpoint==='families')this.catalog=document;
    if(endpoint==='family')this.families.set(parameters.family,document);
    if(endpoint==='family-pipeline')this.pipelines.set([parameters.family,parameters.variant,parameters.key].join('/'),document);
    return document;
  }
  clear(){
    this.generation++;this.catalog=null;this.families.clear();this.pipelines.clear();this.requests.clear();this.workflowRows.clear();
  }
}

export class FamilyPipelineClient {
  constructor({fetch:request=globalThis.fetch,maxBytes=4*1024*1024,metadata=new FamilyMetadata()}={}){
    requireValue(typeof request==='function'&&Number.isSafeInteger(maxBytes)&&maxBytes>0,'A fetch function and bounded metadata size are required.');
    requireValue(metadata instanceof FamilyMetadata,'A family metadata cache object is required.');
    this.request=request.bind(globalThis);this.maxBytes=maxBytes;this.metadata=metadata;
  }
  get cache(){return this.metadata.requests;}
  get generation(){return this.metadata.generation;}
  clear(){this.metadata.clear();}
  async read(endpoint,parameters,validate){
    requireValue(['families','family','family-pipeline'].includes(endpoint),'Unknown family metadata endpoint.');
    const query=new URLSearchParams(parameters),url='/api/git-crisp/'+endpoint+(query.size?'?'+query:'');
    const generation=this.generation;
    if(!this.cache.has(url)){
      const pending=(async()=>{
        const response=await this.request(url,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
        const text=await response.text();
        requireValue(new TextEncoder().encode(text).byteLength<=this.maxBytes,'Family metadata exceeds its bounded size.');
        let data;try{data=JSON.parse(text);}catch{throw new Error(response.ok?'Invalid family metadata JSON.':`Family metadata request failed (${response.status}).`);}
        requireValue(response.ok,typeof data?.error==='string'?data.error:`Family metadata request failed (${response.status}).`);
        if(generation!==this.generation)throw new StaleFamilyMetadataError();
        return this.metadata.accept(endpoint,parameters,validate(data));
      })();
      this.cache.set(url,pending);
      pending.catch(()=>{if(this.cache.get(url)===pending)this.cache.delete(url);});
    }
    const data=await this.cache.get(url);
    if(generation!==this.generation)throw new StaleFamilyMetadataError();
    return structuredClone(data);
  }
  getFamilies({refresh=false}={}){
    if(refresh)this.clear();
    return this.read('families',{},validateFamilyCatalog);
  }
  async getFamily(family,{refresh=false}={}){
    requireValue(familyValid(family),'Unknown canonical family.');
    if(refresh)this.clear();
    const generation=this.generation,catalog=await this.getFamilies();
    if(generation!==this.generation)throw new StaleFamilyMetadataError();
    requireValue(own(catalog.families,family),'Family is not registered in this catalog.');
    return this.read('family',{family},data=>validateFamilyDetail(data,family,catalog.families[family]));
  }
  async getPipeline(family,variant,key,{refresh=false}={}){
    requireValue(variantValid(family,variant)&&keyValid(key),'Invalid family, variant or numeric string key.');
    if(refresh)this.clear();
    const generation=this.generation,detail=await this.getFamily(family);
    if(generation!==this.generation)throw new StaleFamilyMetadataError();
    const pipelines=detail.record.variants[variant].pipelines;
    requireValue(own(pipelines,key),'Frame-run key is not registered in this variant.');
    return this.read('family-pipeline',{family,variant,key},data=>validateFamilyPipeline(data,family,variant,key,pipelines[key]));
  }
}
