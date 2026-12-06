import {PreparedDisplayClient} from './prepared-display-client.mjs?v=portal-v2026.12.02.29';
// DASH-01 migration adapter: published prepared projections -> existing science
// and existing charts. No file loading, raw preparation or replacement formulas.
import {loadPreparedPipeline} from './source-model.mjs';
import {ResearchWorkspace} from './screen.mjs?v=76';
import {DashboardExperimentProjection} from './experiment-projection.mjs';
import {ScientificViews} from './scientific-view.mjs?v=71';
import {FairnessViews} from './fairness-view.mjs';
import {ServiceAnalysisViews} from './service-analysis-view.mjs?v=72';
import {SpectrumFairnessViews} from './spectrum-fairness-view.mjs';
import {KernelModel} from './kernel-model.mjs';
import {SavedRouteReplayModel} from './saved-route-replay-model.mjs';
import {KernelEvaluationModel} from './kernel-evaluation-model.mjs';
import {KernelViews} from './kernel-view.mjs';
import {verifyPreparedManifest,verifyPreparedRecord,verifyPreparedProjection,validatePipelineDescriptor,preparedValueSha256} from './prepared-data-client.mjs?v=portal-v2026.12.03.2';
import {WorkspaceViews} from './workspace-view.mjs';
import {SharedPreparedPipelineClient,pipelineEvidenceBinding} from './shared-prepared-pipeline-client.mjs';
import {PreparedPipelineEvidenceAdapter} from './prepared-pipeline-evidence-adapter.mjs';
import {PreparedAnalysisDataset,collectPreparedAnalysisView} from './prepared-analysis-dataset.mjs';
import {FairnessRoutingModel} from './fairness-routing-model.mjs';
import {QuantumRoutingModel} from './quantum-routing-model.mjs';
import {NativeRoutingMetrics} from './native-routing-metrics.mjs';
import {categoryCellHTML} from './category-presentation.mjs';
import {AnalysisSettings} from './analysis-runtime.mjs';

export async function hydrateSelectedProject({handle,preparedDataset,settings,signal,id,kind}){
  if(!handle.gitSource)return null;
  const projectId=kind==='kernel'?'quantum_kernel':['quantum','overview','explorer'].includes(kind)?'quantum_routing':'quantum_fairness_routing';
  if(typeof handle.projectObject!=='function')throw new Error('Selected Git project-object collection is unavailable.');
  const collected=await handle.projectObject(projectId,{signal}),document=collected.document;
  if(!document.availability.ready)throw new Error(document.availability.reason);
  if(!document.pages[id]?.available||document.pages[id].purpose!==settings.metadata.purpose)
    throw new Error('Selected page has no available native project evidence.');
  const Model={quantum_routing:QuantumRoutingModel,quantum_fairness_routing:FairnessRoutingModel,quantum_kernel:KernelModel}[projectId];
  if(typeof Model.fromProjectJSON!=='function')throw new Error('Trusted local project hydration is not connected.');
  const settingsFactory=({pageKey,snapshot})=>{
    const metadata=preparedDataset.getView(document.pages[pageKey]?.purpose??settings.metadata.purpose).metadata;
    const restored=new AnalysisSettings({projectKey:snapshot.projectKey,analysisKey:snapshot.analysisKey,metadata,initial:snapshot.applied});
    for(const [axis,value] of Object.entries(snapshot.draft??{}))restored.setDraft(axis,value);
    restored.filter.revision=snapshot.revision;
    return restored;
  };
  const model=await Model.fromProjectJSON(document,{preparedDataset,settings,settingsFactory,signal,pageKey:id,pipelineId:document.pipelineId});
  try{
    if(signal?.aborted)throw new DOMException('Project hydration cancelled.','AbortError');
    model.workspaceFor?.(id,{settings});
    return model;
  }catch(error){model.dispose?.();throw error;}
}

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const specs = [
  ['quantum-response','GA','routing','Response & policy gaps','quantum','response'],
  ['quantum-patterns','GA','routing','Threat × replay patterns','quantum','patterns'],
  ['quantum-medium','GA','routing','Recorded endpoint observations','quantum','medium'],
  ['quantum-overview','GA','routing','Evidence overview','overview','overview'],
  ['quantum-explorer','GA','routing','Execution explorer','explorer','explorer'],
  ['learning','DSCI602','routing-learning','Learning and failure diagnosis','learning','learning'],
  ['interactions','DSCI602','routing-interactions','Policy interactions','interactions','interactions'],
  ['service','DSCI602','service-access','Service analysis','service','service'],
  ['fairness-access','DSCI602','service-access','Catalog and evidence explorer','fairness','access'],
  ['spectrum','DSCI602','routing-spectrum','Spectrum model / reward fairness','spectrum','spectrum'],
  ['kernel-response','CSCI739','kernel-readiness','Quantum kernel','kernel','response'],
];

