// Local catalog/evidence adapter. No polling, scientific reduction or status promotion.
import {ExperimentStore} from './vendor/rcc/dashboard-model.mjs';
import {evaluatorEvidence} from './vendor/rcc/evidence-model.mjs';
const BOUNDARY='Historical artifacts only; current execution is NOT_CAPTURED/UNKNOWN. A matching cell ID is a catalog lookup, not proof of matched configuration, trajectory or scientific validation.';
const message=value=>value instanceof Error?value.message:typeof value==='string'?value:JSON.stringify(value);
const distinct=values=>[...new Set(values.filter(v=>v!==undefined&&v!==null&&v!==''))];
function normalizedErrors(input){
 if(Array.isArray(input))return Object.fromEntries(input.map((e,i)=>['input-'+i,message(e)]));
 return Object.fromEntries(Object.entries(input??{}).map(([k,v])=>[k,message(v)]));
}
function validRegistry(registry){
 if(!registry||typeof registry!=='object'||!Array.isArray(registry.profiles))throw new Error('Registry is missing or has no profiles array');
 for(const p of registry.profiles){
  if(!p||!Array.isArray(p.cells)||!Array.isArray(p.capacity_scales)||p.cells.length!==p.capacity_scales.length||
    !Number.isInteger(p.blocks)||p.blocks<1||p.cells.some(id=>typeof id!=='string'||!id.trim())||
    p.capacity_scales.some(value=>value===null||value===undefined||String(value).trim()===''))
   throw new Error('Invalid registry profile cell/capacity/block contract');
 }
 return new ExperimentStore(registry);
}
function validHistorical(snapshot){
 if(!snapshot||typeof snapshot!=='object'||!Array.isArray(snapshot.rows)||
   snapshot.rows.some(row=>!row||typeof row!=='object'||typeof row.cell_id!=='string'||!row.cell_id.trim()))
  throw new Error('Historical results are missing or violate the rows/cell_id contract');
 if(typeof snapshot.observed_at!=='string'||!Number.isFinite(Date.parse(snapshot.observed_at)))
  throw new Error('Historical results have no valid original observation clock');
 if(snapshot.cells!==undefined&&!Array.isArray(snapshot.cells))throw new Error('Historical cells metadata must be an array');
 const declarations=new Map();
 for(const entry of [...(snapshot.cells??[]),...snapshot.rows]){
  if(!entry||typeof entry!=='object'||typeof entry.cell_id!=='string'||!entry.cell_id.trim())
   throw new Error('Historical cell metadata has no valid cell_id');
  for(const field of ['configured_models','configured_scenarios']){
   if(!Object.hasOwn(entry,field))continue;
   const values=entry[field];
   if(!Array.isArray(values)||values.some(v=>typeof v!=='string'||!v.trim())||new Set(values).size!==values.length)
    throw new Error('Invalid historical '+field+' declaration for '+entry.cell_id);
  }
  if(Object.hasOwn(entry,'blocks')&&(!Number.isInteger(entry.blocks)||entry.blocks<1))
   throw new Error('Invalid historical blocks declaration for '+entry.cell_id);
  const cell=declarations.get(entry.cell_id)??{};
  for(const field of ['configured_models','configured_scenarios','blocks']){
   if(!Object.hasOwn(entry,field))continue;
   const signature=JSON.stringify(Array.isArray(entry[field])?[...entry[field]].sort():entry[field]);
   if(cell[field]!==undefined&&cell[field]!==signature)
    throw new Error('Conflicting historical '+field+' declarations within '+entry.cell_id);
   cell[field]=signature;
  }
  declarations.set(entry.cell_id,cell);
 }
 return snapshot;
}
export class LocalWorkspaceModel{
 constructor(bundle,{registry,historical,feeds,errors}={}){
  this.bundle=bundle;this.errors=normalizedErrors(errors);this.store=null;this.historical=null;this.feeds=[];
  if(!bundle||!bundle.collections||typeof bundle.collections!=='object')this.errors.bundle='Source collection bundle unavailable; Insights source is separate';
  try{this.store=validRegistry(registry);}catch(error){this.errors.registry=message(error);}
  try{this.historical=validHistorical(historical);}catch(error){this.errors.historical=message(error);}
  if(feeds!==undefined&&feeds!==null){
   if(Array.isArray(feeds))this.feeds=feeds;
   else if(Array.isArray(feeds.feeds))this.feeds=feeds.feeds;
   else this.errors.feeds='Feed-readiness summary has no feeds array';
  }else this.errors.feeds??='Feed-readiness summary not captured';
  const coverage=this._coverage();
  if(coverage.unregisteredRows>0)this.errors.historicalCoverage=coverage.unregisteredRows+
   ' historical rows reference '+coverage.unregisteredCellIds.length+' cell IDs absent from the registry. '+
   'They remain in the original historical source (data/historical-results.json) and are excluded from registry selection.';
 }
 get available(){return Boolean(this.store&&this.historical);}
 _require(){if(!this.available)throw new Error('Historical Explorer unavailable: '+[this.errors.registry,this.errors.historical].filter(Boolean).join('; '));}
 _coverage(){
  if(!this.store||!this.historical)return {fullSourceRows:this.historical?.rows.length??null,
   registeredRows:null,unregisteredRows:null,unregisteredCellIds:[]};
  const ids=new Set(this.store.catalog.map(cell=>cell.id)),unregistered=this.historical.rows.filter(row=>!ids.has(row.cell_id));
  return {fullSourceRows:this.historical.rows.length,registeredRows:this.historical.rows.length-unregistered.length,
   unregisteredRows:unregistered.length,unregisteredCellIds:distinct(unregistered.map(row=>row.cell_id)).sort()};
 }
 _collectionSummary(key,c){
  const efficiency=c.member_columns.indexOf('efficiency'),values=c.members.map(row=>row[efficiency]);
  return {key,label:c.label??(key==='replay'?'Historical replay summaries':key==='medium'?'Original medium campaign blocks':key),
   records:c.members.length,contexts:c.contexts.length,policies:c.policies.length,threats:c.expected_threats.length,
   knownEfficiencies:values.filter(Number.isFinite).length,missingEfficiencies:values.filter(v=>!Number.isFinite(v)).length,
   trueZeros:values.filter(v=>v===0).length,sourceId:c.source_id,sourceHash:c.source_sha256,sourcePath:c.source_path,
   sourceRecordedAt:c.source_recorded_at??null,grain:c.grain};
 }
 summary(){
  const error=[this.errors.registry,this.errors.historical].filter(Boolean).join('; ');
  const coverage=this._coverage();
  const selectedIds=this.experimentProjection?new Set(this.experimentProjection.status('overview').records.filter(record=>record.kind==='endpoint').map(record=>record.collectionId)):null;
  const selectedCollections=Object.entries(this.bundle?.collections??{}).filter(([key])=>!selectedIds||selectedIds.has(key));
  const scopedCells=this.experimentProjection?this._cells():null,scopedIds=scopedCells?new Set(scopedCells.map(cell=>cell.id)):null;
  return {collections:selectedCollections.map(([key,c])=>{
    const summary=this._collectionSummary(key,c);if(!this.experimentProjection)return summary;
    if(c.pipeline?.loaded===false)return {...summary,records:null,knownEfficiencies:null,missingEfficiencies:null,trueZeros:null};
    const rows=this.experimentProjection.endpointRows(key),values=rows.map(row=>row.efficiency);
    return {...summary,records:rows.length,contexts:new Set(rows.map(row=>row.context)).size,policies:new Set(rows.map(row=>row.policy)).size,threats:new Set(rows.map(row=>row.threat)).size,knownEfficiencies:values.filter(Number.isFinite).length,missingEfficiencies:values.filter(v=>!Number.isFinite(v)).length,trueZeros:values.filter(v=>v===0).length};
   }),
   execution:{configured:scopedCells?scopedCells.length:this.store?.catalog.length??null,historicalRows:scopedIds?(this.historical?.rows??[]).filter(row=>scopedIds.has(row.cell_id)).length:this.historical?.rows.length??null,
    registeredRows:coverage.registeredRows,unregisteredRows:coverage.unregisteredRows,unregisteredCellIds:coverage.unregisteredCellIds,
    observedAt:this.historical?.observed_at??null,current:false,status:'NOT_CAPTURED',...(error?{error}:{}),
    scope:'Configured evaluator profiles only; separate reference-foundation receipt protocols are not synthesized into this catalog'},
   feeds:this.feeds,errors:{...this.errors},
   boundaries:[BOUNDARY,'Collection missing-efficiency counts include blank Oracle reference-role fields; they are descriptive counts, not failed-policy counts.',
    'Reference foundations and overlapping fairness/service evidence remain separate; no combined population is asserted.']};
 }
 filterOptions(){
  if(!this.store)return [];
  return [['foundation','Foundation / tier','tier'],['replay','Replay','replay'],['capacity','Replay multiplier','capacity'],
    ['allocator','Configured allocator','allocator'],['environment','Configured environment','configuredEnvironment']]
    .map(([key,label,field])=>{
      const values=distinct(this.store.catalog.map(c=>field==='configuredEnvironment'?(c.environment??c.campaign_environment):c[field]));
      values.sort(key==='capacity'?(a,b)=>Number(a)-Number(b):(a,b)=>String(a).localeCompare(String(b)));
      return {key,label,options:values.map(value=>({value:String(value),label:String(value)}))};
    }).filter(axis=>axis.options.length);
 }
 _rows(id){return this.historical?.rows.filter(row=>row.cell_id===id)??[];}
 _context(cell,rows){
  const configured={allocator:cell.allocator,environment:cell.environment??cell.campaign_environment,replay:cell.replay,
   capacity_scale:cell.capacity,nodes:cell.nodes,routes:cell.routes,blocks:cell.blocks};
  const metadata=this.historical?.cells?.filter(entry=>entry.cell_id===cell.id)??[];
  const recorded=Object.fromEntries(Object.keys(configured).map(field=>[field,distinct((field==='blocks'?[...metadata,...rows]:rows).map(row=>row[field]))]));
  const discrepancies=Object.entries(configured).flatMap(([field,value])=>{
   const observed=recorded[field];return value!==undefined&&observed.some(v=>String(v)!==String(value))?
    [{field,configured:value,recorded:observed,message:'Configured and recorded '+field+' labels differ; no equivalence is inferred'}]:[];
  });
  return {configured,recorded,discrepancies,boundary:BOUNDARY};
 }
 _cells(filters={}){
  if(!this.store)return [];
  // The registry permits a campaign-level environment. Keep the exact configured
  // value for filtering; recorded per-row labels remain in context evidence.
  const environment=filters.environment,remaining={...filters};delete remaining.environment;
  let cells=this.store.select(remaining);
  if(environment!==undefined&&environment!==null&&environment!==''&&environment!=='all'){
   const choices=Array.isArray(environment)?environment:[environment];
   if(!choices.includes('all'))cells=cells.filter(c=>choices.map(String).includes(String(c.environment??c.campaign_environment)));
  }
  if(this.experimentProjection){const ids=new Set(this.experimentProjection.status('explorer').records.map(record=>record.cellId));cells=cells.filter(cell=>ids.has(cell.id));}
  return cells;
 }
 select(filters={},query=''){
  if(!this.available)return [];
  const search=String(query??'').trim().toLocaleLowerCase();
  return this._cells(filters).filter(cell=>!search||[cell.id,cell.profile,cell.code,cell.tier,cell.replay,cell.capacity,
    cell.allocator,cell.environment,cell.campaign_environment,cell.topology_family,cell.nodes,cell.routes,
    cell.configured_models,cell.configured_scenarios]
    .filter(v=>v!==undefined&&v!==null).join(' ').toLocaleLowerCase().includes(search))
    .map(cell=>({...cell,state:'UNKNOWN',current:false,observed:false,observed_at:null,
      evidence:evaluatorEvidence(this.historical,cell,cell.configured_scenarios),
      contextEvidence:this._context(cell,this._rows(cell.id)),historicalObservedAt:this.historical.observed_at,boundary:BOUNDARY}));
 }
 evidence(id){
  this._require();
  const cell=this.select().find(c=>c.id===id);if(!cell)throw new Error('Unknown configured evaluator: '+id);
  return {cell,evidence:cell.evidence,rows:this._rows(id),observedAt:this.historical.observed_at,
   contextEvidence:cell.contextEvidence,boundary:BOUNDARY};
 }
 export(filters={},query=''){
  this._require();
  const cells=this.select(filters,query),ids=new Set(cells.map(c=>c.id));
  const rows=this.historical.rows.filter(row=>ids.has(row.cell_id));
  return {kind:'historical-evaluator-evidence',observed_at:this.historical.observed_at,current:false,status:'UNKNOWN',
   execution_status:'NOT_CAPTURED',filters:structuredClone(filters),query:String(query??''),cells,
   observation_ids:rows.map(row=>Object.fromEntries(['cell_id','model','scenario','experiment','block','frames',
    'run_id','attempt','source_sha256','completion_sha256'].filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]))),
   rows,coverage:{...this._coverage(),selectedRows:rows.length,selectedCells:cells.length,configuredCells:this.store.catalog.length,
    sourceHref:'./data/historical-results.json',boundary:'Full original historical population retained separately; unregistered rows are not registry-selected rows'},
   boundary:BOUNDARY,source_clock_role:this.historical.clock_role??'Original historical observation clock'};
 }
 collectionSource(key){
  const c=this.bundle?.collections?.[key];if(!c)throw new Error('Unknown prepared collection: '+key);
  return {...this._collectionSummary(key,c),expectedThreats:[...c.expected_threats],policies:[...c.policies],
   heldContextFields:[...c.held_context_fields],supportAuthority:c.support_authority,
   memberSemantics:c.comparison?.member_semantics,aggregationSemantics:c.comparison?.aggregation_semantics,
   inferenceBoundary:this.bundle.inference_boundary,preparedArtifactHash:this.bundle.prepared_sha256,
   note:'Metadata only; original members remain in the separate source collection. '+BOUNDARY};
 }
}
