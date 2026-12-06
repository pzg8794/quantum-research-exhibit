import {managementHTML} from './dashboard-view.mjs';
import {CrispWorkspace} from './crisp-workspace.mjs?v=portal-v2026.12.03.1';
import {defaultMonitorPipeline,workflowRoute} from './pipeline-workflow.mjs?v=portal-v2026.12.03.1';
import {patchExecutionMonitor} from './pipeline-run-object.mjs';
import {bindCompletedRosterPreparedLinks} from './tae-original-pipeline-table.mjs';
import {projectTableObservation} from './tae-workflow-table-client.mjs';
import {createCrispDataSource,crispSourceHTML} from './crisp-data-source.mjs?v=portal-v2026.12.02.28';
import {composedDatalakeRoute,composedDatalakeHash} from './composed-backup-client.mjs?v=portal-v2026.12.02.28';
import {CrispRecoveryModel,CrispRecoveryWorkspace} from './crisp-recovery.mjs?v=175';
const root=document.querySelector('#app'),search=globalThis.location?.search??'',source=createCrispDataSource(search,{taeTable:true});
const recoveryActive=()=>globalThis.location.hash==='#crisp/recovery';
const mediationActive=()=>workspace.mediationRoute(globalThis.location.hash)!==null;
const runActive=()=>workflowRoute(globalThis.location.hash)!==null||mediationActive();
const subsectionHTML=()=>`<details class="crisp-recovery-subsection" data-crisp-recovery-subsection${recoveryActive()?' open':''}><summary>Loose files &amp; recovery candidates</summary>${recoveryActive()?recovery.render():'<p>Review loose source files and possible pipeline combinations here. Open this subsection to load its small metadata index.</p>'}</details>`;
let historyDrawPending=false,renderedHTML=null,renderedScrollScope=null;
const namedDisclosures=new Map();
let followedScope=null;
let restoringComposed=false;
const followActiveModels=()=>{
  const monitor=workspace.selectedTAEMonitor();
  const runtime=monitor?.snapshot?.runtime;
  if(!runtime||runtime.state!=='running'||monitor.stale)return;
  const cohort=/^S(1|1\.5|2)(Tb?)$/.exec(runtime.cohort);
  if(!cohort)return;
  const setId=`${runtime.allocator}:${cohort[2]}:${cohort[1]}`;
  const group=[...root.querySelectorAll('details[data-disclosure^="execution-log-models:"]')].find(models=>{
    const threat=models.parentElement.closest('details');
    return threat?.dataset.disclosure.startsWith(`execution-log-threat:${setId}:`)
      &&threat.querySelector(':scope > summary [data-status-state="running"]');
  });
  if(!group)return;
  const scope=`${runtime.pipeline}:${runtime.heartbeatKey??''}:${group.dataset.disclosure}`;
  if(scope===followedScope)return;
  for(let disclosure=group;disclosure;disclosure=disclosure.parentElement?.closest('details')){
    disclosure.open=true;
  }
  followedScope=scope;
};
const draw=event=>{
  if(!restoringComposed&&source.composedClient&&workspace.client===source.composedClient&&!workspace.runView&&!workspace.pipelinesView&&!recoveryActive()&&workspace.status==='ready'){
    const hash=composedDatalakeHash(workspace);
    if(hash&&hash!==globalThis.location.hash)globalThis.history.pushState(null,'',hash);
  }
  if(['run-history','run-history-poll'].includes(event?.source)&&workspace.runView&&document.activeElement?.dataset?.crispField&&document.activeElement?.matches?.('select,input,textarea')){historyDrawPending=true;return;}
  historyDrawPending=false;
  const html=managementHTML(crispSourceHTML(source,search)+workspace.render(),{search:source.id==='git'?new URLSearchParams({...Object.fromEntries(new URLSearchParams(search)),pipelineSource:'git'}).toString():search});
  if(html===renderedHTML){if(workspace.runTable?.catalog)bindCompletedRosterPreparedLinks(root,projectTableObservation(workspace.runTable.catalog,workspace.tableObservation),globalThis.location.href);return;}
  if(event?.source==='run-history-poll'&&renderedHTML!==null){
    const focused=document.activeElement,viewport={left:globalThis.scrollX,top:globalThis.scrollY};
    const next=root.cloneNode(false);next.innerHTML=html;
    if(workspace.runTable?.catalog)bindCompletedRosterPreparedLinks(next,projectTableObservation(workspace.runTable.catalog,workspace.tableObservation),globalThis.location.href);
    patchExecutionMonitor(root,next);renderedHTML=html;
    followActiveModels();
    if(focused?.isConnected&&document.activeElement!==focused)focused.focus?.({preventScroll:true});
    if(Number.isFinite(viewport.left)&&Number.isFinite(viewport.top))globalThis.scrollTo?.({...viewport,behavior:'instant'});
    return;
  }
  const scrollScope=JSON.stringify([globalThis.location.hash,workspace.scrollRevision,workspace.component,workspace.stage,workspace.folder,workspace.pipelineFolder,workspace.pipelineListPage,workspace.inventoryPage,workspace.runView]);
  const preserveScroll=scrollScope===renderedScrollScope;
  const scrollKey=(item,index)=>item.dataset?.crispScrollKey??'table:'+index;
  const focused=workspace.runView?document.activeElement?.dataset?.crispField:null;
  const familyFocus=document.activeElement?.dataset?.crispField==='family-option'?document.activeElement.value:null;
  const disclosureElements=[...(root.querySelectorAll?.(workspace.runView?'details':'details[data-crisp-family-filter],details[data-disclosure]')??[])];
  const disclosures=new Map(disclosureElements.map(item=>[item.dataset.disclosure??item.querySelector('summary')?.textContent,item.open]));
  for(const item of disclosureElements)if(item.dataset.disclosure)namedDisclosures.set(item.dataset.disclosure,item.open);
  const scroll=new Map([...(root.querySelectorAll?.('[data-crisp-scroll-key],.crisp-table-scroll')??[])].map((item,index)=>[scrollKey(item,index),{top:item.scrollTop,left:item.scrollLeft,atBottom:item.scrollHeight-item.clientHeight-item.scrollTop<=4,following:item.dataset?.crispLogFollow==='true'}]));
  const viewport=preserveScroll&&Number.isFinite(globalThis.scrollX)&&Number.isFinite(globalThis.scrollY)?{left:globalThis.scrollX,top:globalThis.scrollY}:null;
  root.innerHTML=html;renderedHTML=html;renderedScrollScope=scrollScope;
  if(workspace.runTable?.catalog)bindCompletedRosterPreparedLinks(root,projectTableObservation(workspace.runTable.catalog,workspace.tableObservation),globalThis.location.href);
  for(const item of root.querySelectorAll?.('details')??[]){const key=item.dataset.disclosure??item.querySelector('summary')?.textContent,states=item.dataset.disclosure?namedDisclosures:disclosures;if(states.has(key))item.open=states.get(key);}
  followActiveModels();
  if(preserveScroll)[...(root.querySelectorAll?.('[data-crisp-scroll-key],.crisp-table-scroll')??[])].forEach((item,index)=>{const position=scroll.get(scrollKey(item,index));if(position){item.scrollTop=position.top;item.scrollLeft=position.left;}});
  for(const item of root.querySelectorAll?.('[data-crisp-log-follow="true"]')??[]){const position=preserveScroll?scroll.get(item.dataset.crispScrollKey):null;if(!position||position.atBottom||!position.following)item.scrollTop=item.scrollHeight;}
  if(focused)[...(root.querySelectorAll?.('[data-crisp-field]')??[])].find(item=>item.dataset.crispField===focused)?.focus({preventScroll:true});
  if(familyFocus!==null)[...(root.querySelectorAll?.('[data-crisp-field="family-option"]')??[])].find(item=>item.value===familyFocus)?.focus({preventScroll:true});
  if(viewport)globalThis.scrollTo?.({...viewport,behavior:'instant'});
};
const workspace=new CrispWorkspace({client:source.client,onChange:draw,renderSubsections:subsectionHTML});
workspace.mediation.client=source.mediationClient??null;
workspace.composedClient=source.composedClient;
const sourceConfigs=new Map();
function selectWorkspaceClient(client){
  if(!client||workspace.client===client)return;
  if(client!==source.composedClient&&composedDatalakeRoute(globalThis.location.hash))globalThis.history.pushState(null,'','#crisp');
  sourceConfigs.set(workspace.client,workspace.config);
  workspace.client=client;
  workspace.config=sourceConfigs.get(client)??null;
  workspace.catalogScope=null;
}
workspace.taeMonitor=source.workflowMonitor?.((monitor,{selectionChanged}={})=>{
  const catalog=workspace.runTable?.catalog;
  const updated=catalog&&!workspace.runTable.pending&&!monitor.stale&&source.applyWorkflowStatus(catalog,monitor.snapshot);
  workspace.onChange({source:selectionChanged?'run-history-selection':updated?'run-history':'run-history-poll'});
});
if(source.workflowTable){workspace.runTable={state:'loading'};workspace.workflowView.setSort('family');}
let tableObservationCycle=null,tableObservationFresh=false;
async function pollRuntimeHeartbeats(){
  if(!runActive()||!workspace.runTable)return;
  let notice='';
  const stopped={};
  try{
    const response=await fetch('/api/tae-runtime-heartbeats?scope=local',{cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(response.ok){
      const value=await response.json();
      if(value.schema==='tae-runtime-heartbeats/v1'&&Array.isArray(value.observations)){
        if(value.tableObservation?.schema==='tae-table-observation/v1')workspace.tableObservation=value.tableObservation;
        notice=value.observations.filter(item=>typeof item.label==='string')
          .map(item=>item.label+' · '+({stale:'Heartbeat stale',stopped:'Stopped',running:'Running'}[item.state]??'Unknown')).join(' | ');
        for(const item of value.observations)if(Number.isSafeInteger(item.pipelineNumber)){
          if(item.state==='stopped')stopped[item.pipelineNumber]={state:'warning',label:'Stopped',notice:'Checkpoint save failed: no space left on device.'};
          if(item.state==='running')stopped[item.pipelineNumber]={state:'running',label:'Running',notice:'Observed in the local notebook.'};
        }
      }
    }
  }catch{}
  const cycle=workspace.tableObservation?.checkedAt??null;
  const fresh=cycle!==null&&Date.now()/1000-cycle<=35*60;
  const newObservation=cycle!==tableObservationCycle;
  if(newObservation&&workspace.runTable.catalog&&!workspace.runTable.pending){
    tableObservationCycle=cycle;
    const prior=workspace.runTable;
    try{
      const {catalog}=await source.workflowTable.checkIndex();
      if(workspace.runTable===prior&&catalog.revision!==prior.catalog.revision){
        const periods=Object.entries(catalog.pipelines).map(([label,entry])=>({key:'window:pipeline-'+entry.pipelineNumber,label}));
        workspace.runTable={...prior,catalog,periods};
      }
    }catch{}
  }
  if(newObservation||fresh!==tableObservationFresh||workspace.runtimeHeartbeatNotice!==notice||JSON.stringify(workspace.runtimeStoppedStatuses)!==JSON.stringify(stopped)){
    tableObservationFresh=fresh;
    workspace.runtimeHeartbeatNotice=notice;
    workspace.runtimeStoppedStatuses=stopped;
    if(runActive())draw();
  }
}
if(source.workflowTable){
  void pollRuntimeHeartbeats();
  setInterval(pollRuntimeHeartbeats,10000);
}
async function loadRunTable(){
  if(!source.workflowTable||workspace.runTable.catalog||workspace.runTable.pending)return;
  workspace.runTable={state:'loading',pending:true};
  try{
    const catalog=await source.workflowTable.workflowCatalog();
    source.applyWorkflowStatus(catalog,workspace.taeMonitor?.snapshot);
    const periods=Object.entries(catalog.pipelines).map(([label,entry])=>({key:'window:pipeline-'+entry.pipelineNumber,label}));
    workspace.runTable={state:'ready',catalog,periods};
    if(runActive()&&!workspace.mediationView&&!workspace.workflowView.route.number&&!workspace.runHistoryLinked&&!workspace.runHistoryChoiceMade&&workspace.runHistoryPipeline==='all'){
      const number=defaultMonitorPipeline(catalog);
      if(number!==null){workspace.runHistoryPipeline=String(number);void workspace.taeMonitor?.refresh(number);}
    }
  }catch(error){
    workspace.runTable={state:'error',error:error.message};
  }
  if(runActive())draw();
}
async function refreshRunTable(){
  if(!source.refreshWorkflowTable||workspace.runTable.pending)return;
  const previous=workspace.runTable;
  const pipelineLabels=Object.keys(previous.catalog?.pipelines??{});
  workspace.runTable={...previous,pending:true,notice:`Checking all registered pipelines…`,refreshLabels:pipelineLabels};
  draw();
  try{
    const {catalog,entries,failures,refreshed}=await source.refreshWorkflowTable(previous.catalog);
    await pollRuntimeHeartbeats();
    const periods=Object.entries(catalog.pipelines).map(([label,entry])=>({key:'window:pipeline-'+entry.pipelineNumber,label}));
    workspace.runTable={state:'ready',catalog,periods,notice:`Refreshed ${refreshed}/${entries.length} pipeline rows. ${failures.length} failed.`,refreshLabels:entries.map(([label])=>label)};
    if(workspace.taeMonitor?.pipeline)void workspace.taeMonitor.refresh(undefined,{explicit:true});
  }catch(error){
    workspace.runTable={...previous,notice:`Refresh failed: ${error.message}`};
  }
  if(runActive())draw();
}
let createDialog;
async function showCreateDialog(){
  if(!createDialog){
    const response=await fetch('run-pipelines-test.html');
    if(!response.ok)throw new Error('Pipeline creation form is unavailable.');
    const template=new DOMParser().parseFromString(await response.text(),'text/html');
    const dialog=template.querySelector('#tae-create-dialog');
    if(!dialog)throw new Error('Pipeline creation form is unavailable.');
    createDialog=document.body.appendChild(document.importNode(dialog,true));
    source.mountWorkflowCreation(document,()=>void refreshRunTable());
  }
  if(!createDialog.open)createDialog.showModal();
}
const monitorPipeline=new URLSearchParams(search).get('runHistoryPipeline');
if(monitorPipeline==='all'||/^[1-9]\d{0,8}$/.test(monitorPipeline??'')){workspace.runHistoryPipeline=monitorPipeline;workspace.runHistoryLinked=true;}
const monitorExecution=new URLSearchParams(search).get('runHistoryExecution');
if(/^[1-9]\d{0,8}$/.test(monitorPipeline??'')&&/^[A-Za-z0-9_-]{1,120}$/.test(monitorExecution??'')){
  workspace.taeMonitor?.executionSelections.set(`Pipeline_${monitorPipeline}`,monitorExecution);
}
const recovery=new CrispRecoveryWorkspace({model:new CrispRecoveryModel(source.id==='git'?{client:source.client}:{}),onChange:draw});
const focusWorkflowStage=()=>{
  const section=workspace.workflowView.targetId?document.getElementById(workspace.workflowView.targetId):null;
  if(section){const disclosure=section.querySelector?.('details[data-disclosure]');if(disclosure)disclosure.open=true;section.scrollIntoView({block:'start'});section.focus({preventScroll:true});}
};
document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==undefined&&event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!event.target.closest('a.skip[href="#workspace"]'))return;
  const target=document.getElementById('workspace');
  if(target){event.preventDefault();target.setAttribute('tabindex','-1');target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}
});
root.addEventListener('focusout',()=>{if(historyDrawPending)queueMicrotask(()=>draw({source:'run-history'}));});
root.addEventListener('input',event=>{if(event.target?.dataset?.recoveryField==='query')recovery.change(event.target);else if(['assignment-number','batch-number'].includes(event.target?.dataset?.crispField))workspace.change(event.target);});
root.addEventListener('change',event=>{if(event.target?.dataset?.recoveryField){if(event.target.dataset.recoveryField!=='query')recovery.change(event.target);}else workspace.change(event.target);});
root.addEventListener('click',async event=>{
  if(event.target.closest('[data-tae-table-refresh]')){void refreshRunTable();return;}
  const create=event.target.closest('[data-tae-table-create]');
  if(create){
    create.disabled=true;
    try{await showCreateDialog();}
    catch(error){workspace.runTable={...workspace.runTable,notice:error.message};draw();}
    finally{create.disabled=false;}
    return;
  }
  const workflowLink=event.target.closest('a[href^="#crisp/run/"]');
  if(workflowLink?.getAttribute('href')===globalThis.location.hash&&workflowRoute(globalThis.location.hash)?.stage){event.preventDefault();focusWorkflowStage();return;}
  if(event.target.closest('[data-crisp-recovery-subsection] > summary')){event.preventDefault();globalThis.location.hash=recoveryActive()?'#crisp':'#crisp/recovery';return;}
  const control=event.target.closest('button');if(!control||control.disabled)return;
  const action=control.dataset.crispAction;
  if(action==='open-mediation'){
    if(globalThis.location.hash!=='#crisp/mediation')globalThis.location.hash='#crisp/mediation';
    else void activate();
    return;
  }
  if(action==='open-run'||(action==='toggle-navigation'&&control.dataset.group==='runner')){
    if(globalThis.location.hash!=='#crisp/run')globalThis.location.hash='#crisp/run';
    else void activate();
    return;
  }
  if(action==='close-run'){globalThis.location.hash='#crisp';return;}
  const composedRoot=action==='composed-root'||(action==='toggle-navigation'&&control.dataset.group==='composed');
  const composedComponent=['component','stage'].includes(action)&&control.closest?.('#crisp-navigation-composed');
  if(source.composedClient&&(composedRoot||composedComponent)){
    selectWorkspaceClient(source.composedClient);
    if(runActive())globalThis.history.pushState(null,'','#crisp');
    workspace.navigationExpanded.composed=true;
    try{
      const config=workspace.config??await source.composedClient.call('config');
      if(workspace.client!==source.composedClient||runActive())return;
      workspace.config=config;
      if(composedRoot)await workspace.navigateScope('all','all');
      else workspace.click(control);
    }catch(error){workspace.fail(error);}
    return;
  }
  if(action==='pipelines-root'||action==='pipeline-folder'||(action==='toggle-navigation'&&control.dataset.group==='pipelines')){
    selectWorkspaceClient(source.client);
    const selected=workspace.client;
    try{
      const config=workspace.config??await selected.call('config');
      if(workspace.client!==selected)return;
      workspace.config=config;
    }catch(error){workspace.fail(error);return;}
  }
  if(runActive()&&(['pipelines-root','pipeline-folder','pipeline-add','pipeline-add-cancel','composed-root','component','stage','pipeline-artifacts'].includes(action)||(action==='toggle-navigation'&&['composed','pipelines'].includes(control.dataset.group)&&!workspace.navigationExpanded[control.dataset.group]))){
    const route=globalThis.location.hash;
    try{workspace.config??=await source.client.call('config');}catch(error){workspace.fail(error);return;}
    if(globalThis.location.hash!==route)return;
    globalThis.history.pushState(null,'','#crisp');
  }
  (control.dataset.recoveryAction?recovery:workspace).click(control);
});
root.addEventListener('keydown',event=>{if(recoveryActive()&&event.key==='Enter'&&event.target?.dataset?.recoveryField==='query'){event.preventDefault();recovery.apply();}});
let pipelineOpening=null,runOpening=null,runLoaded=false,activation=0;
const openPipelines=async()=>{
  if(source.id!=='git')return workspace.open();
  try{workspace.config??=await source.client.call('config');await workspace.navigatePipelines();}
  catch(error){workspace.fail(error);}
};
const activate=async()=>{
  const generation=++activation;
  workspace.mediationView=mediationActive();
  if(workspace.mediationView){
    selectWorkspaceClient(source.client);workspace.runView=true;workspace.runOpen=true;
    workspace.pauseRunHistory();workspace.pauseTAEMonitor();
    await loadRunTable();
    if(generation!==activation||!mediationActive())return;
    await workspace.openMediation();
    if(generation===activation&&mediationActive())draw();
    return;
  }
  const composedRoute=composedDatalakeRoute(globalThis.location.hash);
  if(composedRoute&&source.composedClient){
    restoringComposed=true;
    try{
      selectWorkspaceClient(source.composedClient);
      workspace.config??=await source.composedClient.call('config');
      if(generation!==activation)return;
      workspace.navigationExpanded.composed=true;
      workspace.sortBy=composedRoute.sortBy;workspace.sortOrder=composedRoute.sortOrder;
      await workspace.navigateScope(composedRoute.component,composedRoute.stage,composedRoute.folder);
      if(generation!==activation)return;
      if(composedRoute.page>1)await workspace.refresh({cursor:composedRoute.cursor,pageNumber:composedRoute.page});
      if(generation!==activation)return;
      if(composedRoute.item)await workspace.inspect(composedRoute.item);
    }catch(error){if(generation===activation)workspace.fail(error);}
    finally{if(generation===activation){restoringComposed=false;draw();}}
    return;
  }
  restoringComposed=false;
  if(!runActive()&&!recoveryActive()&&workspace.client===source.composedClient){
    selectWorkspaceClient(source.client);pipelineOpening=openPipelines();
  }
  if(runActive()&&globalThis.location.origin==='http://127.0.0.1:8785'){
    const target=new URL(globalThis.location.href);
    target.port='8791';
    target.searchParams.set('pipelineSource','git');
    globalThis.location.replace(target.href);
    return;
  }
  workspace.workflowView.navigate(globalThis.location.hash);
  if(runActive())selectWorkspaceClient(source.client);
  if(!runActive()){workspace.runView=false;workspace.runOpen=false;workspace.pauseRunHistory();}
  else{workspace.runView=true;workspace.runOpen=true;workspace.navigationExpanded.runner=true;}
  if(workspace.taeMonitor){
    if(runActive()&&workspace.workflowView.route.number){
      workspace.runHistoryPipeline=String(workspace.workflowView.route.number);
    }
    if(runActive()&&workspace.runHistoryPipeline!=='all'){
      if(workspace.taeMonitor.pipeline!==`Pipeline_${workspace.runHistoryPipeline}`||!workspace.taeMonitor.snapshot)void workspace.taeMonitor.refresh(workspace.runHistoryPipeline);
    }else workspace.pauseTAEMonitor();
  }
  if(runActive())void loadRunTable();
  draw();
  if(recoveryActive()){if(recovery.status==='idle')void recovery.open();}
  if(!runActive()){pipelineOpening??=workspace.status==='idle'?openPipelines():Promise.resolve();await pipelineOpening;if(generation===activation&&!runActive())void workspace.syncRunMonitoring();return;}
  if(!runLoaded){
    runOpening??=workspace.openWorkflowShell().finally(()=>{runLoaded=workspace.runCatalogState==='ready';runOpening=null;});
    await runOpening;
    if(generation!==activation||!runActive())return;
  }
  if(generation!==activation||!runActive())return;
  void workspace.syncRunMonitoring();
  await workspace.openWorkflowDetail();
  if(generation!==activation||!runActive())return;
  const query=new URLSearchParams(search),route=workflowRoute(globalThis.location.hash);
  if(String(route?.number)===query.get('fairnessPipeline')){
    await workspace.monitorFairnessJob(query.get('fairnessJob'),String(route.number));
    if(generation!==activation||!runActive())return;
  }
  draw();
  focusWorkflowStage();
};
globalThis.addEventListener('hashchange',activate);
activate();
