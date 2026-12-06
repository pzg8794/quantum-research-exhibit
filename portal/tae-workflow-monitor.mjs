import {executionLogHierarchyHTML,pipelineExecutionLogHTML,patchExecutionMonitor,validExecutionLogHistory} from './pipeline-run-object.mjs';
import {ensureMonitorPipeline} from './tae-pipeline-selection.mjs?v=self-service-selection';

const states=new Set(['none','stopped','running','resume','done']);
const allocatorOrder=['Default','Random','Dynamic','ThompsonSampling'];
const threatOrder=['none','stochastic','markov','adaptive','onlineadaptive'];
const modelOrder=['Oracle','GNeuralUCB','EXPNeuralUCB','CPursuitNeuralUCB','iCPursuitNeuralUCB'];
export const LIVE_STATUS_INTERVAL=10000;
export function cardStatusPath(pipeline,allocator,cohort,threat,...suffix){
  const pointer=['document','allocators',allocator,'cohorts',cohort,...(threat?['threats',threat]:[]),...suffix];
  return `/api/tae-workflow?pipeline=${pipelineKey(pipeline)}#/${pointer.map(value=>encodeURIComponent(String(value).replace(/~/g,'~0').replace(/\//g,'~1'))).join('/')}`;
}
export const COHORT_STATUS_PATH=(pipeline,cohort)=>allocatorOrder.map(allocator=>cardStatusPath(pipeline,allocator,cohort));
export const ALLOCATOR_STATUS_PATH=(pipeline,allocator,cohort)=>cardStatusPath(pipeline,allocator,cohort);
export const THREAT_STATUS_PATH=(pipeline,allocator,cohort,threat)=>cardStatusPath(pipeline,allocator,cohort,threat);
export const MODEL_STATUS_PATH=(pipeline,allocator,cohort,threat,model,positions)=>positions.map(position=>cardStatusPath(pipeline,allocator,cohort,threat,'experiments',position,'models',model));
export const MODE_STATUS_PATH=MODEL_STATUS_PATH;
export function readStatusPath(document,path){
  const url=new URL(path,'http://localhost');
  if(url.origin!=='http://localhost'||url.pathname!=='/api/tae-workflow'||url.searchParams.get('pipeline')!==pipelineKey(document.pipeline))throw new Error('Card status source differs');
  return url.hash.slice(2).split('/').map(part=>decodeURIComponent(part).replace(/~1/g,'/').replace(/~0/g,'~')).reduce((value,key)=>value&&Object.hasOwn(value,key)?value[key]:undefined,{document});
}
export function activeStatusPaths(document,runtime){
  const active=[];
  if(runtime){
    if(runtime.pipeline!==document.pipeline)throw new Error('Runtime selection pipeline differs');
    if(runtime.state!=='running')return active;
    const collection=normalizeWorkflow(document).allocators[runtime.allocator]?.cohorts[runtime.cohort];
    if(!collection)throw new Error('Runtime cohort status is unavailable');
    const threats=Object.entries(collection.threats).filter(([,attack])=>Object.values(attack.experiments).some(experiment=>experiment.state==='running'));
    for(const [threat,attack] of threats.length?threats:[[null,null]]){
      const modelPaths=attack?Object.fromEntries((collection.settings?.models??modelOrder).map(model=>[model,MODEL_STATUS_PATH(document.pipeline,runtime.allocator,runtime.cohort,threat,model,Object.keys(attack.experiments))])):{};
      active.push({pipeline:document.pipeline,allocator:runtime.allocator,cohort:runtime.cohort,threat,
        COHORT_STATUS_PATH:COHORT_STATUS_PATH(document.pipeline,runtime.cohort),
        ALLOCATOR_STATUS_PATH:ALLOCATOR_STATUS_PATH(document.pipeline,runtime.allocator,runtime.cohort),
        THREAT_STATUS_PATH:threat?THREAT_STATUS_PATH(document.pipeline,runtime.allocator,runtime.cohort,threat):null,
        MODEL_STATUS_PATH:modelPaths,MODE_STATUS_PATH:modelPaths});
    }
    return active;
  }
  for(const [allocator,allocation] of entries(normalizeWorkflow(document).allocators)){
    for(const [cohort,collection] of entries(allocation.cohorts)){
      for(const [threat,attack] of entries(collection.threats)){
        const positions=Object.keys(attack.experiments);
        if(!Object.values(attack.experiments).some(experiment=>experiment.state==='running'))continue;
        const modelNames=collection.settings?.models??modelOrder;
        const modelPaths=Object.fromEntries(modelNames.map(model=>[model,MODEL_STATUS_PATH(document.pipeline,allocator,cohort,threat,model,positions)]));
        active.push({pipeline:document.pipeline,allocator,cohort,threat,
          COHORT_STATUS_PATH:COHORT_STATUS_PATH(document.pipeline,cohort),
          ALLOCATOR_STATUS_PATH:ALLOCATOR_STATUS_PATH(document.pipeline,allocator,cohort),
          THREAT_STATUS_PATH:THREAT_STATUS_PATH(document.pipeline,allocator,cohort,threat),
          MODEL_STATUS_PATH:modelPaths,MODE_STATUS_PATH:modelPaths});
      }
    }
  }
  return active;
}
const escapeHTML=value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const entries=value=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid workflow dictionary');
  return Object.entries(value);
};
const orderedEntries=(value,order)=>{
  const rows=entries(value);
  return [...order.flatMap(key=>rows.filter(([name])=>name===key)),...rows.filter(([name])=>!order.includes(name))];
};

