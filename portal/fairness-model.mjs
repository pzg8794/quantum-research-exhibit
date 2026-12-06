// DSCI602-only prepared-data boundary. No mock fallback, network, DOM or GA reducer.
const clone=value=>structuredClone(value);
const fail=message=>{throw new Error('Reservation feed: '+message);};
const unique=(items,key)=>Array.isArray(items)&&new Set(items.map(key)).size===items.length;
const ratio=(n,d)=>d>0?n/d:null;
const equal=(a,b)=>a===null||b===null?a===b:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-12;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const pct=value=>value===null?null:value*100;
const fmt=(value,digits=2)=>value===null||!Number.isFinite(value)?'Undefined':value!==0&&Number(value.toFixed(digits))===0?`${value<0?'−':''}<${(10**-digits).toFixed(digits)}`:value.toFixed(digits);
const percent=value=>value===null?'Undefined — no demand':fmt(pct(value))+'%';
const gap=value=>value===null?'Undefined — fewer than two positive-demand classes':fmt(pct(value))+' pp';
const signed=value=>value===null?'Unavailable':value===0?'= 0':(value>0?'+':'−')+fmt(Math.abs(value));
const countFields=['offered_requests','awarded_requests','unserved_requests','demand_units','allocated_units'];
const colorTokens=['blue','teal','amber','coral','slate'];
const classColor=id=>colorTokens[[...id].reduce((n,c)=>(n*31+c.codePointAt(0))>>>0,0)%colorTokens.length];
const idFor=(id,stratum)=>stratum===undefined?'run:'+encodeURIComponent(id):'stratum:'+encodeURIComponent(id)+':'+encodeURIComponent(stratum);

