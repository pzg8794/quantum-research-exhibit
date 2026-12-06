import {kernelFixture} from './kernel-fixture.mjs';
import {createProjectObject,validateProjectObject,assertProjectDataset} from './project-object-contract.mjs';
import {AnalysisSettings} from './analysis-runtime.mjs';

const kernelProjectPages=ready=>({
  response:{purpose:'kernel-readiness',available:false},
  diagnostics:{purpose:'kernel-readiness',available:false},
  sources:{purpose:'kernel-readiness',available:ready}
});
const kernelProjectSame=(left,right)=>{
  if(left===right)return true;
  if(left===null||right===null||typeof left!=='object'||typeof right!=='object'
    ||Array.isArray(left)!==Array.isArray(right)||Array.isArray(left)&&left.length!==right.length)return false;
  const keys=Object.keys(left).sort(),other=Object.keys(right).sort();
  return keys.length===other.length&&keys.every((key,index)=>key===other[index]&&kernelProjectSame(left[key],right[key]));
};
const kernelProjectDefaults=model=>({state:model.state,draft:model.draft,
  selection:model.selection,draftSelection:model.draftSelection});
function preflightKernelProjectFields(model){
  for(const key of ['state','draft','error','feed','selection','draftSelection','illustration',
    'settings','settingsPageKey','pageSettings','savedPageSettings']){
    const descriptor=Object.getOwnPropertyDescriptor(model,key);
    if((descriptor&&!Object.hasOwn(descriptor,'value'))||(!descriptor&&key in model))
      throw new TypeError('Kernel logical fields must be own data properties, not accessors.');
  }
}
function kernelProjectSettings(model){
  const snapshots={...(model.savedPageSettings??{})};
  for(const [pageKey,settings] of model.pageSettings??[]){
    if(!(settings instanceof AnalysisSettings))throw new TypeError('Kernel page settings must be trusted AnalysisSettings.');
    snapshots[pageKey]=settings.snapshot();
  }
  if(model.settings!==undefined){
    if(!(model.settings instanceof AnalysisSettings))throw new TypeError('Active Kernel settings must be trusted AnalysisSettings.');
    snapshots[model.settingsPageKey??model.state.screen]=model.settings.snapshot();
  }
  return snapshots;
}
function validateKernelSettingsSnapshot(snapshot){
  if(!fields(snapshot,'projectKey analysisKey applied draft pending revision')
    ||!nonempty(snapshot.projectKey)||!nonempty(snapshot.analysisKey)
    ||typeof snapshot.pending!=='boolean'||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)
    throw new TypeError('Malformed Kernel AnalysisSettings snapshot.');
  const applied=new AnalysisSettings({projectKey:snapshot.projectKey,analysisKey:snapshot.analysisKey,initial:snapshot.applied});
  const draft=new AnalysisSettings({projectKey:snapshot.projectKey,analysisKey:snapshot.analysisKey,initial:snapshot.draft});
  if(!kernelProjectSame(snapshot.applied,applied.snapshot().applied)||!kernelProjectSame(snapshot.draft,draft.snapshot().applied)
    ||snapshot.pending!==Object.keys(snapshot.applied).some(key=>snapshot.applied[key]!==snapshot.draft[key]))
    throw new TypeError('Malformed Kernel applied or draft filters.');
}
function validateKernelProjectState(document,model){
  const saved=document.state,ready=Boolean(model.feed&&!model.error);
  if(document.codeRef.repository!=='pzg8794/research-command-center'
    ||document.codeRef.module!=='portal/app/kernel-model.mjs'
    ||document.availability.ready!==ready
    ||document.availability.reason!==(model.error??model.feed?.claim_scope)
    ||(!ready&&document.preparedRef!==null)
    ||(document.preparedRef!==null&&document.preparedRef.artifact.repository!==`pzg8794/quantum-pipeline-${document.pipelineId}`)
    ||!kernelProjectSame(document.pages,kernelProjectPages(ready))
    ||!fields(saved,'schema stateOrigin error state draft selection draftSelection defaults sourceConfiguration pageSettings')
    ||saved.schema!=='kernel-source-state/v1'||saved.error!==model.error)
    throw new TypeError('Kernel source project identity, availability or state is inconsistent.');
  const methods=new Set(model.methods.map(method=>method.id));
  const selection=value=>Array.isArray(value)&&new Set(value).size===value.length
    &&Array.from(value).every(id=>typeof id==='string'&&methods.has(id));
  const settings=value=>fields(value,'screen mode metric coverage noise case methods')
    &&['response','diagnostics','sources'].includes(value.screen)&&value.mode==='source'
    &&kernelFixture.metrics.some(metric=>metric.id===value.metric)
    &&kernelFixture.coverage.includes(value.coverage)&&kernelFixture.noise.includes(value.noise)
    &&kernelFixture.cases.some(example=>example.id===value.case)&&selection(value.methods);
  if(!settings(saved.state)||!settings(saved.draft)||saved.state.screen!==saved.draft.screen
    ||!fields(saved.selection,'source illustrative')||saved.selection.illustrative!==null
    ||!(saved.selection.source===null||selection(saved.selection.source))
    ||!fields(saved.draftSelection,'source illustrative')||saved.draftSelection.illustrative!==null
    ||!(saved.draftSelection.source===null||settings(saved.draftSelection.source))
    ||!kernelProjectSame(saved.defaults,kernelProjectDefaults(model)))
    throw new TypeError('Malformed Kernel source settings, selections or constructor defaults.');
  if(!saved.pageSettings||typeof saved.pageSettings!=='object'||Array.isArray(saved.pageSettings))
    throw new TypeError('Kernel page settings require named snapshots.');
  for(const [pageKey,snapshot] of Object.entries(saved.pageSettings)){
    if(!Object.hasOwn(document.pages,pageKey))throw new TypeError('Unknown Kernel settings page.');
    validateKernelSettingsSnapshot(snapshot);
  }
  const defaultsOnly=kernelProjectSame({state:saved.state,draft:saved.draft,selection:saved.selection,
    draftSelection:saved.draftSelection},saved.defaults)&&Object.keys(saved.pageSettings).length===0;
  if(saved.stateOrigin!==(defaultsOnly?'actualconstructor-defaults':'actualsavedstate'))
    throw new TypeError('Kernel constructor defaults cannot be labeled prior saved state or vice versa.');
  model.state=structuredClone(saved.state);model.draft=structuredClone(saved.draft);
  model.selection=structuredClone(saved.selection);model.draftSelection=structuredClone(saved.draftSelection);
  if(!kernelProjectSame(saved.sourceConfiguration,model.configuration()))
    throw new TypeError('Kernel source configuration differs from the saved source state.');
}