export function pipelineKey(value){
  const match=/^(?:Pipeline_)?([1-9][0-9]*)$/.exec(String(value).trim());
  if(!match)throw new Error('Enter a positive pipeline number.');
  return `Pipeline_${match[1]}`;
}

export function summarize(children){
  const current=children.reduce((total,child)=>total+child.current,0);
  const expected=children.reduce((total,child)=>total+child.expected,0);
  const state=expected&&current===expected?'done':children.some(child=>child.state==='running')?'running':children.some(child=>child.state==='stopped')?'stopped':current||children.some(child=>child.state==='resume')?'resume':'none';
  return {state,current,expected};
}

const childStatus=children=>summarize(children.map(child=>({state:child.state,current:Number(child.state==='done'),expected:1})));

export function normalizeWorkflow(document){
  if(document.allocators!==undefined){entries(document.allocators);return document;}
  const allocators=new Map();
  for(const [cohort,collection] of entries(document.cohorts)){
    for(const [allocator,allocation] of entries(collection.allocators)){
      const cohorts=allocators.get(allocator)||new Map();
      cohorts.set(cohort,{...allocation,threats:allocation.threats});
      allocators.set(allocator,cohorts);
    }
  }
  return {...document,allocators:Object.fromEntries([...allocators].map(([name,cohorts])=>[name,{cohorts:Object.fromEntries(cohorts)}]))};
}

