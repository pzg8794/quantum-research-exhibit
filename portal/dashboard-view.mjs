// MVC-80: approved presentation markup only; no data access or browser orchestration.
import {routingReviewInsights} from './routing-review-insights.mjs';
import {ConfigurationPanel} from './configuration-panel.mjs';
import {AXES,ALL,filterValueLabel} from './experiment-filter.mjs';
import {evidenceLabelsForEntry} from './evidence-labels.mjs';
import {preparedPickerRows} from './pipeline-display-names.mjs?v=portal-v2026.12.02.29';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={GA:'Quantum routing',DSCI602:'Fairness & equity',CSCI739:'Quantum kernel'};
const datasetLabel=row=>String(row.displayLabel??row.label??'').replace(/^TEST sample\s*·\s*/iu,'').replace(/\s*·\s*\d+(?:\.\d+)?%\s*$/u,'');
export function analysisStatusHTML(entry,{sourceSettings}={}){
  const settings=sourceSettings??entry.settings;
  const pending=entry.autoApplying||settings?.pending||entry.settings?.pending||(settings?.draftReplayGrouping??settings?.replayGrouping)!==settings?.replayGrouping||(settings?.draftScaleGrouping??settings?.scaleGrouping)!==settings?.scaleGrouping;
  let state,label,detail;
  if(entry.error||entry.status==='error'){state='error';label='Error';detail=entry.error?.message??'Analysis failed.';}
  else if(['cancelled','disposed','stopped'].includes(entry.status)&&!pending){state='stopped';label='Stopped';detail='Analysis is not running.';}
  else if(entry.status==='pending'){state='waiting';label='Stopped';detail=entry.pendingReason??'Prepared evidence is not available.';}
  else if(pending||entry.status==='partial'||entry.status==='loading'&&entry.handle){state='processing';label='Processing';detail=pending?'Applying the selected settings…':'Processing the selected prepared evidence…';}
  else if(['complete','empty'].includes(entry.status)){state='ready';label='Ready';detail=entry.status==='empty'?'No matching observations for these settings.':'Selected comparison is ready.';}
  else{state='loading';label='Loading';detail='Resolving the selected prepared evidence…';}
  return `<p class="analysis-status" data-runtime-status="${state}" role="status" aria-live="polite" aria-atomic="true"><span class="analysis-status-light" aria-hidden="true"></span><strong>${label}</strong><span>${esc(detail)}</span></p>`;
}
export function datalakeConnectionHTML(binding){
  if(binding?.schema!=='composite-datalake-binding/v1'||!Array.isArray(binding.roots))return '';
  const labels={framework_state:'Framework state',model_state:'Model state',notebooks:'Notebooks',quantum_logs:'Execution logs'};
  const rows=binding.roots.map(root=>`<li><strong>${esc(labels[root.component]??root.component)}</strong> — ${root.connectionState==='readable'?'Read-only connection verified':root.connectionState==='unavailable'?'Connection unavailable with this host credential':'Connection not checked'}. ${root.component==='framework_state'?`${Number.isSafeInteger(root.configuredPreparedProducts)?esc(root.configuredPreparedProducts):'Unknown'} configured prepared products.`:'Supporting source component, not a chart dataset.'}<br><small>Drive identity: ${esc(root.id)}</small></li>`).join('');
  return `<details data-datalake-connection><summary>Composite datalake connection · validator notebook</summary><ul>${rows}</ul><p>Dashboard reads the verified component copies. Original source references remain unchanged. Counts describe configured prepared products, not all files stored in these drives. Other raw objects still require upstream preparation; notebook, model and log files are supporting evidence, not chart datasets.</p><small>Source-register revision: ${esc(binding.revision)}</small></details>`;
}

