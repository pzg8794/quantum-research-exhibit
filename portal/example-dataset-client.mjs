// RESTORE68: one local EXAMPLE dataset, projected into the retained native
// model contracts. This client performs no fetch, inventory, preparation or write.
import {exampleProjections} from './example-dataset-data.mjs';
import {preparedValueSha256,preparedManifestBody,PREPARED_MANIFEST_SCHEMA,PREPARED_CANONICALIZATION} from './prepared-data-client.mjs';

export const EXAMPLE_DATASET_ID = 'example:r13-restored-charts';
export const EXAMPLE_REVISION = 'restore76-example-v1';
export const EXAMPLE_NOTICE = 'EXAMPLE ONLY · Small retained chart inputs for demonstration. No real pipeline or scientific result is represented.';
export const EXAMPLE_PURPOSES = Object.freeze(['routing','routing-overview','routing-catalog','routing-learning','routing-interactions','service-access','routing-spectrum','kernel-readiness']);
const clone = value => structuredClone(value);
const unique = values => [...new Set(values)];
const abort = signal => { if(signal?.aborted)throw new DOMException('Example dataset request aborted.','AbortError'); };
const clean = object => Object.fromEntries(Object.entries(object).filter(([,value])=>value!==undefined));
const reference = family => ({id:`example:retained-r13:${family}`,version:EXAMPLE_REVISION,pointer:'/'});
const sourceRecord = (family,record) => ({...record,sourceRefs:[reference(family)]});
const axes = {frames:'horizon',allocator:'allocator',base_frames:'baseFrames',frame_step:'frameStep',runs:'scheduleSize',cap_type:'replay',env_type:'environment',block:'block',experiment:'run'};
const records = {};
const endpointRecords = (bundle,family='routing') => Object.entries(bundle.collections).flatMap(([id,c])=>c.contexts.map(context=>sourceRecord(family,{
  id:`endpoint:${id}:${context.id}`,population:`endpoint:${id}`,label:c.label,kind:'endpoint',collectionId:id,contextId:context.id,
  dimensions:clean({...Object.fromEntries(Object.entries(context.held).flatMap(([field,value])=>axes[field]?[[axes[field],value]]:[])),
    topology:c.source_facts?.topology,networkScale:c.source_facts?.networkScale,threat:c.expected_threats,policy:c.policies,
    ...(context.scales?.length?{capacity:context.scales}:{})})
})));
records.routing = endpointRecords(exampleProjections.routing);
records.interactionRouting = endpointRecords(exampleProjections.interactionRouting,'interactionRouting');
const temporal = exampleProjections.temporal,tc = temporal.context;
records.temporal = unique(temporal.observations.map(row=>row.block)).map(block=>sourceRecord('temporal',{
  id:`temporal:example-temporal:${block}`,population:'temporal:example-temporal',label:'EXAMPLE · Temporal windows',kind:'temporal',temporalId:'example-temporal',
  dimensions:clean({topology:tc.source_facts?.topology,networkScale:JSON.stringify([tc.nodes??null,tc.routes??null]),allocator:tc.allocator,replay:tc.replay,capacity:tc.multiplier,horizon:tc.horizon,block,environment:tc.environment??tc.env_type,
    threat:temporal.threats.map(threat=>threat.id),policy:temporal.policies.filter(policy=>policy.role!=='reference').map(policy=>policy.id)})
}));
records.fairness = exampleProjections.fairness.runs.map(run=>sourceRecord('service',{
  id:`service:${run.id}`,population:`service:${run.id}`,label:run.label,dimensions:{tier:run.foundation,catalog:run.id},kind:'service',catalogId:run.id
}));
records.kernel = [sourceRecord('kernel',{id:'kernel:source',population:'kernel:source',label:'EXAMPLE · Quantum kernel',dimensions:{},kind:'kernel',readiness:true})];
records.spectrum = exampleProjections.spectrum.reports.flatMap(report=>report.expected_contexts.map((context,index)=>sourceRecord('spectrum',{
  id:`reward:${report.id}:${index}`,population:`reward:${report.id}`,label:'EXAMPLE · Model / reward spectrum',kind:'reward',reportId:report.id,canonical:report.canonical,
  dimensions:{tier:report.tier,replay:report.replay,capacity:report.capacity_scale,allocator:context.allocator,horizon:context.horizon_frames,run:context.experiment_id,threat:report.expected_threats,policy:report.expected_models}
})));
records.registry = exampleProjections.registry.profiles.flatMap(profile=>profile.cells.map((id,index)=>sourceRecord('catalog',{
  id:`catalog:${id}`,population:`catalog:${id}`,label:'EXAMPLE · Evaluator catalog',kind:'catalog',cellId:id,
  dimensions:clean({tier:profile.tier,replay:profile.replay,capacity:profile.capacity_scales[index],allocator:profile.allocator??exampleProjections.registry.campaign.allocator,environment:profile.environment??exampleProjections.registry.campaign.environment,networkScale:JSON.stringify([profile.nodes??null,profile.routes??null])})
})));
const purposeKeys = {
  routing:['routing'],'routing-overview':['routing','registry','historical','feeds'],'routing-catalog':['routing','registry','historical','feeds'],
  'routing-learning':['routing','temporal'],'routing-interactions':['interactionRouting','temporal'],'service-access':['fairness','slots','legacy'],
  'routing-spectrum':['spectrum'],'kernel-readiness':['kernel']
};
const memberRecords = key => key==='slots' ? records.fairness.filter(record=>exampleProjections.slots.runs.some(run=>run.id===record.catalogId)) : records[key==='historical'?'registry':key]??[];
const initialSelections = {
  'quantum-response':{population:'endpoint:replay'},'quantum-patterns':{population:'endpoint:replay'},'quantum-medium':{population:'endpoint:medium'},
  learning:{population:'temporal:example-temporal'},interactions:{population:'endpoint:replay'},
  service:{population:'__all__',catalog:'__all__',tier:'MEDIUM'},'fairness-access':{population:'__all__',catalog:'__all__'},
  spectrum:{population:'__all__',tier:'LOW'},'kernel-response':{population:'kernel:source'},
  'quantum-explorer':{population:'catalog:example-cell'}
};

