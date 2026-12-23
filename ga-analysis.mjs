import {mean,selectRows,threats} from './latest-model.mjs?v=20261210-fast-checkpoints';

export const families = {
  141:['GNeuralUCB','EXPNeuralUCB','EXPUCB'],
  142:['CPursuit','CEpsilonGreedy','CThompsonSampling','CEXP4','CEpochGreedy'],
  143:['iCPursuit','iCEpsilonGreedy','iCThompsonSampling','iCEXP4','iCEpochGreedy']
};

export const representatives = ['CPursuit','iCEpsilonGreedy','EXPNeuralUCB','EXPUCB'];

export function compareNative(native, count, replay='all', scale='all') {
  const matches = Object.entries(families).flatMap(([pipeline,models]) => {
    const selected = native[pipeline].filter(([mode,size,,run]) =>
      run<=count && (replay==='all'||mode===replay) && (scale==='all'||Number(scale)===size));
    return models.map((model,index) => {
      const score = row => row[4+index];
      const values = threats.map((name,rule)=>selected.filter(row=>row[2]===rule).map(score));
      const adverse = selected.filter(row=>row[2]>=2);
      const worst = adverse.reduce((low,row)=>score(row)<score(low)?row:low);
      return {pipeline,model,means:values.map(mean),count:values[1].length,
        floor:score(worst),worst:worst.slice(0,4),average:mean(adverse.map(score))};
    });
  });
  return matches.sort((left,right)=>right.means[1]-left.means[1]);
}

export function cohortRows(cases) {
  return cases.flatMap(([allocator,replay,scale,rule,position,oracle,...rates]) =>
    rates.map((rewardPerFrame,policy)=>({allocator,replay,scale,threat:threats[rule],position,
      policy,rewardPerFrame,oracleAttainment:100*rewardPerFrame/oracle})));
}

export function trajectory(rows, selection) {
  const filtered = selectRows({rows},selection);
  const series = [...new Set(filtered.map(row=>row.policy))].map(policy=>{
    const sample=filtered.filter(row=>row.policy===policy);
    return {policy, points:[3,5,8,10].map(count=>{
      const prefix=sample.filter(row=>row.position<=count);
      return {count,settings:prefix.length,value:mean(prefix.map(row=>row[selection.metric]))};
    })};
  });
  return {series,filtered};
}

export const fixedScores = [[98.86,93.62,83.23,94.34,91.34],[98.86,83.58,91.96,94.99,93.53]];
export const replayMeans = [[89.360649,87.737849,94.516187],[79.054974,80.508627,90.185084]];
export const horizonMean = replayMeans[0].map((value,index)=>mean([value,replayMeans[1][index]]));
