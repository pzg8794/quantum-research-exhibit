import {
  validateFamilyCatalog,validateFamilyDetail,validateFamilyPipeline,frameRunTuple,FAMILY_KEYS
} from './family-pipeline-client.mjs';
import {pipelineFamilyLabel} from './pipeline-display-names.mjs?v=family-items-20261202';

const clone=value=>structuredClone(value);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const folderType='application/vnd.google-apps.folder';
const unknown={complete:null,fairness:null,prepared:null,running:null,spectrum:null,frames:null,runs:null};
const metadata=(family,value={})=>({...unknown,...clone(value),family,readOnly:true,executionEnabled:false});
const row=(id,kind,name,family,variant,key,settings,reference,tableMetadata)=>({
  id,kind,name,family,variant,key,settings:clone(settings),reference:clone(reference),
  tableMetadata:clone(tableMetadata),mimeType:folderType,readOnly:true,executionEnabled:false
});
const childId=(family,variant,key)=>`family-child:${family}:${variant}:${key}`;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const commit=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const positive=value=>Number.isSafeInteger(value)&&value>0;
const pinnedOriginal=source=>object(source.bodyPin)&&commit(source.bodyPin.commit)&&hash(source.bodyPin.sha256)
  &&typeof source.bodyPin.repository==='string'&&/^[-A-Za-z0-9_.]+\/[-A-Za-z0-9_.]+$/.test(source.bodyPin.repository)
  &&typeof source.bodyPin.path==='string'&&!/[\\\u0000-\u001f\u007f]/.test(source.bodyPin.path)
  &&!source.bodyPin.path.split('/').some(part=>!part||part==='.'||part==='..')
  &&/^\/(?:evaluators|artifact_metadata)\/(?:0|[1-9]\d*)$/.test(source.pointer??'');
const retainedEvaluatorItem=source=>{
  const original=object(source.source)?source.source:source;
  const evidence=Array.isArray(source.actualEvidence)?source.actualEvidence.filter(item=>object(item)
    &&(item.evidence?.sourceProviderId===source.provider_id&&item.evidence?.sourceSha256===source.sha256
      ||item.evidence?.basis==='pinned-DP-saved-configuration-and-actual-frame-map'&&pinnedOriginal(source)
        &&item.evidence.sourceProviderId===undefined&&item.evidence.sourceSha256===undefined)):[];
  const counts=[...new Set(evidence.map(item=>item.actualSavedRunCount).filter(value=>Number.isSafeInteger(value)&&value>=0))];
  const plans=evidence.filter(item=>object(item.settings));
  const tuples=new Set(plans.map(item=>JSON.stringify(['baseFrames','stepFrames','endFrames','runs'].map(field=>item.settings[field]))));
  const plan=tuples.size===1?plans[0].settings:null;
  const configuration={...source.scientificContext?.recordedConfiguration,...original.recorded_configuration};
  if(configuration.base_frames==null&&Number.isSafeInteger(plan?.baseFrames))configuration.base_frames=plan.baseFrames;
  if(configuration.frame_step==null&&Number.isSafeInteger(plan?.stepFrames))configuration.frame_step=plan.stepFrames;
  return {...clone(original),recorded_configuration:clone(configuration),
    ...(original.actual_saved_run_count==null&&counts.length===1?{actual_saved_run_count:counts[0]}:{})};
};
const replacementChildren=(value,owner)=>{
  if(value===undefined)return null;
  if(!object(value)||value.schema!=='pipeline-family-reconciliation/v1'||value.state!=='reference-only'
    ||Object.hasOwn(value,'replacementPipeline')||!object(value.replacementFamilyChildren)
    ||Object.keys(value.replacementFamilyChildren).length<1||Object.keys(value.replacementFamilyChildren).length>128){
    throw new Error('Versioned reference-only family reconciliation required.');
  }
  const identities=new Set(),providers=new Set();
  for(const [identity,target] of Object.entries(value.replacementFamilyChildren)){
    if(!object(target)||!FAMILY_KEYS.includes(target.family)||![target.family,target.family+'-S'].includes(target.variant)
      ||typeof target.key!=='string'||!/^[1-9]\d{3,63}$/.test(target.key)
      ||identity!==`${target.family}/${target.variant}/${target.key}`
      ||target.repository!==`${owner}/quantum-family-${target.family.toLowerCase()}`
      ||!commit(target.commit)||target.path!==`${target.variant}/${target.key}/PIPELINE.md`
      ||!hash(target.sha256)||!positive(target.bytes)||target.bytes>4*1024*1024
      ||Object.hasOwn(target,'replacementPipeline')||!Array.isArray(target.members)||!target.members.length||target.members.length>2048){
      throw new Error('Exact pinned family child replacement required.');
    }
    for(const member of target.members){
      if(!object(member)||typeof member.id!=='string'||!member.id.length||member.id.length>512
        ||/[\u0000-\u001f\u007f]/.test(member.id)||!hash(member.sha256)||!positive(member.bytes)){
        throw new Error('Exact original provider, hash and length required.');
      }
      const binding=JSON.stringify([member.id,member.sha256,member.bytes]);
      if(identities.has(binding)||providers.has(member.id))throw new Error('Ambiguous source collection membership.');
      identities.add(binding);providers.add(member.id);
    }
  }
  return clone(value.replacementFamilyChildren);
};
const settingsMetadata=(family,variant,settings,value={})=>({
  ...metadata(family,value),settings:clone(settings),baseFrames:settings.baseFrames,
  stepFrames:settings.stepFrames,endFrames:settings.endFrames,runs:Number(settings.runs),
  spectrum:variant===family+'-S',spectrumBasis:'Registered family variant, not physical level completion.'
});

