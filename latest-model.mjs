export const labels = Object.freeze({GNeuralUCB:'G-NUCB', EXPNeuralUCB:'EXP3-NUCB', CPursuitNeuralUCB:'CPursuit-NUCB', iCPursuitNeuralUCB:'iCPursuit-NUCB', iCEpochGreedyNeuralUCB:'iCEpochGreedy-NUCB'});
export const colors = ['#627481','#b96535','#856caa','#00796d','#3169bb'];
export const threats = ['none','stochastic','markov','adaptive','onlineadaptive'];
export const threatLabels = ['No attack','Stochastic','Markov','Adaptive','Online adaptive'];
export const mean = values => values.reduce((sum,value)=>sum+value,0)/values.length;
export const jain = counts => {
  const total = counts.reduce((sum,value)=>sum+value,0);
  return total ? 100*total*total/(counts.length*counts.reduce((sum,value)=>sum+value*value,0)) : null;
};
export function selectRows(data,selection) {
  return data.rows.filter(row=>['allocator','replay','scale','threat'].every(key=>selection[key]==='all'||String(row[key])===selection[key]));
}
export function summarize(data,selection) {
  const rows=selectRows(data,selection);
  const groups=new Map();
  for(const row of rows){
    const key=JSON.stringify([row.allocator,row.replay,row.scale,row.threat,row.position]);
    if(!groups.has(key))groups.set(key,new Map());
    groups.get(key).set(row.model,row);
  }
  const pairs=[...groups.values()];
  if(pairs.some(group=>group.size!==6))throw Error('The selected source does not contain six matched policies.');
  const comparison=(target,reference)=>{
    const differences=pairs.map(group=>group.get(target).oracleAttainment-group.get(reference).oracleAttainment);
    return {wins:differences.filter(value=>value>0).length,ties:differences.filter(value=>value===0).length,losses:differences.filter(value=>value<0).length,delta:mean(differences)};
  };
  const cells=[];
  for(const model of data.models)for(const threat of threats){
    const selected=rows.filter(row=>row.model===model&&row.threat===threat);
    if(selected.length)cells.push({model,threat,count:selected.length,value:mean(selected.map(row=>row[selection.metric])),rewardPerFrame:mean(selected.map(row=>row.rewardPerFrame))});
  }
  return {rows,cells,conditions:pairs.length,pursuit:comparison('iCPursuitNeuralUCB','EXPNeuralUCB'),epoch:comparison('iCEpochGreedyNeuralUCB','iCPursuitNeuralUCB')};
}
export function routeCheckpoint(data, through, allocator='Default', threat='adaptive') {
  if (![3, 5, 8, 10].includes(through)) throw new RangeError('Invalid recorded checkpoint.');
  const selection = {allocator, replay:'T', scale:'1', threat,
    metric:'oracleAttainment'};
  const cohort = selectRows(data, selection).filter(row => row.position <= through);
  const {cells, conditions} = summarize({...data, rows:cohort}, selection);
  if (conditions !== through || cells.length !== data.models.length) {
    throw new Error('The recorded checkpoint does not contain the complete policy roster.');
  }
  return {conditions, cells, lastHorizon:Math.max(...cohort.map(row => row.frames))};
}
export function nativePrefix(data,frames) {
  if(!Number.isInteger(frames)||frames<1||frames>10000)throw Error('Invalid recorded frame.');
  return data.native.models.map(model=>{
    const counts=Array(data.native.network.routes.length).fill(0);
    for(const route of model.route.slice(0,frames))counts[route]++;
    return {model:model.model,counts,routeJain:jain(counts),reward:model.cumulativeReward[frames-1],oracleAttainment:100*model.cumulativeReward[frames-1]/data.native.oracleCumulativeReward[frames-1]};
  });
}

let publishedEvidence;
export function loadLatestEvidence(expectedDigest) {
  publishedEvidence ??= (async () => {
    const response = await fetch(new URL('./data/latest-findings.json', import.meta.url));
    if (!response.ok) throw Error('Evidence download failed.');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > 4000000) throw Error('Evidence exceeds the expected bound.');
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      value => value.toString(16).padStart(2, '0')).join('');
    if (digest !== expectedDigest) throw Error('Evidence checksum differs from this exhibit revision.');
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (data.schema !== 'quantum-research-latest/v1' || data.rows.length !== 7200 ||
        data.native.models.length !== 5) throw Error('Evidence schema differs.');
    return data;
  })();
  return publishedEvidence;
}
