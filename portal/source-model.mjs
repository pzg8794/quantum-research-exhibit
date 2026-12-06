// Source adapter for the bounded local Hybrid/Q07 browser bundle.
import {ComparisonModel,meanEfficiency} from './comparison-model.mjs';
export const oracleGap=efficiency=>Number.isFinite(efficiency)?100-efficiency:null;
// Shared preview-evidence projection. Internal source rows and legacy behavior
// remain exact; only new inspector/export boundaries omit private locators/seeds.
export function previewEvidence(value){
  const withheld=[];
  const visit=(item,path='')=>{
    if(Array.isArray(item))return item.map((child,i)=>visit(child,`${path}[${i}]`));
    if(item&&typeof item==='object')return Object.fromEntries(Object.entries(item).flatMap(([key,child])=>{
      const next=path?path+'.'+key:key;
      if(key==='original_text'||/(?:^|_)seeds?$/i.test(key)||/credential|password|secret|(?:access|refresh)_token/i.test(key)){withheld.push(next);return [];}
      return [[key,visit(child,next)]];
    }));
    if(typeof item==='string'&&(/^(?:\/|[A-Za-z]:[\\/])/.test(item)||/file:\/\/|\/(?:Users|home|private|tmp|Volumes|var)\//.test(item))){withheld.push(path);return null;}
    return item;
  };
  const projected=visit(value);
  if(withheld.length&&projected&&typeof projected==='object'&&!Array.isArray(projected)){
    projected.withheld_private_fields=withheld;
    projected.private_locator_note='Raw seed values and absolute private locators withheld from this preview boundary; original IDs, hashes, metrics and clocks remain. Full private source evidence is preserved unchanged.';
  }
  return projected;
}
const colors=['#2865ed','#00a58b','#d72891','#cf920e','#8257cf','#ad5427'];
const shapes=['circle','triangle','square','diamond','cross'];
const strictMean=samples=>Number.isFinite(samples)?samples:Array.isArray(samples)&&samples.length&&samples.every(Number.isFinite)?meanEfficiency(samples):null;
const key=(threat,policy,capacity)=>JSON.stringify([threat,policy,capacity]);
const selectionFields=['reference','contrast','mediumReference','mediumPolicy','fingerprintPolicy','focus','threatScope','capacityScope','fingerprintThreat','gapPolicyScope','mediumThreatScope','mediumThreat','coordinate','responseFrame','responseMetric'];
function presentation(collection){
  const maxOrder=Math.max(-1,...Object.values(collection.display?.policies??{}).map(p=>Number.isFinite(p?.order)?p.order:-1));
  return collection.policies.map((id,i)=>{
    const custom=collection.display?.policies?.[id],meta=typeof custom==='string'?{name:custom}:custom??{};
    return {id,name:meta.name??id,short:meta.short??meta.name??id,color:meta.color??colors[i%colors.length],shape:meta.shape??shapes[i%shapes.length],order:meta.order??maxOrder+1+i};
  }).sort((a,b)=>a.order-b.order);
}
const matches=(collection,context,selection)=>collection.held_context_fields.every(k=>selection[k]==='__all__'||context.held[k]===selection[k]);
const contextMethod='Equal-weight mean of original context-stratum means within each threat and scale, then equal-weight selected-threat mean; complete selected-context and selected-threat support required. Horizon/run means are descriptive schedule means, not independent trials';
const observationMethod='Strict original-member means within each exact context/threat/policy/declared selected scale; equal selected-scale means within context; equal selected-context means within threat; equal selected-threat means for Overall. Complete selected support required. Recorded horizons are descriptive schedule positions, not independent blocks or within-run learning.';
export function mergeAdditionalReplay(bundle,additional){
  if(additional?.schema!=='rcc-additional-replay-v1'||additional.synthetic!==false||!additional.collections||Array.isArray(additional.collections))throw new Error('Additional endpoint source schema is invalid');
  const collections={...bundle.collections},canonicalIds=new Map(),unavailableCanonical=new Set();
  for(const [id,collection]of Object.entries(additional.collections)){
    if(additional.metadata_only===true&&typeof collection?.pipeline?.loaded!=='boolean')throw new Error('Pipeline metadata requires an explicit loaded state: '+id);
    if(additional.metadata_only===true&&collection.pipeline.loaded===false&&(!/^\.\/data\/pipelines\/[A-Za-z0-9_-]+\.json$/.test(collection.pipeline.asset??'')||!/^[a-f0-9]{64}$/i.test(collection.pipeline.asset_sha256??'')))throw new Error('Pipeline metadata has an invalid lazy asset identity: '+id);
    const existingId=Object.entries(collections).find(([key,source])=>key===id||source.source_id===collection.source_id)?.[0];
    if(existingId){
      const existing=collections[existingId];
      if(additional.metadata_only!==true||collection.pipeline?.loaded!==true||collection.members?.length!==0||!['source_sha256','source_path','source_id','member_columns','held_context_fields','contexts','policies','expected_threats','grain'].every(field=>canonicalJSON(existing[field])===canonicalJSON(collection[field])))throw new Error('Additional endpoint collection collision: '+id);
      // A metadata index may reference an already loaded canonical population,
      // never replace its records with an empty stub or add the population twice.
      canonicalIds.set(id,existingId);collections[existingId]={...existing,pipeline:{...collection.pipeline,loaded:true}};continue;
    }
    if(additional.metadata_only===true&&collection.pipeline?.loaded===true&&collection.members?.length===0){unavailableCanonical.add(id);continue;}
    if(collection.view_role!=='replay'||!Array.isArray(collection.contexts)||!collection.contexts.length||!Array.isArray(collection.members)||!Array.isArray(collection.member_columns)||!Array.isArray(collection.held_context_fields)||!collection.display?.policies||!collection.display?.threats||!Array.isArray(collection.expected_threats)||!/^[a-f0-9]{64}$/i.test(collection.source_sha256??''))throw new Error('Additional endpoint metadata is invalid: '+id);
    if(!Array.isArray(collection.policies)||!collection.policies.length||collection.policies.some(policy=>typeof policy!=='string')||collection.expected_threats.some(threat=>typeof threat!=='string')||collection.contexts.some(context=>!context||!['string','number'].includes(typeof context.id)||!context.held||typeof context.held!=='object'||Array.isArray(context.held)||!Array.isArray(context.scales)||context.scales.some(scale=>!Number.isFinite(scale)))||typeof collection.comparison?.member_semantics!=='string')throw new Error('Additional endpoint context/roster contract is invalid: '+id);
    if(collection.members.some(row=>!Array.isArray(row)||row.length!==collection.member_columns.length))throw new Error('Additional endpoint member schema is invalid: '+id);
    if(!collection.contexts.some(context=>context.id===collection.initial_context_id))throw new Error('Additional endpoint initial context is absent: '+id);
    const knownPolicies=Object.assign({},...Object.values(bundle.collections).map(source=>source.display?.policies??{}));
    const display={...collection.display,policies:Object.fromEntries(Object.entries(collection.display.policies).map(([policyId,meta])=>{
      const identity=value=>String(value).toUpperCase().replace(/[^A-Z0-9]/g,'');
      const known=knownPolicies[policyId]??Object.entries(knownPolicies).find(([id])=>identity(id)===identity(policyId))?.[1];
      const established=typeof known==='object'?known:{};
      return [policyId,{...established,...(typeof meta==='string'?{name:meta}:meta),...Object.fromEntries(['color','shape','order','name','short'].filter(field=>established[field]!==undefined).map(field=>[field,established[field]]))}];
    }))};
    collections[id]={...collection,display};
  }
  if(additional.pipelines!==undefined&&(!Array.isArray(additional.pipelines)||additional.pipelines.some(item=>!item||typeof item.id!=='string'||typeof item.source_path!=='string'||!/^[a-f0-9]{64}$/i.test(item.source_sha256??''))))throw new Error('Endpoint pipeline descriptors are invalid');
  const pipelines=[...(bundle.pipelines??[]),...(additional.pipelines??[]).map(item=>({...item,collectionId:unavailableCanonical.has(item.collectionId)?null:canonicalIds.get(item.collectionId)??item.collectionId,...(unavailableCanonical.has(item.collectionId)?{state:'source-dependency-unavailable',note:'Canonical source feed did not load; empty metadata is not execution evidence.'}:{})}))];
  return {...bundle,collections,pipelines};
}
const canonicalJSON=value=>JSON.stringify(value&&typeof value==='object'?Array.isArray(value)?value.map(item=>JSON.parse(canonicalJSON(item))):Object.fromEntries(Object.keys(value).sort().map(key=>[key,JSON.parse(canonicalJSON(value[key]))])):value);
const preparedRows=collection=>collection.members.map(values=>{
  const row=Object.fromEntries(collection.member_columns.map((field,index)=>[field,values[index]]));
  row.source_file=row.source_file??(row.source_file_index==null?null:collection.source_files?.[row.source_file_index]);return row;
});
export const HORIZON_SCHEDULE_SCHEMA='framework-horizon-schedule/v1';
// Certify an existing schedule; never infer or replace a recorded horizon.
// Arbitrary experiment IDs remain independent held axes without this proof.
export function hasVerifiedHorizonSchedule(collection){
  const annotation=collection?.horizon_schedule;
  if(annotation?.schema!==HORIZON_SCHEDULE_SCHEMA||annotation.position_field!=='experiment'||annotation.horizon_field!=='frames'||annotation.base_field!=='base_frames'||annotation.step_field!=='frame_step')return false;
  if(!Array.isArray(collection.contexts)||!collection.contexts.length||!Array.isArray(collection.member_columns)||!Array.isArray(collection.members))return false;
  const positive=value=>Number.isSafeInteger(value)&&value>0,first=collection.contexts[0]?.held;
  if(!first||!['base_frames','frame_step','runs'].every(key=>positive(first[key])))return false;
  const contexts=new Map();
  for(const context of collection.contexts){
    const held=context?.held;
    if(!held||contexts.has(context.id)||!['experiment','frames','base_frames','frame_step','runs'].every(key=>positive(held[key]))||held.experiment>held.runs||['base_frames','frame_step','runs'].some(key=>held[key]!==first[key])||held.frames!==held.base_frames+(held.experiment-1)*held.frame_step)return false;
    contexts.set(context.id,held);
  }
  const contextIndex=collection.member_columns.indexOf('context'),positionIndex=collection.member_columns.indexOf('experiment');
  if(contextIndex<0||positionIndex<0||!collection.members.length)return false;
  return collection.members.every(row=>Array.isArray(row)&&contexts.has(row[contextIndex])&&row[positionIndex]===contexts.get(row[contextIndex]).experiment);
}
// Adapter-owned lazy loading. No applied scientific state changes until callers
// explicitly Load. Shard identity/schema checks finish before cache registration.
export async function loadPreparedPipeline(model,id,{fetcher=globalThis.fetch,subtle=globalThis.crypto?.subtle}={}){
  const declared=model.bundle.collections[id];
  if(!declared)throw new Error('Unknown prepared pipeline');
  if(declared.pipeline?.loaded!==false)return declared;
  const asset=declared.pipeline.asset,pin=declared.pipeline.asset_sha256;
  if(typeof asset!=='string'||!/^\.\/data\/pipelines\/[A-Za-z0-9_-]+\.json$/.test(asset)||typeof pin!=='string'||!/^[a-f0-9]{64}$/i.test(pin))throw new Error('Invalid pipeline asset identity');
  if(!subtle)throw new Error('SHA-256 verification unavailable; pipeline not activated');
  const response=await fetcher(asset,{cache:'no-store'});
  if(!response.ok)throw new Error('Pipeline data request failed ('+response.status+')');
  const raw=new Uint8Array(await response.arrayBuffer()),digest=new Uint8Array(await subtle.digest('SHA-256',raw));
  const hash=Array.from(digest,value=>value.toString(16).padStart(2,'0')).join('');
  if(hash!==pin)throw new Error('Prepared pipeline hash mismatch');
  const payload=JSON.parse(new TextDecoder().decode(raw)),collection=payload.collection;
  if(payload.schema!=='rcc-prepared-endpoint-pipeline-v1'||payload.synthetic!==false||payload.collectionId!==id||!collection||collection.pipeline?.loaded!==true)throw new Error('Prepared pipeline schema mismatch');
  for(const field of ['source_sha256','source_path','source_id','member_columns','held_context_fields','contexts','policies','expected_threats','grain'])if(canonicalJSON(collection[field])!==canonicalJSON(declared[field]))throw new Error('Prepared pipeline metadata mismatch: '+field);
  if(!Array.isArray(collection.members)||collection.members.some(row=>!Array.isArray(row)||row.length!==collection.member_columns.length)||!Array.isArray(payload.raw_records)||!Array.isArray(payload.record_aliases))throw new Error('Prepared pipeline records are malformed');
  const rows=preparedRows(collection),seen=new Set();
  for(const row of rows){
    if(!Number.isInteger(row.record)||row.record<1||seen.has(row.record))throw new Error('Prepared pipeline original record identity is invalid');seen.add(row.record);
    for(const field of ['efficiency','reward','capacity','scale'])if(row[field]!==null&&row[field]!==undefined&&!Number.isFinite(row[field]))throw new Error('Prepared pipeline numeric field is invalid: '+field);
  }
  if(payload.raw_records.some(row=>!row||!Number.isInteger(row.record)||row.record<1||!row.raw||typeof row.raw!=='object'||Array.isArray(row.raw)||!Array.isArray(row.issues)))throw new Error('Pipeline raw inspection records are malformed');
  const loaded={...collection,display:declared.display,pipeline:{...collection.pipeline,asset,asset_sha256:pin,loaded:true},_raw_records:payload.raw_records,record_aliases:payload.record_aliases};
  model.bundle.collections[id]=loaded;model._rows[id]=rows;
  model._raw_records??={};model._raw_records[id]=payload.raw_records;
  return loaded;
}
function normalize(collection,context,rows,selection=context.held,contextIds=null){
  const contexts=collection.contexts.filter(c=>matches(collection,c,selection)&&(!contextIds||contextIds.has(c.id)));
  const policies=presentation(collection),capacities=[...new Set(contexts.flatMap(c=>c.scales))].sort((a,b)=>a-b);
  const members=rows.filter(r=>contexts.some(c=>r.context===c.id)),index=new Map();
  for(const row of members){const k=key(row.threat,row.policy,row.scale);if(!index.has(k))index.set(k,[]);index.get(k).push(row);}
  const samples=(threat,policy,scale)=>contexts.map(c=>strictMean((index.get(key(threat,policy,scale))??[]).filter(r=>r.context===c.id).map(r=>r.efficiency)));
  const threats=collection.expected_threats.map((id,i)=>({id,name:collection.display?.threats?.[id]??id,shape:shapes[i%shapes.length],
    replay:Object.fromEntries(policies.map(p=>[p.id,capacities.map(c=>samples(id,p.id,c))])),
    medium:Object.fromEntries(policies.map(p=>[p.id,samples(id,p.id,null)]))}));
  const values=members.filter(r=>r.role!=='reference').map(r=>r.efficiency).filter(Number.isFinite);
  const lo=Math.min(0,...values),hi=Math.max(100,...values),held=selection,facts=collection.source_facts??{};
  const mediumHi=Math.max(1,Math.ceil(Math.max(0,...values)*1.05));
  const bound=Math.max(1,Math.max(0,...values)-Math.min(0,...values));
  const initialFocus=threats.some(t=>t.id===collection.display?.preferred_focus)?collection.display.preferred_focus:threats[0]?.id;
  return {id:collection.source_id,synthetic:false,initialFocus,policies,threats,capacities,
    context:{...held,foundation:facts.foundation??collection.source_id,topology:facts.topology??'Unknown',networkScale:facts.networkScale??'Unknown',authority:facts.authority??'Not supplied',replay:held.cap_type==='__all__'?'All selected replay types':held.cap_type??'Not a replay sweep',
      allocator:held.allocator==='__all__'?'All selected allocators':held.allocator??'Receipt-bound campaign',horizon:held.frames==='__all__'?'Descriptive horizon schedule mean':(held.frames??context.frames_count??'Unknown')+' frames',
      block:held.block??'Not supplied',environment:held.env_type??'Unknown'},
    heldContext:{...held},notice:'HISTORICAL SOURCE DATA · DESCRIPTIVE COMPARISONS · LOCAL PREVIEW',
    reference:{name:'Oracle normalization guide (100%)',value:100,role:'Theoretical ratio guide only; raw Oracle efficiencies remain recorded, including blank'},
    scales:{replay:[lo,hi],medium:[lo,mediumHi],delta:bound,plane:bound,mediumGap:Math.max(1,mediumHi-lo),mediumMargin:1},
    sources:{collection:collection.label??collection.source_id,notebook:collection.pipeline&&collection.pipeline.state!=='existing-ready'?'Source-local preparation checks; original exporter/notebook recipe not recovered':'Verification Hub / receipt-bound Q07',status:'Pinned prepared sources; original execution clocks historical or unknown. Preparation is not scientific acceptance.',
      review:'Local integration; scientific review retained',scope:collection.grain,source_facts:facts,
      selected_contexts:contexts.map(c=>({id:c.id,held:{...c.held}})),aggregation_method:contextMethod,
      metric_semantics:collection.metric_semantics??collection.efficiency_derivation??'Recorded source efficiency',pipeline:collection.pipeline??null},
    sourceSummary:{source_id:collection.source_id,source_sha256:collection.source_sha256,source_path:collection.source_path,
      source_recorded_at:collection.source_recorded_at,expected_support_authority:collection.support_authority,
      initial_context_reason:collection.initial_context_reason,source_facts:facts,topology_summary:collection.topology_summary??null,
      metric_label:collection.metric_label??(collection.efficiency_derivation?'Derived Oracle-normalized efficiency (%)':'Recorded Oracle-normalized efficiency (%)'),
      metric_semantics:collection.metric_semantics??collection.efficiency_derivation??'Recorded source efficiency'},
    metricLabel:collection.metric_label??(collection.efficiency_derivation?'Derived Oracle-normalized efficiency (%)':'Recorded Oracle-normalized efficiency (%)'),
    memberSemantics:collection.comparison.member_semantics,aggregationSemantics:contextMethod,
    inferenceBoundary:'No independent-replicate, matched-trajectory, causal or service-equity inference',
    selectedContexts:contexts.map(c=>({id:c.id,held:{...c.held},scales:[...c.scales]})),_index:index,_members:members};
}
export class SourceModel extends ComparisonModel{
  constructor(bundle){
    if(bundle.synthetic!==false||bundle.schema!=='rcc-local-source-view-v1')throw new Error('Expected bounded source-backed view bundle');
    const rows=Object.fromEntries(Object.entries(bundle.collections).map(([role,c])=>[role,preparedRows(c)]));
    const c=bundle.collections.replay,context=c.contexts.find(x=>x.id===c.initial_context_id);
    if(!context)throw new Error('Initial held context absent');
    super(normalize(c,context,rows.replay));this.bundle=bundle;this._rows=rows;this._role='replay';this._context=context;
    this._contextDraft={...context.held};this._sourceDraft='replay';this._replayRole='replay';this._remember={};
    this.contextAdjustments=[];this.contextAdjustmentNotice='';this.responseMetric='performance';
  }
  _capture(){return {applied:structuredClone(this.applied),draft:structuredClone(this.draft),allScopes:Object.fromEntries(['applied','draft'].map(field=>[field,Object.fromEntries(['threats','policies','capacities'].map(k=>{const domain=k==='capacities'?this.data.capacities:this.data[k].map(item=>item.id);return [k,domain.length>0&&domain.length===this[field][k].length&&domain.every(value=>this[field][k].includes(value))];}))])),selection:Object.fromEntries(selectionFields.map(k=>[k,this[k]]))};}
  _restore(state){
    if(!state)return;
    for(const field of ['applied','draft'])this[field]=Object.fromEntries(['threats','policies','capacities'].map(k=>{
      const domain=k==='threats'?this.data.threats.map(t=>t.id):k==='policies'?this.data.policies.map(p=>p.id):this.data.capacities;
      const old=state[field][k],valid=old.filter(v=>domain.includes(v));return [k,state.allScopes?.[field]?.[k]||old.length&&!valid.length?[...domain]:valid];
    }));
    for(const [k,v] of Object.entries(state.selection))this[k]=v;
    const pids=this.data.policies.map(p=>p.id),tids=this.data.threats.map(t=>t.id);
    for(const k of ['reference','contrast','mediumReference','mediumPolicy','fingerprintPolicy'])if(!pids.includes(this[k]))this[k]=pids[0];
    for(const k of ['focus','mediumThreat'])if(!tids.includes(this[k]))this[k]=tids[0];
    for(const k of ['threatScope','mediumThreatScope','fingerprintThreat'])if(!['all','__overall__'].includes(this[k])&&!tids.includes(this[k]))this[k]=tids[0];
    if(!this.positions.includes(this.coordinate))this.coordinate=this.positions[0]??null;
    if(this.capacityScope!=='all'&&!this.positions.includes(this.capacityScope))this.capacityScope='all';
  }
  _activate(role,contextId,state,selection){
    const c=this.bundle.collections[role],context=c.contexts.find(x=>x.id===contextId);
    if(!context)throw new Error('Held context absent; no substitution');
    const view=this.view;Object.assign(this,new ComparisonModel(normalize(c,context,this._projectionRows?.[role]??this._rows[role],selection,this._projectionContextIds?.[role])));
    this.view=view;this._role=role;this._sourceDraft=role;this._context=context;this._contextDraft={...(selection??context.held)};this._appliedContext={...this._contextDraft};this._restore(state);
    this.contextAdjustments=[];this.contextAdjustmentNotice='';
  }
  setView(name){
    if(!['response','patterns','medium'].includes(name))return false;
    const role=name==='medium'&&this.bundle.collections.medium?'medium':this._replayRole;
    if(role!==this._role){
      this._remember[this._role]={contextId:this._context.id,state:this._capture(),selection:{...(this._appliedContext??this._context.held)}};
      const remembered=this._remember[role],c=this.bundle.collections[role];
      this._activate(role,remembered?.contextId??c.initial_context_id,remembered?.state,remembered?.selection);
    }
    this.view=name;return true;
  }
  get recordedObservationMode(){return this.view==='medium'&&!this.bundle.collections.medium;}
  get observationMode(){
    if(!this.recordedObservationMode)return null;
    return {kind:'recorded-endpoint-observations',label:'Recorded endpoint observations',collectionId:this._role,
      selectedScales:[...this.positions],contexts:this.data.selectedContexts.map(context=>({id:context.id,held:{...context.held},declaredScales:[...context.scales],selectedScales:context.scales.filter(scale=>this.positions.includes(scale)),experiment:context.held.experiment??null,horizon:context.held.frames??null})),
      method:observationMethod,boundary:'Original recorded endpoint efficiencies and schedule horizons; not Q07 blocks, independent repeats, within-run learning, convergence, physical delivery or a causal comparison.'};
  }
  _observationSupport(threat,policy){
    const threats=threat?.derived?this.threats:threat?[threat]:[],contexts=this.data.selectedContexts,selected=this.positions;
    const groups=threats.map(item=>{
      const strata=contexts.map(context=>{
        const scales=context.scales.filter(scale=>Number.isFinite(scale)&&selected.includes(scale));
        const cells=scales.map(scale=>{
          const rows=(this.data._index.get(key(item.id,policy,scale))??[]).filter(row=>row.context===context.id);
          return {scale,rows,member_count:rows.length,finite_members:rows.filter(row=>Number.isFinite(row.efficiency)).length,mean:strictMean(rows.map(row=>row.efficiency)),weight:1/scales.length};
        });
        return {context_id:context.id,held_context:{...context.held},selected_scales:scales,cells,mean:strictMean(cells.map(cell=>cell.mean)),weight:1/contexts.length};
      });
      return {threatId:item.id,threat:item.name,strata,mean:strictMean(strata.map(context=>context.mean)),weight:1/threats.length};
    });
    const value=strictMean(groups.map(group=>group.mean));
    return {value,complete:value!==null,groups,method:observationMethod};
  }
  get contextControls(){
    const c=this.bundle.collections[this._sourceDraft],compatible=Object.entries(this.bundle.collections).filter(([id,c])=>id==='replay'||c.view_role==='replay');
    return [...(this.view!=='medium'&&compatible.length>1?[{key:'source_collection',label:'Analysis pipeline',value:this._sourceDraft,options:compatible.map(([value,c])=>({value,label:(c.label??c.source_id??value)+(c.pipeline?.state?' · '+c.pipeline.state:'')}))}]:[]),
      ...c.held_context_fields.map(k=>({key:k,label:c.context_axis_labels?.[k]??k.replaceAll('_',' '),value:this._contextDraft[k],
      options:[...(c.broadening_axes?.includes(k)?[{value:'__all__',label:'All'}]:[]),...[...new Set(c.contexts.map(x=>x.held[k]))].sort().map(value=>({value,label:value}))]}))];
  }
  setContextDraft(field,value){
    if(field==='source_collection'){
      const next=this.bundle.collections[value];
      if(this.view==='medium'||!next||(value!=='replay'&&next.view_role!=='replay'))return false;
      this._sourceDraft=value;this._contextDraft={...next.contexts.find(c=>c.id===next.initial_context_id).held};
      this.contextAdjustments=[];this.contextAdjustmentNotice='Source collection changes on Load; sources never pool.';return true;
    }
    const c=this.bundle.collections[this._sourceDraft];
    if(!c.held_context_fields.includes(field))return false;
    const allowed=[...new Set(c.contexts.map(x=>x.held[field]))],typed=allowed.find(v=>String(v)===String(value));
    if(value==='__all__'&&c.broadening_axes?.includes(field)){this._contextDraft[field]=value;this.contextAdjustments=[];this.contextAdjustmentNotice='All uses equal context-stratum weights with complete support; schedule means are descriptive.';return true;}
    if(typed===undefined)return false;
    value=typed;
    const candidates=c.contexts.filter(x=>x.held[field]===value);
    if(!candidates.length)return false;
    const score=x=>c.held_context_fields.filter(k=>x.held[k]===this._contextDraft[k]).length;
    candidates.sort((a,b)=>score(b)-score(a)||Number(a.id)-Number(b.id));
    const trial={...this._contextDraft,[field]:value};
    if(c.contexts.some(x=>matches(c,x,trial))){this._contextDraft=trial;this.contextAdjustments=[];this.contextAdjustmentNotice='';return true;}
    this.contextAdjustments=c.held_context_fields.filter(k=>k!==field&&this._contextDraft[k]!=='__all__'&&candidates[0].held[k]!==this._contextDraft[k])
      .map(k=>({key:k,before:this._contextDraft[k],after:candidates[0].held[k]}));
    this.contextAdjustmentNotice=this.contextAdjustments.length?'Selecting '+field.replaceAll('_',' ')+' = '+value+
      ' also changes '+this.contextAdjustments.map(a=>a.key.replaceAll('_',' ')+': '+a.before+' → '+a.after).join('; ')+
      '. Load applies this existing source context.':'';
    this._contextDraft=Object.fromEntries(c.held_context_fields.map(k=>[k,this._contextDraft[k]==='__all__'?'__all__':candidates[0].held[k]]));return true;
  }
  get pending(){return super.pending||this._sourceDraft!==this._role||JSON.stringify(this._contextDraft)!==JSON.stringify(this._appliedContext??this._context.held);}
  load(){
    const c=this.bundle.collections[this._sourceDraft],context=c.contexts.find(x=>matches(c,x,this._contextDraft));
    if(c.pipeline?.loaded===false)throw new Error('Prepared pipeline is not loaded and hash verified; applied analysis preserved');
    if(!context)throw new Error('Unavailable held context; no synthetic substitute');
    if(this.pending){
      const role=this._sourceDraft,selection={...this._contextDraft};
      this._remember[this._role]={contextId:this._context.id,state:this._capture(),selection:{...(this._appliedContext??this._context.held)}};
      this._activate(role,context.id,this._capture(),selection);if(role!=='medium')this._replayRole=role;
    }
    super.load();
    this.contextAdjustments=[];this.contextAdjustmentNotice='';
  }
  replayValue(policy,capacity,threat=this.focused){return strictMean(threat?.replay?.[policy]?.[this.data.capacities.indexOf(capacity)]);}
  mediumValue(threat,policy){return this.recordedObservationMode?this._observationSupport(threat,policy).value:strictMean(threat?.medium?.[policy]);}
  // Progression is resolved from effective evidence, not a dropdown's All label.
  // A frame here is an original endpoint horizon, never a synthetic time bin.
  responseMetricDefinition(metric=this.responseMetric??'performance'){
    const definitions={
      performance:{id:'performance',label:'Overall performance (%)',axis:'Efficiency (%)',unit:'%',signed:false,
        formula:'Recorded efficiency in the selected threat scope; Overall retains the existing equal selected-threat mean.'},
      response:{id:'response',label:'Policy response (pp)',axis:'Policy response (pp)',unit:'pp',signed:true,
        formula:'Efficiency at this coordinate minus efficiency at the first selected recorded coordinate.'},
      gap:{id:'gap',label:'Gap to Oracle (%)',axis:'Gap to Oracle (%)',unit:'%',signed:false,
        formula:'Oracle gap (%) = 100 minus Oracle-normalized efficiency (%), at each recorded coordinate. Lower is closer to Oracle; every policy uses the same Oracle reference.'},
      gapReduction:{id:'gapReduction',label:'Oracle-relative gap reduction (%)',axis:'Oracle-relative gap reduction (%)',unit:'%',signed:false,
        formula:'Oracle-relative gap reduction (%) = 100 minus remaining Oracle gap (%); numerically equal to Oracle-normalized efficiency, not initial-gap closure.'},
      gapClosed:{id:'gapClosed',label:'Initial Oracle gap closed (%)',axis:'Initial Oracle gap closed (%)',unit:'%',signed:false,
        formula:'100 × (initial Oracle gap minus current Oracle gap) / initial Oracle gap. Initial means the first selected recorded coordinate; undefined when the initial gap is zero or negative.'},
      gapRemaining:{id:'gapRemaining',label:'Initial Oracle gap remaining (%)',axis:'Initial Oracle gap remaining (%)',unit:'%',signed:false,
        formula:'100 × current Oracle gap / initial Oracle gap. Initial means the first selected recorded coordinate; undefined when the initial gap is zero or negative.'}
    };
    return Object.hasOwn(definitions,metric)?definitions[metric]:null;
  }
  setResponseMetric(metric){
    if(!this.responseMetricDefinition(metric))return false;
    this.responseMetric=metric;return true;
  }
  responseMetricPlot({metric=this.responseMetric??'performance',threat=this.displayThreat,coordinates=this.visiblePositions,left=48,right=710,top=25,bottom=260,nativeMetrics=this.nativeMetrics??null}={}){
    const definition=this.responseMetricDefinition(metric);
    if(!definition)throw new TypeError('Unknown routing response metric.');
    const progression=this.responseProgression(),horizon=progression.kind==='horizon';
    const raw=horizon?progression:this.replayPlot({threat,coordinates:[...coordinates].sort((a,b)=>a-b),left,right,top,bottom});
    const selectedCoordinates=horizon?raw.coordinates:raw.coordinates.map(point=>point.capacity),first=selectedCoordinates[0];
    const series=raw.series.filter(series=>this.policies.some(policy=>policy.id===series.policy.id)).map(series=>{
      const baseline=series.points[0]?.value??null,initialGap=nativeMetrics?null:oracleGap(baseline);
      const nativePoints=nativeMetrics?.curve(series.points.map(point=>point.value));
      const points=series.points.map((point,index)=>{
        const efficiency=point.value;
        let value=efficiency;
        if(nativePoints)value=nativePoints[index]?.[metric]??null;
        else if(metric==='response')value=horizon?efficiency===null||baseline===null?null:efficiency-baseline:
          this.delta(threat,series.policy.id,first,point.capacity);
        else if(metric==='gap')value=oracleGap(efficiency);
        else if(metric==='gapReduction')value=efficiency===null?null:100-oracleGap(efficiency);
        else if(metric==='gapClosed'||metric==='gapRemaining'){
          const currentGap=oracleGap(efficiency);
          value=currentGap===null||initialGap===null||initialGap<=0?null:
            100*(metric==='gapClosed'?initialGap-currentGap:currentGap)/initialGap;
        }
        return {...point,efficiency,nativePerformance:nativePoints?.[index]??null,value:Number.isFinite(value)?value:null,state:point.state==='out-of-range'?'out-of-range':Number.isFinite(value)?'source-backed':'incomplete-source-support'};
      });
      return {...series,points};
    });
    const values=series.flatMap(series=>series.points.map(point=>point.value)).filter(Number.isFinite);
    const bound=Math.max(1,...values.map(Math.abs)),domain=definition.signed?[-bound,bound]:metric==='performance'?raw.domain:
      [Math.min(0,...values),Math.max(100,...values)];
    const [lo,hi]=domain,axis=horizon?selectedCoordinates:raw.axisCoordinates.map(point=>point.capacity),start=axis[0],end=axis.at(-1);
    const x=coordinate=>start===end?(left+right)/2:left+(coordinate-start)/(end-start)*(right-left);
    const y=value=>bottom-(value-lo)/(hi-lo)*(bottom-top);
    for(const item of series){
      item.segments=[];let segment=[];
      for(const point of item.points){
        point.x=x(horizon?point.frame:point.capacity);point.y=point.value===null||point.state==='out-of-range'?null:y(point.value);
        if(point.y===null){if(segment.length)item.segments.push(segment);segment=[];}else segment.push(point);
      }
      if(segment.length)item.segments.push(segment);
    }
    const guide=metric==='gap'?{name:'Oracle zero-gap reference',value:0}:
      metric==='gapClosed'?{name:'Initial Oracle gap fully closed',value:100}:
      metric==='gapRemaining'?{name:'Initial Oracle gap remaining',value:100}:
      definition.signed?{name:'No change',value:0}:this.data.reference;
    return {...raw,kind:horizon?'horizon':'scale',series,domain,metric:definition,baseline:first,calculator:nativeMetrics?.calculator??null,
      reference:{...guide,y:y(guide.value)},ticks:Array.from({length:5},(_,index)=>{const value=lo+(hi-lo)*index/4;return {value,y:y(value)};})};
  }
  get responseMetricOptions(){
    return ['performance','response','gap','gapReduction','gapClosed','gapRemaining'].map(id=>{
      const plot=this.responseMetricPlot({metric:id});
      return {...plot.metric,available:plot.series.some(series=>series.points.some(point=>point.value!==null))};
    });
  }
  responseProgression({includeReference=false}={}){
    const scales=[...this.visiblePositions].sort((a,b)=>a-b);
    if(scales.length!==1)return {kind:'scale',coordinates:scales,label:'Configured replay multiplier · selected source context'};
    const collection=this.bundle.collections[this._role],scale=scales[0];
    const schedule=hasVerifiedHorizonSchedule(collection);
    const fields=collection.held_context_fields.filter(field=>field!=='frames'&&!(schedule&&field==='experiment'));
    const signature=context=>JSON.stringify(fields.map(field=>context.held[field]));
    const anchors=new Map(this.data.selectedContexts.map(context=>[signature(context),context.held]));
    const contextIds=this._projectionContextIds?.[this._role];
    const contexts=collection.contexts.filter(context=>(!contextIds||contextIds.has(context.id))&&anchors.has(signature(context))&&context.held.frames!==''&&context.held.frames!=null&&Number.isFinite(Number(context.held.frames)));
    const coordinates=[...new Set(contexts.map(context=>Number(context.held.frames)))].sort((a,b)=>a-b);
    const selectedIds=new Set(contexts.map(context=>context.id)),index=new Map();
    for(const row of this._projectionRows?.[this._role]??this._rows[this._role])if(selectedIds.has(row.context)&&row.scale===scale){
      const k=JSON.stringify([row.context,row.threat,row.policy]);
      if(!index.has(k))index.set(k,[]);index.get(k).push(row);
    }
    const threats=this.visibleThreats;
    const policies=includeReference?this.data.policies.filter(policy=>this.applied.policies.includes(policy.id)||policy.id===this.reference):this.policies;
    const series=policies.map(policy=>({policy,points:coordinates.map(frame=>{
      const groups=threats.map(threat=>({threatId:threat.id,strata:[...anchors].map(([identity,held])=>{
        const candidates=contexts.filter(context=>signature(context)===identity&&Number(context.held.frames)===frame);
        const members=candidates.flatMap(context=>index.get(JSON.stringify([context.id,threat.id,policy.id]))??[]);
        return {held:{...held,frames:frame},contextIds:candidates.map(context=>context.id),members,
          value:candidates.length===1?strictMean(members.map(row=>row.efficiency)):null};
      })}));
      const values=groups.map(group=>strictMean(group.strata.map(stratum=>stratum.value)));
      const value=strictMean(values),allStrata=groups.flatMap(group=>group.strata);
      return {frame,value,state:value===null?'incomplete-source-support':'source-backed',groups,
        support:{available:allStrata.filter(stratum=>stratum.value!==null).length,expected:allStrata.length}};
    })}));
    const selected=coordinates.includes(this.responseFrame)?this.responseFrame:
      coordinates.includes(Number(this.data.heldContext.frames))?Number(this.data.heldContext.frames):coordinates[0]??null;
    const movements=series.flatMap(s=>s.points.slice(1).flatMap((point,i)=>{
      const before=s.points[i];return point.value===null||before.value===null?[]:
        [{policy:s.policy,from:before.frame,to:point.frame,delta:point.value-before.value}];
    }));
    const values=series.flatMap(s=>s.points.map(point=>point.value)).filter(Number.isFinite);
    return {kind:'horizon',scale,coordinates,selected,series,movements,
      domain:[Math.min(0,...values),Math.max(100,...values)],
      label:'Recorded horizon (frames) · configured multiplier ×'+scale+' held',
      method:contextMethod,
      boundary:schedule?'Descriptive endpoint horizon response, not within-run learning or independent same-horizon replications. Original framework schedule position accompanies the recorded horizon under the validated base/step equation; other held axes stay separate and source families never pool.':'Descriptive endpoint horizon response, not within-run learning or independent same-horizon replications. Only the horizon changes within each source stratum; original source families never pool.',
      ...(schedule?{schedule:{...collection.horizon_schedule}}:{}),
      pinnedContext:{...this.data.heldContext},strata:[...anchors.values()].map(held=>Object.fromEntries(fields.map(field=>[field,held[field]])))};
  }
  selectResponseFrame(frame){
    const plot=this.responseProgression();
    if(plot.kind!=='horizon'||!plot.coordinates.includes(frame))return false;
    this.responseFrame=frame;return true;
  }
  responseHorizonSource(frame,policyId=null){
    const plot=this.responseProgression();
    if(plot.kind!=='horizon'||!plot.coordinates.includes(frame)||policyId!==null&&!this.policies.some(policy=>policy.id===policyId))return null;
    return previewEvidence({synthetic:false,source:this.data.sourceSummary,scale:plot.scale,frame,
      method:plot.method,boundary:plot.boundary,pinned_configuration:plot.pinnedContext,...(plot.schedule?{schedule:plot.schedule}:{}),
      points:plot.series.filter(series=>policyId===null||series.policy.id===policyId).map(series=>{
        const point=series.points.find(point=>point.frame===frame);
        return {policy:series.policy.id,value:point.value,unit:this.data.metricLabel,state:point.state,support:point.support,
          weights:{threat:point.groups.length?1/point.groups.length:null,context_stratum:plot.strata.length?1/plot.strata.length:null},
          groups:point.groups.map(group=>({threatId:group.threatId,strata:group.strata.map(stratum=>({
            held:stratum.held,contextIds:stratum.contextIds,value:stratum.value,
            members:stratum.members.map(row=>this._evidence(row))}))}))};
      })});
  }
  aggregatePoint(policy,capacity,metric='replay'){
    if(metric==='medium'&&this.recordedObservationMode){
      const members=this.threats.map(threat=>{const support=this._observationSupport(threat,policy);return {threatId:threat.id,threat:threat.name,samples:support.groups[0]?.strata.map(context=>context.mean)??[],mean:support.value,context_support:this.contextSupport(threat,policy,null),source_members:this._support(threat,policy,null)};});
      const available=members.filter(member=>member.mean!==null).length,complete=members.length>0&&available===members.length;
      return {value:complete?strictMean(members.map(member=>member.mean)):null,available,expected:members.length,complete,members,method:observationMethod,memberSemantics:this.data.memberSemantics,inferenceBoundary:this.observationMode.boundary};
    }
    const members=this.threats.map(t=>{
      const samples=metric==='medium'?t.medium?.[policy]:t.replay?.[policy]?.[this.data.capacities.indexOf(capacity)];
      return {threatId:t.id,threat:t.name,samples:samples??[],mean:strictMean(samples),context_support:this.contextSupport(t,policy,metric==='medium'?null:capacity),
        source_members:this._support(t,policy,metric==='medium'?null:capacity)};
    });
    const available=members.filter(m=>m.mean!==null).length,complete=members.length>0&&available===members.length;
    return {value:complete?meanEfficiency(members.map(m=>m.mean)):null,available,expected:members.length,complete,members,
      method:this.data.aggregationSemantics,memberSemantics:this.data.memberSemantics,inferenceBoundary:this.data.inferenceBoundary};
  }
  _evidence(row){
    const collection=this.bundle.collections[this._role],digest=row.source_sha256??collection.source_sha256;
    const locate=record=>'sha256:'+digest+':csv-record:'+record;
    const originalContext=collection.contexts.find(c=>c.id===row.context);
    const ref=this._rows[this._role].find(r=>row.reference_locator?r.source_locator===row.reference_locator:r.record===row.reference_record);
    return {...row,source_locator:row.source_locator??locate(row.record),source_record:row.record,source_sha256:digest,
      reference_locator:row.reference_locator??(row.reference_record==null?null:locate(row.reference_record)),role:row.role,efficiency:row.efficiency,raw_efficiency:row.raw_efficiency,
      reward:row.reward,raw_reward:row.raw_reward,context_id:row.context,held_context:{...originalContext?.held},threat:row.threat,policy:row.policy,
      ...(row.source_file!==null?{source_file:row.source_file,experiment:row.experiment}:{}),
      ...(row.run_id!=null?{run_id:row.run_id,attempt_no:row.attempt_no,block:originalContext?.held.block??row.block,
        completion_sha256:row.completion_sha256,availability_sha256:row.availability_sha256}:{}),
      ...(row.scale!==null?{scale:row.scale,raw_scale:row.raw_scale,configured_capacity:row.capacity,raw_configured_capacity:row.raw_capacity}:{}),
      oracle:ref?{...ref,source_locator:ref.source_locator??locate(ref.record),source_sha256:ref.source_sha256??collection.source_sha256,raw_efficiency:ref.raw_efficiency,efficiency:ref.efficiency,
        raw_reward:ref.raw_reward,reward:ref.reward,run_id:ref.run_id,attempt_no:ref.attempt_no,
        completion_sha256:ref.completion_sha256,availability_sha256:ref.availability_sha256}:null};
  }
  _support(threat,policy,capacity){
    if(!threat)return [];
    if(capacity===null&&this.recordedObservationMode)return this._observationSupport(threat,policy).groups.flatMap(group=>group.strata.flatMap(context=>context.cells.flatMap(cell=>cell.rows.map(row=>({...this._evidence(row),aggregation_weight:group.weight*context.weight*cell.weight/cell.rows.length,aggregation_scope:{threat:group.threatId,context:context.context_id,scale:cell.scale},aggregation_method:observationMethod})))));
    const threats=threat.derived?this.threats:[threat];
    return threats.flatMap(t=>(this.data._index.get(key(t.id,policy,capacity))??[]).map(row=>this._evidence(row)));
  }
  contextSupport(threat,policy,capacity){
    if(capacity===null&&this.recordedObservationMode){
      const support=this._observationSupport(threat,policy),strata=support.groups.flatMap(group=>group.strata.map(context=>({threatId:group.threatId,context_id:context.context_id,held_context:context.held_context,selected_scales:context.selected_scales,member_count:context.cells.reduce((n,cell)=>n+cell.member_count,0),finite_members:context.cells.reduce((n,cell)=>n+cell.finite_members,0),mean:context.mean,weight:group.weight*context.weight,scales:context.cells.map(({rows,...cell})=>cell)})));
      return {method:observationMethod,selected_strata:strata.length,available_strata:strata.filter(context=>context.mean!==null).length,complete:support.complete,value:support.value,strata};
    }
    const strata=this.data.selectedContexts.map(c=>{
      const rows=(this.data._index.get(key(threat?.id,policy,capacity))??[]).filter(r=>r.context===c.id);
      return {context_id:c.id,held_context:c.held,member_count:rows.length,finite_members:rows.filter(r=>Number.isFinite(r.efficiency)).length,mean:strictMean(rows.map(r=>r.efficiency))};
    });
    return {method:contextMethod,selected_strata:strata.length,available_strata:strata.filter(s=>s.mean!==null).length,complete:strata.length>0&&strata.every(s=>s.mean!==null),strata};
  }
  source(threat,policy,capacity){
    if(this.view==='medium')return this.mediumSource(threat,policy);
    return {synthetic:false,source:this.data.sourceSummary,context:this.data.context,held_context:this.data.heldContext,
      threat:threat?.name??null,policy:this.data.policies.find(p=>p.id===policy)?.name??policy,capacity,
      value:this.replayValue(policy,capacity,threat),unit:this.data.metricLabel,
      inputs:this._support(threat,policy,capacity),selected_contexts:this.data.selectedContexts,
      context_aggregation:threat?.derived?this.threats.map(t=>({threat:t.id,...this.contextSupport(t,policy,capacity)})):this.contextSupport(threat,policy,capacity),
      ...(threat?.derived?{aggregation:this.aggregatePoint(policy,capacity)}:{}),
      memberSemantics:this.data.memberSemantics,validation:this.data.inferenceBoundary};
  }
  mediumSource(threat,policyId){
    const policy=this.data.policies.find(p=>p.id===policyId);if(!threat||!policy)return null;
    const row=this.mediumComparison(threat,policy),reference=row.reference;
    if(this.recordedObservationMode)return {synthetic:false,source:this.data.sourceSummary,collection:this._role,observationMode:this.observationMode,context:this.data.context,
      held_context:this.data.heldContext,threat:threat.name,policy:policy.name,capacity:this.positions.length===1?this.positions[0]:null,selected_scales:[...this.positions],value:row.value,
      unit:this.data.metricLabel,reference:reference?.name??null,referenceValue:row.referenceValue,gap:row.gap,gapUnit:'percentage points',state:row.state,formula:'policy efficiency - reference-model efficiency',
      inputs:{policy:this._support(threat,policyId,null),reference:reference?this._support(threat,reference.id,null):[]},context_aggregation:{policy:this.contextSupport(threat,policyId,null),reference:reference?this.contextSupport(threat,reference.id,null):null},
      selected_contexts:this.data.selectedContexts,aggregation_method:observationMethod,...(threat.derived?{aggregation:{policy:this.aggregatePoint(policyId,null,'medium'),reference:reference?this.aggregatePoint(reference.id,null,'medium'):null}}:{}),
      comparisonScope:'Selected original endpoint source contexts and recorded schedule horizons; numeric replay-scale members retain their original identities. No independent-block, convergence or causal interpretation.',memberSemantics:this.data.memberSemantics,validation:this.observationMode.boundary};
    return {synthetic:false,source:this.data.sourceSummary,collection:'medium',context:this.data.context,
      held_context:this.data.heldContext,threat:threat.name,policy:policy.name,capacity:null,value:row.value,
      unit:this.data.metricLabel,reference:reference?.name??null,referenceValue:row.referenceValue,
      gap:row.gap,gapUnit:'percentage points',state:row.state,formula:'policy efficiency - reference-model efficiency',
      inputs:{policy:this._support(threat,policyId,null),reference:reference?this._support(threat,reference.id,null):[]},
      selected_contexts:this.data.selectedContexts,aggregation_method:contextMethod,
      ...(threat.derived?{aggregation:{policy:this.aggregatePoint(policyId,null,'medium'),
        reference:reference?this.aggregatePoint(reference.id,null,'medium'):null}}:{}),
      comparisonScope:'Original Q07 block '+this.data.heldContext.block+' only; not a replay sweep',
      memberSemantics:this.data.memberSemantics,validation:this.data.inferenceBoundary};
  }
  fingerprintSource(point=this.selectedFingerprint){
    if(!point)return null;
    const reference=this.data.policies.find(p=>p.id===this.reference),scales=this.fingerprintScales;
    const first=scales[0],last=scales.at(-1);
    const gap=this.fingerprintGapPoint(point.threat,reference,point.policy,scales);
    return {synthetic:false,source:this.data.sourceSummary,context:this.data.context,held_context:this.data.heldContext,selected_contexts:this.data.selectedContexts,aggregation_method:contextMethod,
      threat:point.threat.name,policy:point.policy.name,state:point.state,
      inputs:point.values.map(v=>({...v,members:this._support(point.threat,point.policy.id,v.capacity)})),
      inputUnit:this.data.metricLabel,formulas:{horizontal:'middle - first',vertical:'last - middle',net:'last - first'},
      differences:{horizontal:point.x,vertical:point.y,net:point.net},differenceUnit:'percentage points',
      relativeGapChange:{policy:point.policy.name,reference:reference?.name??null,
        pinnedReferenceVisible:this.policies.some(p=>p.id===reference?.id),first,last,
        start:gap.start,end:gap.end,value:gap.value,state:gap.state,units:'percentage points',
        formula:'(policy last - reference last) - (policy first - reference first)',
        inputs:{policyStart:this._support(point.threat,point.policy.id,first),
          referenceStart:reference?this._support(point.threat,reference.id,first):[],
          policyEnd:this._support(point.threat,point.policy.id,last),
          referenceEnd:reference?this._support(point.threat,reference.id,last):[]}},
      memberSemantics:this.data.memberSemantics,validation:this.data.inferenceBoundary};
  }
  gap(threat,policy,capacity,reference){
    const pid=typeof policy==='string'?policy:policy?.id,rid=typeof reference==='string'?reference:reference?.id;
    const p=this.value(threat,pid,capacity),r=this.value(threat,rid,capacity);
    return this.nativeMetrics?this.nativeMetrics.difference(r,p):p===null||r===null?null:p-r;
  }
  delta(threat,policy,from,to){
    if(this.nativeMetrics)return this.nativeMetrics.difference(this.value(threat,policy,from),this.value(threat,policy,to));
    return super.delta(threat,policy,from,to);
  }
  pairSource(threat,a,b,capacity){
    const aid=typeof a==='string'?a:a?.id,bid=typeof b==='string'?b:b?.id;
    return {synthetic:false,formula:'B minus A',unit:'percentage points',value:this.gap(threat,bid,capacity,aid),
      inputs:{a:this.source(threat,aid,capacity),b:this.source(threat,bid,capacity)},validation:this.data.inferenceBoundary};
  }
  get coverageText(){
    const positions=this.view==='medium'?[null]:this.positions;
    const available=this.threats.reduce((n,t)=>n+this.policies.reduce((v,p)=>v+positions.filter(c=>
      (this.view==='medium'?this.mediumValue(t,p.id):this.replayValue(p.id,c,t))!==null).length,0),0);
    const supports=this.threats.flatMap(t=>this.policies.flatMap(p=>positions.map(c=>this.contextSupport(t,p.id,c))));
    const supported=supports.reduce((n,s)=>n+s.available_strata,0),expected=supports.reduce((n,s)=>n+s.selected_strata,0);
    return available+' / '+(this.threats.length*this.policies.length*positions.length)+' source points available · '+this.data.selectedContexts.length+' selected context strata · '+supported+' / '+expected+' stratum points supported · '+contextMethod+' · '+this.data.memberSemantics+(this.additionalSourceError?' · ADDITIONAL ENDPOINT FAMILIES UNAVAILABLE: '+this.additionalSourceError:'')+(this.pipelineIndexError?' · PIPELINE INDEX UNAVAILABLE: '+this.pipelineIndexError:'');
  }
}
