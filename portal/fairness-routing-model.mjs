import {QuantumRoutingModel} from './quantum-routing-model.mjs';
import {createProjectObject,validateProjectObject,assertProjectDataset} from './project-object-contract.mjs';
import {AnalysisSettings} from './analysis-runtime.mjs';
import {ExperimentFilter} from './experiment-filter.mjs';
import {SourceModel} from './source-model.mjs';
import {ScientificModel} from './scientific-model.mjs';
import {FairnessModel} from './fairness-model.mjs';
import {ServiceAnalysisModel} from './service-analysis-model.mjs';
import {SpectrumFairnessModel} from './spectrum-fairness-model.mjs';
import {isEndpointLearningView} from './prepared-analysis-dataset.mjs';
import {QuantumFairnessCalculator,QuantumServiceAnalysis,QuantumEndpointScientific} from './quantum-fairness-calculator.mjs';

const definitions={
  learning:{purpose:'routing-learning',kind:'learning',view:'learning'},
  interactions:{purpose:'routing-interactions',kind:'interactions',view:'interactions'},
  service:{purpose:'service-access',kind:'service',view:'service'},
  'fairness-access':{purpose:'service-access',kind:'fairness',view:'access'},
  spectrum:{purpose:'routing-spectrum',kind:'spectrum',view:'spectrum'}
};
const clone=value=>structuredClone(value);
const projectId='quantum_fairness_routing';
const legacyExcludedDerivedCaches=['dataset','analysisStates.*.workspace','panelCache','derivedPanelCache','nativePanels','nativePanelSignature'];
const excludedDerivedCaches=[...legacyExcludedDerivedCaches,'settings.metadata','settings.filter.records',
  'workspace.source-projections','workspace.derivedIndexes','workspace.sources','workspace.replaySummarySources','workspace.temporalCache'];
const workspaceLogicalFields={
  m:['view','applied','draft','_role','_sourceDraft','_replayRole','_contextDraft','_appliedContext','_remember',
    'contextAdjustments','contextAdjustmentNotice','reference','contrast','mediumReference','mediumPolicy','fingerprintPolicy',
    'focus','threatScope','capacityScope','fingerprintThreat','gapPolicyScope','mediumThreatScope','mediumThreat','coordinate','responseFrame'],
  scientific:['state','draft','activeTemporalId','temporalPipelineDraft'],
  'scientific.fairness':['state','draft','pending','displayIds','comparisonIds'],
  fairness:['state','draft','pending','displayIds','comparisonIds'],
  'fairness.catalogAnalytics':['state','draft'],
  serviceAnalysis:['state','draft','pending','chartView'],
  'serviceAnalysis.analytics':['state','draft'],
  spectrum:['state','draft','presentation','adjustments']
};
const canonical=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?
  Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
const checkSignal=signal=>{if(signal?.aborted)throw new DOMException('Project restoration aborted.','AbortError');};
const pageKeyValid=key=>typeof key==='string'&&Object.hasOwn(definitions,key);
const credentialKey=key=>/^(?:credentials?|password|authorization|accessToken|refreshToken)$/iu.test(key);

function ownData(value){
  const keys=Reflect.ownKeys(value),descriptors=Object.getOwnPropertyDescriptors(value);
  for(const key of keys){
    const descriptor=descriptors[key];
    if(typeof key!=='string'||!Object.hasOwn(descriptor,'value')
      ||(!descriptor.enumerable&&!(Array.isArray(value)&&key==='length')))
      throw new TypeError('Fairness state cannot contain symbols, accessors or hidden properties.');
  }
  if(Array.isArray(value)&&(keys.length!==value.length+1||keys.some(key=>key!=='length'&&!/^(?:0|[1-9][0-9]*)$/u.test(key))))
    throw new TypeError('Fairness arrays must be dense and cannot have extended properties.');
  return descriptors;
}

