import {preparedVersionReferencesHTML} from './crisp-inventory-summary.mjs';
import {executionProgressEntries,executionProgressScope} from './pipeline-execution-tracker.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const flag=value=>value===true?'Y':value===false?'N':'Not recorded';

export function patchExecutionMonitor(current,next){
  if(current.nodeType!==next.nodeType||current.nodeName!==next.nodeName){current.replaceWith(next.cloneNode(true));return;}
  if(current.nodeType===3){if(current.nodeValue!==next.nodeValue)current.nodeValue=next.nodeValue;return;}
  if(current.nodeType!==1)return;
  const top=current.scrollTop,left=current.scrollLeft;
  const follow=current.dataset?.crispLogFollow==='true'&&current.scrollHeight-current.clientHeight-top<=4;
  for(const attribute of [...current.attributes])if(attribute.name!=='open'&&!next.hasAttribute(attribute.name))current.removeAttribute(attribute.name);
  for(const attribute of [...next.attributes])if(attribute.name!=='open'&&current.getAttribute(attribute.name)!==attribute.value)current.setAttribute(attribute.name,attribute.value);
  const key=node=>node.nodeType===1?(node.getAttribute('data-disclosure')??node.getAttribute('data-crisp-scroll-key')??node.getAttribute('data-crisp-node')??node.getAttribute('id')??(node.getAttribute('data-crisp-field')?`field:${node.getAttribute('data-crisp-field')}`:null)??node.getAttribute('aria-label')):null;
  const previous=[...current.childNodes],used=new Set();
  [...next.childNodes].forEach((child,index)=>{
    const identity=key(child),existing=previous.find(node=>!used.has(node)&&(identity?key(node)===identity:!key(node)&&node.nodeType===child.nodeType&&node.nodeName===child.nodeName));
    if(!existing){current.insertBefore(child.cloneNode(true),current.childNodes[index]??null);return;}
    used.add(existing);
    if(existing!==current.childNodes[index])current.insertBefore(existing,current.childNodes[index]??null);
    patchExecutionMonitor(existing,child);
  });
  for(const child of previous)if(!used.has(child))child.remove();
  current.scrollTop=follow?current.scrollHeight:top;current.scrollLeft=left;
}

