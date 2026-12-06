const copy=value=>structuredClone(value);
const mean=values=>values.length?values.reduce((total,value)=>total+value,0)/values.length:null;
const distinct=values=>[...new Set(values)].sort((first,second)=>typeof first==='number'&&typeof second==='number'?first-second:String(first).localeCompare(String(second)));
const median=values=>{const sorted=[...values].sort((first,second)=>first-second),middle=Math.floor(sorted.length/2);return sorted.length?(sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2):null;};
const fields=['allocator','mode','scale','baseFrames','frameStep','scheduleSize','environment','threat','position','horizon','capacity'];
const condition=row=>JSON.stringify(fields.map(field=>row[field]));
const shapes=['circle','square','triangle','diamond','star','pentagon','hexagon','cross','x','bowtie','triangle-down','triangle-left','triangle-right','octagon','asterisk'];
const palette=['#234775','#2865ed','#8250b6','#b97812','#078779','#b14186','#6b6b38','#426a89'];
const metrics={parityGap:{label:'Between-threat reward parity gap (proxy)',unit:'reward/frame',direction:'lower'},minMax:{label:'Min/max threat-group parity (proxy)',unit:'%',direction:'higher'},jain:{label:'Jain threat-group parity (proxy)',unit:'%',direction:'higher'}};
const included=(chosen,value)=>chosen==='all'||chosen===undefined||String(chosen)===String(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);

function fairnessIndices(values,complete){
  const minimum=Math.min(...values),maximum=Math.max(...values);
  const sum=values.reduce((total,value)=>total+value,0),squares=values.reduce((total,value)=>total+value*value,0);
  return {
    parityGap:complete?maximum-minimum:null,
    minMax:complete&&minimum>=0&&maximum>0?100*minimum/maximum:null,
    jain:complete&&minimum>=0&&squares>0?100*sum*sum/(values.length*squares):null
  };
}

function allocatorMatrixRow(allocator,members,expected,metric){
  const groups=new Map();
  let conditions=0;
  for(const score of members){
    conditions+=score.conditions;
    for(const [name,value] of Object.entries(score.groupMeans??{})){
      const count=score.groupCounts?.[name];
      if(!finite(value)||!Number.isSafeInteger(count)||count<1)continue;
      const prior=groups.get(name)??{sum:0,count:0};
      groups.set(name,{sum:prior.sum+value*count,count:prior.count+count});
    }
  }
  const attacks=[...groups].map(([name,{sum,count}])=>({name,value:sum/count,count}));
  const means=attacks.map(attack=>attack.value);
  const complete=means.length>=2&&(allocator==='all'?conditions===expected:members[0]?.complete===true);
  const comparable=complete&&means.every(value=>value>=0);
  const cells=new Map(attacks.map(attack=>{
    const peers=mean(attacks.filter(peer=>peer!==attack).map(peer=>peer.value));
    const percent=comparable?fairnessIndices([attack.value,peers],true).minMax:null;
    return [attack.name,{value:attack.value,count:attack.count,percent}];
  }));
  return {allocator,cells,score:fairnessIndices(means,complete)[metric]};
}

export function allocatorFairnessMatrix(result,{pipelineId,baseline,model,allocator='all',threat='all',metric='parityGap'}={}){
  const scores=result.allScores??result.scores??[];
  const pipelines=distinct(scores.map(score=>score.pipelineId));
  pipelineId=pipelines.find(id=>id===Number(pipelineId))??pipelines.find(id=>id===Number(baseline))??pipelines[0];
  const selected=scores.filter(score=>score.pipelineId===pipelineId);
  const allocators=distinct(selected.map(score=>score.allocator).filter(value=>value&&value!=='all'));
  const threats=distinct(selected.flatMap(score=>Object.keys(score.groupMeans??{})));
  allocator=allocators.includes(allocator)?allocator:'all';
  threat=threats.includes(threat)?threat:'all';
  const grouped=new Map();
  const expected=result.scope?.byPipeline?.find(row=>row.pipelineId===pipelineId)?.conditions;
  for(const score of selected){
    const members=grouped.get(score.model)??[];
    members.push(score);
    grouped.set(score.model,members);
  }
  const rowFor=(name,members)=>allocatorMatrixRow(name,name==='all'?members:members.filter(score=>score.allocator===name),expected,metric);
  const direction=metrics[metric]?.direction==='higher'?-1:1;
  const models=[...grouped].map(([name,members])=>({name,score:rowFor(allocator,members).score}));
  models.sort((first,second)=>{
    if(finite(first.score)&&finite(second.score))return direction*(first.score-second.score)||first.name.localeCompare(second.name);
    return Number(finite(second.score))-Number(finite(first.score))||first.name.localeCompare(second.name);
  });
  model=grouped.has(model)?model:models[0]?.name;
  const visible=allocator==='all'?allocators:[allocator];
  const rowsFor=name=>visible.map(allocatorName=>rowFor(allocatorName,grouped.get(name)));
  const rows=model?rowsFor(model):[];
  const otherModels=models.filter(({name})=>name!==model).slice(0,3).map(({name})=>({name,rows:rowsFor(name)}));
  return {pipelineId,pipelines,model,models,allocator,threat,allocators,threats,columns:threat==='all'?threats:[threat],rows,otherModels};
}