function encodeLogical(value,ancestors=new Set()){
  if(value===undefined)return {$fairnessValue:'undefined'};
  if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number'&&Number.isFinite(value))return value;
  if(typeof value!=='object'||ancestors.has(value)||ancestors.size>48)throw new TypeError('Invalid, cyclic or excessively nested Fairness logical state.');
  const descriptors=ownData(value),prototype=Object.getPrototypeOf(value);
  ancestors.add(value);
  let encoded;
  if(prototype===Map.prototype){
    encoded={$fairnessValue:'Map',entries:[...Map.prototype.entries.call(value)].map(([key,item])=>{
      if(key!==null&&!['string','number','boolean'].includes(typeof key)||typeof key==='string'&&credentialKey(key))
        throw new TypeError('Fairness Map keys must be non-credential JSON scalars.');
      return [encodeLogical(key,ancestors),encodeLogical(item,ancestors)];
    })};
  }else if(prototype===Set.prototype)encoded={$fairnessValue:'Set',values:[...Set.prototype.values.call(value)].map(item=>encodeLogical(item,ancestors))};
  else if(Array.isArray(value))encoded=Array.from({length:value.length},(_,index)=>encodeLogical(descriptors[index].value,ancestors));
  else{
    if(![Object.prototype,null].includes(prototype)||Object.hasOwn(descriptors,'$fairnessValue'))
      throw new TypeError('Live instances and reserved Fairness tags cannot enter logical state.');
    encoded=Object.fromEntries(Object.entries(descriptors).map(([key,descriptor])=>{
      if(credentialKey(key))throw new TypeError('Credentials cannot enter Fairness state.');
      return [key,encodeLogical(descriptor.value,ancestors)];
    }));
  }
  ancestors.delete(value);return encoded;
}

function decodeLogical(value){
  if(value===null||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(decodeLogical);
  if(Object.hasOwn(value,'$fairnessValue')){
    if(value.$fairnessValue==='undefined'&&Object.keys(value).length===1)return undefined;
    if(value.$fairnessValue==='Map'&&Object.keys(value).length===2&&Array.isArray(value.entries)){
      const result=new Map();
      for(const entry of value.entries){
        if(!Array.isArray(entry)||entry.length!==2||entry[0]!==null&&!['string','number','boolean'].includes(typeof entry[0])
          ||typeof entry[0]==='string'&&credentialKey(entry[0])||result.has(entry[0]))throw new TypeError('Invalid Fairness Map encoding.');
        result.set(entry[0],decodeLogical(entry[1]));
      }
      return result;
    }
    if(value.$fairnessValue==='Set'&&Object.keys(value).length===2&&Array.isArray(value.values))return new Set(value.values.map(decodeLogical));
    throw new TypeError('Invalid Fairness logical-state tag.');
  }
  return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,decodeLogical(item)]));
}

function settingsState(settings,ancestors=new Set()){
  if(settings===null)return null;
  if(!(settings instanceof AnalysisSettings)||ancestors.has(settings)||ancestors.size>16)
    throw new TypeError('Independent trusted AnalysisSettings are required.');
  const descriptors=ownData(settings),filter=descriptors.filter?.value;
  if(!(filter instanceof ExperimentFilter))throw new TypeError('Trusted filter state is required.');
  const filterDescriptors=ownData(filter);
  ancestors.add(settings);
  const properties=Object.fromEntries(Object.entries(descriptors).filter(([key])=>!['projectKey','analysisKey','filter','metadata','sourceSettings'].includes(key))
    .map(([key,descriptor])=>[key,descriptor.value]));
  const filterProperties=Object.fromEntries(Object.entries(filterDescriptors).filter(([key])=>!['records','applied','draft','revision'].includes(key))
    .map(([key,descriptor])=>[key,descriptor.value]));
  const applied=encodeLogical(filterDescriptors.applied?.value),draft=encodeLogical(filterDescriptors.draft?.value);
  const snapshot={projectKey:descriptors.projectKey?.value,analysisKey:descriptors.analysisKey?.value,
    applied,draft,revision:filterDescriptors.revision?.value,pending:canonical(applied)!==canonical(draft)};
  const saved={snapshot,properties:encodeLogical(properties),filterProperties:encodeLogical(filterProperties)};
  if(Object.hasOwn(descriptors,'sourceSettings'))saved.sourceSettings=descriptors.sourceSettings.value==null?
    encodeLogical(descriptors.sourceSettings.value):settingsState(descriptors.sourceSettings.value,ancestors);
  ancestors.delete(settings);return saved;
}