export const executionLogTabKeys=['S1T','S1Tb','S1.5T','S1.5Tb','S2T','S2Tb'];
export function executionLogTabKey(setId){
  const match=/^[^:]+:(T|Tb):(1|1\.5|2)$/.exec(setId??'');
  return match?`S${match[2]}${match[1]}`:null;
}
export function executionLogHierarchyHTML(log,{busy=false,stale=false,executionState=null}={}){
  const captureHTML=item=>{
    const capture=item.logCapture;
    const reference=/^https:\/\/github\.com\/pzg8794\/pipeline_runner\/blob\/[a-f0-9]{40}\/logs\/([a-f0-9]{64})\.txt$/.exec(capture?.url??'');
    if(item.state!=='completed'||!capture||!reference||reference[1]!==capture.sha256||! /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(capture.sourceExecutionId??'')||!Number.isSafeInteger(capture.bytes)||capture.bytes<1||capture.bytes>262144||!Number.isFinite(Date.parse(capture.capturedAt)))return '';
    return `<details><summary><a href="${esc(capture.url)}" target="_blank" rel="noopener noreferrer">Open captured attack log</a></summary><p>Captured: ${esc(capture.capturedAt)} · Execution: ${esc(capture.sourceExecutionId)} · ${capture.bytes} bytes</p><p style="overflow-wrap:anywhere">SHA-256: ${esc(capture.sha256)}</p></details>`;
  };
  const label=state=>({'completed':'Done / ready','running':'Running','incomplete':'Resume','resume':'Resume','waiting':'Waiting','queued':'Waiting','not-run':'Not run','stopped':'Stopped','failed':'Stopped'}[state]??'Status unavailable');
  const priorOnly=row=>log.priorCoverage?.state==='verified-training-fairness-pending'&&log.priorCoverage.sets?.some(item=>item.setId===row.setId&&item.run===log.targetRuns&&item.trainingCompleted===row.current&&item.expectedAttacks===row.expected&&item.fairnessAdmission==='pending'&&item.ready===false);
  const presentation=(row,prior=false)=>{
    const stopped=['partial','failed','interrupted','cancelled','canceled','stopped'].includes(executionState);
    const state=stopped&&row.state==='running'?'stopped':row.state;
    const valid=Number.isSafeInteger(row.current)&&Number.isSafeInteger(row.expected)&&row.current>=0&&row.expected>0&&row.current<=row.expected;
    const trainingOnly=prior||priorOnly(row);
    const color=trainingOnly?'#fef3c7':state==='completed'&&valid&&row.current===row.expected?'#dcfce7':['not-run','stopped','failed'].includes(state)?'#fee2e2':'#fef3c7';
    return {color,text:`${valid?`${row.current} / ${row.expected} · `:''}${trainingOnly?'Training complete; fairness pending':label(state)}`};
  };
  const badge=(row,prior=false)=>{const status=presentation(row,prior);return `<span style="background:${status.color};padding:.2rem .4rem;border-radius:.25rem">${esc(status.text)}</span>`;};
  return `<div aria-label="SET allocator attack logs">${stale?'<p role="status">Status observation is stale; verified completions remain shown. Running status is not confirmed.</p>':''}${['T','Tb'].map(replay=>`<div aria-label="${replay} sets" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.75rem;margin-bottom:.75rem">${['1','1.5','2'].map(scale=>`S${scale}${replay}`).map(key=>{
    const group=log.setGroups[key];
    if(!group)return `<details style="min-width:0;border:1px solid #d9e3f3;border-radius:.5rem;padding:.75rem;background:#f1f5f9;align-self:start" data-disclosure="execution-log-group:${key}"><summary>${key} · Status unavailable</summary><p>No verified stage observation is available. This does not mean the set has not run.</p></details>`;
    return `<details style="min-width:0;border:1px solid #d9e3f3;border-radius:.5rem;padding:.75rem;background:${presentation(group).color};align-self:start" data-disclosure="execution-log-group:${key}"><summary>${key} · <span>${esc(presentation(group).text)}</span></summary><div style="padding-left:1rem">${Object.entries(group.allocators??{}).filter(([name,row])=>executionLogTabKey(row.setId)===key&&row.setId.startsWith(name+':')).map(([name,row])=>`<details data-disclosure="execution-log-allocator:${esc(row.setId)}"><summary>${esc(name)} · ${badge(row)}</summary><div style="padding-left:1rem">${Object.entries(row.attacks??{}).map(([attack,item])=>`<div><button data-crisp-action="execution-log-attack" data-log-set="${esc(row.setId)}" data-log-attack="${esc(attack)}" ${busy?'disabled':''}>${esc(attack==='none'?'No threat':attack)}</button> ${badge(item,priorOnly(row))}${captureHTML(item)}</div>`).join('')}</div></details>`).join('')}</div></details>`;
  }).join('')}</div>`).join('')}</div>`;
}
export function executionLogTabsHTML(log,{selected=null,busy=false,stale=false,executionState=null}={}){
  const verified=Object.values(log?.setGroups??{}).some(group=>Object.values(group.allocators??{}).some(row=>row.attacks));
  return executionLogHierarchyHTML({...log,setGroups:verified?log.setGroups:{}},{busy,stale,executionState});
}