export function familyTableRows(validatedCatalog){
  const catalog=validateFamilyCatalog(validatedCatalog);
  return Object.entries(catalog.families).sort(([first],[second])=>FAMILY_KEYS.indexOf(first)-FAMILY_KEYS.indexOf(second)).map(([family,reference])=>({
    ...row(`family:${family}`,'family',pipelineFamilyLabel(family),family,null,null,null,reference,metadata(family)),
    metadataCounts:clone(reference.summary??{}),
    catalogRef:{repository:catalog.repository,commit:catalog.commit,path:'FAMILIES.md'}
  }));
}

export function familyChildRows(validatedFamilyDetail){
  const detail=validatedFamilyDetail,family=detail?.family;
  validateFamilyDetail(detail,family,detail?.reference);
  return Object.entries(detail.record.variants).flatMap(([variant,entry])=>
    Object.entries(entry.pipelines).map(([key,child])=>{
      const reference={...clone(child),repository:detail.reference.repository,commit:detail.reference.commit};
      if(child.path!==`${variant}/${key}/PIPELINE.md`
        ||child.repository!==undefined&&child.repository!==reference.repository
        ||child.commit!==undefined&&child.commit!==reference.commit)throw new Error('Family child ancestry or path changed.');
      const [base,step,end,runs]=frameRunTuple(child.settings);
      return {...row(childId(family,variant,key),'family-child',
        `${pipelineFamilyLabel(family)}${variant===family+'-S'?' S':''} · ${base}/${step}/${end} · ${runs} runs`,family,variant,key,child.settings,
        reference,settingsMetadata(family,variant,child.settings,child.tableMetadata)),
        metadataCounts:Object.fromEntries(['sourceCount','preparedReferenceCount'].filter(field=>child[field]!==undefined).map(field=>[field,child[field]]))};
    }));
}

