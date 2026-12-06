import {FAMILY_KEYS} from './family-pipeline-client.mjs';
import {currentWorkflowPipelineNumbers} from './pipeline-workflow.mjs?v=portal-v2026.12.02.16';

const clone=value=>structuredClone(value);
const familyKey=value=>{
  const normalized=String(value??'').replace(/\s/g,'').toUpperCase();
  if(['HYBRIDSPECTRUM','HYBRIDS'].includes(normalized))return 'HYBRID';
  return FAMILY_KEYS.find(key=>key.toUpperCase()===normalized)||null;
};
export const configLabel=table=>{
  if(/^(?:hybrid\s*)?(?:s|spectrum)$/i.test(table.family??'')||table.settings?.spectrum===true)return 'Spectrum';
  const variant=table.reference??table.variant??table.configuration?.variant;
  if(/\b(?:base|baseline|original)\b/i.test(variant??''))return 'Baseline';
  if(/\bstandard\b/i.test(variant??'')||table.runs===10)return 'Standard';
  return 'Baseline';
};
const validExecution=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(value);

export function currentFamilyWorkflowRows(catalog,family){
  if(catalog?.schema!=='tae-workflow-view-catalog/v1'||catalog.repository!=='pzg8794/TAE_Workflow'
    ||!FAMILY_KEYS.includes(family))throw new Error('Registered current workflow catalog and family required.');
  const active=new Set(currentWorkflowPipelineNumbers(catalog));
  return Object.values(catalog.pipelines).filter(entry=>active.has(entry.pipelineNumber)&&familyKey(entry.taeTable?.family)===family)
    .sort((first,second)=>first.pipelineNumber-second.pipelineNumber).flatMap(entry=>{
      const table=entry.taeTable,reference=entry.taeWorkflowRef;
      if(reference?.repository!==catalog.repository||!/^[a-f0-9]{40}$/.test(reference.commit??'')||reference.path!=='workflow.json')
        throw new Error('Exact current workflow reference required.');
      const modes=table.executions?.length?table.executions:table.baseLayers?.length?table.baseLayers:[];
      const parents=modes.filter(mode=>mode.runPrefix!==true&&validExecution(mode.execution));
      const rows=parents.flatMap(parent=>[parent,...modes.filter(mode=>mode.runPrefix===true&&mode.execution===parent.execution
        &&[3,5,8].includes(mode.runs)&&parent.runs===10).sort((first,second)=>first.runs-second.runs)]);
      if(!rows.length&&validExecution(table.selectedExecution))rows.push({execution:table.selectedExecution,runs:table.runs});
      const seen=new Set();
      return rows.flatMap(mode=>{
        if(!Number.isSafeInteger(mode.runs)||mode.runs<1)return [];
        const id=`family-child:workflow:${entry.pipelineNumber}:${mode.execution}:${mode.runs}`;
        if(seen.has(id))return [];seen.add(id);
        const objective=parents.length>1?mode.runPrefix===true?parents.find(parent=>parent.execution===mode.execution)?.label:mode.label:null;
        const configuration=configLabel(table),registered=table.executionSettings?.[mode.execution]
          ??(mode.execution===table.selectedExecution?table.settings:null)??table.configuration;
        const base=registered?.base_frames,step=registered?.frame_step;
        const settings={baseFrames:base??null,endFrames:Number.isSafeInteger(base)&&Number.isSafeInteger(step)?base+(mode.runs-1)*step:null,runs:mode.runs};
        const label=objective??(configuration==='Spectrum'?registered?.spectrum_tier:null);
        return [{id,kind:'family-child',name:`Pipeline ${entry.pipelineNumber}${label?' · '+label:''}`,
          family,variant:configuration==='Spectrum'?family+'-S':family,key:id,configuration,settings,reference:clone(reference),
          mimeType:'application/vnd.google-apps.folder',readOnly:true,executionEnabled:false,
          workflowSelection:{pipelineNumber:entry.pipelineNumber,execution:mode.execution,runs:mode.runs,milestone:mode.runPrefix===true},
          tableMetadata:{family,runs:mode.runs,readOnly:true,executionEnabled:false},
          preparedDataset:clone(mode.preparedDataset??null),structure:clone(table.structure??null),status:mode.status??entry.status}];
      });
    });
}

export function currentFamilySummary(rows){
  const runs=[...new Set(rows.map(row=>row.settings.runs))].sort((first,second)=>first-second);
  const frames=[...new Set(rows.flatMap(row=>[row.settings.baseFrames,row.settings.endFrames]).filter(Number.isSafeInteger))].sort((first,second)=>first-second);
  const structures=[...new Map(rows.filter(row=>row.structure).map(row=>[row.workflowSelection.pipelineNumber,row.structure])).values()];
  return {runs,frames,structures};
}

export function currentFamilyWorkflowMetadata(row,value){
  const selection=row.workflowSelection,document=value?.document;
  const registered=value?.registeredSelection;
  const selected=document?.executionBinding?.executionId===selection.execution
    ||!document?.executionBinding&&registered?.pipelineNumber===selection.pipelineNumber&&registered.execution===selection.execution&&registered.workflowCommit===row.reference.commit;
  if(value?.indexedVersion!==row.reference.commit||document?.pipeline!==`Pipeline_${selection.pipelineNumber}`||!selected)
    throw new Error('Selected workflow execution identity differs.');
  const base=document.settings?.base_frames,step=document.settings?.frame_step;
  const end=Number.isSafeInteger(base)&&Number.isSafeInteger(step)?base+(selection.runs-1)*step:null;
  return {reference:clone(row.reference),settings:{...clone(row.settings),baseFrames:base??null,
    endFrames:end},workflowSelection:clone(selection),sourceRows:[],
    preparedDataset:clone(row.preparedDataset),workflow:clone(document),registeredSelection:clone(registered??null),readOnly:true,executionEnabled:false};
}
