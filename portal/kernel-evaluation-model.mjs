// Evaluated course data. Historical readiness and illustrative modes are unchanged.
import {KernelModel} from './kernel-model.mjs';
import {KernelStudyAnalysis,metricScore as score} from './kernel-study-analysis.mjs';

const roster=[
 ['quantum','Quantum-kernel SVR','blue','circle'],
 ['analytic','Analytic plug-in','green','diamond'],
 ['rbf','RBF-SVR','purple','square'],
 ['ridge','Ridge regression','amber','triangle'],
 ['mean','Training mean','gray','cross']
];
const cell=text=>({text:String(text)});
const table=(headers,rows)=>({headers,rows:rows.map(row=>row.map(cell))});
const number=value=>value.toFixed(5);

export class KernelEvaluationModel extends KernelModel {
 constructor(data){
  super(null,{error:'Evaluated course contract'});
  if(data?.schema!=='csci739-kernel-evaluation/v1'||!Array.isArray(data.predictions)
   ||!data.predictions.length||!Array.isArray(data.timings)||!data.qualification
   ||!Number.isFinite(data.qualification.max_formula_difference)
   ||data.qualification.max_formula_difference>1e-12)throw new Error('Qualified course evaluation required');
  const ids=new Set(),identities=new Set(),parents=new Map(data.parents.map(row=>[row.parent,row]));
  if(parents.size!==data.parents.length||parents.size!==data.config.seeds.length*data.config.split_sizes.reduce((sum,size)=>sum+size,0))
   throw new Error('Complete distinct parent membership required');
  for(const row of data.predictions){
   const identity=JSON.stringify([row.run,row.coverage,row.noise,row.method,row.parent]);
   if(ids.has(row.id)||identities.has(identity)||!data.config.seeds.includes(row.run)||!roster.some(([id])=>id===row.method)
     ||row.split!=='test'||parents.get(row.parent)?.split!=='test'
     ||(parents.get(row.parent)?.run!==undefined&&parents.get(row.parent).run!==row.run)
     ||parents.get(row.parent)?.target!==row.target
     ||!data.config.coverages.includes(row.coverage)||!data.config.noise.includes(row.noise)
     ||![row.target,row.prediction].every(value=>Number.isFinite(value)&&value>=0&&value<=1))
     throw new Error('Invalid held-out prediction identity, target or value');
   ids.add(row.id);identities.add(identity);
  }
  const expected=data.config.seeds.length*data.config.coverages.length*data.config.noise.length*5*data.config.split_sizes[2];
  if(data.predictions.length!==expected)throw new Error('Incomplete course study');
  for(const run of data.config.seeds)for(const coverage of data.config.coverages)for(const noise of data.config.noise)for(const [method] of roster){
   const rows=data.predictions.filter(row=>row.run===run&&row.coverage===coverage&&row.noise===noise&&row.method===method);
   const times=data.timings.filter(row=>row.run===run&&row.coverage===coverage&&row.noise===noise&&row.method===method);
   if(rows.length!==data.config.split_sizes[2]||times.length!==1||!['fit_seconds','predict_seconds','selection_seconds'].every(key=>Number.isFinite(times[0][key])&&times[0][key]>=0))
    throw new Error('Incomplete matched condition or runtime evidence');
  }
  this.data=structuredClone(data);this.analysis=new KernelStudyAnalysis(this.data);this.error=null;
  this.state={screen:'response',mode:'source',coverage:data.config.coverages[0],noise:data.config.noise[0],
   metric:'mae',run:'all',primary:'quantum',reference:'analytic',tolerance:.05,diagnostic:'residual',cost:'total',methods:roster.map(([id])=>id)};
  this.draft=structuredClone(this.state);
 }
 get methods(){return roster.map(([id,label,color_token,shape])=>({id,label,short:label,color_token,shape}));}
 get pending(){return JSON.stringify(this.state)!==JSON.stringify(this.draft);}
 validatedSetting(key,value){
  if(['coverage','noise'].includes(key)){value=Number(value);
   return this.data.config[key==='coverage'?'coverages':'noise'].includes(value)?value:undefined;}
  if(key==='metric'&&['mae','rmse'].includes(value))return value;
  if(key==='run'&&(value==='all'||this.data.config.seeds.includes(Number(value))))return value==='all'?'all':Number(value);
  if(['primary','reference'].includes(key)&&roster.some(([id])=>id===value))return value;
  if(key==='tolerance'&&[.01,.02,.05,.1].includes(Number(value)))return Number(value);
  if(key==='cost'&&['selection','fit','predict','total'].includes(value))return value;
  if(key==='diagnostic'&&['residual','prediction','paired'].includes(value))return value;
 }
 setState(key,value){
  if(key==='screen'&&['response','diagnostics','sources'].includes(value)){
   this.state.screen=value;this.draft.screen=value;return true;
  }
  const next=this.validatedSetting(key,value);
  if(next===undefined)return false;
  this.state[key]=next;this.draft[key]=next;return true;
 }
 setDraft(key,value){return this.setState(key,value);}
 applyDraft(){return true;}
 toggleDraftMethod(id){return this.toggleMethod(id);}
 toggleMethod(id){
  if(!this.methods.some(method=>method.id===id))return false;
  const current=this.state.methods;
  if(current.includes(id)){if(current.length===1)return false;this.state.methods=current.filter(x=>x!==id);}
  else this.state.methods=[...current,id];
  this.draft=structuredClone(this.state);return true;
 }
 allDraftMethods(){this.state.methods=roster.map(([id])=>id);this.draft=structuredClone(this.state);return true;}
 rows(method,noise=this.state.noise){return this.analysis.rows(method,{...this.state,noise});}
 source(){return structuredClone(this.data);}
 export(){return {schema:'csci739-selected-kernel-evidence/v1',analysisRevision:'K2',
  settings:structuredClone(this.state),selection:{unit:'held-out parent within condition',
   predictions:this.data.predictions.filter(r=>r.coverage===this.state.coverage&&r.noise===this.state.noise&&this.analysis.runs(this.state).includes(r.run)),
   paired:this.analysis.paired(this.state.primary,this.state.reference,this.state)},study:this.source()};}
 plot(scatter=false){
  const state=this.state,residual=scatter&&state.diagnostic!=='prediction',paired=scatter&&state.diagnostic==='paired';
  const series=this.methods.filter(m=>!paired||m.id===state.primary).map(method=>{
   const points=scatter?(paired?this.analysis.paired(state.primary,state.reference,state).pairs.map(row=>({x:row.target,y:row.gap,
    label:method.label+' − '+this.label(state.reference)+' · run '+row.run+' · '+row.parent+' · absolute-error gap '+number(row.gap)})):
    this.rows(method.id).map(row=>({x:row.target,y:residual?row.prediction-row.target:row.prediction,
    label:method.label+' · run '+row.run+' · '+row.parent+' · target '+number(row.target)+' · prediction '+number(row.prediction)+' · residual '+number(row.prediction-row.target)}))):
    this.data.config.noise.map(noise=>{const summary=this.analysis.summary(method.id,{...state,noise});
     return {x:noise,y:summary.score,low:summary.min,high:summary.max,
      label:method.label+' · noise '+noise+' · pooled '+state.metric+' '+number(summary.score)+' · run range '+number(summary.min)+' to '+number(summary.max)};});
   return {methodId:method.id,points,segments:[points],forceVisible:paired};
  });
  const visible=series.filter(s=>s.forceVisible||state.methods.includes(s.methodId)),ys=visible.flatMap(s=>s.points.flatMap(p=>[p.low??p.y,p.high??p.y]));
  const limit=Math.max(.01,...ys.map(Math.abs))*1.12;
  const ymin=residual?-limit:0,ymax=residual?limit:scatter?1:limit;
  const ticks=(min,max)=>Array.from({length:5},(_,i)=>({value:min+i*(max-min)/4,label:(min+i*(max-min)/4).toFixed(2)}));
  return {kind:scatter?'scatter':'line',series,xDomain:scatter?[0,1]:[0,Math.max(...this.data.config.noise)],
   yDomain:[ymin,ymax],xTicks:scatter?ticks(0,1):this.data.config.noise.map(value=>({value,label:String(value)})),yTicks:ticks(ymin,ymax),
   xLabel:scatter?'Simulator target fidelity':'Recorded sensor noise σ',
   yLabel:scatter?(paired?'Absolute-error gap · focal − reference':residual?'Residual · prediction − target':'Held-out prediction'):state.metric.toUpperCase()+' · fidelity units',
   description:scatter?(paired?'Matched absolute-error differences':residual?'Signed prediction residuals against target fidelity':'Held-out predictions against simulator targets'):'Pooled held-out error; whiskers span observed run-level scores',
   selectedX:scatter?undefined:state.noise,identity:scatter&&!residual,zero:residual};
 }
 costPlot(){
  const state=this.state,costLabel={total:'Selection + fit + inference',selection:'Validation selection',fit:'Final fit',predict:'Test inference'}[state.cost],series=this.methods.map(method=>{
   const cost=this.analysis.cost(method.id,state),seconds=cost[state.cost];
   return {methodId:method.id,points:seconds>0?[{x:Math.log10(seconds),y:score(this.rows(method.id),state.metric),
    label:method.label+' · '+state.cost+' '+seconds.toPrecision(5)+' seconds per run · '+state.metric+' '+number(score(this.rows(method.id),state.metric))}]:[]};
  });
  const points=series.filter(s=>state.methods.includes(s.methodId)).flatMap(s=>s.points);
  const low=Math.floor(Math.min(...points.map(p=>p.x),0)),high=Math.max(low+1,Math.ceil(Math.max(...points.map(p=>p.x),0)));
  const ymax=Math.max(.01,...points.map(p=>p.y))*1.15;
  return {kind:'scatter',series,xDomain:[low,high],yDomain:[0,ymax],
   xTicks:Array.from({length:high-low+1},(_,i)=>({value:low+i,label:'1e'+(low+i)})),
   yTicks:Array.from({length:5},(_,i)=>({value:i*ymax/4,label:(i*ymax/4).toFixed(2)})),
   xLabel:costLabel+' seconds per run · logarithmic axis',yLabel:state.metric.toUpperCase()+' · fidelity units',
   description:'Accuracy versus measured '+costLabel+' cost; lower and left is better. Zero timings omitted from logarithmic axis.'};
 }
 label(id){return this.methods.find(m=>m.id===id).label;}
 scientific(){
  const state=this.state,analysis=this.analysis,metric=state.metric.toUpperCase(),primary=this.label(state.primary),reference=this.label(state.reference);
  const paired=analysis.paired(state.primary,state.reference,state),ps=analysis.summary(state.primary,state);
  const populated=analysis.bins(state.primary,state.reference,state).filter(b=>b.n),largestBias=populated.reduce((a,b)=>Math.abs(a.bias)>Math.abs(b.bias)?a:b);
  const focalCost=analysis.cost(state.primary,state),referenceCost=analysis.cost(state.reference,state);
  const ranking=this.methods.map(m=>({id:m.id,label:m.label,...analysis.summary(m.id,state)})).sort((a,b)=>a.score-b.score);
  const conditions=analysis.conditions(state.primary,state.reference,state),values=conditions.flatMap(row=>row.cells),epsilon=1e-12;
  const signed=v=>(v>=0?'+':'')+number(v),pct=(n,d)=>(100*n/d).toFixed(1)+'%';
  const lowNoise=Math.min(...this.data.config.noise),highNoise=Math.max(...this.data.config.noise);
  const noiseGap=analysis.summary(state.primary,{...state,noise:highNoise}).score-analysis.summary(state.primary,{...state,noise:lowNoise}).score;
  const full=Math.max(...this.data.config.coverages),partial=Math.min(...this.data.config.coverages);
  const missingGap=analysis.summary(state.primary,{...state,coverage:partial}).score-analysis.summary(state.primary,{...state,coverage:full}).score;
  return {findings:[
   {title:'Lowest observed '+metric+' in this condition',text:ranking[0].label+' = '+number(ranking[0].score)+'. Ranking compares all five estimators on '+paired.n+' held-out parents; it can change with metric, run and observation condition.'},
   {title:primary+' compared with '+reference,text:metric+' gap '+signed(paired.gap)+'. Focal error is lower in '+paired.runs.filter(r=>r.gap < -epsilon).length+'/'+paired.runs.length+' selected runs. Absolute-error wins/ties/losses: '+paired.wins+'/'+paired.ties+'/'+paired.losses+' ('+pct(paired.wins,paired.n)+' wins).'},
   {title:'Noise and missingness sensitivity',text:primary+': '+metric+' change from σ '+lowNoise+' to '+highNoise+' is '+signed(noiseGap)+' at '+state.coverage+' observed links. Change from '+full+' to '+partial+' links is '+signed(missingGap)+' at σ '+state.noise+'. These are recorded condition contrasts, not a universal monotonicity claim.'},
   {title:'Target-dependent error and measured cost',text:primary+' has largest observed absolute bin bias '+signed(largestBias.bias)+' among nonempty fixed target bins in ['+largestBias.lower.toFixed(1)+', '+largestBias.upper.toFixed(1)+(largestBias.upper===1?']':')')+' ('+largestBias.n+' parents). '+ps.within+'/'+ps.n+' predictions fall within ±'+state.tolerance+'. Mean total recorded cost: '+primary+' '+focalCost.total.toFixed(5)+' s/run; '+reference+' '+referenceCost.total.toFixed(5)+' s/run. Bins are descriptive.'},
   {title:'Pattern across all recorded conditions',text:primary+' has lower '+metric+' than '+reference+' in '+values.filter(v=>v.gap < -epsilon).length+'/'+values.length+' conditions; ties '+values.filter(v=>Math.abs(v.gap)<=epsilon).length+'. These cells reuse the same '+paired.n+' test parents. No extra independent sample count is created.'}
  ],conditionMap:{headers:['Observed links / noise σ',...this.data.config.noise.map(String)],rows:conditions.map(row=>[
   cell(row.coverage+' / '+this.data.config.links),...row.cells.map(value=>({text:signed(value.gap),tone:Math.abs(value.gap)<=epsilon?'zero':value.gap<0?'lower':'higher',
    condition:{coverage:value.coverage,noise:value.noise},selected:state.coverage===value.coverage&&state.noise===value.noise,
    label:primary+' − '+reference+' '+metric+' gap '+signed(value.gap)+'; '+value.n+' matched test parents; click to inspect'}))])},
   comparisonTitle:primary+' versus '+reference,comparisonSubtitle:metric+'(focal) − '+metric+'(reference). Negative = lower focal error. Click a condition to inspect it.',
   pairedTable:table(['Run','Parents',primary+' '+metric,reference+' '+metric,'Gap','Abs-error W / T / L'],paired.runs.map(r=>[
    r.run,r.n,number(analysis.summary(state.primary,{...state,run:r.run}).score),number(analysis.summary(state.reference,{...state,run:r.run}).score),signed(r.gap),r.wins+' / '+r.ties+' / '+r.losses])),
   tailTable:table(['Estimator','Bias','Median |error|','90th percentile |error|','Worst |error|','Within ±'+state.tolerance],this.methods.filter(m=>state.methods.includes(m.id)).map(m=>{
    const s=analysis.summary(m.id,state);return [m.label,signed(s.bias),number(s.median),number(s.p90),number(s.worst),s.within+'/'+s.n+' ('+pct(s.within,s.n)+')'];})),
   binTable:table(['Target interval','Parents',primary+' '+metric,reference+' '+metric,'Focal bias','Focal within ±'+state.tolerance],analysis.bins(state.primary,state.reference,state).map((b,i)=>[
    '['+b.lower.toFixed(1)+', '+b.upper.toFixed(1)+(i===4?']':')'),b.n,b.n?number(b.score):'N/A',b.n?number(b.referenceScore):'N/A',b.n?signed(b.bias):'N/A',b.n?b.within+'/'+b.n:'N/A'])),
   pairedNote:'Win = focal absolute error smaller by >1e-12; tie = absolute-error gap ≤1e-12 in magnitude. These counts always use absolute error, including when the aggregate metric is RMSE. Prediction tolerance ±'+state.tolerance+' is a separate diagnostic. Three observed runs do not establish statistical significance.',
   diagnosticTitle:state.diagnostic==='paired'?primary+' versus '+reference+' · paired errors':state.diagnostic==='residual'?'Where do estimators overpredict or underpredict?':'Predicted versus simulator fidelity',
   diagnosticNote:state.diagnostic==='paired'?'Below zero = smaller focal absolute error; above zero = larger. Each point is a matched parent.':state.diagnostic==='residual'?'Above zero = overprediction; below zero = underprediction. Inspect target bins for systematic error.':'The dashed identity line is perfect prediction.',
   ps};
 }
 viewModel(){
  const state=this.state,rows=this.rows(state.reference),n=rows.length,science=this.scientific();
  const shown=this.methods.filter(method=>state.methods.includes(method.id));
  const summary=shown.map(method=>[method.label,number(score(this.rows(method.id),state.metric)),
    (score(this.rows(method.id),state.metric)-score(rows,state.metric)).toFixed(5)]);
  const runtimes=shown.map(method=>{
   const cost=this.analysis.cost(method.id,state);
   return [method.label,number(score(this.rows(method.id),state.metric)),cost.selection.toFixed(5),cost.fit.toFixed(5),cost.predict.toFixed(5),cost.perPredictionMs.toFixed(4),cost.total.toFixed(5)];
  });
  const fields=[
   {key:'coverage',attribute:'data-kernel-setting',label:'Observed links',value:state.coverage,options:this.data.config.coverages.map(value=>({value,label:value+' / '+this.data.config.links}))},
   {key:'noise',attribute:'data-kernel-setting',label:'Sensor noise σ',value:state.noise,options:this.data.config.noise.map(value=>({value,label:String(value)}))},
   {key:'metric',attribute:'data-kernel-setting',label:'Error metric',value:state.metric,options:['mae','rmse'].map(value=>({value,label:value.toUpperCase()}))},
   ...[
    {key:'run',label:'Run / seed',options:[{value:'all',label:'All runs · pooled'},...this.data.config.seeds.map(value=>({value,label:String(value)}))]},
    {key:'primary',label:'Focal estimator',options:this.methods.map(m=>({value:m.id,label:m.label}))},
    {key:'reference',label:'Reference estimator',options:this.methods.map(m=>({value:m.id,label:m.label}))},
    {key:'tolerance',label:'Absolute-error tolerance',options:[.01,.02,.05,.1].map(value=>({value,label:'±'+value+' fidelity units'}))},
    {key:'cost',label:'Cost axis',options:[{value:'total',label:'Selection + fit + inference'},{value:'predict',label:'Test inference only'},{value:'fit',label:'Final fit only'},{value:'selection',label:'Validation selection only'}]},
    {key:'diagnostic',label:'Diagnostic plot',options:[{value:'residual',label:'Residual vs target'},{value:'prediction',label:'Prediction vs target'},{value:'paired',label:'Paired error gap vs target'}]}
   ].map(field=>({...field,attribute:'data-kernel-setting',value:state[field.key]})),
   {key:'methods',kind:'choices',attribute:'data-kernel-method',allAttribute:'data-kernel-all',label:'Displayed estimators',values:state.methods,options:this.methods.map(method=>({value:method.id,label:method.label}))}
  ];
  return {state:structuredClone(state),methods:this.methods.map(method=>({...method,colorToken:method.color_token,visible:state.methods.includes(method.id)})),
   modes:[{id:'source',label:'Evaluated simulator study'}],
   tabs:[{id:'response',label:'Patterns and comparisons'},{id:'diagnostics',label:'Residuals and cost'},{id:'sources',label:'Methods and sources'}],
   meta:{title:'Can a quantum kernel estimate network fidelity?',
    subtitle:this.data.config.seeds.length+' independent course runs · five estimators · matched held-out link configurations',
    notice:this.data.claim_scope,scope:n+' held-out parents per method · '+state.coverage+'/'+this.data.config.links+' links · σ '+state.noise+' · '+(state.run==='all'?'all '+this.data.config.seeds.length+' runs':'seed '+state.run),
    preparedAt:this.data.generated_at,sourceObservedAt:this.data.generated_at,
    footer:'Ideal statevector simulation. Timing is local wall-clock cost. Three seeds support a bounded descriptive comparison.'},
   availability:{hasResults:true},
   configuration:{id:'kernel-evaluated-settings',title:'Analysis settings',fields,fieldAttribute:'data-kernel-draft',
    loadAttribute:'data-kernel-load',pending:false,automatic:true,summary:'Current condition, focal/reference estimators and diagnostic settings are included in exports.',note:'Controls query the recorded study. They do not retrain, resplit or synthesize observations.'},
   response:{...science,title:'Held-out error versus observation noise',subtitle:'Points pool selected test parents. Whiskers span selected run-level scores (descriptive min–max, not confidence intervals). Each condition reuses the same parents.',
    plot:this.plot(),takeaway:science.findings[0].text,
    table:table(['Estimator',state.metric.toUpperCase(),'Error − '+this.label(state.reference)],summary),
    exactTable:table(['Estimator',...this.data.config.noise.map(String)],shown.map(method=>[method.label,...this.data.config.noise.map(noise=>number(score(this.rows(method.id,noise),state.metric)))])),
    notes:[{title:'Class connection',text:'RY/RZ feature encoding, CZ entanglers, statevector overlaps and a positive-semidefinite fidelity kernel.'},
     {title:'Encoding limitation',text:'With the specified two-layer π encoding, changes in the last two mask qubits can become global phase at fixed imputed link values. The kernel can therefore merge distinct missingness patterns. This experiment evaluates that fixed feature map.'},
     {title:'Validation',text:'Nine validation candidates for each learned method. Test parents stay out of preprocessing and tuning.'},
     {title:'Target',text:'Paper8RewardFunction.compute returns the fidelity target as its second component.'}]},
   diagnostics:{...science,title:science.diagnosticTitle,subtitle:science.diagnosticNote,
    plot:this.plot(true),costPlot:this.costPlot(),exactTable:table(['Estimator','Run','Parent','Target','Prediction'],
     this.data.predictions.filter(row=>row.coverage===state.coverage&&row.noise===state.noise&&this.analysis.runs(state).includes(row.run)&&state.methods.includes(row.method)).map(row=>
      [row.method,row.run,row.parent,number(row.target),number(row.prediction)])),
    table:table(['Estimator',state.metric.toUpperCase(),'Selection s','Final fit s',this.data.config.split_sizes[2]+' predictions s','Inference ms/case','Total s/run'],runtimes),
    notes:[{title:'Timing scope',text:'Mean across selected runs. Total = selection + final fit + test inference. ms/case divides test inference time by recorded test-set size. Quantum times include Qiskit feature-state and Gram-matrix construction. Validation search is separate from final fitting.'},
     {title:'Simulator cost',text:'Statevectors use six qubits and two feature-map layers. These measurements describe this computer and this experiment.'}]},
   evidence:{title:'How the course study uses the pipeline work',intro:this.data.claim_scope,
    matrix:table(['Source','Use'],[['Hybrid P5','Original registered course entry and routing provenance'],['Pipeline 165','Completed routing-reward comparison'],['Paper8 physics','Qualified final-fidelity target interface'],['CSCI739','Feature maps, quantum kernels, held-out regression evaluation']]),
    sections:[{title:'Qualified target',sourceId:'kernel-feed',notes:[{title:'Independent formula check',text:this.data.qualification.cases+' cases; maximum difference '+this.data.qualification.max_formula_difference}]},
     {title:'Course methods',sourceId:'kernel-feed',notes:[{title:'QML3 and Homework 3',text:'Feature encoding, fidelity overlaps, Gram matrices and classical kernel learners.'},{title:'QML0 and QML4',text:'Tensor ordering, state normalization, unitary gates and parameterized circuits.'}]}],
    steps:['Independent latent links','Group and split','Noisy/missing views','Train-only preparation','Matched estimators','Held-out error and cost'],
    contract:table(['Evidence','Recorded value'],[['Study schema',this.data.schema],['Physics source SHA-256',this.data.qualification.source_sha256],['Software',JSON.stringify(this.data.versions)],['Partition sizes',this.data.config.split_sizes.join(' / ')],['Seeds',this.data.config.seeds.join(', ')],['Target range','[0,1]'],['Hardware scope','Ideal statevector simulation']])}
  };
 }
}
