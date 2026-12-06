// Prepared routing publication -> transient Overview/Explorer facts. This model
// reads the verified DTO only; it does not reconstruct a historical registry.
const copy=value=>structuredClone(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const unique=values=>[...new Set(values)];
const text=value=>String(value??'');
const key=(collectionId,contextId)=>JSON.stringify([collectionId,contextId]);
const fields=collection=>Object.fromEntries(collection.member_columns.map((field,index)=>[field,index]));
const member=(columns,values)=>Object.fromEntries(Object.entries(columns).map(([field,index])=>[field,values[index]]));
const axisMap={foundation:'tier',replay:'replay',capacity:'capacity',allocator:'allocator',environment:'environment'};
const match=(value,expected)=>expected===undefined||expected===null||expected===''||expected==='all'
  ||(Array.isArray(value)?value.some(item=>String(item)===String(expected)):String(value)===String(expected));
const canonical=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?`[${value.map(canonical).join(',')}]`:
  `{${Object.keys(value).sort().map(name=>`${JSON.stringify(name)}:${canonical(value[name])}`).join(',')}}`;
// Saved env_type is a broad source label, while each outcome already retains
// its actual threat and run/horizon. Keep the label as provenance, not as an
// analytical split that strands one selected multiplier in a separate card.
const analyticalKeys=value=>Object.fromEntries(Object.entries(value??{}).filter(([name])=>
  !['cap_type','replay','env_type','environment'].includes(name)));
const strictMean=values=>values.length&&values.every(finite)?values.reduce((sum,value)=>sum+value,0)/values.length:null;
const scaleValue=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))?Number(value):null;
const sourceMode=(collection,context,record)=>collection.source_group?.cap_type??context?.held?.cap_type??record.dimensions?.replay??null;
const modeOrder=(a,b)=>(a==='Tb'?0:a==='T'?1:2)-(b==='Tb'?0:b==='T'?1:2)||String(a).localeCompare(String(b));

