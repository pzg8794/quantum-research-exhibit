// One filtering implementation with an independent query instance per analysis.
// This adapter reads metadata and original identifiers; it creates no observations.
import {ExperimentFilter,ALL,UNKNOWN,normalizeFilterValue as norm} from './experiment-filter.mjs';
import {routingCohorts} from './routing-grouping.mjs';

const contextAxes={frames:'horizon',allocator:'allocator',base_frames:'baseFrames',frame_step:'frameStep',runs:'scheduleSize',cap_type:'replay',env_type:'environment',block:'block',experiment:'run'};
const learningAxes={learningTopology:'topology',learningNetworkScale:'networkScale',learningAllocator:'allocator',learningReplay:'replay',learningMultiplier:'capacity',learningHorizon:'horizon',learningBlock:'block',learningEnvironment:'environment'};
const val=(axis,value)=>value===ALL?ALL:norm(axis,value);
const same=(axis,a,b)=>val(axis,a)===val(axis,b);
const unique=values=>[...new Set(values)];
const defined=object=>Object.fromEntries(Object.entries(object).filter(([,v])=>v!==undefined));
const rowsOf=c=>(c?.members??[]).map(values=>Object.fromEntries(c.member_columns.map((key,i)=>[key,values[i]])));

export class DashboardExperimentProjection {
  constructor(workspace,{preparedRecords=null}={}){
    this.workspace=workspace;
    this.preparedRecords=preparedRecords;
    this.filters=new Map();this.analysisState=new Map();this.activeKey=null;this.catalogRecords=[];
    this.statuses={};this.appliedRevision=-1;
    const m=workspace.m,c=m?.bundle.collections[m._role];
    this.initialQuantum=c?{population:'endpoint:'+m._role,...Object.fromEntries(Object.entries(contextAxes).filter(([field])=>c.held_context_fields.includes(field)).map(([field,axis])=>[axis,val(axis,m._contextDraft[field])]))}:{};
    this.initialQuantumCapture=m?m._capture():null;
    this.initialKernelState=workspace.kernel?{state:structuredClone(workspace.kernel.state),draft:structuredClone(workspace.kernel.draft),selection:structuredClone(workspace.kernel.selection),draftSelection:structuredClone(workspace.kernel.draftSelection)}:null;
    this.initialFairnessState=workspace.fairness?{state:structuredClone(workspace.fairness.state),draft:structuredClone(workspace.fairness.draft),pending:workspace.fairness.pending}:null;
    this.refresh();
    for(const [key,model]of [['quantum-response',m],['quantum-explorer',workspace.catalog],['learning',workspace.scientific],['spectrum',workspace.spectrum],['fairness-access',workspace.fairness],['service',workspace.serviceAnalysis],['kernel-response',workspace.kernel]])if(model){model.experimentFilter=this.filterFor(key);model.experimentProjection=this;}
    this.activate(workspace.activeAnalysis?.()??'quantum-response');
  }

