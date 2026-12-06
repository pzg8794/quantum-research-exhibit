const icon=name=>`<img class="crisp-icon" src="assets/bootstrap-icons/${name}.svg" alt="" width="20" height="20">`;
const esc=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const validNumber=value=>Number.isSafeInteger(value)&&value>0&&value<=999999999;
const recorded=value=>Array.isArray(value)?value.map(item=>typeof item==='string'?item:JSON.stringify(item)).join(', '):value===undefined||value===null?'Not recorded':typeof value==='object'?JSON.stringify(value):String(value);
const flag=value=>value===true?'Y':value===false?'N':'Not recorded';
export function workflowStatusHTML(metadata,key){
  const coverage=pipelineStatusRatio(metadata,key);
  return coverage?`<span class="crisp-binary" title="${esc(coverage.description)}">${esc(coverage.label)}</span>`:'<span class="crisp-binary">Not recorded</span>';
}
const sourceURL=row=>typeof row.url==='string'&&/^https:\/\/github\.com\/pzg8794\/[A-Za-z0-9_.-]+\/(?:blob|tree|releases\/tag)\/[A-Za-z0-9_./-]+$/.test(row.url)&&!row.url.includes('..')?row.url:null;

export function workflowFolders(periods){
  const rows=[],seen=new Set();
  for(const period of periods??[]){
    const match=/^window:pipeline-([1-9]\d{0,8})$/.exec(period?.key??'');
    if(!match)continue;
    const number=Number(match[1]);if(seen.has(number))continue;seen.add(number);
    rows.push({number,label:period.label??'Pipeline '+number,tableMetadata:period.tableMetadata??null});
  }
  return rows;
}

export function workflowVersions(document,number){
  if(document?.schema!=='crisp-pipeline-versions/v1'||!Array.isArray(document.items)||document.items.length>256)throw new Error('Workflow version metadata is unavailable.');
  const versions=new Set();
  return document.items.map(row=>{
    if(row?.pipelineNumber!==number||!(Number.isSafeInteger(row.version)&&row.version>0||typeof row.version==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(row.version))||typeof row.tag!=='string'||row.tag.length>160||versions.has(row.version))throw new Error('Workflow version identity or scope changed.');
    versions.add(row.version);
    for(const field of ['completedSets','expectedSets','missingSets'])if(!(Array.isArray(row[field])||Number.isSafeInteger(row[field])&&row[field]>=0))throw new Error('Workflow set coverage is not recorded.');
    return structuredClone(row);
  });
}

export function workflowCoverage(row){
  const completed=row.completedSets,expected=row.expectedSets,missing=row.missingSets;
  const noMissing=Array.isArray(missing)?missing.length===0:missing===0;
  const covers=Array.isArray(expected)&&Array.isArray(completed)?expected.length>0&&expected.every(set=>typeof set==='string'&&completed.includes(set)):
    Number.isSafeInteger(expected)&&Number.isSafeInteger(completed)&&expected>0&&completed===expected;
  return noMissing&&covers&&row.status==='complete'?'All expected sets complete':'Partial / full expected-set coverage not established';
}

export function preparationDelegate(job,identity,seen=new Set()){
  if(job.state!=='complete')return null;
  if(job.kind!=='pipeline-preparation-dispatch'&&!job.delegateJobId)return null;
  const delegate=job.delegateJobId;
  if(typeof delegate!=='string'||!/^[A-Za-z0-9:._-]{1,160}$/.test(delegate)||delegate===identity||seen.has(delegate)||seen.size>=8)throw new Error('Invalid preparation job delegation; completion is not a prepared result.');
  return delegate;
}