export function familyChildMetadata(validatedChildDetail,{projectEvaluatorSettings}={}){
  const detail=validatedChildDetail,family=detail?.family,variant=detail?.variant,key=detail?.key;
  validateFamilyPipeline(detail,family,variant,key,detail?.reference);
  if(detail.reference.path!==`${variant}/${key}/PIPELINE.md`)throw new Error('Family child path changed.');
  const record=clone(detail.record),reference=clone(detail.reference);
  const sourceRows=record.sources.map((source,index)=>{
    if(!object(source))throw new Error('Source metadata object required.');
    const original=object(source.source)?source.source:source;
    const declaredKind=source.kind??original.kind??source.source_kind??null;
    const pinnedEvaluator=declaredKind===null&&/^\/evaluators\/(?:0|[1-9]\d*)$/.test(source.pointer??'')
      &&pinnedOriginal(source);
    const sourceKind=declaredKind??(pinnedEvaluator?'evaluator':null),isEvaluator=sourceKind==='evaluator';
    const documentSource=sourceKind==='historical-master-selection';
    for(const field of ['provider_id','sha256','bytes']){
      if(source[field]!==undefined&&original[field]!==undefined&&source[field]!==original[field])throw new Error('Retained source identity changed.');
    }
    const retainedContext=!documentSource&&(isEvaluator||object(source.scientificContext)||Array.isArray(source.actualEvidence));
    if(retainedContext&&typeof projectEvaluatorSettings!=='function')throw new Error('Existing evaluator settings projector required.');
    const projected=retainedContext?projectEvaluatorSettings(retainedEvaluatorItem(source),null,family,null):{};
    if(!object(projected)||typeof projected.then==='function')throw new Error('Synchronous evaluator metadata projection required.');
    const name=source.filename??original.filename??source.originalRef?.original_filename
      ??source.id??source.provider_id??`Source reference ${index+1}`;
    const sourceReference={...clone(reference),pointer:`/sources/${index}`};
    return {...row(`family-source:${family}:${variant}:${key}:${reference.sha256}:${index}`,
      'family-source',name,family,variant,key,source.settings??original.recorded_configuration??null,
      sourceReference,metadata(family,{...original.tableMetadata,...projected})),
      mimeType:isEvaluator?'application/octet-stream':source.sourceRef?.mime_type??'application/json',
      artifactKind:isEvaluator?'evaluator':documentSource?'source-document':'source-reference',sourceKind,isEvaluator,
      sourceKindBasis:pinnedEvaluator?'Pinned original evaluator member pointer.':'Explicit retained source kind; unrecorded stays unknown.',
      allocator:projected.allocator??null,scale:projected.scale??null,baseCapacity:projected.baseCapacity??null,
      actualSavedRunCount:projected.runs??null,environment:original.recorded_configuration?.env_id??null,
      threats:clone(original.threats??[]),models:clone(original.models??source.scientificContext?.recordedConfiguration?.models??[]),
      declaredSelection:clone(source.selection??null),
      sourceRecord:clone(source),sourceIdentity:{
        providerId:source.provider_id??source.providerId??null,
        sha256:source.sha256??null,bytes:source.bytes??null,contextId:source.contextId??null},
      sha256Checksum:source.sha256??null,size:source.bytes??null,
      path:original.path??original.original_dated_path??source.originalDatedPath??source.originalRef?.path??source.sourceRef?.path??null};
  });
  return {...record,reference,tableMetadata:settingsMetadata(family,variant,record.settings,record.tableMetadata),
    sourceRows,readOnly:true,executionEnabled:false};
}

export function sourceCollectionRows(numberedCatalog){
  if(!object(numberedCatalog)||numberedCatalog.schema!=='git-crisp-catalog/v1'
    ||!Array.isArray(numberedCatalog.pipelines)||!/^[-A-Za-z0-9_.]+\/[-A-Za-z0-9_.]+$/.test(numberedCatalog.repository??'')
    ||!commit(numberedCatalog.commit))throw new Error('Pinned numbered catalog required.');
  const seen=new Set();
  return numberedCatalog.pipelines.filter(entry=>[1,30].includes(entry.pipelineId)).map(entry=>{
    const number=entry.pipelineId,descriptor=entry.record;
    if(seen.has(number)||!object(descriptor)||descriptor.path!==`Pipeline_${number}/PIPELINE.md`
      ||!/^[a-f0-9]{64}$/.test(descriptor.sha256??'')||!Number.isSafeInteger(descriptor.bytes)||descriptor.bytes<=0){
      throw new Error('Unique pinned source collection record required.');
    }
    seen.add(number);
    const replacements=replacementChildren(entry.status?.family_reconciliation,numberedCatalog.repository.split('/')[0]);
    const reference={...clone(descriptor),repository:numberedCatalog.repository,commit:numberedCatalog.commit};
    return {...row(`source-collection:${number}`,'source-collection',`Source collection ${number}`,
      null,null,null,entry.settings??null,reference,metadata(null)),
      referenceOnly:true,legacyPipelineId:number,originalRecord:clone(entry),
      replacementFamilyChildren:replacements??{},
      replacementStatus:replacements===null?'not-recorded':'recorded'};
  });
}
