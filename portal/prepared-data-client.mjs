// DASH-01: collection of already prepared evidence through injected access only.
// There is deliberately no fetch URL, raw adapter, persistence or fallback here.
// This access receipt describes existing prepared dashboard views. It does not
// impersonate the different upstream recordId/grain measurement envelope.
export const PREPARED_DATASET_SCHEMA = 'dashboard-prepared-view/v1';
export const PREPARED_MANIFEST_SCHEMA = 'dashboard-prepared-manifest/v1';
export const PREPARED_CANONICALIZATION = 'json-ecmascript-sorted-keys/v1';
export const PREPARED_CATALOG_SCHEMA = 'prepared-dataset-catalog/v1';
const DEFAULT_MAX_RECORDS = 100_000;
const DEFAULT_MAX_VALUE_BYTES = 4 * 1024 * 1024;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 1024;
const fail = message => { throw new TypeError(`Prepared dataset: ${message}`); };
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);

function aborted(signal) {
  if (signal?.aborted) throw new DOMException('Prepared dataset request aborted', 'AbortError');
}

// Race even an uncooperative transport with cancellation. Its late result never
// escapes this request; the supplied signal also lets authorized I/O stop work.
async function cancellable(operation, signal, discard) {
  aborted(signal);
  if (!signal) return operation();
  let listener;
  const cancellation = new Promise((resolve, reject) => {
    listener = () => reject(new DOMException('Prepared dataset request aborted', 'AbortError'));
    signal.addEventListener('abort', listener, { once: true });
  });
  try {
    const work = Promise.resolve().then(() => { aborted(signal); return operation(); }).then(value => {
      if (signal.aborted) { discard?.(value); aborted(signal); }
      return value;
    });
    const value = await Promise.race([work, cancellation]);
    if (signal.aborted) { discard?.(value); aborted(signal); }
    return value;
  } finally { signal.removeEventListener('abort', listener); }
}

function closeIterator(iterator) {
  if (typeof iterator?.return === 'function') Promise.resolve().then(() => iterator.return()).catch(() => {});
}

// JSON and structured transports have the same lossless, bounded value domain.
// Explicit typed upstream representations remain plain data and are preserved.
function snapshot(value, maxBytes) {
  let remaining = maxBytes;
  const ancestors = new Set();
  function copy(item, depth = 0) {
    if (depth > 64) fail('value exceeds nesting limit');
    remaining -= 8;
    if (typeof item === 'string') remaining -= item.length * 2;
    if (remaining < 0) fail('value exceeds bounded snapshot size');
    if (item === null || typeof item === 'boolean' || typeof item === 'string') return item;
    if (typeof item === 'number' && Number.isFinite(item)) return item;
    if (typeof item !== 'object' || item === null) fail('unsupported non-JSON value');
    const prototype = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) fail('unsupported structured value');
    if (ancestors.has(item)) fail('cyclic value');
    if (Object.getOwnPropertySymbols(item).length) fail('symbol fields are unsupported');
    ancestors.add(item);
    const output = Array.isArray(item) ? [] : {};
    for (const key of Object.keys(item)) {
      const descriptor = Object.getOwnPropertyDescriptor(item, key);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) fail('accessor fields are unsupported');
      remaining -= key.length * 2;
      if (remaining < 0) fail('value exceeds bounded snapshot size');
      Object.defineProperty(output, key, { value: copy(descriptor.value, depth + 1), enumerable: true });
    }
    if (Array.isArray(item) && (Object.keys(item).length !== item.length || Object.keys(item).some((key, index) => key !== String(index)))) fail('sparse or decorated arrays are unsupported');
    ancestors.delete(item);
    return Object.freeze(output);
  }
  return copy(value);
}

// Accepted identities are an opaque upstream artifact key, a dashboard access
// reference {id,...}, or the canonical ArtifactReference {artifact_id,...}.
// Prepared observations retain the upstream {artifactRef,objectId,pointer,role}
// shape, including a structured ArtifactReference and all unknown extensions.
const artifactIdentity = ref => text(ref) || (object(ref) && (text(ref.id) || text(ref.artifact_id)));
const pointer = value => typeof value === 'string' && (value === '' || value.startsWith('/')) && !/~(?![01])/u.test(value);

