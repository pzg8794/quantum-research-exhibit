import {jain} from './latest-model.mjs';

export const policyNames = Object.freeze({EXPNeuralUCB:'EXP3-NUCB',iCPursuitNeuralUCB:'iCPursuit-NUCB',iCEpochGreedyNeuralUCB:'iCEpochGreedy-NUCB'});
export const strategyNames = Object.freeze({M0:'Initial',M1:'Fairness-first',M2:'Performance-first',M3:'Combined objectives'});
export const threatNames = Object.freeze({none:'None',stochastic:'Stochastic',markov:'Markov',adaptive:'Adaptive',onlineadaptive:'Online adaptive'});

export function replaySelection(data,through='all',model='all') {
  const rows=through==='all'?data.replay.aggregate:data.replay.stages.filter(r=>r.through===Number(through));
  return rows.filter(r=>model==='all'||r.model===model);
}
export function replayPrefix(data, through, model='all') {
  if (through === 10) return replaySelection(data, 'all', model);
  const fields = ['beforeJain','afterJain','beforeReward','afterReward','afterOracleAttainment'];
  return replaySelection(data,'all',model).map(({model,strategy})=>{
    const stages = data.replay.stages.filter(row=>row.model===model &&
      row.strategy===strategy && row.through<=through);
    const count = stages.reduce((total,row)=>total+row.count,0);
    const means = fields.map(field=>[field,stages.reduce((total,row)=>total+row[field]*row.count,0)/count]);
    return {model,strategy,count,...Object.fromEntries(means)};
  });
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
export function recordedPair(current, mediation, version) {
  if (!['M1', 'M2', 'M3', 'M4'].includes(mediation) || !['v1', 'v2'].includes(version)) {
    throw new RangeError('Invalid mediation comparison.');
  }
  const chosen = mediation === 'M4' ? 'M4' + version : mediation;
  const routes = ['M0', chosen].map(id => {
    const route = current.routes[id];
    return {id, route, available:Boolean(current.mask & (1 << route))};
  });
  return {routes, proposals:mediation === 'M4' ? current[version] : null};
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

// The example rules see the current archived mask and their own selection counts.
export function simulateRouteChoices(availability, routes, start, length = 120) {
  if (!Number.isInteger(start) || start < 1 || start > availability.length ||
      !Number.isInteger(length) || length < 1) {
    throw new RangeError('Invalid simulation window.');
  }

  const hops = routes.map(route => route.nodes.length - 1);
  const shortestFirst = hops.map((_, index) => index).sort((a, b) => hops[a] - hops[b] || a - b);
  const counts = {shortest: hops.map(() => 0), balanced: hops.map(() => 0)};
  const totals = {shortest: 0, balanced: 0};
  const window = availability.slice(start - 1, start + length - 1);
  // Produce one snapshot per decision so step and playback show identical outcomes.
  let unrouted = 0;
  return window.map((mask, index) => {
    const available = shortestFirst.filter(route => mask & (1 << route));
    const shortest = available[0] ?? null;
    const balanced = available.reduce((best, route) =>
      best === null || counts.balanced[route] < counts.balanced[best] ? route : best, null);
    const decisions = index + 1;
    if (shortest === null) unrouted += 1;
    const summarize = (rule, route) => {
      if (route !== null) {
        counts[rule][route] += 1;
        totals[rule] += hops[route];
      }
      return {
        route,
        counts: [...counts[rule]],
        meanHops: decisions > unrouted ? totals[rule] / (decisions - unrouted) : null,
        routeJain: jain(counts[rule])
      };
    };
    return {frame: start + index, mask, unrouted, shortest: summarize('shortest', shortest),
      balanced: summarize('balanced', balanced)};
  });
}
