import {SavedRouteExperiments} from './saved-route-experiments.mjs';
import {managementHref,homeHref,fairnessComparisonRoutes} from './dashboard-view.mjs?v=portal-v2026.12.03.2';
// MVC-80: browser actions and lifecycle only; approved markup is delegated to DashboardView.
import {bindLegacyInteractions} from './legacy-analysis-interactions.mjs?v=portal-v2026.12.03.2';
import {createScopedExport} from './scoped-analysis-export.mjs';
// Presentation routes and an optional exact dataset/project link are browser state.
// Settings and evidence remain in their existing owners; retained fairness aliases stay valid.
const analysisHashes={
  'quantum-response':'#quantum/response','quantum-patterns':'#quantum/patterns','quantum-medium':'#quantum/medium',
  'quantum-overview':'#quantum/overview','quantum-explorer':'#quantum/explorer',
  learning:'#fairness/analysis',interactions:'#fairness/interactions',service:'#fairness/service',
  'fairness-access':'#fairness/catalog',spectrum:'#fairness/spectrum','kernel-response':'#kernel/response'
};
const hashAnalyses=new Map([...Object.entries(analysisHashes).map(([id,hash])=>[hash,id]),
  ['#fairness','spectrum'],['#fairness/scientific','learning'],['#scientific','learning'],['#quantum','quantum-response'],['#kernel','kernel-response']]);
const comparisonModes=new Map(Object.entries(fairnessComparisonRoutes).map(([mode,hash])=>[hash,mode]));
async function mountComparison({root,navigation,mode}){
  const [{PipelineComparisonController},{PipelineComparisonView}]=await Promise.all([
    import('./pipeline-comparison-controller.mjs?v=allocator-matrix3'),import('./pipeline-comparison-view.mjs?v=matched-comparison-variant2')]);
  if(!root.isConnected)return null;
  const controller=new PipelineComparisonController({root,navigation,mixedRunCounts:mode==='simulation',view:new PipelineComparisonView({embedded:true})});
  void controller.mount();
  return controller;
}
export async function downloadSelection(iterator,{document:doc=globalThis.document,urlAPI=globalThis.URL,maxBytes=64*1024*1024}={}){
  // User-requested export only. Large downloads use an injected host stream writer.
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024*1024)throw new Error('Invalid bounded browser export limit (maximum 64 MiB).');
  const chunks=[];let bytes=0,complete=false;
  for await(const event of iterator){const line=JSON.stringify(event)+'\n';bytes+=new TextEncoder().encode(line).length;if(bytes>maxBytes)throw new Error('Selection exceeds bounded browser export size; host streaming export is required.');chunks.push(line);complete=event.type==='footer'&&event.complete===true;}
  if(!complete)throw new Error('Export interrupted; no complete dataset downloaded.');
  const url=urlAPI.createObjectURL(new Blob(chunks,{type:'application/x-ndjson'}));
  try{const anchor=doc.createElement('a');anchor.href=url;anchor.download='selected-analysis.ndjson';anchor.click();}
  finally{urlAPI.revokeObjectURL(url);}
}

