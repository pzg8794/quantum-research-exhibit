import {PipelineComparisonClient} from './pipeline-comparison-client.mjs?v=matched-comparison-variant';
import {PipelineComparisonModel,allocatorFairnessMatrix} from './pipeline-comparison-model.mjs?v=allocator-matrix3';
import {AnalysisObject,AnalysisSettings} from './analysis-runtime.mjs';
import {AnalysisExplorer} from './analysis-explorer.mjs';
import {downloadSelection} from './dashboard-browser-controller.mjs?v=allocator-matrix3';

const clone=value=>structuredClone(value);
const defaults={baseline:140,pipelines:[],level:'overall',view:'all',topK:1,metric:'parityGap',allocator:'all',mode:'all',scale:'all',threat:'all',scheduleSize:5,models:[]};
const columns=[{key:'pipelineId',label:'Pipeline'},{key:'family',label:'Family'},{key:'model',label:'Model / policy'},{key:'score',label:'Selected fairness measure'},{key:'groups',label:'Threat groups'},{key:'conditions',label:'Matched conditions'},{key:'captures',label:'Saved captures'}];

function scopedResult(result,cohort){
  const identify=row=>({...row,id:`${cohort}:${row.id}`,cohort});
  return {...result,scores:result.scores.map(identify),allScores:result.allScores.map(identify),
    overview:result.overview.map(row=>({...row,scores:row.scores.map(identify)})),
    threatRows:result.threatRows.map(row=>({...identify(row),scoreId:`${cohort}:${row.scoreId}`}))};
}

