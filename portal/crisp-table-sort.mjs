import {pipelineStatusRatio,primaryPipelineCompletion,primaryPipelineFairness} from './crisp-inventory-summary.mjs';
import {normalizePipelineFamily} from './pipeline-display-names.mjs';
import {canonicalReferences} from './canonical-pipeline-references.mjs';

const folderType='application/vnd.google-apps.folder';
const pipelineFolder=row=>row.mimeType===folderType&&String(row.id).startsWith('pipeline-folder:');
const missing=value=>value===null||value===undefined||value===''||Array.isArray(value)&&!value.length;
const familyLabel=value=>Array.isArray(value)?[...new Set(value.map(normalizePipelineFamily))].join(' / '):typeof value==='string'?normalizePipelineFamily(value):null;
const replayLabel=modes=>['T','Tb'].filter(mode=>modes.has(mode)).join('/')||null;
const addReplay=(modes,value)=>{
  if(value===true)modes.add('Tb');
  else if(value===false)modes.add('T');
  else if(Array.isArray(value))value.forEach(item=>addReplay(modes,item));
  else if(['T','Tb','T/Tb'].includes(value))value.split('/').forEach(mode=>modes.add(mode));
};

export const tableSortKeys=Object.freeze(['name','datedDirectory','replay','runs','pipeline','family','frames','spectrum','fairness','complete','prepared','running','status','size','purposes','actions']);

export function recordedReplay(row){
  const modes=new Set(),metadata=row.tableMetadata??{},source=row.sourceRecord??{};
  for(const record of [row,metadata,source,source.recorded_configuration,source.managementMetadata?.tableMetadata]){
    if(!record)continue;
    for(const key of ['baseCapacity','base_capacity','replay','replayModes','modes'])addReplay(modes,record[key]);
  }
  if(metadata.runConsolidation?.schema==='pipeline-run-consolidation/v1'){
    for(const set of Object.values(metadata.runConsolidation.sets??{}))addReplay(modes,set.modes);
  }
  for(const member of row.members??[])addReplay(modes,recordedReplay(member));
  return replayLabel(modes);
}

export function catalogReplayIndex(catalog){
  const index=Object.create(null);
  for(const entry of catalog?.pipelines??[]){
    const label=recordedReplay({tableMetadata:crispPipelineSettings(entry)});
    if(label)index[String(entry.pipelineId)]=label;
  }
  return index;
}

export function crispPipelineSettings(entry){
  const projection=canonicalReferences(entry),active=projection?new Set(projection.activeSourceIds):null,modes=new Set();
  const scales=new Set((Array.isArray(entry.status?.tableMetadata?.scales)?entry.status.tableMetadata.scales:[]).filter(value=>typeof value==='number'&&Number.isFinite(value)&&value>0));
  addReplay(modes,recordedReplay({tableMetadata:entry.status?.tableMetadata}));
  for(const row of entry.status?.queryIndex?.rows??[]){
    if(active&&!active.has(row.id))continue;
    addReplay(modes,recordedReplay(row));
    if(typeof row.scale==='number'&&Number.isFinite(row.scale)&&row.scale>0)scales.add(row.scale);
  }
  return {replayModes:['T','Tb'].filter(mode=>modes.has(mode)),scales:[...scales].sort((first,second)=>first-second)};
}

export function crispPipelineLabel(number,metadata={},replay=null){
  metadata??={};
  const runs=[...new Set((Array.isArray(metadata.runCounts)?metadata.runCounts:metadata.runs!=null?[metadata.runs]:[]).filter(value=>Number.isSafeInteger(value)&&value>0))].sort((first,second)=>first-second);
  const scales=[...new Set((Array.isArray(metadata.scales)?metadata.scales:[]).filter(value=>typeof value==='number'&&Number.isFinite(value)&&value>0))].sort((first,second)=>first-second);
  const family=[familyLabel(metadata.familyName),familyLabel(metadata.family)].find(value=>value&&!/^(?:unknown|not recorded|unclassified)$/i.test(value));
  return ['Pipeline '+number,runs.length?runs.join(', ')+' '+(runs.length===1&&runs[0]===1?'run':'runs'):null,family,recordedReplay({tableMetadata:metadata})??replay,scales.length?'scale'+(scales.length===1?' ':'s ')+scales.join(', '):null].filter(Boolean).join(' · ');
}

export function tableReplay(row,index={}){
  const direct=recordedReplay(row);
  if(direct)return direct;
  const evidence=row.tableMetadata?.replayEvidence;
  if(evidence?.schema==='saved-evaluator-replay-evidence/v1'&&evidence.sourceId===row.id
    &&evidence.sourceSha256===row.sha256Checksum&&evidence.sourceBytes===row.size){
    if(evidence.conflict)return 'T/Tb';
    const recorded=evidence.declaredReplay??evidence.recordedRuntimeReplay;
    if(recorded==='T'||recorded==='Tb')return recorded;
    if(evidence.capacityEquivalence?.kind==='observed-base-horizon-capacity-equivalence')return 'T = Tb (base)';
  }
  if(row.members){const modes=new Set();for(const member of row.members)addReplay(modes,tableReplay(member,index));return replayLabel(modes);}
  return pipelineFolder(row)?index[String(row.pipelineNumber??row.id.slice('pipeline-folder:'.length))]??null:null;
}

