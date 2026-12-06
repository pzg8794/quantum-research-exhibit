// Read-only projections of the existing result and status feeds. No scientific
// acceptance is inferred from the presence of a model artifact.
import {modelOrder} from './result-model.mjs';
const distinct = (rows, field) => [...new Set(rows.map(row=>row[field]).filter(value=>value!==null&&value!==undefined&&value!==''))];
const identity = values => values.length===1?String(values[0]):values.length?'Mixed — review required':'Not supplied';

export function evaluatorEvidence(snapshot, cell, configuredScenarios=[]) {
  const rows=(snapshot.rows||[]).filter(row=>row.cell_id===cell.id);
  const metadata=(snapshot.cells||[]).find(item=>item.cell_id===cell.id);
  const configuration=[metadata,...rows].find(item=>item?.configured_models?.length&&item?.configured_scenarios?.length);
  const models=[...new Set(configuration?.configured_models||[])].sort(modelOrder);
  const scenarios=[...new Set(configuration?.configured_scenarios||configuredScenarios)];
  const experiments=[];
  for(const scenario of scenarios) for(let number=1;number<=cell.blocks;number++) {
    const matching=rows.filter(row=>row.scenario===scenario&&Number(row.experiment)===number&&models.includes(row.model));
    const byModel=new Map();
    for(const row of matching) {
      const existing=byModel.get(row.model)||[];
      existing.push(row);
      byModel.set(row.model,existing);
    }
    const duplicateModels=[...byModel].filter(([,items])=>items.length>1).map(([model])=>model);
    const receipts=[...byModel.values()].filter(items=>items.some(row=>row.completion_sha256)).length;
    experiments.push({scenario,number,observed:byModel.size,expected:models.length,
      receipts,duplicateModels,models:[...byModel.keys()].sort(modelOrder)});
  }
  return {cellId:cell.id,execution:cell.state||'UNKNOWN',validation:cell.state==='VALIDATED'?'Status feed: VALIDATED':'Independent review not supplied',
    expected:models.length&&scenarios.length?models.length*scenarios.length*cell.blocks:null,
    observed:experiments.reduce((sum,item)=>sum+item.observed,0),
    receipts:experiments.reduce((sum,item)=>sum+item.receipts,0),
    models,scenarios,experiments,issues:(metadata?.issues||[]).length,
    provenance:{codeCommit:identity(distinct(rows,'source_commit')),topologyHash:identity(distinct(rows,'topology_hash')),
      routeSetHash:identity(distinct(rows,'route_set_hash')),attempts:distinct(rows,'attempt').sort((a,b)=>a-b),
      notebookHash:'Not supplied',outputRoot:'Not supplied',scientificSourceCommit:'Not separately supplied',
      evaluatorReceipt:'Not supplied; model completion hashes counted above'},
  };
}

// Pairs only exact matching configuration slots across C2 and C3. The pair is
// descriptive: topology, realized threat trajectory and seeds intentionally
// differ, and independent scientific validation is not implied.
export function matchedFoundationResults(snapshot, cells, filters={}) {
  const selected=new Map(cells.map(cell=>[cell.id,cell]));
  const slots=new Map();
  for(const row of snapshot.rows||[]) {
    const cell=selected.get(row.cell_id);
    if(!cell||!['Medium','High'].includes(cell.tier))continue;
    if(filters.scenario&&filters.scenario!=='all'&&row.scenario!==filters.scenario)continue;
    if(filters.model&&filters.model!=='all'&&row.model!==filters.model)continue;
    const key=JSON.stringify([cell.replay,cell.capacity,cell.allocator,cell.environment,
      cell.topology_family,cell.blocks,row.scenario,
      Number(row.experiment),Number(row.block),Number(row.frames),row.model]);
    const slot=slots.get(key)||{key,replay:cell.replay,capacity:cell.capacity,scenario:row.scenario,
      experiment:Number(row.experiment),frames:Number(row.frames),model:row.model,Medium:[],High:[]};
    slot[cell.tier].push(row);
    slots.set(key,slot);
  }
  const pairs=[...slots.values()].filter(slot=>slot.Medium.length===1&&slot.High.length===1&&
    Number.isFinite(slot.Medium[0].efficiency)&&Number.isFinite(slot.High[0].efficiency))
    .map(slot=>({...slot,medium:slot.Medium[0].efficiency,high:slot.High[0].efficiency,
      delta:slot.High[0].efficiency-slot.Medium[0].efficiency}));
  pairs.sort((a,b)=>a.replay.localeCompare(b.replay)||Number(a.capacity)-Number(b.capacity)||
    a.scenario.localeCompare(b.scenario)||a.experiment-b.experiment||modelOrder(a.model,b.model));
  return {pairs,unpaired:slots.size-pairs.length};
}