const clone=v=>JSON.parse(JSON.stringify(v));
const fail=s=>{throw new Error('Kernel readiness: '+s);};
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const unique=(items,key='id')=>Array.isArray(items)&&items.every(v=>v&&nonempty(v[key]))&&new Set(items.map(v=>v[key])).size===items.length;
const fields=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.split(' ').length&&keys.split(' ').every(k=>Object.hasOwn(v,k));
const f=v=>v===null?'—':v.toFixed(3);
const cell=(text,extra={})=>({text:String(text),...extra});
const textTable=(headers,rows)=>({headers,rows:rows.map(r=>r.map(v=>typeof v==='object'?v:cell(v)))});
const metadata=m=>({id:m.id,label:m.label,short:m.short,colorToken:m.color_token,shape:m.shape});

/** v1 is strictly a provenance/readiness feed. Evaluated results need a separate,
 * approved contract. Explicitly reject accidental synthetic/real result injection. */
export class KernelReadinessFeed {
  constructor(payload){this.data=clone(payload);this.validate();}
  validate(){
    const d=this.data;
    if(!fields(d,'schema_version domain sources inventory methods readiness claim_scope missing_prerequisites scientific_contract synthetic prepared_at source_observed_at adapter_sha256 manifest_sha256 datasets evaluations metrics')||d.schema_version!==1||d.domain!=='CSCI739_KERNEL_READINESS'||d.synthetic!==false)fail('unsupported domain/schema');
    if(!nonempty(d.prepared_at)||!Number.isFinite(Date.parse(d.prepared_at))||d.source_observed_at!==null)fail('invalid or conflated clock');
    if(!hash(d.adapter_sha256)||!hash(d.manifest_sha256))fail('preparation identity missing');
    if(!unique(d.sources)||!d.sources.length)fail('source inventory missing or duplicate');
    for(const s of d.sources)if(!fields(s,'id path sha256 bytes role')||!nonempty(s.path)||!hash(s.sha256)||!Number.isSafeInteger(s.bytes)||s.bytes<0||!nonempty(s.role))fail('invalid source identity');
    const ids=new Set(d.sources.map(s=>s.id));
    const refs=(r)=>Array.isArray(r)&&r.length>0&&new Set(r).size===r.length&&r.every(id=>ids.has(id));
    if(!unique(d.methods)||!d.methods.length)fail('method roster missing');
    for(const m of d.methods)if(!fields(m,'id label short role color_token shape source_ids')||!nonempty(m.label)||!nonempty(m.short)||!nonempty(m.color_token)||!nonempty(m.shape)||!['quantum','analytic_reference','classical'].includes(m.role)||!refs(m.source_ids))fail('invalid method metadata/provenance');
    if(d.methods.filter(m=>m.role==='analytic_reference').length!==1||!d.methods.some(m=>m.role==='quantum'))fail('explicit comparison roles missing');
    if(!unique(d.readiness)||!d.readiness.length)fail('readiness roster missing');
    for(const r of d.readiness)if(!fields(r,'id label status detail source_ids')||!nonempty(r.label)||!nonempty(r.detail)||!['AVAILABLE','MISSING','PENDING'].includes(r.status)||!refs(r.source_ids))fail('invalid readiness state');
    if(!Array.isArray(d.datasets)||d.datasets.length||!Array.isArray(d.evaluations)||d.evaluations.length||d.metrics!==null)fail('v1 cannot admit numerical research results');
    if(!fields(d.inventory,'searched_roots exclusions finding')||!Array.isArray(d.inventory.searched_roots)||!d.inventory.searched_roots.length||d.inventory.searched_roots.some(s=>!nonempty(s))||!Array.isArray(d.inventory.exclusions)||d.inventory.exclusions.some(s=>!nonempty(s))||!nonempty(d.inventory.finding))fail('bounded search scope missing');
    if(!nonempty(d.claim_scope)||!Array.isArray(d.missing_prerequisites)||!d.missing_prerequisites.length||d.missing_prerequisites.some(v=>!nonempty(v)))fail('claim and missing-prerequisite boundary missing');
    const c=d.scientific_contract;
    if(!fields(c,'target features split preparation comparison limits source_ids')||['target','features','split','preparation','comparison'].some(k=>!nonempty(c[k]))||!Array.isArray(c.limits)||!c.limits.length||c.limits.some(s=>!nonempty(s))||!refs(c.source_ids))fail('scientific contract missing');
  }
}