export function settingsHTML(entry,{datasetMode,sourceSettings}={}){
  const settings=sourceSettings??entry.settings,snapshot=settings?.snapshot(),retainedSelection=Boolean(entry.selectedDatasetId);
  const references=evidenceLabelsForEntry(entry),revision=entry.selectedRevision??entry.handle?.metadata.revision??entry.dataset?.revision;
  const revisionLabel=references.label(revision,{fallback:revision?'Selected prepared revision':'Unverified prepared revision'});
  const fields=settings?AXES.filter(axis=>sourceSettings?Object.hasOwn(settings.metadata.dimensions,axis.key):Object.hasOwn(settings.metadata.dimensions,axis.key)||snapshot.draft[axis.key]!==ALL).map(axis=>{
    const options=settings.options(axis.key);
    if(!options.some(option=>option.value===snapshot.draft[axis.key]))options.push({value:snapshot.draft[axis.key],label:filterValueLabel(axis.key,snapshot.draft[axis.key])+' · unavailable'});
    if(axis.key==='replay'&&['DSCI602','GA'].includes(entry.definition.projectKey)){
      return {...axis,value:snapshot.draft.replay===ALL?(settings.draftReplayGrouping==='grouped'?'__all_grouped__':'__all_ungrouped__'):snapshot.draft.replay,options:[{value:'__all_grouped__',label:'All-Grouped · mean across replay modes'},{value:'__all_ungrouped__',label:'All-Ungrouped · T / Tb separately'},...options.filter(option=>option.value!==ALL)],attribute:'data-runtime-replay-setting'};
    }
    if(axis.key==='capacity'&&(entry.definition.projectKey==='GA'||entry.definition.analysisKey==='learning'&&entry.adapter?.workspace?.scientific?.family==='quantum-routing')){
      return {...axis,label:'Replay-capacity scale',value:snapshot.draft.capacity===ALL?((settings.draftScaleGrouping??entry.draftScaleGrouping)==='ungrouped'?'__all_ungrouped__':'__all_grouped__'):snapshot.draft.capacity,options:[{value:'__all_grouped__',label:'All-Grouped · mean across scales'},{value:'__all_ungrouped__',label:'All-Ungrouped · separate scales'},...options.filter(option=>option.value!==ALL)],attribute:'data-runtime-scale-setting'};
    }
    return {...axis,value:snapshot.draft[axis.key],options,attribute:'data-runtime-setting'};
  }):[];
  const datasets=preparedPickerRows((entry.catalog?.datasets??[]).filter(row=>['prepared','example'].includes(row.classification)));
  const metadata=entry.handle?.metadata,coverage=metadata?.coverage;
  const scope=metadata?.classification==='prepared'&&coverage?`<div data-prepared-coverage><small>${Number.isSafeInteger(coverage.recordCount)?esc(coverage.recordCount)+' '+esc(coverage.recordUnit??'experiment contexts')+' · ':''}${metadata.pipeline?'One exact prepared pipeline execution; not the complete archive.':coverage.archiveCompleteness==='inventory-scoped'?'Scoped dataset; not the complete archive.':'Coverage is limited to the documented source inventory.'}</small>${coverage.scope?`<details><summary>Prepared dataset coverage</summary><p>${esc(coverage.scope)}</p>${coverage.inventoryMetadata?.remainingInputsIncluded===false?'<p>Other inventoried inputs are not included in this prepared revision. Available measurements do not establish complete archive coverage.</p>':''}</details>`:''}</div>`:'';
  const eligibility=entry.catalog?.eligibility;
  const management=entry.catalog?.crispManagement;
  const managedNotice=management?.required?`<p data-crisp-prepared-admission>${esc(management.reason)} <a href="#crisp">Manage pipelines in CRISP</a>.</p>${management.excluded?.length?`<details data-crisp-prepared-excluded><summary>${esc(management.excluded.length)} unmanaged prepared publications excluded</summary><ul>${management.excluded.map(row=>`<li>${esc(row.label)}: ${esc(row.reason)}</li>`).join('')}</ul></details>`:''}`:'';
  const admission=eligibility?.required?`<p data-fairness-admission><strong>Fairness artifacts required.</strong> ${esc(eligibility.admitted)} eligible datasets. ${esc(eligibility.reason)}</p>${eligibility.excluded?.length?`<details data-fairness-excluded><summary>${esc(eligibility.excluded.length)} datasets excluded from Fairness</summary><ul>${eligibility.excluded.map(row=>`<li>${esc(row.label)}: ${esc(row.reason)}</li>`).join('')}</ul></details>`:''}`:'';
  const selector=`<div class="configuration-grid"><div class="configuration-field"><label for="dataset-${esc(entry.id)}">Pipeline / example dataset</label><select id="dataset-${esc(entry.id)}" data-runtime-dataset ${datasets.length?'':'disabled'}>${entry.selectedDatasetId?'':`<option value="">${eligibility?.required?'No eligible fairness dataset':'Prepared pipelines pending'}</option>`}${datasets.map(row=>`<option value="${esc(row.datasetId)}" ${row.datasetId===entry.selectedDatasetId?'selected':''}>${esc(entry.definition.projectKey==='DSCI602'?datasetLabel(row):(row.displayLabel??row.label))}</option>`).join('')}</select></div>${sourceSettings?'<div class="configuration-field"><label>Source population</label><div class="configuration-fact">Whole selected dataset · All</div></div>':''}</div>${managedNotice}${admission}`;
  const panel=new ConfigurationPanel({id:'settings-'+entry.id,fields,automatic:true,loadAttribute:'data-runtime-load',pending:(settings?.pending??false)||(settings?.draftScaleGrouping??entry.draftScaleGrouping??'grouped')!==(settings?.scaleGrouping??entry.scaleGrouping??'grouped')||(settings?.draftReplayGrouping??'separate')!==(settings?.replayGrouping??'separate'),loadDisabled:!settings||!entry.analysis||!entry.handle,
    summary:settings?`${sourceSettings?(entry.definition.projectKey==='GA'?'All Quantum routing views':'All Fairness tabs'):entry.definition.label??entry.id} · ${revisionLabel} · selection ${snapshot.revision}`:retainedSelection?`${entry.definition.label??entry.id} · ${revisionLabel} · ${entry.status==='pending'?'native analysis unavailable':'resolving native analysis'}`:'Required prepared products pending publication or catalog access.',
    note:sourceSettings?(entry.definition.projectKey==='GA'?'The top settings select the same prepared dataset and source conditions for every Quantum routing view. The recorded comparison family below the charts keeps incompatible source schedules separate. Chart inspection does not change these filters.':'The top settings automatically apply the source filter and replay grouping across opened Fairness tabs. Load comparison also applies immediately. Chart highlights and presentation controls do not change the selected dataset. Prepared evidence stays in the datalake.'):'Independent settings for each analysis and dataset. All uses the existing metric-specific summary; missing data is never zero. Prepared evidence stays in the datalake.'}).render().replace('<div class="configuration-grid">',selector+scope+datalakeConnectionHTML(entry.catalog?.sourceRegister)+'<div class="configuration-grid">').replace('Applied settings shown.',settings?'Applied settings shown.':retainedSelection?'Dataset selection retained. This analysis has no loaded native inputs.':'No prepared dataset selected.')+(entry.explorer?'':references.render());
  if(!datasetMode)return panel;
  const modeButton=`<button type="button" class="configuration-load" data-runtime-test-mode aria-pressed="${datasetMode.enabled===true}" ${datasetMode.switching?'disabled':''}>Test mode: ${datasetMode.enabled===true?'On':'Off'}</button>`;
  return panel.replace(/<button\b[^>]*\bdata-runtime-load\b[^>]*>Load comparison<\/button>/u,loadButton=>`<div role="group" aria-label="Dataset comparison and test mode">${loadButton}${modeButton}</div>`);
}
export function localSettingsHTML(entry,controller){
  const settings=entry.settings;if(!settings?.sourceSettings||settings.sourceAuthoritative)return '';
  if(entry.definition.analysisKey==='learning')return '';
  const snapshot=settings.snapshot();
  if(entry.definition.projectKey==='GA'){
    const options=controller.routingCohortOptions?.(entry.id)??controller.localOptions(entry.id,'population');
    if(!options.length||!entry.definition.localGrouping)return '';
    const value=entry.adapter?.workspace?.routingCohortId??snapshot.applied.population;
    return `<section class="card ga-context-controls"><label>Recorded comparison cohort<select data-runtime-routing-cohort aria-label="Recorded comparison cohort">${options.map(option=>`<option value="${esc(option.value??option.id)}" title="${esc(option.label)}" ${(option.value??option.id)===value?'selected':''}>${esc(option.label)}</option>`).join('')}</select></label><p>The top filters remain the source selection. Cohorts keep allocator, environment and original schedule compatible. Grouped means retain exact recorded replay and scale support; other source families are not pooled.</p>${entry.groupingNotice?`<small role="status">${esc(entry.groupingNotice)}</small>`:''}</section>`;
  }
  const fields=AXES.filter(axis=>!settings.sharedAxes.includes(axis.key)&&Object.hasOwn(settings.metadata.dimensions,axis.key)).filter(axis=>entry.definition.analysisKey!=='interactions'||!['scheduleSize','population'].includes(axis.key)&&(!['baseFrames','frameStep'].includes(axis.key)||controller.localOptions(entry.id,axis.key).filter(option=>option.value!==ALL).length>1)).map(axis=>{
    const options=controller.localOptions(entry.id,axis.key);
    if(!options.some(option=>option.value===snapshot.draft[axis.key]))options.push({value:snapshot.draft[axis.key],label:filterValueLabel(axis.key,snapshot.draft[axis.key])+' · unavailable in applied source scope'});
    return {...axis,label:axis.key==='population'?'Native analysis group':axis.label,value:snapshot.draft[axis.key],options,attribute:'data-runtime-local-setting'};
  });
  if(!fields.length)return '';
  if(entry.definition.analysisKey==='interactions'){
    const controls=fields.map(field=>{
      const selected=field.options.find(option=>String(option.value)===String(field.value));
      return `<label class="sci-policy-local-field"><span>${esc(field.label)}</span><select data-runtime-local-setting="${esc(field.key)}" title="${esc(selected?.label??field.label)}">${field.options.map(option=>`<option value="${esc(option.value)}" title="${esc(option.label)}" ${String(option.value)===String(field.value)?'selected':''}>${esc(option.label)}</option>`).join('')}</select></label>`;
    }).join('');
    return `<div class="sci-policy-local-grouping" role="group" aria-label="Policy source grouping">${controls}<button type="button" data-runtime-local-load>Apply grouping</button><small role="status">${settings.pending?'Grouping changed. Applying automatically…':'Applied source grouping.'}</small></div>`;
  }
  const group=controller.localOptions(entry.id,'population').find(option=>option.value===snapshot.applied.population);
  const coordinateNotes=[];
  if(group?.capacityCoordinates?.length===1)coordinateNotes.push(`One recorded multiplier (${filterValueLabel('capacity',group.capacityCoordinates[0])}): no multiplier-response line can be formed.`);
  if(group?.horizonCoordinates?.length===1)coordinateNotes.push(`One recorded horizon (${group.horizonCoordinates[0]} frames): no horizon trajectory can be formed.`);
  return new ConfigurationPanel({id:'grouping-'+entry.id,title:'Analysis grouping',automatic:true,fields,loadAttribute:'data-runtime-local-load',pending:settings.pending,summary:entry.definition.label,note:'Local source-family grouping within the shared applied dataset scope. Applying this group does not change other tabs or the common source query. Unavailable groups never borrow observations from another source.'}).render()+(entry.groupingNotice?`<p role="status" data-runtime-grouping-notice>${esc(entry.groupingNotice)}</p>`:'')+(coordinateNotes.length?`<p role="note" data-runtime-coordinate-note>${esc(coordinateNotes.join(' '))}</p>`:'');
}
function learningGroupHTML(entry,controller){
  const settings=entry.settings;
  if(entry.definition.analysisKey!=='learning'||!settings?.sourceSettings)return '';
  const model=entry.adapter?.workspace?.scientific;
  if(model?.controls.learningAllocators){
    const value=model.state.learningAllocator;
    return `<label class="sci-allocator-group">Allocator group<select data-runtime-allocator-group aria-label="Allocator group">${model.controls.learningAllocators.map(option=>`<option value="${esc(option.value)}" ${option.value===value?'selected':''}>${esc(option.label)}</option>`).join('')}</select><small>Scale and horizon use the top settings</small></label>`;
  }
  if(settings.sourceAuthoritative)return '';
  const options=controller.localOptions(entry.id,'population');
  if(!options.length)return '';
  const value=settings.snapshot().applied.population;
  return `<label class="sci-allocator-group">Allocator group<select data-runtime-local-setting="population" data-runtime-local-immediate aria-label="Allocator group">${options.map(option=>`<option value="${esc(option.value)}" title="${esc(option.label)}" ${option.value===value?'selected':''}>${esc(option.value===ALL?'All':option.label)}</option>`).join('')}</select>${value===ALL?'<small>Equal-weight allocator means · fairness recomputed</small>':''}</label>`;
}
export function navigationHTML(controller){
  const project=controller.get().definition.projectKey;
  return [...new Set([...controller.entries.values()].map(item=>item.definition.projectKey))].map(key=>`<button class="perspective ${key===project?'active':''}" data-runtime-project="${esc(key)}" aria-pressed="${key===project}"><strong>${esc(names[key]??key)}</strong><small>${esc(key)} · independent analyses</small></button>`).join('')+`<a class="perspective" href="${esc(controller.managementHref??'management.html#crisp')}"><strong>CRISP</strong><small>Separate pipeline management</small></a>`;
}
function shellHTML({navigation,breadcrumb,tag,content,home='index.html',presentationSupported=false,presentation=false,className=''}){
  return `<div class="shell${className?' '+esc(className):''}${presentationSupported?' r13-shell':''}${presentation?' r13-presentation':''}"><aside class="rail"><a class="brand" href="${esc(home)}" aria-label="Quantum home"><span class="brand-icon" aria-hidden="true">◉</span>Quantum</a><div class="brand-caption">RESEARCH WORKSPACE</div><div class="rail-kicker">RESEARCH PERSPECTIVES</div>${navigation}<hr class="rail-divider"><p class="rail-note">Original evidence preserved.<br>Scientific domains stay separate.</p><div class="rail-foot">Approved dashboard · integration example</div></aside><div class="page"><header class="topbar"><span>${esc(breadcrumb)}</span><span class="review-tag">${esc(tag)}</span></header><main class="content" id="workspace">${content}</main></div></div>`;
}
// UI routes only: never load datasets or run management actions from the shell.
const managementProjects={GA:'#quantum/response',DSCI602:'#fairness/analysis',CSCI739:'#kernel/response'};
const routePrefix={GA:'#quantum/',DSCI602:'#fairness/',CSCI739:'#kernel/'};
export const fairnessComparisonRoutes={pipeline:'#fairness/pipeline-comparisons',simulation:'#fairness/simulation-comparisons'};
const managementRoutes=new Set(['#quantum/response','#quantum/patterns','#quantum/medium','#quantum/overview','#quantum/explorer','#fairness/analysis','#fairness/interactions','#fairness/service','#fairness/catalog','#fairness/spectrum','#kernel/response',...Object.values(fairnessComparisonRoutes)]);
export function localDashboardRedirect(url){
  if(url.origin!=='http://127.0.0.1:8785')return null;
  const target=new URL(url.href);
  target.port='8791';
  if(target.pathname==='/')target.pathname='/index.html';
  target.searchParams.set('pipelineSource','git');
  return target.href;
}
export function dashboardEntryHref(url){
  if(!managementRoutes.has(url.hash))return null;
  const target=new URL('index.html',url.href);
  target.search=url.search;
  target.hash=url.hash;
  if(url.origin==='http://127.0.0.1:8791')target.searchParams.set('pipelineSource','git');
  return target.href;
}
export function homeHref(url){
  const source=url?.searchParams??new URLSearchParams(),query=new URLSearchParams();
  for(const key of ['v','datasetList','datasetListGA'])if(source.get(key))query.set(key,source.get(key));
  if(source.get('pipelineSource')==='git')query.set('pipelineSource','git');
  if(source.get('datasetProject')==='GA'&&source.get('dataset')){query.set('dataset',source.get('dataset'));query.set('datasetProject','GA');}
  return 'index.html'+(query.size?'?'+query:'');
}
export function managementHref(url){
  const source=url?.searchParams??new URLSearchParams(),query=new URLSearchParams();
  for(const key of ['v','dataset','datasetProject','datasetList','datasetListGA'])if(source.get(key))query.set(key,source.get(key));
  if(source.get('pipelineSource')==='git')query.set('pipelineSource','git');
  if(managementRoutes.has(url?.hash))query.set('analysisRoute',url.hash);
  return 'management.html'+(query.size?'?'+query:'')+'#crisp';
}
export function managementHTML(content,{search=''}={}){
  const source=new URLSearchParams(search);
  const navigation=Object.entries(names).map(([project,label])=>{
    const query=new URLSearchParams();
    if(source.get('v'))query.set('v',source.get('v'));
    if(source.get('pipelineSource')==='git')query.set('pipelineSource','git');
    if(source.get('datasetProject')===project&&source.get('dataset')){query.set('dataset',source.get('dataset'));query.set('datasetProject',project);}
    if(project==='DSCI602'&&source.get('datasetList')==='test-samples')query.set('datasetList','test-samples');
    if(project==='GA'&&source.get('datasetListGA')==='test-samples')query.set('datasetListGA','test-samples');
    const requested=source.get('analysisRoute'),hash=managementRoutes.has(requested)&&requested.startsWith(routePrefix[project])?requested:managementProjects[project];
    const href='index.html'+(query.size?'?'+query:'')+hash;
    return `<a class="perspective" href="${esc(href)}"><strong>${esc(label)}</strong><small>${esc(project)} · independent analyses</small></a>`;
  }).join('')+'<a class="perspective active" href="#crisp" aria-current="page"><strong>CRISP</strong><small>Separate pipeline management</small></a>';
  return shellHTML({navigation,home:homeHref({searchParams:source}),breadcrumb:'Research / CRISP / Pipeline management',tag:'CRISP · Data management',content,className:'crisp-shell'});
}
export function dashboardHTML(controller){
  const entry=controller.get(),project=entry.definition.projectKey,entries=[...controller.entries.values()];
  const datasetMode=controller.datasetModes?.[project]??(project==='DSCI602'?controller.datasetMode:null);
  const sourceSettings=controller.sourceSettings?.();
  const testMode=datasetMode?.enabled===true;
  const navigation=navigationHTML(controller);
  const comparisonMode=project==='DSCI602'?controller.comparisonMode:null;
  const tabs=entries.filter(item=>item.definition.projectKey===project).map(item=>{
    const selected=!comparisonMode&&item.id===entry.id;
    return `<button type="button" data-runtime-analysis="${esc(item.id)}" aria-pressed="${selected}" class="${selected?'selected':''}">${esc(item.definition.label??item.id)}</button>`;
  }).join('')+(project==='DSCI602'?Object.entries({pipeline:'Pipeline comparisons',simulation:'Simulation comparisons'}).map(([mode,label])=>
    `<button type="button" data-runtime-comparison="${mode}" aria-pressed="${comparisonMode===mode}" class="${comparisonMode===mode?'selected':''}">${label}</button>`).join(''):'');
  if(comparisonMode)return shellHTML({navigation,home:controller.homeHref,breadcrumb:'Research / DSCI602 / '+(comparisonMode==='simulation'?'Simulation comparisons':'Pipeline comparisons'),
    tag:'PREPARED EVIDENCE · LOCAL REVIEW',content:`<h1 class="page-title">Fairness &amp; equity</h1><div class="view-tabs" role="group" aria-label="Fairness analysis tabs">${tabs}</div><section data-runtime-comparison-host aria-label="Comparison results"></section>`});
  const gaSection=entry.id==='quantum-overview'?'overview':entry.id==='quantum-explorer'?'explorer':'insights';
  const gaInsights=entries.filter(item=>item.definition.projectKey==='GA'&&!['quantum-overview','quantum-explorer'].includes(item.id));
  const gaNavigation=`<nav class="section-tabs" aria-label="Workspace section">${[['overview','Overview'],['explorer','Execution explorer'],['insights','Insights']].filter(([key])=>key==='insights'?gaInsights.length:controller.entries.has('quantum-'+key)).map(([key,label])=>`<button data-runtime-section="${key}" class="${key===gaSection?'selected':''}" ${key===gaSection?'aria-current="page"':''}>${label}</button>`).join('')}<small>One prepared selection · five linked views</small></nav>${gaSection==='insights'?`<div class="view-tabs" role="group" aria-label="Analysis view">${gaInsights.map(item=>`<button type="button" data-runtime-analysis="${esc(item.id)}" class="${item.id===entry.id?'selected':''}" aria-pressed="${item.id===entry.id}">${esc(item.definition.label??item.id)}</button>`).join('')}</div>`:''}`;
  const error=entry.error?`<section class="card" role="alert"><h2>This analysis is unavailable</h2><p>${esc(entry.error.message)}</p><p>Other analyses remain independent. No substitute observations.</p><button data-runtime-retry>Retry this analysis</button></section>`:'';
  let body=error||(entry.status==='pending'?`<section class="card" role="status"><h2>${entry.selectedDatasetId?'Selected analysis unavailable':'Prepared products pending'}</h2><p>${esc(entry.pendingReason)}</p><button data-runtime-retry>Refresh dataset catalog</button></section>`:'<section class="card" role="status">Resolving prepared evidence for this analysis…</section>');
  if(entry.explorer){
    try{body=entry.explorer.render();}
    catch(renderError){body=`<section class="card" role="alert"><h2>Analysis rendering unavailable</h2><p>${esc(renderError.message)}</p><p>No substitute figure is displayed. Other analyses remain available through navigation.</p><button data-runtime-retry>Retry this analysis</button></section>`;}
  }
  if(project==='CSCI739'&&entry.status==='pending'){
    const course=entry.catalog?.datasets?.find(row=>row.pipeline?.schema==='csci739-study-pipeline/v1');
    if(course){
      const query=new URLSearchParams({pipelineSource:'git',dataset:course.datasetId,datasetProject:'CSCI739'});
      body+=`<section class="card"><h2>Completed CSCI739 fidelity study</h2><p>${esc(course.label)}. Open the separate course evaluation with qualified simulator targets and matched held-out predictions.</p><a class="primary" href="index.html?${esc(query.toString())}#kernel/response">Open evaluated CSCI739 study</a></section>`;
    }
  }
  const presentationSupported=['DSCI602','CSCI739'].includes(project)&&!!entry.adapter?.workspace,presentation=presentationSupported&&entry.adapter.workspace.presentation===true;
  const projectNavigation=project==='GA'?gaNavigation:presentationSupported?`<div class="r13-tools"><div class="r13-evidence-access" role="group" aria-label="Fairness analysis tabs">${tabs}</div><button type="button" data-presentation aria-pressed="${presentation}">${presentation?'Exit presentation':'Presentation mode'}</button></div>`:`<div class="view-tabs" role="group" aria-label="Analysis view">${tabs}</div>`;
  const configuration=presentation?'':settingsHTML(entry,{datasetMode,sourceSettings});
  const grouping=presentation||project==='GA'||['interactions','spectrum'].includes(entry.definition.analysisKey)?'':localSettingsHTML(entry,controller);
  if(project==='GA'&&entry.explorer){body+=localSettingsHTML(entry,controller);if(entry.adapter?.kind==='quantum'&&entry.analysis?.snapshot().result?.available)body+=reviewerFindingsHTML(entry);}
  if(entry.definition.analysisKey==='spectrum'){
    const controls=presentation?'':localSettingsHTML(entry,controller);
    const slot='<div data-runtime-spectrum-grouping></div>';
    body=body.includes(slot)?body.replace(slot,controls):body+(controls?`<div class="sf-local-grouping">${controls}</div>`:'');
  }
  if(entry.definition.analysisKey==='learning'){
    const selector=presentation?'':learningGroupHTML(entry,controller);
    const slot='<div data-runtime-learning-grouping></div>';
    body=body.includes(slot)?body.replace(slot,selector):body+(selector?`<div class="sci-learning-controls">${selector}</div>`:'');
  }
  if(entry.definition.analysisKey==='interactions'){
    const controls=presentation?'':localSettingsHTML(entry,controller);
    const slot='<div data-runtime-policy-grouping></div>';
    body=body.includes(slot)?body.replace(slot,controls):body+(controls?`<div class="sci-policy-footer">${controls}</div>`:'');
  }
  return shellHTML({navigation,home:controller.homeHref,presentationSupported,presentation,breadcrumb:`Research / ${project} / ${entry.definition.label}`,
    tag:testMode?'TEST MODE · PREPARED DATASET SAMPLES':entry.handle?.metadata.synthetic?'EXAMPLE DATA · NOT SELECTED PIPELINE RESULTS':'PREPARED EVIDENCE · LOCAL REVIEW',
    content:`${testMode?'<p class="review-tag" role="note">TEST MODE · Copied prepared dataset · Original values and source references retained.</p>':entry.handle?.metadata.synthetic?'<p class="review-tag" role="note">ONE EXAMPLE DATASET · Previous working dashboard sample. Demonstration only; these charts do not report results for a selected research pipeline.</p>':''}<h1 class="page-title">${esc(names[project]??project)}</h1>${analysisStatusHTML(entry,{sourceSettings})}${['DSCI602','GA'].includes(project)?configuration+projectNavigation:projectNavigation+configuration}${grouping}${project==='CSCI739'&&!presentation?'<div data-saved-experiment-host></div>':''}${entry.explorer?error:''}${body}<div data-runtime-inspection></div><footer class="footer">Version-pinned evidence · no raw preparation or persistent datasets in this application.</footer>`});
}

