import {CrispClient} from './crisp-workspace.mjs';
import {GitPipelineCrispClient} from './git-pipeline-crisp-client.mjs?v=portal-v2026.12.02.23';
import {TAEWorkflowTableClient,projectTableObservation} from './tae-workflow-table-client.mjs?v=portal-v2026.12.02.16';
import {currentWorkflowPipelineNumbers} from './pipeline-workflow.mjs?v=portal-v2026.12.02.16';
import {ComposedBackupClient} from './composed-backup-client.mjs?v=portal-v2026.12.02.28';
import {applyPipelineStatus,refreshAllPipelineRows} from './tae-original-pipeline-table.mjs?v=matched-heartbeat';
import {mountPipelineCreation} from './pipeline-create.mjs?v=shared-dialog';
import {PipelineMediationClient} from './pipeline-mediation.mjs';
import {TAEWorkflowMonitor,executionLogProjection,workflowNodes} from './tae-workflow-monitor.mjs?v=execution-row-sync';

const escapeHTML=value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
export const legacyCrispReferenceURL='https://research-command-center-qkpntto5ya-uc.a.run.app/management.html#crisp';
export const evaluatorMasterReferenceURL='https://github.com/pzg8794/quantum-pipelines/blob/main/docs/evaluator-recovery/MASTER_EVALUATOR_REFERENCE.md';

export class LegacyReferenceCrispClient extends CrispClient {
  async call(operation,parameters={},body){
    if(body!==undefined)throw new Error('Legacy is a read-only reference. Make pipeline updates through the GitHub workflow.');
    const value=await super.call(operation,parameters);
    if(operation==='config')return {...value,pipelineExecutionSupported:false,fairnessGenerationSupported:false,components:(value.components??[]).map(row=>({...row,importSupported:false}))};
    if(value.pipelineSummary)value.pipelineSummary={...value.pipelineSummary,canPrepare:false,preparationBlockers:['Legacy source is retained as a read-only reference.']};
    if(value.canPrepare!==undefined)value.canPrepare=false;
    if(value.canRegister!==undefined)value.canRegister=false;
    return value;
  }
  async importFile(){throw new Error('Legacy is a read-only reference.');}
}

