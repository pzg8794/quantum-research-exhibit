const curveKey=curve=>JSON.stringify(curve);
const pairKey=(first,second)=>JSON.stringify([first,second]);

export class NativeRoutingMetrics {
  constructor({fetcher=(...args)=>globalThis.fetch(...args)}={}){
    this.fetcher=fetcher;this.curves=new Map();this.differences=new Map();this.calculator=null;
  }
  async prepare(models,{signal}={}){
    const groups=models.map(model=>{
      const curves=model.responseMetricPlot({metric:'performance',nativeMetrics:null}).series.map(series=>series.points.map(point=>point.efficiency));
      const values=[...(model.scopedRows?.()??[]).map(row=>row.value),
        ...model.threats.flatMap(threat=>model.policies.flatMap(policy=>model.positions.map(capacity=>model.replayValue(policy.id,capacity,threat))))];
      return [...curves,...[...new Set(values)].map(value=>[value])];
    });
    if(!groups.length)return;
    const batches=[];let batch=[],pointCount=0,pairCount=0;
    for(const group of groups){
      const points=group.flat(),pairs=new Set(points.filter(value=>value!==null)).size**2;
      if(batch.length&&(batch.length===32||pointCount+points.length>4096||pairCount+pairs>100000)){
        batches.push(batch);batch=[];pointCount=0;pairCount=0;
      }
      batch.push(group);pointCount+=points.length;pairCount+=pairs;
    }
    if(batch.length)batches.push(batch);
    const result={schema:'native-routing-metrics/v1',groups:[],calculator:null};
    for(const groups of batches){
      const response=await this.fetcher('/api/analysis/routing-metrics',{method:'POST',signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({schema:'routing-metric-request/v1',groups})});
      if(!response.ok)throw new Error('Native routing metric calculation is unavailable; no alternate formula was substituted.');
      const part=await response.json();
      if(part.schema!=='native-routing-metrics/v1'||part.groups?.length!==groups.length||!part.calculator||
        result.calculator&&JSON.stringify(part.calculator)!==JSON.stringify(result.calculator))throw new Error('Invalid native metric calculation receipt.');
      result.calculator=part.calculator;result.groups.push(...part.groups);
    }
    if(signal?.aborted)throw new DOMException('Metric calculation cancelled','AbortError');
    if(result.schema!=='native-routing-metrics/v1'||result.groups?.length!==groups.length||
      result.calculator?.method!=='QuantumExperimentRunner.calculate_performance'||
      !/^[a-f0-9]{64}$/.test(result.calculator.sourceSha256))throw new Error('Invalid native metric calculation receipt.');
    const curves=new Map(),differences=new Map();
    result.groups.forEach((group,index)=>{
      if(group.series?.length!==groups[index].length||!Array.isArray(group.values)||group.differences?.length!==group.values.length)
        throw new Error('Native metric cohort mismatch.');
      group.series.forEach((points,seriesIndex)=>{
        const input=groups[index][seriesIndex];
        if(points.length!==input.length)throw new Error('Native metric coordinate mismatch.');
        points.forEach((point,pointIndex)=>{
          if(input[pointIndex]===null){if(point!==null)throw new Error('Missing native metric was filled.');return;}
          if(point?.efficiency!==input[pointIndex]||['performance','gap','gapReduction'].some(key=>!Number.isFinite(point[key]))||
            ['response','gapClosed','gapRemaining'].some(key=>point[key]!==null&&!Number.isFinite(point[key])))throw new Error('Native metric input/output mismatch.');
        });
        curves.set(curveKey(input),points);
      });
      group.values.forEach((first,row)=>{
        if(!Number.isFinite(first)||group.differences[row]?.length!==group.values.length)throw new Error('Invalid native differences.');
        group.values.forEach((second,column)=>{
          const value=group.differences[row][column];if(!Number.isFinite(value))throw new Error('Invalid native difference.');
          differences.set(pairKey(first,second),value);
        });
      });
    });
    this.curves=curves;this.differences=differences;this.calculator=result.calculator;
  }
  curve(efficiencies){
    const points=this.curves.get(curveKey(efficiencies));
    if(!points)throw new Error('The selected metric curve has not been calculated by the native controller.');
    return points;
  }
  difference(first,second){
    if(first===null||second===null)return null;
    const value=this.differences.get(pairKey(first,second));
    if(!Number.isFinite(value))throw new Error('The selected difference has not been calculated by the native controller.');
    return value;
  }
  dispose(){this.curves.clear();this.differences.clear();this.calculator=null;}
}
