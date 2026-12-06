const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const esc=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const pinURL=value=>{
  if(!object(value)||!/^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(value.repository??'')||!/^[a-f0-9]{40}$/.test(value.commit??'')||typeof value.path!=='string'||!value.path||value.path.startsWith('/')||value.path.split('/').some(part=>!part||part==='..')||!/^[a-f0-9]{64}$/.test(value.sha256??''))throw new Error('Exact pinned pipeline reference required.');
  return `https://github.com/${value.repository}/blob/${value.commit}/${value.path.split('/').map(encodeURIComponent).join('/')}`;
};
export function pipelineRecordReferences(value={}){
  if(!object(value)||Object.keys(value).length>128)throw new Error('Bounded keyed pipeline references required.');
  for(const [key,reference] of Object.entries(value)){
    if(!object(reference)||!Number.isSafeInteger(reference.pipelineId)||reference.pipelineId<1||key!==String(reference.pipelineId)||reference.state!=='reference-only'||!Number.isSafeInteger(reference.replacementPipeline)||reference.replacementPipeline<1||reference.replacementPipeline===reference.pipelineId||reference.path!==`Pipeline_${reference.pipelineId}/PIPELINE.md`||!reference.repository?.endsWith('/quantum-pipelines')||typeof reference.reason!=='string'||!Array.isArray(reference.runCounts)||!reference.runCounts.every(run=>Number.isSafeInteger(run)&&run>0)||!Array.isArray(reference.datedDirectories)||!reference.datedDirectories.every(date=>object(date)&&/^(?:day_\d{8}|unrecorded)$/.test(date.directory)&&Number.isSafeInteger(date.sources)&&date.sources>=0))throw new Error('Retired pipelines must remain exact references, not active objects.');
    pinURL(reference);
  }
  return structuredClone(value);
}
export function referenceOnlyPipeline(entry){
  const reference=entry.status?.retirement;
  if(reference===undefined)return false;
  pipelineRecordReferences({[entry.pipelineId]:reference});
  return true;
}
export function catalogPipelineReferences(catalog){
  const references={};
  for(const entry of catalog.pipelines??[]){
    for(const [key,reference] of Object.entries(pipelineRecordReferences(entry.status?.retired_pipeline_references))){
      if(references[key]&&JSON.stringify(references[key])!==JSON.stringify(reference))throw new Error('Conflicting retired pipeline reference.');
      references[key]=reference;
    }
  }
  return references;
}
const dates=value=>value.map(date=>`${date.directory} [${date.sources}]`).join(' · ')||'Unrecorded';
export function pipelineRecordReferencesHTML(value,title='Trashed pipelines'){
  const references=Object.values(pipelineRecordReferences(value));
  if(!references.length)return '';
  return `<details data-crisp-pipeline-references><summary>${esc(title)} · references only (${references.length})</summary><p>These are pinned source references, not active pipelines. Original files, prepared products and Git history are retained. Directory dates identify recorded storage locations, not necessarily execution dates.</p><table class="crisp-table"><thead><tr><th>Reference</th><th>Runs</th><th>Dated directories</th><th>Reason</th></tr></thead><tbody>${references.map(reference=>`<tr><td><a href="${esc(pinURL(reference))}" target="_blank" rel="noopener noreferrer">Pipeline ${reference.pipelineId} · ${esc(reference.name)}</a></td><td>${reference.runCounts.join(', ')}</td><td>${esc(dates(reference.datedDirectories))}</td><td>${esc(reference.reason)}</td></tr>`).join('')}</tbody></table></details>`;
}
export function completeRunSetsHTML(value){
  if(value===undefined)return '';
  if(!object(value)||value.schema!=='pipeline-run-consolidation/v1'||!object(value.sets)||!Array.isArray(value.runCounts)||value.runCounts.length>10||!value.runCounts.every(run=>Number.isSafeInteger(run)&&run>0&&object(value.sets[run])))throw new Error('Versioned complete source sets required.');
  const complete=value.runCounts.every(run=>value.sets[run].complete===true&&value.sets[run].fairness===true&&value.sets[run].prepared===true&&value.sets[run].modes?.length===2);
  const mixedSources=value.sourceKinds?.includes('historical-log')===true;
  const rows=value.runCounts.map(run=>{
    const set=value.sets[run];
    if(set.runs!==run||!['complete','fairness','prepared'].every(key=>typeof set[key]==='boolean')||!Number.isSafeInteger(set.evaluatorSources)||set.evaluatorSources<1||!Number.isSafeInteger(set.outcomes)||set.outcomes<1||!Array.isArray(set.datedDirectories)||!Array.isArray(set.modes)||!set.modes.length||new Set(set.modes).size!==set.modes.length||!set.modes.every(mode=>['T','Tb'].includes(mode))||set.complete===true&&set.fairness===true&&set.prepared===true&&set.modes.length!==2&&set.scope!=='saved-source-set'||set.expectedOutcomes!==undefined&&(!Number.isSafeInteger(set.expectedOutcomes)||set.expectedOutcomes<set.outcomes))throw new Error('Source-set completion and replay evidence required.');
    const outcomes=complete||set.expectedOutcomes===undefined?set.outcomes:`${set.outcomes} / ${set.expectedOutcomes}`;
    if(mixedSources&&(!Number.isSafeInteger(set.historicalSourceSets)||set.historicalSourceSets<0))throw new Error('Historical source-set count required.');
    const sources=mixedSources?`${set.evaluatorSources} / ${set.historicalSourceSets}`:set.evaluatorSources;
    return `<tr><td>${run}</td><td>${set.modes.join(' / ')}</td><td>${sources}</td><td>${outcomes}</td><td>${esc(dates(set.datedDirectories))}</td><td><a href="${esc(pinURL(set.source))}" target="_blank" rel="noopener noreferrer">Original source set</a>${(set.additionalSources??[]).map(source=>` · <a href="${esc(pinURL(source))}" target="_blank" rel="noopener noreferrer">Additional source set</a>`).join('')}</td></tr>`;
  });
  const title=complete?'Complete T/Tb source sets':'Combined run source sets';
  return `<section aria-label="${title}"><h4>${title}</h4><p>${esc(value.selectionReason)}</p><p>${esc(value.boundary)}</p><table class="crisp-table"><thead><tr><th>Runs</th><th>Replay</th><th>${mixedSources?'Native / historical sets':'Evaluator sources'}</th><th>Saved outcomes</th><th>Dated directories</th><th>Provenance</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
}
