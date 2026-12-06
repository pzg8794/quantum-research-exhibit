import {modelPresentation} from './model-presentation.mjs';
import {serviceEquityViewModel} from './service-equity-analysis.mjs';
import {catalogEquityViewModel} from './catalog-equity-analysis.mjs';
import {aggregateReplayComparisons,summarizeReplayComparisons,selectedReplaySchedules,resolveReplayPresentationSource,compactReplaySources} from './replay-presentation.mjs';
// Private calculation/render ports over authenticated prepared endpoints only.
// No collection, preparation, source repair, storage or physical-service inference.
const clone=value=>structuredClone(value);
const mean=rows=>rows.length?rows.reduce((sum,row)=>sum+row,0)/rows.length:null;
const finite=Number.isFinite;
const fmt=value=>finite(value)?new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(value):'Unavailable';
const unique=values=>[...new Set(values)];
const fail=message=>{throw new Error('Quantum fairness: '+message);};
const sameNumber=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-10+Math.abs(b)*1e-12;


export class QuantumFairnessCalculator {
  constructor(payload,{metadata,records=[]}={}){
    this.family='quantum-routing';this.state={screen:'access',comparison:'catalogs',catalog:'all',classes:'all'};
    this.draft={comparison:'catalogs',catalog:'all',classes:'all'};this.pending=false;this.sources=new Map();
    this.payload=clone(payload);this.validate();
    if(metadata){
      if(metadata.family!==this.family||metadata.datasetId!==payload.dataset.id||metadata.revision!==payload.dataset.revision)fail('prepared metadata/payload identity or family mismatch.');
      const membership=metadata.projections?.[metadata.viewBindings?.fairness]?.recordIds??[],ids=new Set(membership);
      if(membership.length!==payload.observations.length||ids.size!==membership.length||payload.observations.some(row=>!ids.has(row.recordId)))fail('projection membership differs from prepared records.');
    }
    this.observationIndex=new Map(this.payload.observations.map(row=>[row.recordId,row]));
    this.recordIndex=new Map(records.map(record=>[record.id,record]));
    for(const row of this.payload.observations)if(row.canonicalOutcomeRef){const ref=row.canonicalOutcomeRef;if(ref.recordId!==row.recordId||ref.pointer!=='/outcome'||!/^[a-f0-9]{64}$/.test(ref.sha256??'')||!this.recordIndex.has(ref.recordId))fail('canonical outcome reference is outside the bound immutable records.');}
    this.displayIds=new Set(this.observationIndex.keys());this.comparisonIds=new Set(this.displayIds);
    this.catalogs=this.payload.conditions;this.classes=this.payload.policies.map(p=>modelPresentation(p,{roster:this.payload.policies}));
    this.comparison=this.payload.comparison;this.reference=this.catalogs.find(c=>c.id===this.comparison.referenceConditionId)??null;
  }
  validate(){
    const p=this.payload;
    if(p?.schema!=='quantum-routing-fairness-v1'||p.kind!=='quantum-fairness'||p.domain!=='MODEL_ROUTING_FAIRNESS'||p.family!==this.family)fail('declared schema/family is required.');
    for(const key of ['policies','threats','conditions','observations','artifactCatalog'])if(!Array.isArray(p[key]))fail(key+' must be a prepared array.');
    for(const key of ['policies','threats','conditions','observations'])if(!p[key].length||unique(p[key].map(x=>x.id)).length!==p[key].length)fail(key+' identities must be nonempty and unique.');
    if(unique(p.observations.map(x=>x.recordId)).length!==p.observations.length)fail('duplicate prepared record membership.');
    const conditions=new Map(p.conditions.map(c=>[c.id,c])),policies=new Set(p.policies.map(x=>x.id)),threats=new Set(p.threats.map(x=>x.id));
    if(!p.dataset?.id||!p.dataset?.revision||!p.dataset?.preparedAt)fail('prepared dataset identity/clocks missing.');
    const artifacts=new Map(p.artifactCatalog.map(e=>[e.id,e]));
    if(artifacts.size!==p.artifactCatalog.length||p.artifactCatalog.some(e=>!e.id||!e.role||!e.sourceId||!e.sourceSha256||!e.sha256))fail('artifact evidence identities missing.');
    for(const c of p.conditions)if(!c.label||!finite(c.order)||!Array.isArray(c.policyIds)||!Array.isArray(c.threatIds)||!Array.isArray(c.schedule)||!c.schedule.length||unique(c.schedule.map(s=>s.id)).length!==c.schedule.length)fail('source condition schedule/roster missing.');
    if(!p.metricContracts||!p.presentation||!p.comparison||!Array.isArray(p.comparison.policyIds)||!p.comparison.policyIds.length||unique(p.comparison.policyIds).length!==p.comparison.policyIds.length||p.comparison.policyIds.some(id=>!policies.has(id)))fail('metric/presentation/comparison contract missing.');
    for(const id of ['positivePayoffRate','meanReward','meanPayoffPerFrame','policyGap'])if(!p.metricContracts[id]?.label||!p.metricContracts[id]?.unit||!p.metricContracts[id]?.definition)fail('missing metric descriptor '+id);
    const identities=new Set();
    for(const row of p.observations){
      const c=conditions.get(row.conditionId),identity=JSON.stringify([row.sourceId,row.sourceSha256,row.experimentId,row.threatId,row.policyId]);
      if(!row.recordId||!c||c.sourceId!==row.sourceId||c.sourceSha256!==row.sourceSha256||!policies.has(row.policyId)||!threats.has(row.threatId)||!c.policyIds.includes(row.policyId)||!c.threatIds.includes(row.threatId)||identities.has(identity))fail('invalid atomic source membership.');
      identities.add(identity);
      if(!finite(row.reward)||!finite(row.horizon)||row.horizon<=0||![0,1].includes(row.success)||row.positivePayoff!==(row.reward>0)||!sameNumber(row.payoffPerFrame,row.reward/row.horizon))fail('invalid prepared endpoint metric.');
      if(!row.canonicalOutcomeRef&&(!row.canonicalOutcome||typeof row.canonicalOutcome!=='object'))fail('canonical outcome or immutable record reference missing.');
      const directEvidence=new Set((row.sourceRefs??[]).map(ref=>ref.id));
      if(!Array.isArray(row.sourceRefs)||!row.sourceRefs.length||row.sourceRefs.some(ref=>!ref.id||!/^[a-f0-9]{64}$/.test(ref.sha256??''))||!Array.isArray(row.evidenceIds)||!row.evidenceIds.length||row.evidenceIds.some(id=>!artifacts.has(id)&&!directEvidence.has(id))||!c.schedule.some(s=>s.id===row.scheduleId&&s.experimentId===row.experimentId&&s.horizon===row.horizon))fail('endpoint evidence/schedule missing.');
    }
  }
  setPreparedSelection(displayRecordIds,comparisonRecordIds){
    for(const id of [...displayRecordIds,...comparisonRecordIds])if(!this.observationIndex.has(id))fail('selection is outside the bound projection.');
    this.displayIds=new Set(displayRecordIds);this.comparisonIds=new Set(comparisonRecordIds);
    const conditions=unique(this.rows(true).map(r=>r.conditionId));this.state.catalog=conditions.length===1?conditions[0]:'all';this.draft.catalog=this.state.catalog;
  }
  rows(comparison=false){return [...(comparison?this.comparisonIds:this.displayIds)].map(id=>this.observationIndex.get(id));}
  setState(key,value){
    const valid={screen:['access','tradeoffs','evidence'],comparison:['catalogs','foundations'],catalog:['all',...this.catalogs.map(c=>c.id),...(this.catalogGroupIds??[])],classes:['all',...this.classes.map(c=>c.id)]};
    if(!valid[key]?.includes(value))return false;this.state[key]=value;if(Object.hasOwn(this.draft,key))this.draft[key]=value;this.pending=Object.keys(this.draft).some(k=>this.draft[k]!==this.state[k]);return true;
  }
  setDraft(key,value){const before={...this.state},draft={...this.draft};if(!this.setState(key,value))return false;this.state=before;this.draft={...draft,[key]:value};this.pending=Object.keys(this.draft).some(k=>this.draft[k]!==this.state[k]);return true;}
  applyDraft(){const pending=this.pending;for(const [key,value] of Object.entries(this.draft))this.setState(key,value);this.pending=false;return pending;}
  metric(id){return this.payload.metricContracts[id];}
  formatMetric(id,value){const descriptor=this.metric(id);return finite(value)?fmt(value)+(descriptor?.numberFormat==='percent'?'%':''):'Unavailable';}
  stats(rows){return {count:rows.length,positive:rows.filter(r=>r.positivePayoff).length,nonpositive:rows.filter(r=>!r.positivePayoff).length,rate:rows.length?100*rows.filter(r=>r.positivePayoff).length/rows.length:null,meanReward:mean(rows.map(r=>r.reward)),meanPayoffPerFrame:mean(rows.map(r=>r.payoffPerFrame))};}
  comparisonStats(rows){
    const ids=this.comparison.policyIds,groups=ids.map(id=>({id,...this.stats(rows.filter(r=>r.policyId===id))})),supported=groups.filter(g=>g.count>0),cells=new Map();
    for(const row of rows){const key=JSON.stringify([row.sourceId,row.sourceSha256,row.threatId,row.experimentId,row.horizon]),policies=cells.get(key)??new Set();policies.add(row.policyId);cells.set(key,policies);}
    const completeCells=[...cells.values()].filter(policies=>ids.every(id=>policies.has(id))).length,complete=cells.size>0&&completeCells===cells.size&&supported.length===ids.length;
    const eligible=rows.filter(row=>ids.includes(row.policyId));
    return {...this.stats(eligible),groups,supported:supported.length,expected:ids.length,completeCells,expectedCells:cells.size,minimum:complete?Math.min(...groups.map(g=>g.meanPayoffPerFrame)):null,gap:complete&&groups.length>=2?Math.max(...groups.map(g=>g.meanPayoffPerFrame))-Math.min(...groups.map(g=>g.meanPayoffPerFrame)):null,reason:!complete?`Incomplete declared policy support within original objects (${completeCells}/${cells.size} complete source/threat/experiment/horizon cells).`:groups.length<2?'At least two comparison policies are required.':null};
  }
  conditionLabel(condition){
    const d=condition.dimensions,parts=[];
    if(d.allocator!==undefined&&d.allocator!==null)parts.push(String(d.allocator));
    if(d.replay!==undefined&&d.replay!==null)parts.push(String(d.replay));
    if(d.capacity!==undefined&&d.capacity!==null)parts.push('×'+d.capacity);
    return parts.join(' · ')||'Condition '+(this.payload.conditions.findIndex(c=>c.id===condition.id)+1);
  }
  conditionDescription(condition){
    const d=condition.dimensions,parts=[];
    for(const [key,label]of [['allocator','Allocator'],['replay','Replay'],['capacity','Multiplier'],['environment','Recorded environment'],['tier','Tier']])if(d[key]!==undefined&&d[key]!==null)parts.push(label+' '+(key==='capacity'?'×':'')+d[key]);
    const context=condition.sourceContext??{},config=context.recovered_config??{};
    if(typeof context.family==='string')parts.push('Source family '+context.family);
    if(d.environment==null&&typeof config.env_id==='string')parts.push('Recorded configuration environment '+JSON.stringify(config.env_id));
    return parts.join(' · ')||this.conditionLabel(condition);
  }
  sourceFor(id,rows,extra={}){const evidence=new Set(rows.flatMap(r=>r.evidenceIds));this.sources.set(id,{domain:this.payload.domain,family:this.family,condition:extra.condition??null,metricContracts:this.payload.metricContracts,observationIds:rows.map(r=>r.id),observations:rows,artifactCatalog:this.payload.artifactCatalog.filter(e=>evidence.has(e.id)),...extra});return id;}
  evidenceRow(row){return row.canonicalOutcomeRef?{...row,canonicalOutcome:this.recordIndex.get(row.canonicalOutcomeRef.recordId).outcome}:row;}
  source(id){if(!this.sources.has(id))throw new Error('Unknown quantum fairness evidence identity');const value=this.sources.get(id);return clone({...value,observations:value.observations.map(row=>this.evidenceRow(row))});}
  selectedConditions(){const ids=new Set(this.rows(true).map(r=>r.conditionId));return this.catalogs.filter(c=>ids.has(c.id)).sort((a,b)=>a.order-b.order);}
  focusCondition(){return this.selectedConditions().find(c=>c.id===this.state.catalog)??this.selectedConditions()[0];}
  payoffDomain(values){const valid=values.filter(finite);const low=Math.min(0,...valid),high=Math.max(0,...valid);return high>low?[low,high]:[0,1];}
  displayPresentation(){return {...this.payload.presentation,focus:{...this.payload.presentation.focus,title:'Recorded cumulative payoff by policy and threat',positiveLabel:'Positive payoff contribution',nonpositiveLabel:'Negative payoff contribution'},timeline:{...this.payload.presentation.timeline,title:'Mean recorded cumulative payoff by original horizon',yLabel:'Mean cumulative payoff (recorded units)'},catalog:{...this.payload.presentation.catalog,title:'Recorded payoff by source condition and threat'}};}
  cell(id,label,rows,extra={}){const s=this.stats(rows),positive=s.count?rows.reduce((sum,row)=>sum+Math.max(0,row.reward),0)/s.count:null,negative=s.count?rows.reduce((sum,row)=>sum+Math.min(0,row.reward),0)/s.count:null;return {id,label,denominator:s.count,payoffSegments:[{id:'positiveReward',label:'Positive payoff contribution',value:positive},{id:'negativeReward',label:'Negative payoff contribution',value:negative}],segments:[{id:'positivePayoff',label:this.payload.presentation.focus.positiveLabel,count:s.positive,percent:s.count?100*s.positive/s.count:null},{id:'nonpositivePayoff',label:this.payload.presentation.focus.nonpositiveLabel,count:s.nonpositive,percent:s.count?100*s.nonpositive/s.count:null}],metrics:{meanReward:s.meanReward,meanPayoffPerFrame:s.meanPayoffPerFrame},sourceId:this.sourceFor(id,rows,extra),evidenceIds:unique(rows.flatMap(r=>r.evidenceIds))};}
  serviceViewModel(){
    this.sources.clear();const p=this.payload,presentation=this.displayPresentation(),conditions=this.selectedConditions(),condition=this.focusCondition(),rows=this.rows(),comparisonRows=this.rows(true),focused=rows.filter(r=>r.conditionId===condition?.id);
    const focusRows=condition?condition.threatIds.flatMap(threat=>this.classes.filter(policy=>focused.some(r=>r.policyId===policy.id)).map(policy=>this.cell('focus:'+condition.id+':'+threat+':'+policy.id,(p.threats.find(t=>t.id===threat)?.label??threat)+' · '+policy.label,focused.filter(r=>r.threatId===threat&&r.policyId===policy.id),{condition,threat})).filter(cell=>cell.denominator)):[];
    const points=conditions.map(c=>{const cr=comparisonRows.filter(r=>r.conditionId===c.id),s=this.comparisonStats(cr);return {id:c.id,label:this.conditionLabel(c),x:s.meanPayoffPerFrame,y:s.minimum,gap:s.gap,shape:c.id===this.reference?.id?'square':'circle',support:s,sourceId:this.sourceFor('condition:'+c.id,cr,{condition:c,support:s}),description:this.conditionDescription(c)+' · '+this.metric('meanPayoffPerFrame').label+' '+fmt(s.meanPayoffPerFrame)+' · '+s.supported+'/'+s.expected+' comparison policies; gap '+fmt(s.gap)};});
    const bins=condition?[...condition.schedule].sort((a,b)=>a.order-b.order).flatMap(s=>{const rr=focused.filter(r=>r.scheduleId===s.id);return rr.length?[{...this.cell('schedule:'+condition.id+':'+s.id,s.experimentId,rr,{condition,schedule:s}),...s}]:[];}):[];
    return {family:this.family,presentation,metricContracts:p.metricContracts,meta:{scope:presentation.catalog.title,comparison:this.comparison.scope,preparedAt:p.dataset.preparedAt,sourceObservedAt:p.dataset.sourceObservedAt,classMetadata:this.classes,catalogMetadata:conditions.map(c=>({...c,label:this.conditionLabel(c),description:this.conditionDescription(c)}))},controls:{catalogs:conditions.map(c=>({...c,label:this.conditionLabel(c),description:this.conditionDescription(c)})),selected:this.state.catalog,draft:this.draft.catalog,pending:this.pending},focus:{label:condition?this.conditionLabel(condition):'No selected condition',title:presentation.focus.title,rows:focusRows,domain:this.payoffDomain(focusRows.flatMap(row=>row.payoffSegments.map(segment=>segment.value))),definitions:[this.metric('meanReward').definition,'Positive and negative contributions are signed sums divided by the recorded endpoint count; their sum is the mean cumulative payoff. Bar length uses one shared recorded-payoff scale, not a percentage.',...p.presentation.boundaries]},points,timeline:{available:bins.length>0,label:condition?this.conditionLabel(condition):'',bins,domain:this.payoffDomain(bins.flatMap(row=>row.payoffSegments.map(segment=>segment.value))),slotCount:bins.length,message:'No recorded endpoints match the selected schedule.'},boundaries:p.presentation.boundaries};
  }
  viewModel(){
    this.catalogAnalytics??=new QuantumEndpointScientific(this);
    return catalogEquityViewModel(this,this.catalogAnalytics,{replayGrouped:this.sourceSettings?.replayGrouping==='grouped'});
  }
  endpointCatalogViewModel(){
    this.sources.clear();const p=this.payload,presentation=this.displayPresentation(),conditions=this.selectedConditions(),comparisonRows=this.rows(true),displayRows=this.rows(),metrics=p.metricContracts,policyIds=new Set(displayRows.map(r=>r.policyId)),classes=this.classes.filter(c=>policyIds.has(c.id));
    const selectedThreats=new Set(comparisonRows.map(r=>r.threatId)),strata=p.threats.filter(t=>selectedThreats.has(t.id));
    const summaries=conditions.map(c=>({condition:c,rows:comparisonRows.filter(r=>r.conditionId===c.id)})).map(c=>({...c,stats:this.comparisonStats(c.rows)}));
    const focusColumns=[{key:'policy',label:'Policy'},{key:'meanPayoffPerFrame',label:metrics.meanPayoffPerFrame.label},{key:'meanReward',label:metrics.meanReward.label},{key:'positive',label:'Positive / recorded'},{key:'positivePayoffRate',label:metrics.positivePayoffRate.label}];
    const barDomain=this.payoffDomain(summaries.flatMap(({rows})=>strata.flatMap(threat=>classes.map(policy=>this.stats(rows.filter(row=>row.threatId===threat.id&&row.policyId===policy.id)).meanPayoffPerFrame))));
    const focusByCatalog=Object.fromEntries(summaries.map(({condition:c,rows,stats:s})=>{const display=displayRows.filter(r=>r.conditionId===c.id),ds=this.stats(display);return [c.id,{title:this.conditionLabel(c),totals:[{label:p.presentation.focus.totalLabel,value:fmt(ds.count)},{label:p.presentation.sourceConditionLabel,value:1},{label:metrics.meanReward.label,value:fmt(ds.meanReward)},{label:metrics.meanPayoffPerFrame.label,value:fmt(ds.meanPayoffPerFrame)}],columns:focusColumns.map(column=>column.label),rows:classes.map(policy=>{const v=this.stats(display.filter(r=>r.policyId===policy.id)),values={policy:policy.label,positive:v.positive+' / '+v.count,count:fmt(v.count),nonpositive:fmt(v.nonpositive),rate:this.formatMetric('positivePayoffRate',v.rate),positivePayoffRate:this.formatMetric('positivePayoffRate',v.rate),meanReward:this.formatMetric('meanReward',v.meanReward),meanPayoffPerFrame:this.formatMetric('meanPayoffPerFrame',v.meanPayoffPerFrame)};return {classId:policy.id,label:policy.label,cells:focusColumns.map(column=>values[column.key]??'Unavailable')};}),definitions:[metrics.meanReward.definition,metrics.positivePayoffRate.definition,metrics.meanPayoffPerFrame.definition,...p.presentation.boundaries],notes:[{title:metrics.policyGap.label+': '+fmt(s.gap),text:s.reason??metrics.policyGap.definition}],sourceId:this.sourceFor('condition:'+c.id,rows,{condition:c,support:s})}];}));
    const points=summaries.map(({condition:c,rows,stats:s})=>({id:c.id,label:this.conditionLabel(c),x:s.meanPayoffPerFrame,y:s.gap,shape:c.id===this.reference?.id?'square':'circle',sourceId:this.sourceFor('scatter:'+c.id,rows,{condition:c,support:s}),description:this.conditionDescription(c)+' · '+metrics.meanPayoffPerFrame.label+' '+fmt(s.meanPayoffPerFrame)+' · '+metrics.policyGap.label+' '+fmt(s.gap)+' · '+s.supported+'/'+s.expected+' comparison policies'}));
    const reference=summaries.find(s=>s.condition.id===this.reference?.id),signed=x=>finite(x)?(x>0?'+':'')+fmt(x):'Unavailable';
    const columns=p.presentation.catalog.columns;
    const outcomeRows=summaries.map(({condition:c,stats:s})=>({id:c.id,label:this.conditionLabel(c),cells:columns.map(col=>{const values={condition:this.conditionLabel(c),count:s.count,positive:s.positive,nonpositive:s.nonpositive,positivePayoffRate:s.rate,meanReward:s.meanReward,meanPayoffPerFrame:s.meanPayoffPerFrame,policyGap:s.gap},value=values[col.key];return typeof value==='string'?value:col.metric?this.formatMetric(col.metric,value):fmt(value);}),sourceId:'condition:'+c.id}));
    const artifactId=this.sourceFor('artifacts',comparisonRows,{artifacts:p.artifactCatalog,enrichments:p.enrichments??[],unavailableMetrics:p.unavailableMetrics});
    return {family:this.family,presentation,meta:{title:presentation.catalog.title,subtitle:this.comparison.scope,notice:'SOURCE-BOUND · DESCRIPTIVE',scope:presentation.catalog.title,sourceRecordedAt:p.dataset.sourceObservedAt,preparedAt:p.dataset.preparedAt,footer:p.presentation.boundaries.join(' '),evidenceBoundary:p.presentation.boundaries.join(' '),ariaLabel:presentation.catalog.title},controls:{catalogAllLabel:'All source conditions · separate rows',catalogs:conditions.map(c=>({...c,label:this.conditionLabel(c),description:this.conditionDescription(c)})),classes,groupLabel:p.presentation.groupLabel},access:{title:presentation.catalog.title,scope:this.comparison.scope,metricLabel:metrics.meanPayoffPerFrame.label+' ('+metrics.meanPayoffPerFrame.unit+') · shared zero-inclusive scale '+fmt(barDomain[0])+' to '+fmt(barDomain[1]),boundary:metrics.meanPayoffPerFrame.definition+' Grouped bars share one source-unit scale; positive-payoff rates remain in the focused ledger.',strata:strata.map(t=>({...t,description:p.presentation.stratumLabel})),defaultFocus:conditions[0]?.id,rows:summaries.map(({condition:c,rows})=>({id:c.id,label:this.conditionLabel(c),foundation:c.dimensions.tier??c.sourceContext?.family??p.presentation.sourceConditionLabel,description:this.conditionDescription(c),cells:strata.map(t=>{const rr=rows.filter(r=>r.threatId===t.id),s=this.comparisonStats(rr);return {stratumId:t.id,bars:classes.map(policy=>{const v=this.stats(rr.filter(r=>r.policyId===policy.id));return {classId:policy.id,label:policy.label,value:v.meanPayoffPerFrame,domain:barDomain,display:finite(v.meanPayoffPerFrame)?fmt(v.meanPayoffPerFrame):'Unavailable — no endpoints',ariaLabel:policy.label+': '+metrics.meanPayoffPerFrame.label+' '+fmt(v.meanPayoffPerFrame)+' '+metrics.meanPayoffPerFrame.unit+'; '+v.positive+' positive / '+v.count+' recorded endpoints',title:policy.label+': '+metrics.meanPayoffPerFrame.label+' '+fmt(v.meanPayoffPerFrame)+'; '+v.positive+' positive / '+v.count+' recorded endpoints',state:'No recorded endpoints'};}),gapText:metrics.policyGap.label+' '+fmt(s.gap),sourceId:this.sourceFor('stratum:'+c.id+':'+t.id,rr,{condition:c,threat:t,support:s})};})})),focusByCatalog},tradeoffs:{title:p.presentation.scatter.title,subtitle:this.comparison.scope,scope:metrics.meanPayoffPerFrame.definition,boundary:p.presentation.boundaries.join(' '),scatter:{title:p.presentation.scatter.title,description:metrics.policyGap.definition,xLabel:metrics.meanPayoffPerFrame.label+' ('+metrics.meanPayoffPerFrame.unit+')',yLabel:metrics.policyGap.label+' ('+metrics.policyGap.unit+')',xDomain:this.axis(points.map(x=>x.x)).domain,xTicks:this.axis(points.map(x=>x.x)).ticks,yDomain:this.axis(points.map(x=>x.y)).domain,yTicks:this.axis(points.map(x=>x.y)).ticks,reference:reference?{x:reference.stats.meanPayoffPerFrame,y:reference.stats.gap}:null,points},deltaTitle:reference?'Changes from '+this.conditionLabel(reference.condition):'Absolute descriptive metrics · no reference declared',deltaColumns:[p.presentation.sourceConditionLabel,(reference?'Δ ':'')+metrics.meanPayoffPerFrame.label,(reference?'Δ ':'')+metrics.policyGap.label],deltas:summaries.map(({condition:c,stats:s})=>({id:c.id,label:this.conditionLabel(c),cells:[this.conditionLabel(c),signed(finite(s.meanPayoffPerFrame)&&(!reference||finite(reference.stats.meanPayoffPerFrame))?s.meanPayoffPerFrame-(reference?.stats.meanPayoffPerFrame??0):null),signed(finite(s.gap)&&(!reference||finite(reference.stats.gap))?s.gap-(reference?.stats.gap??0):null)],sourceId:'condition:'+c.id})),outcomeColumns:columns.map(c=>c.label),outcomes:outcomeRows},diagnostics:{title:presentation.catalog.title,subtitle:'Source conditions remain separate',metricLabel:metrics.meanPayoffPerFrame.label,boundary:p.presentation.boundaries.join(' '),rows:summaries.map(({condition:c,stats:s})=>({id:c.id,label:this.conditionLabel(c),value:s.meanPayoffPerFrame,domain:barDomain,accessText:fmt(s.meanPayoffPerFrame),gapText:metrics.policyGap.label+' '+fmt(s.gap),classValues:classes.map(policy=>{const v=this.stats(displayRows.filter(r=>r.conditionId===c.id&&r.policyId===policy.id));return {classId:policy.id,display:fmt(v.meanPayoffPerFrame),value:v.meanPayoffPerFrame};}),sourceId:'condition:'+c.id})),columns:[p.presentation.sourceConditionLabel,...classes.map(c=>c.label)],tableRows:summaries.map(({condition:c})=>({id:c.id,label:this.conditionLabel(c),cells:[this.conditionLabel(c),...classes.map(policy=>{const s=this.stats(displayRows.filter(r=>r.conditionId===c.id&&r.policyId===policy.id));return finite(s.meanPayoffPerFrame)?fmt(s.meanPayoffPerFrame)+' ('+s.count+' endpoints)':'Unavailable';})],sourceId:'condition:'+c.id}))},evidence:{intro:'Canonical fairness artifacts and recorded endpoint evidence; descriptive metrics retain original source membership.',rqs:[{id:'Recorded',title:'What do the original model outcomes support?',badges:[{label:'Recorded endpoint evidence',tone:'accepted'}],current:[metrics.meanReward.definition,metrics.positivePayoffRate.definition,metrics.meanPayoffPerFrame.definition].join(' '),needed:p.unavailableMetrics.map(m=>m.metric+': '+m.reason).join(' '),sourceId:artifactId}],service:{title:'Canonical fairness artifacts',notes:p.artifactCatalog.map(e=>({title:e.role,text:e.sourceId+' · SHA256 '+e.sha256})),sourceId:artifactId},legacy:{title:'Qualified recorded accounting',notes:(p.enrichments??[]).map(e=>({title:e.metric,text:e.supportedCount+'/'+e.totalPreparedCount+' endpoints · '+e.unit+' · '+e.interpretation})),stages:[],sourceId:artifactId},planned:p.presentation.boundaries}};
  }
  axis(values){const v=values.filter(finite);if(!v.length)return {domain:[0,1],ticks:[0,.25,.5,.75,1]};const lo=Math.min(...v),hi=Math.max(...v),pad=Math.max((hi-lo)*.15,Math.abs(hi)*.02,1e-8),a=lo-pad,b=hi+pad;return {domain:[a,b],ticks:Array.from({length:5},(_,i)=>a+(b-a)*i/4)};}
  export(){return clone({schema:'quantum-routing-fairness-export/v1',domain:this.payload.domain,family:this.family,selection:this.state,metricContracts:this.payload.metricContracts,observations:this.rows().map(row=>this.evidenceRow(row)),comparisonObservations:this.rows(true).map(row=>this.evidenceRow(row)),artifactCatalog:this.payload.artifactCatalog,enrichments:this.payload.enrichments??[],unavailableMetrics:this.payload.unavailableMetrics});}
}

