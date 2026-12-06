const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const valueText=value=>value==null?'Not recorded':typeof value==='boolean'?(value?'True':'False'):typeof value==='string'?value:JSON.stringify(value);
const valuesHTML=entries=>`<dl class="workflow-key-values">${entries.map(([label,value])=>`<dt>${escapeHTML(label)}</dt><dd>${escapeHTML(valueText(value))}</dd>`).join('')}</dl>`;

export function originalCompletionHTML(completion){
  if(!completion||typeof completion!=='object')return '';
  const flags=completion.sourceFlags&&typeof completion.sourceFlags==='object'?Object.entries(completion.sourceFlags):[];
  const counts={true:0,false:0,unknown:0};
  for(const [,value] of flags)counts[value===true?'true':value===false?'false':'unknown']++;
  const entries=Object.entries(completion).filter(([key])=>key!=='sourceFlags').map(([key,value])=>[key==='isComplete'?'Original completion flag':key==='analysisReady'?'Original analysis-ready flag':key,value]);
  const summary=flags.length?`${counts.true} true · ${counts.false} false${counts.unknown?' · '+counts.unknown+' not recorded':''}`:'No source flags recorded';
  return `<details class="workflow-original-flags"><summary>Original completion flags — ${escapeHTML(summary)}</summary>${valuesHTML(entries)}<p>Original flags are preserved separately from saved-capture coverage.</p>${flags.length?`<div class="workflow-list-scroll"><table class="crisp-table workflow-provenance-table" aria-label="Original source completion flags"><thead><tr><th scope="col">Source reference</th><th scope="col">Original flag</th></tr></thead><tbody>${flags.map(([source,value])=>`<tr data-original-complete="${value===true?'true':value===false?'false':'unknown'}"><td><code>${escapeHTML(source)}</code></td><td>${escapeHTML(valueText(value))}</td></tr>`).join('')}</tbody></table></div>`:''}</details>`;
}

export const knownWorkflowExecution=status=>typeof status?.jobId==='string'&&/^pipeline-execution:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(status.jobId);

export function workflowLogHTML({entry,workflow,executionStatus,referenceHTML,nextActionsHTML}){
  if(!entry?.latest&&knownWorkflowExecution(executionStatus))return '<p>Static workflow metadata is unavailable; execution status and progress are shown below.</p>';
  if(!entry?.latest)return `<p>No pinned workflow metadata is available in this view. Counters remain placeholders.</p>${nextActionsHTML(entry?.nextActions)}`;
  const entries=[['Origin',workflow?.origin??entry.origin],['Status',workflow?.status??entry.status]];
  if(workflow){entries.push(['Scope',workflow.scope],['Completion boundary',workflow.completionScope]);}
  return `<section class="workflow-record" aria-label="Saved workflow log"><h3>Workflow log</h3><p>Saved-artifact record, not a live execution log.</p>${valuesHTML(entries)}<details open><summary>Versions and references</summary><div class="workflow-reference-list">${referenceHTML(entry.latest,'Immutable workflow version')}${referenceHTML(entry.pipelineRef,'pipelineRef · pinned pipeline record')}</div></details>${originalCompletionHTML(workflow?.originalCompletion)}${nextActionsHTML(workflow?.nextActions??entry.nextActions)}</section>`;
}
