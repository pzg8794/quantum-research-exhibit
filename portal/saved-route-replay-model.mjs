// Transient replay analysis. This contract has no trained/held-out model rows.
import {KernelModel} from './kernel-model.mjs';
import {metricScore} from './kernel-study-analysis.mjs';
const cell=text=>({text:String(text)});
const table=(headers,rows)=>({headers,rows:rows.map(row=>row.map(cell))});
const finite=v=>Number.isFinite(v)&&v>=0&&v<=1;
export function validateSavedRouteReplay(data){
 if(data?.schema!=='csci739-saved-route-replay/v1'||!data.plan||data.experimentId!==data.plan.id
  ||data.plan.settings.mode!=='replay'||data.plan.learnedReady!==false||data.plan.independentGroups<1
  ||!data.qualification||!Number.isFinite(data.qualification.max_formula_difference)
  ||data.qualification.max_formula_difference>1e-12||!Array.isArray(data.routes)||!data.routes.length)
  throw Error('Qualified saved-route replay required');
 const routes=new Map(data.routes.map(r=>[r.parent,r]));
 if(routes.size!==data.plan.uniqueRoutes||routes.size!==data.routes.length)throw Error('Replay route membership differs');
 const ids=new Set(),members=new Set();
 for(const row of data.observations??[]){const route=routes.get(row.parent),key=JSON.stringify([row.parent,row.repeat,row.noise]);
  if(!route||ids.has(row.id)||members.has(key)||row.method!=='analytic'||row.target!==route.target||row.group!==route.group
   ||!data.plan.settings.seeds.includes(row.repeat)||!data.plan.settings.noise.includes(row.noise)
   ||!finite(row.target)||!finite(row.prediction)||!/^([a-f0-9]{16})$/u.test(row.drawSeedHex)||row.hops!==route.hops||row.observed.length!==row.hops
   ||row.mask.length!==row.hops||!row.mask.every(v=>v===1)||!row.observed.every(finite)
   ||JSON.stringify(row.path)!==JSON.stringify(route.path))throw Error('Replay observation membership/value differs');
  ids.add(row.id);members.add(key);
 }
 if(ids.size!==routes.size*data.plan.settings.seeds.length*data.plan.settings.noise.length||ids.size!==data.plan.observationCount)
  throw Error('Incomplete replay observation conditions');
 return true;
}
export class SavedRouteReplayModel extends KernelModel{
 constructor(data){super(null,{error:'Saved replay contract'});validateSavedRouteReplay(data);this.data=structuredClone(data);this.error=null;
  this.state={screen:'response',mode:'source',noise:data.plan.settings.noise[0],run:'all',hops:'all',metric:'mae',methods:['analytic']};this.draft=structuredClone(this.state);}
 get methods(){return [{id:'analytic',label:'Analytic plug-in',short:'Analytic',color_token:'green',shape:'diamond'}];}
 get pending(){return false;}
 setState(key,value){if(key==='screen'&&['response','diagnostics','sources'].includes(value))this.state.screen=value;
  else if(key==='metric'&&['mae','rmse'].includes(value))this.state.metric=value;
  else if(key==='noise'&&this.data.plan.settings.noise.includes(Number(value)))this.state.noise=Number(value);
  else if(key==='run'&&(value==='all'||this.data.plan.settings.seeds.includes(Number(value))))this.state.run=value==='all'?'all':Number(value);
  else if(key==='hops'&&(value==='all'||this.data.plan.routeHops.includes(Number(value))))this.state.hops=value==='all'?'all':Number(value);
  else return false;this.draft=structuredClone(this.state);return true;}
 setDraft(key,value){return this.setState(key,value);}applyDraft(){return true;}
 toggleMethod(){return false;}toggleDraftMethod(){return false;}allDraftMethods(){return true;}
 rows(noise=this.state.noise){return this.data.observations.filter(r=>r.noise===noise&&(this.state.run==='all'||r.repeat===this.state.run)&&(this.state.hops==='all'||r.hops===this.state.hops));}
 source(){return structuredClone(this.data);}
 export(){return {schema:'csci739-selected-saved-route-replay/v1',settings:structuredClone(this.state),observations:this.rows(),study:this.source()};}
 plot(scatter=false){const rows=this.rows(),noises=this.data.plan.settings.noise,points=scatter?rows.map(r=>({x:r.target,y:r.prediction,label:r.parent+' · path '+r.path.join('→')+' · sensor repeat '+r.repeat+' · target '+r.target.toFixed(6)+' · estimate '+r.prediction.toFixed(6)})):noises.map(noise=>({x:noise,y:metricScore(this.rows(noise),this.state.metric),label:'σ '+noise+' · '+this.state.metric+' '+metricScore(this.rows(noise),this.state.metric).toFixed(6)}));
  const max=Math.max(.01,...points.map(p=>p.y))*1.1,domain=scatter?1:max,ticks=top=>Array.from({length:5},(_,i)=>({value:i*top/4,label:(i*top/4).toFixed(2)}));
  return {kind:scatter?'scatter':'line',series:[{methodId:'analytic',points,segments:[points]}],xDomain:[0,scatter?1:Math.max(.01,...noises)],yDomain:[0,domain],xTicks:scatter?ticks(1):noises.map(value=>({value,label:String(value)})),yTicks:ticks(domain),xLabel:scatter?'Saved-route simulator target':'Sensor noise σ',yLabel:scatter?'Analytic estimate':this.state.metric.toUpperCase()+' · fidelity units',identity:scatter,description:scatter?'Saved-route target versus noisy full-link estimate':'Full-link observation sensitivity on selected saved routes'};
 }
 viewModel(){const d=this.data,s=this.state,rows=this.rows(),score=metricScore(rows,s.metric),routeCount=new Set(rows.map(r=>r.parent)).size;
  const exact=table(['Saved path','Hops','Sensor repeat','Target','Estimate','Residual'],rows.map(r=>[r.path.join('→'),r.hops,r.repeat,r.target.toFixed(6),r.prediction.toFixed(6),(r.prediction-r.target).toFixed(6)]));
  return {savedReplay:true,state:structuredClone(s),methods:this.methods.map(m=>({...m,colorToken:m.color_token,visible:true})),modes:[{id:'source',label:'Saved-route replay'}],tabs:[{id:'response',label:'Observation sensitivity'},{id:'diagnostics',label:'Routes and estimates'},{id:'sources',label:'Protocol and provenance'}],
   meta:{title:'How sensitive are saved-route fidelity estimates to sensor noise?',subtitle:d.plan.uniqueRoutes+' unique routes · '+d.plan.independentGroups+' physical source group(s) · '+d.plan.sourceCount+' pinned checkpoint(s)',notice:d.claim_scope,scope:rows.length+' sensor observations on '+routeCount+' routes · full-link coverage · σ '+s.noise,preparedAt:d.generated_at,sourceObservedAt:'Immutable native Git source commits in provenance',footer:'Controlled simulator replay. Sensor repeats are not independent graph samples.'},availability:{hasResults:true},
   configuration:{id:'saved-route-analysis',title:'Explore saved replay',automatic:true,loadAttribute:'data-kernel-load',pending:false,note:'Controls query saved observations; they do not create new sensor draws or training data.',fields:[{key:'noise',label:'Sensor noise σ',value:s.noise,options:d.plan.settings.noise.map(value=>({value,label:String(value)}))},{key:'hops',label:'Saved route length',value:s.hops,options:[{value:'all',label:'All recorded lengths'},...d.plan.routeHops.map(value=>({value,label:value+' hops'}))]},{key:'run',label:'Sensor repeat',value:s.run,options:[{value:'all',label:'All sensor repeats'},...d.plan.settings.seeds.map(value=>({value,label:String(value)}))]},{key:'metric',label:'Sensitivity metric',value:s.metric,options:['mae','rmse'].map(value=>({value,label:value.toUpperCase()}))}].map(f=>({...f,attribute:'data-kernel-setting'}))},
   response:{title:'Full-link observation sensitivity',subtitle:'One analytic estimator; no training or test split',plot:this.plot(),exactTable:exact,takeaway:s.metric.toUpperCase()+' = '+score.toFixed(6)+' on '+rows.length+' repeated observations of '+routeCount+' fixed saved routes.',notes:[{title:'Noise draw',text:'Route-link Gaussian sensor draws are independent within a repeat and clipped to [0,1]. Noise conditions reuse the same standardized draws for paired contrasts. Shared physical edges may have different measurements in different route observations; these rows are not one coherent simultaneous network snapshot.'},{title:'Learned comparison held',text:d.plan.learnedHoldReasons.join('. ')},{title:'Target protocol',text:d.plan.target+'. Uniform rounds per edge = '+d.plan.settings.purification_rounds+'. Native saved rewards remain separate.'}]},
   diagnostics:{title:'Estimate versus exact saved-route target',subtitle:'Each point is a repeated full-link sensor observation',plot:this.plot(true),exactTable:exact,table:table(['Execution evidence','Value'],[['Persisted condition units',d.timings.length],['Measured calculation seconds',d.timings.reduce((sum,u)=>sum+u.seconds,0).toFixed(6)],['Unique saved routes',d.plan.uniqueRoutes],['Physical split components',d.plan.independentGroups]]),notes:[{title:'Cost scope',text:'Measured unit calculation time excludes source download, Drive/Git persistence and preparation. It is not QML training cost.'}]},
   evidence:{title:'Exact native sources and course-owned replay',intro:d.claim_scope,matrix:table(['Pipeline','Execution','Cohort','Experiment','Immutable commit'],d.plan.settings.sources.map(r=>[r.pipeline,r.execution,r.cohort,r.key,r.commit])),sections:[{title:'Target verification',notes:[{title:'Independent formula',text:d.qualification.cases+' saved routes; maximum difference '+d.qualification.max_formula_difference},{title:'Learning gate',text:d.plan.learnedHoldReasons.join('. ')}]}],steps:['Read pinned native bytes','Inert source admission','Exact path fidelity','Noisy full-link observations','Persist and verify','Explore replay'],contract:table(['Evidence','Value'],[['Schema',d.schema],['Experiment identity',d.experimentId],['Physics source SHA-256',d.qualification.source_sha256],['Unique graph fingerprints',d.plan.uniqueGraphs],['Physical split components',d.plan.independentGroups],['Train / validation / test','0 / 0 / 0; replay only']])}}
 }
}