export class ExampleDatasetClient {
  constructor(){this.metadataCache=new Map();}
  async metadata(purpose,{signal}={}) {
    abort(signal);
    if(!EXAMPLE_PURPOSES.includes(purpose))throw new RangeError(`Unknown example purpose: ${purpose}`);
    if(!this.metadataCache.has(purpose))this.metadataCache.set(purpose,this.buildMetadata(purpose));
    const metadata=await this.metadataCache.get(purpose);abort(signal);return clone(metadata);
  }
  async buildMetadata(purpose) {
    const keys=purposeKeys[purpose],experiments=[...new Map(keys.flatMap(memberRecords).map(record=>[record.id,record])).values()];
    const dimensions={population:unique(experiments.map(record=>record.population))};
    for(const record of experiments)for(const [axis,raw]of Object.entries(record.dimensions))dimensions[axis]=unique([...(dimensions[axis]??[]),...(Array.isArray(raw)?raw:[raw])]);
    const metadata={purpose,datasetId:EXAMPLE_DATASET_ID,revision:EXAMPLE_REVISION,label:'EXAMPLE · Restored scientific charts',schema:'dashboard-prepared-view/v1',sourceSchema:'example-r13-native-projections/v1',
      classification:'example',synthetic:true,publicationStatus:'synthetic',notice:EXAMPLE_NOTICE,publicationRef:{id:EXAMPLE_DATASET_ID,version:EXAMPLE_REVISION},
      dimensions,experiments:clone(experiments),viewBindings:Object.fromEntries(keys.map(key=>[key==='interactionRouting'?'routing':key,key])),
      initialSelections:clone(initialSelections),capabilities:{exampleOnly:true,nativeScientificViews:true,operationalActivities:false},
      metricContracts:{authority:'Retained R13 model and renderer implementations; EXAMPLE demonstration only',boundary:EXAMPLE_NOTICE},
      coverage:{recordCount:experiments.length},sourceRefs:unique(keys).map(reference),recordBindings:{},projections:{}};
    for(const record of experiments)metadata.recordBindings[record.id]=await preparedValueSha256(record);
    for(const key of keys){
      const payload=exampleProjections[key],schemaField=payload.schema!==undefined?'schema':payload.schema_version!==undefined?'schema_version':payload.schemaVersion!==undefined?'schemaVersion':null;
      metadata.projections[key]={schema:schemaField?payload[schemaField]:'retained-legacy-registry/v1',sha256:await preparedValueSha256(payload),recordIds:memberRecords(key).map(record=>record.id),
        ...(schemaField&&schemaField!=='schema'?{schemaField}:{}),...(key==='fairness'?{sourceSha256:exampleProjections.slots.source.feed_sha256}:{})};
    }
    metadata.preparedManifest={schema:PREPARED_MANIFEST_SCHEMA,id:EXAMPLE_DATASET_ID,revision:EXAMPLE_REVISION,canonicalization:PREPARED_CANONICALIZATION,sha256:await preparedValueSha256(preparedManifestBody(metadata))};
    return metadata;
  }
  async catalog({purpose,signal}={}) {
    const metadata=await this.metadata(purpose??'routing',{signal});
    return {schema:'prepared-dataset-catalog/v1',datasets:[{datasetId:EXAMPLE_DATASET_ID,revision:EXAMPLE_REVISION,label:metadata.label,purposes:purpose?[purpose]:[...EXAMPLE_PURPOSES],classification:'example',synthetic:true,notice:EXAMPLE_NOTICE,publicationRef:clone(metadata.publicationRef),coverage:clone(metadata.coverage)}]};
  }
  async open(purpose,{datasetId=EXAMPLE_DATASET_ID,revision=EXAMPLE_REVISION,signal}={}) {
    if(datasetId!==EXAMPLE_DATASET_ID||revision!==EXAMPLE_REVISION)throw new RangeError('Unknown EXAMPLE dataset identity or revision.');
    const metadata=await this.metadata(purpose,{signal}),keys=new Set(purposeKeys[purpose]);
    return {metadata,async *records({signal:recordSignal}={}) {for(const record of metadata.experiments){abort(signal);abort(recordSignal);yield clone(record);}},
      async projection(key,{signal:projectionSignal}={}){abort(signal);abort(projectionSignal);if(!keys.has(key))throw new RangeError('Projection is outside this EXAMPLE purpose.');return clone(exampleProjections[key]);}};
  }
}