export function workflowNodes(document,{runtimeState,runtime,cohortReport,pipelineStatus,useIndexedExperiments=false,preferObservedThreat=false,checkpointProjection=false}={}){
  document=normalizeWorkflow(document);
  const displayedState=state=>state==='running'?(runtimeState==='stale'?'none':runtimeState==='stopped'?'stopped':state):state;
  return orderedEntries(normalizeWorkflow(document).allocators,['Default','Random','Dynamic','ThompsonSampling']).map(([allocator,allocation])=>{
    const cohorts=entries(allocation.cohorts).map(([cohort])=>{
      const collection=readStatusPath(document,ALLOCATOR_STATUS_PATH(document.pipeline,allocator,cohort));
      const executing=runtime?.pipeline===document.pipeline&&runtime.state==='running'
        &&runtime.allocator===allocator&&runtime.cohort===cohort&&runtime.phase!=='cohort-done'&&!['stopped','done','stale'].includes(runtimeState);
      const saved=pipelineStatus?.allocators?.[allocator]?.cohorts?.[cohort];
      const experimentCounts=checkpointProjection?Object.fromEntries(Object.entries(collection.threats).map(([threat,attack])=>{
        const runs=Object.values(attack.experiments);
        return [threat,{current:runs.filter(run=>run.state==='done').length,expected:runs.length}];
      })):useIndexedExperiments?saved?.experiments:undefined;
      const threatKeys={...experimentCounts,...collection.threats};
      const orderedThreats=orderedEntries(threatKeys,threatOrder);
      const latestIndexedThreat=[...orderedThreats].reverse().find(([threat])=>experimentCounts?.[threat]?.current>0)?.[0];
      const latestCount=experimentCounts?.[latestIndexedThreat];
      const inferredThreat=latestCount?.current<latestCount?.expected?latestIndexedThreat:null;
      const observedThreat=preferObservedThreat?orderedThreats.find(([,attack])=>Object.values(attack?.experiments??{}).some(experiment=>experiment.state==='running'))?.[0]:null;
      const activeThreat=executing?(observedThreat??/^(?:resume|experiments):(.+)$/.exec(runtime.phase)?.[1]??saved?.activeThreat??inferredThreat):null;
      const threats=orderedThreats.map(([threat])=>{
        const attack=readStatusPath(document,THREAT_STATUS_PATH(document.pipeline,allocator,cohort,threat));
        const models=new Map(),positions=[];
        const roster=collection.settings?.models??allocation.settings?.models??modelOrder;
        for(const [,experiment] of entries(attack?.experiments??{})){
          if(!states.has(experiment.state))throw new Error('Unknown experiment status');
          positions.push({state:displayedState(experiment.state),current:Number(experiment.state==='done'),expected:1});
          for(const [name,model] of entries(experiment.models)){
            if(!states.has(model.state))throw new Error('Unknown model status');
            const positions=models.get(name)||[];
            positions.push({state:displayedState(model.state),current:Number(model.state==='done'),expected:1});
            models.set(name,positions);
          }
        }
        const names=[...new Set([...roster,...models.keys()])];
        const children=names.map(label=>{
          const observed=MODEL_STATUS_PATH(document.pipeline,allocator,cohort,threat,label,Object.keys(attack?.experiments??{})).map(path=>readStatusPath(document,path));
          const summary=summarize(observed.map(model=>({state:model?displayedState(model.state):'unobserved',current:Number(model?.state==='done'),expected:1})));
          const state=observed.length&&observed.some(Boolean)?summary.state:'unobserved';
          return {label,kind:'Model',children:[],positions:Object.keys(attack?.experiments??{}),state,current:Number(state==='done'),expected:1};
        });
        const summary=summarize(positions),state=positions.length?summary.state:'unobserved';
        const count=experimentCounts?.[threat];
        const indexedState=count?.expected>0&&count.current===count.expected?'done':count?.current>0?'resume':state;
        const threatState=indexedState!=='done'&&activeThreat===threat?'running':indexedState;
        return {label:threat,kind:'Threat',children,state:threatState,
          ...(checkpointProjection&&count?.current>0&&count.current<count.expected?{savedRuns:count}:{}),
          current:Number(threatState==='done'),expected:1};
      });
      const summary=childStatus(threats);
      const observed=cohortReport?.[allocator]?.cohorts?.[cohort];
      const reported=executing?'running':observed==='running'?observed:saved?.status??observed;
      return {label:cohort,kind:'Cohort',children:threats,...summary,...(saved?.progress?{...saved.progress,progress:saved.progress}:{}),
        state:summary.state==='done'||reported==='running'&&runtimeState==='stale'?summary.state:
          ['running','done','stopped'].includes(reported)?reported:summary.state};
    });
    return {label:allocator,kind:'Allocator',children:cohorts,...childStatus(cohorts)};
  });
}

export function executionLogProjection(nodes){
  const setGroups={};
  const nativeState=state=>state==='done'?'completed':state==='none'?'not-run':state;
  for(const allocator of nodes){
    for(const cohort of allocator.children){
      const match=/^S(1|1\.5|2)(T|Tb)$/.exec(cohort.label);
      if(!match)continue;
      const observedThreats=cohort.children.filter(threat=>threat.state!=='unobserved');
      if(!observedThreats.length&&!cohort.progress)continue;
      const attacks=Object.fromEntries(observedThreats.map(threat=>[threat.label,{state:nativeState(threat.state),current:threat.current,expected:threat.expected,models:threat.children}]));
      const current=cohort.children.filter(threat=>threat.state==='done').length;
      const expected=5;
      const observed=childStatus(observedThreats);
      const state=cohort.state==='running'?'running':cohort.progress?nativeState(cohort.state):
        current===expected?'completed':observed.state==='done'?'resume':nativeState(observed.state);
      const group=setGroups[cohort.label]??={allocators:{}};
      group.allocators[allocator.label]={setId:`${allocator.label}:${match[2]}:${match[1]}`,state,current,expected,attacks};
    }
  }
  for(const group of Object.values(setGroups)){
    const rows=Object.values(group.allocators);
    const summary=summarize(rows.map(row=>({...row,state:row.state==='completed'?'done':row.state==='not-run'?'none':row.state})));
    Object.assign(group,summary,{state:nativeState(summary.state)});
  }
  return {setGroups};
}

