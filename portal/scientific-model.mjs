import {aggregateReplayComparisons,summarizeReplayComparisons,selectedReplaySchedules,resolveReplayPresentationSource,compactReplaySources} from './replay-presentation.mjs';
// Source-grounded view model for Q-07 temporal learning and separate replay families.
import {previewEvidence,hasVerifiedHorizonSchedule} from './source-model.mjs';
// It owns eligibility, state and inspectable source selection; the view only draws.
const finite = value => typeof value === 'number' && Number.isFinite(value);
const text = value => value == null ? '' : String(value);
const canonical = value => text(value).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
const clone = value => value == null ? value : structuredClone(value);
const byNumber = (a, b) => Number(a) - Number(b);
const sourceUnavailable = reason => ({ status: 'unavailable', synthetic: false, reason });
const ALL_LEARNING = '__all__';
const LEARNING_CONTEXT_FIELDS=['learningTopology','learningNetworkScale','learningAllocator','learningReplay','learningMultiplier','learningHorizon','learningBlock','learningEnvironment'];
const LEARNING_FIELDS=['threatId','selectedPolicyId',...LEARNING_CONTEXT_FIELDS,'learningMetric'];
const DRAFT_FIELDS=[...LEARNING_FIELDS,'interactionCollection','interactionAllocator','interactionContext','interactionSupportMode','mainPosition','scheduleThreatId','scheduleGroup','scheduleReplayType','scheduleScale','interactionThreatId','interactionPolicyId','interactionReplay','interactionScale'];
const UNKNOWN_CONTEXT='__unknown__';
const completeMean = values => values.length && values.every(finite) ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
const blockStatistics = values => {
  const value=completeMean(values),complete=value!==null;
  return {value,blockValues:[...values],available:values.filter(finite).length,expected:values.length,complete,
    sampleSD:complete&&values.length>1?Math.sqrt(values.reduce((sum,v)=>sum+(v-value)**2,0)/(values.length-1)):null,
    min:complete?Math.min(...values):null,max:complete?Math.max(...values):null};
};
const MEAN_METHOD = 'Equal-weight context means within each threat, then equal-weight selected-threat mean; complete selected support required. Descriptive only, not a shared trajectory or causal effect.';
const SUPPORT_MODES=[{value:'complete',label:'Complete selected support'},{value:'available-contexts',label:'Available recorded contexts (descriptive)'}];
const supportMethod=mode=>mode==='available-contexts'?'Strict original-member cell means, then equal-weight finite context means within each threat, then equal-weight supported threat means. Available recorded contexts only; populations can differ across scales. Descriptive, not a complete-design, matched-response or causal estimate.':MEAN_METHOD;
const reduceSupport=(groups,mode)=>{
  const reduce=values=>mode==='available-contexts'?completeMean(values.filter(finite)):completeMean(values);
  const means=groups.map(reduce);
  return {value:reduce(means),means,usedThreats:means.filter(finite).length,selectedThreats:groups.length,contexts:groups.map(values=>({used:values.filter(finite).length,selected:values.length})),complete:groups.length>0&&groups.every(values=>values.length>0&&values.every(finite))};
};

export function validSourceCoverage(value){
  const record=item=>item&&typeof item==='object'&&!Array.isArray(item);
  const scalar=item=>item===null||typeof item==='string'||typeof item==='boolean'||typeof item==='number'&&Number.isFinite(item);
  const optionalLabel=item=>item==null||typeof item==='string';
  const axes=item=>record(item)&&Object.values(item).every(value=>Array.isArray(value)?value.every(scalar):scalar(value));
  const entry=(item,temporal=false)=>record(item)&&typeof item.path==='string'&&item.path.length>0&&!item.path.startsWith('/')&&!item.path.split('/').includes('..')&&typeof item.sha256==='string'&&/^[a-f0-9]{64}$/i.test(item.sha256)&&typeof item.grain==='string'&&typeof(temporal?item.status:item.state)==='string'&&Number.isInteger(temporal?item.rows:item.records)&&(temporal?item.rows:item.records)>=0&&(!Object.hasOwn(item,'axes')||axes(item.axes))&&optionalLabel(item.note)&&optionalLabel(item.duplicateOf)&&optionalLabel(item.temporal_eligibility);
  return Boolean(record(value)&&value.schema==='rcc-source-coverage-v1'&&value.synthetic===false&&Array.isArray(value.entries)&&value.entries.every(item=>entry(item))&&(!Object.hasOwn(value,'temporal_families')||Array.isArray(value.temporal_families)&&value.temporal_families.every(item=>entry(item,true))));
}

function q07Validation(payload) {
  if (!payload || payload.synthetic !== false || payload.schema !== 'rcc-q07-windows-v1') return 'Q-07 window payload unavailable or has an unsupported schema.';
  if (!Array.isArray(payload.policies) || !Array.isArray(payload.threats) || !Array.isArray(payload.observations)) return 'Q-07 payload is missing its metadata or observation arrays.';
  if (!payload.source || typeof payload.source.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(payload.source.sha256)) return 'Q-07 source identity is missing.';
  const policyIds = new Set(payload.policies.map(p => canonical(p.id)));
  const threatIds = new Set(payload.threats.map(t => canonical(t.id)));
  if (policyIds.size !== payload.policies.length || threatIds.size !== payload.threats.length || policyIds.has('') || threatIds.has('')) return 'Q-07 metadata contains duplicate or missing policy or threat IDs.';
  const policyRefs = new Set(payload.policies.flatMap(p => [p.id, p.name, p.short].filter(Boolean).map(canonical)));
  const threatRefs = new Set(payload.threats.flatMap(t => [t.id, t.name].filter(Boolean).map(canonical)));
  const countFields = ['frames', 'frame_start', 'frame_end', 'structural_only_count', 'structural_zero_count', 'unavailability_only_count', 'joint_zero_count', 'other_zero_count', 'zero_count', 'positive_payoff_count', 'selected_available_count', 'global_available_route_frames', 'global_route_frames'];
  const percentageFields = ['structural_only_pct', 'unavailability_only_pct', 'joint_zero_pct', 'other_zero_pct', 'zero_pct', 'selected_available_pct', 'global_availability_pct'];
  const seen = new Set();
  const binMetadata = new Map();
  for (const row of payload.observations) {
    if (!row || !/^bin\d{2}$/.test(String(row.window ?? ''))) return 'Q-07 projection contains a non-bin or malformed observation.';
    if (!Number.isInteger(row.source_row) || row.source_row < 1 || row.run_id === undefined || row.run_id === null || row.run_id === '') return 'Q-07 row is missing its original run or source-row locator.';
    if (!policyRefs.has(canonical(row.model)) || !threatRefs.has(canonical(row.threat))) return 'Q-07 observation references policy or threat metadata that is absent.';
    for (const field of countFields) if (!Number.isInteger(row[field]) || row[field] < 0) return `Q-07 ${field} must be a nonnegative integer.`;
    for (const field of percentageFields) if (!Object.hasOwn(row, field)) return `Q-07 source field ${field} is missing.`;
    if (!Object.hasOwn(row, 'reward_mean')) return 'Q-07 source field reward_mean is missing.';
    for (const field of percentageFields) if (row[field] !== undefined && row[field] !== null && (!finite(row[field]) || row[field] < 0 || row[field] > 100)) return `Q-07 ${field} must remain a finite percentage or null.`;
    if (row.reward_mean !== undefined && row.reward_mean !== null && !finite(row.reward_mean)) return 'Q-07 payoff must remain finite or null.';
    if (row.frames <= 0 || row.frame_end < row.frame_start || row.frame_end - row.frame_start + 1 !== row.frames) return 'Q-07 frame interval is inconsistent with its denominator.';
    const key = JSON.stringify([row.threat, row.model, row.block, row.window]);
    if (seen.has(key)) return `Q-07 duplicate source support at ${key}.`;
    seen.add(key);
    const binKey = JSON.stringify([row.block, row.window]);
    const bin = JSON.stringify([row.frame_start, row.frame_end, row.frames]);
    if (binMetadata.has(binKey) && binMetadata.get(binKey) !== bin) return `Q-07 window metadata is inconsistent at ${binKey}.`;
    binMetadata.set(binKey, bin);
    if (Number.isInteger(row.frames) && row.frames > 0) {
      const zeroPctFields = ['structural_only_pct', 'unavailability_only_pct', 'joint_zero_pct', 'other_zero_pct', 'zero_pct', 'selected_available_pct'];
      if (zeroPctFields.some(field => !finite(row[field]))) return `Q-07 required percentage is missing at ${key}.`;
      const index = Number(String(row.window).slice(3));
      if (row.frame_start !== (index - 1) * row.frames + 1 || row.frame_end !== index * row.frames) return `Q-07 fixed-bin frame coordinates are inconsistent at ${key}.`;
      const categories = ['structural_only_count', 'unavailability_only_count', 'joint_zero_count', 'other_zero_count'];
      const zero = categories.reduce((n, k) => n + row[k], 0);
      if (zero !== row.zero_count || zero + row.positive_payoff_count !== row.frames) return `Q-07 outcome partition failed at ${key}.`;
      if (row.structural_zero_count !== row.structural_only_count + row.joint_zero_count) return `Q-07 structural incidence failed at ${key}.`;
      const matchesPct = (field, count, denominator) => finite(row[field]) && denominator > 0 && Math.abs(row[field] - 100 * count / denominator) < 1e-7;
      if (!matchesPct('structural_only_pct', row.structural_only_count, row.frames) || !matchesPct('unavailability_only_pct', row.unavailability_only_count, row.frames) || !matchesPct('joint_zero_pct', row.joint_zero_count, row.frames) || !matchesPct('other_zero_pct', row.other_zero_count, row.frames) || !matchesPct('zero_pct', row.zero_count, row.frames) || !matchesPct('selected_available_pct', row.selected_available_count, row.frames)) return `Q-07 percentage/count denominator mismatch at ${key}.`;
      if (row.global_route_frames > 0 && !matchesPct('global_availability_pct', row.global_available_route_frames, row.global_route_frames)) return `Q-07 global availability denominator mismatch at ${key}.`;
      if (row.global_route_frames === 0 && row.global_availability_pct !== null) return `Q-07 global availability must be undefined with zero route frames at ${key}.`;
      if (row.global_route_frames != null && row.global_available_route_frames != null && row.global_route_frames > 0 && row.global_available_route_frames > row.global_route_frames) return `Q-07 global availability denominator is invalid at ${key}.`;
      if (row.selected_available_count != null && row.selected_available_count > row.frames) return `Q-07 selected availability denominator is invalid at ${key}.`;
    }
  }
  if (!seen.size) return 'Q-07 payload has no original fixed-window rows.';
  return null;
}

function policyIndex(meta) {
  const map = new Map();
  for (const policy of meta ?? []) for (const value of [policy.id, policy.name, policy.short]) if (value != null) map.set(canonical(value), policy.id);
  return map;
}

function threatIndex(meta) {
  const map = new Map();
  for (const threat of meta ?? []) for (const value of [threat.id, threat.name]) if (value != null) map.set(canonical(value), threat.id);
  return map;
}

function rowSegments(points) {
  const segments = [];
  let segment = [];
  for (const point of points) {
    if (point && finite(point.value)) segment.push(point);
    else if (segment.length) { segments.push(segment); segment = []; }
  }
  if (segment.length) segments.push(segment);
  return segments;
}

