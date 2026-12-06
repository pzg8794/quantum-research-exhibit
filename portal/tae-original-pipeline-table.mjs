import {CrispWorkspace} from './crisp-workspace.mjs?v=tae-index-live-20261116';
import {TAEWorkflowTableClient,unverifiedCohortStatus,completedRosterLinkReference} from './tae-workflow-table-client.mjs';
import {patchExecutionMonitor} from './pipeline-run-object.mjs';
import {workflowRoute} from './pipeline-workflow.mjs';
import {ensureMonitorPipeline,syncPipelineSelection,pipelineMonitorHref} from './tae-pipeline-selection.mjs?v=self-service-selection';
import {LiveWorkflowDictionary,applyWorkflowObject} from './tae-live-workflows.mjs';

export function originalPipelineTableNodes(document,html){
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content.querySelector('section.pipeline-workflows');
  if(!root)throw new Error('Original Run Pipelines view is unavailable');
  return [root];
}

export function placePipelineTableControls(document,sorting,refreshButton,createButton){
  const toolbar=document.createElement('div');
  toolbar.className='tae-pipeline-table-toolbar';
  const actions=document.createElement('div');
  actions.className='tae-pipeline-table-actions';
  sorting.replaceWith(toolbar);
  toolbar.append(sorting,actions);
  actions.append(refreshButton);
  if(createButton)actions.append(createButton);
}

export function originalRunTableHTML(workspace){
  const index=workspace.workflowView.index;
  const executionStatuses=index?.schema==='tae-workflow-view-catalog/v1'&&index.repository==='pzg8794/TAE_Workflow'?index.executionStatuses:workspace.pipelineExecutionStatuses();
  return workspace.workflowView.render(workspace.runPeriods,{state:workspace.runCatalogState,error:workspace.runCatalogError,executionStatuses});
}

const completedRosterLinks=new WeakMap();
export function bindCompletedRosterPreparedLinks(root,catalog,baseURL){
  if(catalog?.schema!=='tae-workflow-view-catalog/v1'||catalog.repository!=='pzg8794/TAE_Workflow')return 0;
  const bindings=Object.values(catalog.pipelines??{}).flatMap(entry=>(Array.isArray(entry?.taeTable?.executions)?entry.taeTable.executions:[]).flatMap(mode=>{
    const alternate=completedRosterLinkReference(entry,mode);
    return alternate?[{number:entry.pipelineNumber,execution:mode.execution,primary:mode.preparedDataset,alternate}]:[];
  }));
  let changed=0;
  for(const link of root.querySelectorAll?.('a[aria-label="Open prepared dataset"]')??[]){
    const currentHref=link.getAttribute('href'),row=link.closest?.('tr[data-workflow-number],tr[data-workflow-execution]');
    const retained=completedRosterLinks.get(link);
    if(retained&&retained.boundHref!==currentHref){completedRosterLinks.delete(link);continue;}
    if(typeof currentHref!=='string'||!row||row.dataset.workflowMilestone!==undefined)continue;
    let current,base;
    try{base=new URL(baseURL);current=new URL(currentHref,base);}catch{continue;}
    if(!['http:','https:'].includes(base.protocol)||current.origin!==base.origin||current.username||current.password
      ||current.pathname!==new URL('index.html',base).pathname||current.hash!=='#fairness/spectrum'
      ||current.searchParams.getAll('dataset').length!==1||current.searchParams.getAll('datasetRevision').length!==1)continue;
    const scope=JSON.stringify([row.dataset.workflowNumber??null,row.dataset.workflowParent??null,row.dataset.workflowExecution??null]);
    const previous=completedRosterLinks.get(link);
    const owned=previous?.boundHref===currentHref&&previous.scope===scope&&previous.origin===base.origin&&previous.path===current.pathname;
    if(previous&&!owned)completedRosterLinks.delete(link);
    const href=owned?previous.primaryHref:currentHref,target=owned?new URL(href,base):current;
    const matches=bindings.filter(binding=>target.searchParams.get('dataset')===binding.primary.datasetId
      &&target.searchParams.get('datasetRevision')===binding.primary.revision
      &&(row.dataset.workflowNumber===String(binding.number)
        ||row.dataset.workflowParent===String(binding.number)&&row.dataset.workflowExecution===binding.execution));
    if(matches.length!==1){
      if(owned){link.setAttribute('href',href);completedRosterLinks.delete(link);changed++;}
      continue;
    }
    const alternate=matches[0].alternate,question=href.indexOf('?'),fragment=href.indexOf('#');
    if(question<0||fragment>=0&&question>fragment)continue;
    const end=fragment<0?href.length:fragment;
    const query=href.slice(question+1,end).split('&').map(component=>{
      const name=new URLSearchParams(component).keys().next().value;
      if(name!=='dataset'&&name!=='datasetRevision')return component;
      return component.slice(0,component.indexOf('=')+1)+encodeURIComponent(name==='dataset'?alternate.datasetId:alternate.revision);
    }).join('&');
    const boundHref=href.slice(0,question+1)+query+href.slice(end);
    if(boundHref===currentHref)continue;
    link.setAttribute('href',boundHref);
    completedRosterLinks.set(link,{primaryHref:href,boundHref,scope,origin:base.origin,path:target.pathname});
    changed++;
  }
  return changed;
}

