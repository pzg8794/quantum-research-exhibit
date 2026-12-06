// Original model/reward proxy observations. No service-equity or experiment code.
const clone=value=>structuredClone(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const unique=values=>new Set(values).size===values.length;
const ALL='__all__',UNKNOWN='__unknown__';
const value=v=>v===null||v===undefined||v===''?UNKNOWN:String(v);
const coordinate=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
const mean=values=>values.length&&values.every(finite)?values.reduce((sum,v)=>sum+v,0)/values.length:null;
const metrics=[{id:'reward',label:'Recorded reward',unit:'source reward units',multiplier:1},{id:'positive_reward',label:'Positive recorded reward share',unit:'% finite reward outcomes',multiplier:100},{id:'frame_count',label:'Recorded frame count',unit:'frames · horizon proxy, not latency',multiplier:1}];
const filterKeys=['replay','scale','allocator','threat','horizon','model','run'];
const compare=(a,b)=>Number.isFinite(Number(a))&&Number.isFinite(Number(b))?Number(a)-Number(b):String(a).localeCompare(String(b));
const cellKey=row=>JSON.stringify([row.report_id,value(row.allocator),value(row.experiment_id),value(row.horizon_frames)]);
const memberKey=(context,threat,model)=>JSON.stringify([context,threat,model]);
const metricValue=(row,metric)=>metric==='frame_count'?row.horizon_frames:row[metric];
const method='Strict original-member means within each recorded source/context and threat, equal-weight context means within each threat, then equal selected-threat means. Complete selected support required. Original horizon positions are descriptive schedule strata, not independent repeats.';

export class SpectrumFairnessModel {
  #membersByCell=new Map();
  constructor(payload,{error=null}={}){
    this.error=error;this.payload=null;this.reports=[];this.rows=[];this.policies=[];
    try{if(error)throw new Error(error);this.#validate(payload);this.payload=clone(payload);this.reports=this.payload.reports;this.policies=this.payload.policy_roster.map((p,index)=>({...p,label:p.label??p.id,shape:p.shape??['square','triangle','circle','diamond','cross'][index%5]}));this.rows=this.reports.flatMap(report=>report.observations.map(row=>({...row,report_id:report.id})));}catch(e){this.error=e.message;}
    for(const row of this.rows){
      const key=memberKey(cellKey(row),value(row.threat),row.model);
      if(!this.#membersByCell.has(key))this.#membersByCell.set(key,[]);
      this.#membersByCell.get(key).push(row);
    }
    this.state={screen:'response',tier:this.reports.some(r=>r.canonical&&r.tier==='LOW')?'LOW':value(this.reports.find(r=>r.canonical)?.tier),lineage:'canonical',report:ALL,reportIds:undefined,run:ALL,replay:ALL,scale:ALL,allocator:ALL,threat:ALL,horizon:ALL,model:ALL,metric:'reward'};
    this.draft=clone(this.state);this.adjustments=[];this.presentation={replayVisibility:{},normalized:false,normalizedZoom:2};
  }
  #validate(d){
    const fail=reason=>{throw new Error('Spectrum fairness: '+reason);};
    if(d?.schema_version!==1||d.domain!=='QUANTUM_MODEL_REWARD_PROXY'||d.synthetic!==false||!Array.isArray(d.reports)||!Array.isArray(d.policy_roster)||!Array.isArray(d.canonical_report_ids))fail('unsupported source schema');
    if(!d.reports.length||!unique(d.reports.map(r=>r.id))||!d.reports.every(r=>typeof r.id==='string'&&r.id))fail('missing or duplicate report identity');
    if(!d.policy_roster.length||!unique(d.policy_roster.map(p=>p.id))||d.policy_roster.some(p=>!p.id||!['policy','reference'].includes(p.role)||!/^#[a-f0-9]{6}$/i.test(p.color??'')))fail('invalid policy metadata');
    const ids=new Set(d.policy_roster.map(p=>p.id));
    for(const report of d.reports){
      if(!Array.isArray(report.observations)||!Array.isArray(report.artifacts)||typeof report.lineage_role!=='string'||typeof report.canonical!=='boolean')fail('report population/lineage missing');
      if(report.canonical&&(!report.expected_threats?.length||!report.expected_contexts?.length||!report.support_roster))fail('canonical source-bound expected support metadata missing');
      if(report.expected_threats&&(!Array.isArray(report.expected_threats)||!unique(report.expected_threats)||report.expected_threats.some(t=>typeof t!=='string'||!t)))fail('invalid expected threat roster');
      if(report.expected_contexts&&(!Array.isArray(report.expected_contexts)||!unique(report.expected_contexts.map(c=>JSON.stringify([c.allocator,c.experiment_id,c.horizon_frames])))))fail('invalid expected source-context membership');
      if(!unique(report.observations.map(row=>row.id))||!unique(report.observations.map(row=>row.source_locator)))fail('duplicate original record locator');
      for(const row of report.observations){
        if(!ids.has(row.model)||!row.id||!Number.isSafeInteger(row.index)||row.index<0||typeof row.source_locator!=='string'||!row.source_locator)fail('invalid original record identity');
        if(row.reward!==null&&!finite(row.reward))fail('reward is not finite or null');
        if(row.positive_reward!==(row.reward===null?null:Number(row.reward>0)))fail('positive-reward indicator must preserve finite/null reward');
        if(row.horizon_frames!==null&&(!finite(row.horizon_frames)||row.horizon_frames<0))fail('invalid recorded frame count');
      }
    }
    if(!unique(d.canonical_report_ids)||d.canonical_report_ids.some(id=>!d.reports.some(r=>r.id===id&&r.canonical))||d.reports.some(r=>r.canonical&&!d.canonical_report_ids.includes(r.id)))fail('canonical lineage membership mismatch');
  }
  setReplayVisibility(replay,visible){if(!['T','Tb'].includes(replay)||typeof visible!=='boolean')return false;this.presentation.replayVisibility[`${this.state.replay}:${replay}`]=visible;return true;}
  setNormalization(enabled){if(typeof enabled!=='boolean')return false;this.presentation.normalized=enabled;return true;}
  setNormalizedZoom(zoom){if(![1,2].includes(zoom))return false;this.presentation.normalizedZoom=zoom;return true;}
  plotFacet(facet,metric){
    const requested=this.presentation.normalized===true;
    const raw=reason=>({...facet,normalization:{requested,enabled:false,reason}});
    if(!requested)return raw('Raw recorded metric.');
    if(metric?.id==='frame_count')return raw('Recorded horizons remain raw schedule values, not performance scores.');
    const comparisons=facet.comparisons??[],learners=(facet.series??[]).filter(line=>line.policy.role!=='reference');
    if(!comparisons.length||comparisons.some(point=>!point.complete||point.policies<2||point.available!==point.policies||![point.mean,point.minimum,point.maximum].every(finite)))return raw('Normalization requires at least two complete selected model means at every selected coordinate and replay.');
    const values=learners.flatMap(line=>line.points.map(point=>point.value));
    if(!values.length||values.some(value=>!finite(value)))return raw('Normalization requires complete finite selected model support.');
    // A truly constant cohort has no display variation, including roundoff in
    // repeated means of an identical non-integer value.
    const noVariation=values.every(value=>value===values[0]);
    const baseline=noVariation?values[0]:mean(comparisons.map(point=>point.mean));
    const spread=noVariation?0:Math.max(...values.map(value=>Math.abs(value-baseline)));
    if(!finite(baseline)||!finite(spread))return raw('The selected values exceed finite normalization arithmetic.');
    const transform=value=>!finite(value)?value:spread===0?0:100*((value-baseline)/spread);
    return {...facet,domain:[-100,100],
      series:learners.map(line=>({...line,points:line.points.map(point=>({...point,rawValue:point.value,value:transform(point.value)}))})),
      comparisons:comparisons.map(point=>({...point,rawValue:point.value,rawMean:point.mean,rawMinimum:point.minimum,rawMaximum:point.maximum,mean:transform(point.mean),minimum:transform(point.minimum),maximum:transform(point.maximum)})),
      normalization:{requested,enabled:true,reason:noVariation?'No variation among the selected model points.':'Shared affine display scale; scientific values and source references remain raw.',baseline,spread,noVariation,unit:'Shared deviation index',oracleInRawOnly:true}};
  }
  get pending(){return JSON.stringify(this.draft)!==JSON.stringify(this.state);}
  #reports(s){const ids=Array.isArray(s.reportIds)?new Set(s.reportIds):null;return this.reports.filter(r=>(!ids||ids.has(r.id))&&(s.tier===ALL||value(r.tier)===s.tier)&&(s.lineage==='canonical'?r.canonical:r.lineage_role===s.lineage)&&(s.report===ALL||r.id===s.report));}
  #scopeReports(s,tier=null,replay=null){return this.#reports(s).filter(r=>(tier===null||value(r.tier)===tier)&&(replay===null||value(r.replay)===replay)&&(s.replay===ALL||value(r.replay)===s.replay)&&(s.scale===ALL||value(r.capacity_scale)===s.scale));}
  #contexts(report,s={}){const contexts=report.expected_contexts??[...new Map(report.observations.map(row=>[JSON.stringify([row.allocator,row.experiment_id,row.horizon_frames]),{allocator:row.allocator,experiment_id:row.experiment_id,horizon_frames:row.horizon_frames}])).values()];const run=s.run??ALL;return run===ALL?contexts:contexts.filter(context=>String(context.experiment_id)===run);}
  #threats(report){return report.expected_threats??[...new Set(report.observations.map(row=>value(row.threat)))];}
  #scopeRows(s,tier=null,replay=null){
    const ids=new Set(this.#scopeReports(s,tier,replay).map(r=>r.id));
    return this.rows.filter(row=>ids.has(row.report_id)&&this.#inCondition(row,s));
  }
  #inCondition(row,s){
    return ((s.run??ALL)===ALL||String(row.experiment_id)===s.run)
      &&(s.allocator===ALL||value(row.allocator)===s.allocator)&&(s.horizon===ALL||value(row.horizon_frames)===s.horizon);
  }
  #options(s){
    const reports=this.#reports({...s,report:ALL}),population=this.reports.filter(r=>!Array.isArray(s.reportIds)||s.reportIds.includes(r.id)),tierReports=population.filter(r=>s.tier===ALL||value(r.tier)===s.tier);
    const options=items=>[...new Set(items.map(value))].sort(compare).map(v=>({value:v,label:v===UNKNOWN?'Unknown · not recorded':v}));
    return {tier:options(population.map(r=>r.tier)),lineage:[...(tierReports.some(r=>r.canonical)?[{value:'canonical',label:'Canonical source reports'}]:[]),...options(tierReports.map(r=>r.lineage_role))],report:reports.map(r=>({value:r.id,label:r.id+' · '+r.source_status})),replay:options(reports.map(r=>r.replay)),scale:options(reports.map(r=>r.capacity_scale)),allocator:options(reports.flatMap(r=>this.#contexts(r,s).map(c=>c.allocator))),threat:options(reports.flatMap(r=>this.#threats(r))),horizon:options(reports.flatMap(r=>this.#contexts(r,s).map(c=>c.horizon_frames))),run:options(reports.flatMap(r=>this.#contexts(r,{...s,run:ALL}).map(c=>c.experiment_id))),model:this.policies.filter(p=>p.role!=='reference').map(p=>({value:p.id,label:p.label})),metric:metrics.map(m=>({value:m.id,label:m.label}))};
  }
  #valid(s){
    if(this.error||s.lineage!=='canonical'&&s.report===ALL)return false;
    if(s.reportIds!==undefined&&(!Array.isArray(s.reportIds)||!unique(s.reportIds)||s.reportIds.some(id=>!this.reports.some(r=>r.id===id))))return false;
    if(s.run!==undefined&&s.run!==ALL&&typeof s.run!=='string')return false;
    const o=this.#options(s);
    if(s.run!==undefined&&s.run!==ALL&&!o.run.some(option=>option.value===s.run))return false;
    return ['tier','lineage','report',...filterKeys.filter(key=>key!=='run'),'metric'].every(key=>(key!=='lineage'&&key!=='metric'&&s[key]===ALL)||o[key]?.some(option=>option.value===s[key]));
  }
  setDraft(key,v){
    if(!['tier','lineage','report',...filterKeys,'metric'].includes(key)||typeof v!=='string'||this.error)return false;
    const next=clone(this.draft),options=this.#options(next);
    if(!(v===ALL&&key!=='lineage'&&key!=='metric')&&!options[key]?.some(option=>option.value===v))return false;
    next[key]=v;this.adjustments=[];
    if(key==='report'&&v!==ALL){const report=this.reports.find(r=>r.id===v);next.tier=value(report.tier);next.lineage=report.lineage_role;}
    if(key==='tier'||key==='lineage')next.report=ALL;
    if(!this.#options(next).lineage.some(option=>option.value===next.lineage)){next.lineage=this.#options(next).lineage[0]?.value;this.adjustments.push('lineage');}
    if(next.lineage!=='canonical'&&next.report===ALL){if(key==='report'&&v===ALL)return false;next.report=this.#options(next).report[0]?.value??ALL;this.adjustments.push('report · exact alternative only');}
    const after=this.#options(next);
    for(const field of ['report',...filterKeys])if(next[field]!==ALL&&!after[field].some(option=>option.value===next[field])){this.adjustments.push(field);next[field]=ALL;}
    if(!this.#valid(next))return false;this.draft=next;return true;
  }
  setState(key,v){if(key==='screen'){if(!['response','evidence'].includes(v))return false;this.state.screen=this.draft.screen=v;return true;}if(!this.setDraft(key,v))return false;return this.applyDraft();}
  applyDraft(){if(!this.#valid(this.draft))return false;this.state=clone(this.draft);return true;}
  #point(s,tier,replay,axis,x,policyId){
    const reports=this.#scopeReports(s,tier,replay).filter(report=>axis!=='scale'||coordinate(report.capacity_scale)===Number(x));
    const threatIds=s.threat===ALL?[...new Set(reports.flatMap(report=>this.#threats(report)))].sort():[s.threat];
    const contexts=[...new Set(reports.flatMap(report=>this.#contexts(report,s).filter(c=>(s.allocator===ALL||value(c.allocator)===s.allocator)&&(s.horizon===ALL||value(c.horizon_frames)===s.horizon)&&(axis!=='horizon'||c.horizon_frames===Number(x))).map(c=>cellKey({...c,report_id:report.id}))))].sort();
    const support=threatIds.map(threat=>{
      const cells=contexts.map(context=>{const members=(this.#membersByCell.get(memberKey(context,threat,policyId))??[]).filter(row=>this.#inCondition(row,s)&&(axis!=='horizon'||row.horizon_frames===Number(x))),values=members.map(row=>metricValue(row,s.metric));return {context,members,expected:members.length,value:mean(values),reason:!members.length?'No original model/threat member in selected source context':values.some(v=>!finite(v))?'Missing recorded metric in original member':null};});
      return {threat,selected:cells.length,available:cells.filter(c=>finite(c.value)).length,value:mean(cells.map(c=>c.value)),cells};
    });
    const key={kind:'point',selection:clone(s),tier,replay,axis,x,policyId};
    return {x:axis==='scale'?Number(x):axis==='horizon'?Number(x):null,value:mean(support.map(t=>t.value)),available:support.reduce((n,t)=>n+t.available,0),expected:support.reduce((n,t)=>n+t.selected,0),memberCount:support.reduce((n,t)=>n+t.cells.reduce((n,c)=>n+c.members.length,0),0),threats:support.map(({cells,...t})=>t),exclusions:support.flatMap(t=>t.cells.filter(c=>!finite(c.value)).map(c=>({threat:t.threat,context:c.context,reason:c.reason}))),sourceId:JSON.stringify(key),_support:support};
  }
  #publicPoint(point){const {_support,...result}=point;return result;}
  #analysis(s){
    const reports=this.#scopeReports(s),tiers=[...new Set(reports.map(r=>value(r.tier)))].sort(),selectedPolicies=this.policies.filter(p=>p.role!=='reference'&&(s.model===ALL||p.id===s.model)),references=this.policies.filter(p=>p.role==='reference');
    const facets=tiers.map(tier=>{
      const rows=this.#scopeRows(s,tier),tierReports=reports.filter(r=>value(r.tier)===tier),scales=[...new Set(tierReports.map(r=>coordinate(r.capacity_scale)).filter(finite))].sort(compare),axis=scales.length>1?'scale':'horizon';
      const xs=axis==='scale'?scales:[...new Set(tierReports.flatMap(r=>this.#contexts(r,s).filter(c=>(s.horizon===ALL||value(c.horizon_frames)===s.horizon)&&(s.allocator===ALL||value(c.allocator)===s.allocator)).map(c=>c.horizon_frames)).filter(finite))].sort(compare),replays=[...new Set(tierReports.map(r=>value(r.replay)))].sort();
      const series=replays.flatMap(replay=>[...selectedPolicies,...references].map(policy=>({id:tier+':'+replay+':'+policy.id,policy:clone(policy),replay,points:xs.map(x=>this.#publicPoint(this.#point(s,tier,replay,axis,x,policy.id)))})));
      const gaps=replays.flatMap(replay=>xs.map(x=>{const points=selectedPolicies.map(policy=>this.#point(s,tier,replay,axis,x,policy.id));const complete=points.length>=2&&points.every(p=>finite(p.value));return {x:Number(x),replay,value:complete?Math.max(...points.map(p=>p.value))-Math.min(...points.map(p=>p.value)):null,policies:selectedPolicies.length,available:points.filter(p=>finite(p.value)).length,sourceId:JSON.stringify({kind:'gap',selection:clone(s),tier,replay,axis,x})};}));
      const summary=replays.flatMap(replay=>selectedPolicies.map(policy=>({policy:clone(policy),replay,...this.#publicPoint(this.#point(s,tier,replay,null,null,policy.id))})));
      // Read-only graph references from the same complete, matched model means.
      // The span describes model differences, never uncertainty or an Oracle gap.
      const comparisons=gaps.map(gap=>{
        const members=series.filter(line=>line.replay===gap.replay&&line.policy.role!=='reference').map(line=>({policy:clone(line.policy),point:line.points.find(point=>point.x===gap.x)}));
        const complete=finite(gap.value),values=members.map(member=>member.point?.value),minimum=complete?Math.min(...values):null,maximum=complete?Math.max(...values):null;
        return {...clone(gap),complete,minimum,maximum,mean:complete?mean(values):null,lowest:complete?members.filter(member=>member.point.value===minimum).map(member=>member.policy):[],highest:complete?members.filter(member=>member.point.value===maximum).map(member=>member.policy):[],memberCount:members.reduce((n,member)=>n+(member.point?.memberCount??0),0)};
      });
      const finiteValues=series.flatMap(line=>line.points.map(p=>p.value)).filter(finite),min=Math.min(0,...finiteValues),max=Math.max(s.metric==='positive_reward'?1:0,...finiteValues),pad=Math.max((max-min)*.08,Math.abs(max)*.02,1e-12);
      return {tier,axis,xs,series,gaps,summary,comparisons,domain:s.metric==='positive_reward'?[0,1]:[min,max>min?max+pad:min+1],reports:reports.filter(r=>value(r.tier)===tier),sourceRows:rows.length,observedOnly:tierReports.some(r=>String(r.support_roster?.state??'').includes('OBSERVED_ONLY'))};
    });
    return {facets,policies:selectedPolicies,references,reports};
  }
  viewModel(){
    if(this.error)return {error:this.error};
    const data=this.#analysis(this.state),options=this.#options(this.draft),metric=metrics.find(m=>m.id===this.state.metric);
    return {state:clone(this.state),draft:clone(this.draft),pending:this.pending,options,metric:clone(metric),facets:data.facets,policies:data.policies,references:data.references,reportCount:data.reports.length,observationCount:this.#scopeRows(this.state).length,canonicalReports:this.reports.filter(r=>r.canonical).length,method,boundary:'Model/reward fairness proxies only. Policy groups are not protected demographics; reward positivity is not delivered service, and recorded frames are not latency. No mediation, causal, independent-repeat or cross-tier efficacy claim.',adjustments:[...this.adjustments],reports:data.reports.map(r=>({id:r.id,tier:r.tier,lineage_role:r.lineage_role,source_status:r.source_status,source_queue_state:r.source_queue_state,source_observed_at:r.source_observed_at,review:r.review,observations:r.observations.length,sourceId:JSON.stringify({kind:'report',id:r.id})})),catalog:this.reports.map(r=>({id:r.id,tier:r.tier,lineage_role:r.lineage_role,canonical:r.canonical,state:r.state,source_status:r.source_status,sourceId:JSON.stringify({kind:'report',id:r.id})}))};
  }
  source(id){
    let request=id;if(typeof id==='string'){try{request=JSON.parse(id);}catch{throw new Error('Invalid spectrum source locator');}}
    if(request?.kind==='report'){const report=this.reports.find(r=>r.id===request.id);if(!report)throw new Error('Unknown original report');return clone(report);}
    if(!request||!['point','gap'].includes(request.kind)||!this.#valid(request.selection)||!this.#reports(request.selection).some(r=>value(r.tier)===request.tier))throw new Error('Invalid applied spectrum scope');
    const replays=this.#reports(request.selection).filter(r=>value(r.tier)===request.tier).map(r=>value(r.replay));if(request.replay!==null&&!replays.includes(request.replay))throw new Error('Unknown replay source');
    if(![null,'scale','horizon'].includes(request.axis)||(request.axis!==null&&!finite(Number(request.x))))throw new Error('Invalid recorded coordinate');
    const policies=request.kind==='gap'?this.policies.filter(p=>p.role!=='reference'&&(request.selection.model===ALL||p.id===request.selection.model)):[this.policies.find(p=>p.id===request.policyId)].filter(Boolean);
    if(!policies.length)throw new Error('Unknown policy source');
    const members=policies.map(policy=>({policy:clone(policy),...this.#point(request.selection,request.tier,request.replay,request.axis,request.x,policy.id)}));
    return clone({domain:this.payload.domain,synthetic:false,method,selection:request.selection,tier:request.tier,metric:metrics.find(m=>m.id===request.selection.metric),members,reportSources:this.#reports(request.selection).filter(r=>value(r.tier)===request.tier).map(({observations,...report})=>report),gap:request.kind==='gap'&&members.length>=2&&members.every(p=>finite(p.value))?Math.max(...members.map(p=>p.value))-Math.min(...members.map(p=>p.value)):null,boundary:'Every member is an original source report outcome. Corrected/derived/cached lineages and separate tiers are never added as independent populations.'});
  }
  export(){if(this.error)throw new Error(this.error);return clone({schema:'rcc-spectrum-fairness-view-export-v1',domain:this.payload.domain,synthetic:false,selection:this.state,method,reports:this.#scopeReports(this.state),analysis:this.#analysis(this.state)});}
}