  kind(key){return key==='quantum-overview'?'overview':key==='quantum-explorer'?'explorer':key?.startsWith('quantum-')?'quantum':key?.startsWith('fairness-')?'fairness':key?.startsWith('kernel-')?'kernel':key;}
  initialFor(key){
    if(['learning','interactions'].includes(key)&&this.workspace.scientific?.family==='quantum-routing')return {};
    if(key==='quantum-response'||key==='quantum-patterns')return {...this.initialQuantum};
    if(key==='quantum-medium'){const id=Object.entries(this.workspace.m.bundle.collections).find(([,c])=>c.view_role!=='replay')?.[0];return id?{population:'endpoint:'+id}:{};}
    if(key==='learning'){const s=this.workspace.scientific,id=s.activeTemporalId;return {population:this.populationForTemporal(id)};}
    if(key==='interactions')return {population:'endpoint:'+this.workspace.scientific.state.interactionCollection};
    if(key==='spectrum')return {tier:this.workspace.spectrum?.state.tier??ALL};
    return {};
  }
  filterFor(key){
    if(typeof key!=='string'||!key)throw new TypeError('Analysis identity is required');
    if(!this.filters.has(key))this.filters.set(key,new ExperimentFilter({records:this.catalogRecords,initial:this.initialFor(key)}));
    return this.filters.get(key);
  }
  get filter(){return this.filterFor(this.activeKey??'quantum-response');}
  activate(key){
    if(this.activeKey===key)return this.filter;
    const w=this.workspace;
    if(this.activeKey){const kind=this.kind(this.activeKey);if(kind==='quantum')this.analysisState.set(this.activeKey,{capture:w.m._capture()});if(['learning','interactions'].includes(kind))this.analysisState.set(this.activeKey,{state:{...structuredClone(w.scientific.state),view:kind},draft:structuredClone(w.scientific.draft)});if(kind==='kernel')this.analysisState.set(this.activeKey,{state:{...structuredClone(w.kernel.state),screen:this.activeKey.slice(7)},draft:structuredClone(w.kernel.draft),selection:structuredClone(w.kernel.selection),draftSelection:structuredClone(w.kernel.draftSelection)});if(kind==='fairness')this.analysisState.set(this.activeKey,{state:{...structuredClone(w.fairness.state),screen:this.activeKey.slice(9)},draft:structuredClone(w.fairness.draft),pending:w.fairness.pending});}
    this.activeKey=key;
    const kind=this.kind(key),filter=this.filterFor(key),model={quantum:w.m,overview:w.catalog,explorer:w.catalog,learning:w.scientific,interactions:w.scientific,spectrum:w.spectrum,service:w.serviceAnalysis,fairness:w.fairness,kernel:w.kernel}[kind];
    if(model){model.experimentFilter=filter;model.experimentProjection=this;}
    if(kind==='fairness'&&w.fairnessViews)w.fairnessViews.experimentFilter=filter;
    w.experimentFilter=filter;
    const saved=this.analysisState.get(key);if(saved?.state&&['learning','interactions'].includes(kind)){w.scientific.state={...structuredClone(saved.state),view:kind};w.scientific.draft=structuredClone(saved.draft);}
    if(kind==='kernel'){const snapshot=saved??this.initialKernelState;if(snapshot){w.kernel.state={...structuredClone(snapshot.state),screen:key.slice(7)};w.kernel.draft={...structuredClone(snapshot.draft),screen:key.slice(7)};w.kernel.selection=structuredClone(snapshot.selection);w.kernel.draftSelection=structuredClone(snapshot.draftSelection);}}
    if(kind==='fairness'){const snapshot=saved??this.initialFairnessState;if(snapshot){w.fairness.state={...structuredClone(snapshot.state),screen:key.slice(9)};w.fairness.draft=structuredClone(snapshot.draft);w.fairness.pending=snapshot.pending;}}
    this.apply({commit:false,restore:true});
    return filter;
  }