/** Pure arithmetic on explicitly fabricated design rows; no training or physics. */
export class KernelIllustration {
  constructor(fixture=kernelFixture){this.fixture=clone(fixture);this.methods=this.fixture.methods;}
  observations(id,coverage,noise,evidenceCase='complete'){
    const method=this.methods.find(m=>m.id===id),example=this.fixture.cases.find(c=>c.id===evidenceCase);
    if(!method||!example||!this.fixture.coverage.includes(coverage)||!this.fixture.noise.includes(noise))throw new Error('Unknown illustrative condition');
    const absent=example.omissions.some(o=>o.method===id&&o.noise===noise);
    return this.fixture.targets.map((target,i)=>({id:`toy-${i+1}`,group:`illustrative-parent-${i+1}`,target,prediction:absent?null:method.constant??Math.min(1,Math.max(0,target+(method.base+method.slope*noise+method.missing*(this.fixture.route_links-coverage))*this.fixture.residual_pattern[i]))}));
  }
  static metric(rows,metric){
    if(!['mae','rmse'].includes(metric))throw new Error('Unsupported error metric');
    if(!rows.length||rows.some(r=>r.prediction===null||r.prediction===undefined))return null;
    if(rows.some(r=>!Number.isFinite(r.target)||!Number.isFinite(r.prediction)||r.target<0||r.target>1||r.prediction<0||r.prediction>1))throw new Error('Invalid fidelity value');
    const mean=rows.reduce((s,r)=>s+(metric==='mae'?Math.abs(r.prediction-r.target):(r.prediction-r.target)**2),0)/rows.length;
    return metric==='mae'?mean:Math.sqrt(mean);
  }
  value(id,state,noise=state.noise){return KernelIllustration.metric(this.observations(id,state.coverage,noise,state.case),state.metric);}
  delta(id,state){const ref=this.methods.find(m=>m.role==='analytic_reference');if(!ref)return null;const v=this.value(id,state),r=this.value(ref.id,state);return v===null||r===null?null:v-r;}
}

/** Owns the separate domain state and builds presentation-ready comparisons.
 * Source mode cannot call the illustrative calculations or export their rows. */