export function renderHierarchy(nodes,openKeys=new Set(),{stale=false,pipeline='Pipeline_157'}={}){
  const summary=children=>{
    const current=children.filter(child=>child.current===child.expected&&child.expected>0).length,expected=children.length;
    const observed=children.filter(child=>child.state!=='unobserved');
    const state=!observed.length?'unobserved':observed.some(child=>child.state==='running')?'running':current===expected?'done':observed.some(child=>child.state==='stopped')?'stopped':current||observed.some(child=>child.state==='resume')?'resume':observed.length<expected?'unobserved':'none';
    return {state,current,expected};
  };
  const color=state=>state==='unobserved'?'#f1f5f9':state==='done'?'#dcfce7':['none','stopped'].includes(state)?'#fee2e2':'#fef3c7';
  const label=state=>({done:'Done',none:'Not run',running:'Running',resume:'Resume',stopped:'Stopped',unobserved:'—'}[state]);
  const badge=row=>`<span data-status-state="${row.state}" style="background:${color(row.state)};color:${['none','stopped'].includes(row.state)?'#991b1b':row.state==='done'?'#166534':row.state==='unobserved'?'#64748b':'#854d0e'};padding:.2rem .4rem;border-radius:.25rem">${row.current} / ${row.expected} · ${label(row.state)}</span>`;
  const disclosure=(key,title,body,style='',paths=[])=>`<details${style?` style="${style}"`:''} data-status-path="${escapeHTML(JSON.stringify(paths))}" data-disclosure="${escapeHTML(key)}"${openKeys.has(key)?' open':''}><summary>${title}</summary>${body}</details>`;
  const names=[...new Set([...allocatorOrder,...nodes.map(node=>node.label)])];
  return `<div aria-label="SET allocator attack logs">${stale?'<p role="status">Status observation is stale; verified completions remain shown. Running status is not confirmed.</p>':''}${['T','Tb'].map(replay=>`<div aria-label="${replay} sets" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.75rem;margin-bottom:.75rem">${['1','1.5','2'].map(scale=>{
    const key=`S${scale}${replay}`;
    const allocators=names.map(name=>{
      const found=nodes.find(node=>node.label===name)?.children.find(node=>node.label===key);
      const attacks=[...new Set([...threatOrder,...(found?.children.map(node=>node.label)??[])])].map(threat=>{
        const observed=found?.children.find(node=>node.label===threat);
        const models=observed?.children?.length?observed.children:modelOrder.map(label=>({label,state:'unobserved',current:0,expected:1}));
        return {label:threat,state:observed?.state??'unobserved',current:observed?.current??0,expected:observed?.expected??1,savedRuns:observed?.savedRuns,models};
      });
      const threatSummary=summary(attacks.map(attack=>({...attack,current:Number(attack.state==='done'),expected:1})));
      return {label:name,...threatSummary,
        ...(found?.progress||found?.state==='running'?{state:found.state}:{}),
        attacks};
    });
    const group=summary(allocators);
    const current=allocators.reduce((total,row)=>total+row.current,0),expected=allocators.reduce((total,row)=>total+row.expected,0);
    const body=allocators.map(allocator=>{
      const setId=`${allocator.label}:${replay}:${scale}`;
      const attacks=allocator.attacks.map(attack=>{
        const sourcePath=THREAT_STATUS_PATH(pipeline,allocator.label,key,attack.label);
        const modelStage=summary(attack.models);
        const modelBody=attack.models.map(model=>disclosure(`execution-log-model:${setId}:${attack.label}:${model.label}`,`${escapeHTML(model.label)} · ${badge(model)}`,'','',MODEL_STATUS_PATH(pipeline,allocator.label,key,attack.label,model.label,model.positions??[]))).join('');
        const savedRuns=attack.savedRuns?` · ${attack.savedRuns.current}/${attack.savedRuns.expected} runs saved`:'';
        return disclosure(`execution-log-threat:${setId}:${attack.label}`,`${escapeHTML(attack.label==='none'?'No threat':attack.label)} · ${badge(attack)}${savedRuns}`,`<div style="padding-left:1rem">${disclosure(`execution-log-models:${setId}:${attack.label}`,`Models · ${badge(modelStage)}`,modelBody,'',[sourcePath])}<button data-crisp-action="execution-log-attack" data-log-set="${escapeHTML(setId)}" data-log-attack="${escapeHTML(attack.label)}">Open log</button></div>`,'',[sourcePath]);
      }).join('');
      return disclosure(`execution-log-allocator:${setId}`,`${escapeHTML(allocator.label)} · ${badge(allocator)}`,`<div style="padding-left:1rem">${attacks}</div>`,'',[ALLOCATOR_STATUS_PATH(pipeline,allocator.label,key)]);
    }).join('');
    return disclosure(`execution-log-group:${key}`,`${key} · ${badge({...group,current,expected})}`,`<div style="padding-left:1rem">${body}</div>`,`min-width:0;border:1px solid #d9e3f3;border-radius:.5rem;padding:.75rem;background:${color(group.state)};align-self:start`,COHORT_STATUS_PATH(pipeline,key));
  }).join('')}</div>`).join('')}</div>`;
}

