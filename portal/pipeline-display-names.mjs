import {preparedPipelineRunCounts} from './prepared-data-client.mjs';

const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=300&&!/[\u0000-\u001f\u007f]/u.test(value);
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const catalogIndexes=new WeakMap(),recordIndexes=new WeakMap(),compiledIndexes=new WeakSet();
const dictionary=()=>Object.create(null);
export const normalizePipelineFamily=value=>typeof value==='string'&&/^Hybrid\s*\/\s*native framework testbed$/i.test(value.trim())?'Hybrid':value;
export const pipelineDisplayText=value=>typeof value==='string'?value.replace(/\bHybrid\s*\/\s*native framework testbed\b/gi,'Hybrid')
  .replace(/\bPaper\s*(2|7|8|12)\b/gi,(_,number)=>paperFamilies[number]):value;
const displayText=pipelineDisplayText;
const unique=(values,key,value)=>{values[key]=Object.hasOwn(values,key)?null:value;};
const identity=(...values)=>JSON.stringify(values);
const emptyIndex=()=>({pipelineNames:dictionary(),families:dictionary(),datasets:dictionary(),sourceDatasets:dictionary(),artifacts:dictionary()});
const addNaming=(index,number,naming,repository)=>{
  const pipelineId=String(number);
  unique(index.pipelineNames,pipelineId,displayText(naming.name));
  unique(index.families,pipelineId,normalizePipelineFamily(naming.family));
  for(const row of naming.preparedDatasets){
    if(!row||!text(row.label)||!digest(row.sha256))continue;
    const label=displayText(row.label);
    unique(index.artifacts,identity(pipelineId,row.filename,row.sha256),label);
    if(typeof row.datasetId!=='string'||typeof row.revision!=='string')continue;
    const alias=Object.freeze({pipelineId,label});
    unique(index.datasets,identity(row.datasetId,row.revision),alias);
    unique(index.datasets,identity(row.datasetId,row.revision,row.sha256),alias);
    if(typeof repository==='string')unique(index.sourceDatasets,identity(repository,row.datasetId,row.revision,row.sha256),alias);
  }
};
const freezeIndex=index=>{
  for(const values of Object.values(index))Object.freeze(values);
  compiledIndexes.add(index);
  return Object.freeze(index);
};

export function pipelineNaming(value,number){
  if(value?.schema!=='pipeline-display-names/v1'||value.pipelineNumber!==Number(number)||!text(value.name)||!text(value.family)||!Array.isArray(value.preparedDatasets)||value.preparedDatasets.length>128)return null;
  return value;
}

export function pipelineDisplayName(number,value){
  const name=recordIndex(value,number).pipelineNames[number];
  return `Pipeline ${number}`+(name?' · '+name:'');
}

export function preparedArtifactName(value,number,artifact){
  return recordIndex(value,number).artifacts[identity(String(number),artifact.filename,artifact.sha256)]??null;
}

function recordIndex(value,number){
  const cached=value&&recordIndexes.get(value);
  if(cached)return cached.number===Number(number)?cached.index:emptyIndex();
  const index=emptyIndex(),naming=pipelineNaming(value,number);
  if(naming){addNaming(index,number,naming);recordIndexes.set(value,{number:Number(number),index:freezeIndex(index)});}
  return index;
}

export function pipelineNameIndex(catalog){
  if(catalog&&compiledIndexes.has(catalog))return catalog;
  const cached=catalog&&catalogIndexes.get(catalog);
  if(cached)return cached;
  const index=emptyIndex();
  for(const entry of catalog?.pipelines??[]){
    const naming=pipelineNaming(entry?.status?.naming,entry?.pipelineId);
    if(naming)addNaming(index,entry.pipelineId,naming,entry.modules?.DP?.repository);
  }
  freezeIndex(index);
  if(catalog&&typeof catalog==='object')catalogIndexes.set(catalog,index);
  return index;
}

export function namedPreparedDescriptor(descriptor,catalog){
  const index=pipelineNameIndex(catalog),hash=descriptor.gitSource?.sha256;
  let alias;
  if(descriptor.gitSource!=null){
    const repository=/^github:\/\/([A-Za-z0-9][A-Za-z0-9-]*\/quantum-pipeline-[1-9][0-9]*)\/[A-Za-z0-9][A-Za-z0-9_.-]*$/u.exec(descriptor.gitSource.id??'')?.[1];
    if(repository&&digest(hash))alias=index.sourceDatasets[identity(repository,descriptor.datasetId,descriptor.revision,hash)];
  }else alias=index.datasets[identity(descriptor.datasetId,descriptor.revision)];
  const name=alias&&index.pipelineNames[alias.pipelineId];
  return alias&&name?{...descriptor,displayLabel:alias.label,pipelineName:name,displayFamily:index.families[alias.pipelineId]}:{...descriptor};
}