export class PipelineComparisonModel{
  constructor(profiles,{identities,mixedRunCounts=false}={}){
    if(!Array.isArray(profiles)||!profiles.length||profiles.length>50)throw new Error('Bounded prepared comparison profiles required.');
    this.profiles=copy(profiles);
    this.mixedRunCounts=mixedRunCounts;
    const ids=new Set();
    for(const profile of this.profiles){
      if(profile.schema!=='pipeline-fairness-profile/v1'||!Number.isSafeInteger(profile.pipelineId)||profile.pipelineId<1||ids.has(profile.pipelineId)||!Array.isArray(profile.rows)||profile.rows.length>20000)throw new Error('Invalid prepared comparison profile.');
      ids.add(profile.pipelineId);
      const rowIds=new Set(),cells=new Set();
      for(const row of profile.rows){
        const key=JSON.stringify([row.model,condition(row)]);
        if(typeof row.id!=='string'||rowIds.has(row.id)||cells.has(key)||typeof row.model!=='string'||!row.model||!finite(row.rewardPerFrame)||!Number.isSafeInteger(row.captures)||row.captures<1||!Array.isArray(row.sourceRecordIds)||row.sourceRecordIds.length!==row.captures||fields.some(field=>row[field]===undefined||row[field]===null))throw new Error('Exact, finite, unique prepared condition cells required.');
        rowIds.add(row.id);cells.add(key);
      }
    }
    this.pipelineStyles=Object.fromEntries([...this.profiles].sort((first,second)=>first.pipelineId-second.pipelineId).map((profile,index)=>[profile.pipelineId,{color:palette[index%palette.length],label:`P${profile.pipelineId} · ${profile.family}`} ]));
    this.modelShapes=Object.fromEntries(distinct(this.profiles.flatMap(profile=>profile.rows.map(row=>row.model)).filter(model=>model!=='Oracle')).map((model,index)=>[model,shapes[index%shapes.length]]));
    if(identities){
      if(!identities.pipelines||!identities.models)throw new Error('Complete pipeline/model identity registry required.');
      this.pipelineStyles=copy(identities.pipelines);
      this.modelShapes=Object.fromEntries(Object.entries(identities.models).map(([model,value])=>[model,value.shape]));
      if(this.profiles.some(profile=>!/^#[a-f0-9]{6}$/i.test(this.pipelineStyles[profile.pipelineId]?.color??''))||this.profiles.some(profile=>profile.rows.some(row=>row.model!=='Oracle'&&!shapes.includes(this.modelShapes[row.model]))))throw new Error('Selected identities are not registered.');
    }
    const rows=this.profiles.flatMap(profile=>profile.rows);
    this.options={allocators:distinct(rows.map(row=>row.allocator)),modes:distinct(rows.map(row=>row.mode)),scales:distinct(rows.map(row=>row.scale)),threats:distinct(rows.map(row=>row.threat)),models:distinct(rows.map(row=>row.model).filter(model=>model!=='Oracle')),scheduleSizes:distinct(rows.map(row=>row.scheduleSize))};
    this.options.pipelineAllocators=Object.fromEntries(this.profiles.map(profile=>[profile.pipelineId,distinct(profile.rows.map(row=>row.allocator))]));
  }

  query(settings){
    const selected=new Set(settings.pipelines),metric=metrics[settings.metric];
    if(!selected.has(Number(settings.baseline)))throw new Error('Historical baseline must be selected.');
    if(!metric||!['overall','allocators','models','threats'].includes(settings.level)||!['all','top'].includes(settings.view)||![1,3].includes(Number(settings.topK)))throw new Error('Invalid comparison settings.');
    const profiles=this.profiles.filter(profile=>selected.has(profile.pipelineId));
    if(profiles.length!==selected.size)throw new Error('Selected pipeline profile is not loaded.');
    const sharedHorizons=this.mixedRunCounts||settings.scheduleSize==='shared-horizons';
    const matchingCondition=row=>sharedHorizons?JSON.stringify(fields.map(field=>field==='scheduleSize'?null:row[field])):condition(row);
    const eligible=profiles.map(profile=>({...profile,rows:profile.rows.filter(row=>row.model!=='Oracle'&&included(settings.allocator,row.allocator)&&included(settings.mode,row.mode)&&included(settings.scale,row.scale)&&included(settings.threat,row.threat)&&(sharedHorizons||included(settings.scheduleSize,row.scheduleSize)))}));
    let ambiguousCells=0;
    if(sharedHorizons)for(const profile of eligible){
      const cells=new Map();
      for(const row of profile.rows){
        const key=JSON.stringify([row.model,matchingCondition(row)]);
        if(!cells.has(key)){cells.set(key,row);continue;}
        if(!this.mixedRunCounts)throw new Error(`P${profile.pipelineId} has overlapping schedules for the same model and horizon. Select an exact schedule; shared horizons cannot pool these captures.`);
        const previous=cells.get(key);
        if(previous&&(previous.rewardPerFrame!==row.rewardPerFrame||previous.captures!==row.captures||
          JSON.stringify([...previous.sourceRecordIds].sort())!==JSON.stringify([...row.sourceRecordIds].sort()))){
          cells.set(key,null);
          ambiguousCells++;
        }
      }
      if(this.mixedRunCounts)profile.rows=[...cells.values()].filter(Boolean);
    }
    const pools=eligible.map(profile=>new Set(profile.rows.map(matchingCondition)));
    const common=this.mixedRunCounts?null:new Set([...(pools[0]??[])].filter(key=>pools.every(pool=>pool.has(key))));
    const matchingPairs=[];
    if(common?.size===0&&eligible.length>2){
      const baselineIndex=eligible.findIndex(profile=>profile.pipelineId===Number(settings.baseline));
      const baselinePool=pools[baselineIndex];
      for(const [index,pool] of pools.entries()){
        if(index===baselineIndex)continue;
        const smaller=pool.size<baselinePool.size?pool:baselinePool,larger=smaller===pool?baselinePool:pool;
        let count=0;
        const threats=new Set();
        for(const key of smaller)if(larger.has(key)){
          count++;
          threats.add(JSON.parse(key)[7]);
        }
        if(threats.size>=2)matchingPairs.push({pipelineId:eligible[index].pipelineId,matchedConditions:count});
      }
      matchingPairs.sort((first,second)=>second.matchedConditions-first.matchedConditions||first.pipelineId-second.pipelineId);
    }
    const scores=[],threatRows=[],notes=['Model rosters differ. Overall displays model-score distributions, not a universal pipeline winner.','Reward-based group parity is a descriptive proxy, not measured service-access equity. Captures are not independent repetitions.','Historical and recovered results can overlap; they do not establish independent old-framework versus new-framework executions.'];
    const conditionRows=[...(common??new Set(pools.flatMap(pool=>[...pool])))].map(key=>JSON.parse(key));
    const horizons=distinct(conditionRows.map(row=>row[9]));
    if(this.mixedRunCounts)notes.unshift('Each pipeline is scored on its own saved conditions and threat groups. Run counts, frame schedules and capacities do not have to match across pipelines. Differences are descriptive, not effects measured under identical conditions.');
    else if(sharedHorizons)notes.unshift(`Shared horizons only: ${horizons.join(', ')||'none'} frames. Original schedule lengths remain unchanged. Allocator, replay, scale, base, step, environment, threat, run position and capacity must still match exactly; unmatched positions are excluded.`);
    if(this.mixedRunCounts&&ambiguousCells)notes.push(`${ambiguousCells} overlapping model/condition cells have different saved captures or values and were excluded rather than pooled.`);
    for(const [profileIndex,profile] of eligible.entries()){
      const analysisConditions=common??pools[profileIndex];
      const grouped=new Map();
      for(const row of profile.rows){
        if(common&&!common.has(matchingCondition(row))||settings.models?.length&&!settings.models.includes(row.model))continue;
        const key=JSON.stringify([row.model,settings.level==='allocators'?row.allocator:'all']);
        const members=grouped.get(key)??[];members.push(row);grouped.set(key,members);
      }
      for(const members of grouped.values()){
        const first=members[0],allocator=settings.level==='allocators'?first.allocator:'all';
        const expected=allocator==='all'?analysisConditions.size:[...analysisConditions].filter(key=>JSON.parse(key)[0]===allocator).length;
        const groups=new Map();
        for(const row of members){const points=groups.get(row.threat)??[];points.push(row.rewardPerFrame);groups.set(row.threat,points);}
        const groupMeans=Object.fromEntries([...groups].map(([group,values])=>[group,mean(values)]));
        const values=Object.values(groupMeans);
        const complete=members.length===expected&&values.length>=2;
        const {parityGap,minMax,jain}=fairnessIndices(values,complete);
        const id=JSON.stringify([profile.pipelineId,first.model,allocator]);
        const sourceRefs=[{...copy(profile.source),role:'whole-prepared-pipeline',objectId:first.model},...members.map(row=>({artifactRef:copy(profile.source),objectId:row.sourceRecordIds.join(', '),pointer:row.sourceRecordIds.map(recordId=>'/records/'+recordId.replace(/~/g,'~0').replace(/\//g,'~1')).join(', '),role:'prepared-original-captures'}))];
        const score={id,pipelineId:profile.pipelineId,family:profile.family,model:first.model,allocator,score:{parityGap,minMax,jain}[settings.metric],parityGap,minMax,jain,complete,
          reason:!complete?`Need complete ${this.mixedRunCounts?'within-pipeline':'common'} support and at least two threat groups (${members.length}/${expected} conditions, ${values.length} groups).`:({parityGap,minMax,jain}[settings.metric]===null?'This index is undefined for all-zero or negative group outcomes.':null),
          meanRewardPerFrame:mean(members.map(row=>row.rewardPerFrame)),groupMeans,groupCounts:Object.fromEntries([...groups].map(([group,points])=>[group,points.length])),groups:values.length,conditions:members.length,captures:members.reduce((total,row)=>total+row.captures,0),sourceRefs,
          color:this.pipelineStyles[profile.pipelineId].color,shape:this.modelShapes[first.model],independentSupport:this.mixedRunCounts};
        scores.push(score);
        for(const [threat,value] of Object.entries(groupMeans))threatRows.push({id:id+':'+threat,scoreId:id,pipelineId:profile.pipelineId,family:profile.family,model:first.model,threat,value,deviation:value-mean(values),conditions:groups.get(threat).length,color:score.color,shape:score.shape,sourceRefs});
      }
    }
    let displayed=scores;
    if(settings.view==='top'){
      displayed=[];
      for(const profile of eligible){
        const allocators=settings.level==='allocators'?distinct(scores.filter(row=>row.pipelineId===profile.pipelineId).map(row=>row.allocator)):['all'];
        for(const allocator of allocators){
          const candidates=scores.filter(row=>row.pipelineId===profile.pipelineId&&row.allocator===allocator&&finite(row.score)).sort((first,second)=>(metric.direction==='lower'?first.score-second.score:second.score-first.score)||first.model.localeCompare(second.model));
          const cutoff=candidates[Math.min(Number(settings.topK),candidates.length)-1]?.score;
          displayed.push(...candidates.filter(row=>metric.direction==='lower'?row.score<=cutoff:row.score>=cutoff));
        }
      }
      notes.push('Top K is selected separately within each pipeline (and each allocator panel); exact ties are retained and Oracle is excluded. Evenness alone does not establish adequate group outcomes.');
    }
    const overview=eligible.map(profile=>{const members=displayed.filter(row=>row.pipelineId===profile.pipelineId),valid=members.filter(row=>finite(row.score));return {pipelineId:profile.pipelineId,family:profile.family,models:members.length,median:median(valid.map(row=>row.score)),worst:valid.length?(metric.direction==='lower'?Math.max(...valid.map(row=>row.score)):Math.min(...valid.map(row=>row.score))):null,scores:members};});
    if(common?.size===0)notes.unshift('No exact shared recorded conditions match this selection. No substitute settings are used.');
    const byPipeline=this.mixedRunCounts?eligible.map((profile,index)=>({pipelineId:profile.pipelineId,conditions:pools[index].size,
      threatGroups:new Set(profile.rows.map(row=>row.threat)).size})):null;
    const visibleIds=new Set(displayed.map(row=>row.id));
    return {scope:{matchedConditions:common?.size??null,byPipeline,sharedHorizons:sharedHorizons&&!this.mixedRunCounts,horizons,
      allocators:distinct(conditionRows.map(row=>row[0])),scales:distinct(conditionRows.map(row=>row[2])),modes:distinct(conditionRows.map(row=>row[1])),
      threatGroups:new Set(conditionRows.map(row=>row[7])).size,notes,matchingPairs:matchingPairs.slice(0,5),
      excludedConditions:common?pools.reduce((total,pool)=>total+pool.size-common.size,0):null},
      scores:displayed,allScores:scores,overview,threatRows:threatRows.filter(row=>visibleIds.has(row.scoreId)),pipelineStyles:copy(this.pipelineStyles),modelShapes:copy(this.modelShapes),metric:copy(metric)};
  }
}
