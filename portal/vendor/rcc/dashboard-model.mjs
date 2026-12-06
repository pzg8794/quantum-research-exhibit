import {hasObservation, retainObservation} from './feed-state.mjs';
import {matchesQuery} from './result-model.mjs';

export const STATES = Object.freeze({
  RUNNING: {label:'Running', key:'running', color:'#6389ed'},
  EXECUTION_COMPLETE_UNVALIDATED: {label:'Finished · review pending', key:'finished', color:'#d9b473'},
  VALIDATED: {label:'Validated', key:'validated', color:'#57b49a'},
  FAILED: {label:'Needs attention', key:'failed', color:'#df8d9b'},
  QUEUED: {label:'Queued', key:'queued', color:'#8a729f'},
  UNKNOWN: {label:'Unknown', key:'unknown', color:'#dce4f0'},
});

/** Keep source observations separate from their freshness. */
export class ExperimentStore {
  constructor(registry) {
    this.campaign = registry.campaign || {};
    this.profiles = registry.profiles || [];
    this.referenceFoundations = registry.reference_foundations || [];
    for (const foundation of this.referenceFoundations) {
      if (!foundation.id || !Number.isInteger(foundation.nodes) || !Number.isInteger(foundation.routes) ||
          foundation.nodes < 1 || foundation.routes < 1 || !Array.isArray(foundation.jobs) ||
          !Number.isInteger(foundation.expected_receipts_per_job) || foundation.expected_receipts_per_job < 1 ||
          new Set(foundation.jobs.map(job=>job.id)).size !== foundation.jobs.length) {
        throw new Error('Invalid reference foundation');
      }
    }
    this.catalog = this.profiles.flatMap(profile => profile.cells.map((id, index) => ({
      id, profile:profile.id, code:profile.code, scale_m:profile.scale_m,
      topology_family:profile.topology_family, tier:profile.tier, nodes:profile.nodes, routes:profile.routes,
      replay:profile.replay, capacity:String(profile.capacity_scales[index]), blocks:profile.blocks,
      allocator:profile.allocator||this.campaign.allocator, environment:profile.environment,
      campaign_environment:this.campaign.environment,
      configured_models:profile.configured_models||this.campaign.configured_models||[],
      configured_scenarios:profile.configured_scenarios||this.campaign.scenario_ids||[],
    })));
    if (new Set(this.catalog.map(cell => cell.id)).size !== this.catalog.length) throw new Error('Duplicate experiment identity');
    this.snapshot = null;
  }
  update(snapshot) {
    this.snapshot=retainObservation(this.snapshot,snapshot,'cells','Status feed unavailable; last observation retained');
  }
  get available() { return hasObservation(this.snapshot,'cells'); }
  get current() {
    if (!this.available || this.snapshot.stale) return false;
    const age = Date.now() - Date.parse(this.snapshot.observed_at);
    return Number.isFinite(age) && age >= -60000 && age <= 180000;
  }
  select(filters = {}) {
    const observations = new Map((this.snapshot?.cells || []).map(cell => [cell.id, cell]));
    return this.catalog.filter(cell => matchesQuery(cell,Object.fromEntries(Object.entries(filters).filter(([key])=>
      ['tier','foundation','profile','code','topology_family','replay','capacity','allocator','environment'].includes(key)))))
      .map(cell => {
        const source = observations.get(cell.id);
        const observed=this.available&&Boolean(STATES[source?.state]);
        const state = observed ? source.state : 'UNKNOWN';
        return {...cell, state, stage:observed ? source.stage || 'Not reported' : 'No observation',
          observed, current:observed&&this.current, stale:observed&&!this.current,
          observed_at:observed?this.snapshot.observed_at:null};
      }).filter(cell=>matchesQuery(cell,Object.fromEntries(Object.entries(filters).filter(([key])=>['state'].includes(key)))));
  }
  summarize(cells) {
    const counts = Object.fromEntries(Object.keys(STATES).map(state => [state, cells.filter(cell => cell.state === state).length]));
    return {total:cells.length, observed:cells.filter(cell => cell.observed).length,
      running:counts.RUNNING, finished:counts.EXECUTION_COMPLETE_UNVALIDATED + counts.VALIDATED,
      validated:counts.VALIDATED, failed:counts.FAILED, counts};
  }
  groups(cells, field) {
    return [...new Set(cells.map(cell => cell[field]))].map(value => ({
      value, label:field === 'routes' ? `${value} routes` : field === 'capacity' ? `Capacity ×${value}` : String(value),
      ...this.summarize(cells.filter(cell => cell[field] === value)),
    }));
  }
  comparison(cells, field) {
    const dimensions=['routes','replay','capacity','allocator','environment'];
    const held=dimensions.filter(key=>key!==field);
    const levels=[...new Set(cells.map(cell=>cell[field]))];
    const rows=new Map();
    for(const cell of cells){
      const key=JSON.stringify(held.map(k=>cell[k]));
      if(!rows.has(key)) rows.set(key,{context:Object.fromEntries(held.map(k=>[k,cell[k]])),cells:[]});
      rows.get(key).cells.push(cell);
    }
    return {levels,held,rows:[...rows.values()].map(row=>({...row,complete:levels.length>1&&levels.every(level=>row.cells.some(c=>c[field]===level))}))};
  }
  export(filters) {
    return {kind:'operational-status', observed_at:this.snapshot?.observed_at || null, current:this.current,
      stale:!this.current, refresh_error:this.snapshot?.refresh_error || null,
      scope:filters, cells:this.select(filters), scientific_results_included:false};
  }
}