export function dashboardDefinitions() {
  return specs.map(([id,projectKey,purpose,label,kind,view])=>({id,analysisKey:id,projectKey,purpose,label,
    ...(['quantum','interactions'].includes(kind)?{localGrouping:{axis:'population',mode:'single'}}:{}),
    ...(kind==='spectrum'?{batchSize:1024}:{}),
    createClient:client=>new PreparedDisplayClient(['DSCI602','GA'].includes(projectKey)?client:new SharedPreparedPipelineClient({client,nativeClient:client})),
    create:options=>PreparedAnalysisAdapter.open({...options,id,kind,view})}));
}

export class PreparedAnalysisAdapter {
  static async open({handle,settings,signal,id,kind,view,preparedDataset=handle.preparedDataset}) {
    if(pipelineEvidenceBinding(handle)){
      if(['quantum','overview','explorer','learning','interactions','fairness','service','spectrum'].includes(kind))throw new Error('This prepared dataset does not publish the native evidence required by this analysis.');
      return PreparedPipelineEvidenceAdapter.open({handle,settings,signal});
    }
    // Settings already owns an immutable metadata snapshot. Bind charts and
    // selected rows to that same manifest, including the separate context index.
    const metadata=settings.metadata;
    if(metadata.synthetic!==true)validatePipelineDescriptor(metadata);
    await verifyPreparedManifest(metadata,{required:true,signal});
    if(handle.metadata.datasetId!==metadata.datasetId || handle.metadata.revision!==metadata.revision
      || handle.metadata.preparedManifest?.sha256!==metadata.preparedManifest.sha256)throw new Error('Prepared manifest changed before scientific adapter creation.');
    const bindings=metadata.viewBindings,loadedProjections=new Set();
    if(!bindings || typeof bindings!=='object' || !Array.isArray(metadata.experiments)) {
      throw new Error('Published prepared view requires viewBindings and an exact experiment index; the dashboard does not build these from raw results.');
    }
    const loadProjection=async key=>{
      const payload=await handle.projection(key,{signal});
      await verifyPreparedProjection(payload,key,metadata,{signal});
      loadedProjections.add(key);
      return payload;
    };
    const projection=async(key,required=true)=>{
      if(!bindings[key]) {if(required)throw new Error(`Prepared ${key} projection is unavailable for this purpose.`);return null;}
      return loadProjection(bindings[key]);
    };
    let w={m:null,scientific:null,fairness:null,kernel:null,spectrum:null,serviceAnalysis:null,catalog:null,activeAnalysis:()=>id};
    let routingModel=null;
    if(['quantum','overview','explorer','learning','interactions','fairness','service','spectrum'].includes(kind)) {
      if(!preparedDataset)preparedDataset=new PreparedAnalysisDataset({views:[await collectPreparedAnalysisView({metadata,kind,loadProjection})]});
      const input=preparedDataset.getView(metadata.purpose);
      if(preparedDataset.datasetId!==metadata.datasetId||preparedDataset.revision!==metadata.revision||input.metadata.preparedManifest?.sha256!==metadata.preparedManifest.sha256)throw new Error('Prepared dataset and analysis manifest mismatch.');
      await verifyPreparedManifest(input.metadata,{required:true,signal});
      const publicationHashes=await Promise.all([input.metadata.publicationRef??null,metadata.publicationRef??null].map(reference=>preparedValueSha256(reference)));
      if(publicationHashes[0]!==publicationHashes[1])throw new Error('Prepared dataset publication authority mismatch.');
      // Shared datasets may have been collected by another tab. Verification is
      // still the adapter/collector boundary, never the scientific Model.
      for(const [key,payload] of Object.entries(input.projections))if(!loadedProjections.has(key)){
        await verifyPreparedProjection(payload,key,metadata,{signal});loadedProjections.add(key);
      }
      routingModel=await hydrateSelectedProject({handle,preparedDataset,settings,signal,id,kind});
      if(!routingModel){
        routingModel=['quantum','overview','explorer'].includes(kind)?
          new QuantumRoutingModel({analysisKey:id}):new FairnessRoutingModel({analysisKey:id,kind,view});
        await routingModel.bindDataset(preparedDataset,{settings,signal});
      }
      w=routingModel.workspace;
    }
    if(kind==='kernel') {
      const kernelPayload=await projection('kernel');
      w.kernel=kernelPayload.schema==='csci739-saved-route-replay/v1'?new SavedRouteReplayModel(kernelPayload):kernelPayload.schema==='csci739-kernel-evaluation/v1'
        ?new KernelEvaluationModel(kernelPayload)
        :await hydrateSelectedProject({handle,preparedDataset,settings,signal,id,kind})??new KernelModel(kernelPayload);
      if(w.kernel.error)throw new Error(w.kernel.error);
    }
    if(['overview','explorer'].includes(kind)) {
      if(!w.catalog.available)throw new Error('Prepared routing catalog is unavailable.');
      w.workspaceViews=new WorkspaceViews(w.catalog,{sourceSettings:settings.sourceSettings});
      w.explorerState={filters:{},query:'',page:0};
      // Retain existing presentation-only search/page/reset semantics.
      w.setExplorerFilter=(key,value)=>{if(!w.catalog.filterOptions().some(axis=>axis.key===key))return;w.explorerState.filters={...w.explorerState.filters,[key]:value};w.explorerState.page=0;};
      w.searchExplorer=query=>{w.explorerState.query=String(query);w.explorerState.page=0;};
      w.setExplorerPage=page=>{w.explorerState.page=Math.max(0,Number.isInteger(Number(page))?Number(page):0);};
      w.resetExplorer=()=>{w.explorerState={filters:{},query:'',page:0};};
    }
    const loadEndpoint=async(collectionId,signal)=>{
      if(!w.m||w.m.bundle.collections[collectionId]?.pipeline?.loaded!==false)return;
      const binding=metadata.endpointBindings?.find(item=>item.id===collectionId);
      if(!binding)throw new Error('Selected endpoint population has no published projection binding.');
      const payload=await handle.projection(binding.projection,{signal});
      await verifyPreparedProjection(payload,binding.projection,metadata,{signal});
      await loadPreparedPipeline(w.m,collectionId,{fetcher:async()=>new Response(JSON.stringify(payload)),subtle:globalThis.crypto.subtle});
      loadedProjections.add(binding.projection);
    };
    return new PreparedAnalysisAdapter({handle,settings,id,kind,view,workspace:w,metadata,loadedProjections,loadEndpoint,routingModel,preparedDataset});
  }