export class QuantumServiceAnalysis {
  constructor(fairness,{sourceSettings=null}={}){this.fairness=fairness;this.family=fairness.family;this.sourceSettings=sourceSettings;this.chartView='readable';this.analytics=new QuantumEndpointScientific(fairness);}
  setChartView(mode){if(!['readable','fit'].includes(mode))return false;this.chartView=mode;return true;}
  get state(){return this.fairness.state;} get draft(){return this.fairness.draft;} get pending(){return this.fairness.pending;}
  setState(...args){return this.fairness.setState(...args);} setDraft(...args){return this.fairness.setDraft(...args);} applyDraft(){return this.fairness.applyDraft();} load(){return this.applyDraft();}
  viewModel(){return serviceEquityViewModel(this.fairness,this.analytics,{replayGrouped:this.sourceSettings?.replayGrouping==='grouped'});} source(id){return this.fairness.source(id);} export(){const view=this.viewModel();return {...this.fairness.export(),serviceEquity:{reference:view.reference,summary:view.summary,cohort:view.cohort,focus:view.focus,points:view.points,timeline:view.timeline,formulas:view.focus.definitions}};}
}

// ScientificViews port over prepared endpoints and saved fairness factors.
// Summary calculations retain exact inputs; no within-run history is invented.
export class QuantumEndpointScientific {
  constructor(fairness,{view='learning',routing=null}={}){
    this.family=fairness.family;this.fairness=fairness;
    this.routingFactors=new Map();
    for(const collection of Object.values(routing?.collections??{})){
      const columns=collection.member_columns??[];
      for(const values of collection.members??[]){
        const row=Object.fromEntries(columns.map((key,index)=>[key,values[index]]));
        const efficiency=row.raw_efficiency??row.efficiency;
        if(finite(efficiency))for(const id of row.preparedRecordIds??[row.record])this.routingFactors.set(id,{efficiency,gap:100-efficiency,referenceRecordId:row.reference_record,sourceRefs:row.sourceRefs,routingBinding:row.routingBinding,method:'Saved efficiency; gap = 100 - saved efficiency'});
      }
    }
    this.preparedRecordIds=new Set(fairness.payload.observations.map(row=>row.recordId));
    this.state={view,learningAllocator:'__all__',learningScaleMode:'grouped',hiddenReplays:['T'],replayGrouping:'grouped',scheduleConditionId:fairness.catalogs[0]?.id,scheduleThreatId:fairness.payload.threats[0]?.id};this.draft={...this.state};
  }
  get pending(){return JSON.stringify(this.state)!==JSON.stringify(this.draft);}
  get allAllocatorsSelected(){return this.state.learningAllocator==='__all__';}
  get singleRecordedReplay(){const modes=unique(this.fairness.payload.conditions.map(condition=>condition.dimensions.replay));return modes.length===1&&['T','Tb'].includes(modes[0])?modes[0]:null;}
  get controls(){
    const conditions=this.fairness.selectedConditions(),condition=conditions.find(c=>c.id===this.draft.scheduleConditionId)??conditions[0];
    const ids=new Set(this.fairness.rows().filter(r=>r.conditionId===condition?.id).map(r=>r.threatId));
    return {views:[{id:'learning',label:'Learning and failure diagnosis'},{id:'interactions',label:'Policy interactions'}],learningAllocators:[{value:'__all__',label:'All'},...unique(conditions.map(c=>c.dimensions.allocator??'__unknown__')).sort().map(value=>({value,label:value==='__unknown__'?'Unrecorded allocator':value}))],endpointConditions:conditions.map(c=>({value:c.id,label:this.conditionLabel(c)})),endpointThreats:this.fairness.payload.threats.filter(t=>ids.has(t.id)).map(t=>({value:t.id,label:t.label})),metricContract:this.metricContract};
  }
  get metricContract(){const d=this.fairness.metric('meanPayoffPerFrame');return {...d,axisLabel:d.axisLabel??'Mean payoff / frame',displayUnit:'reward units / frame',format:'decimal'};}
  setState(key,value){
    if(key==='replayGrouping'){if(!['separate','grouped'].includes(value))return false;this.state.replayGrouping=value;return true;}
    if(key==='hiddenReplays'){
      if(!Array.isArray(value)||value.some(mode=>!['T','Tb'].includes(mode)))return false;
      this.state.hiddenReplays=[...new Set(value)];this.draft.hiddenReplays=[...this.state.hiddenReplays];return true;
    }
    const valid=key==='view'?['learning','interactions']:key==='learningAllocator'?this.controls.learningAllocators.map(option=>option.value):key==='learningScaleMode'?['grouped','ungrouped']:key==='scheduleConditionId'?this.controls.endpointConditions.map(c=>c.value):key==='scheduleThreatId'?this.controls.endpointThreats.map(t=>t.value):key==='selectedWindow'?unique(this.fairness.rows(true).map(r=>'horizon:'+r.horizon)):[];
    if(!valid.includes(value))return false;this.state[key]=this.draft[key]=value;return true;
  }
  setDraft(key,value){const state={...this.state},draft={...this.draft};if(!this.setState(key,value))return false;this.state=state;this.draft={...draft,[key]:value};if(key==='scheduleConditionId'&&!this.controls.endpointThreats.some(t=>t.value===this.draft.scheduleThreatId))this.draft.scheduleThreatId=this.controls.endpointThreats[0]?.value;return true;}
  applyDraft(){const changed=this.pending;for(const [key,value] of Object.entries(this.draft))this.setState(key,value);return changed;}
  setPreparedSelection(displayIds,comparisonIds){
    this.fairness.setPreparedSelection(displayIds,comparisonIds);
    if(!this.controls.learningAllocators.some(option=>option.value===this.state.learningAllocator))this.state.learningAllocator=this.draft.learningAllocator='__all__';
    if(!this.controls.endpointConditions.some(c=>c.value===this.state.scheduleConditionId)){const c=this.controls.endpointConditions[0];this.state.scheduleConditionId=this.draft.scheduleConditionId=c?.value;}
    if(!this.controls.endpointThreats.some(t=>t.value===this.state.scheduleThreatId)){const t=this.controls.endpointThreats[0];this.state.scheduleThreatId=this.draft.scheduleThreatId=t?.value;}
  }
  policies(){const ids=new Set(this.fairness.rows().map(r=>r.policyId));return this.fairness.classes.filter(p=>ids.has(p.id)).map(p=>({...modelPresentation(p,{roster:this.fairness.payload.policies}),name:p.label+(p.role==='reference'?' · reference':'')}));}
  segments(points){const pieces=[];let current=[];for(const point of points){if(finite(point.value))current.push(point);else if(current.length){pieces.push(current);current=[];}}if(current.length)pieces.push(current);return pieces;}
  key(id,rows,extra={}){this.fairness.sourceFor(id,rows,extra);return {kind:'quantum-endpoint',id};}
  source(key){if(typeof key==='string'){try{key=JSON.parse(key);}catch{return this.fairness.source(key);}}if(key.kind==='replay-model-summary'){const original=this.replaySummarySources?.get(key.id);if(!original)throw new Error('This chart selection has changed. Inspect the current point.');return this.source(original);}if(key.kind==='replay-presentation-mean')return resolveReplayPresentationSource(key,original=>this.source(original));return this.fairness.source(key.id);}
  conditionLabel(condition){
    const d=condition.dimensions,parts=[];
    if(d.allocator!==undefined&&d.allocator!==null)parts.push('Allocator '+d.allocator);
    if(d.replay!==undefined&&d.replay!==null)parts.push('Replay '+d.replay);
    if(d.capacity!==undefined&&d.capacity!==null)parts.push('Multiplier ×'+d.capacity);
    if(d.environment!==undefined&&d.environment!==null)parts.push('Recorded environment '+JSON.stringify(d.environment));
    return parts.join(' · ')||'Recorded source condition '+(this.fairness.payload.conditions.findIndex(c=>c.id===condition.id)+1);
  }
  sourceFor(condition,rows){return {label:this.state.view==='interactions'?this.conditionLabel(condition):condition.label,sourceId:condition.sourceId,sha256:condition.sourceSha256,metricLabel:this.metricContract.axisLabel,profileKey:this.key('endpoint-profile:'+condition.id,rows,{condition})};}
  points(condition,threatIds,coordinates,policy){
    const display=this.fairness.rows().filter(r=>r.conditionId===condition.id),comparison=this.fairness.rows(true).filter(r=>r.conditionId===condition.id);
    return coordinates.map(horizon=>{
      const expectedRows=comparison.filter(r=>r.horizon===horizon&&threatIds.includes(r.threatId)),rows=display.filter(r=>r.horizon===horizon&&threatIds.includes(r.threatId)&&r.policyId===policy.id);
      const identity=r=>JSON.stringify([r.threatId,r.experimentId,r.horizon]),expected=[...new Set(expectedRows.map(identity))],available=new Set(rows.map(identity)),complete=expected.length>0&&expected.every(id=>available.has(id));
      const perThreat=threatIds.map(threatId=>{const selected=expectedRows.filter(r=>r.threatId===threatId),cells=[...new Set(selected.map(identity))],excluded=cells.filter(id=>!available.has(id));return {threatId,usedContexts:cells.length-excluded.length,selectedContexts:cells.length,exclusions:excluded.map(id=>({contextId:id,reason:'Missing original policy endpoint in this selected source cell.',sourceKey:this.key('endpoint-missing:'+condition.id+':'+policy.id+':'+id,selected,{condition,missingCell:id})}))};});
      return {horizon,value:complete?mean(rows.map(r=>r.payoffPerFrame)):null,state:complete?'descriptive-endpoint-mean':'incomplete-selected-endpoint-support',support:{available:available.size,expected:expected.length,usedThreats:perThreat.filter(t=>t.selectedContexts>0&&t.usedContexts===t.selectedContexts).length,selectedThreats:threatIds.length,perThreat},sourceKey:this.key('endpoint:'+condition.id+':'+policy.id+':'+JSON.stringify(threatIds)+':'+horizon,rows,{condition,expectedCells:expected,complete}),originalExperimentId:unique(rows.map(r=>r.experimentId)).join(' / ')};
    });
  }
  notes(){return [this.metricContract.definition,'Recorded endpoint summaries at original horizons; no within-run learning curve, convergence or independent-repeat inference.',this.fairness.payload.presentation.boundaries.join(' '),'Temporal zero-cause, opportunity and availability diagnostics are not recorded by these endpoints; no values are substituted.'];}
  rewardFactor(row){
    const saved=this.routingFactors.get(row.recordId);
    if(saved)return {recordId:row.recordId,...saved};
    const reference=this.fairness.payload.observations.find(candidate=>candidate.conditionId===row.conditionId&&candidate.threatId===row.threatId&&candidate.experimentId===row.experimentId&&candidate.horizon===row.horizon&&this.fairness.payload.policies.some(policy=>policy.id===candidate.policyId&&policy.role==='reference'));
    if(!reference||reference.reward===0)return null;
    const efficiency=100*row.reward/reference.reward;
    return finite(efficiency)?{recordId:row.recordId,efficiency,gap:100-efficiency,referenceRecordId:reference.recordId,method:'100 * saved learner reward / same-cell saved reference reward; gap = 100 - efficiency'}:null;
  }
  balancedOutcome(rows,measurement,{separateReplay=false}={}){
    if(this.state.replayGrouping==='grouped'&&!separateReplay){
      if(this.singleRecordedReplay){
        const balance=this.balancedOutcome(rows,measurement,{separateReplay:true}),complete=rows.length>0&&rows.every(row=>finite(measurement(row)))&&finite(balance.value);
        return {...balance,complete,replays:[{replay:this.singleRecordedReplay,weight:1,value:complete?balance.value:null,complete,allocators:balance.allocators,method:balance.method}],missingReplays:[],method:'Only recorded replay '+this.singleRecordedReplay+'; weight 1. '+balance.method,formulas:{replay:'1 * '+this.singleRecordedReplay+'.value',withinReplay:balance.method}};
      }
      const replays=['T','Tb'].map(replay=>{
        const members=rows.filter(row=>this.fairness.catalogs.find(condition=>condition.id===row.conditionId)?.dimensions.replay===replay);
        const balance=this.balancedOutcome(members,measurement,{separateReplay:true});
        const complete=members.length>0&&members.every(row=>finite(measurement(row)))&&finite(balance.value);
        return {replay,weight:.5,value:complete?balance.value:null,complete,allocators:balance.allocators,method:balance.method};
      });
      const complete=replays.every(replay=>replay.complete);
      return {value:complete ? .5*replays[0].value+.5*replays[1].value : null,complete,replays,missingReplays:replays.filter(replay=>!replay.complete).map(replay=>replay.replay),allocators:replays.flatMap(replay=>replay.allocators.map(allocator=>({...allocator,replay:replay.replay,replayWeight:replay.weight,weight:replay.weight*allocator.weight}))),method:'Equal replay weights: 0.5 × T mean + 0.5 × Tb mean. Each replay retains its existing equal allocator, source-condition and selected-threat weights. Both replay means require complete finite selected support.',formulas:{replay:'0.5 * T.value + 0.5 * Tb.value',withinReplay:'Equal allocator weights; equal source-condition weights within allocator; equal selected-threat weights within condition; arithmetic endpoint mean within threat'}};
    }
    const buckets=new Map();
    for(const row of rows){
      const condition=this.fairness.catalogs.find(item=>item.id===row.conditionId);
      const allocator=condition?.dimensions.allocator??'Unrecorded allocator';
      if(!buckets.has(allocator))buckets.set(allocator,new Map());
      const conditions=buckets.get(allocator);
      if(!conditions.has(row.conditionId))conditions.set(row.conditionId,new Map());
      const threats=conditions.get(row.conditionId);
      if(!threats.has(row.threatId))threats.set(row.threatId,[]);
      threats.get(row.threatId).push(row);
    }
    const allocators=[...buckets].map(([allocator,conditions])=>{
      const sourceConditions=[...conditions].map(([conditionId,threats])=>{
        const threatMeans=[...threats].map(([threatId,members])=>({threatId,value:mean(members.map(measurement)),count:members.length,recordIds:members.map(row=>row.recordId)}));
        return {conditionId,value:mean(threatMeans.map(threat=>threat.value)),threats:threatMeans,weight:1/conditions.size};
      });
      return {allocator,value:mean(sourceConditions.map(condition=>condition.value)),conditions:sourceConditions,weight:1/buckets.size};
    });
    return {value:mean(allocators.map(allocator=>allocator.value)),allocators,method:'Equal allocator weights; equal source-condition weights within allocator; equal selected-threat weights within condition; arithmetic endpoint mean within threat'};
  }
  learningGroups(conditions){
    const grouped=this.state.learningScaleMode==='grouped';
    const replayGrouped=this.state.replayGrouping==='grouped';
    const ordered=[...conditions].sort((a,b)=>String(a.dimensions.replay??'').localeCompare(String(b.dimensions.replay??''))||Number(a.dimensions.capacity??0)-Number(b.dimensions.capacity??0)||a.id.localeCompare(b.id));
    const stable=value=>value&&typeof value==='object'?Array.isArray(value)?value.map(stable):Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
    const groups=new Map();
    for(const condition of ordered){
      const context=condition.sourceContext??{},config=context.recovered_config??{};
      const dimensions=Object.fromEntries(Object.entries(condition.dimensions).filter(([axis])=>axis!=='allocator'&&(!grouped||axis!=='capacity')&&(!replayGrouped||!['T','Tb'].includes(condition.dimensions.replay)||axis!=='replay')));
      const physics=config.physics_params&&Object.keys(config.physics_params).length?config.physics_params:null;
      const signature=JSON.stringify(stable({dimensions,family:context.family??null,recordedThreats:[...condition.threatIds].sort(),models:config.models??null,physics,baseFrames:config.base_frames??null,frameStep:config.frame_step??null,runs:config.runs??null,schedule:[...condition.schedule].sort((a,b)=>a.order-b.order).map(position=>[position.experimentId,position.horizon])}));
      if(!groups.has(signature))groups.set(signature,{dimensions,members:[]});
      groups.get(signature).members.push(condition);
    }
    return [...groups.values()].map(({dimensions,members})=>{
      if(replayGrouped&&members.every(condition=>['T','Tb'].includes(condition.dimensions.replay))){const modes=unique(members.map(condition=>condition.dimensions.replay));dimensions={...dimensions,replay:modes.length===1?modes[0]:'T + Tb'};}
      const allocators=unique(members.map(condition=>condition.dimensions.allocator??'Unrecorded allocator'));
      const label=this.state.learningAllocator==='__all__'?(allocators.length===1?allocators[0]:'All selected allocators'):this.state.learningAllocator;
      return {condition:{id:'allocator-mean:'+members.map(condition=>condition.id).sort().join('|'),dimensions,memberConditionIds:members.map(condition=>condition.id),allocatorCount:allocators.length,label:`Allocator group: ${label} · ${this.conditionLabel({dimensions})}`},members};
    });
  }
  aggregatePoints(condition,members,coordinates,policy){
    const ids=new Set(members.map(member=>member.id)),display=this.fairness.rows().filter(row=>ids.has(row.conditionId)),comparison=this.fairness.rows(true).filter(row=>ids.has(row.conditionId));
    const cell=row=>JSON.stringify([row.conditionId,row.threatId,row.experimentId,row.horizon]);
    return coordinates.map(horizon=>{
      const expectedRows=comparison.filter(row=>row.horizon===horizon),rows=display.filter(row=>row.horizon===horizon&&row.policyId===policy.id);
      const expected=unique(expectedRows.map(cell)),available=new Set(rows.map(cell)),complete=expected.length>0&&expected.every(id=>available.has(id));
      const balance=complete?this.balancedOutcome(rows,row=>row.payoffPerFrame):null;
      const groupedReplay=this.state.replayGrouping==='grouped',selectedComplete=complete&&(!groupedReplay||balance?.complete===true);
      const threats=unique(expectedRows.map(row=>row.threatId));
      const perThreat=threats.map(threatId=>{const selected=expectedRows.filter(row=>row.threatId===threatId),cells=unique(selected.map(cell)),missing=cells.filter(id=>!available.has(id));return {threatId,usedContexts:cells.length-missing.length,selectedContexts:cells.length,exclusions:missing.map(contextId=>({contextId,reason:'Missing original policy endpoint in this selected source cell.'}))};});
      return {horizon,window:'horizon:'+horizon,frameStart:horizon,frameEnd:horizon,value:balance?.value??null,support:{available:available.size,expected:expected.length,selectedThreats:threats.length,usedThreats:perThreat.filter(threat=>threat.selectedContexts>0&&threat.usedContexts===threat.selectedContexts).length,perThreat,...(groupedReplay?{complete:selectedComplete,missingReplays:balance?.missingReplays??['T','Tb']}:{})},sourceKey:this.key('allocator-mean:'+condition.id+':'+policy.id+':'+horizon,rows,{condition,measurement:groupedReplay?(this.singleRecordedReplay?'Recorded '+this.singleRecordedReplay+' payoff per decision frame; one replay mode, weight 1':'Equal-weight T/Tb mean payoff per decision frame'):'Equal-weight allocator mean payoff per decision frame',balance,complete:selectedComplete,expectedCells:expected})};
    });
  }
  equityStats(rows){
    const policyIds=this.fairness.comparison.policyIds;
    const cell=row=>JSON.stringify([row.conditionId,row.threatId,row.experimentId,row.horizon]);
    const selected=rows.filter(row=>policyIds.includes(row.policyId)),cells=unique(selected.map(cell));
    const groups=policyIds.map(policyId=>{
      const members=selected.filter(row=>row.policyId===policyId),factors=members.map(row=>this.rewardFactor(row));
      const complete=cells.length>0&&cells.every(id=>members.some(row=>cell(row)===id))&&factors.every(Boolean);
      const balance=complete?this.balancedOutcome(members,row=>this.rewardFactor(row).efficiency):null;
      return {policyId,value:balance?.value??null,complete:complete&&(this.state.replayGrouping!=='grouped'||balance?.complete===true),count:members.length,factors,balance};
    });
    const values=groups.map(group=>group.value),complete=groups.length>=2&&groups.every(group=>group.complete&&finite(group.value)&&group.value>=0);
    const sum=complete?values.reduce((a,b)=>a+b,0):0,squares=complete?values.reduce((a,b)=>a+b*b,0):0;
    const maximum=complete?Math.max(...values):0,minimum=complete?Math.min(...values):null;
    const equity=maximum>0?100*minimum/maximum:null,jain=squares>0?100*sum*sum/(groups.length*squares):null;
    return {groups,complete:complete&&maximum>0,equity,disparity:finite(equity)?100-equity:null,jain,gap:maximum>0?maximum-minimum:null,
      formulas:{group:(this.state.replayGrouping==='grouped'?(this.singleRecordedReplay?'Only recorded replay '+this.singleRecordedReplay+'; weight 1. ':'Equal replay weights: 0.5 * T policy mean + 0.5 * Tb policy mean. '):'')+'Equal allocator weights; equal source-condition weights within allocator; equal selected-threat means of saved Oracle-relative efficiency within condition; identical original cells for every compared policy',equity:'100 * min(policy means) / max(policy means)',disparity:'100 - equity ratio',jain:'100 * sum(policy means)^2 / (policy count * sum(policy means^2))',gap:'max(policy means) - min(policy means)'},
      interpretation:'Descriptive equity of recorded policy outcomes under matched selected conditions; not a protected-demographic or causal fairness finding',methodReference:'https://www.cs.wustl.edu/~jain/papers/fairness.htm'};
  }
  learning(){
    const conditions=this.fairness.selectedConditions().filter(condition=>this.allAllocatorsSelected||(condition.dimensions.allocator??'__unknown__')===this.state.learningAllocator);
    const selectedIds=new Set(conditions.map(condition=>condition.id));
    const policies=this.policies().filter(policy=>policy.role!=='reference'),rows=this.fairness.rows().filter(row=>selectedIds.has(row.conditionId)),comparison=this.fairness.rows(true).filter(row=>selectedIds.has(row.conditionId)),facets=new Map(),allValues=[];
    const grouped=this.state.learningScaleMode==='grouped';
    const replayGrouped=this.state.replayGrouping==='grouped';
    const selectedAllocators=unique(conditions.map(condition=>condition.dimensions.allocator??'Unrecorded allocator'));
    const allocatorLabel=this.state.learningAllocator==='__all__'?(selectedAllocators.length===1?selectedAllocators[0]:'All selected allocators'):this.state.learningAllocator==='__unknown__'?'Unrecorded allocator':this.state.learningAllocator;
    const binsFor=coordinates=>coordinates.map(h=>({id:'horizon:'+h,frameStart:h,frameEnd:h}));
    for(const {condition,members} of this.learningGroups(conditions)){
      const ids=new Set(members.map(member=>member.id));
      const selected=rows.filter(r=>ids.has(r.conditionId)),at=comparison.filter(r=>ids.has(r.conditionId)),threats=unique(at.map(r=>r.threatId)),coordinates=unique(at.map(r=>r.horizon)).sort((a,b)=>a-b),bins=binsFor(coordinates);
      const selectedPolicies=policies.filter(p=>selected.some(r=>r.policyId===p.id));
      const series=selectedPolicies.map(policy=>{const points=this.aggregatePoints(condition,members,coordinates,policy);allValues.push(...points.map(p=>p.value).filter(finite));return {policy,points,segments:this.segments(points)};});
      const composition=[],paired=[];
      for(const horizon of coordinates){
        const comparisonRows=at.filter(row=>row.horizon===horizon),stats=this.equityStats(comparisonRows),window='horizon:'+horizon;
        const sourceKey=this.key('learning-composition:'+condition.id+':'+horizon,comparisonRows,{condition,measurement:'Policy outcome equity and disparity',...stats});
        composition.push({window,frameEnd:horizon,missing:!stats.complete,categories:[{id:'positive',appearance:'structural',label:'Policy outcome equity ratio',value:stats.equity},{id:'other',appearance:'joint',label:'Complementary outcome disparity',value:stats.disparity}],sourceKey});
        const policyValues=stats.groups.map(group=>{const policy=this.fairness.payload.policies.find(item=>item.id===group.policyId);return {id:group.policyId,label:policy?.label??policy?.name??group.policyId,value:group.value};});
        const finitePolicies=policyValues.filter(policy=>finite(policy.value));
        const minimum=stats.complete?Math.min(...finitePolicies.map(policy=>policy.value)):null,maximum=stats.complete?Math.max(...finitePolicies.map(policy=>policy.value)):null;
        const capacities=unique(members.map(member=>member.dimensions.capacity)).sort((a,b)=>Number(a)-Number(b));
        const scaleScope=capacities.length===1?(capacities[0]==null?'Scale not recorded':'Scale ×'+capacities[0]):'Selected scales '+capacities.map(value=>value==null?'unrecorded':'×'+value).join(', ')+(grouped?' · equal-condition mean':' · separate scale groups');
        const selectedThreats=this.fairness.payload.threats.filter(threat=>comparisonRows.some(row=>row.threatId===threat.id));
        const threatScope=selectedThreats.map(threat=>threat.label??threat.name??threat.id).join(', ');
        const referenceLabel=this.fairness.payload.policies.filter(policy=>policy.role==='reference').map(policy=>policy.label??policy.name??policy.id).join(' / ')||'Recorded reference';
        const comparisonDescriptor={contextLabel:[allocatorLabel,'Replay '+(condition.dimensions.replay??'Unrecorded'),scaleScope,'Selected threats: '+threatScope,Number(horizon).toLocaleString('en-US')+' original recorded frames'].join(' · '),horizon,policies:policyValues,lowest:finite(minimum)?{labels:finitePolicies.filter(policy=>policy.value===minimum).map(policy=>policy.label),value:minimum}:null,highest:finite(maximum)?{labels:finitePolicies.filter(policy=>policy.value===maximum).map(policy=>policy.label),value:maximum}:null,jain:stats.jain,equity:stats.equity,gap:stats.gap,referenceLabel,equalityTarget:100,description:'These lines compare the selected models’ existing balanced '+referenceLabel+'-relative attainment factors over matched original cells. 100% fairness/equity means equal model outcomes; it does not mean 100% reference attainment or measured route availability.',formula:{...stats.formulas,policyInput:'Existing balanced saved reference-relative efficiency; source values unchanged.'}};
        paired.push({window,frameEnd:horizon,equity:stats.equity,jain:stats.jain,comparison:comparisonDescriptor,sourceKey:this.key('learning-reference:'+condition.id+':'+horizon,comparisonRows,{condition,measurement:'Policy outcome fairness and equity (%)',...stats})});
      }
      const diagnosticPolicy={id:'__comparison__',name:'Comparison-policy outcomes'};
      const original=members[0],config=original.sourceContext?.recovered_config??{};
      const columnDimensions=Object.entries(condition.dimensions).filter(([axis])=>!['replay','allocator'].includes(axis)).sort(([a],[b])=>a.localeCompare(b));
      const physics=config.physics_params&&Object.keys(config.physics_params).length?Object.entries(config.physics_params).sort(([a],[b])=>a.localeCompare(b)):null;
      const columnAllocator=allocatorLabel;
      const comparisonColumn={key:JSON.stringify([columnAllocator,columnDimensions,original.sourceContext?.family??null,[...original.threatIds].sort(),[...original.policyIds].sort(),physics,config.base_frames??null,config.frame_step??null,config.runs??null,[...original.schedule].sort((a,b)=>a.order-b.order).map(position=>[position.experimentId,position.horizon])]),label:grouped?'All selected scales · mean':(condition.dimensions.capacity==null?'Scale not recorded':'Scale ×'+condition.dimensions.capacity),order:grouped?0:Number(condition.dimensions.capacity??0)};
      const block={id:condition.id,label:condition.label,replayType:condition.dimensions.replay??'Unrecorded',comparisonColumn,series,diagnostics:[{policy:diagnosticPolicy,
        endpointComposition:{rows:composition,title:'Policy outcome equity and disparity',description:'Equity = 100 * minimum / maximum comparable policy mean efficiency. Complementary disparity = 100 - equity. Saved Oracle-relative efficiency is the policy outcome input.',yLabel:'Equity / disparity (%)',xLabel:'Original recorded horizon (frames)'},
        pairedDiagnostic:{rows:paired,title:'Policy outcome fairness and equity',description:'Jain fairness index and minimum-to-maximum equity ratio across the same declared comparison policies and original cells, on a 0–100 scale.',format:'percent',domain:[0,100],yLabel:'Fairness / equity (%)',xLabel:'Original recorded horizon (frames)',series:[{field:'jain',label:'Jain fairness index (%)',color:'#6b4ba1',marker:'square'},{field:'equity',label:'Min/max equity ratio (%)',color:'#718197',marker:'cross'}]}}]};
      const key=JSON.stringify([condition.dimensions.replay??null,coordinates]);if(!facets.has(key))facets.set(key,{threat:{id:key,name:`${condition.dimensions.replay?'Replay '+condition.dimensions.replay+' · ':''}${'Allocator group: '+allocatorLabel}`},blocks:[],bins,policies,metric:this.metricContract,endpointCoordinates:true});facets.get(key).blocks.push(block);
    }
    const lo=Math.min(0,...allValues),hi=Math.max(0,...allValues),domain=[lo,hi===lo?lo+1:hi];
    for(const facet of facets.values())facet.payoffDomain=domain;
    const bins=binsFor(unique(comparison.map(r=>r.horizon)).sort((a,b)=>a-b));
    const selectedWindow=bins.some(b=>b.id===this.state.selectedWindow)?this.state.selectedWindow:bins[0]?.id;
    const scales=unique(conditions.map(condition=>condition.dimensions.capacity)).sort((a,b)=>Number(a)-Number(b));
    const scaleLabel=scales.length===1?(scales[0]==null?'Not recorded':'×'+scales[0]):scales.length?(grouped?'All Grouped — mean (':'All Ungrouped — separate (')+scales.map(scale=>scale==null?'unrecorded':'×'+scale).join(', ')+')':'No selected scales';
    const horizons=bins.map(bin=>bin.frameEnd),formatFrames=value=>Number(value).toLocaleString('en-US');
    const horizonLabel=horizons.length===1?formatFrames(horizons[0])+' frames':horizons.length?formatFrames(horizons[0])+'–'+formatFrames(horizons.at(-1))+' frames ('+horizons.length+' recorded horizons)':'No selected horizons';
    return {family:this.family,preparedLearningTemplate:true,metric:this.metricContract,facets:[...facets.values()],bins,policies,selectedWindow,
      selectedPolicy:{name:'Comparison-policy outcomes'},notes:[this.metricContract.definition,'Allocator group: '+allocatorLabel+'. Scale and horizon are controlled by the top applied settings. '+(grouped?'All Grouped combines selected scales with equal source-condition and threat weights within each allocator.':'All Ungrouped keeps each selected scale separate.')+' The selected allocator group uses equal allocator weights.'+(replayGrouped?(this.singleRecordedReplay?' Only replay '+this.singleRecordedReplay+' is recorded; its existing within-mode mean retains weight 1. No second replay is inferred.':' T and Tb combine with equal 0.5 replay weights after their separate within-replay means; both require complete finite selected support.'):' Recorded replay modes remain distinct.')+' Fairness/equity indices are recomputed from policy means, never averaged.','Equity ratio = 100 × min / max; disparity = 100 − equity. Jain fairness = 100 × (sum of group means)² / (number of groups × sum of squared group means). All comparison policies retain matched original cells. These are descriptive policy-outcome fairness measures, not demographic equity or measured route availability.'],
      presentation:{kicker:'Quantum · prepared fairness factors',allocatorLabel,allocatorOnly:true,scaleGrouped:grouped,replayGrouped,chartRecordCount:rows.length,diagnosticLabel:'Policy outcome fairness / equity',blockUnit:'scale groups',question:'Allocator group: '+allocatorLabel+' · Scale: '+scaleLabel+' · Horizons: '+horizonLabel+(replayGrouped?' · Replay: '+(this.singleRecordedReplay??'T + Tb mean'):''),compositionTitle:'Outcome equity / disparity',pairedTitle:'Policy-outcome fairness / equity (%)',compositionLegend:[{id:'positive',appearance:'structural',label:'Policy outcome equity ratio'},{id:'other',appearance:'joint',label:'Complementary outcome disparity'}],windowLabel:'recorded horizon endpoints',metricLabel:this.metricContract.label,footer:'Select any marker to inspect policy group values, saved efficiency, exact formulas, reference identities and original inputs.'}};
  }
  interactions(){
    const p=this.fairness.payload,policies=this.policies(),rows=this.fairness.rows(),comparison=this.fairness.rows(true),conditions=this.fairness.selectedConditions();
    const threats=p.threats.filter(t=>rows.some(r=>r.threatId===t.id)).map(t=>({id:t.id,name:t.label}));
    const main=conditions.map(condition=>{const at=comparison.filter(r=>r.conditionId===condition.id),coordinates=unique(at.map(r=>r.horizon)).sort((a,b)=>a-b);return {id:condition.id,conditionId:condition.id,label:this.conditionLabel(condition),held:condition.dimensions,replayType:condition.dimensions.replay??'Unknown / not recorded',coordinateKey:'horizon',coordinates,axisLabel:'Original recorded horizon (frames)',presentation:{landscape:true},panels:threats.filter(t=>at.some(r=>r.threatId===t.id)).map(threat=>({threat,series:policies.filter(policy=>rows.some(r=>r.conditionId===condition.id&&r.policyId===policy.id)).map(policy=>{const points=this.points(condition,[threat.id],coordinates,policy);return {policy,points,segments:this.segments(points)};})}))};});
    const displayMain=main.map(group=>{
      const condition=conditions.find(c=>c.id===group.conditionId),ids=group.panels.map(panel=>panel.threat.id);
      const series=policies.filter(policy=>rows.some(r=>r.conditionId===condition.id&&r.policyId===policy.id)).map(policy=>{const points=this.points(condition,ids,group.coordinates,policy);return {policy,points,segments:this.segments(points)};});
      return {...group,presentation:{landscape:true,reduction:'Strict arithmetic mean of selected original endpoint payoff/frame values within one source condition; each original endpoint has equal weight. Unequal endpoint counts do not imply equal-threat weighting.'},panels:[{threat:ids.length===1?group.panels[0].threat:{id:'__all__',name:`Selected endpoint mean · ${ids.length} threats`},series}]};
    });
    const condition=conditions.find(c=>c.id===this.state.scheduleConditionId)??conditions[0],threat=threats.find(t=>t.id===this.state.scheduleThreatId)??threats[0];
    const scheduleRows=rows.filter(r=>r.conditionId===condition?.id&&r.threatId===threat?.id),scheduleEntries=(condition?.schedule??[]).filter(s=>scheduleRows.some(r=>r.scheduleId===s.id)).sort((a,b)=>a.order-b.order);
    const series=condition&&threat?policies.filter(policy=>scheduleRows.some(r=>r.policyId===policy.id)).map(policy=>{const coordinates=unique(scheduleEntries.map(s=>s.horizon)),points=this.points(condition,[threat.id],coordinates,policy);return {policy,points,segments:this.segments(points)};}):[];
    const source=condition?this.sourceFor(condition,scheduleRows):{label:'No selected source condition',sourceId:null,sha256:null,profileKey:this.key('endpoint-empty',[])};
    return {family:this.family,metricContract:this.metricContract,source,policies,threats,main,displayMain,mainDomain:this.fairness.axis(main.flatMap(g=>g.panels.flatMap(t=>t.series.flatMap(s=>s.points.map(p=>p.value))))).domain,coordinateKey:'horizon',coordinateLabel:'Recorded horizon (frames)',supportMode:'complete',supportLabel:'Complete selected endpoint support',coverage:{selectedContexts:conditions.length,totalContexts:this.fairness.catalogs.length,originalPolicyMembers:rows.length,availableCells:main.reduce((n,g)=>n+g.panels.reduce((m,t)=>m+t.series.reduce((k,s)=>k+s.points.filter(p=>finite(p.value)).length,0),0),0),expectedCells:main.reduce((n,g)=>n+g.panels.reduce((m,t)=>m+t.series.reduce((k,s)=>k+s.points.length,0),0),0)},schedule:{conditionId:condition?.id,conditionLabel:condition?this.conditionLabel(condition):null,threatId:threat?.id,threatName:threat?.name,held:condition?.dimensions??{},replayType:condition?.dimensions.replay??'Unknown / not recorded',scale:condition?.dimensions.capacity??null,positions:scheduleEntries.map(s=>({frames:s.horizon,originalExperimentId:s.experimentId})),series,domain:this.fairness.axis(series.flatMap(s=>s.points.map(p=>p.value))).domain,metricContract:this.metricContract},notes:this.notes()};
  }
  viewModel(){this.fairness.sources.clear();if(this.state.view==='learning')return this.learning();const raw=this.interactions(),grouped=this.state.replayGrouping==='grouped',data={...aggregateReplayComparisons(summarizeReplayComparisons(raw),{grouped}),schedules:selectedReplaySchedules(raw,{grouped})};const pin=JSON.stringify([this.state,[...this.fairness.displayIds]]);if(pin!==this.replaySummaryPin){this.replaySummaryPin=pin;this.replaySummaryEpoch=(this.replaySummaryEpoch??0)+1;}this.replaySummarySources=new Map();return compactReplaySources(data,this.replaySummarySources,String(this.replaySummaryEpoch));}
  export(){
    const result=this.fairness.export();
    if(this.state.view==='learning'&&!this.allAllocatorsSelected){
      const ids=new Set(this.fairness.catalogs.filter(condition=>(condition.dimensions.allocator??'__unknown__')===this.state.learningAllocator).map(condition=>condition.id));
      result.observations=result.observations.filter(row=>ids.has(row.conditionId));
      result.comparisonObservations=result.comparisonObservations.filter(row=>ids.has(row.conditionId));
    }
    return {...result,endpointScientificSelection:clone(this.state)};
  }
}
