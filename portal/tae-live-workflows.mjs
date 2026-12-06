const clone=value=>structuredClone(value);
const canonical=value=>JSON.stringify(value,(_,child)=>child&&typeof child==='object'&&!Array.isArray(child)?Object.fromEntries(Object.entries(child).sort(([first],[second])=>first.localeCompare(second))):child);

export class LivePipelineWorkflow{
  constructor(pipelineId){this.pipelineId=pipelineId;this.status=null;this.source='index';this.live=false;this.listeners=new Set();this.signature='';}
  subscribe(listener){this.listeners.add(listener);return ()=>this.listeners.delete(listener);}
  update(status,{source='index',live=false,revision=null,version=null,synced=false}={}){
    const signature=canonical({status,source,live,version,synced});
    if(signature===this.signature)return false;
    this.status=clone(status);this.signature=signature;this.source=source;this.live=live;this.revision=revision;this.version=version;this.synced=synced;
    for(const listener of this.listeners)listener(this);
    return true;
  }
}

export class LiveWorkflowDictionary{
  constructor(){this.workflows=Object.create(null);this.listeners=new Set();this.versions=new Map();}
  workflow(number){
    if(!Number.isSafeInteger(number)||number<1)throw new Error('Exact pipeline ID required');
    if(!this.workflows[number]){
      const workflow=this.workflows[number]=new LivePipelineWorkflow(number);
      workflow.subscribe(value=>{for(const listener of this.listeners)listener(value);});
    }
    return this.workflows[number];
  }
  seed(catalog){
    for(const entry of Object.values(catalog?.pipelines??{})){
      const workflow=this.workflow(entry.pipelineNumber);
      const version=entry.taeWorkflowRef?.commit;
      this.versions.set(entry.pipelineNumber,version);
      if(workflow.source!=='local'||workflow.version!==version||!workflow.live&&workflow.synced){
        const status=entry.pinnedPipelineStatus?.pipelineStatus??{pipeline:`Pipeline_${entry.pipelineNumber}`,status:entry.status,evaluators:entry.stageStatus?.evaluators};
        for(const [singular,plural] of [['allocator','allocators'],['experiment','experiments'],['model','models']]){
          status[singular]??={current:entry.stageStatus?.[plural]?.completed??null,expected:entry.stageStatus?.[plural]?.expected??null};
        }
        workflow.update(status,{version:entry.taeWorkflowRef?.commit});
      }
    }
  }
  apply(event){
    const match=/^Pipeline_([1-9][0-9]*)$/.exec(event?.pipeline??'');
    if(event?.schema!=='tae-live-workflow/v1'||!match||event.pipelineStatus?.pipeline!==event.pipeline)throw new Error('Pipeline-bound live workflow required');
    for(const name of ['allocator','experiment','model']){
      const counter=event.pipelineStatus[name];
      if(counter!=null&&(!['current','expected'].every(field=>counter[field]===null||Number.isSafeInteger(counter[field])&&counter[field]>=0)))throw new Error('Exact live workflow counters required');
      if(counter?.current!=null&&counter?.expected!=null&&counter.current>counter.expected)throw new Error('Live workflow counters exceed their expected scope');
    }
    const number=Number(match[1]),version=this.versions.get(number);
    if(version&&event.version!==version)return false;
    return this.workflow(number).update(event.pipelineStatus,{source:'local',live:event.live===true,revision:event.revision,version:event.version,synced:event.synced===true});
  }
  subscribe(listener){this.listeners.add(listener);return ()=>this.listeners.delete(listener);}
}

export function applyWorkflowObject(catalog,workflow){
  const entry=catalog?.pipelines?.[`Pipeline ${workflow.pipelineId}`],status=workflow.status;
  if(!entry||workflow.source!=='local'||!status||entry.taeWorkflowRef?.commit&&workflow.version!==entry.taeWorkflowRef.commit)return false;
  const stages={...entry.stageStatus};
  for(const [singular,plural] of [['allocator','allocators'],['experiment','experiments'],['model','models']]){
    const counter=status[singular];
    if(counter?.current!=null&&counter?.expected!=null)stages[plural]={completed:counter.current,expected:counter.expected};
  }
  if(status.evaluators)stages.evaluators=clone(status.evaluators);
  entry.stageStatus=stages;entry.liveWorkflowStatus=clone(status);
  if(status.status!=null)entry.status=({done:'complete',resume:'partial',none:'unindexed'})[status.status]??status.status;
  if(entry.reportedExecution??status.executionStatus)catalog.executionStatuses[String(workflow.pipelineId)]=clone(entry.reportedExecution??status.executionStatus);
  return true;
}