export class ScientificModel {
  constructor(sourceModel, windowPayload) {
    if (!sourceModel?.bundle?.collections || !sourceModel?._rows) throw new TypeError('ScientificModel requires an initialized SourceModel.');
    this.sourceModel = sourceModel;
    this.windowPayload = windowPayload ?? null;
    this.activeTemporalId=this.windowPayload?.source?.pipeline_id??'q07';
    this.temporalPipelineDraft=this.activeTemporalId;
    this.temporalCache=new Map(this.windowPayload?[[this.activeTemporalId,this.windowPayload]]:[]);
    this.q07Error = q07Validation(this.windowPayload);
    this.q07PolicyIds = policyIndex(this.windowPayload?.policies);
    this.q07ThreatIds = threatIndex(this.windowPayload?.threats);
    this.q07Rows = this.windowPayload?.observations ?? [];
    this.state = {
      view: 'learning',
      hiddenReplays: ['T'],
      replayGrouping: 'separate',
      interactionCollection:this.sourceModel.bundle.collections['replay-ten']?'replay-ten':this.#replayFamilies()[0]?.id??null,
      interactionAllocator:ALL_LEARNING,
      interactionContext:{},interactionSupportMode:'complete',
      threatId: this.#q07DefaultThreat(),
      selectedPolicyId: this.#q07DefaultPolicy(),
      selectedWindow: this.#q07Bins()[0]?.id ?? null,
      mainPosition: this.#defaultMainPosition()?.key ?? null,
      scheduleThreatId: this.#scheduleDefaultThreat(),
      scheduleGroup: this.#scheduleDefaultGroup()?.key ?? this.#scheduleGroups()[0]?.key ?? null,
      scheduleReplayType: this.#scheduleDefaultGroup()?.replayType ?? this.#scheduleReplayTypes()[0] ?? null,
      scheduleScale: this.#scheduleDefaultGroup()?.scales.find(scale => Number(scale) === 1.5) ?? null,
      interactionThreatId:ALL_LEARNING,interactionPolicyId:ALL_LEARNING,interactionReplay:ALL_LEARNING,interactionScale:ALL_LEARNING,
      ...Object.fromEntries(this.#learningAxes().map(axis=>[axis.key,axis.key==='learningBlock'?ALL_LEARNING:axis.options[0]?.value??UNKNOWN_CONTEXT])),
      learningMetric:'reward_mean',
    };
    this.#reconcileReplay(this.state);
    this.draft = Object.fromEntries(DRAFT_FIELDS.map(key => [key, clone(this.state[key])]));
  }

  get replayCollection(){return this.sourceModel.bundle.collections[this.state?.interactionCollection??'replay-ten']??null;}
  activateTemporalPipeline(id,payload){
    const candidate=payload??this.temporalCache.get(id);
    if(typeof id!=='string'||!id||q07Validation(candidate))return false;
    this.temporalCache.set(id,candidate);this.activeTemporalId=id;this.temporalPipelineDraft=id;this.windowPayload=candidate;this.q07Error=null;
    this.q07Rows=candidate.observations;this.q07PolicyIds=policyIndex(candidate.policies);this.q07ThreatIds=threatIndex(candidate.threats);
    const fields={threatId:this.#q07DefaultThreat()??ALL_LEARNING,selectedPolicyId:this.#q07DefaultPolicy()??ALL_LEARNING,learningMetric:this.#learningMetrics().some(metric=>metric.id===this.state.learningMetric)?this.state.learningMetric:this.#learningMetrics()[0]?.id??'reward_mean',...Object.fromEntries(this.#learningAxes().map(axis=>[axis.key,axis.key==='learningBlock'?ALL_LEARNING:axis.options[0]?.value??UNKNOWN_CONTEXT]))};
    Object.assign(this.state,fields,{selectedWindow:this.#q07Bins()[0]?.id??null});
    for(const key of LEARNING_FIELDS)this.draft[key]=clone(this.state[key]);
    return true;
  }
  get replayRows(){return this.sourceModel._rows[this.state?.interactionCollection??'replay-ten']??[];}
  get sourceCoverage(){
    const inventory=this.sourceModel.bundle.sourceCoverage;
    if(!validSourceCoverage(inventory))return null;
    const pipelines=this.sourceModel.bundle.pipelines??[];
    const temporal=this.sourceModel.bundle.temporalPipelines??[];
    const entries=[...inventory.entries.map(entry=>{
      const pipeline=pipelines.find(pipeline=>pipeline.source_path===entry.path);return pipeline?{...entry,state:pipeline.state,quality:pipeline.quality,pipelineId:pipeline.id,note:'Evaluated source-local pipeline; original raw records and lineage retained. Scientific acceptance is not implied.'}:entry;
    }),...(inventory.temporal_families??[]).map(entry=>{
      const prepared=temporal.find(pipeline=>pipeline.source_sha256&&pipeline.source_sha256===entry.sha256);
      return {...entry,records:entry.rows,state:prepared?'PREPARED_SEPARATE_TEMPORAL_NOT_SCIENTIFICALLY_ACCEPTED':entry.status,temporalPipelineId:prepared?.id??null,note:prepared?`${prepared.label} is a separately prepared, selectable temporal pipeline. The superseded diagnostic roster remains separate from the accepted Q07 75-run population; projection does not establish scientific acceptance.`:entry.temporal_eligibility};
    })];
    const status_counts=inventory.entries.reduce((counts,entry)=>{const state=pipelines.find(pipeline=>pipeline.source_path===entry.path)?.state??entry.state;counts[state]=(counts[state]??0)+1;return counts;},{});
    const temporal_families=entries.slice(inventory.entries.length).map(({records,state,note,...entry})=>({...entry,original_status:entry.status,status:state,temporal_eligibility:note}));
    return clone({...inventory,entries,status_counts,temporal_families});
  }
  get replayError(){return this.#validateReplay();}
  #replayFamilies(){return Object.entries(this.sourceModel.bundle.collections).filter(([,c])=>c.view_role==='replay'&&Array.isArray(c.contexts)&&Array.isArray(c.members)).map(([id,c])=>({id,label:(c.label??c.source_id)+(c.pipeline?` · ${c.pipeline.state} · ${c.source_path}`:''),grain:c.grain,contexts:c.contexts.length,members:c.pipeline?.loaded===false?null:c.members.length,loaded:c.pipeline?.loaded!==false,pipeline:clone(c.pipeline??null)}));}
  #contextAxes(collection){return (collection?.held_context_fields??[]).filter(field=>!['allocator','cap_type','scale'].includes(field)).map(field=>({field,key:'interactionContext:'+field,label:collection.context_axis_labels?.[field]??field.replaceAll('_',' '),options:[...new Set((collection.contexts??[]).map(context=>context.held[field]).filter(value=>value!==undefined&&value!==null))].map(value=>({value:String(value),label:String(value)}))}));}
  #positionsFor(selection){const collection=this.sourceModel.bundle.collections[selection.interactionCollection];return this.#mainPositions(collection).filter(p=>(selection.interactionAllocator===ALL_LEARNING||p.held.allocator===selection.interactionAllocator)&&Object.entries(selection.interactionContext??{}).every(([field,value])=>value===ALL_LEARNING||String(p.held[field])===String(value)));}
  #selectedPositions(selection=this.state){return this.#positionsFor(selection).filter(p=>selection.mainPosition===ALL_LEARNING||p.key===selection.mainPosition);}
  #validContext(selection){const c=this.sourceModel.bundle.collections[selection.interactionCollection],map=selection.interactionContext;return Boolean(map&&typeof map==='object'&&!Array.isArray(map)&&Object.entries(map).every(([field,value])=>this.#contextAxes(c).some(axis=>axis.field===field&&(value===ALL_LEARNING||axis.options.some(option=>option.value===String(value))))));}
  #reconcileReplay(selection){
    const c=this.sourceModel.bundle.collections[selection.interactionCollection];if(!c)return;
    selection.interactionContext=Object.fromEntries(Object.entries(selection.interactionContext??{}).filter(([field,value])=>this.#contextAxes(c).some(axis=>axis.field===field&&(value===ALL_LEARNING||axis.options.some(option=>option.value===String(value))))));
    const allocators=[...new Set(c.contexts.map(context=>context.held.allocator))];
    if(selection.interactionAllocator!==ALL_LEARNING&&!allocators.includes(selection.interactionAllocator))selection.interactionAllocator=ALL_LEARNING;
    const positions=this.#positionsFor(selection);
    if(selection.mainPosition!==ALL_LEARNING&&!positions.some(p=>p.key===selection.mainPosition))selection.mainPosition=positions[0]?.key??null;
    for(const key of ['interactionThreatId','interactionPolicyId','interactionReplay','interactionScale'])if(!this.#validInteractionSetting(key,selection[key],selection))selection[key]=ALL_LEARNING;
    const groups=this.#scheduleGroups(c),group=groups.find(g=>g.key===selection.scheduleGroup&&g.replayType===selection.scheduleReplayType)??groups.find(g=>g.key===selection.scheduleGroup)??groups[0];
    selection.scheduleGroup=group?.key??null;selection.scheduleReplayType=group?.replayType??null;
    if(!group?.scales.includes(Number(selection.scheduleScale)))selection.scheduleScale=group?.scales[0]??null;
    if(!c.expected_threats.includes(selection.scheduleThreatId))selection.scheduleThreatId=c.expected_threats.find(id=>canonical(id)==='STOCHASTIC')??c.expected_threats[0]??null;
  }
  #updateReplay(selection,key,value){
    const c=this.sourceModel.bundle.collections[selection.interactionCollection],groups=this.#scheduleGroups(c);
    if(key==='interactionSupportMode'){if(!SUPPORT_MODES.some(mode=>mode.value===value))return false;selection[key]=value;return true;}
    if(key==='interactionContext'){if(!value||typeof value!=='object'||Array.isArray(value)||!Object.entries(value).every(([field,v])=>this.#contextAxes(c).some(axis=>axis.field===field&&(v===ALL_LEARNING||axis.options.some(option=>option.value===String(v))))))return false;selection.interactionContext=clone(value);selection.mainPosition=ALL_LEARNING;this.#reconcileReplay(selection);return true;}
    if(key.startsWith('interactionContext:')){const field=key.slice('interactionContext:'.length),axis=this.#contextAxes(c).find(axis=>axis.field===field);if(!axis||(value!==ALL_LEARNING&&!axis.options.some(option=>option.value===String(value))))return false;selection.interactionContext={...(selection.interactionContext??{}),[field]:String(value)};selection.mainPosition=ALL_LEARNING;this.#reconcileReplay(selection);return true;}
    if(key==='interactionCollection'){if(!this.#replayFamilies().some(f=>f.id===value)||this.#validateReplay(value))return false;selection[key]=value;selection.interactionContext={};selection.mainPosition=ALL_LEARNING;this.#reconcileReplay(selection);return true;}
    if(key==='interactionAllocator'){if(value!==ALL_LEARNING&&!c?.contexts.some(context=>context.held.allocator===value))return false;selection[key]=value;this.#reconcileReplay(selection);return true;}
    if(key==='mainPosition'){if(value!==ALL_LEARNING&&!this.#positionsFor(selection).some(p=>p.key===value))return false;selection[key]=value;this.#reconcileReplay(selection);return true;}
    if(key==='scheduleGroup'){if(!groups.some(g=>g.key===value))return false;selection[key]=value;this.#reconcileReplay(selection);return true;}
    if(key==='scheduleThreatId'){if(!c?.expected_threats.includes(value))return false;}
    else if(key==='scheduleReplayType'){if(!groups.some(g=>g.key===selection.scheduleGroup&&g.replayType===value))return false;selection[key]=value;this.#reconcileReplay(selection);return true;}
    else if(key==='scheduleScale'){value=Number(value);if(!groups.some(g=>g.key===selection.scheduleGroup&&g.replayType===selection.scheduleReplayType&&g.scales.includes(value)))return false;}
    else if(!this.#validInteractionSetting(key,value,selection))return false;
    selection[key]=key==='interactionScale'&&value!==ALL_LEARNING?Number(value):value;return true;
  }

  #validateReplay(id=this.state?.interactionCollection??'replay-ten') {
    const c = this.sourceModel.bundle.collections[id],rows=this.sourceModel._rows[id];
    if (!c || !Array.isArray(c.contexts) || (!Array.isArray(rows)&&c.pipeline?.loaded!==false)) return 'Replay source collection is unavailable.';
    if (typeof c.source_sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(c.source_sha256)) return 'Replay source identity is unavailable.';
    if (!c.display?.policies || !c.display?.threats || !Array.isArray(c.expected_threats)) return 'Replay metadata is incomplete.';
    const rowKeys = new Set();
    for (const row of rows??[]) {
      const key = row.source_locator??JSON.stringify([row.source_sha256??c.source_sha256,row.record]);
      if (rowKeys.has(key)) return `Replay contains duplicate original source locator at ${key}.`;
      rowKeys.add(key);
      if (row.role !== 'policy') continue;
      if (Object.hasOwn(row, 'efficiency') && row.efficiency !== null && !finite(row.efficiency)) return `Replay efficiency is invalid at ${key}.`;
    }
    return null;
  }

  #q07Bins() {
    if (this.q07Error) return [];
    const rows = this.q07Rows.filter(row => String(row.window).startsWith('bin'));
    const bins = new Map();
    for (const row of rows) if (!bins.has(row.window)) bins.set(row.window, { id: row.window, frameStart: row.frame_start, frameEnd: row.frame_end, frames: row.frames });
    return [...bins.values()].sort((a, b) => byNumber(a.frameStart, b.frameStart));
  }

  #q07DefaultThreat() {
    const configured = this.windowPayload?.context?.default_threat;
    return this.windowPayload?.threats?.find(t => String(t.id) === String(configured))?.id ?? null;
  }
  #q07DefaultPolicy() {
    const configured = this.windowPayload?.context?.default_policy;
    return this.windowPayload?.policies?.find(p => String(p.id) === String(configured) && p.role !== 'reference')?.id ?? null;
  }

  #learningMetrics(){
    const payloads=this.temporalSelection?this.temporalSelection.ids.map(id=>this.temporalCache.get(id)).filter(p=>p&&!q07Validation(p)):[this.windowPayload];
    const units=[...new Set(payloads.map(p=>p?.context?.payoff_unit).filter(Boolean))];
    const definitions=[
      {id:'reward_mean',label:units.length===1?units[0]:'Recorded expected routing payoff / decision frame',title:'Mean learner payoff',axisLabel:'Reward mean · ×10⁻⁶ source units',unit:'source reward units per decision frame',format:'payoff'},
      {id:'zero_pct',label:'Zero-payoff decision frames (%)',title:'Zero-payoff occupancy',axisLabel:'Zero-payoff frames (%)',unit:'% decision frames',format:'percent'},
      {id:'selected_available_pct',label:'Selected route availability (%)',title:'Selected route availability',axisLabel:'Selected availability (%)',unit:'% decision frames',format:'percent'},
      {id:'global_availability_pct',label:'Global route availability (%)',title:'Global route availability',axisLabel:'Global availability (%)',unit:'% route-frames',format:'percent'},
    ];
    return definitions.filter(metric=>payloads.some(p=>p?.observations?.some(row=>Object.hasOwn(row,metric.id))));
  }

  #learningAxes(){
    const c=this.windowPayload?.context??{},facts=c.source_facts??{};
    const value=(v)=>v===null||v===undefined||v===''?UNKNOWN_CONTEXT:String(v);
    const known=(v,label)=>({value:value(v),label:v===null||v===undefined||v===''?'Unknown — not recorded':String(label??v)});
    const rows=[
      {key:'learningTopology',label:'Topology',options:[known(facts.topology)]},
      {key:'learningNetworkScale',label:'Network scale',options:[known(c.nodes==null&&c.routes==null?null:JSON.stringify([c.nodes??null,c.routes??null]),`${c.nodes??'Unknown'} nodes / ${c.routes??'Unknown'} routes`)]},
      {key:'learningAllocator',label:'Allocator',options:[known(c.allocator)]},
      {key:'learningReplay',label:'Replay type',options:[known(c.replay)]},
      {key:'learningMultiplier',label:'Configured replay multiplier',options:[known(c.multiplier,c.multiplier==null?null:`×${c.multiplier}`)]},
      {key:'learningHorizon',label:'Original run horizon',options:[known(c.horizon,c.horizon==null?null:`${c.horizon} frames`)]},
      {key:'learningBlock',label:'Original blocks',options:[...new Set(this.q07Rows.map(row=>String(row.block)))].sort(byNumber).map(block=>({value:block,label:`Original block ${block}`}))},
      {key:'learningEnvironment',label:'Environment',options:[known(c.environment??c.env_type)]},
    ];
    return rows.map(axis=>({...axis,allLabel:axis.key==='learningBlock'?`All original blocks (${axis.options.length})`:`All available (${axis.options.length})`,note:axis.key==='learningBlock'?'Select an original block or retain all distinct block traces.':axis.options[0]?.value===UNKNOWN_CONTEXT?'This context field was not recorded. All does not infer a testbed or environment.':`${axis.options.length} recorded value${axis.options.length===1?'':'s'} in this temporal source; other experiment collections are not substituted.`}));
  }

  #validLearningSetting(key,value){
    if(key==='learningMetric')return this.#learningMetrics().some(metric=>metric.id===value);
    const axis=this.#learningAxes().find(axis=>axis.key===key);
    return Boolean(axis&&(value===ALL_LEARNING?axis.options.length:axis.options.some(option=>option.value===String(value))));
  }

  #learningRowMatches(row,axes){
    return axes.every(axis=>this.state[axis.key]===ALL_LEARNING||(axis.key==='learningBlock'?String(row.block)===String(this.state[axis.key]):axis.options.some(option=>option.value===String(this.state[axis.key]))));
  }

  #temporalSourceKey(key){return this.activeTemporalId==='q07'?key:{...key,temporalPipelineId:this.activeTemporalId};}
  #learningSourceKey(key){return this.#temporalSourceKey(this.state.learningMetric==='reward_mean'?key:{...key,metric:this.state.learningMetric});}
  #scheduleDefaultThreat() {
    return this.replayCollection?.expected_threats?.find(id => canonical(id) === 'STOCHASTIC') ?? null;
  }
  #scheduleGroups(collection=this.replayCollection) {
    const groups = new Map(),verifiedSchedule=hasVerifiedHorizonSchedule(collection);
    for (const context of collection?.contexts ?? []) {
      if(!this.#contextInProjection(collection,context))continue;
      const held = context.held ?? {};
      if (!held.cap_type) continue;
      const fixed = Object.fromEntries(Object.entries(held).filter(([key]) => key !== 'frames' && key !== 'cap_type' && !(verifiedSchedule&&key==='experiment')));
      const key = JSON.stringify(fixed);
      const group = groups.get(key) ?? { key, held: fixed, contexts: {} };
      group.contexts[held.cap_type] ??= [];
      group.contexts[held.cap_type].push(context);
      groups.set(key, group);
    }
    return [...groups.values()].flatMap(group => Object.keys(group.contexts).map(replayType => {
      const contexts = group.contexts[replayType] ?? [];
      if (!contexts.length) return null;
      if(verifiedSchedule&&new Set(contexts.map(context=>context.held.experiment)).size!==contexts.length)return null;
      const ordered = [...contexts].sort((a, b) => byNumber(a.held.frames, b.held.frames));
      const commonScales = [...new Set(ordered.flatMap(context=>context.scales??[]))].filter(finite).sort(byNumber);
      return { ...group, replayType, contexts: ordered, scales: commonScales,
        label: `${group.held.env_type ?? 'environment'} · ${group.held.allocator ?? 'allocator'} · base ${group.held.base_frames ?? 'n/a'} · ${replayType} · ${ordered.length} horizons` };
    }).filter(Boolean)).filter(group => group.scales.length).sort((a, b) => text(a.label).localeCompare(text(b.label)));
  }
  #scheduleDefaultGroup() {
    const groups = this.#scheduleGroups();
    return groups.find(g => g.replayType === 'T' && canonical(g.held.allocator) === 'DEFAULT' && Number(g.held.base_frames) === 4000 && canonical(g.held.env_type) === 'STOCHASTIC') ?? null;
  }
  #scheduleReplayTypes() { return [...new Set(this.#scheduleGroups().map(group => group.replayType))]; }
  #scheduleScales() { return [...new Set(this.#scheduleGroups().flatMap(group => group.scales))].sort(byNumber); }

  #contextInProjection(collection,context){
    if(!this.experimentFilter)return true;
    const id=Object.keys(this.sourceModel.bundle.collections).find(id=>this.sourceModel.bundle.collections[id]===collection),allowed=this.sourceModel._projectionContextIds?.[id];
    return !allowed||allowed.has(context.id);
  }
  #mainPositions(collection=this.replayCollection) {
    if (!collection) return [];
    const groups = new Map();
    for (const context of collection.contexts) {
      if(!this.#contextInProjection(collection,context))continue;
      const held = context.held ?? {};
      if (!held.cap_type) continue;
      const rest = Object.fromEntries(Object.entries(held).filter(([k]) => k !== 'cap_type'));
      const key = JSON.stringify(rest);
      const group = groups.get(key) ?? { key, held: rest, contexts: {} };
      if (group.contexts[held.cap_type]) continue;
      group.contexts[held.cap_type] = context;
      groups.set(key, group);
    }
    return [...groups.values()].map(group => {
      const scales = [...new Set(Object.values(group.contexts).flatMap(context=>context.scales??[]))].sort(byNumber);
      return { ...group, scales, label: `${group.held.frames} frames · ${group.held.allocator} · base ${group.held.base_frames} / step ${group.held.frame_step} / size ${group.held.runs} · ${group.held.env_type}` };
    }).sort((a, b) => byNumber(a.held.frames, b.held.frames) || text(a.held.allocator).localeCompare(text(b.held.allocator)) || text(a.key).localeCompare(text(b.key)));
  }

  #defaultMainPosition() {
    return this.#mainPositions()[0] ?? null;
  }

  get controls() {
    const draft=this.draft??this.state,c=this.sourceModel.bundle.collections[draft.interactionCollection],positions=this.#selectedPositions(draft),groups=this.#scheduleGroups(c);
    return {
      views: [{ id: 'learning', label: 'Learning and failure diagnosis' }, { id: 'interactions', label: 'Policy interactions' }],
      q07AllValue: ALL_LEARNING,
      q07Threats: clone(this.windowPayload?.threats ?? []), q07Learners: clone((this.windowPayload?.policies ?? []).filter(p => p.role !== 'reference')),
      learningAxes:clone(this.#learningAxes()),learningMetrics:clone(this.#learningMetrics()),
      temporalPipelines:clone(this.sourceModel.bundle.temporalPipelines??[{id:this.activeTemporalId,label:this.windowPayload?.source?.file??this.activeTemporalId}]),temporalPipelineDraft:this.temporalPipelineDraft,
      interactionContextAxes:clone(this.#contextAxes(c).map(axis=>({...axis,value:draft.interactionContext?.[axis.field]??(draft.mainPosition!==ALL_LEARNING&&positions.length===1?String(positions[0].held[axis.field]??ALL_LEARNING):ALL_LEARNING)}))),supportModes:clone(SUPPORT_MODES),draftPipeline:clone(c?.pipeline??null),
      pipelineDescriptors:clone((Array.isArray(this.sourceModel.bundle.pipelines)?this.sourceModel.bundle.pipelines:Object.values(this.sourceModel.bundle.pipelines??{})).filter(pipeline=>typeof pipeline?.id==='string'&&typeof pipeline?.label==='string')),
      replayFamilies:clone(this.#replayFamilies()),comparisonAllocators:[...new Set((c?.contexts??[]).map(context=>context.held.allocator))],
      draftSourceFacts:clone(c?.source_facts??{}),draftSourceGrain:c?.grain??'Unknown original observation unit',draftMetricLabel:c?.metric_label??c?.metric_semantics??'Recorded Oracle-normalized efficiency (%)',
      comparisonHeld:positions.length?Object.fromEntries(Object.keys(positions[0].held).map(key=>[key,positions.every(position=>position.held[key]===positions[0].held[key])?positions[0].held[key]:'Selected distinct strata'])):{},
      scheduleGroups:[...new Map(groups.map(group=>[group.key,{key:group.key,label:Object.entries(group.held).map(([key,value])=>`${key.replaceAll('_',' ')} ${value}`).join(' · ')}])).values()],
      bins: this.#q07Bins(), mainPositions: this.#positionsFor(draft).map(({ key, label, held, contexts, scales }) => ({ key, label, held: clone(held), contextIds:Object.fromEntries(Object.entries(contexts).map(([key,c])=>[key,c.id])), scales: [...scales] })),
      scheduleThreats: (c?.expected_threats ?? []).map(id => ({ id, name: c.display?.threats?.[id] ?? id })),
      comparisonThreats:(c?.expected_threats??[]).map(id=>({id,name:c.display?.threats?.[id]??id})),
      comparisonPolicies:clone(this.#policyMetadata(c).filter(p=>p.role!=='reference')),
      comparisonReplayTypes:[...new Set(positions.flatMap(p=>Object.keys(p.contexts)))],
      comparisonScales:[...new Set(positions.flatMap(p=>p.scales))].sort(byNumber),
      scheduleHeld: clone(this.#scheduleGroups().find(g => g.key === this.state.scheduleGroup)?.held ?? {}),
      scheduleReplayTypes: [...new Set(groups.filter(g => g.key === draft.scheduleGroup).map(g => g.replayType))], scheduleScales: groups.filter(g => g.key === draft.scheduleGroup && g.replayType === draft.scheduleReplayType).flatMap(g => g.scales),
    };
  }

  #validLearningThreat(value) {
    const threats=this.windowPayload?.threats??[];
    return value===ALL_LEARNING?threats.length>0:threats.some(t=>t.id===value);
  }
  #validLearningPolicy(value) {
    const policies=(this.windowPayload?.policies??[]).filter(p=>p.role!=='reference');
    return value===ALL_LEARNING?policies.length>0:policies.some(p=>p.id===value);
  }
  #validInteractionSetting(key,value,selection=this.state){
    if(typeof selection==='string')selection={...this.state,mainPosition:selection};
    const c=this.sourceModel.bundle.collections[selection?.interactionCollection],positions=this.#selectedPositions(selection);
    const values={interactionThreatId:c?.expected_threats??[],interactionPolicyId:this.#policyMetadata(c).filter(p=>p.role!=='reference').map(p=>p.id),interactionReplay:[...new Set(positions.flatMap(p=>Object.keys(p.contexts)))],interactionScale:[...new Set(positions.flatMap(p=>p.scales))]}[key];
    return Array.isArray(values)&&(value===ALL_LEARNING?values.length>0:values.some(v=>String(v)===String(value)));
  }

  setState(key, value) {
    if(key==='replayGrouping'){if(!['separate','grouped'].includes(value))return false;this.state.replayGrouping=value;return true;}
    if(key==='hiddenReplays'){if(!Array.isArray(value)||value.some(mode=>!['T','Tb'].includes(mode)))return false;this.state.hiddenReplays=[...new Set(value)];return true;}
    if(key.startsWith('interactionContext:')||(DRAFT_FIELDS.includes(key)&&!LEARNING_FIELDS.includes(key))){const next=clone(this.state);if(!this.#updateReplay(next,key,value))return false;this.state=next;for(const field of DRAFT_FIELDS.filter(field=>!LEARNING_FIELDS.includes(field)))this.draft[field]=clone(next[field]);return true;}
    if((LEARNING_CONTEXT_FIELDS.includes(key)||key==='learningMetric')&&this.#validLearningSetting(key,value)){this.state[key]=this.draft[key]=String(value);return true;}
    if (key === 'view') {
      if (!['learning', 'interactions'].includes(value)) return false;
      this.state.view = value; return true;
    }
    if (key === 'threatId' && this.#validLearningThreat(value)) { this.state.threatId = value; this.draft.threatId = value; return true; }
    if (key === 'selectedPolicyId' && this.#validLearningPolicy(value)) { this.state.selectedPolicyId = value; this.draft.selectedPolicyId = value; return true; }
    if(this.#validInteractionSetting(key,value,this.state.mainPosition)){this.state[key]=this.draft[key]=key==='interactionScale'&&value!==ALL_LEARNING?Number(value):value;return true;}
    if (key === 'selectedWindow' && this.#q07Bins().some(bin => bin.id === value)) { this.state.selectedWindow = value; return true; }
    if (key === 'mainPosition' && this.#mainPositions().some(position => position.key === value)) { this.state.mainPosition = value; this.draft.mainPosition = value; return true; }
    if (key === 'scheduleThreatId' && this.replayCollection?.expected_threats?.includes(value)) { this.state.scheduleThreatId = value; this.draft.scheduleThreatId = value; return true; }
    if (key === 'scheduleGroup' && this.#scheduleGroups().some(group => group.key === value)) {
      this.state.scheduleGroup = value;
      this.draft.scheduleGroup = value;
      const group = this.#scheduleGroups().find(item => item.key === value);
      if (!group.scales.includes(this.state.scheduleScale)) this.state.scheduleScale = this.draft.scheduleScale = group.scales[0];
      this.state.scheduleReplayType = group.replayType;
      this.draft.scheduleReplayType = group.replayType;
      return true;
    }
    if (key === 'scheduleReplayType' && this.#scheduleGroups().some(g => g.key === this.state.scheduleGroup && g.replayType === value)) {
      this.state.scheduleReplayType = value;
      this.draft.scheduleReplayType = value;
      const group = this.#scheduleGroups().find(g => g.key === this.state.scheduleGroup && g.replayType === value);
      if (!group.scales.includes(this.state.scheduleScale)) this.state.scheduleScale = this.draft.scheduleScale = group.scales[0];
      return true;
    }
    if (key === 'scheduleScale' && this.controls.scheduleScales.some(scale => scale === value || String(scale) === String(value))) { this.state.scheduleScale = this.draft.scheduleScale = Number(value); return true; }
    return false;
  }

  get pending() {
    return this.temporalPipelineDraft!==this.activeTemporalId||DRAFT_FIELDS
      .some(key => key==='interactionContext'?JSON.stringify(this.draft[key])!==JSON.stringify(this.state[key]):this.draft[key] !== this.state[key]);
  }

  setDraft(key, value) {
    if(key.startsWith('interactionContext:')||(DRAFT_FIELDS.includes(key)&&!LEARNING_FIELDS.includes(key)))return this.#updateReplay(this.draft,key,value);
    if(LEARNING_CONTEXT_FIELDS.includes(key))value=String(value);
    if (key === 'scheduleScale') value = Number(value);
    if(key==='interactionScale'&&value!==ALL_LEARNING)value=Number(value);
    const valid = key === 'threatId' && this.#validLearningThreat(value)
      || key === 'selectedPolicyId' && this.#validLearningPolicy(value)
      || key === 'mainPosition' && this.#mainPositions().some(p => p.key === value)
      || key === 'scheduleThreatId' && this.replayCollection?.expected_threats?.includes(value)
      || key === 'scheduleReplayType' && this.#scheduleGroups().some(g => g.key === this.draft.scheduleGroup && g.replayType === value)
      || key === 'scheduleScale' && this.#scheduleGroups().some(g => g.key === this.draft.scheduleGroup && g.replayType === this.draft.scheduleReplayType && g.scales.includes(value))
      || this.#validInteractionSetting(key,value,this.draft.mainPosition)
      || this.#validLearningSetting(key,value);
    if (!valid) return false;
    this.draft[key] = value;
    return true;
  }

  applyDraft() {
    if(this.state.view==='learning'&&this.temporalSelection){
      if(!this.#validLearningSetting('learningMetric',this.draft.learningMetric)||!this.#validLearningPolicy(this.draft.selectedPolicyId))return false;
      // Context is already owned by the applied per-analysis query. A usable
      // group's metric tools must not depend on an inactive source's defaults.
      this.state.learningMetric=this.draft.learningMetric;
      this.state.selectedPolicyId=this.draft.selectedPolicyId;
      return true;
    }
    if(this.temporalPipelineDraft!==this.activeTemporalId)return false;
    const learningReady=!this.q07Error&&this.#validLearningThreat(this.state.threatId)&&this.#validLearningPolicy(this.state.selectedPolicyId);
    const selectedCollection=this.sourceModel.bundle.collections[this.draft.interactionCollection],inspectionOnly=selectedCollection?.pipeline?.eligible===false;
    const replayReady=!this.#validateReplay(this.draft.interactionCollection)&&selectedCollection?.pipeline?.loaded!==false&&(inspectionOnly||this.#selectedPositions(this.draft).length>0);
    if(this.state.view==='learning'?!learningReady:!replayReady)return false;
    const validLearning=!learningReady||(this.#validLearningThreat(this.draft.threatId)&&this.#validLearningPolicy(this.draft.selectedPolicyId)&&[...LEARNING_CONTEXT_FIELDS,'learningMetric'].every(key=>this.#validLearningSetting(key,this.draft[key])));
    const collection=this.sourceModel.bundle.collections[this.draft.interactionCollection];
    const validReplay=!replayReady||(SUPPORT_MODES.some(mode=>mode.value===this.draft.interactionSupportMode)&&this.#validContext(this.draft)&&(inspectionOnly||((this.draft.mainPosition===ALL_LEARNING||this.#positionsFor(this.draft).some(p=>p.key===this.draft.mainPosition))
      && collection?.expected_threats?.includes(this.draft.scheduleThreatId)
      && this.#scheduleGroups(collection).some(g => g.key === this.draft.scheduleGroup && g.replayType === this.draft.scheduleReplayType && g.scales.includes(Number(this.draft.scheduleScale)))
      && ['interactionThreatId','interactionPolicyId','interactionReplay','interactionScale'].every(key=>this.#validInteractionSetting(key,this.draft[key],this.draft)))));
    if (!validLearning||!validReplay) return false;
    const applied=Object.fromEntries(DRAFT_FIELDS.filter(key=>LEARNING_FIELDS.includes(key)?learningReady:replayReady).map(key=>[key,clone(this.draft[key])]));
    this.state = { ...this.state, ...applied,...(replayReady?{scheduleScale:this.draft.scheduleScale===null?null:Number(this.draft.scheduleScale)}:{}) };
    this.draft = Object.fromEntries(DRAFT_FIELDS.map(key => [key, clone(this.state[key])]));
    return true;
  }

  #q07Index(selectedThreat = this.state.threatId) {
    const policies = this.q07PolicyIds, threats = this.q07ThreatIds,axes=this.#learningAxes();
    return this.q07Rows.filter(row => String(row.window).startsWith('bin')).filter(row => {
      const threatId = threats.get(canonical(row.threat));
      return threatId === selectedThreat&&this.#learningRowMatches(row,axes);
    }).map(row => ({ ...row, policyId: policies.get(canonical(row.model)) ?? row.model }));
  }

  learning() {
    if(this.endpointLearningSelection)return this.#endpointLearning();
    if(this.temporalSelection)return this.#learningSelection();
    if (this.q07Error) return { error: this.q07Error, source: null };
    if (!this.#validLearningThreat(this.state.threatId) || !this.#validLearningPolicy(this.state.selectedPolicyId)) return { error: 'Required source threat or selected-policy default is unavailable in the prepared Q-07 source.', source: clone(this.windowPayload.source) };
    if(this.state.threatId!==ALL_LEARNING){const data=this.#learningFor(this.state.threatId);return {...data,displayFacets:this.#learningMeans([data])};}
    const facets=this.windowPayload.threats.map(threat=>this.#learningFor(threat.id));
    return {
      threat:{id:ALL_LEARNING,name:'All threats'},
      policies:clone(facets[0]?.policies??[]),
      selectedPolicy:facets[0]?.selectedPolicy??null,
      diagnosticPolicies:clone(facets[0]?.diagnosticPolicies??[]),
      bins:this.#q07Bins(),blocks:[],facets,selectedWindow:this.state.selectedWindow,
      context:clone(this.windowPayload.context??{}),source:clone(this.windowPayload.source),metric:clone(this.#learningMetrics().find(metric=>metric.id===this.state.learningMetric)),
      displayFacets:this.#learningMeans(facets),
      notes:[...(facets[0]?.notes??[]),'All threats: equal-weight descriptive mean at each original block/window, separately for each payoff policy. All diagnostic policies: equal-weight learner mean within threat, then selected-threat mean. Missing required support stays unavailable. Original members remain inspectable; reactive histories are not asserted identical.'],
    };
  }

  #learningSelection(){
    const selection=this.temporalSelection,query=selection.query,descriptors=this.sourceModel.bundle.temporalPipelines??[];
    const groups=selection.ids.map(id=>{
      const payload=this.temporalCache.get(id),descriptor=descriptors.find(d=>d.id===id);
      const group={id,label:descriptor?.label??id,acceptance:clone(payload?.source?.acceptance??null)};
      if(!payload)return {...group,error:selection.failures[id]??'Source indexed but not yet loaded. Load comparison to verify its observations.'};
      const child=new ScientificModel(this.sourceModel,payload);
      child.activeTemporalId=id;child.temporalCache=new Map(this.temporalCache);
      if(child.q07Error)return {...group,error:child.q07Error};
      child.experimentFilter=this.experimentFilter;
      // Child instances reuse the scientific calculations without sharing mutable
      // settings, source activation or original-block identity across populations.
      for(const axis of child.#learningAxes())child.state[axis.key]=ALL_LEARNING;
      const threat=query.threat===ALL_LEARNING?ALL_LEARNING:payload.threats.find(m=>canonical(m.id)===canonical(query.threat))?.id;
      if(threat===undefined)return {...group,error:'No selected threat observations in this source group.'};
      child.state.threatId=threat;
      if(query.policy!==ALL_LEARNING&&!payload.policies.some(p=>p.role!=='reference'&&p.id===child.q07PolicyIds.get(canonical(query.policy))))return {...group,error:'No selected policy observations in this source group.'};
      if(child.#validLearningPolicy(this.state.selectedPolicyId))child.state.selectedPolicyId=this.state.selectedPolicyId;
      child.state.learningBlock=query.block;
      child.state.learningMetric=this.state.learningMetric;
      child.state.selectedWindow=this.state.selectedWindow;
      const data=child.learning();if(data.error)return {...group,error:data.error};
      const blockIds=selection.blocksById[id]??[];
      return {...group,data:child.#summarizeBlocks(data,blockIds)};
    });
    return {groups,selectedWindow:this.state.selectedWindow,metric:clone(this.#learningMetrics().find(m=>m.id===this.state.learningMetric)),
      notes:['Equal-weight means within each selected original source group. Source groups are not pooled.',
        'Within each block: equal selected-threat means; diagnostic measures first average the selected learners. Then average the selected original blocks.',
        'Inspect any point for all block values, sample SD, range, weights and original source rows. Missing required support remains a gap; no independent-trial uncertainty or causal claim.']};
  }

  #summarizeBlocks(data,blockIds){
    const facets=data.displayFacets??data.facets??[data];
    const threats=this.state.threatId===ALL_LEARNING?this.windowPayload.threats.map(t=>t.id):[this.state.threatId];
    const policies=facets[0]?.policies??data.policies,diagnosticIds=data.diagnosticPolicies.map(p=>p.id);
    const key=(policyIds,bin)=>({kind:'temporal-block-mean',temporalPipelineId:this.activeTemporalId,
      sourceSha256:this.windowPayload.source.sha256,blocks:[...blockIds],threatIds:[...threats],policyIds:[...policyIds],
      window:bin.id,frameStart:bin.frameStart,frameEnd:bin.frameEnd,metric:this.state.learningMetric});
    const summary=(policyIds,bin)=>{const sourceKey=key(policyIds,bin);return {sourceKey,evidence:this._source(sourceKey)};};
    const series=policies.map(policy=>{
      const points=data.bins.map(bin=>{const {sourceKey,evidence}=summary([policy.id],bin),stats=evidence.metric_support?.[this.state.learningMetric];
        return {window:bin.id,frameStart:bin.frameStart,frameEnd:bin.frameEnd,value:stats?.value??null,support:stats,sourceKey};});
      return {policy:clone(policy),points,segments:rowSegments(points.map(p=>finite(p.value)?p:null))};
    });
    const diagnostic=data.bins.map(bin=>({bin,...summary(diagnosticIds,bin)}));
    const composition=diagnostic.map(({bin,sourceKey,evidence})=>{
      const categories=[['positive','Positive payoff','positive_payoff_pct'],['structural','Structural-only zero','structural_only_pct'],['unavailable','Unavailable-only zero','unavailability_only_pct'],['joint','Joint zero','joint_zero_pct'],['other','Other zero','other_zero_pct']]
        .map(([id,label,field])=>({id,label,value:evidence.metric_support?.[field]?.value??null}));
      return {window:bin.id,frameEnd:bin.frameEnd,sourceKey,categories,missing:categories.some(c=>!finite(c.value))};
    });
    const availability=diagnostic.map(({bin,sourceKey,evidence})=>({window:bin.id,frameEnd:bin.frameEnd,sourceKey,
      selected:evidence.metric_support?.selected_available_pct?.value??null,global:evidence.metric_support?.global_availability_pct?.value??null}));
    const label=`Mean of ${blockIds.length} selected original block${blockIds.length===1?'':'s'}`;
    const policy={id:diagnosticIds.length===1?diagnosticIds[0]:ALL_LEARNING,name:diagnosticIds.length===1?data.diagnosticPolicies[0].name:`Mean of ${diagnosticIds.length} learner policies`};
    const blocks=[{id:'selected-block-mean',label,series,composition,availability,diagnostics:[{policy,composition,availability}]}];
    return {...data,policies,blocks,originalFacets:facets,displayFacets:[{...facets[0],blocks}],summary:{blocks:blockIds.length,blockIds:[...blockIds],method:'Equal-weight selected original block means'},
      notes:[...data.notes,'Displayed summary: arithmetic mean of selected original block values. Point inspectors retain each value, sample SD, minimum and maximum. These are descriptive block statistics, not independent-run uncertainty.']};
  }

  #blockMeanEvidence(request){
    const payload=this.temporalCache.get(request.temporalPipelineId);
    if(!payload||payload.source.sha256!==request.sourceSha256)return sourceUnavailable('Pinned temporal source identity unavailable or changed.');
    const blocks=request.blocks;
    if(!Array.isArray(blocks)||!blocks.length||new Set(blocks.map(String)).size!==blocks.length||!blocks.every(b=>payload.observations.some(row=>String(row.block)===String(b))))return sourceUnavailable('Invalid original block membership.');
    const resolver=payload===this.windowPayload&&request.temporalPipelineId===this.activeTemporalId?this:new ScientificModel(this.sourceModel,payload);
    if(resolver!==this){resolver.activeTemporalId=request.temporalPipelineId;resolver.temporalCache=new Map(this.temporalCache);}
    if(resolver.q07Error)return sourceUnavailable(resolver.q07Error);
    const binRows=payload.observations.filter(r=>r.window===request.window&&blocks.some(b=>String(b)===String(r.block)));
    if(!binRows.length||!binRows.every(r=>r.frame_start===request.frameStart&&r.frame_end===request.frameEnd))return sourceUnavailable('Selected source windows have different frame intervals; no alignment or interpolation is inferred.');
    const members=blocks.map(block=>resolver._source({kind:'q07-mean',temporalPipelineId:request.temporalPipelineId,threatIds:request.threatIds,policyIds:request.policyIds,block,window:request.window,metric:request.metric}));
    if(members.some(m=>m.status==='unavailable'))return sourceUnavailable('Invalid selected threat, policy, metric or window membership.');
    const fields=['reward_mean','zero_pct','positive_payoff_pct','structural_only_pct','unavailability_only_pct','joint_zero_pct','other_zero_pct','selected_available_pct','global_availability_pct'];
    const values=(member,field)=>field==='positive_payoff_pct'?completeMean(member.members.map(m=>m.row?100*m.row.positive_payoff_count/m.row.frames:null)):member.metric_support[field]?.value??null;
    const metric_support=Object.fromEntries(fields.map(field=>[field,blockStatistics(members.map(m=>values(m,field)))]));
    return {synthetic:false,derived:true,selection:clone(request),method:'Equal-weight selected learner means within threat, equal-weight selected-threat means within block, then equal-weight selected original block means. Complete support required.',
      metric_support,weights:{block:1/blocks.length,threat:1/request.threatIds.length,policy:1/request.policyIds.length},
      blockIds:[...blocks],source:clone(payload.source),members,
      boundary:'Descriptive statistics of original block values; no cross-source pooling, independent-trial uncertainty, convergence or causal effect.'};
  }

  #learningMeans(facets) {
    const threatIds=facets.map(f=>f.threat.id), policies=facets[0]?.policies??[];
    const diagnosticPolicies=facets[0]?.diagnosticPolicies??[], bins=this.#q07Bins();
    const averageThreats=threatIds.length>1,averagePolicies=diagnosticPolicies.length>1;
    if(!averageThreats&&!averagePolicies)return facets;
    const blocks=[...new Map(facets.flatMap(f=>f.blocks).map(b=>[String(b.id),{id:b.id,label:b.label}])).values()].sort((a,b)=>byNumber(a.id,b.id));
    const lookup=new Map(this.q07Rows.map(row=>[JSON.stringify([this.q07ThreatIds.get(canonical(row.threat)),this.q07PolicyIds.get(canonical(row.model)),String(row.block),row.window]),row]));
    const members=(policyIds,block,bin)=>threatIds.map(threatId=>policyIds.map(policyId=>lookup.get(JSON.stringify([threatId,policyId,String(block),bin]))??null));
    const mean=(groups,field)=>completeMean(groups.map(group=>completeMean(group.map(row=>row?field(row):null))));
    const support=(groups,field)=>({available:groups.flat().filter(row=>row&&finite(field(row))).length,expected:groups.flat().length});
    const sourceKey=(policyIds,block,window)=>this.#learningSourceKey({kind:'q07-mean',threatIds:[...threatIds],policyIds:[...policyIds],block,window});
    const diagnostic={id:averagePolicies?ALL_LEARNING:diagnosticPolicies[0]?.id,name:averagePolicies?`Mean of ${diagnosticPolicies.length} learner policies`:diagnosticPolicies[0]?.name};
    const displayBlocks=blocks.map(block=>{
      const series=policies.map(policy=>{
        const points=bins.map(bin=>{const groups=members([policy.id],block.id,bin.id);return {window:bin.id,frameStart:bin.frameStart,frameEnd:bin.frameEnd,value:mean(groups,r=>r[this.state.learningMetric]),support:support(groups,r=>r[this.state.learningMetric]),sourceKey:sourceKey([policy.id],block.id,bin.id)};});
        return {policy:clone(policy),points,segments:rowSegments(points.map(p=>finite(p.value)?p:null))};
      });
      const policyIds=diagnosticPolicies.map(p=>p.id);
      const composition=bins.map(bin=>{
        const groups=members(policyIds,block.id,bin.id),fields=[['positive','Positive payoff',r=>100*r.positive_payoff_count/r.frames],['structural','Structural-only zero',r=>r.structural_only_pct],['unavailable','Unavailable-only zero',r=>r.unavailability_only_pct],['joint','Joint zero',r=>r.joint_zero_pct],['other','Other zero',r=>r.other_zero_pct]];
        const categories=fields.map(([id,label,field])=>({id,label,value:mean(groups,field)}));
        return {window:bin.id,frameEnd:bin.frameEnd,missing:categories.some(c=>!finite(c.value)),categories,support:support(groups,r=>r.zero_pct),sourceKey:sourceKey(policyIds,block.id,bin.id)};
      });
      const availability=bins.map(bin=>{const groups=members(policyIds,block.id,bin.id);return {window:bin.id,frameEnd:bin.frameEnd,selected:mean(groups,r=>r.selected_available_pct),global:mean(groups,r=>r.global_availability_pct),support:support(groups,r=>r.selected_available_pct),sourceKey:sourceKey(policyIds,block.id,bin.id)};});
      return {...block,series,composition,availability,diagnostics:[{policy:diagnostic,composition,availability}]};
    });
    return [{...facets[0],threat:{id:averageThreats?ALL_LEARNING:threatIds[0],name:averageThreats?`Mean across ${threatIds.length} threats`:facets[0].threat.name},blocks:displayBlocks,aggregation:{method:MEAN_METHOD,threats:threatIds.length,diagnosticPolicies:diagnosticPolicies.length,blocks:'kept separate',missing:'complete support required'}}];
  }

  #learningFor(threatId) {
    const rows = this.#q07Index(threatId), bins = this.#q07Bins();
    const threat = this.windowPayload.threats.find(t => t.id === threatId) ?? null;
    const learners=this.windowPayload.policies.filter(p=>p.role!=='reference'),primaryPolicy=this.experimentFilter?.applied?.policy??ALL_LEARNING;
    const policies=learners.filter(p=>primaryPolicy===ALL_LEARNING||p.id===this.q07PolicyIds.get(canonical(primaryPolicy)));
    const diagnosticPolicies=learners.filter(p=>this.state.selectedPolicyId===ALL_LEARNING||p.id===this.state.selectedPolicyId);
    const blocks = [...new Map(rows.map(row => [String(row.block), { id: row.block, label: `Original block ${row.block}` }])).values()].sort((a, b) => byNumber(a.id, b.id));
    const rowLookup = new Map(rows.map(row => [JSON.stringify([String(row.block), row.policyId, row.window]), row]));
    const panelData = blocks.map(block => {
      const series = policies.map(policy => {
        const points = bins.map(bin => {
          const row = rowLookup.get(JSON.stringify([String(block.id), policy.id, bin.id]));
          return row && finite(row[this.state.learningMetric]) ? { window: bin.id, frameStart: row.frame_start, frameEnd: row.frame_end, value: row[this.state.learningMetric], sourceKey:this.#learningSourceKey({ kind: 'q07-window', threatId, block: block.id, window: bin.id, policyId: policy.id }), row } : null;
        });
        return { policy: clone(policy), points, segments: rowSegments(points) };
      });
      const diagnostics=diagnosticPolicies.map(policy=>{
      const composition = bins.map(bin => {
        const row = rowLookup.get(JSON.stringify([String(block.id), policy.id, bin.id]));
        if (!row || !finite(row.frames) || row.frames <= 0) return { window: bin.id, missing: true, sourceKey:this.#temporalSourceKey({ kind: 'q07-window', threatId, block: block.id, window: bin.id, policyId: policy.id }) };
        const positive = Number.isInteger(row.positive_payoff_count) ? 100 * row.positive_payoff_count / row.frames : null;
        const categories = [
          { id: 'positive', label: 'Positive payoff', value: positive },
          { id: 'structural', label: 'Structural-only zero', value: row.structural_only_pct },
          { id: 'unavailable', label: 'Unavailable-only zero', value: row.unavailability_only_pct },
          { id: 'joint', label: 'Joint zero', value: row.joint_zero_pct },
          { id: 'other', label: 'Other zero', value: row.other_zero_pct },
        ];
        return { window: bin.id, sourceKey:this.#temporalSourceKey({ kind: 'q07-window', threatId, block: block.id, window: bin.id, policyId: policy.id }), categories, row };
      });
      const availability = bins.map(bin => {
        const row = rowLookup.get(JSON.stringify([String(block.id), policy.id, bin.id]));
        return row ? { window: bin.id, selected: finite(row.selected_available_pct) ? row.selected_available_pct : null, global: finite(row.global_availability_pct) ? row.global_availability_pct : null, sourceKey:this.#temporalSourceKey({ kind: 'q07-window', threatId, block: block.id, window: bin.id, policyId: policy.id }), row } : { window: bin.id, selected: null, global: null, sourceKey:this.#temporalSourceKey({ kind: 'q07-window', threatId, block: block.id, window: bin.id, policyId: policy.id }), row: null };
      });
      return {policy:clone(policy),composition,availability};
      });
      const selected=this.state.selectedPolicyId===ALL_LEARNING?null:diagnostics[0];
      return { ...block, series, composition:selected?.composition??[], availability:selected?.availability??[], diagnostics };
    });
    return {
      threat, policies: clone(policies), selectedPolicy: clone(diagnosticPolicies.find(p => p.id === this.state.selectedPolicyId) ?? null),
      diagnosticPolicies:clone(diagnosticPolicies),
      bins: clone(bins), blocks: panelData, selectedWindow: this.state.selectedWindow,
      context: clone(this.windowPayload.context ?? {}), source: clone(this.windowPayload.source),metric:clone(this.#learningMetrics().find(metric=>metric.id===this.state.learningMetric)),
      notes: ['Original recorded bins; no smoothing or frame-level uncertainty.', 'Oracle/reference rows are inspectable, not included in learner curves.', 'Structural incidence includes joint zeros; disjoint segments do not double-count it.', 'Selected availability uses decision frames; global availability uses route-frames. Original blocks are descriptive.'],
    };
  }

  #endpointLearning(){
    const {query,collections}=this.endpointLearningSelection,groups=[];
    for(const {id,contextIds}of collections){
      const c=this.sourceModel.bundle.collections[id];
      const source={collectionId:id,label:c.label??c.source_id,sha256:c.source_sha256,metricLabel:c.metric_label??'Recorded Oracle-normalized efficiency (%)',profileKey:{kind:'pipeline-profile',collectionId:id,source_sha256:c.source_sha256}};
      if(c.pipeline?.loaded===false||c.pipeline?.eligible===false||this.#validateReplay(id)){
        groups.push({id,source,error:c.pipeline?.loaded===false?'This endpoint source is indexed but its numerical shard is not loaded. Load comparison to verify it.':c.pipeline?.eligible===false?'This source is retained for quality/lineage inspection; normalized numerical analysis is not eligible.':this.#validateReplay(id)});continue;
      }
      const contexts=c.contexts.filter(context=>contextIds.includes(context.id));
      const policies=this.#policyMetadata(c).filter(policy=>policy.role!=='reference'&&(query.policy===ALL_LEARNING||canonical(policy.id)===query.policy));
      const threats=c.expected_threats.filter(id=>query.threat===ALL_LEARNING||canonical(id)===query.threat);
      // Hold schedule/environment identity separate. Only the requested allocator
      // and replay scope is averaged within each explicit schedule group.
      const fields=c.held_context_fields.filter(field=>!['frames','allocator','cap_type'].includes(field));
      const schedules=new Map();
      for(const context of contexts){const key=JSON.stringify(fields.map(field=>context.held[field]));if(!schedules.has(key))schedules.set(key,[]);schedules.get(key).push(context);}
      for(const [key,selected]of schedules){
        const held=Object.fromEntries(fields.map(field=>[field,selected[0].held[field]]));
        const scales=[...new Set(selected.flatMap(context=>context.scales??[]))].filter(scale=>query.capacity===ALL_LEARNING||String(scale)===query.capacity).sort(byNumber);
        const coordinateKey=scales.length===1?'horizon':'scale';
        const coordinates=coordinateKey==='horizon'?[...new Set(selected.filter(context=>context.held.frames!==null&&context.held.frames!=='').map(context=>Number(context.held.frames)).filter(Number.isFinite))].sort(byNumber):scales;
        const series=policies.map(policy=>{
          const points=coordinates.map(coordinate=>{
            const scale=coordinateKey==='horizon'?scales[0]:coordinate;
            const at=selected.filter(context=>(context.scales??[]).includes(scale)&&(coordinateKey!=='horizon'||Number(context.held.frames)===coordinate)),ids=at.map(context=>context.id);
            const cells=threats.map(threat=>ids.map(contextId=>this.#replayRow(contextId,threat,policy.id,scale,id,query.run)));
            const reduction=reduceSupport(cells.map(rows=>rows.map(row=>row?.efficiency??null)),'complete');
            const value=reduction.value;
            return {[coordinateKey]:coordinate,value,state:value===null?'incomplete-source-support':'descriptive-endpoint-mean',support:{available:cells.flat().filter(row=>finite(row?.efficiency)).length,expected:cells.flat().length},sourceKey:{kind:'replay-mean',collectionId:id,source_sha256:c.source_sha256,contextIds:ids,threatIds:[...threats],policyId:policy.id,scale,runPosition:query.run,supportMode:'complete'}};
          });
          return {policy:clone(policy),points,segments:rowSegments(points.map(point=>finite(point.value)?point:null))};
        });
        groups.push({id:id+':'+key,source,held,coordinateKey,coordinates,scales,policies:clone(policies),threats:[...threats],series,contexts:selected.length,
          allocators:[...new Set(selected.map(context=>context.held.allocator))],replays:[...new Set(selected.map(context=>context.held.cap_type))]});
      }
    }
    const values=groups.flatMap(group=>(group.series??[]).flatMap(series=>series.points.map(point=>point.value))).filter(finite);
    return {endpoint:true,groups,domain:[Math.min(0,...values),Math.max(100,...values)],query:clone(query),
      notes:['Recorded endpoint efficiency by original horizon or configured multiplier; not a within-run learning curve.',supportMethod('complete'),'Run-count, base-frame, frame-step, environment and source-family groups remain separate. Allocator/replay means describe the selected recorded contexts; support can differ between coordinates. No independent-repeat, convergence or causal claim.', 'Zero-outcome composition and availability require action/frame traces. They are not recorded in these endpoint summaries and are not inferred from final efficiency.']};
  }

  #replayContextPosition(key = this.state.mainPosition) { return this.#mainPositions().find(p => p.key === key) ?? null; }
  #replayRow(contextId, threatId, policyId, scale,collectionId=this.state.interactionCollection,runPosition=undefined) {
    const collection=this.sourceModel.bundle.collections[collectionId];
    if(collection?.pipeline?.loaded===false||collection?.pipeline?.eligible===false||!collection?.contexts.some(context=>context.id===contextId&&(context.scales??[]).includes(Number(scale))))return null;
    const sourceRows=runPosition===undefined?(this.sourceModel._projectionRows?.[collectionId]??this.sourceModel._rows[collectionId]):this.sourceModel._rows[collectionId];
    const rows=(sourceRows??[]).filter(row => row.context === contextId && row.role === 'policy' && canonical(row.threat) === canonical(threatId) && canonical(row.policy) === canonical(policyId) && row.scale === scale && (runPosition===undefined||runPosition===ALL_LEARNING||String(row.experiment)===String(runPosition)));
    if(!rows.length)return null;
    if(rows.length===1)return rows[0];
    return {...rows[0],efficiency:completeMean(rows.map(row=>row.efficiency)),members:rows,member_count:rows.length,aggregation:rows.length>1?'Strict equal-weight original-member mean within this context/threat/policy/scale; no independent-repeat interpretation.':null};
  }
  #policyMetadata(collection=this.replayCollection) {
    const colors=['#2865ed','#00a58b','#d72891','#cf920e','#8257cf','#ad5427'],shapes=['circle','triangle','square','diamond','cross'];
    const known=Object.values(this.sourceModel.bundle.collections).flatMap(c=>Object.entries(c.display?.policies??{}));
    return Object.entries(collection?.display?.policies ?? {}).map(([id, info],index) => {
      const custom=typeof info==='string'?{name:info,short:info}:info??{};
      const inherited=known.find(([other,meta])=>canonical(other)===canonical(id)&&meta?.color&&meta?.shape)?.[1]??{};
      const token=[...new Set(known.map(([id])=>canonical(id)))].sort().indexOf(canonical(id));
      return {id,...custom,name:custom.name??id,short:custom.short??custom.name??id,order:custom.order??index,color:custom.color??inherited.color??colors[token%colors.length],shape:custom.shape??inherited.shape??shapes[Math.floor(token/colors.length)%shapes.length]};
    }).sort((a,b)=>a.order-b.order);
  }

  #cellCoverage(row,contextId,threatId,policyId,scale,collectionId,mode,runPosition=undefined){
    const members=row?(row.members??[row]):[];
    return {contextId,threatId,scale,available:finite(row?.efficiency),reason:finite(row?.efficiency)?null:members.length?'Incomplete original-member metrics; inspect original records and quality reasons.':'No recorded eligible cell in this context at this threat/policy/scale.',members:members.length,finiteMembers:members.filter(member=>finite(member.efficiency)).length,sourceKey:{kind:'replay-row',collectionId,contextId,threatId,policyId,scale,supportMode:mode,...(runPosition===undefined?{}:{runPosition})}};
  }
  #supportCoverage(groups,contextIds,threatIds,policyId,scale,collectionId,mode,runPosition=undefined){
    return threatIds.map((threatId,index)=>{const cells=groups[index].map((row,i)=>this.#cellCoverage(row,contextIds[i],threatId,policyId,scale,collectionId,mode,runPosition));return {threatId,scale,usedContexts:cells.filter(cell=>cell.available).length,selectedContexts:cells.length,usedContextIds:cells.filter(cell=>cell.available).map(cell=>cell.contextId),exclusions:cells.filter(cell=>!cell.available)};});
  }
  #inspectionView(c,status,reason){return {inspection:{status,reason,pipeline:clone(c.pipeline??null),profileKey:{kind:'pipeline-profile',collectionId:this.state.interactionCollection,source_sha256:c.source_sha256},records:(c._raw_records??this.sourceModel._raw_records?.[this.state.interactionCollection]??[]).map(row=>({record:row.record,analysis_state:row.analysis_state,issues:clone(row.issues??[]),sourceKey:{kind:'pipeline-record',collectionId:this.state.interactionCollection,source_sha256:c.source_sha256,record:row.record}}))},source:{collectionId:this.state.interactionCollection,sourceId:c.source_id,label:c.label,sha256:c.source_sha256,grain:c.grain},notes:[reason]};}

  selectedInteractions() {
    const {collections,query}=this.interactionSelection,parts=[];
    for(const id of collections){
      const child=new ScientificModel(this.sourceModel,null),collection=this.sourceModel.bundle.collections[id];
      child.experimentFilter=this.experimentFilter;
      const choose=(values,value)=>value===ALL_LEARNING?ALL_LEARNING:values.find(item=>canonical(item)===canonical(value))??value;
      Object.assign(child.state,{view:'interactions',interactionCollection:id,interactionContext:{},mainPosition:ALL_LEARNING,interactionAllocator:ALL_LEARNING,interactionReplay:ALL_LEARNING,interactionScale:query.capacity===ALL_LEARNING?ALL_LEARNING:Number(query.capacity),interactionThreatId:choose(collection.expected_threats,query.threat),interactionPolicyId:choose(child.#policyMetadata(collection).map(policy=>policy.id),query.policy),interactionSupportMode:this.state.interactionSupportMode});
      child.draft=clone(child.state);
      const part=child.interactions();if(part.error||part.inspection)return part;
      const first=collection.contexts[0]?.held??{},facts=collection.source_facts??{};
      const comparisonBoundary={foundation:facts.foundation??null,metricOperation:collection.metric_semantics?.operation??null,unit:collection.metric_semantics?.unit??'percent',baseFrames:first.base_frames??null,frameStep:first.frame_step??null,runs:first.runs??null,topology:facts.topology??null,networkScale:facts.networkScale??null,threatIds:[...collection.expected_threats].sort()};
      part.main=part.main.map(group=>{
        const actualThreats=[...new Set((this.sourceModel._rows[id]??[]).filter(row=>String(row.context)===String(group.contextId)&&row.role==='policy'&&finite(row.efficiency)).map(row=>row.threat))].sort();
        const fullThreatRoster=actualThreats.length===collection.expected_threats.length&&actualThreats.every(id=>collection.expected_threats.includes(id));
        const heldPhysical=Object.fromEntries(Object.entries(group.held).filter(([axis])=>!['allocator','cap_type','frames','experiment'].includes(axis)));
        // Approved105: wrapper env labels do not split identical actual per-threat populations.
        if(fullThreatRoster&&['all','adversarial','markov','stochastic','adaptive','onlineadaptive','none'].includes(String(heldPhysical.env_type??'').toLowerCase()))heldPhysical.env_type={actualThreatRoster:actualThreats};
        return {...group,collectionId:id,comparisonBoundary:{...comparisonBoundary,baseFrames:group.held.base_frames??null,frameStep:group.held.frame_step??null,runs:group.held.runs??null,heldPhysical}};
      });parts.push(part);
    }
    if(!parts.length)return {error:'No selected replay outcomes.'};
    const main=parts.flatMap(part=>part.main),values=main.flatMap(group=>group.panels.flatMap(panel=>panel.series.flatMap(series=>series.points.map(point=>point.value)))).filter(finite),sum=key=>parts.reduce((count,part)=>count+(part.coverage[key]??0),0);
    const policies=[...new Map(parts.flatMap(part=>part.policies).map(policy=>[policy.id,policy])).values()],threats=[...new Map(parts.flatMap(part=>part.threats).map(threat=>[threat.id,threat])).values()];
    const held={allocator:[...new Set(main.map(group=>group.held.allocator))].join(' / '),base_frames:[...new Set(main.map(group=>group.held.base_frames))].join(' / '),frames:query.horizon===ALL_LEARNING?'All selected horizons':query.horizon};
    return {...parts[0],main,displayMain:main,policies,threats,position:{key:ALL_LEARNING,held,scales:[...new Set(main.flatMap(group=>group.scales))].sort(byNumber)},mainDomain:[0,Math.max(40,Math.ceil(Math.max(0,...values)/10)*10)],coverage:{...parts[0].coverage,collectionId:null,selectedContexts:sum('selectedContexts'),totalContexts:sum('totalContexts'),originalPolicyMembers:sum('originalPolicyMembers'),finitePolicyMembers:sum('finitePolicyMembers'),expectedCells:sum('expectedCells'),availableCells:sum('availableCells')},source:{...parts[0].source,label:'Selected prepared replay outcomes',collectionId:null,profileKey:{kind:'replay-selected-families',collectionIds:collections}},notes:[...parts[0].notes.filter(note=>!note.startsWith('One source family at a time')),'Compatible selected source conditions are summarized within the same metric and physical boundary. Exact original collection and context references remain inspectable.']};
  }

  interactions() {
    if(this.interactionSelection)return this.selectedInteractions();
    const applied=this.replayCollection;
    if(applied?.pipeline?.loaded===false)return this.#inspectionView(applied,'unloaded','This pipeline metadata is loaded; its original records and prepared numerical shard have not been loaded. Load comparison first. Unloaded does not mean absent.');
    if(applied?.pipeline?.eligible===false)return this.#inspectionView(applied,'inspection-only','This source is available for quality, original-record and lineage inspection. Its pipeline does not admit normalized results to these plots.');
    if (this.replayError) return { error: this.replayError };
    const c=this.replayCollection,positions=this.#selectedPositions();
    if(!positions.length)return {error:'No original replay context matches the applied scope.'};
    const contexts=positions.flatMap(position=>Object.values(position.contexts)).filter(context=>this.state.interactionReplay===ALL_LEARNING||context.held.cap_type===this.state.interactionReplay);
    const selectedScales=[...new Set(contexts.flatMap(context=>context.scales??[]))].filter(scale=>this.state.interactionScale===ALL_LEARNING||scale===Number(this.state.interactionScale)).sort(byNumber);
    const policies=this.#policyMetadata().filter(policy=>policy.role!=='reference'&&(this.state.interactionPolicyId===ALL_LEARNING||policy.id===this.state.interactionPolicyId));
    const threats=c.expected_threats.filter(id=>this.state.interactionThreatId===ALL_LEARNING||id===this.state.interactionThreatId).map(id=>({id,name:c.display.threats[id]??id}));
    const mode=this.state.interactionSupportMode;
    const locator=(contextId,threatId,policyId,scale)=>({kind:'replay-row',collectionId:this.state.interactionCollection,contextId,threatId,policyId,scale,supportMode:mode});
    const main=contexts.map(context=>({
      replayType:context.held.cap_type,contextId:context.id,held:clone(context.held),scales:[...selectedScales],declaredScales:(context.scales??[]).filter(scale=>selectedScales.includes(scale)),
      panels:threats.map(threat=>({threat:clone(threat),series:policies.map(policy=>{
        const points=selectedScales.map(scale=>{const row=this.#replayRow(context.id,threat.id,policy.id,scale);return {scale,value:row?.efficiency??null,contextId:context.id,state:row?'source-member-mean':'missing-support',sourceKey:locator(context.id,threat.id,policy.id,scale),support:{available:finite(row?.efficiency)?1:0,expected:1,usedThreats:finite(row?.efficiency)?1:0,selectedThreats:1,mode,perThreat:this.#supportCoverage([[row]],[context.id],[threat.id],policy.id,scale,this.state.interactionCollection,mode)},row};});
        return {policy:clone(policy),points,segments:rowSegments(points.map(point=>finite(point.value)?point:null))};
      })}))
    }));
    const selectedSchedule=this.#schedulePositions();
    const scheduleSeries=policies.map(policy=>{
      const points=selectedSchedule.map(position=>{const row=this.#replayRow(position.contextId,position.threatId,policy.id,position.scale);return {horizon:position.frames,value:row?.efficiency??null,contextId:position.contextId,originalExperimentId:position.originalExperimentId,state:row?'source-member-mean':'missing-support',sourceKey:locator(position.contextId,position.threatId,policy.id,position.scale),row};});
      return {policy:clone(policy),points,segments:rowSegments(points.map(point=>finite(point.value)?point:null))};
    });
    const allValues=main.flatMap(group=>group.panels.flatMap(panel=>panel.series.flatMap(series=>series.points.map(point=>point.value)))).filter(finite);
    const scheduleValues=scheduleSeries.flatMap(series=>series.points.map(point=>point.value)).filter(finite);
    const held=Object.fromEntries(Object.keys(positions[0].held).map(key=>[key,positions.every(position=>position.held[key]===positions[0].held[key])?positions[0].held[key]:'Selected strata (descriptive mean)']));
    const selectedIds=new Set(contexts.map(context=>context.id)),members=this.replayRows.filter(row=>selectedIds.has(row.context)&&row.role==='policy');
    return {
      position:{key:this.state.mainPosition,held,contexts:positions.length===1?Object.fromEntries(Object.entries(positions[0].contexts).map(([replay,context])=>[replay,context.id])):Object.fromEntries(contexts.map(context=>[context.id,context.id])),scales:[...selectedScales]},
      policies:clone(policies),threats:clone(threats),main,displayMain:this.#interactionMeans(main,policies,threats,selectedScales),
      mainDomain:[0,Math.max(40,Math.ceil(Math.max(0,...allValues)/10)*10)],
      schedule:{threatId:this.state.scheduleThreatId,threatName:c.display.threats[this.state.scheduleThreatId]??this.state.scheduleThreatId,replayType:this.state.scheduleReplayType,scale:Number(this.state.scheduleScale),held:clone(this.#scheduleGroups().find(group=>group.key===this.state.scheduleGroup)?.held??{}),positions:selectedSchedule,series:scheduleSeries,domain:[0,Math.max(40,Math.ceil(Math.max(0,...scheduleValues)/10)*10)]},
      coverage:{collectionId:this.state.interactionCollection,selectedContexts:contexts.length,totalContexts:c.contexts.length,originalPolicyMembers:members.length,finitePolicyMembers:members.filter(row=>finite(row.efficiency)).length,expectedCells:main.reduce((count,group)=>count+group.panels.reduce((count,panel)=>count+panel.series.reduce((count,series)=>count+series.points.length,0),0),0),availableCells:main.reduce((count,group)=>count+group.panels.reduce((count,panel)=>count+panel.series.reduce((count,series)=>count+series.points.filter(point=>finite(point.value)).length,0),0),0),grain:c.grain,memberSemantics:c.comparison?.member_semantics},
      source:{collectionId:this.state.interactionCollection,sourceId:c.source_id,label:c.label,sha256:c.source_sha256,metricLabel:c.metric_label??c.metric_semantics,recordedAt:c.source_recorded_at,supportAuthority:c.support_authority,sourceFacts:clone(c.source_facts??{}),pipeline:clone(c.pipeline??null),profileKey:{kind:'pipeline-profile',collectionId:this.state.interactionCollection},grain:c.grain,claimBoundary:'One source family only. Recorded descriptive ratios; not an executed-binding or causal capacity effect. Increasing horizons are schedule positions, not independent same-horizon replications.'},
      supportMode:mode,supportLabel:SUPPORT_MODES.find(option=>option.value===mode)?.label,
      notes:['One source family at a time; overlapping Hybrid and LOW evidence is never pooled.',supportMethod(mode),'Configured multiplier does not prove executed buffer binding. Oracle/reference observations are not imputed when absent and may have distinct histories.','The lower chart connects increasing-horizon schedule positions; source summaries never become temporal Learning bins. No replicate uncertainty or pooled trial estimate is shown.'],
    };
  }

  #interactionMeans(main,policies,threats,scales){
    if(main.length===1&&threats.length===1)return main;
    const contextIds=main.map(group=>group.contextId);
    const series=policies.map(policy=>{
      const points=scales.map(scale=>{
        const groups=threats.map(threat=>contextIds.map(contextId=>this.#replayRow(contextId,threat.id,policy.id,scale)));
        const mode=this.state.interactionSupportMode,reduction=reduceSupport(groups.map(rows=>rows.map(row=>row?.efficiency)),mode),value=reduction.value;
        return {scale,value,state:value===null?'incomplete-mean-support':mode==='available-contexts'?'available-contexts-descriptive':'descriptive-mean',support:{available:groups.flat().filter(row=>finite(row?.efficiency)).length,expected:groups.flat().length,usedThreats:reduction.usedThreats,selectedThreats:reduction.selectedThreats,complete:reduction.complete,mode,perThreat:this.#supportCoverage(groups,contextIds,threats.map(threat=>threat.id),policy.id,scale,this.state.interactionCollection,mode)},sourceKey:{kind:'replay-mean',collectionId:this.state.interactionCollection,contextIds:[...contextIds],threatIds:threats.map(threat=>threat.id),policyId:policy.id,scale,supportMode:mode}};
      });
      return {policy:clone(policy),points,segments:rowSegments(points.map(point=>finite(point.value)?point:null))};
    });
    return [{replayType:main.length>1?'Selected context-stratum mean':main[0]?.replayType??'No selected replay',contextIds,held:clone(main[0]?.held??{}),scales:[...scales],panels:[{threat:{id:threats.length>1?ALL_LEARNING:threats[0]?.id,name:threats.length>1?`Mean across ${threats.length} threats`:threats[0]?.name},series}],aggregation:{method:supportMethod(this.state.interactionSupportMode),threats:threats.length,contexts:contextIds.length}}];
  }
  #schedulePositions() {
    const group = this.#scheduleGroups().find(item => item.key === this.state.scheduleGroup && item.replayType === this.state.scheduleReplayType);
    if (!group) return [];
    return group.contexts.map(context => ({
      contextId: context.id, frames: Number(context.held.frames), replayType: context.held.cap_type, scale: Number(this.state.scheduleScale),
      originalExperimentId: this.replayRows.find(row => row.context === context.id && row.role === 'policy')?.original_experiment_id ?? context.held.experiment ?? null,
      threatId: this.state.scheduleThreatId,
    })).filter(position => Number.isFinite(position.frames)).sort((a, b) => a.frames - b.frames || byNumber(a.contextId, b.contextId));
  }

  #replayEvidence(request){
    const collectionId=request.collectionId??this.state.interactionCollection,c=this.sourceModel.bundle.collections[collectionId];
    if(!this.#replayFamilies().some(family=>family.id===collectionId))return sourceUnavailable('Unknown replay source family.');
    if(request.source_sha256&&request.source_sha256!==c.source_sha256)return sourceUnavailable('Endpoint source hash differs from the pinned inspector locator.');
    const mode=request.supportMode??'complete';if(!SUPPORT_MODES.some(option=>option.value===mode))return sourceUnavailable('Unknown support-mode locator.');
    if(c.pipeline?.loaded===false)return {status:'unloaded',synthetic:false,reason:'Original numerical shard has not been loaded; its rows are not classified as absent.',collection:collectionId};
    if(c.pipeline?.eligible===false)return sourceUnavailable('Pipeline is quality/lineage inspection only; no normalized numerical results admitted.');
    const error=this.#validateReplay(collectionId);if(error)return sourceUnavailable(error);
    const policies=this.#policyMetadata(c).filter(policy=>policy.role!=='reference').map(policy=>policy.id);
    const identity={id:c.source_id,sha256:c.source_sha256,path:c.source_path,recordedAt:c.source_recorded_at};
    if(request.kind==='replay-row'){
      const context=c.contexts.find(context=>context.id===request.contextId);
      if(!context||!c.expected_threats.includes(request.threatId)||!policies.includes(request.policyId)||!(context.scales??[]).includes(Number(request.scale)))return sourceUnavailable('Invalid family-bound replay cell locator.');
      const rows=(this.sourceModel._rows[collectionId]??[]).filter(row=>row.context===context.id&&row.role==='policy'&&canonical(row.threat)===canonical(request.threatId)&&canonical(row.policy)===canonical(request.policyId)&&row.scale===Number(request.scale)&&(request.runPosition===undefined||request.runPosition===ALL_LEARNING||String(row.experiment)===String(request.runPosition)));
      if(!rows.length)return sourceUnavailable('No original member at this family/context/threat/policy/scale.');
      const evidence=rows.map(row=>{const digest=row.source_sha256??c.source_sha256,locator=row.source_locator??`sha256:${digest}:csv-record:${row.record}`,reference=(this.sourceModel._rows[collectionId]??[]).find(ref=>row.reference_locator?ref.source_locator===row.reference_locator:row.reference_record!==null&&row.reference_record!==undefined&&ref.record===row.reference_record);return {...clone(row),source_locator:locator,source_sha256:digest,reference_locator:row.reference_locator??(row.reference_record!==null&&row.reference_record!==undefined?`sha256:${digest}:csv-record:${row.reference_record}`:null),oracle:reference?clone(reference):null};});
      const value=completeMean(rows.map(row=>row.efficiency));
      return {synthetic:false,derived:rows.length>1,source:identity,collection:collectionId,supportMode:mode,context:{id:context.id,held:clone(context.held),originalExperimentId:rows.length===1?rows[0].original_experiment_id:null},row:rows.length===1?clone(rows[0]):{efficiency:value},metric:value,unit:c.metric_label??c.metric_semantics,method:'Strict equal-weight original-member efficiency mean within one context/threat/policy/scale; complete member metrics required.',member_count:rows.length,finite_members:rows.filter(row=>finite(row.efficiency)).length,members:evidence,grain:c.grain,member_semantics:c.comparison?.member_semantics};
    }
    if(request.kind!=='replay-mean')return sourceUnavailable('Unknown replay source locator.');
    const unique=values=>Array.isArray(values)&&values.length>0&&new Set(values).size===values.length;
    if(!unique(request.contextIds)||!unique(request.threatIds)||!request.contextIds.every(id=>c.contexts.some(context=>context.id===id))||!request.threatIds.every(id=>c.expected_threats.includes(id))||!policies.includes(request.policyId)||!finite(Number(request.scale)))return sourceUnavailable('Invalid family-bound replay mean membership.');
    const members=request.threatIds.flatMap(threatId=>request.contextIds.map(contextId=>this.#replayEvidence({kind:'replay-row',collectionId,contextId,threatId,policyId:request.policyId,scale:request.scale,supportMode:mode,runPosition:request.runPosition,source_sha256:request.source_sha256})));
    const values=members.map(member=>member.row?.efficiency??null),groups=request.threatIds.map((_,index)=>values.slice(index*request.contextIds.length,(index+1)*request.contextIds.length)),reduction=reduceSupport(groups,mode),value=reduction.value;
    const rawGroups=request.threatIds.map(threatId=>request.contextIds.map(contextId=>this.#replayRow(contextId,threatId,request.policyId,Number(request.scale),collectionId,request.runPosition)));
    const coverage=this.#supportCoverage(rawGroups,request.contextIds,request.threatIds,request.policyId,Number(request.scale),collectionId,mode,request.runPosition);
    return {synthetic:false,derived:true,collection:collectionId,source:identity,supportMode:mode,method:supportMethod(mode),selection:clone({...request,collectionId,supportMode:mode}),expected:members.length,available:members.filter(member=>member.status!=='unavailable').length,metric_support:{efficiency:{value,available:values.filter(finite).length,expected:values.length,complete:reduction.complete}},coverage:{perThreat:coverage,usedThreats:reduction.usedThreats,selectedThreats:reduction.selectedThreats,exclusions:coverage.flatMap(threat=>threat.exclusions)},weights:{threat:mode==='complete'?1/request.threatIds.length:reduction.usedThreats?1/reduction.usedThreats:null,context:mode==='complete'?1/request.contextIds.length:null,contextsByThreat:coverage.map(threat=>({threatId:threat.threatId,weight:mode==='complete'?1/request.contextIds.length:threat.usedContexts?1/threat.usedContexts:null})),original_members:'Strict equal weights within each cell; incomplete cells stay unavailable in both modes.'},missing:mode==='complete'?'Missing required member metrics or selected strata leave the entire mean unavailable.':'Unavailable strict cells and unsupported threats are excluded with explicit denominators; empty support remains unavailable.',boundary:'One family only; descriptive context/schedule mean, never independent trials, a pooled trajectory or a causal effect. Available-mode populations may differ across scales.',members};
  }
  source(key) { return previewEvidence(this._source(key)); }
  _source(key) {
    let request = key;
    if (typeof request === 'string') {
      try { request = JSON.parse(request); } catch { return sourceUnavailable('Invalid source locator.'); }
    }
    if (!request || typeof request !== 'object') return sourceUnavailable('Invalid source locator.');
    if(request.kind==='replay-model-summary'){const original=this.replaySummarySources?.get(request.id);return original?this._source(original):sourceUnavailable('This chart selection has changed; inspect the current chart point.');}
    if(request.kind==='replay-presentation-mean')return resolveReplayPresentationSource(request,key=>this._source(key));
    if(request.kind==='replay-selected-families')return {synthetic:false,selectedFamilies:request.collectionIds.map(collectionId=>this._source({kind:'pipeline-profile',collectionId})),method:'Original selected prepared source families; no source identities are rewritten.'};
    if(request.kind==='temporal-block-mean')return this.#blockMeanEvidence(request);
    if(request.kind?.startsWith('q07-')){
      const temporalId=request.temporalPipelineId??'q07';
      if(temporalId!==this.activeTemporalId){const payload=this.temporalCache.get(temporalId);if(!payload)return {status:'unloaded',synthetic:false,reason:'Pinned temporal source has not been loaded.',temporalPipelineId:temporalId};const resolver=new ScientificModel(this.sourceModel,payload);resolver.activeTemporalId=temporalId;resolver.temporalCache=new Map(this.temporalCache);return resolver._source({...request,temporalPipelineId:temporalId});}
    }
    if(request.kind==='pipeline-profile'||request.kind==='pipeline-record'){
      const catalog=this.sourceModel.bundle.pipelines??[],descriptors=Array.isArray(catalog)?catalog:Object.values(catalog);
      const descriptor=request.pipelineId?descriptors.find(p=>p.id===request.pipelineId):descriptors.find(p=>p.collectionId===request.collectionId);
      const collectionId=request.collectionId??descriptor?.collectionId,c=this.sourceModel.bundle.collections[collectionId];
      if(request.collectionId&&!c)return sourceUnavailable('Unknown immutable pipeline collection.');
      if(!c&&!descriptor)return sourceUnavailable('Unknown pipeline descriptor.');
      if(request.source_sha256&&request.source_sha256!==(c?.source_sha256??descriptor?.source_sha256))return sourceUnavailable('Pipeline source hash differs from the pinned inspector locator.');
      const records=c?c._raw_records??this.sourceModel._raw_records?.[collectionId]??[]:[];
      const source={id:c?.source_id??descriptor?.id,sha256:c?.source_sha256??descriptor?.source_sha256,path:c?.source_path??descriptor?.source_path};
      if(request.kind==='pipeline-record'){
        if(!Number.isSafeInteger(request.record)||request.record<1)return sourceUnavailable('Original record ID must be a positive one-based integer.');
        if(c?.pipeline?.loaded===false)return {status:'unloaded',synthetic:false,source,reason:'Original record shard is not loaded; no absence is inferred.'};
        const original=records.find(row=>row.record===request.record);
        return original?{synthetic:false,collection:collectionId,source,record:clone(original),profile:clone(c?.pipeline??descriptor??null),boundary:'Original fields and issues only; a raw record is not a validated normalized observation.'}:sourceUnavailable('No original record at this exact pipeline/source-record locator.');
      }
      return {synthetic:false,collection:collectionId??null,source,pipeline:clone(c?.pipeline??null),descriptor:clone(descriptor??null),loaded:Boolean(c)&&c.pipeline?.loaded!==false,quality:clone(c?.pipeline?.quality??descriptor?.quality??null),original_records:!c||c.pipeline?.loaded===false?null:records.length||c.members?.length||0,raw_record_inspection_available:records.length>0,record_states:records.reduce((states,row)=>{const state=row.analysis_state??'unknown';states[state]=(states[state]??0)+1;return states;},{}),aliases:records.filter(row=>row.alias_of!==null&&row.alias_of!==undefined).map(row=>({record:row.record,alias_of:row.alias_of})),boundary:'Quality, profile and lineage inspection. Aliases/derived aggregates do not add independent observations; profiling does not establish scientific acceptance.'};
    }
    if(request.kind==='replay-row'||request.kind==='replay-mean')return this.#replayEvidence(request);
    if(request.kind?.startsWith('q07-')&&request.metric!==undefined&&!this.#learningMetrics().some(metric=>metric.id===request.metric))return sourceUnavailable('Unknown or unsupported temporal metric.');
    if(request.kind==='q07-mean'||request.kind==='replay-mean'){
      const unique=values=>Array.isArray(values)&&values.length>0&&new Set(values).size===values.length;
      const q07=request.kind==='q07-mean';
      const threats=q07?this.windowPayload?.threats?.map(t=>t.id):this.replayCollection?.expected_threats;
      const policies=q07?this.windowPayload?.policies?.filter(p=>p.role!=='reference').map(p=>p.id):this.#policyMetadata().filter(p=>p.role!=='reference').map(p=>p.id);
      const policyIds=q07?request.policyIds:[request.policyId];
      if(!unique(request.threatIds)||!request.threatIds.every(id=>threats?.includes(id))||!unique(policyIds)||!policyIds.every(id=>policies?.includes(id)))return sourceUnavailable('Invalid mean membership.');
      if(q07&&(this.q07Error||!this.#q07Bins().some(b=>b.id===request.window)||!this.q07Rows.some(r=>String(r.block)===String(request.block))))return sourceUnavailable('Invalid Q07 mean locator.');
      if(!q07&&(!unique(request.contextIds)||!request.contextIds.every(id=>this.replayCollection.contexts.some(c=>c.id===id&&(c.scales??[]).includes(Number(request.scale))))))return sourceUnavailable('Invalid replay mean locator.');
      const members=request.threatIds.flatMap(threatId=>q07?policyIds.map(policyId=>this._source({kind:'q07-window',threatId,policyId,block:request.block,window:request.window,...(request.temporalPipelineId?{temporalPipelineId:request.temporalPipelineId}:{}),...(request.metric?{metric:request.metric}:{})})):request.contextIds.map(contextId=>this._source({kind:'replay-row',threatId,policyId:request.policyId,contextId,scale:request.scale})));
      const fields=q07?['reward_mean','zero_pct','structural_only_pct','unavailability_only_pct','joint_zero_pct','other_zero_pct','selected_available_pct','global_availability_pct']:['efficiency'];
      const stratumSize=q07?policyIds.length:request.contextIds.length;
      const metric_support=Object.fromEntries(fields.map(field=>{
        const values=members.map(member=>member.row?.[field]??null);
        const strata=request.threatIds.map((_,i)=>completeMean(values.slice(i*stratumSize,(i+1)*stratumSize)));
        return [field,{value:completeMean(strata),available:values.filter(finite).length,expected:values.length,complete:values.length>0&&values.every(finite)}];
      }));
      return {synthetic:false,derived:true,method:MEAN_METHOD,selection:clone(request),expected:members.length,available:members.filter(m=>m.status!=='unavailable').length,availability_unit:'Original source rows present; metric-specific availability and derived values are listed separately.',metric_support,weights:q07?{threat:1/request.threatIds.length,policy:1/policyIds.length}:{threat:1/request.threatIds.length,context:1/request.contextIds.length},missing:'No complete mean is plotted if any required metric is unavailable; inspect original members below.',boundary:'A descriptive average of observations, not a pooled trajectory, causal effect, independent replicate estimate or service-equity measure.',members};
    }
    if (request.kind === 'q07-window') {
      if (this.q07Error) return sourceUnavailable(this.q07Error);
      const requestedThreat=request.threatId??this.state.threatId;
      const row = this.q07Rows.find(r => String(r.block) === String(request.block) && r.window === request.window && this.q07ThreatIds.get(canonical(r.threat)) === requestedThreat && this.q07PolicyIds.get(canonical(r.model)) === request.policyId);
      const referenceIds=new Set(this.windowPayload.policies.filter(p=>p.role==='reference').map(p=>p.id));
      const referenceRows=row?this.q07Rows.filter(r=>String(r.block)===String(row.block)&&r.window===row.window&&r.threat===row.threat&&referenceIds.has(r.model)):[];
      return row ? { synthetic: false, source: clone(this.windowPayload.source), context: clone(this.windowPayload.context), row: clone(row),selected_metric:clone(this.#learningMetrics().find(metric=>metric.id===(request.metric??'reward_mean'))),metric_value:row[request.metric??'reward_mean'], reference_rows:clone(referenceRows), reference_boundary:'Same source threat/block/window reference rows, retained for inspection, not proof of identical reactive histories.', locator: { sourceRow: row.source_row, runId: row.run_id, block: row.block, window: row.window } } : sourceUnavailable('No matching original Q-07 row.');
    }
    if (request.kind === 'summary') return { synthetic: false, status: 'source-backed', q07: clone(this.windowPayload?.source ?? null), replayTen: clone(this.replayCollection ? { sourceId: this.replayCollection.source_id, sha256: this.replayCollection.source_sha256, path: this.replayCollection.source_path, recordedAt: this.replayCollection.source_recorded_at } : null) };
    return sourceUnavailable('Unknown source locator.');
  }

  export() {
    const data = this.viewModel();
    return previewEvidence({ schema: 'rcc-scientific-view-export-v1', synthetic: false, view: this.state.view, state: clone(this.state), data: clone(data),derivedSources:[...(this.replaySummarySources??new Map())] });
  }

  viewModel(view = this.state.view) {
    if (view === 'learning') return this.learning();
    if (view === 'interactions') {
      const raw=this.interactions(),grouped=this.state.replayGrouping==='grouped',data={...aggregateReplayComparisons(summarizeReplayComparisons(raw),{grouped}),schedules:selectedReplaySchedules(raw,{grouped})};
      const pin=JSON.stringify([this.state,this.interactionSelection,this.experimentFilter?.applied]);
      if(pin!==this.replaySummaryPin){this.replaySummaryPin=pin;this.replaySummaryEpoch=(this.replaySummaryEpoch??0)+1;}
      this.replaySummarySources=new Map();return compactReplaySources(data,this.replaySummarySources,String(this.replaySummaryEpoch));
    }
    return { error: 'Unknown scientific view.' };
  }
}