export class ReservationFeed {
  constructor(payload){this.data=clone(payload);this.validate();}
  validateMeasure(item,classes=null){
    if(!item||countFields.some(k=>!Number.isSafeInteger(item[k])||item[k]<0))fail('invalid nonnegative counts');
    if(item.offered_requests!==item.awarded_requests+item.unserved_requests||item.allocated_units>item.demand_units)fail('count conservation failed');
    if(!equal(item.access,ratio(item.allocated_units,item.demand_units)))fail('access denominator mismatch');
    if(!equal(item.admission,ratio(item.awarded_requests,item.offered_requests)))fail('admission denominator mismatch');
    if(!classes)return;
    if(!unique(item.classes,c=>c.id)||item.classes.length!==classes.length||item.classes.some(c=>!classes.includes(c.id)))fail('class roster mismatch');
    for(const c of item.classes)this.validateMeasure(c);
    for(const k of countFields)if(item.classes.reduce((n,c)=>n+c[k],0)!==item[k])fail('class count conservation failed: '+k);
    const values=item.classes.map(c=>c.access).filter(v=>v!==null);
    if(!equal(item.access_gap,values.length>=2?Math.max(...values)-Math.min(...values):null))fail('max-minus-min gap mismatch');
    const contrast=item.signed_contrast;
    if(!contrast||contrast.left_class===contrast.right_class)fail('signed contrast contract missing');
    const left=item.classes.find(c=>c.id===contrast.left_class),right=item.classes.find(c=>c.id===contrast.right_class);
    if(!left||!right||!equal(contrast.value,left.access===null||right.access===null?null:left.access-right.access))fail('signed contrast mismatch');
  }
  validate(){
    const d=this.data;
    if(!d||d.schema_version!==1||d.domain!=='DSCI602_RESERVATION_ACCESS')fail('unsupported domain/schema');
    if(!unique(d.classes,c=>c.id)||d.classes.length<2||d.classes.some(c=>!c.id||!c.label))fail('class metadata missing');
    if(!d.classes.some(c=>c.id===d.exposure_definition?.class_id))fail('exposure class missing');
    if(!d.prepared_at||!hash(d.manifest_sha256)||!hash(d.adapter_sha256))fail('preparation provenance missing');
    if(d.source_observed_at!==null&&typeof d.source_observed_at!=='string')fail('source clock missing');
    if(!unique(d.runs,r=>r.id)||!unique(d.runs,r=>r.run_id)||!d.runs.length)fail('duplicate or missing run identity');
    const classes=d.classes.map(c=>c.id);
    for(const r of d.runs){
      if(!r.id||!r.label||!r.unit||!r.foundation||!hash(r.run_id)||!hash(r.workload_sha256))fail('run provenance missing');
      if(!['reference','alternative','diagnostic'].includes(r.role)||r.validation?.status!=='PASS')fail('run validation/role missing');
      if(!Array.isArray(r.raw_files)||!r.raw_files.length||!unique(r.raw_files,f=>f.name)||r.raw_files.some(f=>!hash(f.sha256)))fail('raw inventory missing');
      if(!r.support||!Array.isArray(r.support.reviews)||!r.acceptance||!Array.isArray(r.config_conflicts))fail('review/support metadata missing');
      if(!Number.isSafeInteger(r.slots)||r.slots<0)fail('invalid slot count');
      this.validateMeasure(r,classes);
      if(!unique(r.strata,s=>s.id))fail('duplicate exposure stratum');
      for(const s of r.strata){this.validateMeasure(s,classes);if(!Number.isSafeInteger(s.slots)||s.slots<0)fail('invalid stratum slots');}
      const all=r.strata.find(s=>s.id==='all'),exposed=r.strata.find(s=>s.id==='exposed'),unexposed=r.strata.find(s=>s.id==='unexposed');
      if(!all||!exposed||!unexposed||r.strata.length!==3)fail('exposure partition missing');
      for(const k of [...countFields,'slots'])if(all[k]!==r[k]||exposed[k]+unexposed[k]!==r[k])fail('stratum conservation failed: '+k);
      for(const c of r.classes)for(const k of countFields)if(exposed.classes.find(x=>x.id===c.id)[k]+unexposed.classes.find(x=>x.id===c.id)[k]!==c[k]||all.classes.find(x=>x.id===c.id)[k]!==c[k])fail('stratum class conservation failed');
    }
    if(!unique(d.comparison_sets,s=>s.id)||!d.comparison_sets.length)fail('comparison set missing');
    for(const s of d.comparison_sets){
      if(s.kind!=='shared-workload'||!Array.isArray(s.run_ids)||!s.run_ids.length||new Set(s.run_ids).size!==s.run_ids.length)fail('comparison membership invalid');
      const members=s.run_ids.map(id=>d.runs.find(r=>r.id===id)),ref=members.find(r=>r?.id===s.reference_id);
      if(!ref||ref.role!=='reference')fail('explicit reference missing');
      if(members.some(r=>!r||r.role==='diagnostic'||r.workload_sha256!==s.workload_sha256||r.foundation!==ref.foundation||r.unit!==ref.unit))fail('incompatible catalog comparison');
      if(!hash(s.offered_workload_sha256)||!hash(s.workload_seeds_sha256)||members.some(r=>r.offered_workload_sha256!==s.offered_workload_sha256||r.workload_seeds_sha256!==s.workload_seeds_sha256))fail('offered workload endpoints or seed domains differ');
      for(const r of members)for(const k of ['offered_requests','demand_units','slots'])if(r[k]!==ref[k])fail('comparison population mismatch');
    }
  }
}

