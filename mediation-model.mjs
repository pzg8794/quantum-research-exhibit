import {jain} from './latest-model.mjs';

export const policyNames = Object.freeze({EXPNeuralUCB:'EXP3-NUCB',iCPursuitNeuralUCB:'iCPursuit-NUCB',iCEpochGreedyNeuralUCB:'iCEpochGreedy-NUCB'});
export const strategyNames = Object.freeze({M0:'Initial',M1:'Fairness-first',M2:'Performance-first',M3:'Combined objectives'});
export const threatNames = Object.freeze({none:'None',stochastic:'Stochastic',markov:'Markov',adaptive:'Adaptive',onlineadaptive:'Online adaptive'});

export function replaySelection(data,through='all',model='all') {
  const rows=through==='all'?data.replay.aggregate:data.replay.stages.filter(r=>r.through===Number(through));
  return rows.filter(r=>model==='all'||r.model===model);
}
export function jointPass(record,targets) {
  return record.oracleGapReduction+targets.tolerancePp>=targets.oracleGapReduction&&record.threatJain+targets.tolerancePp>=targets.threatJain;
}
export function assignmentKey(record,threats) {
  return threats.map(threat=>record.choice[threat]).join('|');
}
export function threatRewardDeltas(data) {
  const pursuit=data.threatProfile.policyOrder.indexOf('iCPursuitNeuralUCB');
  const epoch=data.threatProfile.policyOrder.indexOf('iCEpochGreedyNeuralUCB');
  return data.threats.map(threat=>({
    threat,delta:data.threatProfile.means[threat][epoch]-data.threatProfile.means[threat][pursuit]
  }));
}
export function decisionRouteShares(metrics,route) {
  return ['M0','Epoch'].map(id=>{
    const row=metrics.find(metric=>metric.id===id);
    const decisions=row.routeCounts.reduce((sum,count)=>sum+count,0);
    const chosen=row.routeCounts[route];
    return {id,chosen,decisions,percent:100*chosen/decisions};
  });
}
export function recordedFrame(data,history,frame) {
  if(!Number.isInteger(frame)||frame<1||frame>10000)throw Error('Outside the recorded frame range.');
  if(!history){if(frame!==data.native.preview.frame)throw Error('Full saved history is required.');return data.native.preview;}
  const i=frame-1;
  return {frame,mask:history.availability[i],routes:Object.fromEntries(history.traces.map(t=>[t.id,t.route[i]])),v1:{pursuit:history.v1.pursuit[i],epoch:history.v1.epoch[i],reason:history.v1.reason[i]},v2:{pursuit:history.v2.pursuit[i],epoch:history.v2.epoch[i],reason:history.v2.reason[i]}};
}
export function prefixMetrics(history,frames) {
  if(!Number.isInteger(frames)||frames<1||frames>10000)throw Error('Outside the recorded frame range.');
  return history.traces.map(t=>{
    const counts=Array(8).fill(0);
    for(let i=0;i<frames;i++)counts[t.route[i]]++;
    const cumulative=t.cumulativeReward[frames-1];
    return {id:t.id,label:t.label,routeJain:jain(counts),rewardPerFrame:cumulative/frames,oracleAttainment:100*cumulative/history.oracleCumulativeReward[frames-1],routeCounts:counts};
  });
}