export function applyPipelineStatus(catalog,value){
  const number=Number(value.pipeline.slice('Pipeline_'.length)),entry=catalog.pipelines[`Pipeline ${number}`];
  if(!entry||entry.taeWorkflowRef.commit!==value.version)return false;
  const status=value.pipelineStatus;
  entry.pinnedPipelineStatus=structuredClone(value);
  const stages={...entry.stageStatus};
  for(const [source,target] of [['allocator','allocators'],['experiment','experiments'],['model','models']]){
    const counter=status[source];stages[target]=counter===null?null:{completed:counter.current,expected:counter.expected};
  }
  if(entry.progress&&status.runPositions){
    for(const [target,count] of [['allocators',status.allocator],['cohorts',status.cohort],['experiments',status.runPositions.experiment],['models',status.runPositions.model]]){
      if(count)entry.progress[target]={completed:count.current,expected:count.expected};
    }
  }
  entry.stageStatus={...stages,...entry.progress};
  if(status.status!==undefined)entry.status=({done:'complete',resume:'partial',running:'running',none:'unindexed'})[status.status]??status.status;
  const unverified=status.runtime?.state==='stale'&&unverifiedCohortStatus(status.runtime.reporting,status.executionStatus);
  if(unverified){
    catalog.executionStatuses[String(number)]=unverified;
  }else if(entry.reportedExecution&&status.runtime?.state!=='stale'&&!['live','drive-backup'].includes(value.source)){
    catalog.executionStatuses[String(number)]=structuredClone(entry.reportedExecution);
  }else if(status.executionStatus!==undefined){
    if(status.executionStatus===null)delete catalog.executionStatuses[String(number)];
    else catalog.executionStatuses[String(number)]=structuredClone(status.executionStatus);
  }
  return true;
}

export async function refreshAllPipelineRows(client,previous,isDisposed=()=>false){
  const catalog=await client.workflowCatalog({refresh:true});
  const entries=Object.entries(catalog.pipelines),failures=[];
  let cursor=0,refreshed=0;
  const worker=async()=>{
    while(cursor<entries.length&&!isDisposed()){
      const [label,entry]=entries[cursor++],number=entry.pipelineNumber;
      try{
        if(client.indexCatalog&&client.indexCatalog.pipelines?.[label]?.taeWorkflowRef.commit!==entry.taeWorkflowRef.commit)throw new Error('Pipeline version changed during status refresh');
        const value=await client.readPipelineStatus(number,{refresh:true,retry:false});
        if(value.pipeline!==`Pipeline_${number}`||!applyPipelineStatus(catalog,value))throw new Error('Exact pinned pipeline status required');
        refreshed++;
      }catch(error){
        if(entry.driveStatusUpdated==null&&previous?.pipelines?.[label]){
          catalog.pipelines[label]=structuredClone(previous.pipelines[label]);
          if(previous.executionStatuses?.[String(number)]!==undefined)catalog.executionStatuses[String(number)]=structuredClone(previous.executionStatuses[String(number)]);
          else delete catalog.executionStatuses[String(number)];
        }
        failures.push(`Pipeline_${number}: ${error.message}`);
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(4,entries.length)},()=>worker()));
  return {catalog,entries,failures,refreshed};
}