export class FairnessModel {
  constructor(payload,{legacy=null,error=null,comparisonSetId=null}={}){
    this.state={screen:'access',comparison:'catalogs',catalog:'all',classes:'all'};
    this.draft={comparison:this.state.comparison,catalog:this.state.catalog,classes:this.state.classes};
    this.pending=false;
    this.sources=new Map();this.legacy=clone(legacy);this.legacyError=null;this.error=error;
    if(error)return;
    try{
      this.feed=new ReservationFeed(payload).data;
      if(!comparisonSetId&&this.feed.comparison_sets.length!==1)fail('choose an explicit comparison set; multiple sets cannot be pooled');
      this.comparison=this.feed.comparison_sets.find(s=>s.id===(comparisonSetId??this.feed.comparison_sets[0].id));
      if(!this.comparison)fail('selected comparison set unavailable');
      this.catalogs=this.comparison.run_ids.map(id=>this.feed.runs.find(r=>r.id===id));
      this.reference=this.catalogs.find(r=>r.id===this.comparison.reference_id);
      const exposure=this.feed.exposure_definition.class_id;
      this.classes=[...this.feed.classes].sort((a,b)=>Number(a.id===exposure)-Number(b.id===exposure)).map(c=>({...c,color:c.id===exposure?'purple':classColor(c.id)}));
      if(legacy&&(!Array.isArray(legacy.entries)||legacy.entries.some(e=>!e||typeof e.id!=='string'||typeof e.kind!=='string')||!legacy.lineage_edges||typeof legacy.lineage_edges!=='object'||Array.isArray(legacy.lineage_edges)||Object.values(legacy.lineage_edges).some(v=>typeof v!=='string')||legacy.schema_version!==1)){this.legacyError='Legacy catalog schema unavailable';this.legacy=null;}
      this.vm=this.buildViewModel();
    }catch(error){this.error=error.message;this.sources.clear();}
  }
  setState(key,value){
    const valid={screen:['access','tradeoffs','evidence'],comparison:['catalogs','foundations'],catalog:['all',...(this.catalogs??[]).map(r=>r.id)],classes:['all',...(this.classes??[]).map(c=>c.id)]};
    if(!valid[key]?.includes(value))return false;this.state[key]=value;
    if(Object.hasOwn(this.draft,key))this.draft[key]=value;
    this.pending=Object.keys(this.draft).some(k=>this.draft[k]!==this.state[k]);return true;
  }
  setDraft(key,value){
    const valid={comparison:['catalogs','foundations'],catalog:['all',...(this.catalogs??[]).map(r=>r.id)],classes:['all',...(this.classes??[]).map(c=>c.id)]};
    if(this.error||!valid[key]?.includes(value))return false;
    this.draft[key]=value;this.pending=Object.keys(this.draft).some(k=>this.draft[k]!==this.state[k]);return true;
  }
  applyDraft(){
    const valid={comparison:['catalogs','foundations'],catalog:['all',...(this.catalogs??[]).map(r=>r.id)],classes:['all',...(this.classes??[]).map(c=>c.id)]};
    if(this.error||!Object.keys(valid).every(k=>valid[k].includes(this.draft[k])))return false;
    if(!Object.keys(valid).some(k=>this.draft[k]!==this.state[k])){this.pending=false;return false;}
    for(const key of Object.keys(valid))this.state[key]=this.draft[key];
    this.pending=false;return true;
  }
  viewModel(){return this.error?{error:this.error}:this.vm;}
  register(id,value){if(this.sources.has(id))fail('duplicate inspector key');this.sources.set(id,value);return id;}
  source(id){if(!this.sources.has(id))throw new Error('Unknown fairness source identity');return clone(this.sources.get(id));}
  export(){
    if(this.error)throw new Error(this.error);
    const records=this.state.screen==='access'?(this.state.catalog==='all'?this.catalogs:this.catalogs.filter(r=>r.id===this.state.catalog)):this.state.screen==='tradeoffs'?(this.state.comparison==='foundations'?this.diagnosticRuns():this.catalogs):this.feed.runs;
    return {domain:this.feed.domain,prepared_at:this.feed.prepared_at,source_observed_at:this.feed.source_observed_at,manifest_sha256:this.feed.manifest_sha256,adapter_sha256:this.feed.adapter_sha256,selection:clone(this.state),selection_boundary:'Class visibility is display-only. Full class denominators and provenance retained. Runs are separate conditions, not additive populations.',comparison:clone(this.comparison),runs:clone(records),legacy_catalog:this.state.screen==='evidence'?clone(this.legacy):undefined};
  }
  diagnosticRuns(){return this.feed.runs.filter(r=>r.role==='diagnostic'||r.id===this.reference.id);}
  acceptance(r){return r.acceptance.source_result==='ACCEPTED_INHERITED'?{label:'Original reservation result accepted · limited scope',tone:'accepted'}:{label:'Original acceptance: '+(r.acceptance.source_result??'Unknown'),tone:'pending'};}
  delta(value,lowerBetter=false){return {text:signed(value),direction:value===null||value===0?'':value>0?'↑':'↓',tone:value===null||value===0?'neutral':(lowerBetter?value<0:value>0)?'good':'bad'};}
  axis(values){const finite=values.filter(Number.isFinite);if(!finite.length)return {domain:[0,100],ticks:[0,25,50,75,100]};const lo=Math.min(...finite),hi=Math.max(...finite),pad=Math.max((hi-lo)*.15,.5),min=Math.max(0,Math.floor((lo-pad)*10)/10),max=Math.min(100,Math.ceil((hi+pad)*10)/10);return {domain:[min,max],ticks:Array.from({length:5},(_,i)=>Number((min+(max-min)*i/4).toFixed(2)))};}
  focus(r){
    const exposed=r.strata.find(s=>s.id==='exposed'),contrast=exposed.signed_contrast;
    return {title:'Focused source · '+r.label,badge:this.acceptance(r),totals:[{label:'Offered requests',value:r.offered_requests.toLocaleString('en-US')},{label:'Reservations',value:r.awarded_requests.toLocaleString('en-US')},{label:'Unserved requests',value:r.unserved_requests.toLocaleString('en-US')}],ledger:this.classes.map(c=>{const row=r.classes.find(x=>x.id===c.id);return {classId:c.id,label:c.label,awarded:row.awarded_requests,offered:row.offered_requests,unserved:row.unserved_requests,accessText:percent(row.access),accessPercent:pct(row.access)};}),definitions:['Access = credited reservation units / declared demand units. Admission = awarded requests / offered requests. They coincide only when the source demand/allocation accounting makes them equal.','Zero demand is undefined, not zero access. The absolute gap is maximum minus minimum access across positive-demand classes; it needs at least two classes.','Classes shown is display-only: catalog totals and all-class gaps do not change. Original accounting unit: '+r.unit,'Source acceptance: '+r.acceptance.scope],notes:[{title:'All-slot absolute gap: '+gap(r.access_gap),text:'Pooled access includes all offered requests, including unserved offers.'},{title:'Shared-exposure absolute gap: '+gap(exposed.access_gap),text:`Signed ${contrast.left_class} − ${contrast.right_class}: ${signed(pct(contrast.value))} pp. Signed ordering and absolute disparity are different quantities.`},{title:'Interpretation remains bounded',text:r.acceptance.interpretation}],sourceId:idFor(r.id)};
  }
  buildViewModel(){
    const d=this.feed,ref=this.reference,exposure=d.exposure_definition;
    for(const run of d.runs){this.register(idFor(run.id),{domain:d.domain,preparation:{prepared_at:d.prepared_at,manifest_sha256:d.manifest_sha256,adapter_sha256:d.adapter_sha256},run});for(const stratum of run.strata)this.register(idFor(run.id,stratum.id),{domain:d.domain,run_id:run.run_id,unit:run.unit,stratum,derivation:{definition:exposure,rule:'Partition slots by presence of offered exposure-class requests, retaining every offered request and empty slot. Never partition by success.'},raw_files:run.raw_files,support:run.support,acceptance:run.acceptance});}
    const points=this.catalogs.filter(r=>r.access_gap!==null&&r.admission!==null).map(r=>({id:r.id,label:r.label,x:pct(r.access_gap),y:pct(r.admission),shape:r.id===ref.id?'square':'circle',sourceId:idFor(r.id),description:`${r.label}: admission ${fmt(pct(r.admission))}%; absolute all-class access gap ${gap(r.access_gap)}.`})),x=this.axis(points.map(p=>p.x)),y=this.axis(points.map(p=>p.y));
    const acceptanceNotes=this.catalogs.map(r=>({title:r.label,text:r.acceptance.scope+' · '+r.acceptance.interpretation}));
    const legacySource=this.register('legacy-catalog',this.legacy??{error:this.legacyError??'Legacy catalog unavailable. No proxy measures substituted.'});
    const serviceSource=this.register('service-contract',{source_contracts:d.code_references,workload_definition:d.workload_definition,comparison_sets:d.comparison_sets,exposure_definition:exposure,source_observed_at:d.source_observed_at,prepared_at:d.prepared_at,manifest_sha256:d.manifest_sha256,runs:d.runs.map(r=>({id:r.id,run_id:r.run_id,acceptance:r.acceptance,config_conflicts:r.config_conflicts,raw_files:r.raw_files}))});
    const rqs=[
      {id:'RQ1',title:'Does fairness-aware mediation change performance, stability and service equity?',badges:[{label:'Unmediated reservation observations available'},{label:'Mediation effect not measured',tone:'pending'}],current:'Demand, allocation, unserved offers and class access for fixed simulated reservation contexts.',needed:'Approved mediation ON/OFF comparisons with identical offered-population identities and eligible utility/stability outcomes.'},
      {id:'RQ2',title:'Where do service disparities arise under degraded context?',badges:[{label:'Congestion stratification available'},{label:'Threat-conditioned service evidence missing',tone:'pending'}],current:'Arrival-class exposure decomposition. This is not a threat-conditioned service experiment.',needed:'Verified threat/runtime context, matched observation regimes and eligible workload/service ledgers.'},
      {id:'RQ3',title:'How do policy, allocator, replay and mediation interact?',badges:[{label:'Legacy proxy evidence retained'},{label:'Service interaction evidence missing',tone:'pending'}],current:'Separate model/reward proxies and reservation traces. Replay learning history is not physical service capacity.',needed:'Policy/allocator/replay identities with approved service comparisons and preserved original blocks; no cross-domain pooling.'}
    ].map(r=>({...r,sourceId:this.register('rq:'+r.id,{question:r,service_contract:serviceSource,source_contracts:d.code_references,acceptance:acceptanceNotes,missing_is_not_zero:true})}));
    const proxyCount=this.legacy?.entries.filter(e=>e.kind==='MODEL_REWARD_PROXY').length;
    return {
      meta:{title:'Who benefits from network access?',subtitle:'Reservation access, congestion exposure & utility–equity tradeoffs.',notice:'LOCAL · SOURCE-BACKED',scope:'DSCI602 · unmediated reservation simulation',sourceRecordedAt:d.source_observed_at,preparedAt:d.prepared_at,footer:'Original result acceptance retained · new stratified interpretation pending · no physical delivery claim'},
      controls:{catalogAllLabel:'All eligible catalogs · separate rows',catalogs:this.catalogs.map(r=>({id:r.id,label:r.label})),classes:this.classes},
      access:{scope:`${this.comparison.label} · ${ref.offered_requests} offered requests per condition · ${ref.slots} slots`,metricLabel:'Demand-normalized reservation access (%) · common 0–100 scale',boundary:'Arrival classes are workload classes, not protected demographics. Pooled and same-slot access answer different questions; this is not a causal discrimination test.',badge:{label:'Stratified interpretation: review pending',tone:'pending'},strata:ref.strata.map(s=>({id:s.id,label:s.label,description:s.slots+' slots'})),defaultFocus:ref.id,rows:this.catalogs.map(r=>({id:r.id,label:r.label,foundation:r.foundation,cells:r.strata.map(s=>({stratumId:s.id,bars:this.classes.map(c=>{const row=s.classes.find(v=>v.id===c.id);return {classId:c.id,label:c.label,percent:pct(row.access),display:percent(row.access),state:row.demand_units===0?'No declared demand; denominator is zero':undefined};}),gapText:'All-class gap '+gap(s.access_gap),sourceId:idFor(r.id,s.id)}))})),focusByCatalog:Object.fromEntries(this.catalogs.map(r=>[r.id,this.focus(r)]))},
      tradeoffs:{title:'More access, smaller disparity?',subtitle:'Fixed catalog realizations · descriptive comparisons only',scope:'Compare admission and gap together. Plot axes are zoomed; exact outcomes remain below. Neither axis is an acceptance score.',deltaTitle:'Changes from '+ref.label,boundary:'Catalog graph, route set and preferences vary together. Shared offered population does not prove matched routes or trajectories. No independent-replicate, causal topology or mediation-effect claim.',scatter:{title:'Admission versus all-class access gap',description:'Separate fixed catalog conditions; reference guides identify the explicit baseline.',xLabel:'← Smaller absolute access gap (pp)',yLabel:'↑ Reservation admission (%)',xDomain:x.domain,xTicks:x.ticks,yDomain:y.domain,yTicks:y.ticks,reference:{x:pct(ref.access_gap),y:pct(ref.admission)},points},deltas:this.catalogs.map(r=>({id:r.id,label:r.label,awards:this.delta(r.awarded_requests-ref.awarded_requests),gap:this.delta(r.access_gap===null||ref.access_gap===null?null:pct(r.access_gap-ref.access_gap),true),sourceId:idFor(r.id)})),outcomes:this.catalogs.map(r=>({id:r.id,label:r.label,reservations:`${r.awarded_requests} / ${r.offered_requests}`,unserved:r.unserved_requests,accessText:percent(r.access),accessPercent:pct(r.access),gapText:gap(r.access_gap),sourceId:idFor(r.id)})),callouts:[{title:'Two denominators, no hidden pooling.',text:'Admission is awards / offers. Total access is allocation / demand. Catalog rows remain separate; no global winner or significance is inferred.',tone:'neutral'}]},
      diagnostics:{title:'A smaller gap can coexist with much less service',subtitle:'Separate foundation diagnostics · distinct accounting and routing context',metricLabel:'Reservation admission (%) · common 0–100 scale',boundary:'No connected scale-response or causal policy comparison. Different reservation-unit mappings and inherited configuration conflicts remain visible in each source inspector.',rows:this.diagnosticRuns().map(r=>({id:r.id,label:r.foundation,percent:pct(r.admission),accessText:r.admission===null?'Undefined — no offers':fmt(pct(r.admission))+'%',gapText:gap(r.access_gap),classValues:r.classes.map(c=>({classId:c.id,label:this.classes.find(v=>v.id===c.id).label,display:percent(c.access),accessPercent:pct(c.access)})),unserved:r.unserved_requests,state:r.config_conflicts.length?'Separate context · accounting/config mapping disclosed':'Separate-context diagnostic',sourceId:idFor(r.id)}))},
      evidence:{intro:'Evidence is tracked by claim, not by file existence. Technical preparation does not create new scientific acceptance.',rqs,service:{title:'Reservation-access evidence',notes:[{title:'Immutable source ledgers',text:`${d.runs.length} separately identified runs. Every offered request is retained; all source hashes, original validation envelopes and review records are inspectable.`},{title:'Acceptance and clocks stay separate',text:'Original scoped result acceptance is inherited, not renewed. Source-observation clock remains unknown where absent. New congestion interpretation remains pending.'}],sourceId:serviceSource},legacy:{title:'Legacy model / reward proxy lane',notes:[{title:this.legacy?'Historical artifact catalog':'Legacy source unavailable',text:this.legacy?`${proxyCount} proxy artifact entries, not independent experiments or additive populations. ${this.legacy.boundary}`:this.legacyError??'No proxy measures substituted.'},{title:'Explicit lineage and review',text:'Originals, corrections, derived prefixes and projections remain inspectable without adding overlapping populations. Underlying proxy artifacts were not revalidated by this service preparation.'}],stages:[{label:'Original'},{label:'Corrected'},{label:'Derived'},{label:'Projection'}],sourceId:legacySource},planned:['Threats, MAB policies, mediation and physical delivery controls require eligible service evidence; they are not inferred from legacy reward proxies.','No fabricated latency, fidelity, starvation, significance or mediation measure. Service and quantum evidence remain separate domains.']}
    };
  }
}