export class PipelineWorkflowBrowser{
  constructor({client,onChange=()=>{}}){
    this.client=client;this.onChange=onChange;this.number=null;this.selection=new Set();this.fairness=true;this.versions=[];this.versionState='idle';this.versionError=null;this.epoch=0;this.disposed=false;
  }
  select(number,checked){if(validNumber(number)){if(checked)this.selection.add(number);else this.selection.delete(number);}}
  async open(number){
    if(this.disposed||!validNumber(number))return;
    const epoch=++this.epoch;this.number=number;this.versions=[];this.versionState='loading';this.versionError=null;this.onChange();
    try{
      const document=await this.client.call('pipeline-versions',{pipelineNumber:String(number)});
      if(this.disposed||epoch!==this.epoch)return;
      this.versions=workflowVersions(document,number);this.versionState='ready';
    }catch(error){if(!this.disposed&&epoch===this.epoch){this.versionState='error';this.versionError=error.message;}}
    if(!this.disposed&&epoch===this.epoch)this.onChange();
  }
  home(){this.epoch++;this.number=null;this.versions=[];this.versionState='idle';this.versionError=null;this.onChange();}
  rootHTML(periods,{state='ready',error=null,busy=false}={}){
    const folders=workflowFolders(periods);
    return `<section class="crisp-pipelines" aria-label="Pipeline workflow folders"><h2>Run Pipelines</h2><p>Workflows that generate the saved artifacts. Open a pipeline folder for its settings, stages, versions and jobs. Source-bound Y/expected counts describe registered saved evidence, not a full scientific campaign. No dataset is loaded by browsing this list.</p>
      <div class="crisp-toolbar"><button data-crisp-action="workflow-prepare" ${busy||!this.selection.size?'disabled':''}>Prepare selected (${this.selection.size})</button><button data-crisp-action="close-run">Back to Pipelines</button></div>${error?`<p class="crisp-error" role="alert">${esc(error)}</p>`:''}
      <div class="crisp-table-scroll"><table class="crisp-table" aria-label="Pipeline workflow folders"><thead><tr><th>Select</th><th>Name</th><th>Type</th><th>Complete Y / expected</th><th>Fairness Y / expected</th><th>Prepared Y / expected</th><th>Actions</th></tr></thead><tbody>${folders.map(row=>`<tr><td><input type="checkbox" data-crisp-field="workflow-select" data-number="${row.number}" aria-label="Select whole Pipeline ${row.number}" ${this.selection.has(row.number)?'checked':''} ${busy?'disabled':''}></td><td><button class="crisp-artifact-name" data-crisp-action="workflow-open" data-number="${row.number}">${icon('folder')}<span>${esc(row.label)}</span></button></td><td>Workflow folder</td>${['complete','fairness','prepared'].map(key=>`<td>${workflowStatusHTML(row.tableMetadata,key)}</td>`).join('')}<td><button class="crisp-text" data-crisp-action="workflow-open" data-number="${row.number}">Open</button></td></tr>`).join('')||`<tr><td colspan="7">${state==='loading'?'Loading all registered pipeline periods…':state==='error'?'Workflow catalogue unavailable; no substitute workflows.':'No registered workflows returned.'}</td></tr>`}</tbody></table></div></section>`;
  }
  detailHTML({kind='regular',busy=false}={}){
    return `<section class="crisp-pipelines" aria-label="Selected workflow"><nav aria-label="Workflow breadcrumbs"><button class="crisp-text" data-crisp-action="workflow-home">${icon('folder')} Run Pipelines</button> / <strong>Pipeline ${this.number}</strong></nav><h2>Pipeline ${this.number} · workflow</h2><div class="crisp-toolbar"><label><input type="checkbox" data-crisp-field="workflow-select" data-number="${this.number}" ${this.selection.has(this.number)?'checked':''} ${busy?'disabled':''}> Select whole pipeline for Prepare</label><label><input type="checkbox" data-crisp-field="workflow-fairness" ${this.fairness?'checked':''} ${busy?'disabled':''}> Fairness ON</label><label>Workflow type <select data-crisp-field="run-kind" aria-label="Workflow type" ${busy?'disabled':''}><option value="regular"${kind==='regular'?' selected':''}>Regular</option><option value="spectrum"${kind==='spectrum'?' selected':''}>Spectrum</option></select></label></div><p>Fairness and Spectrum are requested settings, not evidence of completed work. Reconstruct reuses recorded state; Resume cannot invent an unregistered native plan or substitute a five-frame TEST.</p><div class="crisp-actions"><button data-crisp-action="workflow-reconstruct" ${busy?'disabled':''}>Reconstruct saved workflow</button><button data-crisp-action="workflow-resume" ${busy?'disabled':''}>Resume workflow</button><button data-crisp-action="workflow-prepare" ${busy||!this.selection.has(this.number)?'disabled':''}>Prepare selected whole pipeline</button></div></section>${this.versionsHTML()}`;
  }
  versionsHTML(){
    return `<section class="crisp-pipelines" aria-label="Workflow versions"><h3>Recorded workflow versions</h3><p>Saved capture completion is separate from the full scientific matrix. A qualified registered population is not proof of a full L/M/H campaign.</p>${this.versionState==='loading'?'<p role="status">Reading selected pipeline version metadata…</p>':''}${this.versionError?`<p class="crisp-error" role="alert">${esc(this.versionError)}</p>`:''}
      <div class="crisp-table-scroll"><table class="crisp-table" aria-label="Workflow version coverage"><thead><tr><th>Version / tag</th><th>Completed sets</th><th>Expected sets</th><th>Missing sets</th><th>Recorded set coverage</th><th>Saved capture complete</th><th>Full scientific matrix</th><th>Scope / completion scope</th><th>Operation / source</th></tr></thead><tbody>${this.versions.map(row=>{const url=sourceURL(row);return `<tr><td>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(row.tag)}</a>`:esc(row.tag)}<small>Version ${esc(row.version)}</small></td><td>${esc(recorded(row.completedSets))}</td><td>${esc(recorded(row.expectedSets))}</td><td>${esc(recorded(row.missingSets))}</td><td>${esc(workflowCoverage(row))}</td><td>${flag(row.savedCaptureComplete)}</td><td>${flag(row.scientificMatrixComplete)}</td><td>${esc(recorded(row.scope))}<small>${esc(recorded(row.completionScope))}</small></td><td>${esc(row.operation??'Not recorded')}<small>${esc(row.commit??'No exact commit supplied')}</small></td></tr>`;}).join('')||'<tr><td colspan="9">No verified version metadata has been returned. Publishing a partial version does not make a full workflow.</td></tr>'}</tbody></table></div></section>`;
  }
  dispose(){this.disposed=true;this.epoch++;}
}
import {pipelineStatusRatio} from './crisp-inventory-summary.mjs';

