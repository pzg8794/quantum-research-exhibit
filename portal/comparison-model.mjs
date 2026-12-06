// Shared pure comparison calculations. Source-specific provenance belongs to adapters.
export function meanEfficiency(samples){const values=(Array.isArray(samples)?samples:[samples]).filter(Number.isFinite);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;}
export class ComparisonModel {
  constructor(data){
    this.data=data;this.view='response';this.focus=data.initialFocus??data.threats[0]?.id;this.coordinate=data.capacities[1]??data.capacities[0];
    this.reference=data.policies[0].id;this.contrast=data.policies[2]?.id??data.policies[1]?.id??this.reference;
    this.threatScope=this.focus;this.capacityScope='all';
    this.fingerprintThreat=this.focus;this.fingerprintPolicy=this.reference;
    this.gapPolicyScope='all';
    this.mediumReference=this.reference;this.mediumThreatScope='all';
    this.mediumThreat=this.focus;this.mediumPolicy=data.policies[1]?.id??this.reference;
    this.applied={threats:data.threats.map(t=>t.id),policies:data.policies.map(p=>p.id),capacities:[...data.capacities]};
    this.draft=structuredClone(this.applied);
  }
  get policies(){return this.data.policies.filter(p=>this.applied.policies.includes(p.id));}
  get threats(){return this.data.threats.filter(t=>this.applied.threats.includes(t.id));}
  get positions(){return this.data.capacities.filter(c=>this.applied.capacities.includes(c));}
  get focused(){return this.threats.find(t=>t.id===this.focus)??this.threats[0]??null;}
  get visibleThreats(){return this.threatScope==='all'?this.threats:this.threats.filter(t=>t.id===this.threatScope);}
  get visiblePositions(){return this.capacityScope==='all'?this.positions:this.positions.filter(c=>c===this.capacityScope);}
  get capacityAxis(){return [...new Set(this.data.capacities.filter(Number.isFinite))].sort((a,b)=>a-b);}
  get baselineCapacity(){return this.capacityAxis[0]??null;}
  baselineComparison(){
    const base=this.baselineCapacity,capacities=base===null?[]:[base,...this.visiblePositions.filter(c=>c!==base)];
    const threat=this.displayThreat;
    return {base,capacities,rows:this.policies.map(policy=>({policy,values:capacities.map(capacity=>({capacity,value:this.delta(threat,policy.id,base,capacity),efficiency:this.replayValue(policy.id,capacity,threat),kind:capacity===base?'absolute':'signed'}))}))};
  }
  get overallLabel(){return this.threats.length===this.data.threats.length?'Overall / All threats':'Overall / Selected threats';}
  aggregatePoint(policy,capacity,metric='replay'){
    const members=this.threats.map(t=>{
      const raw=metric==='medium'?t.medium?.[policy]:t.replay?.[policy]?.[this.data.capacities.indexOf(capacity)];
      const samples=(Array.isArray(raw)?raw:[raw]).filter(Number.isFinite);
      return {threatId:t.id,threat:t.name,samples,mean:meanEfficiency(samples)};
    });
    const available=members.filter(m=>m.mean!==null).length,complete=members.length>0&&available===members.length;
    return {value:complete?meanEfficiency(members.map(m=>m.mean)):null,available,expected:members.length,complete,members,
      method:'Equal-weight mean of per-threat mean efficiency; complete selected-threat coverage required'};
  }
  get overall(){return {id:'__overall__',name:this.overallLabel,derived:true,
    replay:Object.fromEntries(this.data.policies.map(p=>[p.id,this.data.capacities.map(c=>this.aggregatePoint(p.id,c).value)])),
    medium:Object.fromEntries(this.data.policies.map(p=>[p.id,this.aggregatePoint(p.id,null,'medium').value]))};}
  get displayThreat(){return this.threatScope==='all'?this.overall:this.visibleThreats[0]??null;}
  get tableThreat(){return this.view==='response'?this.displayThreat:this.view==='patterns'?(this.selectedFingerprint?.threat??this.focused):(this.selectedMedium?.threat??this.focused);}
  get tablePositions(){return this.view==='medium'?[null]:this.view==='response'?this.visiblePositions:this.fingerprintScales;}
  setThreatScope(value){if(value!=='all'&&!this.threats.some(t=>t.id===value))return false;this.threatScope=value;if(value!=='all')this.focus=value;return true;}
  setCapacityScope(value){if(value!=='all'&&!this.positions.includes(value))return false;this.capacityScope=value;if(value!=='all')this.coordinate=value;return true;}
  get pending(){return JSON.stringify(this.draft)!==JSON.stringify(this.applied);}
  load(){this.applied=structuredClone(this.draft);if(!this.positions.includes(this.coordinate))this.coordinate=this.positions[0]??null;if(this.threatScope!=='all'&&!this.threats.some(t=>t.id===this.threatScope))this.threatScope='all';if(this.capacityScope!=='all'&&!this.positions.includes(this.capacityScope))this.capacityScope='all';}
  value(threat,policy,capacity=this.coordinate){if(!threat)return null;return this.view==='medium'?this.mediumValue(threat,policy):this.replayValue(policy,capacity,threat);}
  delta(threat,policy,from,to){const a=this.replayValue(policy,from,threat),b=this.replayValue(policy,to,threat);return a===null||b===null?null:b-a;}
  replayValue(policy,capacity,threat=this.focused){return meanEfficiency(threat?.replay?.[policy]?.[this.data.capacities.indexOf(capacity)]);}
  selectReplayCoordinate(capacity){if(!this.visiblePositions.includes(capacity))return false;this.coordinate=capacity;return true;}
  get fingerprintScales(){return [...new Set(this.positions.filter(Number.isFinite))].sort((a,b)=>a-b);}
  mediumValue(threat,policy){return meanEfficiency(threat?.medium?.[policy]);}
  get mediumScope(){return ['all','__overall__'].includes(this.mediumThreatScope)||this.threats.some(t=>t.id===this.mediumThreatScope)?this.mediumThreatScope:'all';}
  get mediumContexts(){return !this.threats.length?[]:this.mediumScope==='__overall__'?[this.overall]:this.mediumScope==='all'?this.threats:this.threats.filter(t=>t.id===this.mediumScope);}
  get mediumReferencePolicy(){return this.data.policies.find(p=>p.id===this.mediumReference)??null;}
  setMediumScope(value){if(!['all','__overall__'].includes(value)&&!this.threats.some(t=>t.id===value))return false;this.mediumThreatScope=value;return true;}
  setMediumReference(value){if(!this.data.policies.some(p=>p.id===value))return false;this.mediumReference=value;return true;}
  mediumComparison(threat,policy){
    const reference=this.mediumReferencePolicy,value=this.mediumValue(threat,policy.id),referenceValue=reference?this.mediumValue(threat,reference.id):null;
    const delta=value!==null&&referenceValue!==null?value-referenceValue:null,valid=Number.isFinite(delta);
    return {threat,policy,reference,value,referenceValue,gap:valid?delta:null,
      state:value===null?'source-missing':referenceValue===null?'reference-missing':valid?'value':'invalid'};
  }
  mediumSummary(threat){
    const values=this.policies.map(policy=>({policy,value:this.mediumValue(threat,policy.id)}));
    const ordered=values.filter(r=>r.value!==null).sort((a,b)=>b.value-a.value),top=ordered[0]??null;
    const leaders=top?ordered.filter(r=>r.value===top.value):[],runnerUp=ordered[1]??null;
    return {threat,values,available:ordered.length,expected:values.length,complete:values.length>0&&ordered.length===values.length,
      leaders,runnerUp,margin:top&&runnerUp?top.value-runnerUp.value:null};
  }
  mediumPlot(){
    const groups=this.mediumContexts.map(threat=>({threat,rows:this.policies.map(policy=>this.mediumComparison(threat,policy)),summary:this.mediumSummary(threat)}));
    const rows=groups.flatMap(g=>g.rows),gaps=rows.map(r=>r.gap).filter(Number.isFinite),configured=this.data.scales.mediumGap;
    const base=Number.isFinite(configured)&&configured>0?configured:1;
    const lo=Math.min(-base,...gaps),hi=Math.max(base/5,...gaps),values=rows.flatMap(r=>[r.value,r.referenceValue]).filter(Number.isFinite);
    const absoluteDomain=[Math.min(this.data.scales.medium[0],0,...values),Math.max(this.data.scales.medium[1],...values)];
    return {groups,reference:this.mediumReferencePolicy,domain:[lo,hi],bound:Math.max(Math.abs(lo),Math.abs(hi)),absoluteDomain,
      ticks:[...new Set([...Array.from({length:7},(_,i)=>lo+(hi-lo)*i/6),0])].sort((a,b)=>a-b),
      marginBound:Math.max(this.data.scales.mediumMargin,...groups.map(g=>g.summary.margin??0)),
      available:rows.filter(r=>r.gap!==null).length,expected:rows.length};
  }
  get selectedMedium(){const threat=this.mediumContexts.find(t=>t.id===this.mediumThreat)??this.mediumContexts[0],policy=this.policies.find(p=>p.id===this.mediumPolicy)??this.policies[0];return threat&&policy?this.mediumComparison(threat,policy):null;}
  selectMedium(threatId,policyId){if(!this.mediumContexts.some(t=>t.id===threatId)||!this.policies.some(p=>p.id===policyId))return false;this.mediumThreat=threatId;this.mediumPolicy=policyId;return true;}
  mediumSource(threat,policyId){
    const policy=this.data.policies.find(p=>p.id===policyId);if(!threat||!policy)return null;
    const row=this.mediumComparison(threat,policy),aggregate=threat.derived;
    return {synthetic:true,fixture:this.data.id,collection:'medium',context:this.data.context,
      threat:threat.name,policy:policy.name,capacity:null,value:row.value,unit:'illustrative efficiency (%)',
      reference:row.reference?.name??null,referenceValue:row.referenceValue,gap:row.gap,gapUnit:'percentage points',
      state:row.state,formula:'policy efficiency - reference-model efficiency',
      inputs:aggregate?{policy:this.aggregatePoint(policyId,null,'medium'),reference:row.reference?this.aggregatePoint(row.reference.id,null,'medium'):null}:{policy:threat.medium?.[policyId]??null,reference:threat.medium?.[row.reference?.id]??null},
      comparisonScope:'Separate illustrative medium collection; replay multipliers do not index these observations',
      validation:'Design fixture only; not research execution, causal or validated evidence'};
  }
  fingerprintPoint(threat,policy,scales=this.fingerprintScales){
    const values=scales.map(capacity=>({capacity,efficiency:this.replayValue(policy.id,capacity,threat)}));
    const complete=scales.length===3&&values.every(v=>v.efficiency!==null);
    const x=complete?values[1].efficiency-values[0].efficiency:null;
    const y=complete?values[2].efficiency-values[1].efficiency:null;
    const net=complete?values[2].efficiency-values[0].efficiency:null;
    const valid=complete&&[x,y,net].every(Number.isFinite);
    return {threat,policy,values,x:valid?x:null,y:valid?y:null,net:valid?net:null,
      state:scales.length!==3?'requires-three-scales':!complete?'missing':valid?'value':'invalid',
      pattern:!valid?'Comparison unavailable':x<0&&y>0?'Initial drop, then recovery':x>0&&y<0?'Initial rise, then reversal':x>0&&y>0?'Rise in both intervals':x<0&&y<0?'Drop in both intervals':'At least one unchanged interval'};
  }
  fingerprintPlot(){
    const scales=this.fingerprintScales,points=this.threats.flatMap(threat=>this.policies.map(policy=>this.fingerprintPoint(threat,policy,scales)));
    const available=points.filter(p=>p.state==='value');
    // One symmetric scale for both axes; expand instead of clipping valid responses.
    const magnitude=available.reduce((max,p)=>Math.max(max,Math.abs(p.x),Math.abs(p.y)),0);
    const configured=this.data.scales.plane,bound=Math.max(Number.isFinite(configured)&&configured>0?configured:1,Math.ceil(magnitude/5)*5);
    return {scales,points,available,missing:points.filter(p=>p.state!=='value'),bound,
      ticks:Array.from({length:5},(_,i)=>-bound+i*bound/2),ready:scales.length===3};
  }
  get fingerprintThreatOptions(){return this.threats.length?[{id:'__overall__',name:this.overallLabel,derived:true},...this.threats]:[];}
  get selectedFingerprint(){const threat=this.fingerprintThreat==='__overall__'&&this.threats.length?this.overall:this.threats.find(t=>t.id===this.fingerprintThreat)??this.threats[0],policy=this.policies.find(p=>p.id===this.fingerprintPolicy)??this.policies[0];return threat&&policy?this.fingerprintPoint(threat,policy):null;}
  selectFingerprint(threatId,policyId){if(!this.fingerprintThreatOptions.some(t=>t.id===threatId)||!this.policies.some(p=>p.id===policyId))return false;this.fingerprintThreat=threatId;this.fingerprintPolicy=policyId;return true;}
  fingerprintSource(point=this.selectedFingerprint){return point?{synthetic:true,fixture:this.data.id,context:this.data.context,threat:point.threat.name,policy:point.policy.name,
    inputs:point.values,inputUnit:'Oracle-normalized efficiency (%) — invented',state:point.state,
    formulas:{horizontal:'middle - first',vertical:'last - middle',net:'last - first'},
    differences:{horizontal:point.x,vertical:point.y,net:point.net},differenceUnit:'percentage points',
    ...(point.threat.derived?{aggregation:point.values.map(v=>({capacity:v.capacity,...this.aggregatePoint(point.policy.id,v.capacity)})),recipe:'Equal-weight mean of per-threat mean efficiency; fixed policy, scale and held context; full selected-threat coverage required'}:{}),
    validation:'Design fixture only; '+(point.threat.derived?'derived equal-threat overall in one held context':'within one threat and held context')+'; not execution, causal or research evidence'}:null;}
  get contrastPolicies(){return this.policies.filter(p=>p.id!==this.reference);}
  get selectedContrast(){return this.contrastPolicies.find(p=>p.id===this.contrast)??this.contrastPolicies[0]??null;}
  fingerprintGapPoint(threat,reference,contrast,scales=this.fingerprintScales){
      const first=scales[0],last=scales.at(-1);
      const inputs=reference&&contrast?[this.replayValue(contrast.id,first,threat),this.replayValue(reference.id,first,threat),this.replayValue(contrast.id,last,threat),this.replayValue(reference.id,last,threat)]:[];
      const complete=scales.length>=2&&inputs.length===4&&inputs.every(v=>v!==null);
      const start=complete?inputs[0]-inputs[1]:null,end=complete?inputs[2]-inputs[3]:null,value=complete?end-start:null;
      const valid=complete&&[start,end,value].every(Number.isFinite);
      return {threat,start:valid?start:null,end:valid?end:null,value:valid?value:null,efficiencies:{policyStart:inputs[0]??null,referenceStart:inputs[1]??null,policyEnd:inputs[2]??null,referenceEnd:inputs[3]??null},state:!reference||!contrast?'pair-unavailable':scales.length<2?'requires-two-scales':!complete?'missing':valid?'value':'invalid'};
  }
  fingerprintGaps(contrast=this.selectedContrast){
    const reference=this.data.policies.find(p=>p.id===this.reference),scales=this.fingerprintScales,first=scales[0],last=scales.at(-1);
    const rows=this.threats.map(threat=>this.fingerprintGapPoint(threat,reference,contrast,scales));
    const magnitude=rows.reduce((max,r)=>Math.max(max,Math.abs(r.value??0)),0),configured=this.data.scales.delta;
    return {reference,contrast,first,last,rows,bound:Math.max(Number.isFinite(configured)&&configured>0?configured:1,Math.ceil(magnitude/5)*5)};
  }
  get gapScope(){return this.gapPolicyScope==='all'||!this.policies.some(p=>p.id===this.gapPolicyScope)?'all':this.gapPolicyScope;}
  setGapPolicyScope(value){if(value!=='all'&&!this.policies.some(p=>p.id===value))return false;this.gapPolicyScope=value;return true;}
  fingerprintGapGroups(){
    const policies=this.gapScope==='all'?this.policies:this.policies.filter(p=>p.id===this.gapScope);
    const series=policies.map(policy=>({policy,...this.fingerprintGaps(policy)}));
    const reference=this.data.policies.find(p=>p.id===this.reference),scales=this.fingerprintScales;
    return {reference,first:scales[0],last:scales.at(-1),policies,scope:this.gapScope,
      bound:series.reduce((max,s)=>Math.max(max,s.bound),1),
      groups:this.threats.map((threat,i)=>({threat,rows:series.map(s=>({policy:s.policy,...s.rows[i]}))}))};
  }
  replayPlot({left=48,right=710,top=25,bottom=260,threat=this.focused,coordinates=this.positions}={}){
    const [lo,hi]=this.data.scales.replay;
    const axis=this.capacityAxis,first=axis[0],last=axis.at(-1);
    const x=capacity=>first===last?(left+right)/2:left+(capacity-first)/(last-first)*(right-left);
    const y=value=>bottom-(value-lo)/(hi-lo)*(bottom-top);
    const series=this.policies.map(policy=>{const points=coordinates.map(capacity=>{
      const value=this.replayValue(policy.id,capacity,threat),inRange=value!==null&&value>=lo&&value<=hi;
      return {capacity,value,x:x(capacity),y:inRange?y(value):null,state:value===null?'missing':inRange?'value':'out-of-range'};
    });const segments=[];let segment=[];for(const point of points){if(point.y===null){if(segment.length)segments.push(segment);segment=[];}else segment.push(point);}if(segment.length)segments.push(segment);return {policy,points,segments};});
    const movements=series.flatMap(s=>s.points.slice(1).flatMap((p,i)=>{
      const previous=s.points[i];return p.value===null||previous.value===null?[]:[{policy:s.policy,from:previous.capacity,to:p.capacity,delta:p.value-previous.value}];
    }));
    return {series,coordinates:coordinates.map(capacity=>({capacity,x:x(capacity)})),axisCoordinates:axis.map(capacity=>({capacity,x:x(capacity)})),capacityDomain:[first,last],domain:[lo,hi],
      reference:{...this.data.reference,y:y(this.data.reference.value)},
      ticks:Array.from({length:5},(_,i)=>{const value=lo+(hi-lo)*i/4;return {value,y:y(value)};}),
      decline:movements.filter(m=>m.delta<0).sort((a,b)=>a.delta-b.delta)[0]??null,
      rise:movements.filter(m=>m.delta>0).sort((a,b)=>b.delta-a.delta)[0]??null};
  }
  scopedReplayPlot(options={}){return this.replayPlot({...options,threat:this.displayThreat,coordinates:this.visiblePositions});}
  scopedRows(){const threat=this.tableThreat;return this.tablePositions.flatMap(capacity=>this.policies.map(policy=>({threat,capacity,policy,value:this.value(threat,policy.id,capacity)})));}
  scopedPairs(){const threat=this.tableThreat;return this.tablePositions.flatMap(capacity=>{const rows=[];for(let i=0;i<this.policies.length;i++)for(let j=i+1;j<this.policies.length;j++){const a=this.policies[i],b=this.policies[j],av=this.value(threat,a.id,capacity),bv=this.value(threat,b.id,capacity);rows.push({threat,capacity,a,b,value:av===null||bv===null?null:bv-av});}return rows;});}
  pairs(){const t=this.focused,rows=[];for(let i=0;i<this.policies.length;i++)for(let j=i+1;j<this.policies.length;j++){const a=this.policies[i],b=this.policies[j],av=this.value(t,a.id),bv=this.value(t,b.id);rows.push({a,b,value:av===null||bv===null?null:bv-av});}return rows;}
  source(threat,policy,capacity){if(this.view==='medium')return this.mediumSource(threat,policy);const aggregate=threat?.derived?this.aggregatePoint(policy,capacity,this.view==='medium'?'medium':'replay'):null;return {synthetic:true,fixture:this.data.id,context:this.data.context,threat:threat?.name??null,policy:this.data.policies.find(p=>p.id===policy)?.name??policy,capacity:this.view==='medium'?null:capacity,value:this.value(threat,policy,capacity),unit:'illustrative efficiency (%)',...(aggregate?{aggregation:aggregate,recipe:'Validation notebook cell b5f30564 / scenario_metrics; mock calculation only'}:{}),validation:'Design fixture only; not a research result'};}
}