function sourceReferences(refs) {
  if (!Array.isArray(refs) || !refs.length) fail('sourceRefs must retain nonempty authorized references');
  for (const ref of refs) {
    const observation = object(ref) && artifactIdentity(ref.artifactRef) && text(ref.objectId) && pointer(ref.pointer)
      && (ref.role === undefined || text(ref.role));
    const component = object(ref) && ['framework_state','model_state','quantum_logs','notebooks'].includes(ref.component)
      && text(ref.path) && digest(ref.content_sha256) && Number.isSafeInteger(ref.byte_length) && ref.byte_length >= 0
      && ((ref.status === 'verified' && text(ref.provider_id) && text(ref.storage_version) && text(ref.drive_root_id))
        || (ref.status === 'embedded' && ref.role === 'embedded-identity-index' && Array.isArray(ref.sourceRefs) && ref.sourceRefs.length));
    if (component && ref.status === 'embedded') sourceReferences(ref.sourceRefs);
    if (!artifactIdentity(ref) && !observation && !component) fail('source reference identity is missing or unsupported');
  }
}

function publicationReference(ref) {
  return object(ref) && text(ref.id) && (text(ref.version) || text(ref.sha256) || text(ref.digest));
}

// This is the explicitly versioned encoding above, not a claim of implementing
// another JSON canonicalization standard. Sort object keys by JS UTF-16 ordering;
// use ECMAScript JSON number/string encoding, preserve array order, encode UTF-8.
// Typed upstream numeric representations remain unchanged JSON data.
export async function preparedValueSha256(value) {
  // The budget measures JS snapshot working value size, not HTTP source bytes.
  // Preserved endpoint shards are under 16 MiB on the wire but expand in memory.
  const bounded = snapshot(value, 64 * 1024 * 1024);
  const encode = item => item === null || typeof item !== 'object' ? JSON.stringify(item)
    : Array.isArray(item) ? '[' + item.map(encode).join(',') + ']'
      : '{' + Object.keys(item).sort().map(key => JSON.stringify(key) + ':' + encode(item[key])).join(',') + '}';
  if (!globalThis.crypto?.subtle) fail('WebCrypto is required for prepared content verification');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(encode(bounded)));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

// Context indices are pinned alongside record and projection contracts, but may
// have a different grain. A measurement row need not equal a context-index row.
export function preparedManifestBody(metadata) {
  const body = { schema: PREPARED_MANIFEST_SCHEMA };
  for (const key of ['purpose','datasetId','revision','sourceSchema','dimensions','capabilities',
    'metricContracts','coverage','sourceRefs','synthetic','publicationStatus','recordBindings','projections']) body[key] = metadata[key];
  body.preparedSchema = metadata.schema;
  for (const key of ['viewBindings','temporalBindings','endpointBindings','initialSelections','experiments','classification','preparation','pipeline']) {
    if (Object.hasOwn(metadata,key)) body[key] = metadata[key];
  }
  return body;
}

function validateBindingContract(metadata, required) {
  const manifest = metadata.preparedManifest;
  const declared = manifest !== undefined || metadata.recordBindings !== undefined;
  if (!declared) { if (required) fail('an explicit prepared manifest is required'); return false; }
  if (!object(manifest) || manifest.schema !== PREPARED_MANIFEST_SCHEMA || !text(manifest.id)
    || manifest.revision !== metadata.revision || manifest.canonicalization !== PREPARED_CANONICALIZATION
    || !digest(manifest.sha256)) fail('invalid prepared manifest identity or canonicalization');
  if (!object(metadata.recordBindings) || Object.keys(metadata.recordBindings).length !== metadata.coverage?.recordCount
    || Object.entries(metadata.recordBindings).some(([id, hash]) => !text(id) || !digest(hash))) fail('record bindings must identify every prepared record exactly');
  if (!object(metadata.projections)) fail('prepared manifest projection bindings missing');
  for (const descriptor of Object.values(metadata.projections)) {
    if (!object(descriptor) || !digest(descriptor.sha256) || !Array.isArray(descriptor.recordIds)
      || new Set(descriptor.recordIds).size !== descriptor.recordIds.length
      || descriptor.recordIds.some(id => !text(id) || !Object.hasOwn(metadata.recordBindings,id))
      || (descriptor.sourceSha256 !== undefined && !digest(descriptor.sourceSha256))) fail('invalid projection content or record membership binding');
  }
  return true;
}