export function validExecutionLogHistory(history){
  const cursor=value=>value===null||typeof value==='string'&&value.length>0&&value.length<=4096;
  return Boolean(history&&typeof history.pageId==='string'&&history.pageId.length>0&&history.pageId.length<=256
    &&['firstCursor','previousCursor','nextCursor'].every(key=>cursor(history[key]))
    &&Array.isArray(history.logs)&&history.logs.length<=24
    &&history.logs.every(row=>row&&typeof row.setId==='string'&&/^[A-Za-z0-9_.:-]{1,100}$/.test(row.setId)&&Number.isSafeInteger(row.targetRuns)&&row.targetRuns>0&&cursor(row.firstCursor))
    &&new Set(history.logs.map(row=>row.setId)).size===history.logs.length);
}

export function pipelineExecutionLogHTML(job,log,{follow=true,stale=false,browsing=false,pageBusy=false,pageError='',latest=null,selectedTab=null,navigationDisabled=false,hierarchyHTML=null}={}){
  if(!job)return `<section aria-label="Pipeline workflow status"><h3>Workflow status</h3><p>Waiting for a verified workflow observation; no execution status is inferred.</p>${executionLogHierarchyHTML({setGroups:{}})}</section>`;
  if(stale)job={...job,live:false};
  const currentStatus=job.live||job.remoteRunning&&!stale;
  const recovery=job.live===true&&job.state==='running'&&['storage-recovery','storage-retry','github-read-retry'].includes(job.phase);
  const githubRetry=job.live===true&&job.state==='running'&&job.phase==='github-read-retry';
  const testPhase=job.testOnly===true&&job.pipelineNumber===153?{
    validation:'Validation / preparation (no native training)',
    'waiting-native-worker':'Waiting for native worker',
    prepared:job.state==='complete'&&job.preparedComplete===true&&job.scientificComplete===true&&job.fairnessComplete===true&&job.persistenceStatus==='verified'
      ?'Done / ready (TEST window only; consumer analysis readiness is separate)'
      :'Stage preparation reported; successor readiness is separate',
  }[job.phase]:null;
  const statusLabel=githubRetry?'Waiting for GitHub (retry)':recovery?'Waiting for storage recovery':testPhase??job.state;
  const available=log?.state==='available'&&typeof log.text==='string'&&log.text.trim().length>0;
  const history=validExecutionLogHistory(log?.history)?log.history:null;
  const text=available?(history?log.text.slice(0,32768):log.text.slice(-32768).split('\n').slice(-200).join('\n')):'';
  const groups=latest?.setGroups??log?.setGroups??job.setGroups;
  const activeSet=job.testOnly===true&&job.pipelineNumber===153&&job.currentSet?`<p>${job.live?'Current':'Last reported'} active SET: ${esc(job.currentSet)}. Saved output SET is identified separately above.</p>`:'';
  const cards=hierarchyHTML??activeSet+(history||groups?executionLogTabsHTML({...log,setGroups:groups,priorCoverage:latest?.priorCoverage??log?.priorCoverage},{selected:selectedTab,busy:pageBusy||navigationDisabled,stale,executionState:job.live===true?job.state:'stopped'}):executionLogHierarchyHTML({setGroups:{}}));
  const controls=cards+(history?`<div class="crisp-actions">${[['firstCursor','Beginning'],['previousCursor','Earlier'],['nextCursor','Later']].map(([key,label])=>`<button data-crisp-action="execution-log-page" data-log-direction="${key}" ${navigationDisabled||pageBusy||!history[key]?'disabled':''}>${label}</button>`).join('')}<button data-crisp-action="execution-log-latest" ${navigationDisabled?'disabled':''}>Latest active output</button></div><p>${navigationDisabled?'Retained source output; saved navigation is paused.':browsing?'Reading a saved page; live status and latest output continue refreshing.':'Latest output; earlier saved pages are available.'}${browsing&&latest?.observedAt?` Latest observation: ${esc(latest.observedAt)}${latest.setId?` · SET ${esc(latest.setId)}`:''}.`:''}</p>`:log?'<p>Full saved history is not available from this backend yet.</p>':'');
  return `<section aria-label="Native execution log"><h3>${job.live&&!stale&&!recovery?'Live execution log':'Execution log'}</h3>${log?.selection==='latest-mapped'?'<p>Latest saved output from an admitted SET log; not confirmed as the active SET.</p>':''}<p role="status">${currentStatus?'Current':'Last recorded'} job status: ${esc(statusLabel)}${job.notice?` · ${esc(job.notice)}`:''}</p><p>Job ${esc(job.id)}${stale?' · Last-known output':log?.state?` · ${esc(log.state)}`:''}${log?.setId?` · SET ${esc(log.setId)}`:''}${log?.targetRuns?` · target runs ${esc(log.targetRuns)}`:''}${log?.observedAt?` · observed ${esc(log.observedAt)}`:''}</p><p>${history?'Read-only saved log pages (up to 32 KiB per page);':'Read-only bounded tail (32 KiB / 200 lines);'} printed progress is not completion evidence.${!history&&log?.truncated?' Earlier output omitted.':''}</p>${controls}${pageBusy?'<p role="status">Reading saved output…</p>':''}${pageError?`<p role="status">${esc(pageError)}</p>`:''}<label><input type="checkbox" data-crisp-field="execution-log-follow" ${follow?'checked':''} ${browsing?'disabled':''}> Follow latest output</label>${available?`<pre tabindex="0" aria-label="Native printed output" data-crisp-scroll-key="execution-log:${esc(job.id)}${browsing&&history?`:${esc(history.pageId)}`:''}" data-crisp-log-follow="${follow&&!browsing}" style="max-height:18rem;overflow:auto">${esc(text)}</pre>`:`<p>${log?.emptySelectedGroup?`No saved output for ${esc(log.emptySelectedGroup)}. Live output continues refreshing.`:log?'Native output is not available for this job yet.':'Reading runner output…'}</p>`}</section>`;
}

