const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=1024&&!/[\u0000-\u001f\u007f]/u.test(value);
const positive=value=>Number.isSafeInteger(value)&&value>0;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const commit=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const provider=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,512}$/.test(value);
const filename=value=>text(value)&&/^[A-Za-z0-9][A-Za-z0-9_. -]*$/.test(value)&&!value.includes('..');
const revision=value=>typeof value==='string'&&/^sha256:[a-f0-9]{64}$/.test(value);
const copy=value=>structuredClone(value);
const same=(first,second)=>JSON.stringify(first,(_key,value)=>object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value)===JSON.stringify(second,(_key,value)=>object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
const historicalRecipe=value=>object(value)&&value.schema==='historical-family-master-preparation/v1'
  &&(value.bindingSchema===undefined||value.bindingSchema==='historical-master-sidecar-input/v1');

function validDay(value){
  if(typeof value!=='string'||!/^day_\d{8}$/.test(value))return false;
  const date=value.slice(4),iso=`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6,8)}`;
  const timestamp=Date.parse(iso+'T00:00:00Z');
  return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===iso;
}

function validMaster(value){
  return object(value)&&value.source_kind==='historical-csv-master'&&value.status==='verified'
    &&value.component==='framework_state'&&hash(value.content_sha256)&&positive(value.byte_length)
    &&value.byte_length<=64*1024*1024&&provider(value.provider_id)&&text(value.storage_version)
    &&text(value.drive_root_id)&&validDay(value.storage_day)&&filename(value.original_filename)
    &&value.original_filename.endsWith('.csv')
    &&value.path===`quantum_data_lake/framework_state/${value.storage_day}/${value.original_filename}`;
}

function historicalContext(data){
  if(!object(data)||!object(data.record)||!object(data.entry)||!object(data.root))return null;
  const {record,entry,root}=data,number=record.pipeline_id,module=entry.modules?.DP;
  if(record.reconstructed!==true||record.schema!=='quantum-pipeline-record/v1'||!positive(number)
    ||String(entry.pipelineId)!==String(number)||String(root.pipelineId)!==String(number)
    ||!object(module)||!text(module.repository)||!commit(module.commit)
    ||!new RegExp('^[A-Za-z0-9][A-Za-z0-9-]*/quantum-pipeline-'+number+'$').test(module.repository)
    ||root.repository!==module.repository||root.commit!==module.commit
    ||record.repository!=='https://github.com/'+module.repository||!hash(data.recordHash)
    ||!positive(data.recordBytes)||data.recordBytes>4*1024*1024
    ||data.recordPath!==undefined&&data.recordPath!=='PIPELINE.md'
    ||!Array.isArray(record.evaluators)||record.evaluators.length!==0
    ||record.original_execution_complete===true||record.scientific_matrix_complete===true)return null;
  const indexed=entry.status?.queryIndex?.source;
  if(indexed!==undefined&&(!object(indexed)||indexed.repository!==module.repository||indexed.commit!==module.commit
    ||indexed.path!=='PIPELINE.md'||indexed.sha256!==data.recordHash))return null;
  const reconstruction=record.reconstruction,quality=reconstruction?.quality,counts=record.counts;
  if(!object(reconstruction)||!object(quality)||!object(counts)||!positive(counts.members)||!positive(counts.outcomes)
    ||quality.totalRows!==counts.outcomes||quality.includedRows!==counts.outcomes||quality.queuedRows!==0
    ||quality.includedPartitions!==counts.members||!Array.isArray(quality.queuedPartitions)||quality.queuedPartitions.length!==0
    ||quality.partitionCount!==undefined&&quality.partitionCount!==counts.members
    ||reconstruction.reconstructed_evaluator_members!==undefined&&reconstruction.reconstructed_evaluator_members!==counts.members
    ||reconstruction.physical_evaluator_files!==undefined&&reconstruction.physical_evaluator_files!==0)return null;
  for(const recipe of [record.preparationRecipe,reconstruction.preparationRecipe])if(recipe!==undefined&&!historicalRecipe(recipe))return null;
  if(reconstruction.bindingSchema!==undefined&&reconstruction.bindingSchema!=='historical-master-sidecar-input/v1')return null;
  if(!validMaster(record.source_master_ref))return null;
  return {number,record,counts,master:record.source_master_ref};
}

function exactMaster(reference,master){
  const fields=['source_kind','status','component','content_sha256','byte_length','provider_id',
    'storage_version','drive_root_id','storage_day','original_filename','path'];
  return validMaster(reference)&&fields.every(key=>reference[key]===master[key])
    &&(reference.sourceRefs===undefined||Array.isArray(reference.sourceRefs)&&reference.sourceRefs.length===0);
}

function validEmbedded(reference){
  return object(reference)&&reference.status==='embedded'&&reference.role==='embedded-identity-index'
    &&reference.component==='framework_state'&&hash(reference.content_sha256)&&positive(reference.byte_length)
    &&filename(reference.original_filename)&&reference.original_filename.endsWith('.json')
    &&reference.path==='embedded:'+reference.original_filename&&!Object.hasOwn(reference,'provider_id')
    &&Array.isArray(reference.sourceRefs)&&reference.sourceRefs.length>0&&reference.sourceRefs.length<=128;
}

function retainedParents(reference,master,ancestors,budget,depth=0){
  if(!object(reference)||depth>8||budget.remaining--<=0||ancestors.has(reference))return false;
  if(reference.status==='verified')return exactMaster(reference,master);
  if(!validEmbedded(reference))return false;
  ancestors.add(reference);
  const valid=reference.sourceRefs.every(parent=>retainedParents(parent,master,ancestors,budget,depth+1));
  ancestors.delete(reference);
  return valid;
}

function exactCoverage(coverage,counts){
  return object(coverage)&&coverage.complete===true&&coverage.expectedMembers===counts.members
    &&coverage.observedMembers===counts.members&&coverage.expectedOutcomes===counts.outcomes
    &&coverage.observedOutcomes===counts.outcomes;
}

export function historicalMasterRows(data){
  try{
    const context=historicalContext(data);
    if(!context)return [];
    const {number,record,master}=context;
    return [{id:`git-source-document:${number}:master:${master.provider_id}`,name:master.original_filename,
      originalFilename:master.original_filename,provider_id:master.provider_id,artifactKind:'source-document',
      documentKind:'historical-master',mimeType:'text/csv',component:master.component,dataStage:'metadata',
      path:master.path,componentPath:master.path,datedDirectory:master.storage_day,size:master.byte_length,
      sha256Checksum:master.content_sha256,webViewLink:`https://drive.google.com/file/d/${master.provider_id}/view`,
      status:'listed',contentVerified:false,tableMetadata:{family:record.family,reconstructed:true,sourceKind:master.source_kind},
      sourceRecord:copy(master)}];
  }catch{return [];}
}

export function historicalComparisonRows(data){
  try{
    const context=historicalContext(data),reference=context?.record.comparisonRef;
    if(!context||!object(reference)||reference.repository!==data.root.repository||reference.path!=='COMPARISON.md'
      ||!(reference.scope==='containing-manifest-commit'||reference.commit===data.root.commit)
      ||!hash(reference.sha256)||!positive(reference.bytes)||reference.bytes>4*1024*1024
      ||!positive(reference.baselinePipeline)||!hash(reference.baselinePreparedSha256)
      ||reference.historicalMasterSha256!==context.master.content_sha256)return [];
    return [{id:`git-source-document:${context.number}:comparison`,name:'COMPARISON.md',artifactKind:'source-document',
      documentKind:'pipeline-comparison',mimeType:'text/markdown',component:'framework_state',dataStage:'metadata',
      path:reference.path,size:reference.bytes,sha256Checksum:reference.sha256,
      webViewLink:`https://github.com/${data.root.repository}/blob/${data.root.commit}/COMPARISON.md`,status:'listed',contentVerified:false,
      tableMetadata:{family:context.record.family,baselinePipeline:reference.baselinePipeline},
      sourceRecord:{...copy(reference),provider:'github',repository:data.root.repository,commit:data.root.commit}}];
  }catch{return [];}
}

export function historicalWholePrepared(data,output){
  try{
    const context=historicalContext(data);
    if(!context||!object(output))return false;
    const {record,counts,master}=context;
    if(!Array.isArray(record.analysis_outputs))return false;
    const matches=record.analysis_outputs.filter(candidate=>object(candidate)&&candidate.filename===output.filename
      &&candidate.sha256===output.sha256&&candidate.revision===output.revision);
    if(matches.length!==1)return false;
    const actual=matches[0],descriptor=actual.analysis_descriptor,pipeline=descriptor?.pipeline;
    if(!filename(actual.filename)||!/^.+\.json(?:\.gz)?$/.test(actual.filename)||!hash(actual.sha256)
      ||!revision(actual.revision)||!positive(actual.bytes)||actual.bytes!==output.bytes
      ||actual.evaluators!==counts.members||actual.outcomes!==counts.outcomes
      ||!object(descriptor)||descriptor.classification!=='prepared'||!text(descriptor.datasetId)
      ||descriptor.revision!==actual.revision||!object(pipeline)||!exactCoverage(pipeline.coverage,counts)
      ||!same(output.analysis_descriptor,descriptor))return false;
    if(actual.source_revision!==undefined&&(!revision(actual.source_revision)||pipeline.revision!==actual.source_revision))return false;
    if(descriptor.coverage!==undefined&&(!object(descriptor.coverage)||descriptor.coverage.recordCount!==counts.outcomes
      ||descriptor.coverage.preparedObservationCount!==undefined&&descriptor.coverage.preparedObservationCount!==counts.outcomes
      ||descriptor.coverage.pipeline!==undefined&&!exactCoverage(descriptor.coverage.pipeline,counts)))return false;
    if(descriptor.preparation!==undefined&&(!object(descriptor.preparation)||descriptor.preparation.status!=='validated'
      ||descriptor.preparation.recipeId!==undefined&&descriptor.preparation.recipeId!=='pipeline-sidecar-identity/v1'))return false;
    if(pipeline.preparationRecipe!==undefined&&!historicalRecipe(pipeline.preparationRecipe))return false;
    const references=pipeline.memberRefs;
    if(!Array.isArray(references)||references.length!==counts.members||references.length>1024)return false;
    const paths=new Set(),hashes=new Set(),budget={remaining:8192};
    return references.every(reference=>{
      if(!validEmbedded(reference))return false;
      if(paths.has(reference.path)||hashes.has(reference.content_sha256))return false;
      paths.add(reference.path);hashes.add(reference.content_sha256);
      return retainedParents(reference,master,new Set(),budget);
    });
  }catch{return false;}
}