// These checks prove content/linkage consistency within the supplied manifest.
// They do not independently establish publication, producer honesty or science.
export async function verifyPreparedManifest(metadata, { required = true, signal } = {}) {
  if (!validateBindingContract(metadata,required)) return false;
  const actual = await cancellable(() => preparedValueSha256(preparedManifestBody(metadata)),signal);
  if (actual !== metadata.preparedManifest.sha256) fail('prepared manifest content digest mismatch');
  return true;
}

export async function verifyPreparedRecord(record, metadata, { signal } = {}) {
  if (!metadata.preparedManifest) return;
  if (!Object.hasOwn(metadata.recordBindings,record.id)) fail('record identity is not bound to the prepared manifest');
  const actual = await cancellable(() => preparedValueSha256(record),signal);
  if (actual !== metadata.recordBindings[record.id]) fail('record content digest mismatch');
}

export async function verifyPreparedProjection(payload, key, metadata, { signal } = {}) {
  if (!metadata.preparedManifest) return;
  const descriptor = Object.hasOwn(metadata.projections,key) && metadata.projections[key];
  if (!descriptor) fail('projection is not bound to the prepared manifest');
  const actual = await cancellable(() => preparedValueSha256(payload),signal);
  if (actual !== descriptor.sha256) fail('projection content digest mismatch');
}

function validateMetadata(metadata, purpose, revision, allowSynthetic, maxRecords) {
  if (!object(metadata)) fail('metadata must be an object');
  if (metadata.purpose !== purpose) fail('purpose mismatch');
  if (!text(metadata.datasetId) || !text(metadata.revision)) fail('dataset identity or revision missing');
  if (revision !== undefined && metadata.revision !== revision) fail('revision mismatch');
  if (metadata.schema !== PREPARED_DATASET_SCHEMA) fail('unsupported prepared schema');
  if (!text(metadata.sourceSchema)) fail('upstream sourceSchema identity missing');
  if (!object(metadata.dimensions) || Object.entries(metadata.dimensions).some(([key, values]) => !text(key) || !Array.isArray(values) || values.some(value => value !== null && (!['string', 'number', 'boolean'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value)))))) fail('invalid dimension contract');
  if (!object(metadata.capabilities) || !object(metadata.metricContracts)) fail('capability or metric contract missing');
  const count = metadata.coverage?.recordCount;
  if (!Number.isSafeInteger(count) || count < 0) fail('coverage.recordCount is required for complete streams');
  if (count > maxRecords) fail('record count exceeds bounded identity validation limit');
  sourceReferences(metadata.sourceRefs);
  if (metadata.synthetic === true) {
    if (!allowSynthetic || metadata.publicationStatus !== 'synthetic') fail('synthetic fixture is not explicitly permitted');
  } else if (metadata.synthetic !== false || metadata.publicationStatus !== 'published' || !publicationReference(metadata.publicationRef)) {
    fail('real evidence requires a published, pinned reference');
  }
  if (metadata.synthetic === false) validatePipelineDescriptor(metadata);
  validateBindingContract(metadata,metadata.synthetic === false);
  if (metadata.projections !== undefined) {
    if (!object(metadata.projections)) fail('invalid prepared projection contract');
    for (const [key, descriptor] of Object.entries(metadata.projections)) {
      if (!text(key) || !object(descriptor) || (!text(descriptor.schema) && !Number.isSafeInteger(descriptor.schema)) || (descriptor.schemaField !== undefined && !text(descriptor.schemaField))) fail('invalid prepared projection schema');
    }
  }
}