  constructor({handle,settings,id,kind,view,workspace,metadata,loadedProjections,loadEndpoint,routingModel=null,preparedDataset=null}) {
    this.handle=handle;this.settings=settings;this.id=id;this.kind=kind;this.view=view;this.workspace=workspace;
    this.metadata=metadata;this.routingModel=routingModel;this.preparedDataset=preparedDataset;
    this.nativeMetrics=kind==='quantum'&&view==='response'&&
      new URLSearchParams(globalThis.location?.search??'').get('pipelineSource')==='git'?new NativeRoutingMetrics():null;
    const representedRecords=new Set([...loadedProjections].flatMap(key=>metadata.projections[key].recordIds));
    this.projection=new DashboardExperimentProjection(workspace,{preparedRecords:metadata.experiments});
    this.projection.filters.set(id,settings.filter);
    this.projection.activeKey=id;
    workspace.experiments=this.projection;
    for(const model of [workspace.m,workspace.scientific,workspace.fairness,workspace.kernel,workspace.spectrum,workspace.serviceAnalysis,workspace.catalog].filter(Boolean)) {
      model.experimentFilter=settings.filter;model.experimentProjection=this.projection;
    }
    this.quantum=workspace.m&&kind==='quantum'?new ResearchWorkspace(workspace.m):null;
    workspace.charts=this.quantum?.charts??null;
    // These are context-index records, not one universal measurement column.
    // Native figures and scoped exports retain the actual scientific values.
    this.columns=['quantum','overview','explorer'].includes(kind)?[
      {key:'id',label:'Prepared record'},{key:'population',label:'Source family'},
      {key:'allocator',path:['dimensions','allocator'],label:'Allocator'},
      {key:'replay',path:['dimensions','replay'],label:'Replay'},
      {key:'capacity',path:['dimensions','capacity'],label:'Multiplier'},
      {key:'horizon',path:['dimensions','horizon'],label:'Horizon'},
      {key:'threat',path:['dimensions','threat'],label:'Threat'},
      {key:'policy',path:['dimensions','policy'],label:'Policy'}
    ]:[{key:'id',label:'Prepared context'},{key:'population',label:'Source population'},{key:'grain',label:'Observation unit'}];
    // Existing domain objects own all metric/group calculations. The streaming
    // reducer gates presentation on complete query validation, not a new mean.
    this.reducer={initial:()=>null,add:async(state,record,context)=>{
      if(context.metadata.preparedManifest?.sha256!==metadata.preparedManifest.sha256)throw new Error('Analysis and chart prepared manifest mismatch.');
      if(!representedRecords.has(record.id))throw new Error('Selected record is not represented by a bound chart projection.');
      await verifyPreparedRecord(record,metadata,{signal:context.signal});
      if(record.kind==='endpoint'&&['quantum','interactions'].includes(kind))await loadEndpoint(record.collectionId,context.signal);
      return state;
    },finish:(_state,context)=>{
      if(context.metadata.preparedManifest?.sha256!==metadata.preparedManifest.sha256)throw new Error('Analysis and chart prepared manifest mismatch.');
      this.projection.apply({commit:false});
      const status=kind==='explorer'&&this.workspace.catalog?.mode==='prepared-routing'?
        this.projection.coverage('overview'):this.projection.status(kind);
      const result={available:context.selectedCount>0&&status.available,reason:status.reason??'',selectedCount:context.selectedCount};
      if(this.nativeMetrics&&result.available){
        const panels=this.routingModel?.presentationPanels?.()?.panels;
        const models=panels?.length?panels.map(panel=>panel.model):[this.workspace.m];
        return this.nativeMetrics.prepare(models,{signal:context.signal}).then(()=>{
          result.metricCalculation={...this.nativeMetrics.calculator};
          if(!panels?.length)this.workspace.m.nativeMetrics=this.nativeMetrics;
          return this.routingModel?this.routingModel.setResult(result):result;
        });
      }
      return this.routingModel?this.routingModel.setResult(result):result;
    }};
  }

