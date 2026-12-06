import {PreparedAnalysisDataset} from './prepared-analysis-dataset.mjs';
import {SourceModel} from './source-model.mjs';
import {LocalWorkspaceModel} from './workspace-model.mjs';
import {PreparedRoutingCatalogModel} from './prepared-routing-catalog-model.mjs';
import {createRoutingGrouping} from './routing-grouping.mjs';
import {AnalysisSettings} from './analysis-runtime.mjs';
import {createProjectObject,validateProjectObject,assertProjectDataset} from './project-object-contract.mjs';

const routingViews={
  'quantum-response':'response','quantum-patterns':'patterns',
  'quantum-medium':'medium','quantum-overview':'overview','quantum-explorer':'explorer'
};
const clone=value=>structuredClone(value);
const excludedProjectFields=Object.freeze(['dataset','analysisStates[*].workspace','settings.metadata','settings.filter.records',
  'panelCache','derivedPanelCache','nativePanels','nativePanelSignature']);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exactKeys=(value,keys)=>record(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const checkProjectSignal=signal=>{if(signal?.aborted)throw new DOMException('Project reconstruction aborted.','AbortError');};

function routingDescriptors(value){
  const descriptors=Object.getOwnPropertyDescriptors(value);
  for(const key of Reflect.ownKeys(descriptors)){
    const descriptor=descriptors[key];
    if(!Object.hasOwn(descriptor,'value'))throw new TypeError('Routing state cannot contain accessors.');
    if(typeof key!=='string')throw new TypeError('Routing state cannot contain symbols.');
    if(!descriptor.enumerable&&!(Array.isArray(value)&&key==='length'))
      throw new TypeError('Routing state cannot contain properties omitted by JSON.');
  }
  return descriptors;
}

function routingArrayValues(value,descriptors){
  const length=descriptors.length.value,items=[];
  if(Object.getPrototypeOf(value)!==Array.prototype||Reflect.ownKeys(descriptors).length!==length+1)
    throw new TypeError('Routing arrays must be unextended dense JSON arrays.');
  for(let index=0;index<length;index++){
    if(!Object.hasOwn(descriptors,index))throw new TypeError('Routing arrays must be dense JSON arrays.');
    items.push(descriptors[index].value);
  }
  return items;
}

function projectValue(value,ancestors=new Set()){
  if(value===null||typeof value!=='object')return value;
  if(ancestors.has(value)||ancestors.size>64)throw new TypeError('Cyclic or excessively nested routing state is not persistable.');
  const descriptors=routingDescriptors(value);
  ancestors.add(value);
  let encoded=value;
  if(value instanceof Map){
    if(Reflect.ownKeys(descriptors).length)throw new TypeError('Routing Maps cannot contain extended properties.');
    const entries=[];
    for(const [key,item] of Map.prototype.entries.call(value)){
      if(key!==null&&!['string','number','boolean'].includes(typeof key))throw new TypeError('Persisted Map keys must be JSON scalars.');
      if(typeof key==='string'&&/^(?:credentials?|password|authorization|accessToken|refreshToken)$/iu.test(key))
        throw new TypeError('Credentials cannot enter a routing Map.');
      entries.push([key,projectValue(item,ancestors)]);
    }
    encoded={$routingMap:entries};
  }else if(Array.isArray(value)){
    encoded=routingArrayValues(value,descriptors).map(item=>projectValue(item,ancestors));
  }
  else if([Object.prototype,null].includes(Object.getPrototypeOf(value))){
    if(Object.hasOwn(value,'$routingMap'))throw new TypeError('Reserved routing Map marker.');
    encoded=Object.fromEntries(Object.keys(descriptors).map(key=>[key,projectValue(descriptors[key].value,ancestors)]));
  }
  ancestors.delete(value);return encoded;
}

function restoreProjectValue(value){
  if(value===null||typeof value!=='object')return value;
  const descriptors=routingDescriptors(value);
  if(Array.isArray(value))return routingArrayValues(value,descriptors).map(restoreProjectValue);
  if(Object.hasOwn(value,'$routingMap')){
    if(!exactKeys(value,['$routingMap'])||!Array.isArray(value.$routingMap))throw new TypeError('Malformed routing Map encoding.');
    const restored=new Map();
    for(const entry of restoreProjectValue(descriptors.$routingMap.value)){
      if(!Array.isArray(entry)||entry.length!==2||entry[0]!==null&&!['string','number','boolean'].includes(typeof entry[0])
        ||restored.has(entry[0]))throw new TypeError('Malformed or duplicate routing Map entry.');
      if(typeof entry[0]==='string'&&/^(?:credentials?|password|authorization|accessToken|refreshToken)$/iu.test(entry[0]))
        throw new TypeError('Credentials cannot enter a routing Map.');
      restored.set(entry[0],entry[1]);
    }
    return restored;
  }
  return Object.fromEntries(Object.keys(descriptors).map(key=>[key,restoreProjectValue(descriptors[key].value)]));
}

function projectSettings(settings,ancestors=new Set()){
  if(!(settings instanceof AnalysisSettings))return {kind:'plain',value:projectValue(settings)};
  const descriptors=routingDescriptors(settings),filter=descriptors.filter?.value;
  if(!record(filter))throw new TypeError('AnalysisSettings requires an owned filter.');
  const filterDescriptors=routingDescriptors(filter);
  if(ancestors.has(settings))throw new TypeError('Cyclic AnalysisSettings are not persistable.');
  ancestors.add(settings);
  const projectKey=descriptors.projectKey?.value,analysisKey=descriptors.analysisKey?.value,
    applied=projectValue(filterDescriptors.applied?.value),draft=projectValue(filterDescriptors.draft?.value),revision=filterDescriptors.revision?.value;
  const properties=Object.fromEntries(Object.keys(descriptors).filter(key=>!['projectKey','analysisKey','metadata','filter','sourceSettings'].includes(key))
    .map(key=>[key,descriptors[key].value]));
  const saved={kind:'AnalysisSettings',projectKey,analysisKey,applied,draft,revision,properties:projectValue(properties)};
  if(Object.hasOwn(descriptors,'sourceSettings'))saved.sourceSettings=projectSettings(descriptors.sourceSettings.value,ancestors);
  ancestors.delete(settings);return saved;
}

function validateRoutingState(document,{pipelineId}={}){
  validateProjectObject(document,{projectId:'quantum_routing',modelType:'QuantumRoutingModel'});
  const reference=document.preparedRef;
  if(pipelineId!==undefined&&pipelineId!==document.pipelineId)throw new TypeError('Selected pipeline and project object do not match.');
  if(reference){
    const repository=reference.artifact.repository.replace(/^https:\/\/github\.com\//u,'').replace(/\.git$/u,'');
    if(!repository.endsWith(`/quantum-pipeline-${document.pipelineId}`))throw new TypeError('Pipeline and prepared artifact repository do not match.');
  }
  for(const [key,page] of Object.entries(document.pages)){
    if(!Object.hasOwn(routingViews,key)||page.purpose!=='routing')throw new TypeError('Unknown native routing page or purpose.');
  }
  const state=document.state,presentation=state.presentation;
  if(!exactKeys(state,['schema','stateOrigin','analysisKey','analysisStates','presentation','excludedFields'])
    ||state.schema!=='quantum-routing-state/v1'||!['actualconstructor-defaults','actualsavedstate'].includes(state.stateOrigin)
    ||state.analysisKey!==null&&!Object.hasOwn(routingViews,state.analysisKey)
    ||!exactKeys(state.analysisStates,['encoding','entries'])||state.analysisStates.encoding!=='Map'
    ||!Array.isArray(state.analysisStates.entries)||state.analysisStates.entries.length>5
    ||JSON.stringify(state.excludedFields)!==JSON.stringify(excludedProjectFields)
    ||!exactKeys(presentation,['replayGrouping','scaleGrouping','appliedReplay','visible'])
    ||!['grouped','separate'].includes(presentation.replayGrouping)||!['grouped','ungrouped'].includes(presentation.scaleGrouping)
    ||!['__all__','T','Tb'].includes(presentation.appliedReplay)||!exactKeys(presentation.visible,['T','Tb'])
    ||typeof presentation.visible.T!=='boolean'||typeof presentation.visible.Tb!=='boolean')
    throw new TypeError('Malformed routing model state.');
  const keys=new Set();
  for(const entry of state.analysisStates.entries){
    if(!Array.isArray(entry)||entry.length!==2||!Object.hasOwn(routingViews,entry[0])||keys.has(entry[0])
      ||!exactKeys(entry[1],['settings','result']))throw new TypeError('Malformed routing analysis state Map.');
    keys.add(entry[0]);
  }
  if(state.stateOrigin==='actualconstructor-defaults'&&(keys.size||JSON.stringify(presentation)!==JSON.stringify(new QuantumRoutingModel().presentation)))
    throw new TypeError('Constructor-default origin cannot contain saved state.');
  return state;
}

function validateProjectSettings(saved,depth=0){
  if(depth>8)throw new TypeError('Nested source settings exceed the routing bound.');
  if(exactKeys(saved,['kind','value'])&&saved.kind==='plain'){restoreProjectValue(saved.value);return;}
  const keys=['kind','projectKey','analysisKey','applied','draft','revision','properties'];
  if(Object.hasOwn(saved??{},'sourceSettings'))keys.push('sourceSettings');
  if(!exactKeys(saved,keys)||saved.kind!=='AnalysisSettings'||typeof saved.projectKey!=='string'||!saved.projectKey.trim()
    ||typeof saved.analysisKey!=='string'||!saved.analysisKey.trim()||!record(saved.applied)||!record(saved.draft)
    ||!Number.isSafeInteger(saved.revision)||saved.revision<0||!record(saved.properties)
    ||Object.keys(saved.properties).some(key=>['__proto__','prototype','constructor','projectKey','analysisKey','metadata','filter','sourceSettings','$routingMap'].includes(key)
      ||typeof AnalysisSettings.prototype[key]==='function'))
    throw new TypeError('Malformed routing AnalysisSettings state.');
  const applied=new AnalysisSettings({projectKey:saved.projectKey,analysisKey:saved.analysisKey,initial:saved.applied}).snapshot().applied;
  const draft=new AnalysisSettings({projectKey:saved.projectKey,analysisKey:saved.analysisKey,initial:saved.draft}).snapshot().applied;
  const sameSelection=(left,right)=>Object.keys(left).length===Object.keys(right).length&&Object.keys(left).every(key=>left[key]===right[key]);
  if(!sameSelection(applied,saved.applied)||!sameSelection(draft,saved.draft))
    throw new TypeError('Routing filter selections must be complete canonical snapshots.');
  restoreProjectValue(saved.properties);
  if(Object.hasOwn(saved,'sourceSettings'))validateProjectSettings(saved.sourceSettings,depth+1);
}

function reserveSettingsOwnership(settings,ownership){
  const references=new Set();
  const reserve=value=>{
    if(references.has(value)||ownership.has(value))throw new TypeError('Settings require independent mutable filter/sourceSettings ownership.');
    references.add(value);
  };
  const visit=(value,depth=0)=>{
    if(value===null||typeof value!=='object')return;
    if(depth>8)throw new TypeError('Nested source settings exceed the routing ownership bound.');
    reserve(value);
    const descriptors=routingDescriptors(value),filter=descriptors.filter?.value;
    if(filter!==undefined){
      if(!record(filter))throw new TypeError('Settings require an owned filter.');
      reserve(filter);routingDescriptors(filter);
    }
    if(Object.hasOwn(descriptors,'sourceSettings'))visit(descriptors.sourceSettings.value,depth+1);
  };
  visit(settings);
  for(const reference of references)ownership.add(reference);
}

function createProjectSettings(saved,{preparedDataset,settingsFactory,signal,ownership,pageKey}){
  const metadata=preparedDataset.getView('routing').metadata;
  const settings=settingsFactory?settingsFactory({pageKey,snapshot:clone(saved)}):
    new AnalysisSettings({projectKey:saved.projectKey,analysisKey:saved.analysisKey,metadata,initial:saved.applied});
  checkProjectSignal(signal);
  if(settings instanceof AnalysisSettings)routingDescriptors(settings);
  if(!(settings instanceof AnalysisSettings)||settings.projectKey!==saved.projectKey||settings.analysisKey!==saved.analysisKey)
    throw new TypeError('settingsFactory must synchronously return matching trusted AnalysisSettings.');
  reserveSettingsOwnership(settings,ownership);return settings;
}

function restoreProjectSettings(saved,{preparedDataset,signal,ownership,instance},depth=0){
  validateProjectSettings(saved,depth);
  if(saved.kind==='plain')return restoreProjectValue(saved.value);
  const settings=instance??createProjectSettings(saved,{preparedDataset,signal,ownership});
  settings.filter.applied=Object.freeze(clone(saved.applied));settings.filter.draft=clone(saved.draft);settings.filter.revision=saved.revision;
  for(const [key,value] of Object.entries(restoreProjectValue(saved.properties)))
    Object.defineProperty(settings,key,{value,writable:true,enumerable:true,configurable:true});
  if(Object.hasOwn(saved,'sourceSettings'))settings.sourceSettings=restoreProjectSettings(saved.sourceSettings,{preparedDataset,signal,ownership},depth+1);
  return settings;
}

// One verified prepared DTO, independent native calculation workspaces. Fairness
// extends this binding/state boundary with its own prepared measurement families.
export class QuantumRoutingModel {
  constructor({analysisKey=null}={}){
    this.analysisKey=analysisKey;this.dataset=null;this.analysisStates=new Map();
    this.panelCache=new Map();this.derivedPanelCache=new Map();this.nativePanels=[];this.nativePanelSignature=null;
    this.presentation={replayGrouping:'grouped',scaleGrouping:'grouped',appliedReplay:'__all__',visible:{T:false,Tb:true}};
  }
  toProjectJSON({pipelineId,codeRef,preparedRef=null,availability,pages={},artifacts=[]}={}){
    routingDescriptors(this);
    if(this.constructor!==QuantumRoutingModel)throw new TypeError('Derived models must implement their own project serialization.');
    if(Reflect.ownKeys(routingDescriptors(this.analysisStates)).length)throw new TypeError('Routing Maps cannot contain extended properties.');
    const presentation=projectValue(this.presentation);
    const stateOrigin=this.analysisStates.size===0&&JSON.stringify(presentation)===JSON.stringify(new QuantumRoutingModel().presentation)?
      'actualconstructor-defaults':'actualsavedstate';
    const state={schema:'quantum-routing-state/v1',stateOrigin,analysisKey:this.analysisKey,
      analysisStates:{encoding:'Map',entries:[...Map.prototype.entries.call(this.analysisStates)].map(([key,value])=>{
        const descriptors=routingDescriptors(value);
        return [key,{settings:projectSettings(descriptors.settings?.value),result:projectValue(descriptors.result?.value)}];
      })},
      presentation,excludedFields:[...excludedProjectFields]};
    const document=createProjectObject({projectId:'quantum_routing',pipelineId,codeRef,preparedRef,availability,pages,state,artifacts});
    validateRoutingState(document);
    if(this.dataset)assertProjectDataset(document,this.dataset);
    return document;
  }
  static async fromProjectJSON(document,{preparedDataset,settings,settingsFactory,signal,pageKey,pipelineId}={}){
    if(this!==QuantumRoutingModel)throw new TypeError('Derived models must implement their own project reconstruction.');
    checkProjectSignal(signal);
    validateProjectObject(document,{projectId:'quantum_routing',modelType:'QuantumRoutingModel'});
    document=clone(document);
    const state=validateRoutingState(document,{pipelineId});
    assertProjectDataset(document,preparedDataset);
    if(settings!==undefined){
      if(!(settings instanceof AnalysisSettings))throw new TypeError('Active routing settings must be a matching trusted AnalysisSettings instance.');
      routingDescriptors(settings);
    }
    const requestedKey=pageKey??state.analysisKey??settings?.analysisKey??null;
    if((pageKey!==undefined||settings!==undefined)&&(!Object.hasOwn(routingViews,requestedKey)||!document.pages[requestedKey]?.available))
      throw new TypeError('Requested routing page is unavailable.');
    if(settings!==undefined&&(!(settings instanceof AnalysisSettings)||settings.projectKey!=='GA'||settings.analysisKey!==requestedKey))
      throw new TypeError('Active routing settings must be a matching trusted AnalysisSettings instance.');
    const model=new QuantumRoutingModel({analysisKey:requestedKey});
    model.dataset=preparedDataset;model.presentation=clone(state.presentation);
    const ownership=new Set(),instances=new Map();
    if(settings!==undefined)reserveSettingsOwnership(settings,ownership);
    for(const [key,value] of state.analysisStates.entries){
      checkProjectSignal(signal);
      validateProjectSettings(value.settings);
      if(value.settings.kind==='AnalysisSettings'&&(value.settings.projectKey!=='GA'||value.settings.analysisKey!==key))
        throw new TypeError('Saved routing page settings identity does not match its Map key.');
      if(value.settings.kind==='AnalysisSettings'&&!(key===requestedKey&&settings!==undefined))
        instances.set(key,createProjectSettings(value.settings,{preparedDataset,settingsFactory,signal,ownership,pageKey:key}));
    }
    for(const [key,value] of state.analysisStates.entries){
      checkProjectSignal(signal);
      const restored=key===requestedKey&&settings!==undefined?settings:
        restoreProjectSettings(value.settings,{preparedDataset,signal,ownership,instance:instances.get(key)});
      if(restored instanceof AnalysisSettings&&(restored.projectKey!=='GA'||restored.analysisKey!==key))
        throw new TypeError('Routing page settings identity does not match its Map key.');
      model.analysisStates.set(key,{settings:restored,result:restoreProjectValue(value.result),workspace:null});
    }
    if(settings!==undefined&&!model.analysisStates.has(requestedKey))model.analysisStates.set(requestedKey,{settings,result:null,workspace:null});
    checkProjectSignal(signal);return model;
  }
  async bindDataset(preparedDataset,{settings,signal}={}){
    if(signal?.aborted)throw new DOMException('Prepared dataset binding aborted.','AbortError');
    if(!(preparedDataset instanceof PreparedAnalysisDataset))throw new TypeError('Model binding requires an already collected PreparedAnalysisDataset.');
    this.dataset=preparedDataset;this.analysisStates.clear();this.panelCache.clear();this.derivedPanelCache.clear();this.nativePanels=[];this.nativePanelSignature=null;
    if(settings)this.analysisStates.set(this.analysisKey,{settings,result:null,workspace:null});
    if(Object.hasOwn(routingViews,this.analysisKey))this.workspaceFor(this.analysisKey,{settings});
    return this;
  }
  getCapabilities(){
    const input=this.dataset?.views.routing,binding=input?.metadata.viewBindings?.routing;
    return {bound:this.dataset!==null,datasetId:this.dataset?.datasetId??null,revision:this.dataset?.revision??null,
      routing:{available:Boolean(binding&&Object.hasOwn(input.projections,binding)),
        reason:binding&&Object.hasOwn(input.projections,binding)?'':'Exact native routing projection unavailable.'}};
  }
  getSettings(key=this.analysisKey){return this.analysisStates.get(key)?.settings??null;}
  getResult(key=this.analysisKey){return this.analysisStates.get(key)?.result??null;}
  setResult(result,key=this.analysisKey){
    const state=this.analysisStates.get(key);
    if(!state)throw new Error('Analysis is not bound.');
    state.result=result;return result;
  }
  workspaceFor(key,{settings}={}){
    if(!this.dataset)throw new Error('Bind a prepared dataset before routing analysis.');
    const view=routingViews[key];if(!view)throw new Error('Unknown Quantum routing analysis.');
    let state=this.analysisStates.get(key);
    if(!state){state={settings:settings??null,result:null,workspace:null};this.analysisStates.set(key,state);}
    else if(settings)state.settings=settings;
    if(state.workspace)return state.workspace;
    const input=this.dataset.getView('routing'),payload=this.dataset.getProjection('routing','routing');
    const bundle=clone(payload?.payload??payload),m=new SourceModel(bundle);m.view=view;
    const legacyRegistry=this.dataset.getProjection('routing','registry',{required:false});
    const legacyHistorical=this.dataset.getProjection('routing','historical',{required:false});
    const catalog=legacyRegistry&&legacyHistorical?
      new LocalWorkspaceModel(bundle,{registry:clone(legacyRegistry.payload??legacyRegistry),
        historical:clone(legacyHistorical.payload??legacyHistorical),
        feeds:clone(this.dataset.getProjection('routing','feeds',{required:false})??null)}):
      new PreparedRoutingCatalogModel({metadata:input.metadata,contextIndex:input.contextIndex,projection:payload});
    const workspace={m,scientific:null,fairness:null,kernel:null,spectrum:null,serviceAnalysis:null,
      catalog,routingModel:this,activeAnalysis:()=>key};
    state.workspace=workspace;return workspace;
  }
  configurePresentation({replayGrouping,scaleGrouping,appliedReplay}={}){
    if(replayGrouping!==undefined){if(!['grouped','separate'].includes(replayGrouping))throw new TypeError('Unknown routing replay grouping.');this.presentation.replayGrouping=replayGrouping;}
    if(scaleGrouping!==undefined){if(!['grouped','ungrouped'].includes(scaleGrouping))throw new TypeError('Unknown routing multiplier grouping.');this.presentation.scaleGrouping=scaleGrouping;}
    if(appliedReplay!==undefined)this.presentation.appliedReplay=appliedReplay;
    return {...this.presentation};
  }
  setReplayVisibility(mode,visible){
    if(!['T','Tb'].includes(mode)||typeof visible!=='boolean')return false;
    this.presentation.visible[mode]=visible;return true;
  }
  panelModel(collectionId,revision,{primary=false}={}){
    if(!this.dataset||typeof collectionId!=='string'||!collectionId)throw new TypeError('An exact routing collection is required.');
    const workspace=this.workspace;
    if(!Object.hasOwn(workspace.m.bundle.collections,collectionId))throw new Error('Routing collection is absent from the bound publication.');
    if(primary)return workspace.m;
    const key=JSON.stringify([collectionId,revision,this.analysisKey]);
    if(this.panelCache.has(key))return this.panelCache.get(key);
    const payload=this.dataset.getProjection('routing','routing'),model=new SourceModel(clone(payload?.payload??payload));
    model.view=routingViews[this.analysisKey];
    this.panelCache.set(key,model);
    while(this.panelCache.size>4)this.panelCache.delete(this.panelCache.keys().next().value);
    return model;
  }
  setNativePanels(panels,{revision}={}){
    if(!Array.isArray(panels)||panels.some(panel=>!panel||typeof panel.id!=='string'||!(panel.model instanceof SourceModel)||!Array.isArray(panel.recordIds)))
      throw new TypeError('Projected original routing panels are required.');
    const signature=JSON.stringify(panels.map(panel=>[panel.id,panel.replay,panel.recordIds,panel.held,panel.model.applied,panel.model.data.selectedContexts.map(context=>context.id),revision]));
    if(signature!==this.nativePanelSignature){this.derivedPanelCache.clear();this.nativePanelSignature=signature;}
    this.nativePanels=panels.map(panel=>({...panel,recordIds:[...panel.recordIds]}));
    if(revision!==undefined){for(const key of this.panelCache.keys())if(JSON.parse(key)[1]!==revision)this.panelCache.delete(key);}
    return this.presentationPanels();
  }
  getRoutingPanels(){return this.presentationPanels().panels;}
  derivedModel(key,sources,scaleGrouping){
    if(this.derivedPanelCache.has(key))return this.derivedPanelCache.get(key);
    const model=createRoutingGrouping({sources,scaleGrouping,view:routingViews[this.analysisKey],
      synthetic:this.dataset?.getView('routing')?.metadata?.synthetic===true});
    this.derivedPanelCache.set(key,model);
    // This cache contains only the current exact native-panel generation and
    // is cleared when that selection changes. Keep every visible scale panel
    // stable across render and source-inspection calls, even when >4 exist.
    return model;
  }
  presentationPanels(){
    const {replayGrouping,scaleGrouping,appliedReplay,visible}=this.presentation;
    const original=this.nativePanels,hasT=original.some(panel=>panel.replay==='T'),hasTb=original.some(panel=>panel.replay==='Tb');
    const replayOptions=['T','Tb'].filter(mode=>original.some(panel=>panel.replay===mode)).map(mode=>({mode,
      visible:appliedReplay===mode||!(hasT&&hasTb)?true:visible[mode],
      recordCount:original.filter(panel=>panel.replay===mode).reduce((sum,panel)=>sum+panel.recordCount,0)}));
    const merged=replayGrouping==='grouped'&&hasT&&hasTb;
    let panels;
    if(merged){
      const sources=Object.fromEntries(['T','Tb'].map(mode=>[mode,original.find(panel=>panel.replay===mode).model]));
      const model=this.derivedModel(`pair:${scaleGrouping}:${original.map(panel=>panel.id).join('+')}`,sources,scaleGrouping);
      const ids=[...new Set(original.flatMap(panel=>panel.recordIds))];
      panels=[{id:'paired:'+original.map(panel=>panel.id).join('+'),replay:'T + Tb',label:'Matched T + Tb mean',
        held:clone(original.find(panel=>panel.replay==='Tb')?.held??original[0].held),model,recordIds:ids,recordCount:ids.length,
        visible:true,method:model.data.aggregationSemantics,support:{sourceCollections:original.map(panel=>panel.id),
          scales:[...model.positions],includedScales:[...model.groupedScales],
          excludedScales:model.positions.filter(scale=>!model.groupedScales.includes(scale)),
          scaleBoundary:'Grouped mean uses only exactly paired, selected multipliers; unmatched declared multipliers remain unavailable in the ungrouped reference.',
          contexts:model.contextPairs.length,paired:true}}];
    }else{
      panels=original.map(panel=>{
        const model=scaleGrouping==='grouped'&&['T','Tb'].includes(panel.replay)?
          this.derivedModel(`single:${scaleGrouping}:${panel.id}`,{[panel.replay]:panel.model},scaleGrouping):panel.model;
        return {...panel,model,visible:appliedReplay==='T'||appliedReplay==='Tb'?panel.replay===appliedReplay:
          panel.replay==='T'&&hasTb?visible.T:panel.replay==='Tb'?visible.Tb:true,
          method:model.data.aggregationSemantics??'Original source calculation; no cross-replay mean.',
          support:{sourceCollections:[panel.id],scales:[...model.positions],includedScales:[...(model.groupedScales??model.positions)],
            excludedScales:model.groupedScales?model.positions.filter(scale=>!model.groupedScales.includes(scale)):[],
            contexts:model.data.selectedContexts?.length??0,paired:false}};
      });
    }
    // The approved recorded-observation renderer has a single value per
    // policy. In All-Ungrouped mode give it one exact multiplier per panel;
    // the response and pattern renderers already expose multiplier axes.
    if(this.analysisKey==='quantum-medium'&&scaleGrouping==='ungrouped'){
      const byId=new Map((this.workspace.experimentFilter?.records??[]).map(record=>[record.id,record]));
      panels=panels.flatMap(panel=>{
        if(!['T','Tb','T + Tb'].includes(panel.replay))return [panel];
        const sources=panel.model.originalSources??{[panel.replay]:panel.model};
        return panel.model.positions.map(scale=>{
          const model=this.derivedModel(`medium-scale:${panel.id}:${scale}`,sources,'ungrouped');
          model.applied.capacities=[scale];model.draft.capacities=[scale];model.coordinate=scale;
          const recordIds=panel.recordIds.filter(id=>Number(byId.get(id)?.dimensions?.capacity)===scale);
          return {...panel,id:`${panel.id}:scale:${scale}`,label:`${panel.label} · multiplier ×${scale}`,
            held:{...panel.held,selected_multiplier:scale},model,recordIds,recordCount:recordIds.length,
            support:{...panel.support,selectedScale:scale,includedScales:[scale],
              excludedScales:panel.support.excludedScales.includes(scale)?[scale]:[],
              scaleBoundary:'One recorded multiplier per panel; unavailable exact replay cells remain unavailable.'}};
        });
      });
    }
    return {replayGrouping,scaleGrouping,appliedReplay,replayOptions,panels,
      boundary:merged?'Only exact matched original T/Tb source cells contribute; incomplete pairs remain unavailable.':
        'Original replay source families remain separate; hidden panels do not change the source query or export.'};
  }
  get workspace(){return this.workspaceFor(this.analysisKey);}
  getRoutingData(key=this.analysisKey){return this.workspaceFor(key).m;}
  getCatalogData(key=this.analysisKey){return this.workspaceFor(key).catalog;}
  dispose(){this.analysisStates.clear();this.panelCache.clear();this.derivedPanelCache.clear();this.nativePanels=[];this.nativePanelSignature=null;this.dataset=null;}
}