export function nativeLogHTML(snapshot,{stale=false,follow=true,browsing=false}={}){
  const pipeline=snapshot?.document?.pipeline??'Pipeline_157';
  const job={id:pipeline,pipelineNumber:Number(pipeline.replace('Pipeline_','')),state:snapshot?.runtimeState??'Status unavailable',live:false,notice:'Workflow metadata identity; not a scientific execution receipt'};
  const log=snapshot?.log??{state:'unavailable',text:''};
  return pipelineExecutionLogHTML(job,{...log,setGroups:{}},{stale,follow,browsing});
}

export class TAEWorkflowMonitor{
  constructor({fetch:fetcher=(...args)=>globalThis.fetch(...args),onChange=()=>{},schedule=(...args)=>globalThis.setTimeout(...args),cancel=(...args)=>globalThis.clearTimeout(...args)}={}){
    this.fetcher=fetcher;this.onChange=onChange;this.schedule=schedule;this.cancel=cancel;
    this.pipeline='';this.snapshot=null;this.etag=null;this.stale=false;this.error='';this.epoch=0;this.timer=null;this.controller=null;this.disposed=false;this.logSetId=null;this.logOffset=null;this.liveSession=false;this.runtimeSelection=null;
    this.executionSelections=new Map();this.execution=null;
  }
  clearTimer(){if(this.timer!==null)this.cancel(this.timer);this.timer=null;}
  async refresh(value=this.pipeline,{explicit=false,logSetId,logOffset,execution}={}){
    if(this.disposed)return;
    const pipeline=pipelineKey(value);
    if(execution!==undefined){
      if(execution!==null&&!/^[A-Za-z0-9_-]{1,120}$/.test(execution))throw new Error('Invalid registered execution');
      this.executionSelections.set(pipeline,execution);
    }
    const selectedExecution=this.executionSelections.get(pipeline)??null;
    const changed=pipeline!==this.pipeline||selectedExecution!==this.execution;
    this.clearTimer();this.controller?.abort();
    const epoch=++this.epoch;
    this.pipeline=pipeline;
    this.execution=selectedExecution;
    if(changed){this.snapshot=null;this.etag=null;this.error='';this.stale=false;this.logSetId=null;this.logOffset=null;this.liveSession=false;this.runtimeSelection=null;this.onChange(this,{render:true,logRender:true});}
    if(logSetId!==undefined||logOffset!==undefined){
      if(logSetId!==null&&logSetId!==undefined&&!/^[^:]+:(T|Tb):(1|1\.5|2)$/.test(logSetId))throw new Error('Invalid log set');
      if(logOffset!==null&&logOffset!==undefined&&!/^\d{1,16}$/.test(String(logOffset)))throw new Error('Invalid log offset');
      if(logSetId!==undefined)this.logSetId=logSetId;
      this.logOffset=logOffset??null;this.etag=null;
    }
    this.controller=new AbortController();
    try{
      const headers=this.etag?{'If-None-Match':this.etag}:{};
      const response=await this.fetcher(`/api/tae-workflow?pipeline=${encodeURIComponent(pipeline)}${selectedExecution?`&execution=${encodeURIComponent(selectedExecution)}`:''}${explicit?'&refresh=1':''}${this.logSetId?`&logSetId=${encodeURIComponent(this.logSetId)}`:''}${this.logOffset!==null?`&logOffset=${encodeURIComponent(this.logOffset)}`:''}`,{headers,signal:this.controller.signal,cache:'no-store'});
      if(epoch!==this.epoch||this.disposed)return;
      let render=false,logRender=false;
      if(response.status===304){if(!this.snapshot)throw new Error('No retained snapshot for conditional response');}
      else{
        if(!response.ok)throw new Error(`Metadata request failed (${response.status})`);
        const incoming=await response.json();
        if(epoch!==this.epoch||this.disposed)return;
        if(!['live','local','git','drive-backup'].includes(incoming.source)||typeof incoming.revision!=='string'||!incoming.revision||incoming.document?.pipeline!==pipeline)throw new Error('Workflow identity/source differs');
        if(selectedExecution&&incoming.document.executionBinding?.executionId!==selectedExecution)throw new Error('Workflow execution differs');
        workflowNodes(incoming.document);
        if(['stopped','done'].includes(incoming.runtimeState))this.liveSession=false;
        else if(incoming.source==='live')this.liveSession=true;
        else if(incoming.runtime)this.liveSession=false;
        if(incoming.runtime&&incoming.source==='live'){
          const selected=this.runtimeSelection;
          const selectedNode=selected?workflowNodes(incoming.document).find(node=>node.label===selected.allocator)?.children.find(node=>node.label===selected.cohort):null;
          const allocatorDone=selectedNode?.state==='done';
          if(!selected||allocatorDone||['stopped','done'].includes(incoming.runtime.state))this.runtimeSelection={...incoming.runtime};
        }
        incoming.activePaths=incoming.source==='live'&&!['stopped','done'].includes(incoming.runtimeState)?activeStatusPaths(incoming.document,this.runtimeSelection??incoming.runtime):[];
        render=!this.snapshot||incoming.revision!==this.snapshot.revision||incoming.runtimeState!==this.snapshot.runtimeState||JSON.stringify(incoming.runtime)!==JSON.stringify(this.snapshot.runtime);
        logRender=!this.snapshot||incoming.logRevision!==this.snapshot.logRevision||incoming.source!==this.snapshot.source||render||incoming.log?.state!==this.snapshot.log?.state;
        this.snapshot=render?incoming:{...this.snapshot,source:incoming.source,log:incoming.log,logRevision:incoming.logRevision};
        this.etag=response.headers.get('ETag');
      }
      this.stale=false;this.error='';this.onChange(this,{render,logRender,...(explicit&&changed?{selectionChanged:true}:{})});
    }catch(error){
      if(epoch!==this.epoch||this.disposed)return;
      this.stale=Boolean(this.snapshot);this.error=error.message||'Metadata unavailable';this.onChange(this,{render:false,...(explicit&&changed?{selectionChanged:true}:{})});
    }finally{
      if(epoch===this.epoch&&!this.disposed&&this.liveSession)this.timer=this.schedule(()=>this.refresh(),LIVE_STATUS_INTERVAL);
    }
  }
  dispose(){this.disposed=true;++this.epoch;this.clearTimer();this.controller?.abort();}
}