export function preparedPipelineRunCounts(pipeline) {
  if([1,3,5,6,7,8,9,10].includes(pipeline?.runCount))return [pipeline.runCount];
  const values=pipeline?.runCounts;
  return pipeline?.runCount===null&&Array.isArray(values)&&values.length>1
    &&values.every(value=>[1,3,5,6,7,8,9,10].includes(value))
    &&values.every((value,index)=>index===0||value>values[index-1])?[...values]:[];
}

export function validatePipelineDescriptor(row) {
  if(row.pipeline?.schema==='csci739-saved-route-pipeline/v1')return validateSavedRouteDescriptor(row);
  if(row.pipeline?.schema==='csci739-study-pipeline/v1')return validateCourseStudyDescriptor(row);
  const pipeline=row.pipeline, preparation=row.preparation, coverage=pipeline?.coverage;
  if (row.classification !== 'prepared' || !object(pipeline) || pipeline.schema !== 'prepared-pipeline-dataset/v1'
    || !text(pipeline.definitionId) || !text(pipeline.executionId) || !preparedPipelineRunCounts(pipeline).length
    || !/^sha256:[a-f0-9]{64}$/u.test(row.revision) || pipeline.revision !== row.revision
    || !object(coverage) || coverage.complete !== true
    || !Number.isSafeInteger(coverage.expectedMembers) || coverage.expectedMembers < 1 || coverage.expectedMembers !== coverage.observedMembers
    || !Number.isSafeInteger(coverage.expectedOutcomes) || coverage.expectedOutcomes < 1 || coverage.expectedOutcomes !== coverage.observedOutcomes
    || coverage.observedOutcomes !== row.coverage?.recordCount
    || !Array.isArray(pipeline.memberRefs) || pipeline.memberRefs.length !== coverage.observedMembers
    || !Array.isArray(pipeline.fairnessRefs) || !pipeline.fairnessRefs.length
    || preparation?.status !== 'validated' || preparation.recipeId !== 'pipeline-sidecar-identity/v1'
    || preparation.validationRef?.schema !== pipeline.schema || preparation.validationRef.revision !== row.revision
    || (row.sourceSchema !== undefined && row.sourceSchema !== pipeline.schema)) fail('a complete, validated prepared pipeline execution is required');
  sourceReferences(pipeline.memberRefs); sourceReferences(pipeline.fairnessRefs);
  return true;
}

// A course learning study has run/parent/prediction membership, never invented
// routing evaluators or fairness reports. Its source is a qualified simulator.
export function validateCourseStudyDescriptor(row) {
  const p=row.pipeline,c=p?.coverage,r=row.preparation;
  if(row.classification!=='prepared'||row.synthetic!==false
    ||p?.schema!=='csci739-study-pipeline/v1'||p.project!=='CSCI739'
    ||!text(p.definitionId)||!text(p.executionId)||p.runCount!==3
    ||!/^sha256:[a-f0-9]{64}$/u.test(row.revision)||p.revision!==row.revision
    ||p.sourceRevision!==row.revision||!object(c)||c.complete!==true
    ||c.expectedRuns!==3||c.observedRuns!==3
    ||!Number.isSafeInteger(c.expectedPredictions)||c.expectedPredictions<1
    ||c.expectedPredictions!==c.observedPredictions
    ||!Number.isSafeInteger(c.expectedParents)||c.expectedParents<1
    ||c.expectedParents!==c.observedParents
    ||!Array.isArray(p.memberRefs)||p.memberRefs.length!==3
    ||r?.status!=='validated'||r.recipeId!=='csci739-kernel-preparation/v1'
    ||r.validationRef?.schema!=='csci739-kernel-evaluation/v1'
    ||r.validationRef.revision!==row.revision
    ||row.sourceSchema!==undefined&&row.sourceSchema!==p.schema
    ||!Number.isSafeInteger(p.conditionCount)||p.conditionCount<1
    ||!Number.isSafeInteger(row.coverage?.recordCount)||row.coverage.recordCount!==p.conditionCount)
    fail('a qualified complete three-run course study is required');
  sourceReferences(p.memberRefs);
  return true;
}