export function recordedDatedDirectory(row){
  const path=typeof row.path==='string'?row.path:typeof row.componentPath==='string'?row.componentPath:'';
  const directory=path.includes('/')?path.slice(0,path.lastIndexOf('/')):'';
  const day=directory.split('/').filter(part=>/^day_\d{8}$/.test(part)).at(-1);
  return {directory,label:day??(typeof row.datedDirectory==='string'&&row.datedDirectory!=='Not recorded'?row.datedDirectory:row.artifactKind==='source-document'?'N/A':null)};
}

export const primaryTableAction=row=>row.mimeType===folderType?'Open':'Inspect';

export function tableStatusLabel(row){
  if(row.mimeType===folderType&&!pipelineFolder(row))return null;
  if(row.tableMetadata?.lifecycle?.state==='blocked')return 'Needs modification';
  if(pipelineFolder(row)){
    const metadata=row.tableMetadata??{},lifecycle=metadata.lifecycle,complete=primaryPipelineCompletion(metadata).complete;
    if(complete!==true&&(lifecycle?.state==='complete'||/^completed?\b/i.test(lifecycle?.label??'')))return complete===false?'Incomplete matrix':metadata.prepared===true?'Prepared sources':'Needs matrix plan';
    return lifecycle?.label??'Pipeline membership';
  }
  return row.status==='verified'||row.contentVerified?'Verified':'Listed · not content-verified';
}

function tableValue(row,key,{pipelinesView=false,stage='all',replayIndex={},displayName}={}){
  const metadata=row.tableMetadata??{},folder=pipelineFolder(row);
  if(key==='name')return displayName?.(row)??row.label??row.name;
  if(key==='datedDirectory')return recordedDatedDirectory(row).label;
  if(key==='replay')return tableReplay(row,replayIndex);
  if(key==='actions')return primaryTableAction(row);
  if(key==='status')return tableStatusLabel(row);
  if(key==='size'||key==='purposes'){
    if(folder||row.mimeType===folderType)return null;
    if(key==='purposes'||stage==='prepared'&&!pipelinesView&&row.status==='verified')return (row.purposes??[]).join(', ')||null;
    return !missing(row.size)&&Number.isFinite(Number(row.size))?Number(row.size):null;
  }
  if(key==='runs'||key==='pipeline'){
    if(row.artifactKind==='source-document')return null;
    if(pipelinesView)return [...new Set((metadata.runCounts??(metadata.runs!=null?[metadata.runs]:row.declaredSchedule?.runs!=null?[row.declaredSchedule.runs]:row.runCounts??[])).filter(value=>Number.isSafeInteger(value)&&value>=0))].sort((first,second)=>first-second);
    if(row.mimeType===folderType)return null;
    const values=row.pipeline_no!=null?[row.pipeline_no]:row.evaluatorAssignment?[]:row.pipelineNumbers??[];
    return [...new Set(values.map(String).filter(value=>/^[1-9]\d{0,8}$/.test(value)))].map(Number).sort((first,second)=>first-second);
  }
  if(row.mimeType===folderType&&!folder||row.artifactKind==='source-document'&&key!=='family')return null;
  const coverage=folder?pipelineStatusRatio(metadata,key):null;
  if(coverage)return coverage.ratio;
  if(key==='family')return familyLabel(metadata.family);
  if(key==='frames')return metadata.frames??row.declaredSchedule?.capId??metadata.frameStart;
  if(folder&&key==='complete')return primaryPipelineCompletion(metadata).complete;
  if(folder&&key==='fairness')return primaryPipelineFairness(metadata).fairness;
  return metadata[key];
}

function compareValues(first,second){
  if(Array.isArray(first)||Array.isArray(second)){
    const left=Array.isArray(first)?first:[first],right=Array.isArray(second)?second:[second];
    for(let position=0;position<Math.min(left.length,right.length);position++){
      const result=compareValues(left[position],right[position]);
      if(result)return result;
    }
    return left.length-right.length;
  }
  const integer=value=>typeof value==='string'&&/^[+-]?\d+$/.test(value)||typeof value==='number'&&Number.isSafeInteger(value);
  if(integer(first)&&integer(second))return BigInt(first)<BigInt(second)?-1:BigInt(first)>BigInt(second)?1:0;
  if(['number','boolean'].includes(typeof first)&&['number','boolean'].includes(typeof second))return Number(first)-Number(second);
  return String(first).localeCompare(String(second),'en',{numeric:true,sensitivity:'base'});
}

export function compareTableRows(first,second,key,order='asc',context={}){
  const left=tableValue(first,key,context),right=tableValue(second,key,context);
  if(missing(left)!==missing(right))return missing(left)?1:-1;
  const result=missing(left)?0:compareValues(left,right);
  return (order==='desc'?-result:result)||String(first.id).localeCompare(String(second.id),'en',{numeric:true});
}