export class DashboardBrowserController {
  constructor({root,controller,view,options={}}){
    this.root=root;this.controller=controller;this.view=view;this.options=options;this.mounted=null;this._dispose=null;
  }
  mount(){
    if(this.mounted)return this.mounted;
    const {root,controller,view,options}=this;
  const events=new AbortController(),lastByProject=new Map(),pendingApplies=new Map(),applyGenerations=new Map();let disposed=false,interactions=null,boundAdapter=null,lastInsight=null,lastFollowedURL=null,restoringURL=false,comparison=null;
  const releaseComparison=()=>{comparison?.controller?.dispose();comparison=null;};
  const drawComparison=mode=>{
    const host=root.querySelector('[data-runtime-comparison-host]');
    if(!host)return;
    if(comparison?.mode===mode){host.append(comparison.root);return;}
    releaseComparison();
    const panel=root.ownerDocument.createElement('div');
    panel.textContent='Loading comparison sources…';
    host.append(panel);
    const active=comparison={mode,root:panel};
    void (options.mountComparison??mountComparison)({root:panel,navigation,mode}).then(mounted=>{
      if(comparison===active)active.controller=mounted;else mounted?.dispose();
    }).catch(error=>{if(comparison===active)panel.textContent=error.message;});
  };
  const draw=()=>{
    if(disposed||!controller)return;
    const focused=root.ownerDocument?.activeElement,focusId=focused?.id;
    const focusAttribute=['data-response-metric','data-runtime-setting','data-runtime-replay-setting','data-runtime-scale-setting','data-runtime-dataset','data-runtime-local-setting','data-runtime-routing-cohort','data-runtime-allocator-group'].find(attribute=>focused?.hasAttribute?.(attribute));
    const focusValue=focusAttribute?focused.getAttribute(focusAttribute):null;
    const disclosure=[...root.querySelectorAll('details')].map(item=>item.open);
    const namedDisclosure=new Map([...root.querySelectorAll('details[data-disclosure]')].map(item=>[item.dataset.disclosure,item.open]));
    controller.managementHref=managementHref(currentURL());
    controller.homeHref=homeHref(currentURL());
    root.innerHTML=view.render(controller);
    if(controller.comparisonMode){
      interactions?.dispose();interactions=null;boundAdapter=null;
      drawComparison(controller.comparisonMode);return;
    }
    releaseComparison();
    [...root.querySelectorAll('details')].forEach((item,index)=>{if(item.dataset.disclosure){item.open=namedDisclosure.get(item.dataset.disclosure)??false;}else if(disclosure[index]!==undefined)item.open=disclosure[index];});
    if(focusAttribute)[...root.querySelectorAll(`[${focusAttribute}]`)].find(element=>focusId?element.id===focusId:element.getAttribute(focusAttribute)===focusValue)?.focus({preventScroll:true});
    const entry=controller.get();
    const savedHost=root.querySelector('[data-saved-experiment-host]');
    if(savedHost){
      this.courseExperiments??=new SavedRouteExperiments(root.ownerDocument,{onReady:async datasetId=>{
        await controller.open('kernel-response',{datasetId,force:true,reuseCatalog:false});
      }});
      this.courseExperiments.mount(savedHost);
    }
    rememberDataset(entry);
    if(entry.adapter?.kind==='quantum'){
      interactions?.dispose();boundAdapter=entry.adapter;
      const bindings=[...root.querySelectorAll('[data-routing-panel]')].map(panel=>{
        const workspace=entry.adapter.renderedQuantumPanels?.get(panel.dataset.routingPanel);if(!workspace)return null;
        return bindLegacyInteractions({root:panel,workspace,render:draw,loadSelection:({signal})=>signal.aborted?Promise.reject(signal.reason):applySettings(entry.id,{applySource:false,immediate:true}),handleNavigation:navigate,onSettingsChange:engine=>applySettings(entry.id,{applySource:false,engine})});
      }).filter(Boolean);
      interactions={dispose:()=>bindings.forEach(binding=>binding.dispose())};
    }else if(entry.adapter!==boundAdapter){
      interactions?.dispose();interactions=null;boundAdapter=entry.adapter;
      if(entry.adapter?.workspace)interactions=bindLegacyInteractions({root,workspace:entry.adapter.workspace,render:draw,
        loadSelection:({signal})=>signal.aborted?Promise.reject(signal.reason):applySettings(entry.id,{applySource:false,immediate:true}),
        handleNavigation:navigate,onSettingsChange:engine=>applySettings(entry.id,{applySource:false,engine})});
    }
  };
  const navigation=options.navigation??root.ownerDocument?.defaultView??globalThis.window;
  const currentURL=()=>{try{return new URL(navigation?.location?.href??root.ownerDocument?.baseURI);}catch{return null;}};
  const initialURL=currentURL();
  const rememberDataset=entry=>{
    if(restoringURL)return;
    const active=controller.get(),project=entry.definition.projectKey,selection=controller.projectSelections?.get(project);
    if(active.definition.projectKey!==project||['idle','loading','error'].includes(entry.status)||!entry.dataset||entry.dataset.datasetId!==entry.selectedDatasetId||selection?.row?.datasetId!==entry.selectedDatasetId)return;
    const url=currentURL();if(!url)return;
    if(url.searchParams.get('dataset')===entry.selectedDatasetId&&url.searchParams.get('datasetProject')===project)return;
    url.searchParams.set('dataset',entry.selectedDatasetId);url.searchParams.set('datasetProject',project);
    url.searchParams.delete('datasetRevision');
    try{navigation.history?.replaceState(null,'',url.pathname+url.search+url.hash);}catch{/* Selection still works when URL writes are unavailable. */}
  };
  const comparisonQueries=new Map();
  const rememberComparison=url=>{
    if(url&&controller.comparisonMode)comparisonQueries.set(controller.comparisonMode,[...url.searchParams].filter(([name])=>name.startsWith('comparison_')));
  };
  const select=(id,{writeHash=true,open=true}={})=>{
    const comparisonWasOpen=Boolean(controller.comparisonMode);
    if(writeHash&&comparisonWasOpen)rememberComparison(currentURL());
    controller.comparisonMode=null;
    const target=controller.get(id),hash=analysisHashes[id];
    if(writeHash&&hash&&typeof navigation?.location?.hash==='string'&&navigation.location.hash!==hash){
      const url=currentURL(),selection=controller.projectSelections?.get(target.definition.projectKey);
      if(url){
        url.hash=hash;
        if(comparisonWasOpen)for(const name of [...url.searchParams.keys()])if(name.startsWith('comparison_'))url.searchParams.delete(name);
        if(selection){
          if(url.searchParams.get('dataset')!==selection.datasetId||url.searchParams.get('datasetProject')!==target.definition.projectKey)url.searchParams.delete('datasetRevision');
          url.searchParams.set('dataset',selection.datasetId);url.searchParams.set('datasetProject',target.definition.projectKey);
        }
        else if(url.searchParams.get('datasetProject')!==target.definition.projectKey){url.searchParams.delete('dataset');url.searchParams.delete('datasetProject');url.searchParams.delete('datasetRevision');}
        try{navigation.history?.pushState(null,'',url.pathname+url.search+url.hash);lastFollowedURL=null;}catch{}
      }
    }
    controller.select(id);const entry=controller.get();lastByProject.set(entry.definition.projectKey,id);
    if(entry.definition.projectKey==='GA'&&!['quantum-overview','quantum-explorer'].includes(id))lastInsight=id;
    if(open&&(entry.status==='idle'||entry.status==='pending'&&entry.catalog?.datasets?.length)){
      const params=currentURL()?.searchParams,project=params?.get('datasetProject');
      const datasetId=comparisonWasOpen&&(!project||project===entry.definition.projectKey)?params?.get('dataset'):null;
      void controller.open(id,datasetId?{datasetId}:undefined).catch(()=>{});
    }
  };
  const selectComparison=(mode,{writeHash=true}={})=>{
    if(controller.comparisonMode===mode)return;
    const url=currentURL(),hash=fairnessComparisonRoutes[mode];
    if(writeHash&&url&&hash){
      rememberComparison(url);
      for(const name of [...url.searchParams.keys()])if(name.startsWith('comparison_'))url.searchParams.delete(name);
      for(const [name,value] of comparisonQueries.get(mode)??[])url.searchParams.set(name,value);
      url.hash=hash;
      try{navigation.history?.pushState(null,'',url.pathname+url.search+url.hash);lastFollowedURL=null;}catch{}
    }
    controller.comparisonMode=mode;
    if(controller.get().definition.projectKey==='DSCI602')draw();
    else controller.select(lastByProject.get('DSCI602')??[...controller.entries.values()].find(item=>item.definition.projectKey==='DSCI602').id);
  };
  const sectionTarget=section=>section==='insights'?(lastInsight??[...controller.entries.values()].find(item=>item.definition.projectKey==='GA'&&!['quantum-overview','quantum-explorer'].includes(item.id))?.id):'quantum-'+section;
  const notifyError=error=>{if(disposed||error?.name==='AbortError')return;const target=root.querySelector('[data-runtime-inspection]');if(target)target.innerHTML=view.errorHTML(error);};
  const clearApply=project=>{
    const pending=pendingApplies.get(project);if(pending)clearTimeout(pending.timer);
    pendingApplies.delete(project);applyGenerations.set(project,(applyGenerations.get(project)??0)+1);
    for(const entry of controller.entries.values())if(entry.definition.projectKey===project)entry.autoApplying=false;
  };
  const applySettings=(id,{applySource=true,immediate=false,engine=null}={})=>{
    const entry=controller.get(id),project=entry.definition.projectKey,selection=controller.projectSelections?.get(project);
    if(!entry.analysis||!entry.handle||!entry.settings)return;
    const previous=pendingApplies.get(project);if(previous)clearTimeout(previous.timer);
    const generation=(applyGenerations.get(project)??0)+1;applyGenerations.set(project,generation);
    const pending=previous??{changes:new Map(),sourceId:null};
    const engines=pending.changes.get(id)?.engines??new Set();if(engine)engines.add(engine);
    pending.changes.set(id,{handle:entry.handle,settings:entry.settings,engines});
    if(applySource)pending.sourceId=id;
    for(const item of controller.entries.values())if(item===entry||applySource&&item.definition.projectKey===project&&item.analysis){item.autoApplying=true;item.analysis?.cancel();}
    const current=()=>!disposed&&applyGenerations.get(project)===generation&&controller.projectSelections?.get(project)===selection;
    const run=async()=>{
      if(!current()){if(pendingApplies.get(project)===pending){clearApply(project);controller.notify();}return;}
      pendingApplies.delete(project);
      const changes=[...pending.changes].filter(([key,value])=>{const item=controller.get(key);return item.handle===value.handle&&item.settings===value.settings&&item.analysis;});
      for(const item of controller.entries.values())if(item.definition.projectKey===project)item.autoApplying=false;
      const source=changes.find(([key])=>key===pending.sourceId);
      try{
        for(const [,change] of changes)for(const model of change.engines)model.applyDraft?.();
        if(source){
          for(const [key] of changes)controller.get(key).settings.apply();
          await controller.load(source[0]);
        }else{
          for(const [key] of changes){if(!current())return;await controller.load(key,{applySource:false});}
        }
      }catch(error){if(current())notifyError(error);}
    };
    pendingApplies.set(project,pending);
    const result=immediate?run():undefined;
    if(!immediate)pending.timer=setTimeout(()=>void run(),180);
    controller.notify();
    return result;
  };
  const perform=async action=>{
    const result=controller.handleAction(controller.activeId,action);
    if(result?.[Symbol.asyncIterator])await (options.download??downloadSelection)(result);
    else if(result?.inspection){const target=root.querySelector('[data-runtime-inspection]');if(target)target.innerHTML=view.inspectionHTML(result.inspection);}
  };
  const navigate=({type,value,mode,recordId})=>{
    let id;
    if(type==='view')id='quantum-'+value;
    if(type==='scientific-view')id=value;
    if(type==='fairness-panel')id=({service:'service',catalog:'fairness-access',analysis:'learning',scientific:'learning',spectrum:'spectrum'})[value];
    if(type==='domain'){const project=({quantum:'GA',fairness:'DSCI602',kernel:'CSCI739'})[value];id=lastByProject.get(project)??[...controller.entries.values()].find(item=>item.definition.projectKey===project)?.id;}
    if(type==='section')id=sectionTarget(value);
    if(type==='export'){
      const entry=controller.get(),target=root.querySelector('[data-runtime-inspection]');
      try{
        const stream=createScopedExport(entry,{kind:value,recordId,mode},{signal:events.signal});
        void Promise.resolve((options.download??downloadSelection)(stream)).catch(notifyError);
        return true;
      }catch(exportError){
      const scope=value==='evaluator'?`the single evaluator ${recordId??'(unspecified)'}`:value==='explorer'?'the evaluator search and display filters':mode==='illustrative'?'the fabricated illustrative view':'the view-local metrics and presentation choices';
      if(target)target.innerHTML=view.exportUnavailableHTML({scope,error:exportError,revision:entry.handle?.metadata.revision});
      return true;
      }
    }
    if(id&&controller.entries.has(id)){select(id);return true;}
    notifyError(new Error('This retained navigation target has no prepared-view binding in this local candidate. No substitute evidence has been loaded.'));
    return false;
  };
  this.draw=draw;
  root.addEventListener('change',event=>{
    const el=event.target;
    if(el.closest?.('[data-runtime-comparison-host]')?.hasAttribute('data-runtime-comparison-host'))return;
    try{
      if(el.hasAttribute('data-runtime-dataset')){
        const entry=controller.get(),project=entry.definition.projectKey;
        clearApply(project);
        const url=currentURL();if(url&&el.value!==entry.selectedDatasetId){url.searchParams.set('dataset',el.value);url.searchParams.set('datasetProject',project);url.searchParams.delete('datasetRevision');try{navigation.history?.pushState(null,'',url.pathname+url.search+url.hash);lastFollowedURL=null;}catch{}}
        void controller.selectDataset(entry.id,el.value).catch(notifyError);return;
      }
      if(el.hasAttribute('data-runtime-setting')){const id=controller.activeId;controller.setDraft(id,el.dataset.runtimeSetting,el.value);applySettings(id);return;}
      if(el.hasAttribute('data-runtime-scale-setting')){const id=controller.activeId;controller.setScaleDraft(id,el.value);applySettings(id);return;}
      if(el.hasAttribute('data-runtime-replay-setting')){const id=controller.activeId;controller.setReplayDraft(id,el.value);applySettings(id);return;}
      if(el.hasAttribute('data-runtime-allocator-group'))return controller.setAllocatorGroup(controller.activeId,el.value);
      if(el.hasAttribute('data-runtime-routing-cohort')){const id=controller.activeId;if(controller.setRoutingCohort(id,el.value))applySettings(id,{applySource:false});return;}
      if(el.hasAttribute('data-runtime-local-setting')){
        const id=controller.activeId;
        const changed=controller.setLocalDraft(id,el.dataset.runtimeLocalSetting,el.value);
        if(changed)applySettings(id,{applySource:false});
        return;
      }
    }catch(error){notifyError(error);}
  },{signal:events.signal});
  root.addEventListener('click',event=>{
    if(event.target.closest('[data-runtime-comparison-host]')?.hasAttribute('data-runtime-comparison-host'))return;
    const el=event.target.closest('[data-runtime-project],[data-runtime-analysis],button');if(!el)return;
    try{
      if(el.hasAttribute('data-runtime-project')){const project=el.dataset.runtimeProject;select(lastByProject.get(project)??[...controller.entries.values()].find(item=>item.definition.projectKey===project).id);return;}
      if(el.hasAttribute('data-runtime-analysis'))return select(el.dataset.runtimeAnalysis);
      if(el.hasAttribute('data-runtime-comparison'))return selectComparison(el.dataset.runtimeComparison);
      if(el.hasAttribute('data-runtime-section')){const id=sectionTarget(el.dataset.runtimeSection);if(id&&controller.entries.has(id))select(id);else notifyError(new Error('This section has no prepared-view binding.'));return;}
      if(el.hasAttribute('data-runtime-overview-replay')){const mode=el.dataset.runtimeOverviewReplay,model=controller.get().adapter?.workspace?.catalog;if(model&&['T','Tb'].includes(mode)){const hidden=new Set(model.overviewHiddenReplays??['T']);if(el.getAttribute('aria-pressed')==='true')hidden.add(mode);else hidden.delete(mode);model.overviewHiddenReplays=[...hidden];controller.notify();root.querySelector(`[data-runtime-overview-replay="${mode}"]`)?.focus({preventScroll:true});}return;}
      if(el.hasAttribute('data-runtime-routing-replay')){const mode=el.dataset.runtimeRoutingReplay,model=controller.get().adapter?.routingModel;if(model?.setReplayVisibility(mode,el.getAttribute('aria-pressed')!=='true')){controller.notify();root.querySelector(`[data-runtime-routing-replay="${mode}"]`)?.focus({preventScroll:true});}return;}
      if(el.hasAttribute('data-runtime-test-mode')){
        const mode=controller.datasetModes?.[controller.get().definition.projectKey]??controller.datasetMode;if(!mode||mode.switching||el.disabled)return;
        if(typeof options.toggleTestMode!=='function')throw new Error('Test mode is not configured for this dashboard.');
        clearApply(controller.get().definition.projectKey);
        void Promise.resolve(options.toggleTestMode(controller)).catch(notifyError);return;
      }
      if(el.hasAttribute('data-runtime-load')){const entry=controller.get();if(el.disabled||!entry.analysis||!entry.handle)return;if(entry.id==='quantum-overview'&&entry.adapter?.workspace?.catalog)entry.adapter.workspace.catalog.overviewHiddenReplays=['T'];applySettings(entry.id,{immediate:true});return;}
      if(el.hasAttribute('data-runtime-local-load')){const entry=controller.get();if(el.disabled||!entry.analysis||!entry.handle)return;applySettings(entry.id,{applySource:false,immediate:true});return;}
      if(el.hasAttribute('data-runtime-retry')){clearApply(controller.get().definition.projectKey);void controller.open(controller.activeId,{force:true}).catch(()=>{});return;}
      if(el.hasAttribute('data-runtime-close-inspection')){draw();return;}
      if(el.hasAttribute('data-runtime-export-applied')){void perform({action:'download'}).catch(notifyError);return;}
      if(el.hasAttribute('data-analysis-action')){if(el.dataset.analysisExplorer!==controller.get().explorer?.id)return;void perform({action:el.dataset.analysisAction,value:el.dataset.analysisValue}).catch(notifyError);return;}
    }catch(error){notifyError(error);}
  },{signal:events.signal});
  const followHash=({open=true}={})=>{
    if(disposed)return;
    if(navigation?.location?.hash==='#crisp'){navigation.location.replace(managementHref(currentURL()));return;}
    const url=currentURL();if(open&&url?.href===lastFollowedURL)return;
    lastFollowedURL=url?.href;
    const comparisonMode=comparisonModes.get(url?.hash);
    if(comparisonMode&&[...controller.entries.values()].some(item=>item.definition.projectKey==='DSCI602')){
      selectComparison(comparisonMode,{writeHash:false});return;
    }
    const id=hashAnalyses.get(navigation?.location?.hash)||(!navigation?.location?.hash?[...controller.entries.keys()][0]:null);
    if(!id||!controller.entries.has(id))return;
    const project=controller.get(id).definition.projectKey,dataset=url?.searchParams.get('dataset'),linkedProject=url?.searchParams.get('datasetProject');
    const requested=dataset?.trim()&&(!linkedProject||linkedProject===project)?dataset:null;
    const restore=open&&requested&&controller.get(id).selectedDatasetId!==requested;
    if(restore)clearApply(project);
    restoringURL=true;
    try{
      select(id,{writeHash:false,open:open&&!restore});
      if(restore)void controller.selectDataset(id,requested).catch(notifyError);
    }finally{restoringURL=false;}
  };
  navigation?.addEventListener?.('hashchange',followHash,{signal:events.signal});
  navigation?.addEventListener?.('popstate',followHash,{signal:events.signal});
  followHash({open:false});
  draw();
  const initialEntry=controller.get(),linkedDataset=initialURL?.searchParams.get('dataset'),linkedProject=initialURL?.searchParams.get('datasetProject');
  const requestedDataset=linkedDataset?.trim()&&(!linkedProject||linkedProject===initialEntry.definition.projectKey)?linkedDataset:null;
  const ready=controller.comparisonMode?Promise.resolve(null):(requestedDataset?controller.open(controller.activeId,{datasetId:requestedDataset}):controller.open(controller.activeId)).then(entry=>{rememberDataset(entry??controller.get());return entry;}).catch(()=>null);
  this._dispose=()=>{if(disposed)return;disposed=true;this.courseExperiments?.dispose();for(const project of pendingApplies.keys())clearApply(project);releaseComparison();interactions?.dispose();boundAdapter=null;events.abort();controller.dispose();};
  return this.mounted={controller,ready,dispose:()=>this.dispose()};
  }
  dispose(){this._dispose?.();}
}
