export const conditionKey = row => JSON.stringify([row.cell_id,row.scenario,row.block,row.frames,row.topology_hash]);
export const modelOrder = (a,b) => (a==='Oracle')-(b==='Oracle') || a.localeCompare(b);

export const QUERY_AXES=Object.freeze({foundation:'tier',topology:'topology_hash',threat:'scenario',policy:'model',
  capacity:'capacity_scale',horizon:'frames',validation:'validation',original_block:'block'});
export function selectedValues(value) {
  if(value===undefined||value===null||value===''||value==='all')return [];
  const values=Array.isArray(value)?value:[value];
  return values.includes('all')?[]:[...new Set(values.map(String))];
}
/** Values in one axis are a union; independently selected axes intersect. */
export function matchesQuery(record,query={}) {
  return Object.entries(query).every(([axis,value])=>{
    if(axis==='policy_scope')return true;
    const choices=selectedValues(value),field=QUERY_AXES[axis]||axis;
    const actual=field==='capacity_scale'?(record.capacity_scale??record.capacity):record[field];
    return !choices.length||choices.includes(String(actual));
  });
}
export function policyScope(scope={mode:'all'},roster=[]) {
  const mode=scope.mode||'all',models=selectedValues(scope.models),reference=scope.reference||'';
  const known=new Set(roster);
  const valid=['all','subset','reference','pairwise','single'].includes(mode)&&
    (mode==='all'||(mode==='reference'?known.has(reference)&&(!models.length||models.every(m=>known.has(m))):
      models.every(m=>known.has(m))&&(mode==='pairwise'?models.length===2:mode==='single'?models.length===1:models.length>0)));
  return {mode,models,reference:mode==='reference'?reference:'',valid,
    reason:valid?null:'Select known policies: pairwise requires two, single one, and reference mode an explicit reference.'};
}
export const resultIdentity=row=>JSON.stringify([conditionKey(row),row.model,row.run_id,row.attempt,row.source_sha256,row.completion_sha256]);
export const reasonSummary=reasons=>(reasons||[]).map(reason=>typeof reason==='string'?reason:
  [reason.code,reason.field].filter(Boolean).join(': ')).join('; ');

// MultiRunEvaluator creates a QuantumExperimentRunner for each scenario × run
// inside an evaluator execution. A model result is nested inside that object.
export function experimentProgress(snapshot, cells, configuredScenarios=[]) {
  const scoped=new ResultStore(snapshot).scope(cells);
  const counts={complete:0,partial:0,awaiting:0,unknown:0};
  let observed=0, expected=0, total=0;
  for(const cell of cells) {
    const rows=scoped.filter(row=>row.cell_id===cell.id);
    const metadata=(snapshot.cells||[]).find(item=>item.cell_id===cell.id);
    const sources=[metadata,...rows].filter(row=>row?.configured_models?.length&&row.configured_scenarios?.length);
    const signatures=new Set(sources
      .map(row=>JSON.stringify([[...row.configured_models].sort(),[...row.configured_scenarios].sort()])));
    const exemplar=sources[0];
    const scenarios=new Set(exemplar?.configured_scenarios||configuredScenarios);
    total+=cell.blocks*scenarios.size;
    if(signatures.size!==1||!scenarios.size) {counts.unknown+=cell.blocks*scenarios.size;continue;}
    const models=new Set(exemplar.configured_models);
    for(const scenario of scenarios) for(let number=1;number<=cell.blocks;number++) {
      const observedModels=new Set(rows.filter(row=>row.scenario===scenario&&Number(row.experiment)===number&&models.has(row.model))
        .map(row=>row.model));
      observed+=observedModels.size;expected+=models.size;
      if(observedModels.size===models.size)counts.complete++;
      else if(observedModels.size)counts.partial++;
      else counts.awaiting++;
    }
  }
  return {counts,total,observed,expected};
}

