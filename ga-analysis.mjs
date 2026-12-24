import {mean,selectRows,threats} from './latest-model.mjs?v=20261210-fast-checkpoints';

export const policies = Object.freeze(['GNeuralUCB','EXPNeuralUCB','CPursuitNeuralUCB','iCPursuitNeuralUCB','iCEpochGreedyNeuralUCB']);
export const palette = ['#265d9d','#08756b','#a65915','#76549d','#a23251'];
export const scoresFor = row => [...row.slice(5,9),row[12]];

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

export function matchedRows(matched,count,filters,historiesOnly=false) {
  return selectMatched(matched,count,filters).filter(row=>!historiesOnly||row[11]).flatMap(row=>{
    const [allocator,replay,scale,rule,position]=row;
    return scoresFor(row).map((oracleAttainment,policy)=>({
      allocator,replay,scale,position,threat:threats[rule],policy,oracleAttainment,
      rewardPerFrame:oracleAttainment*row[9]/100
    }));
  });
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

export function inSuite(row,count) {
  return [3,5,8,10].includes(count) && row[4]<=count;
}

export function selectMatched(matched,count,selection) {
  return matched.filter(row=>inSuite(row,count)
    && (selection.allocator==='all'||row[0]===selection.allocator)
    && (selection.replay==='all'||row[1]===selection.replay)
    && (selection.scale==='all'||row[2]===Number(selection.scale))
    && (selection.threat==='all'||threats[row[3]]===selection.threat));
}

export const pathOrder = Object.freeze([2,3,0,1,4]);

export function testbedSettings(rows){
  return rows.map(([allocator,mode,scale,rule,position,oracle,...rates])=>{
    const scores=rates.map(value=>100*value/oracle);
    return [allocator,mode,scale,rule,position,...scores.slice(0,4),oracle,false,null,scores[4]];
  });
}

export function routeSummary(matched,count,replay) {
  const paired=matched.filter(row=>inSuite(row,count) && row[11] && (replay==='all'||row[1]===replay));
  if(!paired.length) return null;
  const summarize=policy=>({
    score:mean(paired.map(row=>scoresFor(row)[pathOrder[policy]])),
    routes:[0,1,2,3].map(path=>({
      share:mean(paired.map(row=>row[11][policy][0][path])),
      points:mean(paired.map(row=>row[11][policy][1][path]))
    }))
  });
  const means=policies.map((_,index)=>mean(paired.map(row=>scoresFor(row)[index])));
  return {count,settings:paired.length,means,results:pathOrder.map((model,index)=>summarize(index))};
}

export function paperFigures(matched) {
  const fixedScores = [7,8].map(column=>threats.map((name,rule)=>{
    const setting=matched.find(row=>row[0]==='Default' && row[1]==='T' && row[2]===2 && row[3]===rule && row[4]===2);
    return Number(setting[column].toFixed(2));
  }));
  const replayMeans = [4,5].map(position=>[1,1.5,2].map(scale=>{
    const setting=matched.find(row=>row[0]==='ThompsonSampling' && row[1]==='Tb' && row[2]===scale && row[3]===4 && row[4]===position);
    return mean(setting.slice(5,9));
  }));
  const horizonMean=replayMeans[0].map((value,index)=>mean([value,replayMeans[1][index]]));
  return {fixedScores,replayMeans,horizonMean};
}

export function commonThreats(matched,count,rules=threats.map((_,index)=>index)) {
  const settings=new Map();
  for(const row of matched.filter(row=>inSuite(row,count))) {
    const key=JSON.stringify([row[0],row[1],row[2],row[4]]);
    if(!settings.has(key))settings.set(key,new Map());
    settings.get(key).set(row[3],row);
  }
  return [...settings.values()].filter(group=>rules.every(rule=>group.has(rule))).flatMap(group=>rules.map(rule=>group.get(rule)));
}