export class PipelineRunObject {
  constructor(document){
    if(document?.schema!=='crisp-pipeline-object/v1'||!Number.isSafeInteger(document.pipelineNumber)||document.pipelineNumber<=0||!Array.isArray(document.sources)||document.sources.length>2000||!document.summary||!document.record)throw new Error('Invalid pipeline detail object.');
    this.document=structuredClone(document);
  }
  get number(){return this.document.pipelineNumber;}
  get canPrepare(){return this.document.summary.flags?.complete===true&&this.document.summary.preparationComplete!==false&&(this.document.summary.queuedEvaluatorFiles??0)===0&&(this.document.summary.preparationFairness??this.document.summary.fairness)===true;}
  render({busy=false,notice='',error='',job=null}={}){
    const {summary,record,sources,source}=this.document;
    const reference=source?.repository&&/^[a-f0-9]{40}$/.test(source.commit??'')&&/^[a-f0-9]{64}$/.test(source.sha256??'')&&new RegExp('^(?:Pipeline_'+this.number+'/)?(?:PIPELINE|INVENTORY)\\.md$').test(source.path??'')&&/^pzg8794\/[A-Za-z0-9_-]+$/.test(source.repository)?`https://github.com/${source.repository}/blob/${source.commit}/${source.path}`:null;
    return `<section class="crisp-pipelines" aria-label="Pipeline object details"><div class="crisp-browser-head"><h2>Pipeline ${this.number} · details</h2><button data-crisp-action="close-run-pipeline">Close details</button></div><p>${esc(summary.notice??'Recorded pipeline scope')}</p><p>Complete: <strong>${flag(summary.flags?.complete)}</strong> · Fairness: <strong>${flag(summary.fairness)}</strong> · Prepared: <strong>${flag(summary.flags?.prepared)}</strong> · ${sources.length} evaluator references</p>${reference?`<p><a href="${reference}" target="_blank" rel="noopener noreferrer">Exact Git pipeline object</a> · SHA-256 <code>${esc(source.sha256)}</code></p>`:''}<p>Pipeline scope is separate from an individual TEST job. Resume reuses saved state; it does not force retraining.</p><div class="crisp-actions">${this.canPrepare?`<button data-crisp-action="prepare-run-pipeline" ${busy?'disabled':''}>Prepare whole Pipeline ${this.number}</button>`:''}<button data-crisp-action="choose-run-pipeline" data-number="${this.number}">Choose this pipeline in runner settings</button></div>${notice?`<p role="status">${esc(notice)}</p>`:''}${error?`<p role="alert" class="crisp-error">${esc(error)}</p>`:''}${job?`<p role="status">Preparation job ${esc(job.id)}: ${esc(job.state)}</p>`:''}${preparedVersionReferencesHTML(summary.preparedReferences??[])}<details data-disclosure="runner-evaluator-objects"><summary>Evaluator objects (${sources.length})</summary><div class="crisp-table-scroll"><table class="crisp-table" aria-label="Pipeline evaluator objects"><thead><tr><th>Saved evaluator</th><th>Allocator</th><th>Recorded runs</th><th>Frames</th><th>Complete / Fairness / Prepared</th></tr></thead><tbody>${sources.map(row=>`<tr><td>${esc(row.name)}<small>${esc(row.id)} · SHA-256 ${esc(row.sha256Checksum??'not recorded')}</small></td><td>${esc(row.allocator)}</td><td>${esc(row.actualSavedRunCount??'Not recorded')}</td><td>${esc(row.tableMetadata?.frames??'Not recorded')}</td><td>${flag(row.tableMetadata?.complete)} / ${flag(row.tableMetadata?.fairness)} / ${flag(row.tableMetadata?.prepared)}</td></tr>`).join('')}</tbody></table></div></details><details data-disclosure="runner-pipeline-record"><summary>Full pipeline object · settings, sets and artifacts</summary><pre tabindex="0">${esc(JSON.stringify(record,null,2))}</pre></details></section>`;
  }
}