function mutableOwners(settings,owners=new Set()){
  if(settings===null||typeof settings!=='object'||owners.has(settings))return owners;
  owners.add(settings);
  const descriptors=ownData(settings);
  if(Object.getPrototypeOf(settings)===Map.prototype){
    for(const [key,value] of Map.prototype.entries.call(settings)){mutableOwners(key,owners);mutableOwners(value,owners);}
  }else if(Object.getPrototypeOf(settings)===Set.prototype){for(const value of Set.prototype.values.call(settings))mutableOwners(value,owners);}
  else for(const [key,descriptor] of Object.entries(descriptors)){
    if(settings instanceof AnalysisSettings&&key==='metadata'||settings instanceof ExperimentFilter&&key==='records')continue;
    mutableOwners(descriptor.value,owners);
  }
  return owners;
}

function putLogical(target,key,value){
  if(['__proto__','prototype','constructor'].includes(key))throw new TypeError('Reserved Fairness logical-state property.');
  let prototype=Object.getPrototypeOf(target);
  while(prototype&&prototype!==Object.prototype){
    if(Object.hasOwn(prototype,key))throw new TypeError('Logical state cannot replace trusted methods or accessors.');
    prototype=Object.getPrototypeOf(prototype);
  }
  Object.defineProperty(target,key,{value,writable:true,enumerable:true,configurable:true});
}

function restoreSettings(saved,{pageKey,metadata,settingsFactory,signal,owners},nested=false){
  if(saved===null)return null;
  const snapshot=clone(saved.snapshot);
  const settings=nested?new AnalysisSettings({projectKey:snapshot.projectKey,analysisKey:snapshot.analysisKey,metadata,initial:snapshot.applied}):
    settingsFactory?.({pageKey,snapshot});
  checkSignal(signal);
  if(!(settings instanceof AnalysisSettings))throw new TypeError('A synchronous factory must return trusted AnalysisSettings.');
  settingsState(settings);
  const descriptors=ownData(settings);
  if(descriptors.projectKey.value!==snapshot.projectKey||descriptors.analysisKey.value!==snapshot.analysisKey)
    throw new TypeError('A synchronous factory must return matching trusted AnalysisSettings.');
  const claimed=mutableOwners(settings);
  if([...claimed].some(owner=>owners.has(owner)))throw new TypeError('Fairness pages cannot share mutable settings or active source ownership.');
  for(const owner of claimed)owners.add(owner);
  putLogical(settings.filter,'applied',Object.freeze(clone(snapshot.applied)));
  putLogical(settings.filter,'draft',clone(snapshot.draft));putLogical(settings.filter,'revision',snapshot.revision);
  for(const [key,value] of Object.entries(decodeLogical(saved.properties)))putLogical(settings,key,value);
  for(const [key,value] of Object.entries(decodeLogical(saved.filterProperties)))putLogical(settings.filter,key,value);
  if(Object.hasOwn(saved,'sourceSettings'))putLogical(settings,'sourceSettings',saved.sourceSettings?.snapshot?
    restoreSettings(saved.sourceSettings,{pageKey,metadata,signal,owners},true):decodeLogical(saved.sourceSettings));
  for(const owner of mutableOwners(settings))owners.add(owner);
  return settings;
}

function validateSettingsState(saved,depth=0){
  if(saved===null)return;
  if(depth>16||!saved||typeof saved!=='object'||Array.isArray(saved)
    ||Object.keys(saved).some(key=>!['snapshot','properties','filterProperties','sourceSettings'].includes(key))
    ||!saved.snapshot||!saved.properties||!saved.filterProperties)
    throw new TypeError('Invalid recursive Fairness settings state.');
  const snapshot=saved.snapshot;
  if(typeof snapshot.projectKey!=='string'||typeof snapshot.analysisKey!=='string'
    ||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)
    throw new TypeError('Invalid Fairness settings identity or revision.');
  const filter=new ExperimentFilter({initial:snapshot.applied});
  if(canonical(filter.snapshot().applied)!==canonical(snapshot.applied)
    ||canonical(new ExperimentFilter({initial:snapshot.draft}).snapshot().applied)!==canonical(snapshot.draft)
    ||snapshot.pending!==(canonical(snapshot.applied)!==canonical(snapshot.draft)))
    throw new TypeError('Fairness filter snapshots must be complete and canonical.');
  for(const [field,excluded] of [['properties',['projectKey','analysisKey','metadata','filter','sourceSettings']],
    ['filterProperties',['records','applied','draft','revision']]]){
    const properties=decodeLogical(saved[field]);
    if(!properties||typeof properties!=='object'||Array.isArray(properties)||properties instanceof Map||properties instanceof Set
      ||Object.keys(properties).some(key=>excluded.includes(key)))throw new TypeError('Invalid Fairness settings extension fields.');
  }
  if(Object.hasOwn(saved,'sourceSettings')){
    if(saved.sourceSettings?.snapshot)validateSettingsState(saved.sourceSettings,depth+1);
    else if(decodeLogical(saved.sourceSettings)!=null)throw new TypeError('Nested source settings must be trusted settings state or unset.');
  }
}