function validateRecord(record, metadata) {
  if (!object(record) || !text(record.id) || !text(record.population) || !object(record.dimensions)) fail('record id, population or dimensions missing');
  sourceReferences(record.sourceRefs);
  if (record.datasetId !== undefined && record.datasetId !== metadata.datasetId) fail('record dataset identity mismatch');
  if (record.revision !== undefined && record.revision !== metadata.revision) fail('record revision mismatch');
  if (record.schema !== undefined && record.schema !== metadata.schema) fail('record schema mismatch');
  for (const [key, value] of Object.entries(record.dimensions)) {
    const declared = metadata.dimensions[key];
    if (!declared || !(Array.isArray(value) ? value : [value]).every(member => declared.some(option => Object.is(option, member)))) fail(`record dimension outside declared contract: ${key}`);
  }
}

export class PreparedDatasetClient {
  #transport;
  #allowSynthetic;
  #maxRecords;
  #maxValueBytes;
  #managementAdmission;

  constructor({ transport, allowSynthetic = false, maxRecords = DEFAULT_MAX_RECORDS, maxValueBytes = DEFAULT_MAX_VALUE_BYTES, managementAdmission } = {}) {
    if (!transport || typeof transport.resolve !== 'function' || typeof transport.stream !== 'function') fail('injected resolve/stream transport required');
    if (typeof allowSynthetic !== 'boolean') fail('allowSynthetic must be explicit boolean');
    if (managementAdmission !== undefined && (typeof managementAdmission?.filterCatalog !== 'function' || typeof managementAdmission?.admit !== 'function')) fail('invalid injected management admission');
    if (!Number.isSafeInteger(maxRecords) || maxRecords < 0 || maxRecords > 1_000_000 || !Number.isSafeInteger(maxValueBytes) || maxValueBytes < 1024 || maxValueBytes > 64 * 1024 * 1024) fail('invalid bounded validation limits');
    this.#transport = transport;
    this.#allowSynthetic = allowSynthetic;
    this.#maxRecords = maxRecords;
    this.#maxValueBytes = maxValueBytes;
    this.#managementAdmission = managementAdmission;
  }