  render(snapshot) {
    if(snapshot.status!=='complete')return '';
    if(!snapshot.result?.available)return `<section class="card" role="status"><h2>Selected evidence coverage</h2><p>${esc(snapshot.result?.reason??'This scientific measurement is unavailable for the selected evidence.')}</p></section>`;
    const w=this.workspace;
    if(this.kind==='quantum')return this.renderQuantum();
    if(['learning','interactions'].includes(this.kind))return new ScientificViews(this.kind==='learning'?this.routingModel.getLearningData():this.routingModel.getPolicyData()).render();
    if(this.kind==='fairness'){const model=this.routingModel.getCatalogData(),views=new FairnessViews(model.viewModel());views.experimentFilter=model.experimentFilter;return views.render(model.state,{draft:model.draft,pending:model.pending});}
    if(this.kind==='service')return new ServiceAnalysisViews(this.routingModel.getServiceData()).render();
    if(this.kind==='spectrum')return new SpectrumFairnessViews(this.routingModel.getSpectrumData()).render();
    if(this.kind==='kernel')return new KernelViews(w.kernel.viewModel()).render();
    if(this.kind==='overview')return w.workspaceViews.overview();
    if(this.kind==='explorer')return w.workspaceViews.explorer(w.explorerState);
    return '';
  }