export async function checkOriginalPipelineTable(workspace,client,draw,selectedNumber=()=>workspace.workflowView.route.number){
  let result=await client.checkIndex();
  if(workspace.disposed)return false;
  const number=selectedNumber();
  let status;
  if(result.catalog.pipelines[`Pipeline ${number}`]&&typeof client.readPipelineStatus==='function'){
    try{
      status=await client.readPipelineStatus(number,{fresh:true});
      if(client.indexCatalog&&client.indexCatalog.revision!==result.catalog.revision)result={changed:true,catalog:await client.workflowCatalog()};
    }catch{}
  }
  if(workspace.disposed)return false;
  const previousStatus=workspace.workflowView.index?.pipelines?.[`Pipeline ${number}`]?.pinnedPipelineStatus;
  const canonical=value=>JSON.stringify(value,(_,child)=>child&&typeof child==='object'&&!Array.isArray(child)?Object.fromEntries(Object.entries(child).sort(([first],[second])=>first.localeCompare(second))):child);
  const statusChanged=status&&selectedNumber()===number&&canonical({version:status.version,status:status.pipelineStatus})!==canonical({version:previousStatus?.version,status:previousStatus?.pipelineStatus});
  if(!result.changed&&!statusChanged)return false;
  for(const entry of Object.values(workspace.workflowView.index?.pipelines??{})){
    if(entry.pinnedPipelineStatus)applyPipelineStatus(result.catalog,entry.pinnedPipelineStatus);
  }
  if(status&&selectedNumber()===number)applyPipelineStatus(result.catalog,status);
  if(workspace.disposed)return false;
  if(client.indexCatalog&&client.indexCatalog.revision!==result.catalog.revision)return false;
  workspace.workflowView.index=result.catalog;
  workspace.workflowView.indexState='ready';workspace.workflowView.indexError=null;
  workspace.runPeriods=Object.entries(result.catalog.pipelines).sort(([,first],[,second])=>first.pipelineNumber-second.pipelineNumber).map(([label,entry])=>({key:'window:pipeline-'+entry.pipelineNumber,label}));
  workspace.runCatalogState='ready';workspace.runCatalogError=null;
  draw();
  return true;
}

