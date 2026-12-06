import {catalogComparisonReadout} from './fairness-view.mjs';
import {fairnessDiagnosticReadout,fairnessDiagnosticDisclosure} from './scientific-view.mjs';
import {spectrumPointReadout,spectrumPointSummary} from './spectrum-fairness-view.mjs';
// Preserved R13 presentation interactions. Collection, queries, exports and
// navigation remain injected owners; this module never opens a dataset.
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const contextAxes = {source_collection:'population',frames:'horizon',allocator:'allocator',base_frames:'baseFrames',frame_step:'frameStep',runs:'scheduleSize',cap_type:'replay',env_type:'environment',block:'block'};
const scientificAxes = {threatId:'threat',learningTopology:'topology',learningNetworkScale:'networkScale',learningAllocator:'allocator',learningReplay:'replay',learningMultiplier:'capacity',learningHorizon:'horizon',learningBlock:'block',learningEnvironment:'environment',interactionCollection:'population',interactionAllocator:'allocator',interactionThreatId:'threat',interactionPolicyId:'policy',interactionReplay:'replay',interactionScale:'capacity'};
const spectrumAxes = {tier:'tier',replay:'replay',scale:'capacity',allocator:'allocator',threat:'threat',horizon:'horizon',model:'policy'};

export function bindLegacyInteractions({root,workspace,render,loadSelection,handleNavigation = () => false,onSettingsChange = () => {}} = {}) {
  if (!root?.addEventListener || !workspace || typeof render !== 'function' || typeof loadSelection !== 'function') throw new TypeError('Root, workspace, renderer and selection loader are required.');
  const doc = root.ownerDocument;
  const Controller = doc?.defaultView?.AbortController ?? AbortController;
  const controller = new Controller(), listeners = [];
  let disposed = false, lastFocus = null, dialog = null, fairnessTooltip = null, catalogTooltip = null, spectrumTooltip = null;
  let routingTooltip = null, routingPoint = null, routingDescription = null;
  const m = workspace.m;
  const projection = workspace.experiments ?? workspace.experimentProjection ??
    [m,workspace.scientific,workspace.fairness,workspace.serviceAnalysis,workspace.kernel,workspace.spectrum].find(model=>model?.experimentProjection)?.experimentProjection;
  const listen = (target,type,fn,capture=false) => {
    if (!target?.addEventListener) return;
    target.addEventListener(type,fn,{capture,signal:controller.signal});
    listeners.push(()=>target.removeEventListener(type,fn,capture));
  };
  const redraw = () => { if (!disposed) render(); };
  const focus = (selector,match = () => true) => [...(root.querySelectorAll?.(selector) ?? [])].find(match)?.focus?.({preventScroll:true});
  const claim = event => { event.legacyAnalysisHandled = true; event.stopImmediatePropagation?.(); };
  const closeMenus = (except=null) => root.querySelectorAll?.('.multi[open]').forEach(menu=>{if(menu!==except)menu.open=false;});
  const closeDialog = () => { dialog?.remove(); dialog=null; lastFocus?.focus?.(); lastFocus=null; };
  const openDialog = (title,body,notice='') => {
    if (!doc?.createElement || disposed) return false;
    closeDialog(); lastFocus=doc.activeElement;
    dialog=doc.createElement('div'); dialog.className='dialog-backdrop';
    const titleId=`analysis-inspector-${Math.random().toString(36).slice(2)}`;
    dialog.innerHTML=`<section class="dialog" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1"><div class="dialog-head"><h2 id="${titleId}">${esc(title)}</h2><button data-close-dialog aria-label="Close inspector">Close ×</button></div>${notice?`<p>${esc(notice)}</p>`:''}${body}</section>`;
    root.append(dialog); dialog.querySelector('[data-close-dialog]')?.focus(); return true;
  };
  const showDialog=(title,payload,notice='')=>openDialog(title,`<pre>${esc(JSON.stringify(payload,null,2))}</pre>`,notice);
  const inspect = (title,get,notice) => { try { return showDialog(title,get(),notice); } catch(error) { return showDialog('Source evidence unavailable',{message:error.message}); } };
  const navigate = (type,value,event,extra={}) => handleNavigation({type,value,event,...extra});
  const sharedChange = (axis,value,event) => {
    if (!projection) return false;
    claim(event); projection.setDraft(axis,value==='all'?'__all__':value); redraw();
    onSettingsChange();
    focus('[data-experiment-filter]',el=>el.dataset.experimentFilter===axis); return true;
  };
  const load = (engine,event) => {
    claim(event);
    // View-local metric/tool drafts retain their original domain validation.
    engine?.applyDraft?.();
    Promise.resolve().then(()=>{if(!disposed)return loadSelection({signal:controller.signal});})
      .then(()=>redraw(),error=>{if(!disposed&&error.name!=='AbortError')showDialog('Selection unavailable',{message:error.message});});
  };
  const selectPoint = (element,kind) => {
    if (!m) return false;
    let changed=false,selector,match;
    if(kind==='medium') { const {mediumThreat:threat,mediumPolicy:policy}=element.dataset; changed=m.selectMedium(threat,policy); selector='[data-medium-threat]'; match=el=>el.dataset.mediumThreat===threat&&el.dataset.mediumPolicy===policy&&el.tagName===element.tagName; }
    if(kind==='fingerprint') { const {fingerprintThreat:threat,fingerprintPolicy:policy}=element.dataset; changed=m.selectFingerprint(threat,policy); selector='[data-fingerprint-threat]'; match=el=>el.dataset.fingerprintThreat===threat&&el.dataset.fingerprintPolicy===policy; }
    if(kind==='replay') { const capacity=Number(element.dataset.replayCoordinate),policy=element.dataset.replayPolicy; changed=m.selectReplayCoordinate(capacity); selector='[data-replay-coordinate]'; match=el=>Number(el.dataset.replayCoordinate)===capacity&&el.dataset.replayPolicy===policy; }
    if(kind==='horizon') { changed=m.selectResponseFrame(Number(element.dataset.responseFrame)); selector='[data-response-frame]'; match=el=>el.dataset.responseFrame===element.dataset.responseFrame&&el.dataset.responsePolicy===element.dataset.responsePolicy; }
    if(changed){redraw();focus(selector,match);}return changed;
  };

  function click(event) {
    hideFairnessTooltip();hideCatalogTooltip();hideSpectrumTooltip();hideRoutingTooltip();
    const target=event.target, closest=selector=>target?.closest?.(selector);
    let el;
    if((el=closest('[data-fairness-details]'))){claim(event);const comparison=JSON.parse(el.getAttribute('data-fairness-details'));openDialog('Fairness comparison details',`<div class="sci-fairness-readout">${fairnessDiagnosticReadout(comparison)}</div>`);return;}
    for(const [attribute,owner,title,notice] of [
      ['scientificSource',workspace.scientific,'Recorded scientific source'],
      ['serviceSource',workspace.serviceAnalysis,'Reservation source evidence'],
      ['spectrumSource',workspace.spectrum,'Spectrum model / reward source evidence'],
      ['kernelSource',workspace.kernel,'Quantum-kernel evidence',workspace.kernel?.data?.schema==='csci739-kernel-evaluation/v1'?'Held-out simulator predictions and measured local runtime from the recorded three-run course study.':'Source readiness is not model evaluation. Illustrative predictions and timings remain explicitly fabricated.'],
      ['fairnessSource',workspace.fairness,'DSCI602 original evidence','Reservation access is not physical delivery; preparation is not renewed scientific acceptance.']
    ]) {
      const attr='data-'+attribute.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
      if((el=closest(`[${attr}]`))&&owner){claim(event);inspect(title,()=>owner.source(el.dataset[attribute]),notice);return;}
    }
    if((el=closest('[data-response-source-frame]'))&&m){claim(event);inspect('Recorded horizon source evidence',()=>m.responseHorizonSource(Number(el.dataset.responseSourceFrame),el.dataset.responseSourcePolicy??null));return;}
    for(const [selector,kind] of [['[data-response-frame]','horizon'],['[data-medium-threat]','medium'],['[data-fingerprint-threat]','fingerprint'],['[data-replay-coordinate]','replay']])if((el=closest(selector))&&m){claim(event);selectPoint(el,kind);return;}
    if((el=closest('[data-service-chart-view]'))&&workspace.serviceAnalysis?.setChartView){claim(event);const mode=el.dataset.serviceChartView;workspace.serviceAnalysis.setChartView(mode);redraw();focus('[data-service-chart-view]',next=>next.dataset.serviceChartView===mode);return;}
    if((el=closest('[data-scientific-window]'))&&workspace.scientific){claim(event);workspace.scientific.setState('selectedWindow',el.dataset.scientificWindow);redraw();focus('[data-scientific-window]',next=>next.dataset.scientificWindow===el.dataset.scientificWindow);return;}
    if((el=closest('[data-spectrum-zoom]'))&&workspace.spectrum){
      claim(event);const replay=el.dataset.spectrumZoom;
      workspace.spectrum.setNormalizedZoom(el.getAttribute('aria-pressed')==='true'?1:2);redraw();
      focus('[data-spectrum-zoom]',next=>next.dataset.spectrumZoom===replay);return;
    }
    if((el=closest('[data-spectrum-normalize]'))&&workspace.spectrum){
      claim(event);if(el.disabled)return;const replay=el.dataset.spectrumNormalize;
      workspace.spectrum.setNormalization(el.getAttribute('aria-pressed')!=='true');redraw();
      focus('[data-spectrum-normalize]',next=>next.dataset.spectrumNormalize===replay);return;
    }
    if((el=closest('[data-spectrum-replay-toggle]'))&&workspace.spectrum){
      claim(event);const mode=el.dataset.spectrumReplayToggle;
      workspace.spectrum.setReplayVisibility(mode,el.getAttribute('aria-pressed')!=='true');redraw();
      focus('[data-spectrum-replay-toggle]',next=>next.dataset.spectrumReplayToggle===mode);return;
    }
    if((el=closest('[data-scientific-replay-toggle]'))&&workspace.scientific){
      claim(event);const mode=el.dataset.scientificReplayToggle,hidden=new Set(workspace.scientific.state.hiddenReplays??['T']);
      if(hidden.has(mode))hidden.delete(mode);else hidden.add(mode);
      workspace.scientific.setState('hiddenReplays',[...hidden]);redraw();
      focus('[data-scientific-replay-toggle]',next=>next.dataset.scientificReplayToggle===mode);return;
    }
    if((el=closest('[data-analysis-pipeline]'))&&m){claim(event);const pipeline=m.bundle.pipelines?.find(item=>item.id===el.dataset.analysisPipeline);if(!pipeline)return showDialog('Pipeline unavailable',{message:'Requested analysis pipeline is not registered.'});if(pipeline.collectionId&&m.bundle.collections[pipeline.collectionId]){projection?.setDraft('population','endpoint:'+pipeline.collectionId);navigate('scientific-view','interactions',event);redraw();}else inspect('Pipeline lineage and source quality',()=>pipeline,'This lineage artifact is not an additional independent population.');return;}
    const b=closest('button'); if(!b)return;
    const has=attribute=>b.hasAttribute(attribute);
    if(has('data-close-dialog')){claim(event);closeDialog();return;}
    for(const [attribute,type] of [['view','view'],['domain','domain'],['section','section'],['fairnessPanel','fairness-panel'],['scientificView','scientific-view']])if(b.dataset[attribute]){claim(event);navigate(type,b.dataset[attribute],event);return;}
    if(has('data-experiment-clear')){claim(event);projection?.clearDraft();redraw();return;}
    if(has('data-experiment-load')||has('data-load'))return load(null,event);
    for(const [attribute,engine] of [['scientific',workspace.scientific],['service',workspace.serviceAnalysis],['spectrum',workspace.spectrum],['fairness',workspace.fairness],['kernel',workspace.kernel]]) {
      if(has(`data-${attribute}-load`)&&engine)return load(engine,event);
      if(has(`data-${attribute}-export`)){claim(event);navigate('export',attribute,event,{kind:attribute,mode:engine?.state?.mode});return;}
    }
    if(has('data-presentation')){claim(event);workspace.presentation=!workspace.presentation;redraw();return;}
    if(b.dataset.kernelCondition&&workspace.kernel?.data?.schema==='csci739-kernel-evaluation/v1'){
      const condition=JSON.parse(b.dataset.kernelCondition);
      if(workspace.kernel.validatedSetting('coverage',condition.coverage)===undefined||workspace.kernel.validatedSetting('noise',condition.noise)===undefined)return;
      claim(event);workspace.kernel.setState('coverage',condition.coverage);workspace.kernel.setState('noise',condition.noise);redraw();onSettingsChange(workspace.kernel);return;
    }
    if(b.dataset.kernelScreen&&workspace.kernel){claim(event);workspace.kernel.setState('screen',b.dataset.kernelScreen);redraw();return;}
    if(b.dataset.kernelMode&&workspace.kernel){claim(event);workspace.kernel.setState('mode',b.dataset.kernelMode);redraw();return;}
    if(b.dataset.kernelMethod&&workspace.kernel){claim(event);workspace.kernel.toggleDraftMethod(b.dataset.kernelMethod);redraw();return;}
    if(has('data-kernel-all')&&workspace.kernel){claim(event);workspace.kernel.allDraftMethods();redraw();return;}
    if(b.dataset.fairnessScreen&&workspace.fairness){claim(event);workspace.fairness.setState('screen',b.dataset.fairnessScreen);redraw();return;}
    if(b.dataset.fairnessComparison&&workspace.fairness){claim(event);workspace.fairness.setDraft('comparison',b.dataset.fairnessComparison);redraw();return;}
    if(has('data-medium-source')&&m){claim(event);inspect('Original-block comparison inputs',()=>{const row=m.selectedMedium;return row?m.mediumSource(row.threat,row.policy.id):null;},'Separate original-block collection; percentage-point gaps are descriptive.');return;}
    if(has('data-fingerprint-source')&&m){claim(event);inspect('Source-derived fingerprint inputs',()=>m.fingerprintSource(),'Differences are percentage points, not relative percentages or causal effects.');return;}
    if(b.dataset.source&&m){claim(event);inspect('Original source inspector',()=>{const [tid,policy,capacity,comparison]=JSON.parse(b.dataset.source),threat=tid==='__overall__'?m.overall:m.data.threats.find(item=>item.id===tid);return comparison?m.pairSource(threat,comparison,policy,capacity):m.source(threat,policy,capacity);},'Historical source support does not establish current execution state or scientific acceptance.');return;}
    if(b.dataset.info&&m){claim(event);inspect('Source and interpretation boundary',()=>({source:{notice:m.data.notice,context:m.data.context,reference:m.data.reference,sources:m.data.sources,coverage:m.coverageText},notebook:{recipe:m.data.aggregationSemantics??'Equal-weight mean of per-threat means; every selected threat is required.',sources:m.data.sources},review:{boundary:'Historical descriptive displays; source families and original blocks never pool.',sources:m.data.sources}})[b.dataset.info]);return;}
    if((b.dataset.all||b.dataset.none)&&m){claim(event);const key=b.dataset.all||b.dataset.none;m.draft[key]=b.dataset.none?[]:key==='capacities'?[...m.data.capacities]:m.data[key].map(item=>item.id);redraw();return;}
    for(const [attribute,method]of [['data-explorer-reset','resetExplorer'],['data-explorer-page','setExplorerPage']])if(has(attribute)&&typeof workspace[method]==='function'){claim(event);workspace[method](b.getAttribute(attribute));redraw();return;}
    if(has('data-evaluator')&&workspace.catalog&&workspace.workspaceViews){claim(event);inspect(workspace.catalog.mode==='prepared-routing'?'Prepared routing record':'Historical evaluator',()=>workspace.catalog.evidence(b.dataset.evaluator));return;}
    if(has('data-collection-source')&&workspace.workspaceViews){claim(event);inspect('Chart collection provenance',()=>workspace.workspaceViews.collection(b.dataset.collectionSource));return;}
    if(has('data-explorer-export')||has('data-evaluator-export')){claim(event);navigate('export',has('data-explorer-export')?'explorer':'evaluator',event,{recordId:b.dataset.evaluatorExport});}
  }

  function change(event) {
    const el=event.target; if(!el?.hasAttribute)return;
    const has=attr=>el.hasAttribute(attr);
    if(has('data-experiment-filter'))return sharedChange(el.dataset.experimentFilter,el.value,event);
    if(has('data-context')&&contextAxes[el.dataset.context])return sharedChange(contextAxes[el.dataset.context],el.dataset.context==='source_collection'?'endpoint:'+el.value:el.value,event);
    if(has('data-temporal-pipeline'))return sharedChange('population',projection?.populationForTemporal(el.value),event);
    if(has('data-scientific-setting')){const key=el.getAttribute('data-scientific-setting'),axis=scientificAxes[key]??(key.startsWith('interactionContext:')?contextAxes[key.slice(19)]:null);if(axis)return sharedChange(axis,key==='interactionCollection'?'endpoint:'+el.value:el.value,event);}
    if(has('data-spectrum-setting')&&spectrumAxes[el.getAttribute('data-spectrum-setting')])return sharedChange(spectrumAxes[el.getAttribute('data-spectrum-setting')],el.value,event);
    if(has('data-service-setting')&&el.getAttribute('data-service-setting')==='catalog'||has('data-fairness-setting')&&el.getAttribute('data-fairness-setting')==='catalog'||has('data-fairness-catalog'))return sharedChange('catalog',el.value,event);
    if(has('data-medium-scope')&&m){claim(event);m.setMediumScope(el.value);redraw();return;}
    if(has('data-threat-scope'))return sharedChange('threat',el.value,event);
    if(has('data-scale-scope'))return sharedChange('capacity',el.value,event);
    if(has('data-explorer-filter')){const axis={foundation:'tier',replay:'replay',capacity:'capacity',allocator:'allocator',environment:'environment'}[el.dataset.explorerFilter];if(axis)return sharedChange(axis,el.value,event);}
    for(const [attribute,engine]of [['scientific',workspace.scientific],['service',workspace.serviceAnalysis],['fairness',workspace.fairness],['kernel',workspace.kernel],['spectrum',workspace.spectrum]])if(has(`data-${attribute}-setting`)&&engine){claim(event);engine.setDraft(el.getAttribute(`data-${attribute}-setting`),el.value);redraw();onSettingsChange(engine);return;}
    if(has('data-fairness-classes')&&workspace.fairness){claim(event);workspace.fairness.setDraft('classes',el.value);redraw();onSettingsChange(workspace.fairness);return;}
    if(!m)return;
    if(has('data-response-metric')){claim(event);if(m.setResponseMetric?.(el.value))redraw();return;}
    const local=has('data-medium-reference')||el.dataset.mediumInspect||el.dataset.fingerprintInspect||el.dataset.select||has('data-focus')||has('data-coordinate')||has('data-gap-scope')||has('data-contrast');
    if(!local)return;
    claim(event);
    if(has('data-medium-reference'))m.setMediumReference(el.value);
    else if(el.dataset.mediumInspect){const row=m.selectedMedium,axis=el.dataset.mediumInspect;if(row)m.selectMedium(axis==='threat'?el.value:row.threat.id,axis==='policy'?el.value:row.policy.id);}
    else if(el.dataset.fingerprintInspect){const row=m.selectedFingerprint,axis=el.dataset.fingerprintInspect;if(row)m.selectFingerprint(axis==='threat'?el.value:row.threat.id,axis==='policy'?el.value:row.policy.id);}
    else if(el.dataset.select){const key=el.dataset.select,value=key==='capacities'?Number(el.value):el.value,selected=new Set(m.draft[key]);el.checked?selected.add(value):selected.delete(value);m.draft[key]=key==='capacities'?m.data.capacities.filter(value=>selected.has(value)):m.data[key].map(item=>item.id).filter(value=>selected.has(value));}
    else if(has('data-focus'))m.focus=el.value;
    else if(has('data-coordinate'))m.coordinate=Number(el.value);
    else if(has('data-gap-scope'))m.setGapPolicyScope(el.value);
    else if(has('data-contrast'))m.contrast=el.value;
    else return;
    redraw();
  }

  const hideFairnessTooltip=()=>{if(fairnessTooltip)fairnessTooltip.hidden=true;};
  const moveFairnessTooltip=event=>{
    if(!fairnessTooltip||fairnessTooltip.hidden)return;
    const rect=event.target?.getBoundingClientRect?.(),view=doc?.defaultView,width=view?.innerWidth??1024,height=view?.innerHeight??768;
    const x=Number.isFinite(event.clientX)?event.clientX:rect?.left??12,y=Number.isFinite(event.clientY)?event.clientY:rect?.bottom??12;
    const size=fairnessTooltip.getBoundingClientRect();
    fairnessTooltip.style.left=Math.max(8,Math.min(x+16,width-size.width-8))+'px';
    fairnessTooltip.style.top=Math.max(8,Math.min(y+16,height-size.height-8))+'px';
  };
  const inspectFairness=event=>{
    const point=event.target?.closest?.('[data-fairness-diagnostic]');if(!point)return;
    const plot=point.closest('.sci-fairness-plot'),readout=plot?.querySelector('[data-fairness-readout]');if(!readout)return;
    const comparison=JSON.parse(point.getAttribute('data-fairness-diagnostic'));
    if(readout.dataset.activeComparison!==point.getAttribute('data-fairness-diagnostic')){
      readout.innerHTML=fairnessDiagnosticDisclosure(comparison);readout.dataset.activeComparison=point.getAttribute('data-fairness-diagnostic');
      plot.querySelectorAll('[data-fairness-diagnostic]').forEach(mark=>mark.classList.toggle('sci-diagnostic-active',mark===point));
    }
    if(!fairnessTooltip?.isConnected){fairnessTooltip=doc.createElement('div');fairnessTooltip.className='sci-fairness-tooltip';fairnessTooltip.setAttribute('role','tooltip');root.append(fairnessTooltip);}
    fairnessTooltip.innerHTML=fairnessDiagnosticReadout(comparison,{compact:true});fairnessTooltip.hidden=false;moveFairnessTooltip(event);
  };
  const hideCatalogTooltip=()=>{if(catalogTooltip)catalogTooltip.hidden=true;};
  const moveCatalogTooltip=event=>{
    if(!catalogTooltip||catalogTooltip.hidden)return;
    const rect=event.target?.getBoundingClientRect?.(),view=doc?.defaultView,width=view?.innerWidth??1024,height=view?.innerHeight??768;
    const x=Number.isFinite(event.clientX)?event.clientX:rect?.left??12,y=Number.isFinite(event.clientY)?event.clientY:rect?.bottom??12,size=catalogTooltip.getBoundingClientRect();
    catalogTooltip.style.left=Math.max(8,Math.min(x+16,width-size.width-8))+'px';catalogTooltip.style.top=Math.max(8,Math.min(y+16,height-size.height-8))+'px';
  };
  const inspectCatalog=event=>{
    const cell=event.target?.closest?.('[data-catalog-comparison]');if(!cell)return;
    const comparison=JSON.parse(cell.getAttribute('data-catalog-comparison')),policyId=event.target?.closest?.('[data-catalog-policy]')?.getAttribute('data-catalog-policy'),measure=event.target?.closest?.('[data-catalog-measure]')?.getAttribute('data-catalog-measure');
    if(!catalogTooltip?.isConnected){catalogTooltip=doc.createElement('div');catalogTooltip.className='fd-catalog-tooltip';catalogTooltip.setAttribute('role','tooltip');root.append(catalogTooltip);}
    catalogTooltip.innerHTML=catalogComparisonReadout(comparison,{policyId,measure});catalogTooltip.hidden=false;moveCatalogTooltip(event);
  };
  const hideSpectrumTooltip=()=>{if(spectrumTooltip)spectrumTooltip.hidden=true;};
  const moveSpectrumTooltip=event=>{
    if(!spectrumTooltip||spectrumTooltip.hidden)return;
    const rect=event.target?.getBoundingClientRect?.(),view=doc?.defaultView,width=view?.innerWidth??1024,height=view?.innerHeight??768,x=Number.isFinite(event.clientX)?event.clientX:rect?.left??12,y=Number.isFinite(event.clientY)?event.clientY:rect?.bottom??12,size=spectrumTooltip.getBoundingClientRect();
    spectrumTooltip.style.left=Math.max(8,Math.min(x+16,width-size.width-8))+'px';spectrumTooltip.style.top=Math.max(8,Math.min(y+16,height-size.height-8))+'px';
  };
  const inspectSpectrum=event=>{
    const point=event.target?.closest?.('[data-spectrum-point],[data-spectrum-comparison]');if(!point)return;
    const panel=point.closest('[data-spectrum-chart-panel]'),readout=panel?.querySelector('[data-spectrum-readout]');if(!readout)return;
    const encoded=point.getAttribute('data-spectrum-point')??point.getAttribute('data-spectrum-comparison'),descriptor=JSON.parse(encoded);
    if(readout.dataset.activePoint!==encoded){readout.innerHTML=spectrumPointReadout(descriptor);readout.dataset.activePoint=encoded;const label=panel.querySelector('[data-spectrum-readout-label]');if(label)label.textContent=spectrumPointSummary(descriptor);}
    panel.querySelectorAll('[data-spectrum-point],[data-spectrum-comparison]').forEach(mark=>mark.classList.toggle('sf-point-active',mark===point));
    if(doc?.createElement){if(!spectrumTooltip?.isConnected){spectrumTooltip=doc.createElement('div');spectrumTooltip.className='sf-spectrum-tooltip';spectrumTooltip.setAttribute('role','tooltip');root.append(spectrumTooltip);}spectrumTooltip.innerHTML=spectrumPointReadout(descriptor,{compact:true});spectrumTooltip.hidden=false;moveSpectrumTooltip(event);}
  };
  const hideRoutingTooltip=()=>{
    if(routingTooltip)routingTooltip.hidden=true;
    if(routingPoint){if(routingDescription===null)routingPoint.removeAttribute('aria-describedby');else routingPoint.setAttribute('aria-describedby',routingDescription);}
    routingPoint=null;routingDescription=null;
  };
  const moveRoutingTooltip=event=>{
    if(!routingTooltip||routingTooltip.hidden)return;
    const rect=routingPoint?.getBoundingClientRect?.(),view=doc?.defaultView,width=view?.innerWidth??1024,height=view?.innerHeight??768;
    const x=Number.isFinite(event.clientX)?event.clientX:rect?.right??12,y=Number.isFinite(event.clientY)?event.clientY:rect?.bottom??12,size=routingTooltip.getBoundingClientRect();
    routingTooltip.style.left=Math.max(8,Math.min(x+16,width-size.width-8))+'px';
    routingTooltip.style.top=Math.max(8,Math.min(y+16,height-size.height-8))+'px';
  };
  const inspectRouting=event=>{
    const point=event.target?.closest?.('[data-routing-point]');if(!point||!doc?.createElement)return;
    let details;try{details=JSON.parse(point.getAttribute('data-routing-point'));}catch{hideRoutingTooltip();return;}
    if(point!==routingPoint){hideRoutingTooltip();routingPoint=point;routingDescription=point.getAttribute('aria-describedby');}
    if(!routingTooltip?.isConnected){routingTooltip=doc.createElement('div');routingTooltip.className='routing-point-tooltip';routingTooltip.id='routing-point-tooltip-'+Math.random().toString(36).slice(2);routingTooltip.setAttribute('role','tooltip');root.append(routingTooltip);}
    const value=number=>Number.isFinite(number)?number.toLocaleString('en-US',{maximumFractionDigits:4}):'Unavailable';
    routingTooltip.innerHTML=`<strong>${esc(details.policy)} · ${esc(details.coordinate)}</strong><p><b>${esc(details.metric)}: ${esc(value(details.value))} ${esc(details.unit)}</b></p><p>Performance: ${esc(value(details.efficiency))}% · Oracle gap: ${esc(value(details.gap))}%</p><p>${[details.threat,details.allocator,details.replay].filter(Boolean).map(esc).join(' · ')}</p>${Number.isFinite(details.support?.available)&&Number.isFinite(details.support?.expected)?`<p>Source support: ${details.support.available} / ${details.support.expected} compatible strata</p>`:''}<p>${esc(details.formula)}</p>${details.calculator?`<p>Native: ${esc(details.calculator.method)} · ${esc(details.calculator.sourceSha256?.slice(0,12))}</p>`:''}`;
    routingTooltip.hidden=false;point.setAttribute('aria-describedby',[routingDescription,routingTooltip.id].filter(Boolean).join(' '));moveRoutingTooltip(event);
  };
  const inspectReplay = event => { const frame=event.target?.closest?.('[data-response-frame]'),point=event.target?.closest?.('[data-replay-coordinate]'),readout=root.querySelector?.('.replay-readout'),charts=workspace.charts;if(!readout||!charts)return;if(frame)readout.innerHTML=charts.horizonReadout(Number(frame.dataset.responseFrame),true);else if(point)readout.innerHTML=charts.readout(Number(point.dataset.replayCoordinate),true); };
  const keyboard = event => {
    if(event.key!=='Enter'&&event.key!==' ')return;
    const point=event.target?.closest?.('[data-scientific-source],[data-service-source],[data-spectrum-source],[data-fairness-source],[data-kernel-source],[data-scientific-window],[data-response-source-frame],[data-response-frame],[data-medium-threat],[data-fingerprint-threat],[data-replay-coordinate]');
    if(point&&point.tagName?.toLowerCase()!=='button'){event.preventDefault();click({...event,target:point,stopImmediatePropagation:()=>event.stopImmediatePropagation?.()});}
  };
  listen(root,'click',click);
  listen(root,'change',change,true);
  listen(root,'keydown',keyboard);
  listen(root,'pointerover',inspectSpectrum);
  listen(root,'focusin',inspectSpectrum);
  listen(root,'pointermove',moveSpectrumTooltip);
  listen(root,'pointerout',event=>{if(event.target?.closest?.('[data-spectrum-point],[data-spectrum-comparison]')&&!event.relatedTarget?.closest?.('[data-spectrum-point],[data-spectrum-comparison]'))hideSpectrumTooltip();});
  listen(root,'focusout',hideSpectrumTooltip);
  listen(doc,'scroll',hideSpectrumTooltip,true);
  listen(root,'pointerover',inspectCatalog);
  listen(root,'focusin',inspectCatalog);
  listen(root,'pointermove',moveCatalogTooltip);
  listen(root,'pointerout',event=>{if(event.target?.closest?.('[data-catalog-comparison]')&&!event.relatedTarget?.closest?.('[data-catalog-comparison]'))hideCatalogTooltip();});
  listen(root,'focusout',hideCatalogTooltip);
  listen(doc,'scroll',hideCatalogTooltip,true);
  listen(root,'pointerover',inspectFairness);
  listen(root,'focusin',inspectFairness);
  listen(root,'pointermove',moveFairnessTooltip);
  listen(root,'pointerout',event=>{if(event.target?.closest?.('[data-fairness-diagnostic]')&&!event.relatedTarget?.closest?.('[data-fairness-diagnostic]'))hideFairnessTooltip();});
  listen(root,'focusout',hideFairnessTooltip);
  listen(doc,'scroll',hideFairnessTooltip,true);
  listen(root,'pointerover',inspectReplay);
  listen(root,'focusin',inspectReplay);
  listen(root,'pointerover',inspectRouting);
  listen(root,'focusin',inspectRouting);
  listen(root,'pointermove',moveRoutingTooltip);
  listen(root,'pointerout',event=>{const point=event.target?.closest?.('[data-routing-point]');if(point&&event.relatedTarget?.closest?.('[data-routing-point]')!==point)hideRoutingTooltip();});
  listen(root,'focusout',hideRoutingTooltip);
  listen(doc,'scroll',()=>{if(routingPoint&&doc.activeElement===routingPoint)moveRoutingTooltip({target:routingPoint});else hideRoutingTooltip();},true);
  listen(doc,'keydown',event=>{if(event.key==='Escape')hideRoutingTooltip();});
  listen(root,'pointerout',event=>{if(event.target?.closest?.('[data-replay-chart]')&&!event.relatedTarget?.closest?.('[data-replay-chart]')){const readout=root.querySelector?.('.replay-readout');if(readout&&workspace.charts)readout.innerHTML=workspace.charts.readout();}});
  listen(root,'submit',event=>{if(event.target?.hasAttribute?.('data-explorer-search')&&workspace.searchExplorer){claim(event);event.preventDefault();workspace.searchExplorer(event.target.querySelector('[name="query"]').value);redraw();}});
  listen(root,'toggle',event=>{if(event.target?.matches?.('.multi')&&event.target.open)closeMenus(event.target);},true);
  listen(doc,'click',event=>closeMenus(event.target?.closest?.('.multi')));
  listen(doc,'keydown',event=>{const modal=dialog?.querySelector?.('.dialog');if(event.key==='Escape'){hideSpectrumTooltip();if(modal)closeDialog();else closeMenus();}if(modal&&event.key==='Tab'){const controls=[...modal.querySelectorAll('button,a,input,select,[tabindex="0"]')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&doc.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&doc.activeElement===last){event.preventDefault();first?.focus();}}});
  return {signal:controller.signal,dispose(){if(disposed)return;disposed=true;controller.abort();listeners.splice(0).forEach(remove=>remove());closeDialog();hideRoutingTooltip();routingTooltip?.remove();routingTooltip=null;fairnessTooltip?.remove();fairnessTooltip=null;catalogTooltip?.remove();catalogTooltip=null;spectrumTooltip?.remove();spectrumTooltip=null;}};
}