const paperFamilies=Object.freeze({2:'UCB',7:'Quantum BGP',8:'DQN',12:'QuARC'});
const banditFamilies=Object.freeze({exp3:'EXP3',cmab:'CMAB',icmab:'iCMAB'});
const objectiveCodes=Object.freeze({m1_rate_only:'R',m2_balanced:'B',m3_fidelity_only:'F',low:'L',medium:'M',high:'H'});
const scopeOrder=Object.freeze({RBF:0,R:1,B:2,F:3,L:1,M:2,H:3,LMH:4});
const familyPatterns=[
  [/\biCMABs?\b/iu,'iCMAB'],[/\bCMABs?\b/iu,'CMAB'],[/\bEXP3\b/iu,'EXP3'],[/\bHybrid\b/iu,'Hybrid'],
  [/\bDQN\b/iu,'DQN'],[/\bUCB\b/iu,'UCB'],[/\bQuantum BGP\b/iu,'Quantum BGP'],[/\bQuARC\b/iu,'QuARC']
];

function preparedChoice(row,{registeredFamilies,workflowFamilies}){
  const scope=row.pipeline;
  if(row.classification!=='prepared'||row.synthetic===true||scope?.schema!=='prepared-pipeline-dataset/v1')return {row,number:Infinity,rank:0,runs:0};
  const definition=/^(?:Pipeline_|pipeline[-_]whole:|historical-family-|(?:assigned-)?pipeline-)([1-9]\d*)(?:$|[:-])/iu.exec(scope.definitionId??'')
    ??/^Hybrid-P([1-9]\d*)-/u.exec(scope.definitionId??'')
    ??/^pipeline([1-9]\d*):/iu.exec(scope.definitionId??'');
  const number=Number(definition?.[1]);
  if(!Number.isSafeInteger(number))return {row,number:Infinity,rank:0,runs:0};
  const execution=scope.executionId??'';
  const bound=row.datasetId===`${scope.definitionId}:${execution}`;
  const milestone=bound?/-milestone-(3|5|8)$/u.exec(execution):null;
  const mixedRuns=scope.runCount===null&&preparedPipelineRunCounts(scope).length>1;
  if(scope.coverage?.complete!==true||milestone&&Number(milestone[1])!==scope.runCount&&!mixedRuns)return null;
  const paper=/-paper(2|7|8|12)(?:_(m1_rate_only|m2_balanced|m3_fidelity_only))?-t(?:-milestone-(?:3|5|8))?$/u.exec(execution);
  const tier=/^spectrum10-(low|medium|high)-\d+-\d+-10(?:-milestone-(?:3|5|8))?$/u.exec(execution);
  const familyCode=/^p\d+-(exp3|cmab|icmab)(?:-|$)/iu.exec(execution)?.[1].toLowerCase();
  const family=/^(?:p\d+-hybrid-|p\d+-from-p\d+-|Hybrid-P)/u.test(execution)||tier||/^Hybrid-P/u.test(scope.definitionId)?'Hybrid'
    :paper?paperFamilies[paper[1]]:familyCode?banditFamilies[familyCode]
    :pickerFamily(row.displayFamily)??pickerFamily(registeredFamilies?.[number])
      ??pickerFamily(workflowFamilies?.[number])??pickerFamily(row.label);
  const objective=objectiveCodes[paper?.[2]??tier?.[1]]??(/-hybrid-epochgreedy-/u.test(execution)?'EpochGreedy':null);
  const runs=Number.isSafeInteger(scope.runCount)?scope.runCount:Infinity;
  const runLabel=milestone&&mixedRuns?`Milestone ${milestone[1]} · Saved horizons ${scope.runCounts.join('/')}`
    :Number.isFinite(runs)?`${runs} ${runs===1?'Run':'Runs'}`
    :Array.isArray(scope.runCounts)&&scope.runCounts.length?`${scope.runCounts.join('/')} Runs`:null;
  const exact=bound&&/^Pipeline_[1-9]\d*$/u.test(scope.definitionId);
  const historical=!exact?(/^historical-family-/u.test(scope.definitionId)?'Historical capture':'Saved scope'):null;
  const label=[`P${number}`,family,objective,runLabel,historical].filter(Boolean).join(' · ');
  return {row:{...row,displayLabel:label,...(family?{displayFamily:family}:{})},number,
    rank:(scopeOrder[objective]??0)+(historical?10:0),runs,exact,milestone:Boolean(milestone)};
}

function pickerFamily(label){
  if(typeof label!=='string')return null;
  const paper=/\bPaper\s*(2|7|8|12)\b/iu.exec(label);
  if(paper)return paperFamilies[paper[1]];
  return familyPatterns.find(([pattern])=>pattern.test(label))?.[1]??null;
}

export function pipelineFamilyLabel(value){return pickerFamily(value)??normalizePipelineFamily(value);}

export function preparedPickerRows(rows,families={}){
  const choices=rows.map(row=>preparedChoice(row,families)).filter(Boolean);
  const milestoneLabels=new Set(choices.filter(choice=>choice.milestone).map(choice=>choice.row.displayLabel));
  return choices.sort((first,second)=>(first.number-second.number||first.rank-second.rank||first.runs-second.runs)
      ||Number(second.milestone)-Number(first.milestone))
    .map(({row,exact,milestone})=>exact&&!milestone&&milestoneLabels.has(row.displayLabel)
      ?{...row,displayLabel:row.displayLabel+' · Standalone'}:row);
}