export class PipelineComparisonController{
  constructor({root,view,client=new PipelineComparisonClient(),navigation=globalThis.window,download=downloadSelection,mixedRunCounts=false}={}){
    if(!root||typeof view?.render!=='function')throw new Error('Comparison root and independent View required.');
    this.root=root;this.view=view;this.client=client;this.navigation=navigation;this.download=download;
    this.events=new AbortController();this.request=null;this.generation=0;this.cache=new Map();this.disposed=false;this.loadingProfiles=false;
    this.defaults=mixedRunCounts?{...defaults,cohortView:'combined',scheduleSize:'shared-horizons',variant:''}:defaults;
    this.state={status:'loading',catalog:{pipelines:[]},settings:clone(this.defaults),options:{},result:null,error:null,explorerHTML:'',threatSort:{key:'value',direction:'desc'},preparedDatasets:null,preparedError:false,mixedRunCounts};
    this.state.allocatorTabs={};
    this.state.matrixSettings={};
  }
  draw(){
    if(this.disposed)return;
    const details=new Map([...this.root.querySelectorAll('details[data-disclosure]')].map(element=>[element.dataset.disclosure,element.open]));
    const focused=this.root.ownerDocument?.activeElement,key=focused?.getAttribute?.('data-comparison-setting');
    const allocatorTab=focused?.getAttribute?.('data-comparison-allocator-tab');
    const threatControl=['family','pipeline'].find(field=>focused?.getAttribute?.(`data-comparison-threat-${field}`));
    const matrixControl=focused?.getAttribute?.('data-comparison-matrix'),matrixScope=focused?.closest?.('[data-matrix-scope]')?.dataset.matrixScope;
    this.state.explorerHTML=this.explorer?.render()??'';
    const {status,settings,mixedRunCounts,result,cohortResults,matrixSettings}=this.state;
    const withMatrix=source=>({...source,allocatorMatrix:allocatorFairnessMatrix(source,{baseline:settings.baseline,...matrixSettings,metric:settings.metric})});
    const display=status==='ready'&&mixedRunCounts&&settings.level==='allocators'
      ?{...this.state,result:withMatrix(result),cohortResults:cohortResults?.map(entry=>({...entry,result:withMatrix(entry.result)}))??null}
      :this.state;
    this.root.innerHTML=this.view.render(display);
    for(const element of this.root.querySelectorAll('details[data-disclosure]'))if(details.has(element.dataset.disclosure))element.open=details.get(element.dataset.disclosure);
    if(key)[...this.root.querySelectorAll('[data-comparison-setting]')].find(element=>element.getAttribute('data-comparison-setting')===key)?.focus?.({preventScroll:true});
    else if(allocatorTab)[...this.root.querySelectorAll('[data-comparison-allocator-tab]')].find(element=>element.getAttribute('data-comparison-allocator-tab')===allocatorTab&&element.value===focused.value)?.focus?.({preventScroll:true});
    else if(threatControl)this.root.querySelector(`[data-comparison-threat-${threatControl}]`)?.focus?.({preventScroll:true});
    else if(matrixControl)[...this.root.querySelectorAll('[data-comparison-matrix]')].find(element=>element.getAttribute('data-comparison-matrix')===matrixControl&&element.closest('[data-matrix-scope]')?.dataset.matrixScope===matrixScope)?.focus?.({preventScroll:true});
  }
  readURL(href=this.navigation?.location?.href){
    if(!href)return {};
    const parameters=new URL(href).searchParams,result={};
    for(const key of Object.keys(this.defaults)){
      if(this.state.mixedRunCounts&&key==='scheduleSize')continue;
      const value=parameters.get('comparison_'+key);if(value===null)continue;
      if(['pipelines','models'].includes(key)){try{result[key]=JSON.parse(value);}catch{throw new Error('Invalid comparison selection in URL.');}}
      else if(['baseline','topK'].includes(key))result[key]=Number(value);
      else result[key]=value;
    }
    return result;
  }
  writeURL(){
    if(!this.navigation?.location?.href)return;
    const url=new URL(this.navigation.location.href);
    for(const [key,value] of Object.entries(this.state.settings)){
      if((this.state.mixedRunCounts&&key==='scheduleSize')||(key==='variant'&&!value))url.searchParams.delete('comparison_'+key);
      else url.searchParams.set('comparison_'+key,Array.isArray(value)?JSON.stringify(value):String(value));
    }
    if(url.href!==this.navigation.location.href)this.navigation.history?.pushState?.(null,'',url.pathname+url.search+url.hash);
  }
  showTooltip(element){
    const tooltip=this.root.querySelector('[data-comparison-graph-tooltip]'),description=element?.getAttribute('data-comparison-tooltip');
    if(!tooltip||!description)return;
    tooltip.textContent=description;tooltip.hidden=false;
    const anchor=element.getBoundingClientRect(),box=tooltip.getBoundingClientRect(),width=this.navigation?.innerWidth??1024,height=this.navigation?.innerHeight??768;
    tooltip.style.left=Math.max(8,Math.min(anchor.left,width-box.width-8))+'px';
    tooltip.style.top=Math.max(8,anchor.bottom+box.height+8<=height?anchor.bottom+8:anchor.top-box.height-8)+'px';
  }
  hideTooltip(){const tooltip=this.root.querySelector('[data-comparison-graph-tooltip]');if(tooltip)tooltip.hidden=true;}
  async mount(){
    this.draw();
    this.root.addEventListener('pointerover',event=>{const element=event.target.closest?.('[data-comparison-tooltip]');if(element)this.showTooltip(element);},{signal:this.events.signal});
    this.root.addEventListener('pointermove',event=>{if(this.root.querySelector('[data-comparison-graph-tooltip]')?.hidden){const element=event.target.closest?.('[data-comparison-tooltip]');if(element)this.showTooltip(element);}},{signal:this.events.signal});
    this.root.addEventListener('pointerout',event=>{const element=event.target.closest?.('[data-comparison-tooltip]');if(element&&!element.contains(event.relatedTarget))this.hideTooltip();},{signal:this.events.signal});
    this.root.addEventListener('focusin',event=>{const element=event.target.closest?.('[data-comparison-tooltip]');if(element)this.showTooltip(element);else this.hideTooltip();},{signal:this.events.signal});
    this.root.addEventListener('focusout',()=>this.hideTooltip(),{signal:this.events.signal});
    this.root.addEventListener('keydown',event=>{if(event.key==='Escape')this.hideTooltip();},{signal:this.events.signal});
    this.root.addEventListener('scroll',()=>this.hideTooltip(),{capture:true,signal:this.events.signal});
    this.navigation?.addEventListener?.('resize',()=>this.hideTooltip(),{signal:this.events.signal});
    this.navigation?.addEventListener?.('scroll',()=>this.hideTooltip(),{signal:this.events.signal});
    this.navigation?.addEventListener?.('keydown',event=>{if(event.key==='Escape')this.hideTooltip();},{signal:this.events.signal});
    this.root.addEventListener('change',event=>{
      const target=event.target,pipeline=target.getAttribute?.('data-comparison-pipeline'),setting=target.getAttribute?.('data-comparison-setting');
      const allocatorTab=target.getAttribute?.('data-comparison-allocator-tab');
      const matrixControl=target.getAttribute?.('data-comparison-matrix');
      const threatFamily=target.getAttribute?.('data-comparison-threat-family');
      if(allocatorTab&&target.checked){this.state.allocatorTabs[allocatorTab]=target.value;this.draw();}
      else if(threatFamily){this.state.threatFamily=target.value;this.state.threatPipeline='all';this.draw();}
      else if(target.getAttribute?.('data-comparison-threat-pipeline')){this.state.threatPipeline=target.value;this.draw();}
      else if(['pipelineId','model','allocator','threat'].includes(matrixControl)){this.state.matrixSettings[matrixControl]=target.value;this.draw();}
      else if(pipeline){const ids=new Set(this.state.settings.pipelines);target.checked?ids.add(Number(pipeline)):ids.delete(Number(pipeline));ids.add(Number(this.state.settings.baseline));void this.apply({pipelines:[...ids]});}
      else if(setting){let value=target.multiple?[...target.selectedOptions].map(option=>option.value):target.value;if(setting==='models'&&target.type==='checkbox'){const models=new Set(this.state.settings.models);target.checked?models.add(target.value):models.delete(target.value);value=[...models];}void this.apply({[setting]:['baseline','topK'].includes(setting)?Number(value):value});}
    },{signal:this.events.signal});
    this.root.addEventListener('click',event=>{
      const element=event.target.closest?.('[data-comparison-action],[data-comparison-setting],[data-comparison-inspect],[data-analysis-action],[data-comparison-sort],[data-comparison-preset]');if(!element)return;
      const action=element.getAttribute('data-comparison-action'),setting=element.getAttribute('data-comparison-setting');
      if(element.hasAttribute('data-comparison-preset')&&this.view.embedded&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){
        event.preventDefault();void this.apply({...clone(this.defaults),...this.readURL(element.href)});return;
      }
      if(action==='refresh')void this.load({refresh:true});
      else if(action==='compare-allocators'){
        const options=this.state.options,ids=Object.entries(options.pipelineAllocators??{}).filter(([,members])=>this.state.mixedRunCounts?members.length:options.allocators.every(allocator=>members.includes(allocator))).map(([id])=>Number(id));
        if(ids.length>1)void this.apply({pipelines:ids,baseline:ids.includes(this.state.settings.baseline)?this.state.settings.baseline:ids.includes(this.state.catalog.defaultBaseline)?this.state.catalog.defaultBaseline:ids[0],level:'allocators',allocator:'all'});
      }
      else if(element.hasAttribute('data-comparison-sort')){
        const key=element.getAttribute('data-comparison-sort');
        if(['pipelineId','model','threat','value','deviation','conditions'].includes(key)){this.state.threatSort={key,direction:this.state.threatSort.key===key&&this.state.threatSort.direction==='desc'?'asc':'desc'};this.draw();}
      }
      else if(action==='export')void this.download(this.analysis.export()).catch(error=>this.fail(error));
      else if(setting&&element.tagName==='BUTTON'){const value=element.value??element.getAttribute('data-value');void this.apply({[setting]:setting==='topK'?Number(value):value});}
      else if(element.hasAttribute('data-comparison-inspect')){event.preventDefault();const id=element.getAttribute('data-comparison-inspect'),index=this.explorer?.rows.findIndex(row=>row.id===id||row.scoreId===id);if(index>=0){this.explorer.handleAction({action:'inspect',value:index});this.draw();this.root.querySelector('[aria-label="Selected record source inspection"]')?.closest('details')?.setAttribute('open','');}}
      else if(element.hasAttribute('data-analysis-action')){const result=this.explorer?.handleAction({action:element.getAttribute('data-analysis-action'),value:element.getAttribute('data-analysis-value')});if(result?.[Symbol.asyncIterator])void this.download(result).catch(error=>this.fail(error));else this.draw();}
    },{signal:this.events.signal});
    this.navigation?.addEventListener?.('popstate',()=>void this.apply({...clone(this.defaults),...this.readURL()},{history:false}),{signal:this.events.signal});
    try{this.state.settings={...this.state.settings,...this.readURL()};await this.load();}catch(error){this.fail(error);}
    return this;
  }
  fail(error){if(this.disposed||error?.name==='AbortError')return;this.state.status='error';this.state.error=error.message;this.draw();}
  loadPreparedDatasets(refresh){
    if(!this.client.preparedDatasets||(!refresh&&(this.preparedRequest||this.state.preparedDatasets)))return;
    this.preparedRequest?.abort();
    const request=this.preparedRequest=new AbortController();
    this.client.preparedDatasets({signal:request.signal}).then(datasets=>{
      if(request.signal.aborted)return;
      this.state.preparedDatasets=datasets;this.state.preparedError=false;this.draw();
    },()=>{
      if(request.signal.aborted)return;
      this.state.preparedError=true;this.draw();
    }).finally(()=>{if(this.preparedRequest===request)this.preparedRequest=null;});
  }
  async load({refresh=false}={}){
    const generation=++this.generation;this.request?.abort();const request=this.request=new AbortController();this.loadingProfiles=true;
    this.loadPreparedDatasets(refresh);
    this.state.status='loading';this.state.error=null;this.draw();
    try{
      const catalog=await this.client.catalog({refresh,signal:request.signal});
      if(this.disposed||generation!==this.generation)return;
      this.state.catalog=catalog;
      const registered=new Map(catalog.pipelines.map(entry=>[entry.pipelineId,entry]));
      if(!this.state.settings.pipelines.length){
        this.state.settings.pipelines=catalog.defaultPipelines??catalog.pipelines.map(entry=>entry.pipelineId);
        if(!this.navigation?.location?.href||!new URL(this.navigation.location.href).searchParams.has('comparison_baseline'))this.state.settings.baseline=catalog.defaultBaseline;
      }
      const ids=new Set(this.state.settings.pipelines.map(Number));ids.add(Number(this.state.settings.baseline));
      this.state.settings.pipelines=[...ids];
      for(const id of ids)if(!registered.has(id))throw new Error('Selected comparison pipeline is not registered.');
      const selector=this.state.settings.variant;
      const variant=/^([1-9]\d{0,8}):([a-z0-9][a-z0-9-]{0,39})$/.exec(selector??'');
      if(selector&&!variant)throw new Error('Invalid comparison variant.');
      const variantId=variant?Number(variant[1]):null;
      this.state.comparisonVariant=null;
      let identities=catalog.identities;
      await Promise.all([...ids].map(async id=>{
        if(id===variantId){
          const exact=await this.client.variantProfile(id,variant[2],{signal:request.signal});
          if(generation!==this.generation)return;
          const extra=exact.modelIdentities;
          if(!identities?.models||!extra||Array.isArray(extra)||Object.keys(extra).some(model=>Object.hasOwn(identities.models,model)))throw new Error('Invalid comparison variant model identities.');
          identities={...identities,models:{...identities.models,...extra}};
          this.state.comparisonVariant={entry:exact.entry,label:exact.label};
          this.cache.set(id,{key:JSON.stringify(exact.entry),profile:exact.profile});
          return;
        }
        const entry=registered.get(id),key=JSON.stringify(entry);
        if(!refresh&&this.cache.get(id)?.key===key)return;
        const profile=await this.client.profile(id,{signal:request.signal,catalogCommit:catalog.commit});
        if(generation===this.generation)this.cache.set(id,{key,profile});
      }));
      if(this.disposed||generation!==this.generation)return;
      this.loadingProfiles=false;this.model=new PipelineComparisonModel([...ids].map(id=>this.cache.get(id).profile),{identities,mixedRunCounts:this.state.mixedRunCounts});
      this.state.options=this.model.options;await this.calculate(generation);
    }catch(error){if(generation===this.generation){this.loadingProfiles=false;this.fail(error);}}
  }
  async apply(change,{history=true}={}){
    if(this.disposed)return;
    if(Object.keys(change).some(key=>!Object.hasOwn(this.defaults,key)))return;
    this.state.settings={...this.state.settings,...clone(change)};
    if(!Array.isArray(this.state.settings.pipelines)||!Array.isArray(this.state.settings.models)){this.fail(new Error('Comparison pipeline and model selections must be arrays.'));return;}
    if(history)this.writeURL();
    if(change.pipelines||change.baseline||Object.hasOwn(change,'variant')||!this.model||this.loadingProfiles)return this.load();
    const generation=++this.generation;this.request?.abort();this.state.status='loading';this.state.error=null;this.draw();
    try{await this.calculate(generation);}catch(error){if(generation===this.generation)this.fail(error);}
  }
  async calculate(generation){
    const result=this.model.query(this.state.settings);
    const individual=this.state.mixedRunCounts&&this.state.settings.cohortView==='individual';
    const {mode,scale}=this.state.settings;
    const cohortResults=individual?['T','Tb'].filter(value=>mode==='all'||mode===value).flatMap(replay=>
      [1,1.5,2].filter(value=>scale==='all'||String(scale)===String(value)).map(factor=>{
        const cohort=`S${factor}${replay}`;
        return {cohort,result:scopedResult(this.model.query({...this.state.settings,mode:replay,scale:factor}),cohort)};
      })):null;
    this.explorer?.dispose();this.analysis?.dispose();
    const rows=(cohortResults?.map(entry=>entry.result)??[result]).flatMap(scope=>this.state.settings.level==='threats'?scope.threatRows.map(row=>({...row,score:row.value,conditions:row.conditions,groups:1})):scope.scores);
    const variant=this.state.comparisonVariant;
    const sources=this.state.catalog.pipelines.filter(entry=>this.state.settings.pipelines.includes(entry.pipelineId))
      .map(entry=>entry.pipelineId===variant?.entry.pipelineId?variant.entry:entry);
    const analysisSettings=this.state.mixedRunCounts?{...this.state.settings,support:'per-pipeline'}:this.state.settings;
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({settings:analysisSettings,sources}))))].map(value=>value.toString(16).padStart(2,'0')).join('');
    if(this.disposed||generation!==this.generation)return;
    const metadata={schema:'pipeline-fairness-analysis/v1',purpose:'pipeline-fairness-comparison',datasetId:'pipeline-fairness-comparison',revision:'sha256:'+digest,classification:'prepared',dimensions:{},comparisonSettings:clone(analysisSettings),profileReferences:clone(sources),coverage:{recordCount:rows.length,recordUnit:'derived group-comparison summaries'}};
    const settings=new AnalysisSettings({projectKey:'DSCI602-comparison',analysisKey:'pipeline-comparisons',metadata});
    this.analysis=new AnalysisObject({settings,maxRows:2000,batchSize:2000});
    const tableColumns=this.state.mixedRunCounts?columns.map(column=>column.key==='conditions'?{...column,label:'Recorded conditions'}:column):columns;
    this.explorer=new AnalysisExplorer({analysis:this.analysis,columns:individual?[{key:'cohort',label:'Cohort'},...tableColumns]:tableColumns,pageSize:20});
    const population=this.state.mixedRunCounts?'per-pipeline-recorded-conditions':'matched-recorded-conditions';
    const handle={metadata,async *records({signal}={}){for(const row of rows){if(signal?.aborted)throw new DOMException('Cancelled','AbortError');yield {...clone(row),population,dimensions:{}};}}};
    await this.analysis.run(handle);
    if(this.disposed||generation!==this.generation)return;
    if(this.analysis.snapshot().status==='error')throw new Error(this.analysis.snapshot().error.message);
    this.state.result=result;this.state.cohortResults=cohortResults;this.state.status=(cohortResults?cohortResults.some(entry=>entry.result.scores.length):result.scores.length)?'ready':'empty';this.state.error=null;this.draw();
  }
  dispose(){if(this.disposed)return;this.disposed=true;this.generation++;this.request?.abort();this.preparedRequest?.abort();this.events.abort();this.explorer?.dispose();this.analysis?.dispose();}
}