export class PreparedRoutingCatalogModel {
  constructor({metadata,contextIndex=metadata?.experiments,projection}={}){
    const bundle=projection?.payload??projection;
    if(metadata?.purpose!=='routing'||!Array.isArray(contextIndex)||!bundle||bundle.schema!=='rcc-local-source-view-v1'
      ||bundle.synthetic!==false||!bundle.collections||typeof bundle.collections!=='object')
      throw new TypeError('An exact prepared routing publication and endpoint index are required.');
    this.mode='prepared-routing';this.available=true;this.errors={};
    this.metadata=metadata;this.contextIndex=contextIndex;this.bundle=bundle;
    this.recordsById=new Map(contextIndex.map(record=>[record.id,record]));
    if(this.recordsById.size!==contextIndex.length)throw new Error('Prepared routing index has duplicate record IDs.');
    this.bindingById=new Map(Object.entries(bundle.record_bindings??{}));
    this.refsById=new Map();
    for(const ref of metadata.sourceRefs??[]){
      if(!ref?.objectId)continue;
      if(!this.refsById.has(ref.objectId))this.refsById.set(ref.objectId,[]);
      this.refsById.get(ref.objectId).push(ref);
    }
    this.memberById=new Map();this.membersByContext=new Map();
    for(const [collectionId,collection] of Object.entries(bundle.collections)){
      if(!Array.isArray(collection?.member_columns)||!Array.isArray(collection?.members)||!Array.isArray(collection?.contexts))
        throw new TypeError('Prepared routing collection has no exact member and context contract.');
      const columns=fields(collection);
      for(const values of collection.members){
        if(!Array.isArray(values)||values.length!==collection.member_columns.length)throw new Error('Prepared routing member column mismatch.');
        const row={...member(columns,values),collectionId};
        const contextKey=key(collectionId,row.context);
        if(!this.membersByContext.has(contextKey))this.membersByContext.set(contextKey,[]);
        this.membersByContext.get(contextKey).push(row);
        for(const id of row.preparedRecordIds??[]){
          if(this.memberById.has(id))throw new Error('Prepared routing record maps to multiple source members.');
          this.memberById.set(id,row);
        }
      }
    }
    // The binding/index pair is exact for a real prepared publication. Example
    // context records have their own sourceRefs and use context-level members.
    if(metadata.synthetic!==true&&contextIndex.some(record=>!this.bindingById.has(record.id)||!this.memberById.has(record.id)))
      throw new Error('Prepared routing index lacks exact source/member bindings.');
  }
  #selectedRecords(filters={}){
    const source=this.experimentFilter?.select(this.contextIndex)??this.contextIndex;
    return source.filter(record=>Object.entries(filters).every(([axis,value])=>match(record.dimensions?.[axisMap[axis]??axis],value)));
  }
  #members(record){
    const exact=this.memberById.get(record.id);
    return exact?[exact]:this.membersByContext.get(key(record.collectionId,record.contextId))??[];
  }
  #refs(record){return record.sourceRefs??this.refsById.get(record.id)??[];}
  #entry(record){
    const dimensions=record.dimensions??{},members=this.#members(record),binding=this.bindingById.get(record.id)??null;
    return {id:record.id,label:record.label??this.bundle.collections[record.collectionId]?.label??record.id,
      population:record.population,kind:record.kind,grain:record.grain??null,collectionId:record.collectionId,
      contextId:record.contextId,dimensions:copy(dimensions),tier:dimensions.tier??null,replay:dimensions.replay??null,
      capacity:dimensions.capacity??null,allocator:dimensions.allocator??null,environment:dimensions.environment??null,
      horizon:dimensions.horizon??null,run:dimensions.run??null,policy:dimensions.policy??null,threat:dimensions.threat??null,
      memberCount:members.length,finiteEfficiencyCount:members.filter(row=>finite(row.efficiency)).length,
      sourceRefs:copy(this.#refs(record)),routingBinding:copy(binding)};
  }
  select(filters={},query=''){
    const search=text(query).trim().toLocaleLowerCase();
    return this.#selectedRecords(filters).filter(record=>!search||[
      record.id,record.label,record.population,record.collectionId,record.contextId,
      ...Object.values(record.dimensions??{}).flat()
    ].some(value=>text(value).toLocaleLowerCase().includes(search))).map(record=>this.#entry(record));
  }
  // Presentation only. The applied ExperimentFilter determines the exact
  // original records; grouping never changes select(), summary() or exports.
  sourceCollectionComparisons(){
    const groups=new Map();
    for(const record of this.#selectedRecords()){
      const collection=this.bundle.collections[record.collectionId];
      if(!collection)continue;
      const context=collection.contexts.find(item=>item.id===record.contextId);
      const replay=sourceMode(collection,context,record);
      if(!['T','Tb'].includes(replay))continue;
      const allocator=record.dimensions?.allocator??collection.source_group?.allocator??'Not recorded';
      if(!groups.has(allocator))groups.set(allocator,{allocator,replays:new Map()});
      const group=groups.get(allocator);
      if(!group.replays.has(replay))group.replays.set(replay,{records:new Set(),contexts:new Set(),members:new Map(),sourceKeys:new Set(),policies:new Set(),threats:new Set(),scales:new Set(),clocks:new Set()});
      const mode=group.replays.get(replay);
      mode.records.add(record.id);mode.contexts.add(key(record.collectionId,record.contextId));mode.sourceKeys.add(record.collectionId);
      for(const id of collection.policies??[])mode.policies.add(typeof id==='object'?id.id:id);
      for(const id of collection.expected_threats??[])mode.threats.add(typeof id==='object'?id.id:id);
      mode.clocks.add(collection.source_recorded_at??null);
      for(const row of this.#members(record)){
        mode.members.set(canonical([record.collectionId,row.record??row.source_locator??row]),row);
        const scale=scaleValue(row.scale??record.dimensions?.capacity);if(scale!==null)mode.scales.add(scale);
      }
    }
    return [...groups.values()].sort((a,b)=>String(a.allocator).localeCompare(String(b.allocator),'en',{numeric:true,sensitivity:'base'})).map(group=>({allocator:group.allocator,
      replays:Object.fromEntries([...group.replays].map(([replay,data])=>{const members=[...data.members.values()];return [replay,{
        preparedRecords:data.records.size,records:members.length,contexts:data.contexts.size,policies:data.policies.size,threats:data.threats.size,
        knownEfficiencies:members.filter(row=>finite(row.efficiency)).length,missingEfficiencies:members.filter(row=>!finite(row.efficiency)).length,
        trueZeros:members.filter(row=>row.efficiency===0).length,scales:[...data.scales].sort((a,b)=>a-b),sourceKeys:[...data.sourceKeys],sourceClocks:[...data.clocks]
      }];}))
    }));
  }
  overviewGrouping({replayGrouping='grouped',scaleGrouping='grouped',appliedReplay='__all__',hiddenReplays=['T']}={}){
    if(!['grouped','separate'].includes(replayGrouping)||!['grouped','ungrouped'].includes(scaleGrouping))
      throw new TypeError('Unknown routing Overview grouping mode.');
    const selected=this.#selectedRecords(),selectedIds=new Set(selected.map(record=>record.id));
    const cohorts=new Map(),collectionInfo=new Map(),selectedModes=new Set();
    for(const [id,collection] of Object.entries(this.bundle.collections)){
      const sourceGroup=collection.source_group&&typeof collection.source_group==='object'&&!Array.isArray(collection.source_group)?collection.source_group:null;
      const held=sourceGroup?analyticalKeys(sourceGroup):{original_collection:id};
      const signature=canonical(held);
      collectionInfo.set(id,{collection,held,signature,contexts:new Map(collection.contexts.map(context=>[context.id,context]))});
      if(!cohorts.has(signature))cohorts.set(signature,{held,signature,collections:new Set(),declaredModes:new Set(),records:[],members:[]});
      const cohort=cohorts.get(signature);cohort.collections.add(id);
      if(['T','Tb'].includes(sourceGroup?.cap_type))cohort.declaredModes.add(sourceGroup.cap_type);
    }
    for(const record of selected){
      const info=collectionInfo.get(record.collectionId);if(!info)continue;
      const cohort=cohorts.get(info.signature),context=info.contexts.get(record.contextId),mode=sourceMode(info.collection,context,record)??
        (record.collectionId==='medium'?'literal-medium':'unclassified');
      if(['T','Tb'].includes(mode)){
        cohort.declaredModes.add(mode);selectedModes.add(mode);
      }
      cohort.records.push({...record,_overviewMode:mode});
      for(const row of this.#members(record))cohort.members.push({recordId:record.id,collectionId:record.collectionId,contextId:record.contextId,
        mode,scale:scaleValue(row.scale??record.dimensions?.capacity),row,held:analyticalKeys(context?.held),
        policy:row.policy??record.dimensions?.policy,threat:row.threat??record.dimensions?.threat});
    }
    const hidden=new Set(Array.isArray(hiddenReplays)?hiddenReplays:[]),replayOptions=[...selectedModes].sort(modeOrder).map(mode=>({mode,
      visible:appliedReplay===mode||selectedModes.size===1||!hidden.has(mode)}));
    const groups=[];
    for(const cohort of [...cohorts.values()].filter(item=>item.records.length).sort((a,b)=>a.signature.localeCompare(b.signature))){
      const modes=(['T','Tb'].includes(appliedReplay)?[appliedReplay]:
        [...cohort.declaredModes].filter(mode=>['T','Tb'].includes(mode))).sort(modeOrder);
      const actualModes=[...new Set(cohort.members.map(item=>item.mode))].sort(modeOrder);
      const selectedReplayModes=modes.length?modes:actualModes.length?actualModes:['unclassified'];
      const allScales=unique(cohort.members.map(item=>item.scale).filter(finite)).sort((a,b)=>a-b);
      const replaySlices=replayGrouping==='grouped'?[selectedReplayModes]:selectedReplayModes.map(mode=>[mode]);
      const scaleSlices=scaleGrouping==='grouped'?[allScales]:allScales.map(scale=>[scale]);
      if(!scaleSlices.length)scaleSlices.push([]);
      const attrs=cohort.held,extras=Object.entries(attrs).filter(([name])=>!['family','allocator','env_type','environment','runs','base_frames','frame_step','original_collection'].includes(name));
      for(const replayModes of replaySlices)for(const scales of scaleSlices){
        const groupMembers=cohort.members.filter(item=>replayModes.includes(item.mode)&&(!scales.length||scales.includes(item.scale)));
        const recordIds=new Set(groupMembers.map(item=>item.recordId));
        const groupRecords=cohort.records.filter(record=>recordIds.has(record.id));
        if(!groupRecords.length)continue;
        const recordedEnvironmentLabels=unique(groupRecords.flatMap(record=>{
          const info=collectionInfo.get(record.collectionId),held=info?.contexts.get(record.contextId)?.held;
          return [info?.collection.source_group?.env_type,info?.collection.source_group?.environment,held?.env_type,held?.environment]
            .filter(label=>label!=null&&label!=='').map(String);
        })).sort();
        const contextLabel=[attrs.family??(attrs.original_collection?this.bundle.collections[attrs.original_collection]?.label:'Recorded source'),
          `allocator ${attrs.allocator??'not recorded'}`,
          `recorded environment labels ${recordedEnvironmentLabels.join(' / ')||'not recorded'}`,
          attrs.runs==null?'schedule not recorded':`${attrs.runs} original positions`,
          attrs.base_frames==null&&attrs.frame_step==null?'frames not recorded':`base ${attrs.base_frames??'?'} · step ${attrs.frame_step??'?'}`,
          ...extras.map(([name,value])=>`${name} ${typeof value==='object'?canonical(value):value}`)].join(' · ');
        const learnerMembers=groupMembers.filter(item=>item.row.role!=='reference'&&item.policy!=null&&item.threat!=null);
        const strata=new Map();
        for(const item of learnerMembers){
          const identity=canonical([item.held,item.threat,item.policy]);
          if(!strata.has(identity))strata.set(identity,new Map());
          const byReplay=strata.get(identity);
          if(!byReplay.has(item.mode))byReplay.set(item.mode,new Map());
          const byScale=byReplay.get(item.mode);
          if(!byScale.has(item.scale))byScale.set(item.scale,[]);
          byScale.get(item.scale).push({value:item.row.efficiency,collectionId:item.collectionId});
        }
        const includedScales=new Set(),scaleGaps=new Map(),stratumValues=[];
        for(const byReplay of strata.values()){
          const eligible=scales.filter(scale=>replayModes.every(mode=>byReplay.get(mode)?.has(scale)));
          for(const scale of scales)if(eligible.includes(scale))includedScales.add(scale);
            else scaleGaps.set(scale,(scaleGaps.get(scale)??0)+1);
          const modeMeans=replayModes.map(mode=>strictMean(eligible.map(scale=>{
            const members=byReplay.get(mode)?.get(scale)??[];
            return unique(members.map(member=>member.collectionId)).length===1?strictMean(members.map(member=>member.value)):null;
          })));
          stratumValues.push(strictMean(modeMeans));
        }
        const meanEfficiency=strictMean(stratumValues),complete=meanEfficiency!==null;
        const excludedScales=scales.filter(scale=>!includedScales.has(scale));
        const partialScales=scales.filter(scale=>includedScales.has(scale)&&scaleGaps.has(scale));
        const displayReplay=replayGrouping==='grouped'?(replayModes.length>1?'T + Tb mean':replayModes[0]):replayModes[0];
        const matchedScales=scales.filter(scale=>includedScales.has(scale));
        const displayScale=scaleGrouping==='grouped'?(matchedScales.length>1?`mean of ${matchedScales.map(scale=>'×'+scale).join(' / ')}`:matchedScales.length?'×'+matchedScales[0]:'no matched scale'):
          scales.length?'×'+scales[0]:'scale not recorded';
        const visible=replayGrouping==='grouped'||!['T','Tb'].includes(displayReplay)||appliedReplay===displayReplay||
          selectedModes.size===1||!hidden.has(displayReplay);
        const method=`Strict original nonreference policy-member means within exact held context, threat, policy, replay and multiplier cells; ${
          scaleGrouping==='grouped'?'equal compatible multiplier-cell means within each exact stratum':'one original multiplier per group'}; ${
          replayGrouping==='grouped'&&replayModes.length===2?'0.5 T + 0.5 Tb with both matched replay cells required':
            replayGrouping==='grouped'?'one declared replay mode, weight 1':'replay modes remain separate'}; equal complete exact-stratum means. Saved broad environment labels are provenance, while actual threat, policy, run/horizon and all other recorded source-group fields remain matched; distinct original collections are never pooled within one exact cell. Unmatched or nonfinite required cells are unavailable; original horizons are descriptive schedule positions. No unrecorded physics equivalence is inferred.`;
        groups.push({key:canonical([cohort.signature,replayModes,scales]),label:`${contextLabel} · replay ${displayReplay} · multiplier ${displayScale}`,
          allocator:attrs.allocator??null,replays:[...replayModes],scales:[...scales],preparedRecords:new Set(groupRecords.map(record=>record.id)).size,
          contexts:new Set(groupRecords.map(record=>key(record.collectionId,record.contextId))).size,
          policies:new Set(learnerMembers.map(item=>item.policy)).size,threats:new Set(learnerMembers.map(item=>item.threat)).size,
          knownEfficiencies:learnerMembers.filter(item=>finite(item.row.efficiency)).length,
          missingEfficiencies:learnerMembers.filter(item=>!finite(item.row.efficiency)).length,
          trueZeros:learnerMembers.filter(item=>item.row.efficiency===0).length,
          meanEfficiency,sourceKeys:[...new Set(groupRecords.map(record=>record.collectionId))],
          recordedEnvironmentLabels,complete,visible,method,
          excludedScales,partialScales,support:{selectedStrata:stratumValues.length,completeStrata:stratumValues.filter(finite).length,
            selectedPreparedRecords:selectedIds.size,sourceMemberCount:groupMembers.length}});
      }
    }
    return {groups,replayOptions,replayGrouping,scaleGrouping,
      method:'Descriptive Oracle-relative learner efficiency (%) from selected exact prepared source members. Counts are unique source support totals; grouped means never treat reference-role blanks as learner zeros or independent trials.'};
  }
  summary(){
    const selected=this.#selectedRecords(),ids=new Set(selected.map(record=>record.id));
    const contexts=new Set(selected.map(record=>key(record.collectionId,record.contextId)));
    const collections=Object.entries(this.bundle.collections).map(([id,collection])=>{
      const rows=collection.members.map(values=>member(fields(collection),values)).filter(row=>{
        if(Array.isArray(row.preparedRecordIds)&&row.preparedRecordIds.length)return row.preparedRecordIds.some(recordId=>ids.has(recordId));
        return contexts.has(key(id,row.context));
      });
      const index=selected.filter(record=>record.collectionId===id);
      return {key:id,label:collection.label??collection.source_id??id,grain:collection.grain??null,
        records:rows.length,preparedRecords:index.length,contexts:unique(index.map(record=>record.contextId)).length,
        policies:collection.policies?.length??0,threats:collection.expected_threats?.length??0,
        knownEfficiencies:rows.filter(row=>finite(row.efficiency)).length,
        missingEfficiencies:rows.filter(row=>!finite(row.efficiency)).length,
        trueZeros:rows.filter(row=>row.efficiency===0).length,sourceId:collection.source_id??null,
        sourceHash:collection.source_sha256??null,sourcePath:collection.source_path??null,
        sourceRecordedAt:collection.source_recorded_at??null,
        scales:unique(collection.contexts.flatMap(context=>context.scales??[])).sort((a,b)=>a-b)};
    }).filter(collection=>collection.preparedRecords>0);
    return {mode:this.mode,dataset:{id:this.metadata.datasetId,revision:this.metadata.revision,
        label:this.metadata.label??null,synthetic:this.metadata.synthetic===true,
        publicationRef:copy(this.metadata.publicationRef??null)},
      coverage:{...copy(this.metadata.coverage??{}),selectedRecords:selected.length,
        totalIndexedRecords:this.contextIndex.length,selectedCollections:collections.length},
      capabilities:copy(this.metadata.capabilities??{}),metricContracts:copy(this.metadata.metricContracts??{}),
      collections,execution:{current:false,status:'NOT_CAPTURED',observedAt:null,
        scope:'Published prepared routing observations; this view does not inspect live jobs or infer archive completeness.'},
      errors:{},feeds:[],boundaries:[
        'Original saved endpoint observations are descriptive; run positions and horizons are not independent repeated trials.',
        'Oracle-normalized efficiency is not physical delivery, service access, formal regret or a causal effect.',
        'Prepared publication and technical validation do not establish manuscript acceptance or current execution.'
      ]};
  }
  filterOptions(){
    return Object.entries(axisMap).map(([key,axis])=>({key,label:key==='capacity'?'Replay multiplier':key[0].toUpperCase()+key.slice(1),
      options:unique(this.contextIndex.flatMap(record=>Array.isArray(record.dimensions?.[axis])?record.dimensions[axis]:[record.dimensions?.[axis]])
        .filter(value=>value!==null&&value!==undefined)).map(value=>({value:String(value),label:String(value)}))}))
      .filter(option=>option.options.length);
  }
  #evidence(record){
    const entry=this.#entry(record),collection=this.bundle.collections[record.collectionId];
    return {mode:this.mode,record:entry,memberSupport:copy(this.#members(record)),
      binding:copy(this.bindingById.get(record.id)??null),sourceRefs:entry.sourceRefs,
      collection:{id:record.collectionId,label:collection?.label??null,sourceId:collection?.source_id??null,
        sourceSha256:collection?.source_sha256??null},
      datasetId:this.metadata.datasetId,revision:this.metadata.revision,
      boundary:'Exact prepared member/source evidence; no live execution, independent repeat or causal claim.'};
  }
  evidence(id){
    const record=this.#selectedRecords().find(item=>item.id===id);
    if(!record)throw new Error('Unknown or unselected prepared routing record.');
    return this.#evidence(record);
  }
  export(filters={},query=''){
    const rows=this.select(filters,query);
    return {kind:'prepared-routing-evidence',datasetId:this.metadata.datasetId,revision:this.metadata.revision,
      publicationRef:copy(this.metadata.publicationRef??null),filters:copy(filters),query:text(query),
      rows:rows.map(row=>({id:row.id,collectionId:row.collectionId,contextId:row.contextId,
        dimensions:row.dimensions,memberCount:row.memberCount,finiteEfficiencyCount:row.finiteEfficiencyCount})),
      coverage:{selectedRecords:rows.length,totalIndexedRecords:this.contextIndex.length},
      recordPayload:'The scoped export stream carries each exact selected prepared record, including its outcome, source references and routing binding. This view snapshot pins the selection roster without duplicating those records.',
      boundary:'Exact prepared routing selection only; no raw artifact or current execution claim.'};
  }
  collectionSource(id){
    const c=this.bundle.collections[id];if(!c)throw new Error('Unknown prepared routing collection.');
    return {mode:this.mode,id,label:c.label??c.source_id??id,sourceId:c.source_id??null,
      sourceSha256:c.source_sha256??null,sourcePath:c.source_path??null,sourceGroup:copy(c.source_group??null),
      sourceFacts:copy(c.source_facts??null),sourceArtifacts:copy(c.source_artifacts??null),
      grain:c.grain??null,heldContextFields:copy(c.held_context_fields??[]),
      contexts:copy(c.contexts.map(context=>({id:context.id,held:context.held,scales:context.scales}))),
      expectedThreats:copy(c.expected_threats??[]),policies:copy(c.policies??[]),
      memberCount:c.members.length,memberSemantics:c.comparison?.member_semantics??null,
      datasetId:this.metadata.datasetId,revision:this.metadata.revision,
      boundary:'Prepared collection provenance only; original source artifacts remain upstream.'};
  }
}
