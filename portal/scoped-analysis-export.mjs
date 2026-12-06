// Explicit user exports of retained domain views. Scope is captured at the
// click, then the same pinned prepared query supplies the exact support records.
// Existing domain exporters remain the only scientific calculations here.
import {preparedValueSha256,verifyPreparedRecord,PREPARED_CANONICALIZATION} from './prepared-data-client.mjs';

export const SCOPED_EXPORT_SCHEMA='analysis-scoped-export/v1';
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const aborted=signal=>{if(signal?.aborted)throw Object.assign(new Error('Scoped export cancelled.'),{name:'AbortError'});};
function snapshot(value,maxBytes) {
  // Match the retained JSON download representation, including omission of
  // undefined optional fields. No source records are coerced through this path.
  const encoded=JSON.stringify(value);
  if(encoded===undefined)throw new Error('The requested view did not provide an export payload.');
  if(new TextEncoder().encode(encoded).length>maxBytes)throw new Error('View snapshot exceeds the bounded export size.');
  return freeze(JSON.parse(encoded));
}
function recordIds(contexts,metadata) {
  const result=new Set();
  for(const context of contexts) {
    const ids=Array.isArray(context.recordIds)?context.recordIds:
      Object.hasOwn(metadata.recordBindings??{},context.id)?[context.id]:null;
    if(!ids||!ids.length)throw new Error('The prepared context has no exact observation membership for export: '+context.id);
    for(const id of ids){if(typeof id!=='string'||!Object.hasOwn(metadata.recordBindings??{},id))throw new Error('Export observation is absent from the pinned manifest: '+id);result.add(id);}
  }
  return [...result];
}
function requireModel(model,name){if(!model||typeof model.export!=='function')throw new Error('The requested '+name+' export is not available in this analysis.');return model;}

export function createScopedExport(entry,request={},options={}) {
  const {analysis,adapter,settings}=entry??{},workspace=adapter?.workspace;
  if(!analysis||!workspace||!settings)throw new Error('The requested analysis is not open.');
  const pin=analysis.snapshot();
  if(!['complete','empty'].includes(pin.status)||!pin.metadata?.preparedManifest)throw new Error('Load a complete, manifest-bound selection before exporting this view.');
  if(settings.snapshot().revision!==pin.settings.revision)throw new Error('Applied settings changed; Load comparison before exporting this view.');
  if(adapter.metadata&&adapter.metadata.preparedManifest?.sha256!==pin.metadata.preparedManifest.sha256)throw new Error('View and prepared selection do not share the same manifest.');
  const maxBytes=options.maxSnapshotBytes??8*1024*1024;
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>16*1024*1024)throw new TypeError('Invalid bounded view snapshot size.');
  aborted(options.signal);
  const kind=request.kind??request.value;
  if(kind==='kernel'&&workspace.kernel?.state.mode==='illustrative') {
    if(request.mode!==undefined&&request.mode!=='illustrative')throw new Error('Kernel mode changed before export.');
    return illustrativeExport(analysis,workspace.kernel,options,maxBytes);
  }
  if(request.mode==='illustrative')throw new Error('Illustrative export requires the explicitly selected illustrative kernel mode.');
  const metadata=pin.metadata;
  if(!Array.isArray(metadata.experiments))throw new Error('Exact prepared context membership is unavailable for this export.');
  const selected=settings.filter.select(metadata.experiments,pin.settings.applied);
  let contexts,payload,viewState,scope;
  if(kind==='explorer'||kind==='evaluator') {
    const catalog=workspace.catalog;
    if(!catalog||typeof catalog.select!=='function')throw new Error('Prepared evaluator evidence is unavailable.');
    const state=snapshot(workspace.explorerState??{filters:{},query:'',page:0},maxBytes);
    if(kind==='evaluator') {
      if(typeof request.recordId!=='string'||!request.recordId)throw new Error('A single evaluator ID is required.');
      payload=catalog.evidence(request.recordId);
      if((catalog.mode==='prepared-routing'?payload.record?.id:payload.cell?.id)!==request.recordId)throw new Error('Evaluator export did not retain the requested identity.');
      contexts=selected.filter(record=>catalog.mode==='prepared-routing'?record.kind==='endpoint'&&record.id===request.recordId:record.kind==='catalog'&&record.cellId===request.recordId);
      if(!contexts.length)throw new Error('The requested evaluator is outside this pinned selection.');
      scope={kind:catalog.mode==='prepared-routing'?'single-prepared-record':'single-evaluator',evaluatorId:request.recordId};
    } else {
      payload=catalog.export(state.filters,state.query);
      const cells=catalog.select(state.filters,state.query),ids=new Set(cells.map(cell=>cell.id));
      contexts=selected.filter(record=>catalog.mode==='prepared-routing'?record.kind==='endpoint'&&ids.has(record.id):record.kind==='catalog'&&ids.has(record.cellId));
      const represented=new Set(contexts.map(record=>catalog.mode==='prepared-routing'?record.id:record.cellId));
      if([...ids].some(id=>!represented.has(id)))throw new Error('Evaluator search includes cells without exact prepared membership.');
      scope={kind:'evaluator-search',filters:state.filters,query:state.query,evaluatorIds:[...ids]};
    }
    viewState=state;
  } else {
    const owner={scientific:workspace.scientific,service:workspace.serviceAnalysis,fairness:workspace.fairness,spectrum:workspace.spectrum,kernel:workspace.kernel}[kind];
    requireModel(owner,kind??'unknown');
    payload=owner.export();viewState=snapshot(owner.state??{},maxBytes);
    const view=kind==='scientific'?owner.state.view:kind;
    if(kind==='scientific') {
      const projected=(adapter.projection??workspace.experiments)?.status(view);
      const endpoint=projected?.evidenceKind==='endpoint';
      contexts=selected.filter(record=>view==='interactions'||endpoint?record.kind==='endpoint':['temporal','temporal-unloaded'].includes(record.kind));
      // The existing projection determines the actual source families used by
      // the retained domain view (including its explicit endpoint fallback).
      if(Array.isArray(projected?.records)){const ids=new Set(projected.records.map(record=>record.id));contexts=contexts.filter(record=>ids.has(record.id));}
    } else if(kind==='service'||kind==='fairness') {
      contexts=selected.filter(record=>record.kind==='service');
      if(kind==='service') {
        const ids=new Set(contexts.map(record=>record.catalogId));
        const support=[payload.focus?.catalogId,...(payload.points??[]).map(point=>point.id),...(payload.timeline?.available?[payload.timeline.runId]:[])].filter(id=>id!==undefined);
        if(support.some(id=>!ids.has(id)))throw new Error('The service view references a catalog outside the pinned applied selection.');
      }
      // The retained fairness exporter may include its full feed roster. Apply
      // the existing shared selection to raw exported members, without changing
      // any rate, denominator, comparison recipe or display-only class choice.
      if(kind==='fairness'&&Array.isArray(payload.runs)){const ids=new Set(contexts.map(record=>record.catalogId));payload={...payload,runs:payload.runs.filter(run=>ids.has(run.id))};}
    } else if(kind==='spectrum') {
      const reports=new Set((payload.reports??[]).map(report=>report.id));
      contexts=selected.filter(record=>record.kind==='reward'&&record.canonical&&reports.has(record.reportId));
    } else contexts=selected.filter(record=>record.kind==='kernel');
    if(!contexts.length)throw new Error('No exact prepared source members support the requested view.');
    scope={kind:'scientific-view',domain:kind,view,viewState};
  }
  const ids=recordIds(contexts,metadata),viewSnapshot=snapshot(payload,maxBytes);
  const frozenScope=snapshot({...scope,projectKey:pin.settings.projectKey,analysisKey:pin.settings.analysisKey,
    preparedManifestSha256:metadata.preparedManifest.sha256,viewState,
    operation:'intersection-of-applied-query-and-exact-context-membership'},maxBytes);
  // exportScope captures the AnalysisObject's query synchronously too. Changes
  // to live UI state, filters or active analysis cannot broaden this iterator.
  const source=analysis.exportScope({recordIds:ids,scope:frozenScope,viewSnapshot,signal:options.signal,intersectApplied:true});
  return (async function*(){
    aborted(options.signal);
    const scopeSha256=await preparedValueSha256({scope:frozenScope,recordIds:ids,viewSnapshot});
    for await(const event of source) {
      if(event.type==='header')yield freeze({...event,schema:SCOPED_EXPORT_SCHEMA,scopeSha256,canonicalization:PREPARED_CANONICALIZATION});
      else if(event.type==='footer')yield freeze({...event,scopeSha256});
      else {if(event.type==='record')await verifyPreparedRecord(event.record,metadata,{signal:options.signal});yield event;}
    }
  })();
}