  refresh(){
    // DASH-01: the prepared-data publisher owns the experiment index. The app
    // consumes that index without deriving/hosting another dataset. The legacy
    // branch remains for unchanged source-model regression tests only.
    if(this.preparedRecords!==null){
      this.catalogRecords=this.preparedRecords;
      this.temporalPopulations=new Map(this.preparedRecords.filter(record=>record.temporalId).map(record=>[record.temporalId,record.population]));
      for(const filter of this.filters.values())filter.replaceRecords(this.preparedRecords);
      return;
    }
    const w=this.workspace,records=[],collections=w.m.bundle.collections,cache=w.scientific?.temporalCache??new Map();
    this.temporalPopulations=new Map();
    // Exact run-set identity is the only automatic temporal/endpoint link.
    for(const [id,payload]of cache){
      const runs=new Set((payload.observations??[]).map(row=>row.run_id).filter(Boolean));
      const matches=Object.entries(collections).filter(([,c])=>{const other=new Set(rowsOf(c).map(row=>row.run_id).filter(Boolean));return runs.size>0&&runs.size===other.size&&[...runs].every(run=>other.has(run));});
      this.temporalPopulations.set(id,matches.length===1?'endpoint:'+matches[0][0]:'temporal:'+id);
    }
    for(const [id,c]of Object.entries(collections)){
      const temporal=[...cache].find(([key])=>this.temporalPopulations.get(key)==='endpoint:'+id)?.[1];
      const tc=temporal?.context,memberRows=w.m._rows[id]??rowsOf(c);
      for(const context of c.contexts??[]){
        const members=memberRows.filter(row=>String(row.context)===String(context.id));
        const dims=defined({...Object.fromEntries(Object.entries(context.held).flatMap(([field,value])=>contextAxes[field]?[[contextAxes[field],value]]:[])),
          topology:c.source_facts?.topology,networkScale:tc?JSON.stringify([tc.nodes??null,tc.routes??null]):c.source_facts?.networkScale,
          threat:c.expected_threats,policy:c.policies,
          ...(tc?{allocator:tc.allocator,replay:tc.replay,capacity:tc.multiplier,horizon:tc.horizon,environment:tc.environment??tc.env_type}:{}),
          run:unique(members.map(row=>row.experiment).filter(v=>v!==null&&v!==undefined&&v!==''))});
        if(!dims.run.length)delete dims.run;
        if(!tc&&context.scales?.length)dims.capacity=context.scales;
        records.push({id:'endpoint:'+id+':'+context.id,population:'endpoint:'+id,label:c.label??c.source_id,dimensions:dims,kind:'endpoint',collectionId:id,contextId:context.id});
      }
    }
    for(const descriptor of w.m.bundle.temporalPipelines??[]){
      const p=cache.get(descriptor.id),population=this.temporalPopulations.get(descriptor.id)??'temporal:'+descriptor.id;
      if(!p){records.push({id:'temporal:'+descriptor.id+':unloaded',population,label:descriptor.label,dimensions:{},kind:'temporal-unloaded',temporalId:descriptor.id});continue;}
      const c=p.context??{},blocks=unique(p.observations.map(row=>row.block));
      for(const block of blocks)records.push({id:'temporal:'+descriptor.id+':'+block,population,label:population.startsWith('endpoint:')?(collections[population.slice(9)]?.label??collections[population.slice(9)]?.source_id):descriptor.label,
        dimensions:defined({topology:c.source_facts?.topology??c.topology,networkScale:JSON.stringify([c.nodes??null,c.routes??null]),allocator:c.allocator,replay:c.replay,capacity:c.multiplier,horizon:c.horizon,block,environment:c.environment??c.env_type,threat:p.threats.map(t=>t.id),policy:p.policies.filter(policy=>policy.role!=='reference').map(policy=>policy.id)}),kind:'temporal',temporalId:descriptor.id});
    }
    // A receipt can link a report population to an endpoint family. Condition
    // names alone never establish that link; canonical/alternative lineage stays.
    const receipts=new Map();
    for(const [id,c]of Object.entries(collections))for(const row of w.m._rows[id]??rowsOf(c))if(row.completion_sha256){if(!receipts.has(row.completion_sha256))receipts.set(row.completion_sha256,new Set());receipts.get(row.completion_sha256).add(id);}
    for(const report of w.spectrum?.reports??[]){
      const linked=receipts.get(report.lineage?.source_receipt_sha256),population=linked?.size===1?'endpoint:'+ [...linked][0]:'reward:'+report.id;
      for(const [i,context]of (report.expected_contexts??unique(report.observations.map(row=>JSON.stringify([row.allocator,row.experiment_id,row.horizon_frames]))).map(key=>{const [allocator,experiment_id,horizon_frames]=JSON.parse(key);return {allocator,experiment_id,horizon_frames};})).entries())
        records.push({id:'reward:'+report.id+':'+i,population,label:population.startsWith('endpoint:')?(collections[population.slice(9)]?.label??collections[population.slice(9)]?.source_id):report.id,
          dimensions:defined({tier:report.tier,replay:report.replay,capacity:report.capacity_scale,allocator:context.allocator,horizon:context.horizon_frames,run:context.experiment_id,threat:report.expected_threats??unique(report.observations.map(row=>row.threat)),policy:report.expected_models??unique(report.observations.map(row=>row.model))}),kind:'reward',reportId:report.id,canonical:report.canonical});
    }
    for(const run of w.fairness?.feed?.runs??[])records.push({id:'service:'+run.id,population:'service:'+run.id,label:run.label,dimensions:{tier:run.foundation,catalog:run.id},kind:'service',catalogId:run.id});
    records.push({id:'kernel:source',population:'kernel:source',label:'Quantum kernel · source readiness',dimensions:{},kind:'kernel',readiness:true});
    for(const cell of w.catalog?.store?.catalog??[])records.push({id:'catalog:'+cell.id,population:'catalog:'+cell.id,label:cell.id,dimensions:defined({tier:cell.tier,replay:cell.replay,capacity:cell.capacity,allocator:cell.allocator,environment:cell.environment??cell.campaign_environment,networkScale:cell.nodes==null&&cell.routes==null?undefined:JSON.stringify([cell.nodes??null,cell.routes??null])}),kind:'catalog',cellId:cell.id});
    this.catalogRecords=records;
    for(const filter of this.filters.values())filter.replaceRecords(records);
  }