function workspacePort(workspace,path){
  let port=workspace;
  for(const key of path.split('.')){
    if(port===null||typeof port!=='object')return null;
    port=ownData(port)[key]?.value??null;
  }
  return port;
}

function workspaceState(workspace){
  if(workspace===null)return null;
  const controls={};
  for(const [path,fields] of Object.entries(workspaceLogicalFields)){
    const port=workspacePort(workspace,path);if(port===null)continue;
    const descriptors=ownData(port);
    controls[path]=encodeLogical(Object.fromEntries(fields.filter(key=>Object.hasOwn(descriptors,key)).map(key=>[key,descriptors[key].value])));
  }
  return controls;
}

function restoreWorkspace(workspace,controls){
  for(const [path,encoded] of Object.entries(controls??{})){
    if(!Object.hasOwn(workspaceLogicalFields,path))throw new TypeError('Unknown Fairness workspace control port.');
    const port=workspacePort(workspace,path),values=decodeLogical(encoded);
    if(!port)throw new TypeError('Saved Fairness control port is absent from the immutable input.');
    for(const [key,value] of Object.entries(values)){
      if(!workspaceLogicalFields[path].includes(key))throw new TypeError('Unknown Fairness logical control.');
      putLogical(port,key,value);
    }
  }
}

function validateFairnessProject(document){
  validateProjectObject(document,{projectId,modelType:'FairnessRoutingModel'});
  const state=document.state.fairness;
  if(document.codeRef.repository!=='pzg8794/research-command-center'||document.codeRef.module!=='portal/app/fairness-routing-model.mjs'
    ||Object.keys(document.pages).length!==Object.keys(definitions).length
    ||Object.entries(definitions).some(([key,definition])=>document.pages[key]?.purpose!==definition.purpose
      ||(document.pages[key].kind!==undefined&&document.pages[key].kind!==definition.kind)
      ||(document.pages[key].view!==undefined&&document.pages[key].view!==definition.view))
    ||!state||Object.keys(state).sort().join(',')!=='analysisKey,analysisStates,excludedDerivedCaches,kind,presentation,snapshotOrigin,version,view'
    ||![1,2].includes(state.version)||!['constructor-defaults','model-snapshot'].includes(state.snapshotOrigin)
    ||!(state.analysisKey===null||pageKeyValid(state.analysisKey))
    ||![null,...Object.values(definitions).map(item=>item.kind)].includes(state.kind)
    ||![null,...Object.values(definitions).map(item=>item.view)].includes(state.view)
    ||!state.presentation||!['grouped','separate'].includes(state.presentation.replayGrouping)
    ||!['grouped','ungrouped'].includes(state.presentation.scaleGrouping)
    ||typeof state.presentation.appliedReplay!=='string'
    ||typeof state.presentation.visible?.T!=='boolean'||typeof state.presentation.visible?.Tb!=='boolean'
    ||!state.analysisStates||Array.isArray(state.analysisStates)
    ||canonical(state.excludedDerivedCaches)!==canonical(state.version===1?legacyExcludedDerivedCaches:excludedDerivedCaches))
    throw new TypeError('Invalid Fairness project pages or persistable state.');
  for(const [key,value] of Object.entries(state.analysisStates)){
    if(!pageKeyValid(key)||!value||Object.keys(value).sort().join(',')!==(state.version===1?'result,settings':'logicalSettings,result,settings,workspaceState')
      ||!Object.hasOwn(value,'settings')||!Object.hasOwn(value,'result')
      ||(value.settings!==null&&(typeof value.settings!=='object'||Array.isArray(value.settings))))
      throw new TypeError('Invalid Fairness analysis state.');
    if(state.version===2){
      decodeLogical(value.result);
      validateSettingsState(value.logicalSettings);
      if((value.logicalSettings===null)!==(value.settings===null))throw new TypeError('Fairness logical settings cannot be omitted.');
      if(value.logicalSettings!==null&&canonical(value.logicalSettings.snapshot)!==canonical(value.settings))throw new TypeError('Fairness settings snapshot mismatch.');
      if(value.settings!==null&&value.settings.analysisKey!==key)throw new TypeError('Fairness settings identity must match its page.');
      if(value.workspaceState!==null){
        if(!value.workspaceState||typeof value.workspaceState!=='object'||Array.isArray(value.workspaceState))throw new TypeError('Invalid Fairness control state.');
        for(const [path,encoded] of Object.entries(value.workspaceState)){
          const fields=decodeLogical(encoded);
          if(!Object.hasOwn(workspaceLogicalFields,path)||!fields||typeof fields!=='object'||Array.isArray(fields)
            ||Object.keys(fields).some(key=>!workspaceLogicalFields[path].includes(key)))throw new TypeError('Invalid Fairness logical control fields.');
        }
      }
    }
  }
  if(state.snapshotOrigin==='constructor-defaults'&&Object.keys(state.analysisStates).length)
    throw new TypeError('Constructor defaults cannot claim saved analysis states or results.');
  return document;
}