export function pipelineJobStepsHTML(job){
  const progress=pipelineExecutionProgressHTML(job?.progress);
  const steps=job?.steps??job?.results?.find(result=>Array.isArray(result.steps))?.steps??[];
  if(!steps.length)return progress+'<p>Detailed execution steps were not recorded by this older job. Its original completion and artifact receipts remain available below; no step timing or model activity is inferred.</p>';
  return progress+`<div class="crisp-table-scroll"><table class="crisp-table" aria-label="Pipeline job steps"><thead><tr><th>Step</th><th>State</th><th>Saved-state / execution detail</th></tr></thead><tbody>${steps.slice(0,12).map(step=>`<tr><td><details><summary>${esc(step.label??step.id)}</summary><pre>${esc(JSON.stringify(step,null,2))}</pre></details></td><td><strong>${esc(step.state)}</strong></td><td>${esc(step.detail)}${step.counts?`<small>${esc(Object.entries(step.counts).map(([key,value])=>key+": "+value).join(" · "))}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`;
}

export function pipelineExecutionProgressHTML(progress){
  const entries=executionProgressEntries(progress);
  if(!entries.length)return '';
  return `<section aria-label="Whole-pipeline execution progress"><p>${esc(executionProgressScope(progress))}</p><div class="crisp-table-scroll"><table class="crisp-table" aria-label="Target progress and remaining work"><thead><tr><th>Stage</th><th>Completed / expected</th><th>Progress</th><th>Remaining</th><th>Reused</th></tr></thead><tbody>${entries.map(([label,counts])=>`<tr><th scope="row">${esc(label)}</th><td>${counts.completed} / ${counts.expected}</td><td>${Math.floor(100*counts.completed/counts.expected)}%</td><td>${counts.expected-counts.completed}</td><td>${counts.reused}</td></tr>`).join('')}</tbody></table></div><p>Remaining work is against the whole target, not just the dispatched set. Counts include reused work and validated new checkpoints.</p></section>`;
}