export function mountOriginalPipelineTable(document,{client,Workspace=CrispWorkspace}={}){
  const host=document.querySelector('#tae-original-pipeline-table'),notice=document.querySelector('#tae-original-table-notice');
  const source={client:client??new TAEWorkflowTableClient()};
  const refreshButton=document.querySelector('#tae-refresh-pipeline-status');
  const createButton=document.querySelector('#tae-create-pipeline');
  const workflows=new LiveWorkflowDictionary();
  let workspace;
  let navigation=0;
  const draw=()=>{
    workflows.seed(workspace.workflowView.index);
    for(const workflow of Object.values(workflows.workflows))applyWorkflowObject(workspace.workflowView.index,workflow);
    const next=document.createElement('div');
    next.className='crisp-workspace';
    next.append(...originalPipelineTableNodes(document,originalRunTableHTML(workspace)));
    for(const link of next.querySelectorAll?.('a[href*="runHistoryPipeline="]')??[]){
      link.setAttribute('href',pipelineMonitorHref(link.getAttribute('href'),document.defaultView.location.href));
    }
    bindCompletedRosterPreparedLinks(next,workspace.workflowView.index,document.defaultView.location.href);
    const selected=source.client.selectedSource;
    const selectedNumber=workspace.workflowView.route.number;
    if(selectedNumber&&selected?.document?.pipeline===`Pipeline_${selectedNumber}`){
      const detail=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('pre');
      detail.setAttribute('data-disclosure',`tae-workflow-source:${selectedNumber}`);
      summary.textContent=`Selected TAE workflow metadata · indexed version ${selected.indexedVersion}`;
      const selectedIndexEntry=workspace.workflowView.index?.pipelines?.[`Pipeline ${selectedNumber}`];
      body.textContent=JSON.stringify({table:selectedIndexEntry?.taeTable??null,workflow:selected.document},null,2);detail.append(summary,body);next.append(detail);
    }
    if(host.firstElementChild)patchExecutionMonitor(host.firstElementChild,next);
    else host.replaceChildren(next);
    const sorting=host.querySelector?.('[data-crisp-field="workflow-sort"]')?.closest('label');
    if(sorting&&refreshButton){
      placePipelineTableControls(document,sorting,refreshButton,createButton);
    }
    const index=workspace.workflowView.index;
    const number=workspace.workflowView.route.number,entry=index?.pipelines?.[`Pipeline ${number}`];
    syncPipelineSelection(document,index,number);
    notice.textContent=workspace.runCatalogError?`TAE Run Pipelines index unavailable: ${workspace.runCatalogError}. No legacy catalog is used.`:`Original Run Pipelines view · TAE_Workflow index ${index?.revision??'loading'}${entry?` · Pipeline_${number} indexed version ${entry.taeWorkflowRef?.commit??'unavailable'}`:''}${selected?.document?.pipeline===`Pipeline_${number}`?` · selected observation ${selected.source} revision ${selected.revision}`:''}. Table values are published metadata only; missing table values remain unavailable.`;
  };
  workspace=new Workspace({client:source.client,onChange:draw});
  workspace.pipelineWorkflows=workflows.workflows;
  const view=document.defaultView;
  let stream=null;
  const startLiveUpdates=()=>{
    if(stream||typeof view.EventSource!=='function'||workspace.disposed)return;
    stream=new view.EventSource('/api/tae-workflow-events');
    stream.onmessage=event=>{try{
      const update=JSON.parse(event.data);
      workflows.apply(update);
      ensureMonitorPipeline(document,update.pipeline.replace(/^Pipeline_/,''));
    }catch{}};
  };
  const stopLiveUpdates=()=>{stream?.close();stream=null;};
  workflows.subscribe(workflow=>{
    if(!workspace.disposed&&workflow.source==='local'&&applyWorkflowObject(workspace.workflowView.index,workflow))draw();
  });
  const selectedNumber=()=>workspace.workflowView.route.number??Number((document.querySelector('#tae-pipeline')?.value??'157').replace(/^Pipeline_/,''));
  refreshButton?.addEventListener?.('click',async()=>{
    if(refreshButton.disabled)return;
    refreshButton.disabled=true;
    try{
      const {catalog,entries,failures,refreshed}=await refreshAllPipelineRows(source.client,workspace.workflowView.index,()=>workspace.disposed);
      if(workspace.disposed)return;
      workspace.workflowView.index=catalog;
      workspace.workflowView.indexState='ready';workspace.workflowView.indexError=null;
      workspace.runCatalogState='ready';workspace.runCatalogError=null;
      workspace.runPeriods=Object.entries(catalog.pipelines).sort(([,first],[,second])=>first.pipelineNumber-second.pipelineNumber).map(([label,item])=>({key:'window:pipeline-'+item.pipelineNumber,label}));
      draw();
      notice.textContent+=` Refreshed ${refreshed}/${entries.length} pipelines across all pages; ${failures.length} failed.${failures.length?` Previous values retained for failed rows: ${failures.join('; ')}.`:''}`;
    }catch(error){if(!workspace.disposed)notice.textContent=`Pipeline status refresh failed; previous rows retained: ${error.message}`;}
    finally{refreshButton.disabled=false;}
  });
  const navigate=async()=>{
    const epoch=++navigation;
    const hash=workflowRoute(view.location?.hash??'')?view.location.hash:'#crisp/run';
    workspace.workflowView.navigate(hash);draw();
    await workspace.openWorkflowDetail();
    if(epoch!==navigation||workspace.disposed)return;
    if(workspace.workflowView.route.number&&typeof source.client.readWorkflow==='function'){
      try{await source.client.readWorkflow(workspace.workflowView.route.number);}
      catch(error){if(epoch===navigation)notice.textContent=`Selected TAE workflow unavailable: ${error.message}`;return;}
    }
    if(epoch!==navigation||workspace.disposed)return;
    draw();
    const target=workspace.workflowView.targetId?document.getElementById(workspace.workflowView.targetId):null;
    if(target){const detail=target.querySelector('details');if(detail)detail.open=true;target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}
  };
  workspace.workflowView.navigate(workflowRoute(view.location?.hash??'')?view.location.hash:'#crisp/run');
  const ready=(async()=>{
    startLiveUpdates();
    try{workspace.config??=source.client.config??await source.client.call('config');await workspace.openWorkflowShell();await navigate();}
    catch(error){workspace.fail(error);}
  })();
  host.addEventListener('change',event=>workspace.change(event.target));
  document.querySelector('#tae-pipeline')?.addEventListener?.('change',event=>{
    if(event.detail?.source==='catalog')return;
    const number=event.target.value;
    if(/^[1-9][0-9]*$/.test(number))view.location.hash=`#crisp/run/${number}`;
  });
  host.addEventListener('click',event=>{
    const control=event.target.closest('button');
    if(control&&!control.disabled&&host.contains(control))workspace.click(control);
  });
  view.addEventListener('hashchange',()=>{void navigate();});
  view.addEventListener('pagehide',event=>{stopLiveUpdates();if(!event.persisted)workspace.dispose();});
  view.addEventListener('pageshow',startLiveUpdates);
  return {workspace,ready};
}