function illustrativeExport(analysis,kernel,options,maxBytes) {
  requireModel(kernel,'illustrative kernel');
  const payload=snapshot(kernel.export(),maxBytes),fixture=snapshot(kernel.illustration?.fixture,maxBytes);
  if(payload.synthetic!==true||fixture.synthetic!==true||!Array.isArray(payload.conditions))throw new Error('The illustrative fixture is not explicitly isolated.');
  const scope=snapshot({kind:'illustrative-kernel',synthetic:true,scienceClaim:false,selection:payload.selection,
    notice:payload.notice,boundary:payload.boundary,declaredDesignSha256:payload.design_sha256},maxBytes);
  return (async function*(){
    const lifetime=analysis.beginExport({signal:options.signal});
    try {
      const fixtureSha256=await preparedValueSha256(fixture),viewSnapshotSha256=await preparedValueSha256(payload),scopeSha256=await preparedValueSha256({scope,payload});
      aborted(lifetime.signal);
      yield freeze({type:'header',schema:SCOPED_EXPORT_SCHEMA,synthetic:true,scienceClaim:false,
        datasetId:'illustrative:'+payload.domain,revision:fixtureSha256,settings:payload.selection,scope,
        fixtureSha256,viewSnapshotSha256,scopeSha256,canonicalization:PREPARED_CANONICALIZATION,
        sourceRefs:[{id:'isolated-kernel-export',version:viewSnapshotSha256},{id:'isolated-kernel-design',version:fixtureSha256,role:'derived-from'}],
        boundary:'Fabricated design observations only. No measured prepared records or research results are included.'});
      yield freeze({type:'view',payload});
      let count=0;
      for(const [conditionIndex,condition]of payload.conditions.entries())for(const [methodIndex,method]of condition.methods.entries())for(const [rowIndex,row]of method.rows.entries()) {
        aborted(lifetime.signal);count++;
        yield freeze({type:'record',record:{id:JSON.stringify([condition.coverage,condition.noise,method.id,row.id]),
          synthetic:true,coverage:condition.coverage,noise:condition.noise,methodId:method.id,metric:method.metric,
          observation:row,sourceRefs:[{id:'isolated-kernel-export',version:viewSnapshotSha256,pointer:`/conditions/${conditionIndex}/methods/${methodIndex}/rows/${rowIndex}`},
            {id:'isolated-kernel-design',version:fixtureSha256,role:'derived-from'}]}});
      }
      aborted(lifetime.signal);
      yield freeze({type:'footer',status:'complete',complete:true,scopeComplete:true,synthetic:true,scienceClaim:false,recordCount:count,revision:fixtureSha256,scopeSha256});
    } finally {lifetime.dispose();}
  })();
}