export function createCrispDataSource(search='',options={}){
  const legacy=new URLSearchParams(search).get('pipelineSource')==='drive';
  const workflowTable=!legacy&&options.taeTable?new TAEWorkflowTableClient(options):null;
  const liveClient=legacy?null:options.liveClient??new CrispClient(options);
  const mediationClient=legacy?null:options.mediationClient??new PipelineMediationClient({fetch:options.fetch??globalThis.fetch,
    config:()=>liveClient.config??liveClient.call('config')});
  const familyWorkflow=workflowTable?{catalog:async({refresh=false,includeStructure=true}={})=>{
    let catalog=await workflowTable.workflowCatalog({refresh});
    const response=await (options.fetch??globalThis.fetch)('/api/tae-runtime-heartbeats?scope=local',{cache:'no-store'});
    if(response.ok){const value=await response.json();catalog=projectTableObservation(catalog,value.tableObservation);}
    if(!includeStructure)return catalog;
    const current=new Set(currentWorkflowPipelineNumbers(catalog));
    await Promise.all(Object.values(catalog.pipelines).filter(entry=>current.has(entry.pipelineNumber)).map(async entry=>{
      try{
        const saved=await workflowTable.readWorkflow(entry.pipelineNumber,{version:entry.taeWorkflowRef.commit,select:false});
        const document=saved.document;
        let storage=document.executionBinding?.storage,storageReference=null;
        if(!storage?.driveId){
          try{
            const root=await client.get('browse',{pipelineId:String(entry.pipelineNumber),entity:'ROOT'});
            if(root.repository!=='pzg8794/quantum-pipelines'||!/^[a-f0-9]{40}$/.test(root.commit??'')
              ||String(root.pipelineId)!==String(entry.pipelineNumber)||root.entity!=='ROOT'
              ||String(root.record?.pipeline_id)!==String(entry.pipelineNumber)
              ||String(root.record?.storage?.pipelineId)!==String(entry.pipelineNumber)
              ||!/^[A-Za-z0-9_-]+$/.test(root.record?.storage?.driveId??''))throw new Error('Registered pipeline storage identity differs.');
            storage=root.record.storage;storageReference={repository:root.repository,commit:root.commit,path:`Pipeline_${entry.pipelineNumber}/PIPELINE.md`};
          }catch(error){entry.familyStorageNotice=error.message;}
        }
        entry.taeTable={...entry.taeTable,settings:document.settings,
          executionSettings:Object.fromEntries(Object.entries(document.registeredExecutions??{}).map(([execution,version])=>[execution,version.settings])),
          structure:{pipelineNumber:entry.pipelineNumber,reference:entry.taeWorkflowRef,storage,storageReference,
            checkpoints:document.checkpointInventory,storedStates:entry.taeTable.storedStates}};
      }catch(error){entry.familyMetadataNotice=error.message;}
    }));
    return catalog;
  },read:async(number,execution,reference)=>{
    const saved=await workflowTable.readWorkflow(number,{version:reference.commit,select:false}),parent=saved.document;
    if(parent.executionBinding?.executionId===execution)return saved;
    const registered=parent.registeredExecutions?.[execution];
    if(registered?.executionBinding?.executionId===execution)return {...saved,document:{...registered,pipeline:parent.pipeline}};
    const catalog=await workflowTable.workflowCatalog(),entry=catalog.pipelines[`Pipeline ${number}`];
    if(!parent.executionBinding&&entry.taeWorkflowRef.commit===reference.commit&&entry.taeTable.selectedExecution===execution)
      return {...saved,registeredSelection:{pipelineNumber:number,execution,workflowCommit:reference.commit}};
    throw new Error('Exact registered execution metadata unavailable.');
  }}:null;
  const client=legacy?new LegacyReferenceCrispClient(options):new GitPipelineCrispClient({familyTableEnabled:true,familyWorkflow,...options,liveClient});
  return {id:legacy?'drive':'git',label:legacy?'Legacy (reference)':'GitHub (primary)',
    workflowTable,
    mediationClient,
    composedClient:workflowTable?new ComposedBackupClient(client,workflowTable,{...options,pipeline:new URLSearchParams(search).get('runHistoryPipeline')}):null,
    applyWorkflowStatus:workflowTable?(catalog,snapshot)=>Boolean(snapshot?.tableStatus&&applyPipelineStatus(catalog,snapshot.tableStatus)):null,
    refreshWorkflowTable:workflowTable?previous=>refreshAllPipelineRows(workflowTable,previous):null,
    mountWorkflowCreation:workflowTable?(document,onCreated)=>mountPipelineCreation(document,{bindOpen:false,onCreated}):null,
    workflowMonitor:workflowTable?onChange=>{
      const monitor=new TAEWorkflowMonitor({...options,onChange});
      monitor.workflowNodes=snapshot=>workflowNodes(snapshot.document,{
        runtimeState:snapshot.runtimeState,runtime:snapshot.runtime,
        cohortReport:snapshot.checkpointProjection?undefined:snapshot.cohortReport,
        pipelineStatus:snapshot.checkpointProjection?undefined:workflowTable.pipelineStatus(snapshot.document.pipeline),
        useIndexedExperiments:!snapshot.checkpointProjection&&(snapshot.source==='git'||snapshot.indexedProgress),
        preferObservedThreat:snapshot.indexedProgress,checkpointProjection:snapshot.checkpointProjection});
      monitor.projectLog=snapshot=>executionLogProjection(monitor.workflowNodes(snapshot));
      return monitor;
    }:null,
    client};
}

export function crispSourceHTML(source,search=''){
  const link=(id,label)=>{
    if(id==='drive')return `<a href="${legacyCrispReferenceURL}" target="_blank" rel="noopener noreferrer" title="Open the existing read-only production inventory in a separate tab">${label}</a>`;
    const query=new URLSearchParams(search);
    for(const key of ['dataset','datasetProject','analysisRoute','datasetList','datasetListGA'])query.delete(key);
    query.set('pipelineSource',id);
    return `<a href="management.html?${escapeHTML(query.toString())}#crisp"${source.id===id?' aria-current="page"':''}>${label}</a>`;
  };
  return `<nav class="crisp-toolbar" aria-label="Pipeline source"><strong>Pipeline source</strong>${link('git','GitHub · primary')}${link('drive','Legacy · reference')}<a href="${evaluatorMasterReferenceURL}" target="_blank" rel="noopener noreferrer" title="All discovered evaluator sources, original links and proposed pipeline placements; recommendations do not change assignments">Evaluator master · recovery recommendations</a><small>${source.id==='git'?'Registered GitHub pipelines only. Selected metadata is loaded on demand.':'Old Drive inventory, retained as a read-only reference.'}</small></nav>`;
}