// Public Fairness Model. Retained domain models are calculation/renderer ports,
// instantiated independently for each tab over the same immutable dataset.
export class FairnessRoutingModel extends QuantumRoutingModel {
  #projectContext=null;
  #snapshotOrigin='model-snapshot';
  constructor({analysisKey,kind,view}={}){
    super({analysisKey});this.kind=kind;this.view=view;
  }
  toProjectJSON(context=this.#projectContext){
    ownData(this);
    if(!context)throw new TypeError('Fairness project provenance is required.');
    ownData(context);
    const analysisStates={};
    for(const [key,state] of this.analysisStates){
      if(!pageKeyValid(key))throw new TypeError('Unknown Fairness analysis state.');
      ownData(state);
      const logicalSettings=settingsState(state.settings);
      analysisStates[key]={settings:logicalSettings?.snapshot??null,logicalSettings,
        result:encodeLogical(state.result),workspaceState:workspaceState(state.workspace)};
    }
    const pages=context.pages??Object.fromEntries(Object.entries(definitions).map(([key,{purpose}])=>[key,
      {purpose,...this.getCapabilities().analyses[key]}]));
    const document=createProjectObject({projectId,pipelineId:context.pipelineId,codeRef:context.codeRef,
      preparedRef:context.preparedRef,availability:context.availability,pages,artifacts:context.artifacts??[],
      state:{fairness:{version:2,snapshotOrigin:context.snapshotOrigin??(Object.keys(analysisStates).length?'model-snapshot':this.#snapshotOrigin),
        analysisKey:this.analysisKey??null,kind:this.kind??null,view:this.view??null,
        presentation:encodeLogical(this.presentation),analysisStates,excludedDerivedCaches}}});
    validateFairnessProject(document);
    if(this.dataset)assertProjectDataset(document,this.dataset);
    return document;
  }
  static async fromProjectJSON(document,{preparedDataset,pageKey,settings,settingsFactory,signal}={}){
    validateFairnessProject(document);assertProjectDataset(document,preparedDataset);checkSignal(signal);
    if(pageKey!==undefined&&!pageKeyValid(pageKey))throw new TypeError('Unknown Fairness page.');
    if(pageKey!==undefined&&!document.pages[pageKey].available)throw new Error('Fairness page is unavailable.');
    if(settings!=null&&(pageKey===undefined||!(settings instanceof AnalysisSettings)))
      throw new TypeError('Active settings require a requested Fairness page and snapshot().');
    const saved=clone(document),state=saved.state.fairness,restored=new Map(),settingsOwners=settings==null?new Set():mutableOwners(settings);
    if(settings!=null){settingsState(settings);if(settings.analysisKey!==pageKey)throw new TypeError('Active Fairness settings must match the requested page.');}
    if(settings!=null&&!Object.hasOwn(state.analysisStates,pageKey))state.analysisStates[pageKey]={settings:null,result:null};
    for(const [key,entry] of Object.entries(state.analysisStates)){
      const active=key===pageKey&&settings!=null;
      let pageSettings=active?settings:null;
      if(!active&&entry.settings!==null){
        if(typeof settingsFactory!=='function')throw new TypeError('A trusted settingsFactory is required for saved settings.');
        pageSettings=restoreSettings(entry.logicalSettings??{snapshot:entry.settings,properties:{},filterProperties:{}},
          {pageKey:key,metadata:preparedDataset.getView(definitions[key].purpose).metadata,settingsFactory,signal,owners:settingsOwners});
      }
      restored.set(key,{settings:pageSettings,result:state.version===2?decodeLogical(entry.result):entry.result,workspace:null});
    }
    const model=new FairnessRoutingModel();
    await model.bindDataset(preparedDataset,{signal});checkSignal(signal);
    model.analysisKey=state.analysisKey;model.kind=state.kind??undefined;model.view=state.view??undefined;
    model.presentation=state.version===2?decodeLogical(state.presentation):state.presentation;model.analysisStates=restored;
    for(const key of restored.keys()){
      checkSignal(signal);
      const controls=state.analysisStates[key].workspaceState;
      if(controls!==undefined&&controls!==null)restoreWorkspace(model.workspaceFor(key,{settings:restored.get(key).settings}),controls);
    }
    if(pageKey!==undefined){
      model.analysisKey=pageKey;model.kind=definitions[pageKey].kind;model.view=definitions[pageKey].view;
      model.workspaceFor(pageKey);
    }
    model.#projectContext={pipelineId:saved.pipelineId,codeRef:saved.codeRef,preparedRef:saved.preparedRef,
      availability:saved.availability,pages:saved.pages,artifacts:saved.artifacts};
    model.#snapshotOrigin=state.snapshotOrigin;
    return model;
  }
  async bindDataset(dataset,{analysisKey=this.analysisKey,kind=this.kind,view=this.view,...options}={}){
    this.analysisKey=analysisKey;this.kind=kind;this.view=view;
    await super.bindDataset(dataset,options);
    if(this.analysisKey)this.workspaceFor(this.analysisKey,{settings:options.settings});
    return this;
  }
  getCapabilities(){
    const base=super.getCapabilities(),analyses={};
    for(const [key,{purpose,kind}] of Object.entries(definitions)){
      const input=this.dataset?.views[purpose],bindings=input?.metadata.viewBindings??{};
      const present=alias=>Boolean(bindings[alias]&&Object.hasOwn(input?.projections??{},bindings[alias]));
      const available=['learning','interactions'].includes(kind)&&input?.metadata.family==='quantum-routing'?present('fairness'):
        kind==='learning'?present('routing')&&(present('temporal')||(input?.metadata.temporalBindings?.length>0&&input.metadata.temporalBindings.every(item=>Object.hasOwn(input.projections,item.projection)))||isEndpointLearningView(input?.metadata)):
        kind==='interactions'?present('routing'):['service','fairness'].includes(kind)?present('fairness'):present('spectrum');
      analyses[key]={available,reason:available?'':'Required native prepared evidence is unavailable.'};
    }
    return {...base,analyses};
  }
  workspaceFor(key,{settings}={}){
    if(!this.dataset)throw new Error('Bind a prepared dataset before analysis.');
    const definition=definitions[key];
    if(!definition)throw new Error('Unknown Fairness analysis.');
    let state=this.analysisStates.get(key);
    if(!state){state={settings:settings??null,result:null,workspace:null};this.analysisStates.set(key,state);}
    else if(settings)state.settings=settings;
    if(state.workspace){if(state.workspace.serviceAnalysis?.family==='quantum-routing')state.workspace.serviceAnalysis.sourceSettings=state.settings?.sourceSettings??null;if(state.workspace.fairness?.family==='quantum-routing')state.workspace.fairness.sourceSettings=state.settings?.sourceSettings??null;return state.workspace;}
    const {purpose,kind,view}=definition,{metadata,records}=this.dataset.getView(purpose);
    const projection=(alias,required=true)=>{
      const payload=this.dataset.getProjection(purpose,alias,{required});
      return payload===null?null:clone(payload);
    };
    const w={m:null,scientific:null,fairness:null,kernel:null,spectrum:null,serviceAnalysis:null,catalog:null,activeAnalysis:()=>key};
    const endpointFairness=kind==='learning'&&isEndpointLearningView(metadata)&&this.dataset.views['service-access']?.metadata.family==='quantum-routing';
    if(['learning','interactions'].includes(kind)&&(metadata.family==='quantum-routing'||endpointFairness)){
      const canonicalInput=endpointFairness?this.dataset.getView('service-access'):{metadata,records};
      const payload=endpointFairness?clone(this.dataset.getProjection('service-access','fairness')):projection('fairness');
      const calculator=new QuantumFairnessCalculator(payload,canonicalInput);
      w.scientific=new QuantumEndpointScientific(calculator,{view:kind,routing:projection('routing',false)});
    }else if(['learning','interactions'].includes(kind)){
      w.m=new SourceModel(projection('routing'));w.m.view='response';
      const temporalBindings=metadata.temporalBindings;
      const endpointLearning=kind==='learning'&&isEndpointLearningView(metadata);
      const temporalPayloads=Array.isArray(temporalBindings)?temporalBindings.map(item=>clone(this.dataset.getProjection(purpose,item.projection))):[projection('temporal',kind==='learning'&&!endpointLearning)];
      w.scientific=new ScientificModel(w.m,temporalPayloads[0]);
      if(kind==='learning'&&w.scientific.q07Error&&!endpointLearning)throw new Error(w.scientific.q07Error);
      for(let i=0;i<temporalPayloads.length;i++){
        const payload=temporalPayloads[i];if(!payload)continue;
        const validated=new ScientificModel(w.m,payload);
        if(validated.q07Error)throw new Error(validated.q07Error);
        if(temporalBindings?.[i]&&validated.activeTemporalId!==temporalBindings[i].id)throw new Error('Prepared temporal population identity mismatch.');
        w.scientific.temporalCache.set(validated.activeTemporalId,payload);
      }
      w.scientific.state.view=view;
    }
    if(['fairness','service'].includes(kind)){
      const payload=projection('fairness');
      if(metadata.family==='quantum-routing'){
        w.fairness=new QuantumFairnessCalculator(payload,{metadata,records});
        w.fairness.sourceSettings=state.settings?.sourceSettings??null;
        if(kind==='service')w.serviceAnalysis=new QuantumServiceAnalysis(w.fairness,{sourceSettings:state.settings?.sourceSettings??null});
      }else{
      if(metadata.family!==undefined&&metadata.family!=='reservation-access')throw new Error('Unknown prepared Fairness measurement family.');
      w.fairness=new FairnessModel(payload,{legacy:projection('legacy',false)});
      if(w.fairness.error)throw new Error(w.fairness.error);
      w.fairness.feedSha256=metadata.projections[metadata.viewBindings.fairness]?.sourceSha256??null;
      if(kind==='service')w.serviceAnalysis=new ServiceAnalysisModel(w.fairness,projection('slots',false));
      }
    }
    if(kind==='spectrum'){
      w.spectrum=new SpectrumFairnessModel(projection('spectrum'));
      if(w.spectrum.error)throw new Error(w.spectrum.error);
    }
    state.workspace=w;return w;
  }
  get workspace(){return this.workspaceFor(this.analysisKey);}
  getLearningData(options){return this.workspaceFor('learning',options).scientific;}
  getPolicyData(options){return this.workspaceFor('interactions',options).scientific;}
  getServiceData(options){return this.workspaceFor('service',options).serviceAnalysis;}
  getCatalogData(options){return this.workspaceFor('fairness-access',options).fairness;}
  getSpectrumData(options){return this.workspaceFor('spectrum',options).spectrum;}
}
