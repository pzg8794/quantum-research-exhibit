// DASH-01: reusable query and transient analysis ownership. Prepared data and
// scientific formulas belong to their upstream/client and domain owners.
import {AXES, ExperimentFilter} from './experiment-filter.mjs';

const axisKeys = new Set(AXES.map(({key}) => key));
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};
const immutable = value => freeze(structuredClone(value));
const abortError = () => Object.assign(new Error('Analysis request cancelled.'), {name:'AbortError'});
const checkSignal = signal => { if (signal?.aborted) throw abortError(); };
const requiredKey = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${name} must be a nonempty string.`);
  return value;
};

// These rows describe the option catalog only. They are never observations or
// reducer inputs. Exact per-population relationships can be supplied by the
// prepared metadata's experiment index; otherwise options are dataset-wide.
function optionRecords(metadata) {
  if (Array.isArray(metadata.experiments)) return metadata.experiments;
  const dimensions = Object.fromEntries(Object.entries(metadata.dimensions ?? {})
    .filter(([key]) => axisKeys.has(key) && key !== 'population'));
  const populations = metadata.dimensions?.population ?? [];
  return (Array.isArray(populations) && populations.length ? populations : ['prepared'])
    .map((population, index) => ({id:`metadata-options:${index}`, population, dimensions}));
}

export class AnalysisSettings {
  constructor({projectKey, analysisKey, metadata = {}, initial = {}} = {}) {
    this.projectKey = requiredKey(projectKey, 'projectKey');
    this.analysisKey = requiredKey(analysisKey, 'analysisKey');
    this.metadata = immutable(metadata);
    this.filter = new ExperimentFilter({records:optionRecords(this.metadata), initial});
  }
  get pending() { return this.filter.pending; }
  setDraft(axis, value) { return this.filter.setDraft(axis, value); }
  apply() { return this.filter.applyDraft(); }
  applyDraft() { return this.apply(); }
  resetDraft() { this.filter.resetDraft(); return this.snapshot(); }
  options(axis, options) { return this.filter.options(axis, options); }
  snapshot() {
    return immutable({projectKey:this.projectKey, analysisKey:this.analysisKey, ...this.filter.snapshot()});
  }
}

async function awaitWithSignal(operation, signal) {
  checkSignal(signal);
  if (!signal) return operation();
  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(abortError());
    signal.addEventListener('abort', abort, {once:true});
  });
  try { return await Promise.race([operation(), cancelled]); }
  finally { signal.removeEventListener('abort', abort); }
}

export class DatasetQuery {
  constructor({handle, settings} = {}) {
    if (!handle?.metadata || typeof handle.records !== 'function') throw new TypeError('A prepared dataset handle is required.');
    this.handle = handle;
    this.metadata = immutable(handle.metadata);
    this.settings = immutable(settings instanceof AnalysisSettings ? settings.snapshot() : settings);
    if (!this.settings?.applied) throw new TypeError('An applied settings snapshot is required.');
    // One shared filtering implementation; no second predicate or axis mapping.
    this.filter = new ExperimentFilter({initial:this.settings.applied});
    this.assertPinned();
  }
  assertPinned() {
    for (const key of ['purpose','datasetId','revision','schema']) {
      if (!this.metadata[key] || this.handle.metadata[key] !== this.metadata[key]) {
        throw new Error(`Prepared dataset ${key} changed during a pinned query.`);
      }
    }
  }
  async *execute({signal, onScanned} = {}) {
    this.assertPinned();
    checkSignal(signal);
    const source = this.handle.records({signal});
    if (!source?.[Symbol.asyncIterator]) throw new TypeError('Prepared records must be an async iterable.');
    const iterator = source[Symbol.asyncIterator]();
    let done = false;
    try {
      while (true) {
        const next = await awaitWithSignal(() => iterator.next(), signal);
        checkSignal(signal);
        this.assertPinned();
        if (next.done) { done = true; break; }
        // Validate each bounded row using the same ExperimentFilter contract.
        this.filter.replaceRecords([next.value]);
        onScanned?.(next.value);
        if (this.filter.select().length) yield immutable(next.value);
      }
    } finally {
      // A broken producer may ignore cancellation. Its late settlement must
      // neither block a replacement request nor update the current analysis.
      if (!done && iterator.return) Promise.resolve(iterator.return()).catch(() => {});
    }
  }
}

export class AnalysisObject {
  constructor({settings, reducer = null, maxRows = 500, batchSize = 32} = {}) {
    if (!(settings instanceof AnalysisSettings)) throw new TypeError('AnalysisSettings is required.');
    if (!Number.isSafeInteger(maxRows) || maxRows < 0) throw new TypeError('maxRows must be a nonnegative safe integer.');
    if (!Number.isSafeInteger(batchSize) || batchSize < 1) throw new TypeError('batchSize must be a positive safe integer.');
    if (reducer && (typeof reducer.initial !== 'function' || typeof reducer.add !== 'function' || typeof reducer.finish !== 'function')) {
      throw new TypeError('A domain reducer must provide initial, add and finish.');
    }
    this.settings = settings;
    this.reducer = reducer;
    this.maxRows = maxRows;
    this.batchSize = batchSize;
    this.listeners = new Set();
    this.exports = new Set();
    this.generation = 0;
    this.disposed = false;
    this.controller = null;
    this.query = null;
    this.state = immutable({status:'idle', rows:[], selectedCount:0, scannedCount:0, rowsComplete:false,
      result:null, settings:settings.snapshot(), metadata:null, error:null});
  }
  snapshot() { return this.state; }
  subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('Subscriber must be a function.');
    if (this.disposed) throw new Error('AnalysisObject is disposed.');
    this.listeners.add(listener);
    try { listener(this.state); } catch { /* A view cannot break analysis ownership. */ }
    return () => this.listeners.delete(listener);
  }
  publish(state) {
    this.state = immutable(state);
    for (const listener of this.listeners) {
      try { listener(this.state); } catch { /* Isolate failing subscribers. */ }
    }
  }
  async run(handle) {
    if (this.disposed) throw new Error('AnalysisObject is disposed.');
    this.controller?.abort();
    const generation = ++this.generation;
    const controller = this.controller = new AbortController();
    const current = () => !this.disposed && this.generation === generation && !controller.signal.aborted;
    const settings = this.settings.snapshot();
    let query;
    let selectedCount = 0, scannedCount = 0;
    const rows = [];
    const publish = (status, result = null, error = null) => {
      if (current()) this.publish({status, rows, selectedCount, scannedCount,
        rowsComplete:(status === 'complete' || status === 'empty') && selectedCount === rows.length,
        result, settings, metadata:query?.metadata ?? null, error});
    };
    try {
      query = new DatasetQuery({handle, settings});
      this.query = query;
      publish('loading');
      const context = () => Object.freeze({settings, metadata:query.metadata, selectedCount, scannedCount, signal:controller.signal});
      let accumulator = this.reducer ? await awaitWithSignal(() => this.reducer.initial(context()),controller.signal) : null;
      if (!current()) return this.state;
      for await (const record of query.execute({signal:controller.signal, onScanned:() => { scannedCount += 1; }})) {
        if (!current()) break;
        selectedCount += 1;
        if (rows.length < this.maxRows) rows.push(record);
        // Awaiting the domain reducer before pulling another row provides real
        // upstream backpressure. Reducers must also keep bounded accumulators.
        if (this.reducer) accumulator = await awaitWithSignal(() => this.reducer.add(accumulator, record, context()),controller.signal);
        if (!current()) break;
        if (selectedCount % this.batchSize === 0) {
          const partial = this.reducer?.snapshot ? await awaitWithSignal(() => this.reducer.snapshot(accumulator, context()),controller.signal) : null;
          publish('partial', partial);
        }
      }
      if (!current()) return this.state;
      query.assertPinned();
      const result = this.reducer ? await awaitWithSignal(() => this.reducer.finish(accumulator, context()),controller.signal) : null;
      query.assertPinned();
      publish(selectedCount ? 'complete' : 'empty', result);
    } catch (error) {
      if (current()) publish('error', null, {name:error.name, message:error.message});
    }
    return this.state;
  }
  cancel() {
    if (this.disposed) return;
    this.controller?.abort();
    for (const controller of this.exports) controller.abort();
    this.exports.clear();
    this.generation += 1;
    if (['loading','partial'].includes(this.state.status)) this.publish({...this.state, status:'cancelled', rowsComplete:false});
  }
  dispose() {
    if (this.disposed) return;
    this.cancel();
    this.disposed = true;
    this.query = null;
    this.controller = null;
    this.publish({...this.state, status:'disposed', rows:[], rowsComplete:false, result:null});
    this.listeners.clear();
  }
  beginExport({signal} = {}) {
    if (this.disposed) throw new Error('AnalysisObject is disposed.');
    checkSignal(signal);
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, {once:true});
    this.exports.add(controller);
    return {signal:controller.signal,dispose:()=>{
      signal?.removeEventListener('abort', abort);
      this.exports.delete(controller);
      controller.abort();
    }};
  }
  export(options = {}) {
    // Capture at the user's request, not at the writer's first asynchronous pull.
    return this.exportPinned({query:this.query,state:this.state},options);
  }
  exportScope({recordIds,scope,viewSnapshot,signal,intersectApplied=false} = {}) {
    if(!Array.isArray(recordIds)||recordIds.some(id=>typeof id!=='string'||!id)||new Set(recordIds).size!==recordIds.length)throw new TypeError('Scoped export requires distinct exact prepared record IDs.');
    const pin={query:this.query,state:this.state};
    if(!pin.query||!['complete','empty'].includes(pin.state.status))throw new Error('A complete pinned selection is required for a scoped export.');
    if(recordIds.length>(pin.query.metadata.coverage?.recordCount??0))throw new Error('Scoped membership exceeds the pinned dataset.');
    for(const id of recordIds)if(!Object.hasOwn(pin.query.metadata.recordBindings??{},id))throw new Error('Scoped record is not bound to the prepared manifest: '+id);
    if(typeof intersectApplied!=='boolean')throw new TypeError('intersectApplied must be explicit boolean.');
    return this.exportPinned(pin,{signal,recordIds:immutable(recordIds),scope:immutable(scope),viewSnapshot:immutable(viewSnapshot),intersectApplied});
  }
  async *exportPinned({query,state},{signal,recordIds,scope,viewSnapshot,intersectApplied=false} = {}) {
    if (this.disposed) throw new Error('AnalysisObject is disposed.');
    if (!query || query.settings.revision !== state.settings.revision ||
        query.metadata.revision !== state.metadata?.revision) {
      throw new Error('No pinned analysis selection is available for export.');
    }
    query.assertPinned();
    checkSignal(signal);
    const lifecycle=this.beginExport({signal});
    const wanted=recordIds===undefined?null:new Set(recordIds);
    try {
      yield immutable({type:'header', schema:'analysis-selection-export/v1', settings:query.settings,
        metadata:query.metadata, selectionStatus:state.status, coverage:query.metadata.coverage,
        sourceRefs:query.metadata.sourceRefs, metricContracts:query.metadata.metricContracts,
        support:{selectedCount:state.selectedCount, scannedCount:state.scannedCount, rowsComplete:state.rowsComplete},
        replayed:!state.rowsComplete,...(scope?{scope}:{}),...(recordIds?intersectApplied?
          {scopeMembershipRecordIds:recordIds,scopeOperation:'intersection-with-applied-selection'}:{scopeRecordIds:recordIds}:{})});
      if(viewSnapshot!==undefined)yield immutable({type:'view',payload:viewSnapshot});
      let recordCount = 0;
      let scanned=0;
      const seen=intersectApplied?new Set():null;
      const onScanned=record=>{scanned++;if(seen){if(!Object.hasOwn(query.metadata.recordBindings??{},record.id)||seen.has(record.id))throw new Error('Invalid source identity while checking scoped intersection.');seen.add(record.id);}};
      const records = state.rowsComplete ? state.rows : query.execute({signal:lifecycle.signal,onScanned});
      for await (const record of records) {
        checkSignal(lifecycle.signal);
        query.assertPinned();
        if(wanted&&!wanted.has(record.id))continue;
        wanted?.delete(record.id);
        recordCount += 1;
        yield immutable({type:'record', record});
      }
      checkSignal(lifecycle.signal);
      query.assertPinned();
      if(intersectApplied&&(state.rowsComplete?state.scannedCount:scanned)!==query.metadata.coverage.recordCount)throw new Error('Incomplete source stream cannot prove scoped intersection.');
      if(wanted?.size&&!intersectApplied)throw new Error('Scoped record membership is outside the pinned applied selection: '+[...wanted].join(', '));
      yield immutable({type:'footer', status:'complete', complete:true, recordCount,
        datasetId:query.metadata.datasetId, revision:query.metadata.revision, settingsRevision:query.settings.revision,
        ...(scope?{scope}:{}),...(recordIds?{scopeComplete:true}:{}),...(intersectApplied?{
          scopeCandidateCount:recordIds.length,scopeExcludedByAppliedCount:wanted.size,
          scopeExcludedByAppliedRecordIds:[...wanted],scopeExportedRecordIds:recordIds.filter(id=>!wanted.has(id))}:{} )});
    } finally {
      lifecycle.dispose();
    }
  }
}
