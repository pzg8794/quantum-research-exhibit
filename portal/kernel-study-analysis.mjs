// Transient analysis of already evaluated records; never fits or prepares data.
export const metricScore=(rows,metric='mae')=>{
 if(!rows.length)throw new Error('A score requires held-out observations');
 const mean=rows.reduce((s,r)=>s+(metric==='mae'?Math.abs(r.prediction-r.target):(r.prediction-r.target)**2),0)/rows.length;
 return metric==='mae'?mean:Math.sqrt(mean);
};
const mean=values=>values.reduce((s,v)=>s+v,0)/values.length;
const quantile=(sorted,p)=>{
 const position=(sorted.length-1)*p,lo=Math.floor(position),hi=Math.ceil(position);
 return sorted[lo]+(sorted[hi]-sorted[lo])*(position-lo);
};
export const PAIR_TIE_EPSILON=1e-12;

export class KernelStudyAnalysis {
 constructor(data){this.data=data;this.index=new Map();
  for(const row of data.predictions){const key=this.key(row);if(!this.index.has(key))this.index.set(key,[]);this.index.get(key).push(row);}
 }
 key({run,coverage,noise,method}){return JSON.stringify([run,coverage,noise,method]);}
 runs(selection){return selection.run==='all'||selection.run===undefined?this.data.config.seeds:[Number(selection.run)];}
 rows(method,selection){return this.runs(selection).flatMap(run=>this.index.get(this.key({...selection,run,method}))??[]);}
 summary(method,selection){
  const rows=this.rows(method,selection),errors=rows.map(r=>r.prediction-r.target),abs=errors.map(Math.abs).sort((a,b)=>a-b);
  const runs=this.runs(selection).map(run=>({run,n:this.rows(method,{...selection,run}).length,
   score:metricScore(this.rows(method,{...selection,run}),selection.metric)}));
  return {n:rows.length,score:metricScore(rows,selection.metric),runs,min:Math.min(...runs.map(r=>r.score)),max:Math.max(...runs.map(r=>r.score)),
   bias:mean(errors),median:quantile(abs,.5),p90:quantile(abs,.9),worst:abs.at(-1),
   within:abs.filter(v=>v<=selection.tolerance).length};
 }
 paired(primary,reference,selection){
  const a=this.rows(primary,selection),b=this.rows(reference,selection);
  const refs=new Map(b.map(r=>[JSON.stringify([r.run,r.parent]),r]));
  if(refs.size!==b.length||a.length!==b.length)throw new Error('Paired comparison requires unique matched parents');
  const seen=new Set(),pairs=a.map(row=>{
   const key=JSON.stringify([row.run,row.parent]),ref=refs.get(key);
   if(seen.has(key)||!ref||ref.target!==row.target)throw new Error('Paired comparison identity/target mismatch');seen.add(key);
   return {run:row.run,parent:row.parent,target:row.target,prediction:row.prediction,referencePrediction:ref.prediction,
    gap:Math.abs(row.prediction-row.target)-Math.abs(ref.prediction-ref.target)};
  });
  const counts=records=>({wins:records.filter(p=>p.gap < -PAIR_TIE_EPSILON).length,
   ties:records.filter(p=>Math.abs(p.gap)<=PAIR_TIE_EPSILON).length,losses:records.filter(p=>p.gap>PAIR_TIE_EPSILON).length});
  return {n:pairs.length,pairs,...counts(pairs),gap:metricScore(a,selection.metric)-metricScore(b,selection.metric),
   runs:this.runs(selection).map(run=>({run,n:pairs.filter(p=>p.run===run).length,
    gap:metricScore(a.filter(r=>r.run===run),selection.metric)-metricScore(b.filter(r=>r.run===run),selection.metric),
    ...counts(pairs.filter(p=>p.run===run))}))};
 }
 conditions(primary,reference,selection){return this.data.config.coverages.map(coverage=>({coverage,
  cells:this.data.config.noise.map(noise=>({coverage,noise,...this.paired(primary,reference,{...selection,coverage,noise})}))}));}
 bins(primary,reference,selection,count=5){
  const pairs=this.paired(primary,reference,selection).pairs;
  return Array.from({length:count},(_,i)=>{
   const lower=i/count,upper=(i+1)/count,rows=pairs.filter(r=>r.target>=lower&&(i===count-1?r.target<=upper:r.target<upper));
   return {lower,upper,n:rows.length,score:rows.length?metricScore(rows,selection.metric):null,
    referenceScore:rows.length?metricScore(rows.map(r=>({...r,prediction:r.referencePrediction})),selection.metric):null,
    bias:rows.length?mean(rows.map(r=>r.prediction-r.target)):null,
    within:rows.filter(r=>Math.abs(r.prediction-r.target)<=selection.tolerance).length};
  });
 }
 cost(method,selection){
  const runs=this.runs(selection),rows=this.data.timings.filter(r=>r.method===method&&r.coverage===selection.coverage&&r.noise===selection.noise&&runs.includes(r.run));
  const avg=field=>mean(rows.map(r=>r[field]));
  const selectionSeconds=avg('selection_seconds'),fit=avg('fit_seconds'),predict=avg('predict_seconds');
  return {selection:selectionSeconds,fit,predict,total:selectionSeconds+fit+predict,
   perPredictionMs:1000*predict/this.data.config.split_sizes[2],runs:rows.length};
 }
}