export function mountWorkflowMonitor(document){
  const form=document.querySelector('#tae-controls'),input=document.querySelector('#tae-pipeline');
  const hierarchy=document.querySelector('#tae-hierarchy'),notice=document.querySelector('#tae-notice');
  const logPane=document.querySelector('#tae-log');
  const view=document.defaultView;
  let shownPipeline='',follow=true;
  const showLog=state=>{
    if(!logPane)return;
    const next=document.createElement('div');
    next.innerHTML=nativeLogHTML(state.snapshot,{stale:state.stale,follow,browsing:state.logOffset!==null});
    next.querySelector('[aria-label="SET allocator attack logs"]')?.remove();
    if(logPane.firstElementChild&&next.firstElementChild)patchExecutionMonitor(logPane.firstElementChild,next.firstElementChild);
    else logPane.replaceChildren(...next.childNodes);
  };
  const monitor=new TAEWorkflowMonitor({onChange:(state,{render,logRender})=>{
    if(render){
      const same=shownPipeline===state.pipeline;
      const openKeys=new Set(same?[...hierarchy.querySelectorAll('details[open]')].map(node=>node.dataset.disclosure):[]);
      const scroll=view.scrollY;
      hierarchy.innerHTML=renderHierarchy(state.snapshot?workflowNodes(state.snapshot.document,{runtimeState:state.snapshot.runtimeState,runtime:state.snapshot.runtime,cohortReport:state.snapshot.cohortReport}):[],openKeys,{stale:state.stale,pipeline:state.pipeline});
      shownPipeline=state.pipeline;
      if(same)view.scrollTo({top:scroll,behavior:'instant'});
    }
    if(logRender)showLog(state);
    const text=state.error?`${state.error}. ${state.snapshot?'Last known status retained (stale); not a live-running claim.':'No status observed.'}`:state.snapshot?`${state.pipeline} · ${state.snapshot.source==='live'?'Matched local process metadata · not a training claim':state.snapshot.source==='local'?'Last-known local metadata · pending publication':'Git snapshot · upstream cached'}${state.snapshot.runtimeState==='stopped'?' · Runtime stopped':''}${state.snapshot.activePaths?.length?` · Active paths: ${state.snapshot.activePaths.map(path=>`${path.allocator} / ${path.cohort} / ${path.threat}`).join(', ')}`:''} · Revision ${state.snapshot.revision}`:'Loading metadata…';
    const fullText=text+(state.snapshot?.document?.importState==='legacy-evidence-preserved-not-imported'?' · Legacy detail statuses are not imported yet; recorded completion is retained in the pipeline table.':'');
    const missing=state.snapshot?.missingCheckpointIndexEntries??[];
    const reported=fullText+(missing.length?` · ${missing.length} completed positions lack pinned Git checkpoint entries: ${missing.join(', ')}`:'');
    if(notice.textContent!==reported)notice.textContent=reported;
  }});
  hierarchy.addEventListener?.('click',event=>{
    const button=event.target.closest('[data-crisp-action="execution-log-attack"]');
    if(!button||!monitor.snapshot)return;
    const match=/^([^:]+):(T|Tb):(1|1\.5|2)$/.exec(button.dataset.logSet);
    if(!match)return;
    monitor.refresh(undefined,{logSetId:button.dataset.logSet,logOffset:null}).catch(error=>{notice.textContent=error.message;});
  });
  logPane?.addEventListener('click',event=>{
    const button=event.target.closest('[data-crisp-action]');if(!button||button.disabled)return;
    if(button.dataset.crispAction==='execution-log-latest'){
      monitor.refresh(undefined,{logSetId:null,logOffset:null}).catch(error=>{notice.textContent=error.message;});return;
    }
    const history=monitor.snapshot?.log?.history;
    if(button.dataset.crispAction!=='execution-log-page'||!validExecutionLogHistory(history))return;
    const cursor=history[button.dataset.logDirection],setId=monitor.snapshot.log.setId??monitor.logSetId;
    if(!['firstCursor','previousCursor','nextCursor'].includes(button.dataset.logDirection)||!cursor||!setId)return;
    monitor.refresh(undefined,{logSetId:setId,logOffset:cursor}).catch(error=>{notice.textContent=error.message;});
  });
  logPane?.addEventListener('change',event=>{if(event.target.matches('[data-crisp-field="execution-log-follow"]')){follow=event.target.checked;showLog(monitor);}});
  form.addEventListener('submit',event=>{event.preventDefault();try{monitor.refresh(input.value,{explicit:true}).catch(error=>{notice.textContent=error.message;});}catch(error){notice.textContent=error.message;}});
  input.addEventListener?.('change',()=>{
    if(!input.value||monitor.pipeline===pipelineKey(input.value))return;
    monitor.refresh(input.value).catch(error=>{notice.textContent=error.message;});
  });
  const choose=number=>{
    const value=ensureMonitorPipeline(document,number);
    if(!value)return;
    input.value=value;
    const hash=`#crisp/run/${value}`;
    if(view.location.hash!==hash)view.location.hash=hash;
    if(monitor.pipeline!==`Pipeline_${value}`)void monitor.refresh(value);
  };
  const chooseRoute=()=>{
    const match=/^#crisp\/run\/([1-9][0-9]{0,8})(?:\/|$)/.exec(view.location?.hash??'');
    if(match)choose(match[1]);
  };
  document.querySelector('#tae-open-pipeline')?.addEventListener('submit',event=>{
    event.preventDefault();
    choose(document.querySelector('#tae-pipeline-number').value.trim());
  });
  view.addEventListener('hashchange',chooseRoute);
  view.addEventListener('pagehide',event=>{if(!event.persisted)monitor.dispose();});
  view.addEventListener('pageshow',event=>{if(event.persisted)monitor.refresh();});
  chooseRoute();
  if(input.value&&!monitor.pipeline)monitor.refresh(input.value);
  return monitor;
}