  async catalog({ purpose, includeLegacy = false, signal, datasetId } = {}) {
    if (!text(purpose) || typeof includeLegacy !== 'boolean' || (datasetId !== undefined && !text(datasetId))) fail('catalog purpose, optional exact dataset identity and explicit legacy flag required');
    if (typeof this.#transport.catalog !== 'function') fail('prepared dataset catalog access is not connected');
    const catalog = snapshot(await cancellable(() => this.#transport.catalog({purpose,includeLegacy,signal}),signal),this.#maxValueBytes);
    if (!object(catalog) || catalog.schema !== PREPARED_CATALOG_SCHEMA || !Array.isArray(catalog.datasets) || catalog.datasets.length > 1000) fail('invalid bounded prepared dataset catalog');
    const seen = new Set();
    for (const row of catalog.datasets) {
      if (!object(row) || !text(row.datasetId) || !text(row.label) || !text(row.revision) || seen.has(row.datasetId)
        || !['prepared','legacy'].includes(row.classification) || !Array.isArray(row.purposes) || !row.purposes.length
        || row.purposes.some(value => !text(value)) || new Set(row.purposes).size !== row.purposes.length || !row.purposes.includes(purpose)
        || !publicationReference(row.publicationRef) || !object(row.coverage) || !Number.isSafeInteger(row.coverage.recordCount)
        || row.coverage.recordCount < 0 || row.coverage.recordCount > this.#maxRecords) fail('invalid catalog dataset identity, purpose membership or coverage');
      if (row.classification === 'legacy' && !includeLegacy) fail('catalog exposed legacy collections without explicit permission');
      if (row.synthetic !== true) validatePipelineDescriptor(row);
      else if (row.classification === 'prepared') {
        const preparation = row.preparation;
        if (!object(preparation) || preparation.status !== 'validated' || !/^sha256:[a-f0-9]{64}$/u.test(preparation.masterRevision)
          || !object(preparation.masterRef) || !text(preparation.masterRef.id) || !text(preparation.masterRef.version)
          || preparation.masterRef.version !== preparation.masterRevision || !text(preparation.recipeId)) fail('prepared catalog dataset requires validated, pinned source-master provenance');
      }
      if (row.synthetic === true && !this.#allowSynthetic) fail('synthetic catalog fixture is not explicitly permitted');
      seen.add(row.datasetId);
    }
    // Validate the whole raw catalog above. Selection narrows only the current
    // admission read; the backend protocol and full catalog remain unchanged.
    const selected = datasetId === undefined ? catalog : {...catalog,datasets:catalog.datasets.filter(row=>row.datasetId===datasetId)};
    return this.#managementAdmission ? snapshot(await cancellable(() => this.#managementAdmission.filterCatalog(selected,{signal,...(datasetId===undefined?{}:{datasetId})}),signal),this.#maxValueBytes) : selected;
  }

  async projectObject({projectId,datasetId,revision,signal}={}){
    if(!['quantum_routing','quantum_fairness_routing','quantum_kernel'].includes(projectId)
      ||!text(datasetId)||!/^sha256:[a-f0-9]{64}$/u.test(revision)
      ||typeof this.#transport.projectObject!=='function')fail('exact selected project-object collection is unavailable');
    return snapshot(await cancellable(()=>this.#transport.projectObject({projectId,datasetId,revision,signal}),signal),4*1024*1024);
  }

  async open(purpose, { datasetId, revision, signal } = {}) {
    if (!text(purpose) || (datasetId !== undefined && !text(datasetId)) || (revision !== undefined && !text(revision))) fail('purpose and requested dataset/revision must be nonempty identities');
    const metadata = snapshot(await cancellable(() => this.#transport.resolve(purpose, { datasetId, revision, signal }), signal), this.#maxValueBytes);
    validateMetadata(metadata, purpose, revision, this.#allowSynthetic, this.#maxRecords);
    if (datasetId !== undefined && metadata.datasetId !== datasetId) fail('requested dataset identity mismatch');
    const admission=this.#managementAdmission;
    const checkAdmission=(proof,requestSignal=signal)=>admission ? cancellable(() => admission.admit(metadata,{signal:requestSignal,proof}),requestSignal) : undefined;
    const proof=await checkAdmission();
    const nativeFixtureRequested=metadata.capabilities?.fixtureNativeInputs===true;
    await verifyPreparedManifest(metadata,{required:metadata.synthetic === false||nativeFixtureRequested,signal});
    await checkAdmission(proof);
    // A contract-test dataset may contain unchanged recorded native inputs.
    // This environment permission never grants a production fixture admission.
    const nativeFixtureInputs=this.#allowSynthetic&&metadata.synthetic===true
      &&metadata.classification==='prepared'&&metadata.preparation?.status==='validated'
      &&metadata.capabilities?.fixtureNativeInputs===true;
    const transport = this.#transport;
    const maxValueBytes = this.#maxValueBytes;
    const handle = {
      metadata,
      // Reuse immutable data independently of the current admission proof.
      // Collection caches may recheck authority without resolving/downloading
      // the already-verified prepared records or projections again.
      async assertCurrent({signal: admissionSignal} = {}) {
        await checkAdmission(proof,admissionSignal);
      },
      async *records({ signal: streamSignal } = {}) {
        // The opening signal governs the lifetime too. A caller may additionally
        // cancel one replay without invalidating independent analyses.
        const requestSignal = signal && streamSignal ? AbortSignal.any([signal, streamSignal]) : streamSignal ?? signal;
        await checkAdmission(proof,requestSignal);
        const iterable = await cancellable(() => transport.stream(metadata, { signal: requestSignal }), requestSignal, late => {
          closeIterator(late?.[Symbol.asyncIterator]?.() ?? late?.[Symbol.iterator]?.());
        });
        const iterator = iterable?.[Symbol.asyncIterator]?.() ?? iterable?.[Symbol.iterator]?.();
        if (!iterator) fail('transport must yield prepared records');
        const seen = new Set();
        let complete = false;
        try {
          let first=true;
          while (true) {
            const next = await cancellable(() => iterator.next(), requestSignal);
            // A stream is one frozen publication, not thousands of independent
            // catalog requests. Recheck acquisition before any data escapes,
            // and completion before a consumer can commit the complete result.
            if(first){await checkAdmission(proof,requestSignal);first=false;}
            if (next.done) {
              if (seen.size !== metadata.coverage.recordCount) fail('incomplete record stream');
              await checkAdmission(proof,requestSignal);
              complete = true;
              return;
            }
            if (seen.size >= metadata.coverage.recordCount) fail('record stream exceeds declared coverage');
            const record = snapshot(next.value, maxValueBytes);
            validateRecord(record, metadata);
            await verifyPreparedRecord(record,metadata,{signal:requestSignal});
            if (seen.has(record.id)) fail(`duplicate record id: ${record.id}`);
            seen.add(record.id);
            yield record;
          }
        } finally {
          seen.clear();
          // Do not wait indefinitely on a transport stalled in next().
          if (!complete) closeIterator(iterator);
        }
      },
    };
    if (metadata.projections && Object.keys(metadata.projections).length) {
      handle.projection = async (key, { signal: projectionSignal } = {}) => {
        const descriptor = Object.hasOwn(metadata.projections, key) && metadata.projections[key];
        if (!descriptor || typeof transport.projection !== 'function') fail('prepared projection is unavailable');
        const requestSignal = signal && projectionSignal ? AbortSignal.any([signal, projectionSignal]) : projectionSignal ?? signal;
        await checkAdmission(proof,requestSignal);
        const result = snapshot(await cancellable(() => transport.projection(metadata, key, { signal: requestSignal }), requestSignal), maxValueBytes);
        if (result.datasetId !== metadata.datasetId || result.revision !== metadata.revision) fail('projection identity or revision mismatch');
        const payload = result.payload;
        if (!object(payload) || payload[descriptor.schemaField ?? 'schema'] !== descriptor.schema) fail('prepared projection schema mismatch');
        if (payload.synthetic !== undefined && payload.synthetic !== metadata.synthetic
          &&!(nativeFixtureInputs&&payload.synthetic===false)) fail('projection synthetic status mismatch');
        await verifyPreparedProjection(payload,key,metadata,{signal:requestSignal});
        await checkAdmission(proof,requestSignal);
        return payload;
      };
    }
    return Object.freeze(handle);
  }
}

export function validateSavedRouteDescriptor(row){
 const p=row.pipeline,c=p?.coverage,r=row.preparation;
 if(row.classification!=='prepared'||row.synthetic!==false||p?.project!=='CSCI739'||p?.schema!=='csci739-saved-route-pipeline/v1'
  ||!text(p.definitionId)||!text(p.executionId)||p.revision!==row.revision||!/^sha256:[a-f0-9]{64}$/u.test(row.revision)
  ||c?.complete!==true||!Number.isSafeInteger(c.uniqueRoutes)||c.uniqueRoutes<1||!Number.isSafeInteger(c.independentGroups)||c.independentGroups<1
  ||!Number.isSafeInteger(c.observations)||c.observations<1||!Number.isSafeInteger(p.conditionCount)||p.conditionCount<1
  ||row.coverage?.recordCount!==p.conditionCount||!Array.isArray(p.memberRefs)||!p.memberRefs.length
  ||r?.status!=='validated'||r.recipeId!=='csci739-saved-route-preparation/v1'||r.validationRef?.schema!=='csci739-saved-route-replay/v1'
  ||r.validationRef.revision!==row.revision||(row.sourceSchema!==undefined&&row.sourceSchema!==p.schema))fail('Complete qualified saved-route replay required');
 sourceReferences(p.memberRefs);return true;
}
