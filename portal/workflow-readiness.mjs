const plainObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));

export function validateWorkflowReadiness(value,reference){
  if(value===undefined)return null;
  const counts=value?.sources;
  if(!plainObject(value)||value.schema!=='workflow-readiness/v1'||!['resume','import'].includes(value.state)||value.sourceSha256!==reference?.sha256||!/^[a-f0-9]{64}$/.test(value.sourceSha256??'')
    ||!plainObject(counts)||!['prepared','assigned','aliasesExcluded'].every(key=>Number.isSafeInteger(counts[key])&&counts[key]>=0)||counts.prepared>counts.assigned
    ||!Array.isArray(value.pendingSourceIds)||value.pendingSourceIds.length!==counts.assigned-counts.prepared||value.pendingSourceIds.length>512||new Set(value.pendingSourceIds).size!==value.pendingSourceIds.length||!value.pendingSourceIds.every(identity=>typeof identity==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(identity))
    ||typeof value.nextAction!=='string'||value.nextAction.length<1||value.nextAction.length>4096||!Array.isArray(value.reasons)||value.reasons.length>8||!value.reasons.every(reason=>typeof reason==='string'&&reason.length>0&&reason.length<=4096)
    ||value.state==='import'&&counts.assigned!==0)throw new Error('Invalid source-bound workflow readiness.');
  return value;
}

export function workflowReadinessHTML(value){
  if(!value||value.schema!=='workflow-readiness/v1')return '';
  const counts=value.sources;
  const coverage=value.state==='import'?'Historical master inventory; evaluator states are not imported.':`Prepared source captures: ${counts.prepared} / ${counts.assigned} · ${counts.assigned-counts.prepared} need saved-state recovery.`;
  return `<section class="workflow-record" aria-label="Pipeline completion work"><h3>Completion work — ${value.state==='import'?'Import saved states':'resume'}</h3><p>${escapeHTML(coverage)}</p><p>${escapeHTML(value.nextAction)}</p><ul>${value.reasons.map(reason=>`<li>${escapeHTML(reason)}</li>`).join('')}</ul>${counts.aliasesExcluded?`<p>${counts.aliasesExcluded} duplicate or redistributed references excluded; do not rerun those aliases.</p>`:''}${value.pendingSourceIds.length?`<details><summary>Pending source references (${value.pendingSourceIds.length})</summary><p>These are saved-source recovery targets, not a confirmed list of experiments that need retraining.</p><ul>${value.pendingSourceIds.map(identity=>`<li><a href="https://drive.google.com/file/d/${identity}/view" target="_blank" rel="noopener noreferrer"><code>${identity}</code></a></li>`).join('')}</ul></details>`:''}<p>Source-capture coverage is not an allocator, experiment or model execution count. Resume saved state before deciding which unfinished work must run.</p></section>`;
}
