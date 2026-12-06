// Transient, source-backed routing presentation means. Original prepared rows
// and native SourceModel instances remain unchanged and inspectable.
import {SourceModel,previewEvidence,hasVerifiedHorizonSchedule} from './source-model.mjs';

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const strictMean=values=>values.length&&values.every(finite)?values.reduce((sum,value)=>sum+value,0)/values.length:null;
const canonical=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?`[${value.map(canonical).join(',')}]`:`{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
const omit=(value,keys)=>Object.fromEntries(Object.entries(value??{}).filter(([key])=>!keys.includes(key)));
const cellKey=(context,threat,policy,scale)=>canonical([context,threat,policy,scale]);
const rowKey=(threat,policy,scale)=>JSON.stringify([threat,policy,scale]);
const METHODS={
  pair:'Strict original-member mean in each exact T and Tb cell, then 0.5 × T + 0.5 × Tb. Both recorded replay cells are required.',
  scale:'Equal mean of selected compatible multiplier cells within each exact original context. An unmatched declared multiplier stays visible as unavailable in the ungrouped reference; incomplete matched-cell support makes the grouped mean unavailable.',
  context:'Equal mean of complete exact context means, then equal selected-threat mean for Overall. Recorded horizons are descriptive schedule positions, not independent repeated trials.'
};

// A cohort is an exact original-source pairing, never a pooled result. Matching
// uses every recorded source-group field other than the replay mode.
export function routingCohorts(collections,records,{view='response'}={}){
  if(!collections||typeof collections!=='object'||!Array.isArray(records))return [];
  const byCollection=new Map();
  for(const record of records){if(!collections[record.collectionId])continue;
    if(!byCollection.has(record.collectionId))byCollection.set(record.collectionId,[]);
    byCollection.get(record.collectionId).push(record);
  }
  const signatures=new Map(),singles=[];
  for(const [id,rows] of byCollection){
    const collection=collections[id],group=collection.source_group,mode=group?.cap_type;
    if(collection.view_role==='replay'&&['T','Tb'].includes(mode)&&group&&typeof group==='object'&&!Array.isArray(group)){
      const signature=canonical(omit(group,['cap_type','replay']));
      if(!signatures.has(signature))signatures.set(signature,[]);
      signatures.get(signature).push({id,collection,rows,replay:mode,group:omit(group,['cap_type','replay'])});
    }else singles.push({id,collection,rows,replay:collection.view_role==='medium'||id==='medium'?'literal-medium':mode??'unclassified',group:group??null});
  }
  const cohorts=[];
  const add=members=>{
    const ordered=[...members].sort((a,b)=>(a.replay==='Tb'?0:1)-(b.replay==='Tb'?0:1)||a.id.localeCompare(b.id));
    const populations=ordered.map(member=>member.id),replays=ordered.map(member=>member.replay);
    const scales=ordered.map(member=>new Set(member.rows.flatMap(record=>Array.isArray(record.dimensions?.capacity)?record.dimensions.capacity:[record.dimensions?.capacity]).filter(finite)));
    const horizons=ordered.map(member=>new Set(member.rows.flatMap(record=>Array.isArray(record.dimensions?.horizon)?record.dimensions.horizon:[record.dimensions?.horizon]).filter(finite)));
    const commonScales=[...(scales[0]??new Set())].filter(scale=>scales.every(set=>set.has(scale))).sort((a,b)=>a-b);
    const commonHorizons=[...(horizons[0]??new Set())].filter(frame=>horizons.every(set=>set.has(frame))).sort((a,b)=>a-b);
    const cellSet=rows=>new Set(rows.map(record=>canonical([record.dimensions?.run,record.dimensions?.horizon,record.dimensions?.capacity,record.dimensions?.threat,record.dimensions?.policy])));
    const cells=ordered.map(member=>cellSet(member.rows)),pairedCells=[...(cells[0]??new Set())].filter(key=>cells.every(set=>set.has(key))).length;
    const values=ordered[0].group??{},label=`${replays.join(' + ')} · ${values.allocator??'recorded allocator'} · ${values.env_type??'recorded environment'} · ${values.runs??'recorded'} scheduled positions`;
    cohorts.push({id:ordered[0].id,label,collections:populations,replays,sourceGroup:values,
      recordIds:[...new Set(ordered.flatMap(member=>member.rows.map(record=>record.id)))],recordCount:ordered.reduce((sum,member)=>sum+member.rows.length,0),
      scales:[...new Set(scales.flatMap(set=>[...set]))].sort((a,b)=>a-b),commonScales,commonHorizons,
      pairedCells,paired:ordered.length===2&&replays.includes('T')&&replays.includes('Tb'),
      literalMedium:ordered.some(member=>member.collection.view_role==='medium'||member.id==='medium')});
  };
  for(const members of signatures.values()){
    const modes=new Set(members.map(member=>member.replay));
    if(members.length===2&&modes.size===2)add(members);
    else for(const member of members)add([member]);
  }
  for(const member of singles)add([member]);
  return cohorts.sort((a,b)=>{
    const aLiteral=view==='medium'&&a.literalMedium?1:0,bLiteral=view==='medium'&&b.literalMedium?1:0;
    return bLiteral-aLiteral||Number(b.paired)-Number(a.paired)||b.commonScales.length-a.commonScales.length||
      b.commonHorizons.length-a.commonHorizons.length||b.pairedCells-a.pairedCells||b.recordCount-a.recordCount||a.id.localeCompare(b.id);
  });
}

function pairedContexts(sources){
  const groups=new Map();
  for(const [replay,model] of Object.entries(sources))for(const context of model.data.selectedContexts){
    const held=omit(context.held,['cap_type','replay']),key=canonical(held);
    if(!groups.has(key))groups.set(key,{id:key,held,byReplay:{},declaredScales:new Set()});
    const group=groups.get(key);
    if(group.byReplay[replay])throw new Error('Ambiguous original routing context for a replay mode.');
    group.byReplay[replay]=context;
    for(const scale of context.scales??[])group.declaredScales.add(scale);
  }
  return [...groups.values()].map(group=>({...group,declaredScales:[...group.declaredScales].sort((a,b)=>a-b)}));
}

function sourceCell(model,context,threat,policy,scale){
  const rows=context?(model.data._index.get(rowKey(threat,policy,scale))??[]).filter(row=>row.context===context.id):[];
  return {contextId:context?.id??null,rows,value:strictMean(rows.map(row=>row.efficiency)),memberCount:rows.length,
    sourceId:model.data.sourceSummary?.source_id??null,collectionId:model._role};
}

export class GroupedRoutingModel extends SourceModel {
  constructor({sources,scaleGrouping='ungrouped',view='response',synthetic=false}={}){
    if(!sources||!Object.keys(sources).length||Object.keys(sources).some(mode=>!['T','Tb'].includes(mode)||!(sources[mode] instanceof SourceModel)))
      throw new TypeError('Grouped routing requires one or two original replay SourceModels.');
    if(!['grouped','ungrouped'].includes(scaleGrouping))throw new TypeError('Unknown multiplier grouping mode.');
    const first=Object.values(sources)[0];
    super(first.bundle);
    this.originalSources=sources;
    this.replayGrouping=Object.keys(sources).length===2?'grouped':'separate';
    this.replayMethod=this.replayGrouping==='grouped'?METHODS.pair:'Strict original-member mean in the one selected replay source; no across-replay mean.';
    this.scaleGrouping=scaleGrouping;
    this.contextPairs=pairedContexts(sources);
    this.cells=new Map();
    const capacities=[...new Set(Object.values(sources).flatMap(model=>model.positions))].sort((a,b)=>a-b);
    this.groupedScales=capacities.filter(scale=>this.contextPairs.every(context=>Object.keys(sources).every(replay=>
      context.byReplay[replay]?.scales?.includes(scale))));
    const policies=first.data.policies.map(policy=>({...policy}));
    const threats=first.data.threats.map(threat=>({id:threat.id,name:threat.name,shape:threat.shape}));
    for(const context of this.contextPairs)for(const threat of threats)for(const policy of policies)for(const scale of capacities){
      const modes=Object.fromEntries(Object.entries(sources).map(([replay,model])=>[replay,sourceCell(model,context.byReplay[replay],threat.id,policy.id,scale)]));
      const values=Object.values(modes).map(cell=>cell.value),value=strictMean(values);
      this.cells.set(cellKey(context.id,threat.id,policy.id,scale),{context,threatId:threat.id,policyId:policy.id,scale,modes,value,
        complete:value!==null,method:Object.keys(sources).length===2?METHODS.pair:'Original single-replay cell; strict original-member mean.'});
    }
    const point=(threat,policy,scale)=>strictMean(this.contextPairs.map(context=>this.cells.get(cellKey(context.id,threat,policy,scale))?.value??null));
    const derivedThreats=threats.map(threat=>({...threat,replay:Object.fromEntries(policies.map(policy=>[policy.id,capacities.map(scale=>point(threat.id,policy.id,scale))])),
      medium:Object.fromEntries(policies.map(policy=>[policy.id,[this.#mediumFor(threat.id,policy.id,this.groupedScales)]]))}));
    const values=derivedThreats.flatMap(threat=>Object.values(threat.replay).flat()).filter(finite),lo=Math.min(0,...values),hi=Math.max(100,...values);
    const modeNames=Object.keys(sources).sort(),label=modeNames.join(' + '),base=first.data;
    this.data={...base,id:`grouped-routing:${modeNames.join('+')}`,synthetic:synthetic===true||base.synthetic===true,
      policies,threats:derivedThreats,capacities,
      selectedContexts:this.contextPairs.map(context=>({id:context.id,held:{...context.held},scales:[...context.declaredScales]})),
      context:{...base.context,replay:label,horizon:'Recorded descriptive horizon schedule'},heldContext:omit(base.heldContext,['cap_type','replay']),
      sourceSummary:{kind:'exact-routing-group',replays:modeNames,collections:Object.fromEntries(Object.entries(sources).map(([replay,model])=>[replay,{id:model._role,...model.data.sourceSummary}])),method:{replay:this.replayMethod,scale:METHODS.scale,context:METHODS.context}},
      sources:{...base.sources,collection:`Exact ${label} routing cohort`,aggregation_method:`${this.replayMethod} ${METHODS.scale} ${METHODS.context}`},
      metricLabel:base.metricLabel,aggregationSemantics:`${this.replayMethod} ${METHODS.scale} ${METHODS.context}`,
      memberSemantics:`Original ${label} source members retain their collection, context, scale and source identity.`,
      inferenceBoundary:'Descriptive matched routing endpoints only; no independent repeats, causal effect, physical delivery, service equity or formal regret.',
      scales:{...base.scales,replay:[lo,hi],medium:[lo,Math.max(1,Math.ceil(hi*1.05))],delta:Math.max(1,hi-lo),plane:Math.max(1,hi-lo),mediumGap:Math.max(1,hi-lo),mediumMargin:1}};
    this.applied={threats:first.applied.threats.filter(id=>threats.some(threat=>threat.id===id)),
      policies:first.applied.policies.filter(id=>policies.some(policy=>policy.id===id)),capacities:[...capacities]};
    this.draft=structuredClone(this.applied);this.view=view;this._role='grouped-routing';
    this.reference=first.reference;this.mediumReference=first.mediumReference;this.contrast=first.contrast;
    this.focus=first.focus;this.fingerprintThreat=first.fingerprintThreat;this.fingerprintPolicy=first.fingerprintPolicy;
    this.mediumThreat=first.mediumThreat;this.mediumPolicy=first.mediumPolicy;this.coordinate=capacities.includes(first.coordinate)?first.coordinate:capacities[0]??null;
    this.threatScope=first.threatScope;this.mediumThreatScope=first.mediumThreatScope;this.capacityScope='all';this.responseMetric=first.responseMetric??'performance';
    this.experimentFilter=first.experimentFilter;this.experimentProjection=first.experimentProjection;
  }

  #mediumFor(threat,policy,scales=this.scaleGrouping==='grouped'?this.groupedScales:this.positions){
    return strictMean(this.contextPairs.map(context=>strictMean(scales.map(scale=>this.cells.get(cellKey(context.id,threat,policy,scale))?.value??null))));
  }
  get recordedObservationMode(){return this.view==='medium';}
  replayValue(policy,capacity,threat=this.focused){
    if(capacity!==null)return super.replayValue(policy,capacity,threat);
    if(this.scaleGrouping!=='grouped')return null;
    return threat?.derived?strictMean(this.threats.map(item=>this.#mediumFor(item.id,policy))):
      threat?this.#mediumFor(threat.id,policy):null;
  }
  get observationMode(){return this.view==='medium'?{kind:'recorded-endpoint-observations',label:'Matched recorded endpoint observations',
    selectedScales:[...(this.scaleGrouping==='grouped'?this.groupedScales:this.positions)],contexts:this.data.selectedContexts,method:`${this.replayMethod} ${METHODS.scale} ${METHODS.context}`,
    boundary:this.data.inferenceBoundary}:null;}
  setView(name){if(!['response','patterns','medium'].includes(name))return false;this.view=name;return true;}
  mediumValue(threat,policy){if(!threat)return null;return threat.derived?strictMean(this.threats.map(item=>this.#mediumFor(item.id,policy))):this.#mediumFor(threat.id,policy);}
  aggregatePoint(policy,capacity,metric='replay'){
    if(metric!=='medium')return super.aggregatePoint(policy,capacity,metric);
    const members=this.threats.map(threat=>({threatId:threat.id,threat:threat.name,mean:this.#mediumFor(threat.id,policy),context_support:this.contextSupport(threat,policy,null)}));
    const value=strictMean(members.map(member=>member.mean));
    return {value,available:members.filter(member=>member.mean!==null).length,expected:members.length,complete:value!==null,
      members,method:`${this.replayMethod} ${METHODS.scale} ${METHODS.context}`,memberSemantics:this.data.memberSemantics,
      inferenceBoundary:this.data.inferenceBoundary};
  }
  #cells(threat,policy,capacity){
    const threats=threat?.derived?this.threats:threat?[threat]:[];
    return threats.flatMap(item=>this.contextPairs.map(context=>({threat:item,context,
      cells:(capacity===null?(this.scaleGrouping==='grouped'?this.groupedScales:this.positions):[capacity]).map(scale=>this.cells.get(cellKey(context.id,item.id,policy,scale)))})));
  }
  contextSupport(threat,policy,capacity){
    const threatCount=threat?.derived?this.threats.length:1;
    const strata=this.#cells(threat,policy,capacity).map(({threat:item,context,cells})=>{
      const value=strictMean(cells.map(cell=>cell?.value??null));
      return {threatId:item.id,context_id:context.id,held_context:{...context.held},member_count:cells.reduce((sum,cell)=>sum+Object.values(cell?.modes??{}).reduce((n,mode)=>n+mode.memberCount,0),0),
        finite_members:cells.reduce((sum,cell)=>sum+Object.values(cell?.modes??{}).reduce((n,mode)=>n+mode.rows.filter(row=>finite(row.efficiency)).length,0),0),
        selected_scales:cells.map(cell=>cell?.scale),scales:cells.map(cell=>({scale:cell?.scale,value:cell?.value??null,
          replays:Object.fromEntries(Object.entries(cell?.modes??{}).map(([replay,mode])=>[replay,{value:mode.value,memberCount:mode.memberCount,sourceId:mode.sourceId,collectionId:mode.collectionId}]))})),
        mean:value,weight:this.contextPairs.length&&threatCount?1/(this.contextPairs.length*threatCount):null};
    });
    const value=strictMean(strata.map(stratum=>stratum.mean));
    return {method:`${this.replayMethod} ${METHODS.scale} ${METHODS.context}`,selected_strata:strata.length,
      available_strata:strata.filter(stratum=>stratum.mean!==null).length,complete:value!==null,value,strata};
  }
  _support(threat,policy,capacity){
    const contexts=this.contextPairs.length,scales=capacity===null?(this.scaleGrouping==='grouped'?this.groupedScales.length:this.positions.length):1,replays=Object.keys(this.originalSources).length,
      threats=threat?.derived?this.threats.length:1;
    return this.#cells(threat,policy,capacity).flatMap(({threat:item,context,cells})=>cells.flatMap(cell=>Object.entries(cell?.modes??{}).flatMap(([replay,mode])=>
      mode.rows.map(row=>({...this.originalSources[replay]._evidence(row),replay,collectionId:mode.collectionId,
        sourceId:mode.sourceId,aggregation_scope:{threat:item.id,context:context.id,scale:cell.scale,replay},
        aggregation_weight:contexts&&scales&&threats&&mode.rows.length?1/(threats*contexts*scales*replays*mode.rows.length):null,
        aggregation_complete:cell.complete,aggregation_method:cell.method})))));
  }
  source(threat,policy,capacity){if(this.view==='medium')return this.mediumSource(threat,policy);
    return previewEvidence({synthetic:this.data.synthetic===true,source:this.data.sourceSummary,context:this.data.context,held_context:this.data.heldContext,
      threat:threat?.name??null,policy:this.data.policies.find(item=>item.id===policy)?.name??policy,capacity,
      value:this.replayValue(policy,capacity,threat),unit:this.data.metricLabel,inputs:this._support(threat,policy,capacity),
      context_aggregation:this.contextSupport(threat,policy,capacity),selected_contexts:this.data.selectedContexts,
      method:`${this.replayMethod} ${METHODS.context}`,validation:this.data.inferenceBoundary});}
  mediumSource(threat,policy){const reference=this.mediumReferencePolicy,row=this.mediumComparison(threat,this.data.policies.find(item=>item.id===policy));
    return previewEvidence({synthetic:this.data.synthetic===true,source:this.data.sourceSummary,context:this.data.context,held_context:this.data.heldContext,
      threat:threat?.name??null,policy,value:row.value,reference:reference?.id??null,referenceValue:row.referenceValue,
      gap:row.gap,gapUnit:'percentage points',unit:this.data.metricLabel,selected_scales:[...(this.scaleGrouping==='grouped'?this.groupedScales:this.positions)],
      inputs:{policy:this._support(threat,policy,null),reference:reference?this._support(threat,reference.id,null):[]},
      context_aggregation:{policy:this.contextSupport(threat,policy,null),reference:reference?this.contextSupport(threat,reference.id,null):null},
      method:`${this.replayMethod} ${METHODS.scale} ${METHODS.context}`,validation:this.data.inferenceBoundary});}
  fingerprintSource(point=this.selectedFingerprint){const evidence=super.fingerprintSource(point);return evidence?{...evidence,
    synthetic:this.data.synthetic===true,aggregation_method:`${this.replayMethod} ${METHODS.context}`,validation:this.data.inferenceBoundary}:null;}
  responseProgression({includeReference=false}={}){
    const scales=[...(this.scaleGrouping==='grouped'?this.groupedScales:this.visiblePositions)].sort((a,b)=>a-b);
    if(this.scaleGrouping==='ungrouped'&&scales.length!==1)return {kind:'scale',coordinates:scales,label:'Configured replay multiplier · exact matched cohort'};
    const schedule=Object.values(this.originalSources).every(model=>hasVerifiedHorizonSchedule(model.bundle.collections[model._role]));
    const fields=Object.keys(this.contextPairs[0]?.held??{}).filter(field=>field!=='frames'&&!(schedule&&field==='experiment'));
    const signature=context=>canonical(fields.map(field=>context.held[field]));
    const anchors=[...new Map(this.contextPairs.map(context=>[signature(context),context.held]))];
    const contexts=this.contextPairs.filter(context=>finite(Number(context.held.frames)));
    const coordinates=[...new Set(contexts.map(context=>Number(context.held.frames)))].sort((a,b)=>a-b);
    const policies=includeReference?this.data.policies.filter(policy=>this.applied.policies.includes(policy.id)||policy.id===this.reference):this.policies;
    const threats=this.visibleThreats,series=policies.map(policy=>({policy,points:coordinates.map(frame=>{
      const recordedAtFrame=contexts.filter(context=>Number(context.held.frames)===frame);
      const groups=threats.map(threat=>({threatId:threat.id,strata:recordedAtFrame.map(context=>{
        const cells=scales.map(scale=>this.cells.get(cellKey(context.id,threat.id,policy.id,scale)));
        const value=strictMean(cells.map(cell=>cell?.value??null));
        return {held:{...context.held},contextIds:[context.id],value,cells,
          members:cells.flatMap(cell=>Object.values(cell?.modes??{}).flatMap(mode=>mode.rows))};
      })}));
      const value=strictMean(groups.map(group=>strictMean(group.strata.map(stratum=>stratum.value))));
      const strata=groups.flatMap(group=>group.strata);
      return {frame,value,state:value===null?'incomplete-source-support':'source-backed',groups,
        support:{available:strata.filter(stratum=>stratum.value!==null).length,expected:strata.length}};
    })}));
    const values=series.flatMap(item=>item.points.map(point=>point.value)).filter(finite);
    const selected=coordinates.includes(this.responseFrame)?this.responseFrame:
      coordinates.includes(Number(this.data.heldContext.frames))?Number(this.data.heldContext.frames):coordinates[0]??null;
    const movements=series.flatMap(item=>item.points.slice(1).flatMap((point,index)=>{
      const before=item.points[index];return point.value===null||before.value===null?[]:[{policy:item.policy,from:before.frame,to:point.frame,delta:point.value-before.value}];
    }));
    return {kind:'horizon',scale:scales.length===1?scales[0]:null,selectedScales:scales,coordinates,selected,series,movements,
      domain:[Math.min(0,...values),Math.max(100,...values)],
      label:scales.length===1?`Recorded horizon (frames) · multiplier ×${scales[0]} held`:'Recorded horizon (frames) · equal selected-multiplier mean',
      method:`${this.replayMethod} ${METHODS.scale} ${METHODS.context}`,
      boundary:'Descriptive matched endpoint horizon response. Each horizon mean uses only exact selected source contexts recorded at that horizon. Run identities are retained; positions are not independent repeats or within-run learning.',
      pinnedContext:{...this.data.heldContext},strata:anchors.map(([,held])=>Object.fromEntries(fields.map(field=>[field,held[field]])))};
  }
  responseHorizonSource(frame,policyId=null){const plot=this.responseProgression();
    if(plot.kind!=='horizon'||!plot.coordinates.includes(frame)||policyId!==null&&!this.policies.some(policy=>policy.id===policyId))return null;
    const replays=Object.keys(this.originalSources).length;
    return previewEvidence({synthetic:this.data.synthetic===true,source:this.data.sourceSummary,frame,
      selectedScales:plot.selectedScales,method:plot.method,boundary:plot.boundary,
      points:plot.series.filter(series=>policyId===null||series.policy.id===policyId).map(series=>{
        const point=series.points.find(item=>item.frame===frame);
        const groups=point.groups.map(group=>({threatId:group.threatId,strata:group.strata.map(stratum=>{
          const members=stratum.cells.flatMap(cell=>Object.entries(cell?.modes??{}).flatMap(([replay,mode])=>
            mode.rows.map(row=>({...this.originalSources[replay]._evidence(row),replay,collectionId:mode.collectionId,
              sourceId:mode.sourceId,aggregation_scope:{threat:group.threatId,context:stratum.contextIds[0],scale:cell.scale,replay},
              aggregation_weight:point.groups.length&&group.strata.length&&stratum.cells.length&&replays&&mode.rows.length?
                1/(point.groups.length*group.strata.length*stratum.cells.length*replays*mode.rows.length):null,
              aggregation_complete:cell.complete,aggregation_method:cell.method}))));
          return {held:stratum.held,contextIds:stratum.contextIds,value:stratum.value,members};
        })}));
        const members=groups.flatMap(group=>group.strata.flatMap(stratum=>stratum.members));
        const weightSum=members.reduce((sum,member)=>sum+(member.aggregation_weight??0),0);
        const weightedValue=point.value===null?null:members.reduce((sum,member)=>sum+member.efficiency*member.aggregation_weight,0);
        return {policy:series.policy.id,value:point.value,unit:this.data.metricLabel,state:point.state,support:point.support,
          weights:{threat:point.groups.length?1/point.groups.length:null,context_at_horizon:point.groups[0]?.strata.length?1/point.groups[0].strata.length:null,
            multiplier:plot.selectedScales.length?1/plot.selectedScales.length:null,replay:replays?1/replays:null},
          weightSum,weightedValue,groups};
      })});}
  get coverageText(){return `${this.threats.length} selected threats · ${this.policies.length} selected models · ${this.positions.length} recorded multiplier coordinates; ${this.groupedScales.length} compatible across selected source contexts · ${this.contextPairs.length} exact context strata · ${this.replayMethod} ${METHODS.scale} ${METHODS.context}`;}
}

export function createRoutingGrouping({sources,scaleGrouping='ungrouped',view='response',synthetic=false}={}){
  return new GroupedRoutingModel({sources,scaleGrouping,view,synthetic});
}