  renderQuantum(){
    const presentation=this.routingModel?.presentationPanels?.();
    if(!presentation)return (this.view==='medium'?this.quantum.mediumView():this.view==='patterns'?this.quantum.patternsView():this.quantum.responseView())+this.quantum.focusedPanels();
    const separate=presentation.replayGrouping!=='grouped',modes=presentation.replayOptions??[];
    const controls=separate&&modes.length>1?`<div class="routing-replay-tools" role="group" aria-label="Replay presentation">${modes.map(option=>{const mode=typeof option==='string'?option:option.mode??option.value??option.id??option.replay,visible=typeof option==='object'&&typeof option.visible==='boolean'?option.visible:presentation.panels.some(panel=>panel.replay===mode&&panel.visible!==false);return `<button type="button" data-runtime-routing-replay="${esc(mode)}" aria-pressed="${visible}" class="routing-replay-toggle ${visible?'active':'hidden-replay'}">Replay ${esc(mode)} · ${visible?'shown':'hidden'}</button>`;}).join('')}<small>Display only · the top replay filter controls the selected source data</small></div>`:'';
    const panels=presentation.panels.filter(panel=>panel.visible!==false);
    const responseMetrics=new Map([...(this.renderedQuantumPanels??[])].map(([id,workspace])=>[id,workspace.m.responseMetric??'performance']));
    this.renderedQuantumPanels=new Map();
    const figures=panels.map(panel=>{
      if(this.nativeMetrics)panel.model.nativeMetrics=this.nativeMetrics;
      if(this.view==='response'&&responseMetrics.has(String(panel.id)))panel.model.setResponseMetric(responseMetrics.get(String(panel.id)));
      const display=new ResearchWorkspace(panel.model),workspace={...this.workspace,m:panel.model,charts:display.charts};
      this.renderedQuantumPanels.set(String(panel.id),workspace);
      const charts=(this.view==='medium'?display.mediumView():this.view==='patterns'?display.patternsView():display.responseView())+display.focusedPanels();
      const excluded=panel.support?.excludedScales??[],included=panel.support?.scales??panel.model.positions??[];
      const metric=this.view==='response'?`<label class="focus-controls" for="routing-response-metric-${esc(panel.id)}">Chart metric <select id="routing-response-metric-${esc(panel.id)}" data-response-metric aria-label="Response chart metric">${panel.model.responseMetricOptions.map(option=>`<option value="${esc(option.id)}" ${option.id===(panel.model.responseMetric??'performance')?'selected':''} ${option.available?'':'disabled'}>${esc(option.label)}${option.available?'':' — unavailable inputs'}</option>`).join('')}</select></label>`:'';
      return `<section data-routing-panel="${esc(panel.id)}" class="routing-cohort-panel"><div class="routing-cohort-heading"><div class="chart-heading"><h2>${panel.held?.allocator?categoryCellHTML('allocator',panel.held.allocator)+' · ':''}${esc(panel.label)}</h2>${metric}</div><p>${included.map(scale=>categoryCellHTML('scale',scale)).join(' ')} · ${esc(panel.recordCount??0)} selected prepared records</p>${excluded.length?`<p role="note">The grouped mean uses matched replay support. ${excluded.map(scale=>'×'+esc(scale)).join(' / ')} has no matched T/Tb scale pair and is not included in that mean; its original cells remain inspectable separately.</p>`:''}<details data-disclosure="routing-method-${esc(panel.id)}"><summary>Aggregation and source support</summary><p>${esc(panel.method??presentation.method??'Original recorded routing observations')}</p></details></div>${charts}</section>`;
    }).join('');
    return controls+(figures||'<section class="card" role="status"><p>Replay panels are hidden. Turn on T or Tb above to display the selected recorded data.</p></section>');
  }

  // Existing chart interactions are bound by legacy-analysis-interactions.mjs;
  // this adapter does not reinterpret source-array or domain UI protocols.
  handleAction(){return false;}
  dispose(){this.nativeMetrics?.dispose();this.nativeMetrics=null;this.routingModel?.dispose();this.routingModel=null;this.preparedDataset=null;this.workspace=null;this.quantum=null;this.projection=null;this.handle=null;}
}