function reviewerSourcePreview(source={}){
  const {datasetId,revision,role,sourceId,sourceSha256,settings,memberLocators=[]}=source;
  return {datasetId,revision,role,sourceId,sourceSha256,settings,memberLocatorCount:memberLocators.length,exampleMemberLocators:memberLocators.slice(0,3),inspection:'Use the chart Source controls for the full exact member support and weights.'};
}
function reviewerFindingsHTML(entry){
  const displayed=entry.adapter.routingModel?.presentationPanels?.().panels?.find(panel=>panel.visible!==false)?.model??entry.adapter.workspace.m;
  const descriptors=routingReviewInsights(displayed,{metadata:entry.handle.metadata});
  if(!descriptors.length)return '';
  return `<details class="card ga-review-findings"><summary>What the selected evidence helps answer · paper feedback</summary><div class="ga-review-grid">${descriptors.map(item=>`<section><h3>${esc(item.title)}</h3><p><strong>${esc(item.finding)}</strong></p><p>${esc(item.evidence)}</p><p class="plot-note">${esc(item.limitation)}</p><details><summary>Calculations, selected source and paper references</summary><ul>${(item.reference?.paper??[]).map(ref=>`<li>${esc(ref.id)} · <a href="${esc(ref.href)}" target="_blank" rel="noopener">${esc(ref.label)}</a> · ${esc(ref.path)} · line ${esc(ref.line)} · revision ${esc(String(ref.revision??'').slice(0,12))}</li>`).join('')}</ul><pre>${esc(JSON.stringify({values:item.values,source:reviewerSourcePreview(item.reference?.source)},null,2))}</pre></details></section>`).join('')}</div></details>`;
}

export class DashboardView {
  render(controller){return dashboardHTML(controller);}
  errorHTML(error){return `<section class="card" role="alert">${esc(error.message)}</section>`;}
  inspectionHTML(inspection){return `<section class="card"><h2>Source evidence</h2><pre>${esc(JSON.stringify(inspection,null,2))}</pre><button data-runtime-close-inspection>Close</button></section>`;}
  exportUnavailableHTML({scope,error,revision}){return `<section class="card" role="alert"><h2>Requested export scope unavailable</h2><p>A pinned export for ${esc(scope)} is unavailable: ${esc(error.message)}. No file was downloaded.</p><p>You can download the prepared records selected by this analysis’s applied Configuration / Settings at dataset revision ${esc(revision)}. This includes settings and provenance; it does not apply evaluator search, a single-evaluator drill-down, illustrative values or view-local metric choices.</p><button data-runtime-export-applied>Download exact applied selection</button><button data-runtime-close-inspection>Close</button></section>`;}
}
