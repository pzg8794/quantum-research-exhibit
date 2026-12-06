import {GitPipelineCrispClient} from './git-pipeline-crisp-client.mjs?v=verified-picker-metadata';
import {namedPreparedDescriptor,pipelineNameIndex,preparedPickerRows} from './pipeline-display-names.mjs?v=portal-v2026.12.02.29';
import {TAEWorkflowTableClient} from './tae-workflow-table-client.mjs';

let namingClient;
let workflowNamingClient;
const browserNamingClient=()=>{
  if(!globalThis.location||new URLSearchParams(globalThis.location.search??'').get('pipelineSource')==='drive')return null;
  if(!namingClient){
    const crisp=new GitPipelineCrispClient({fetch:(input,options)=>globalThis.fetch(input,{...options,signal:AbortSignal.timeout(2500)})});
    namingClient={catalog:()=>crisp.displayNamingCatalog()};
  }
  return namingClient;
};
const browserWorkflowNamingClient=()=>{
  if(!globalThis.location||new URLSearchParams(globalThis.location.search??'').get('pipelineSource')!=='git')return null;
  workflowNamingClient??=new TAEWorkflowTableClient({fetch:(input,options)=>globalThis.fetch(input,{...options,signal:AbortSignal.timeout(1800)})});
  return workflowNamingClient;
};

export class PreparedDisplayClient{
  constructor(client,{names=browserNamingClient(),workflowNames=browserWorkflowNamingClient()}={}){
    this.client=client;this.names=names;this.workflowNames=workflowNames;
  }
  async catalog(options){
    const names=this.names?this.names.catalog().catch(()=>null):Promise.resolve(null);
    const workflows=this.workflowNames?this.workflowNames.workflowCatalog().catch(()=>null):Promise.resolve(null);
    const catalog=await this.client.catalog(options);
    const [metadata,workflow]=await Promise.all([names,workflows]);
    const naming=metadata?pipelineNameIndex(metadata):null;
    const rows=naming?catalog.datasets.map(row=>namedPreparedDescriptor(row,naming)):catalog.datasets;
    const workflowFamilies=Object.fromEntries(Object.values(workflow?.pipelines??{}).flatMap(entry=>
      Number.isSafeInteger(entry.pipelineNumber)&&typeof entry.taeTable?.family==='string'?[[entry.pipelineNumber,entry.taeTable.family]]:[]));
    const datasets=preparedPickerRows(rows,{registeredFamilies:naming?.families,workflowFamilies});
    if(datasets.length===catalog.datasets.length&&datasets.every((row,index)=>row===catalog.datasets[index]))return catalog;
    const defaultWasExcluded=catalog.defaultDatasetId!=null&&!datasets.some(row=>row.datasetId===catalog.defaultDatasetId);
    return {...catalog,datasets,...(defaultWasExcluded?{defaultDatasetId:datasets.find(row=>row.classification==='prepared')?.datasetId??null}:{})};
  }
  open(...arguments_){return this.client.open(...arguments_);}
}