// Completion is an execution-unit count, never a scientific-validation claim.
// Repeated attempts for the same configured block/model do not inflate coverage.
export function threatCoverage(snapshot,cells,configuredScenarios=[]) {
  const store=new ResultStore(snapshot),rows=store.scope(cells);
  const configs=cells.map(cell=>{
    const metadata=(snapshot.cells||[]).find(c=>c.cell_id===cell.id);
    const sources=[metadata,...rows.filter(r=>r.cell_id===cell.id)].filter(c=>
      c?.configured_models?.length&&c?.configured_scenarios?.length&&Number.isInteger(c.blocks)&&c.blocks>0);
    const signatures=new Set(sources.map(c=>JSON.stringify([
      [...c.configured_models].sort(),[...c.configured_scenarios].sort(),c.blocks])));
    return {id:cell.id,config:signatures.size===1?sources[0]:null};
  });
  const models=[...new Set([...configs.flatMap(c=>c.config?.configured_models||[]),...rows.map(r=>r.model)])].sort(modelOrder);
  const scenarios=[...new Set([...configuredScenarios,...configs.flatMap(c=>c.config?.configured_scenarios||[]),...rows.map(r=>r.scenario)])];
  const unique=rs=>new Set(rs.map(r=>JSON.stringify([r.cell_id,r.scenario,r.block,r.model]))).size;
  const known=configs.every(c=>c.config);
  return {models,known,connected:!!snapshot.observed_at,completed:unique(rows),rows:scenarios.map(id=>{
    const matching=rows.filter(r=>r.scenario===id);
    const expectedFor=model=>known?configs.reduce((sum,c)=>sum+(c.config.configured_scenarios.includes(id)?
      c.config.blocks*(model?(c.config.configured_models.includes(model)?1:0):c.config.configured_models.length):0),0):null;
    return {id,completed:unique(matching),expected:expectedFor(),models:models.map(model=>({
      model,completed:unique(matching.filter(r=>r.model===model)),expected:expectedFor(model)
    }))};
  })};
}

// Configured hierarchy and observed output coverage, not scientific validation.
export function researchUnits(snapshot,cells,scenarioIds=[],states={}) {
  const progress=experimentProgress(snapshot,cells,scenarioIds);
  const threats=threatCoverage(snapshot,cells,scenarioIds);
  const rows=new ResultStore(snapshot).scope(cells);
  const allocatorProfiles=new Set(cells.map(cell=>cell.allocator).filter(Boolean));
  const observedAllocators=new Set(rows.map(row=>row.allocator).filter(Boolean));
  const leading=threats.rows.filter(row=>row.expected>0).sort((a,b)=>b.completed/b.expected-a.completed/a.expected)[0]||null;
  const completeModels=threats.models.filter(model=>threats.known&&threats.rows.every(scenario=>{
    const item=scenario.models.find(entry=>entry.model===model);
    return item?.expected>0&&item.completed===item.expected;
  })).length;
  return {
    // One selected threat strategy is attached to each scenario-specific
    // experiment. The five scenario names are types, not object identities.
    threats:{unique:progress.total,types:threats.rows.length,known:threats.known,
      observed:progress.counts.complete+progress.counts.partial,complete:progress.counts.complete,
      partial:progress.counts.partial,awaiting:progress.counts.awaiting,
      leading:leading&&{id:leading.id,completed:leading.completed,expected:leading.expected}},
    // AllocatorRunner creates one allocator for each evaluator execution.
    allocators:{unique:cells.length,types:observedAllocators.size||allocatorProfiles.size,
      names:[...observedAllocators].sort(),
      profiles:[...allocatorProfiles].sort(),runsFinished:states.finished??null},
    // Model execution slots are nested in experiments; model names are types.
    models:{unique:progress.expected,types:threats.models.length,known:threats.known,
      complete:completeModels,outputs:progress.observed,
      expectedOutputs:threats.rows.every(row=>row.expected!==null)?
        threats.rows.reduce((sum,row)=>sum+row.expected,0):null},
    experiments:{unique:progress.total,...progress.counts},
    evaluators:{unique:cells.length,finished:states.finished??null,running:states.running??null,
      queued:states.counts?.QUEUED??null,unknown:states.counts?.UNKNOWN??null},
  };
}