export class KernelModel {
  constructor(payload,{error=null,fixture=kernelFixture}={}){
    this.illustration=new KernelIllustration(fixture);this.error=error;this.feed=null;
    if(!error){try{this.feed=new KernelReadinessFeed(payload).data;}catch(e){this.error=e.message;}}
    this.state={screen:'response',mode:'source',metric:'mae',coverage:fixture.coverage[0],noise:fixture.noise.find(n=>n===.05)??fixture.noise[0],case:fixture.cases[0].id,methods:[]};
    this.selection={source:null,illustrative:null};this.state.methods=this.methods.map(m=>m.id);
    this.draft=clone(this.state);this.draftSelection={source:null,illustrative:null};
  }
  toProjectJSON(context={}){
    preflightKernelProjectFields(this);
    if(this.state.mode!=='source'||this.draft.mode!=='source'
      ||(this.error!==null&&!nonempty(this.error))||(!this.feed&&!nonempty(this.error)))
      throw new TypeError('Only explicit Kernel source state can be saved as a pipeline project.');
    if(this.feed)new KernelReadinessFeed(this.feed);
    const ready=Boolean(this.feed&&!this.error),defaults=new KernelModel(this.feed,{error:this.error});
    const pageSettings=kernelProjectSettings(this);
    const sourceSelections={source:this.selection.source,illustrative:null};
    const sourceDraftSelections={source:this.draftSelection.source,illustrative:null};
    const defaultsOnly=kernelProjectSame({state:this.state,draft:this.draft,selection:sourceSelections,
      draftSelection:sourceDraftSelections},kernelProjectDefaults(defaults))&&Object.keys(pageSettings).length===0;
    const document=createProjectObject({projectId:'quantum_kernel',pipelineId:context.pipelineId,
      codeRef:context.codeRef,preparedRef:context.preparedRef??null,
      availability:{ready,reason:this.error??this.feed.claim_scope},pages:kernelProjectPages(ready),
      state:{schema:'kernel-source-state/v1',stateOrigin:defaultsOnly?'actualconstructor-defaults':'actualsavedstate',
        error:this.error,state:this.state,draft:this.draft,selection:sourceSelections,draftSelection:sourceDraftSelections,
        defaults:kernelProjectDefaults(defaults),sourceConfiguration:this.configuration(),pageSettings},
      artifacts:context.artifacts??[]});
    validateKernelProjectState(document,defaults);
    return document;
  }
  static async fromProjectJSON(document,{preparedDataset,kernelPayload,settings,settingsFactory,signal,pageKey}={}){
    signal?.throwIfAborted();
    validateProjectObject(document,{projectId:'quantum_kernel',modelType:'KernelModel'});
    let payload=null;
    if(document.availability.ready){
      const dataset=assertProjectDataset(document,preparedDataset);
      const collected=dataset.getProjection('kernel-readiness','kernel');
      payload=kernelPayload===undefined?collected:kernelPayload;
      if(!kernelProjectSame(payload,collected))throw new TypeError('Injected Kernel payload differs from collected prepared evidence.');
      payload=new KernelReadinessFeed(payload).data;
    }else if(kernelPayload!==undefined&&kernelPayload!==null){
      throw new TypeError('An unavailable Kernel project cannot accept a replacement source payload.');
    }
    const model=new KernelModel(payload,{error:document.state.error});
    if(document.availability.ready&&model.error)throw new TypeError(model.error);
    validateKernelProjectState(document,model);
    if(pageKey!==undefined){
      if(!Object.hasOwn(document.pages,pageKey))throw new TypeError('Unknown Kernel project page.');
      model.setState('screen',pageKey);
    }
    if(settings!==undefined&&!(settings instanceof AnalysisSettings))
      throw new TypeError('Active Kernel settings must be trusted AnalysisSettings.');
    const selectedPage=pageKey??model.state.screen,used=new Set(settings?[settings]:[]);
    const filters=new Set(settings?[settings.filter]:[]);
    model.savedPageSettings=structuredClone(document.state.pageSettings);
    model.pageSettings=new Map();
    if(document.availability.ready){
      for(const [key,snapshot] of Object.entries(document.state.pageSettings)){
        if(key===selectedPage&&settings)continue;
        if(typeof settingsFactory!=='function')throw new TypeError('Saved Kernel page settings require settingsFactory({pageKey,snapshot}).');
        const restored=settingsFactory({pageKey:key,snapshot:structuredClone(snapshot)});
        if(!(restored instanceof AnalysisSettings)||used.has(restored)||filters.has(restored.filter)
          ||restored.projectKey!==snapshot.projectKey||restored.analysisKey!==snapshot.analysisKey)
          throw new TypeError('Kernel settingsFactory must synchronously return independent trusted settings.');
        used.add(restored);filters.add(restored.filter);
        restored.filter.applied=Object.freeze(structuredClone(snapshot.applied));
        restored.filter.draft=structuredClone(snapshot.draft);restored.filter.revision=snapshot.revision;
        model.pageSettings.set(key,restored);
      }
    }
    if(settings)model.pageSettings.set(selectedPage,settings);
    model.settings=model.pageSettings.get(selectedPage);model.settingsPageKey=selectedPage;
    signal?.throwIfAborted();
    return model;
  }
  get methods(){return this.state?.mode==='illustrative'?this.illustration.methods:this.feed?.methods??[];}
  get selected(){return this.methods.filter(m=>this.state.methods.includes(m.id));}
  get pending(){return this.state.mode==='illustrative'&&['metric','coverage','noise','case','methods'].some(key=>JSON.stringify(this.draft[key])!==JSON.stringify(this.state[key]));}
  validatedSetting(key,value){
    if(this.state.mode!=='illustrative')return undefined;
    if(key==='coverage'||key==='noise'){value=Number(value);return this.illustration.fixture[key].includes(value)?value:undefined;}
    if(key==='metric')return this.illustration.fixture.metrics.some(m=>m.id===value)?value:undefined;
    if(key==='case')return this.illustration.fixture.cases.some(c=>c.id===value)?value:undefined;
    return undefined;
  }
  setDraft(key,value){const validated=this.validatedSetting(key,value);if(validated===undefined)return false;this.draft[key]=validated;return true;}
  toggleDraftMethod(id){if(this.state.mode!=='illustrative'||!this.methods.some(m=>m.id===id))return false;const current=this.draft.methods;if(current.includes(id)){if(current.length===1)return false;this.draft.methods=current.filter(v=>v!==id);}else this.draft.methods=[...current,id];return true;}
  allDraftMethods(){if(this.state.mode!=='illustrative')return false;this.draft.methods=this.methods.map(m=>m.id);return true;}
  applyDraft(){
    if(this.state.mode!=='illustrative')return false;
    const keys=['metric','coverage','noise','case'],values=keys.map(key=>this.validatedSetting(key,this.draft[key]));
    if(values.some(value=>value===undefined)||!Array.isArray(this.draft.methods)||!this.draft.methods.length||new Set(this.draft.methods).size!==this.draft.methods.length||this.draft.methods.some(id=>!this.methods.some(m=>m.id===id)))return false;
    keys.forEach((key,index)=>{this.state[key]=values[index];});this.state.methods=[...this.draft.methods];this.draft=clone(this.state);return true;
  }
  setState(key,value){
    if(key==='screen'){if(!['response','diagnostics','sources'].includes(value))return false;}
    else if(key==='mode'){
      if(!['source','illustrative'].includes(value))return false;
      this.draftSelection[this.state.mode]=clone(this.draft);
      this.selection[this.state.mode]=[...this.state.methods];this.state.mode=value;
      this.state.methods=this.selection[value]??this.methods.map(m=>m.id);this.draft={...(this.draftSelection[value]??clone(this.state)),screen:this.state.screen,mode:value};return true;
    }else{
      if(this.state.mode!=='illustrative')return false;
      if(key==='coverage'||key==='noise'){value=Number(value);if(!this.illustration.fixture[key].includes(value))return false;}
      else if(key==='metric'){if(!this.illustration.fixture.metrics.some(m=>m.id===value))return false;}
      else if(key==='case'){if(!this.illustration.fixture.cases.some(c=>c.id===value))return false;}
      else return false;
    }
    this.state[key]=value;this.draft[key]=value;return true;
  }
  toggleMethod(id){if(this.state.mode!=='illustrative'||!this.methods.some(m=>m.id===id))return false;const current=this.state.methods;if(current.includes(id)){if(current.length===1)return false;this.state.methods=current.filter(v=>v!==id);}else this.state.methods=[...current,id];this.draft.methods=[...this.state.methods];return true;}
  allMethods(){this.state.methods=this.methods.map(m=>m.id);this.draft.methods=[...this.state.methods];}
  source(id){
    if(id==='illustrative'){return {synthetic:true,domain:this.illustration.fixture.domain,provenance:this.illustration.fixture.provenance,fixture:clone(this.illustration.fixture)};}
    if(!this.feed)throw new Error(this.error??'Kernel source feed unavailable');
    if(id==='kernel-feed')return clone(this.feed);
    if(id==='kernel-contract')return {contract:clone(this.feed.scientific_contract),missing_prerequisites:clone(this.feed.missing_prerequisites),sources:clone(this.feed.sources)};
    const source=this.feed.sources.find(s=>'source:'+s.id===id);if(source)return clone(source);
    const readiness=this.feed.readiness.find(r=>'readiness:'+r.id===id);if(readiness)return {readiness:clone(readiness),sources:clone(this.feed.sources.filter(s=>readiness.source_ids.includes(s.id)))};
    throw new Error('Unknown kernel source identity');
  }
  export(){
    if(this.state.mode==='source'){if(!this.feed)throw new Error(this.error??'Kernel feed unavailable');return {domain:this.feed.domain,synthetic:false,selection:clone(this.state),payload:clone(this.feed),boundary:'Source readiness only; empty evaluated results, not zero error.'};}
    const s=this.state;return {domain:this.illustration.fixture.domain,synthetic:true,notice:this.illustration.fixture.provenance,selection:clone(s),design_sha256:this.illustration.fixture.design_sha256,methods:clone(this.selected),conditions:this.illustration.fixture.noise.map(noise=>({coverage:s.coverage,noise,methods:this.selected.map(m=>({id:m.id,rows:this.illustration.observations(m.id,s.coverage,noise,s.case),metric:s.metric,value:this.illustration.value(m.id,s,noise)}))})),boundary:'Fabricated design data, never research observations; illustrative timings are not measured runtime.'};
  }
  deltaCell(v){return cell(v===null?'—':Math.abs(v)<1e-12?'= 0.000':`${v<0?'↓ −':'↑ +'}${Math.abs(v).toFixed(3)}`,{tone:v===null?'missing':Math.abs(v)<1e-12?'zero':v<0?'lower':'higher'});}
  plot(kind){
    const s=this.state,ill=this.illustration,series=[];
    for(const m of this.selected){
      const all=kind==='line'?ill.fixture.noise.map(x=>({x,y:ill.value(m.id,s,x)})):ill.observations(m.id,s.coverage,s.noise,s.case).map(r=>({x:r.target,y:r.prediction}));
      const segments=[];let segment=[];
      for(const p of all){if(p.y===null){if(segment.length)segments.push(segment);segment=[];}else{segment.push({...p,label:`${m.label} · ${kind==='line'?'σ':'target'} ${f(p.x)}: ${f(p.y)}`});}}
      if(segment.length)segments.push(segment);
      series.push({methodId:m.id,segments,points:segments.flat()});
    }
    const points=series.flatMap(s=>s.points),all=points.flatMap(p=>[p.x,p.y]);
    let xDomain,yDomain;
    if(kind==='line'){xDomain=[Math.min(...ill.fixture.noise),Math.max(...ill.fixture.noise)];yDomain=[0,Math.max(.01,...points.map(p=>p.y))*1.14];}
    else{const min=Math.max(0,Math.min(...all,1)-.04),max=Math.min(1,Math.max(...all,0)+.04);xDomain=[min,max];yDomain=[min,max];}
    const ticks=domain=>Array.from({length:5},(_,i)=>{const value=domain[0]+(domain[1]-domain[0])*i/4;return{value,label:value.toFixed(2)};});
    return {kind,xDomain,yDomain,xTicks:kind==='line'?ill.fixture.noise.map(value=>({value,label:value.toFixed(2)})):ticks(xDomain),yTicks:ticks(yDomain),xLabel:kind==='line'?'Synthetic sensor noise σ':'Target final fidelity',yLabel:kind==='line'?s.metric.toUpperCase()+' · fidelity units':'Predicted final fidelity',description:kind==='line'?'Fabricated error response; exact values follow. Missing points break lines.':'Fabricated predictions versus targets; diagonal means exact prediction. No trained results.',selectedX:kind==='line'?s.noise:undefined,identity:kind==='scatter',series};
  }
  evidence(){
    const d=this.feed;
    return {title:'One infrastructure bridge, two research scopes',intro:d?.claim_scope??this.error??'Source feed unavailable; no results substituted.',matrix:textTable(['GA contribution','CSCI739 study'],[['Read-only physics and source identity','Independent final-fidelity estimation dataset'],['Observation and provenance contracts','Five equal-information estimators on grouped partitions'],['Reproducibility / interface documentation','Prediction error, observation robustness and computational cost'],['No GA reviewer item closed here','No quantum advantage or instructor approval inferred']]),sections:d?[...d.readiness.map(r=>({title:r.label+' · '+r.status,notes:[{title:'Source-backed state',text:r.detail}],sourceId:'readiness:'+r.id})),{title:'Bounded inventory and clocks',notes:[{title:'Search scope',text:d.inventory.finding},{title:'Prepared is not observed',text:'Source observation clock is unknown. Preparation time is not experiment completion or renewed scientific acceptance.'}],sourceId:'kernel-feed'}]:[{title:'Source unavailable',notes:[{title:'No fallback',text:'Illustrative data are available only through their explicitly labeled design mode.'}]}],steps:['Independent latent parents','Group / split','Mask + noisy views','Training-only preparation','Matched estimators','Held-out error + cost'],contract:d?textTable(['Boundary','Required evidence'],[['Target',d.scientific_contract.target],['Observable features',d.scientific_contract.features],['Grouped splits',d.scientific_contract.split],['Preparation',d.scientific_contract.preparation],['Comparison',d.scientific_contract.comparison],...d.scientific_contract.limits.map(s=>['Limit',s]),...d.missing_prerequisites.map(s=>['Missing prerequisite',s])]):textTable(['State'],[['Source contract unavailable']])};
  }
  configuration(){
    const synthetic=this.state.mode==='illustrative',fixture=this.illustration.fixture,draft=this.draft;
    const facts=synthetic?[
      {label:'Source / evidence',value:'Illustrative design · fabricated values'},
      {label:'Topology',value:`Toy route · ${fixture.route_links} links`,note:'Fixed design fixture; not a measured network topology.'},
      {label:'Environment',value:'Pure arithmetic on fabricated predictions',note:'No training, physics simulation or measured runtime.'},
      {label:'Noise sweep',value:fixture.noise.map(value=>value.toFixed(2)).join(' · '),note:'Response chart plots each separate noise condition; inspection selects one condition.'}
    ]:[
      {label:'Source / evidence',value:this.feed?'Readiness inventory · no evaluated dataset':'Source unavailable'},
      {label:'Estimator catalog',value:this.methods.map(method=>method.label).join(' · ')||'Unavailable',note:'Source-backed candidate roster; no evaluated method selection.'},
      {label:'Metric',value:'Unavailable · no evaluated predictions'},
      {label:'Observed-link coverage',value:'Unavailable · no qualified evaluation dataset'},
      {label:'Noise condition',value:'Unavailable · no evaluated noise sweep'},
      {label:'Topology / network scale',value:'Unavailable for experimental comparison'},
      {label:'Preparation time',value:this.feed?.prepared_at??'Unavailable',note:'Preparation is not experiment completion.'},
      {label:'Source observation time',value:this.feed?.source_observed_at??'Unknown',note:'Original source clock is not inferred from preparation.'}
    ];
    const controls=synthetic?[
      {key:'metric',label:'Error metric',value:draft.metric,options:fixture.metrics.map(metric=>({value:metric.id,label:metric.label}))},
      {key:'coverage',label:'Observed links',value:draft.coverage,options:fixture.coverage.map(value=>({value,label:`${value} of ${fixture.route_links} links`}))},
      {key:'noise',label:'Inspect noise σ',value:draft.noise,options:fixture.noise.map(value=>({value,label:value.toFixed(2)})),note:'Selects the inspection condition; response chart retains its full noise sweep.'},
      {key:'case',label:'Illustrative evidence case',value:draft.case,options:fixture.cases.map(example=>({value:example.id,label:example.label}))}
    ].map(field=>({...field,attribute:'data-kernel-setting'})):[];
    return {id:'kernel-configuration',fields:[...facts,...controls,...(synthetic?[{label:'Displayed estimators',kind:'choices',values:[...draft.methods],options:this.methods.map(method=>({value:method.id,label:method.label})),attribute:'data-kernel-method',allAttribute:'data-kernel-all',note:'Choose all methods or a nonempty subset. Load comparison applies visibility.'}]:[])],loadAttribute:'data-kernel-load',pending:this.pending,summary:synthetic?`Applied: ${this.state.coverage} / ${fixture.route_links} observed links · ${this.state.metric.toUpperCase()} · inspection σ ${this.state.noise.toFixed(2)} · ${this.selected.length} estimators · ${fixture.targets.length} fabricated rows per cell`:'Source-only scope: no qualified target dataset, split manifest or evaluated predictions.',note:synthetic?'All values and timings are fabricated design examples. Settings and estimator choices apply only after Load comparison.':'Experimental axes are unavailable. Load comparison retains source evidence only; use explicit mode navigation to open fabricated examples.'};
  }
  viewModel(){
    const s=this.state,ill=this.illustration,synthetic=s.mode==='illustrative',sourceId=synthetic?'illustrative':'kernel-feed';
    const vm={state:clone(s),meta:{title:'Can a quantum kernel estimate network fidelity?',subtitle:'Noisy link observations → end-to-end fidelity · shared GA physics, separate CSCI739 evaluation.',notice:synthetic?'ILLUSTRATIVE DESIGN · FABRICATED VALUES':'SOURCE INVENTORY · NO EVALUATED DATASET',scope:'CSCI739 · fidelity estimation',preparedAt:this.feed?.prepared_at??null,sourceObservedAt:this.feed?.source_observed_at??null,footer:synthetic?'All predictions and timings are fabricated. No model training or quantum advantage is demonstrated.':'Readiness evidence only. No numerical results are substituted; GA and DSCI602 claims remain separate.'},modes:[{id:'source',label:'Source evidence'},{id:'illustrative',label:'Illustrative mock · fabricated'}],tabs:[{id:'response',label:'Error & robustness'},{id:'diagnostics',label:'Cost & diagnostics'},{id:'sources',label:'GA ↔ CSCI739 evidence'}],controls:[],methods:this.methods.map(m=>({...metadata(m),visible:s.methods.includes(m.id)})),availability:{hasResults:synthetic,headline:this.error?'Kernel source unavailable':'Fidelity evaluation data not yet available',body:this.error??'The bounded project inventory has observation code and proposal evidence, but no qualified target dataset, split manifest or evaluated predictions. These charts cannot be populated from GA payoff traces.',sourceId:this.feed?sourceId:null},response:null,diagnostics:null,evidence:this.evidence()};
    vm.configuration=this.experimentFilter&&!synthetic?null:this.configuration();if(this.experimentFilter&&synthetic)vm.configuration.title='Illustrative analysis tools';vm.draft=clone(this.draft);vm.pending=this.pending;
    if(!synthetic)return vm;
    vm.controls=[{key:'metric',label:'Error metric',value:s.metric,options:ill.fixture.metrics.map(m=>({value:m.id,label:m.label}))},{key:'coverage',label:'Observed links',value:s.coverage,options:ill.fixture.coverage.map(value=>({value,label:`${value} of ${ill.fixture.route_links} links`}))},{key:'noise',label:'Inspect noise σ',value:s.noise,options:ill.fixture.noise.map(value=>({value,label:value.toFixed(2)}))},{key:'case',label:'Illustrative evidence case',value:s.case,options:ill.fixture.cases.map(c=>({value:c.id,label:c.label}))}];
    const scope=`${s.coverage} / ${ill.fixture.route_links} links observed · ${s.metric.toUpperCase()} in fidelity units · ${ill.fixture.targets.length} fabricated rows per cell`;
    const max=Math.max(.001,...this.selected.map(m=>ill.value(m.id,s)??0));
    const methodCell=m=>cell(m.label,{methodId:m.id});
    const focus=ill.methods.find(m=>m.role==='quantum'),ref=ill.methods.find(m=>m.role==='analytic_reference');
    const gap=focus&&ref?ill.delta(focus.id,s):null;
    vm.response={title:'Which estimators tolerate missing and noisy observations?',subtitle:scope,plot:this.plot('line'),takeaway:gap===null?'The selected illustrative comparison lacks predictions or its reference. The gap is unavailable—not zero.':`Illustrative σ ${s.noise.toFixed(2)}: ${focus.label} error ${f(ill.value(focus.id,s))} vs ${ref.label} ${f(ill.value(ref.id,s))} → ${Math.abs(gap)<1e-12?'same error':Math.abs(gap).toFixed(3)+' '+(gap<0?'lower':'higher')+' error'}. Arithmetic on fabricated predictions, not a research finding.`,table:textTable(['Estimator',s.metric.toUpperCase()+' at σ '+s.noise.toFixed(2),'Δ vs analytic'],this.selected.map(m=>{const value=ill.value(m.id,s);return[methodCell(m),cell(f(value),{tone:value===null?'missing':'absolute',intensity:value===null?0:value/max}),this.deltaCell(ill.delta(m.id,s))];})),exactTable:textTable(['Estimator',...ill.fixture.noise.map(n=>'σ '+n.toFixed(2))],this.selected.map(m=>[methodCell(m),...ill.fixture.noise.map(n=>f(ill.value(m.id,s,n)))])),notes:[{title:'Difference means model error minus analytic error',text:'↓ Lower error · ↑ Higher error · = Same · — Missing. No significance or causal claim.'},{title:'Matched information, not privileged truth',text:'All methods receive the same observed estimates and masks. True latent fidelity is reserved for the target.'},{title:'Keep physics parents together',text:'Split before noisy views, group shared-edge derivatives and semantic duplicates, and fit preprocessing only on training data.'},{title:'A valid negative result',text:'Analytic or classical methods may win. Prediction error does not establish routing improvement or service equity.'}]};
    vm.diagnostics={title:'Where do estimates depart from the target?',subtitle:scope+' · noise σ '+s.noise.toFixed(2),plot:this.plot('scatter'),table:textTable(['Estimator',s.metric.toUpperCase(),'Fit (s) · fabricated','Predict (s) · fabricated'],this.selected.map(m=>[methodCell(m),f(ill.value(m.id,s)),f(m.fit_seconds),f(m.predict_seconds)])),exactTable:textTable(['Toy row','Target',...this.selected.map(m=>m.short)],ill.fixture.targets.map((t,i)=>[String(i+1),f(t),...this.selected.map(m=>f(ill.observations(m.id,s.coverage,s.noise,s.case)[i].prediction))])),notes:[{title:'Diagonal = exact prediction',text:'Points are fabricated design fixtures, not fitted models, executed test splits or calibrated uncertainty.'},{title:'Timing placeholders are not measurements',text:'Real cost must record hardware, simulator/shots, tuning budget, dataset size, kernel evaluations and fit/predict timings separately.'},{title:'Network fidelity ≠ kernel fidelity',text:'The target is final entanglement fidelity along a route. Kernel fidelity is overlap between encoded feature states.'},{title:'Candidate method, not a frozen run contract',text:'Shallow feature map + fidelity quantum kernel + SVR. Encoding, missing-link handling and compute cap still require an approved experiment contract.'}]};
    return vm;
  }
}