  records(view){
    const kinds={quantum:['endpoint'],interactions:['endpoint'],learning:['temporal','temporal-unloaded'],spectrum:['reward'],service:['service'],fairness:['service'],kernel:['kernel'],explorer:['catalog'],overview:['endpoint','catalog','reward','service','temporal','kernel']}[view]??[];
    if(view==='explorer'&&this.workspace.catalog?.mode==='prepared-routing')return this.filter.records.filter(record=>record.kind==='endpoint');
    if(['service','fairness'].includes(view)&&this.workspace.fairness?.family==='quantum-routing')return this.filter.records.filter(record=>record.kind==='quantum-fairness');
    if(['learning','interactions'].includes(view)&&this.workspace.scientific?.family==='quantum-routing')return this.filter.records.filter(record=>record.kind==='quantum-fairness'||(view==='learning'&&this.workspace.scientific.preparedRecordIds?.has(record.id)));
    return this.filter.records.filter(record=>kinds.includes(record.kind)&&(view!=='spectrum'||record.canonical));
  }
  coverage(view){
    const records=this.records(view),matched=this.filter.select(records),coverage=this.filter.coverage(records);
    return {...coverage,records:matched,populations:unique(matched.map(record=>record.population)),available:matched.length>0,reason:matched.length?'':coverage.unavailableAxes.length?'Selected dimensions are not recorded for this analysis: '+coverage.unavailableAxes.join(', ')+'.':'No measurements in this analysis match the applied experiment selection.'};
  }
  status(view){
    const status=this.statuses[view]??this.coverage(view);
    // The prepared routing Model resolves exact compatible cohorts after the
    // shared query. Its population=All may contain replay and literal Medium
    // sources together, so the legacy one-family view guard cannot preempt it.
    if(view==='quantum'&&status.available&&!this.workspace.routingModel){
      const families=unique(status.records.map(record=>record.collectionId));
      if(families.length===1){const c=this.workspace.m.bundle.collections[families[0]],blockSource=c.view_role!=='replay'&&families[0]!=='replay';
        if(!this.workspace.m.recordedObservationMode&&blockSource!==(this.workspace.m.view==='medium'))return {...status,available:false,reason:blockSource?'The selected population contains original-block observations. Open Recorded observations to inspect the same selection.':'The selected population contains replay endpoint observations. Open Response or Patterns, or select an original-block population in the shared settings.'};
      }
    }
    return status;
  }
  exportSelection(view,payload){
    const status=this.status(view);if(!status.available&&view!=='kernel')throw new Error(status.reason||'No matching evidence for this analysis');
    return {...payload,experiment_analysis_id:this.activeKey,experiment_selection:{...this.filter.applied},experiment_selection_revision:this.filter.revision,
      experiment_coverage:{matched:status.matched,total:status.total,populations:status.populations,unavailableAxes:status.unavailableAxes,reason:status.reason}};
  }
  setDraft(axis,value){return this.filter.setDraft(axis,value);}
  clearDraft(){for(const key of Object.keys(this.filter.draft))this.filter.setDraft(key,ALL);}
  populationForTemporal(id){return this.temporalPopulations.get(id)??'temporal:'+id;}
  endpointRows(id,selection=this.filter.applied){
    const records=this.filter.select(this.filter.records.filter(record=>record.kind==='endpoint'&&record.collectionId===id),selection),contexts=new Set(records.map(record=>String(record.contextId)));
    return (this.workspace.m._rows[id]??[]).filter(row=>contexts.has(String(row.context))&&
      (selection.run===ALL||same('run',row.experiment,selection.run))&&
      (selection.threat===ALL||same('threat',row.threat,selection.threat))&&
      (selection.policy===ALL||same('policy',row.policy,selection.policy))&&
      (selection.capacity===ALL||row.scale===null||row.scale===undefined||same('capacity',row.scale,selection.capacity)));
  }
  async prepare(fetchTemporal,fetchEndpoint){
    if(['learning','interactions'].includes(this.kind(this.activeKey))&&this.workspace.scientific?.family==='quantum-routing'){this.refresh();return;}
    const selection={...this.filter.draft},pop=selection.population;
    // Resolve the complete requested temporal set before applying it. An unloaded
    // descriptor has no measured axes yet, so All must inspect it, not discard it.
    if(this.kind(this.activeKey)==='learning'){
      this.temporalLoadFailures=new Map();
      const descriptors=this.workspace.m.bundle.temporalPipelines??[];
      const ids=descriptors.filter(d=>pop===ALL||pop===this.populationForTemporal(d.id)).map(d=>d.id);
      for(const id of ids)if(!this.workspace.scientific.temporalCache.has(id)){
        try{await fetchTemporal(id);}catch(error){this.temporalLoadFailures.set(id,error.message);}
      }
    }else if(pop.startsWith('temporal:')){const id=pop.slice(9);if(!this.workspace.scientific.temporalCache.has(id))await fetchTemporal(id);}
    if(pop.startsWith('endpoint:')){const id=pop.slice(9);if(this.workspace.m.bundle.collections[id]?.pipeline?.loaded===false)await fetchEndpoint(id);}
    this.refresh();
  }
  apply({commit=true,restore=false}={}){
    if(commit)this.filter.applyDraft();this.refresh();
    this.restoring=restore;
    for(const view of ['quantum','interactions','learning','spectrum','service','fairness','kernel','explorer','overview'])this.statuses[view]=this.coverage(view);
    const kind=this.kind(this.activeKey);
    for(const [view,project]of [['quantum',()=>this.#quantum()],['learning',()=>this.#learning()],['interactions',()=>this.#interactions()],['spectrum',()=>this.#spectrum()],['service',()=>this.#service()],['fairness',()=>this.#service()]]){
      if(view!==kind)continue;
      try{project();}catch(error){this.#unavailable(view,'The selected evidence could not be projected: '+error.message);if(view==='service')this.#unavailable('fairness',this.statuses.service.reason);}
    }
    this.appliedRevision=this.filter.revision;
    this.restoring=false;
  }
  #unavailable(view,reason){this.statuses[view]={...this.statuses[view],available:false,reason};}
  #native(axis,rawValues){const selected=this.filter.applied[axis];return selected===ALL?ALL:rawValues.find(value=>same(axis,value,selected));}
  #quantum(){
    const w=this.workspace,status=this.statuses.quantum;if(!status.available)return;
    const selected=this.filter.applied,allRecords=status.records,cohorts=routingCohorts(w.m.bundle.collections,allRecords,{view:w.m.view});
    const cohort=cohorts.find(item=>item.id===w.routingCohortId)??cohorts[0];
    if(!cohort){this.#unavailable('quantum','No exact routing cohort matches the selected prepared records.');return;}
    w.routingCohortId=cohort.id;
    const records=allRecords.filter(record=>cohort.collections.includes(record.collectionId));
    const panels=[];
    for(const [index,id] of cohort.collections.entries()){
      const c=w.m.bundle.collections[id],sourceRecords=records.filter(record=>record.collectionId===id);
      if(c.pipeline?.loaded===false){this.#unavailable('quantum','Selected source is indexed. Load comparison to verify and load its measurements.');return;}
      const model=w.routingModel?.panelModel(id,this.filter.revision,{primary:index===0})??w.m;
      const selection=Object.fromEntries(c.held_context_fields.map(field=>[field,contextAxes[field]?this.#native(contextAxes[field],unique(c.contexts.map(context=>context.held[field]))):ALL]));
      const contexts=new Set(sourceRecords.map(record=>record.contextId)),context=c.contexts.find(item=>contexts.has(item.id));
      if(!context||Object.values(selection).some(value=>value===undefined)){this.#unavailable('quantum','No original source context satisfies the shared selection.');return;}
      const ids=new Set(sourceRecords.map(record=>record.id));
      model._projectionRows??={};model._projectionRows[id]=(model._rows[id]??[]).filter(row=>{
        if(Array.isArray(row.preparedRecordIds)&&row.preparedRecordIds.length)return row.preparedRecordIds.some(recordId=>ids.has(recordId));
        return contexts.has(row.context)&&(selected.run===ALL||same('run',row.experiment,selected.run));
      });
      // Exact selected contexts govern horizon plots even if Run is All. A
      // selected horizon must not expand into unselected source rows.
      model._projectionContextIds??={};model._projectionContextIds[id]=contexts;
      model._activate(id,context.id,index===0?(this.restoring?(this.analysisState.get(this.activeKey)?.capture??structuredClone(this.initialQuantumCapture)):model._capture()):null,selection);
      if(c.view_role==='replay'||id==='replay')model._replayRole=id;
      for(const [axis,field,options]of [['threat','threats',model.data.threats.map(item=>item.id)],['policy','policies',model.data.policies.map(item=>item.id)],['capacity','capacities',model.data.capacities]]){
        const values=selected[axis]===ALL?options:options.filter(value=>same(axis,value,selected[axis]));model.draft[field]=[...values];model.applied[field]=[...values];
      }
      model.threatScope='all';model.mediumThreatScope='all';model.capacityScope='all';
      model.experimentFilter=this.filter;model.experimentProjection=this;
      panels.push({id,replay:c.source_group?.cap_type??(c.view_role==='medium'||id==='medium'?'literal-medium':'unclassified'),
        label:c.label??c.source_id??id,held:c.source_group??context.held,model,recordIds:[...ids],recordCount:ids.size});
    }
    w.routingModel?.configurePresentation({appliedReplay:selected.replay});
    w.routingModel?.setNativePanels(panels,{revision:this.filter.revision});
    this.statuses.quantum={...status,records,cohort:{id:cohort.id,collections:[...cohort.collections],paired:cohort.paired,
      recordCount:records.length,commonScales:[...cohort.commonScales],commonHorizons:[...cohort.commonHorizons]}};
  }
  #learning(){
    const s=this.workspace.scientific,status=this.statuses.learning;if(!s)return;
    if(s.family==='quantum-routing'){if(status.available)s.setPreparedSelection(status.records.map(r=>r.id),this.filter.select(this.records('learning'),{...this.filter.applied,policy:ALL}).map(r=>r.id));return;}
    s.endpointLearningSelection=null;
    if(!status.available){
      const records=this.records('interactions').filter(record=>{const c=this.workspace.m.bundle.collections[record.collectionId];return c?.view_role==='replay'||record.collectionId==='replay';});
      const matched=this.filter.select(records);
      if(matched.length){
        s.temporalSelection=null;
        s.endpointLearningSelection={query:{...this.filter.applied},collections:unique(matched.map(r=>r.collectionId)).map(id=>({id,contextIds:matched.filter(r=>r.collectionId===id).map(r=>r.contextId)}))};
        this.statuses.learning={...this.filter.coverage(records),records:matched,populations:unique(matched.map(r=>r.population)),available:true,evidenceKind:'endpoint',reason:'Recorded endpoint performance is available for this selection. Original horizons are not within-run temporal traces; zero-outcome and availability diagnostics are not recorded in this source.'};
      }
      return;
    }
    const ids=unique(status.records.map(record=>record.temporalId));
    s.temporalSelection=null;
    if(this.filter.applied.population===ALL||ids.length>1){
      const descriptors=this.workspace.m.bundle.temporalPipelines??[];
      // Include failed/unloaded sources even under axis filters: their absence
      // cannot prove a nonmatching condition. The group reports that uncertainty.
      const unresolved=descriptors.filter(d=>!s.temporalCache.has(d.id)).map(d=>d.id);
      s.temporalSelection={ids:unique([...ids,...unresolved]),query:{...this.filter.applied},
        blocksById:Object.fromEntries(ids.map(id=>[id,status.records.filter(r=>r.temporalId===id&&r.kind==='temporal').map(r=>String(r.dimensions.block))])),
        failures:Object.fromEntries(this.temporalLoadFailures??[])};
      status.reason='Selected temporal evidence is summarized within each original source group. Equal-weight block means; source histories remain inspectable.';
      return;
    }
    const id=ids[0],payload=s.temporalCache.get(id);
    if(!payload){this.#unavailable('learning','The temporal population is indexed. Load comparison to verify and load its recorded windows.');return;}
    const pendingMetric=s.draft.learningMetric,diagnostic={state:s.state.selectedPolicyId,draft:s.draft.selectedPolicyId};
    if(s.activeTemporalId!==id&&!s.activateTemporalPipeline(id,payload)){this.#unavailable('learning','Selected temporal data did not pass its existing validation.');return;}
    const q=this.filter.applied,controls=s.controls;
    if(controls.learningMetrics.some(metric=>metric.id===pendingMetric))s.draft.learningMetric=pendingMetric;
    const validDiagnostic=value=>value===ALL||controls.q07Learners.some(policy=>policy.id===value);
    if(validDiagnostic(diagnostic.state))s.state.selectedPolicyId=diagnostic.state;
    if(validDiagnostic(diagnostic.draft))s.draft.selectedPolicyId=diagnostic.draft;
    for(const axis of controls.learningAxes){const key=learningAxes[axis.key],value=q[key]===ALL?ALL:axis.options.find(option=>same(key,option.value,q[key]))?.value;s.state[axis.key]=s.draft[axis.key]=value??ALL;}
    const threat=q.threat===ALL?ALL:controls.q07Threats.find(option=>same('threat',option.id,q.threat))?.id;
    if(threat===undefined){this.#unavailable('learning','The selected threat has no temporal measurements in this population.');return;}s.state.threatId=s.draft.threatId=threat;
  }
  #interactions(){
    const s=this.workspace.scientific,status=this.statuses.interactions;if(!s||!status.available)return;
    if(s.family==='quantum-routing'){s.setPreparedSelection(status.records.map(r=>r.id),this.filter.select(this.records('interactions'),{...this.filter.applied,policy:ALL}).map(r=>r.id));return;}
    const families=unique(status.records.filter(record=>this.workspace.m.bundle.collections[record.collectionId]?.view_role==='replay'||record.collectionId==='replay').map(record=>record.collectionId));
    if(!families.length){this.#unavailable('interactions','This population has no replay endpoint comparison.');return;}
    if(families.some(id=>this.workspace.m.bundle.collections[id]?.pipeline?.loaded===false)){this.#unavailable('interactions','A selected endpoint family is not loaded.');return;}
    const m=this.workspace.m,run=this.filter.applied.run;m._projectionRows??={};m._projectionContextIds??={};
    for(const family of families){m._projectionRows[family]=(m._rows[family]??[]).filter(row=>run===ALL||same('run',row.experiment,run));m._projectionContextIds[family]=new Set(status.records.filter(record=>record.collectionId===family).map(record=>record.contextId));}
    s.interactionSelection={collections:families,query:{...this.filter.applied}};
    const id=families[0];
    const localFields=['interactionSupportMode'],localState=Object.fromEntries(localFields.map(field=>[field,s.state[field]])),localDraft=Object.fromEntries(localFields.map(field=>[field,s.draft[field]]));
    s.setState('interactionCollection',id);
    s.setState('mainPosition',ALL);
    s.applyDraft();
    const after=s.controls,valid={interactionSupportMode:after.supportModes.map(o=>o.value),mainPosition:after.mainPositions.map(o=>o.key),scheduleThreatId:after.scheduleThreats.map(o=>o.id),scheduleGroup:after.scheduleGroups.map(o=>o.key),scheduleReplayType:after.scheduleReplayTypes,scheduleScale:after.scheduleScales};
    for(const field of localFields){if(valid[field].some(value=>String(value)===String(localState[field])))s.state[field]=localState[field];if(valid[field].some(value=>String(value)===String(localDraft[field])))s.draft[field]=localDraft[field];}
  }
  #spectrum(){
    const s=this.workspace.spectrum,status=this.statuses.spectrum;if(!s||!status.available)return;
    const q=this.filter.applied;
    // Projection inputs are derived from the one committed snapshot; scientific
    // reducers still enforce the original report/lineage support contract.
    const next={...s.state,lineage:'canonical',report:ALL,tier:q.tier,replay:q.replay,scale:q.capacity,allocator:q.allocator,threat:q.threat,horizon:q.horizon,model:q.policy,run:q.run,reportIds:unique(status.records.map(record=>record.reportId))};
    const model=q.policy===ALL?ALL:s.policies.find(p=>same('policy',p.id,q.policy))?.id;
    next.model=model??q.policy;
    next.threat=q.threat===ALL?ALL:unique(status.records.flatMap(record=>record.dimensions.threat??[])).find(t=>same('threat',t,q.threat))??q.threat;
    s.sharedReportIds=new Set(status.records.map(record=>record.reportId));
    s.state=next;s.draft={...next};
  }
  #service(){
    const w=this.workspace,status=this.statuses.service;
    if(!status.available)return;
    if(w.fairness?.family==='quantum-routing'){
      const comparisons=this.filter.select(this.records('service'),{...this.filter.applied,policy:ALL});
      w.fairness.setPreparedSelection(status.records.map(record=>record.id),comparisons.map(record=>record.id));
      return;
    }
    const ids=unique(status.records.map(record=>record.catalogId));
    const eligible=(w.fairness.catalogs??[]).filter(run=>ids.includes(run.id));
    if(!eligible.length){this.#unavailable('service','No accepted reservation comparison member matches the shared selection.');this.#unavailable('fairness',this.statuses.service.reason);return;}
    const catalog=ids.length===1?ids[0]:'all';
    if(this.kind(this.activeKey)==='fairness'){w.fairness.sharedCatalogIds=new Set(ids);w.fairness.setState('catalog',catalog);}
    if(this.kind(this.activeKey)==='service'&&w.serviceAnalysis){w.serviceAnalysis.setState('catalog',catalog);w.serviceAnalysis.sharedCatalogIds=new Set(ids);}
  }
}