export class ResultStore {
  constructor(snapshot={rows:[]}) {this.snapshot=snapshot||{};this.rows=Array.isArray(this.snapshot.rows)?this.snapshot.rows:[];}
  scope(cells) {
    const catalog=new Map(cells.map(c=>[c.id,c]));
    // Threat membership comes from the supplied trusted catalog, never from an
    // incoming row's own roster or a synthesized/default scenario name.
    return this.rows.filter(r=>r&&typeof r.cell_id==='string'&&catalog.has(r.cell_id)&&
      typeof r.model==='string'&&r.model.trim()&&typeof r.scenario==='string'&&r.scenario.trim()&&
      Array.isArray(catalog.get(r.cell_id).configured_scenarios)&&
      catalog.get(r.cell_id).configured_scenarios.includes(r.scenario))
      .sort((a,b)=>a.cell_id.localeCompare(b.cell_id)||a.scenario.localeCompare(b.scenario)||a.frames-b.frames||modelOrder(a.model,b.model));
  }
  select(cells,filters={},condition='all',policy=filters.policy_scope||{mode:'all'}) {
    const full=this.scope(cells),roster=this.options(cells,'model').map(item=>item.value),scope=policyScope(policy,roster);
    if(!scope.valid)return [];
    const catalog=new Map(cells.map(cell=>[cell.id,cell]));
    return full.filter(row=>matchesQuery({...catalog.get(row.cell_id),...row},filters))
      .filter(row=>scope.mode==='all'||!scope.models.length||scope.models.includes(row.model))
      .filter(row=>condition==='all'||conditionKey(row)===condition);
  }
  options(cells,field) {
    field=QUERY_AXES[field]||field;
    const catalog=new Map(cells.map(cell=>[cell.id,cell])),rows=this.scope(cells).map(row=>({...catalog.get(row.cell_id),...row}));
    const metadata=(this.snapshot.cells||[]).filter(cell=>catalog.has(cell.cell_id));
    const declarations=cells.some(cell=>cell.configured_models?.length)?cells:[...metadata,...rows];
    const configured=field==='scenario'?cells.flatMap(r=>Array.isArray(r.configured_scenarios)?r.configured_scenarios.filter(value=>typeof value==='string'&&value.trim()):[]):field==='model'?declarations.flatMap(r=>r.configured_models||[]):[];
    const valueOf=r=>field==='capacity_scale'?(r.capacity_scale??r.capacity):r[field];
    return [...new Set([...configured,...rows.map(valueOf)].filter(value=>value!==undefined&&value!==null).map(String))]
      .sort(field==='model'?modelOrder:['frames','block','capacity_scale'].includes(field)?(a,b)=>Number(a)-Number(b):undefined)
      .map(value=>({value,count:rows.filter(r=>String(valueOf(r))===value).length}));
  }
  support(cells) {return this.scope(cells);}
  export(cells,filters={},condition='all',policy=filters.policy_scope||{mode:'all'},supportCells=cells) {
    const rows=this.select(cells,filters,condition,policy);
    return {kind:'routing-observations',observed_at:this.snapshot.observed_at||null,scope:filters,condition,policy_scope:policy,
      observation_ids:rows.map(resultIdentity),rows,support_ids:this.support(supportCells).map(resultIdentity),
      boundary:'Original whole cohorts remain support; support rows are not displayed observation counts or pooled outcomes.'};
  }
  conditions(rows) {return [...new Map(rows.map(row=>[conditionKey(row),row])).entries()];}
}
