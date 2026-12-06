// Read-only access to the R14 loopback PreviewHandler's prepared-product routes.
// The host resolves verified existing-datalake products; this module only reads
// JSON/NDJSON. It owns no publisher, credentials, storage or raw-data adapter.
const MiB = 1024 * 1024;
const fail = message => { throw new Error(`Prepared datalake access: ${message}`); };
const isIdentity = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 1024;
const aborted = signal => { if (signal?.aborted) throw new DOMException('Prepared access cancelled','AbortError'); };

async function withSignal(operation,signal,discard) {
  aborted(signal);
  if (!signal) return operation();
  let listener;
  const cancellation = new Promise((resolve,reject) => {
    listener = () => reject(new DOMException('Prepared access cancelled','AbortError'));
    signal.addEventListener('abort',listener,{once:true});
  });
  try {
    const work = Promise.resolve().then(() => { aborted(signal); return operation(); }).then(value => {
      if (signal.aborted) { discard?.(value); aborted(signal); }
      return value;
    });
    const value = await Promise.race([work,cancellation]);
    if (signal.aborted) { discard?.(value); aborted(signal); }
    return value;
  } finally { signal.removeEventListener('abort',listener); }
}

function cancelResponse(response) {
  if (typeof response?.body?.cancel === 'function') Promise.resolve().then(() => response.body.cancel()).catch(() => {});
}

function releaseReader(reader,complete) {
  // Cancellation must begin while this reader still owns its lock.
  if (!complete) {
    try { Promise.resolve(reader.cancel()).catch(() => {}); } catch { /* Already released/closed by the transport. */ }
  }
  try { reader.releaseLock(); } catch { /* A stalled read is cancelled above. */ }
}

function limit(value,name,maximum) {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) fail(`invalid ${name} byte bound`);
  return value;
}

function bodyReader(response,bound) {
  const declared = response.headers.get('content-length');
  if (declared !== null && (!/^\d+$/u.test(declared) || !Number.isSafeInteger(Number(declared)) || Number(declared) > bound)) {
    cancelResponse(response); fail('response exceeds its declared byte bound');
  }
  if (!response.body || typeof response.body.getReader !== 'function') { cancelResponse(response); fail('a readable response byte stream is required'); }
  return response.body.getReader();
}

async function readJSON(response,bound,signal) {
  const reader = bodyReader(response,bound),decoder = new TextDecoder('utf-8',{fatal:true});
  let bytes = 0,complete = false,text = '';
  try {
    while (true) {
      const next = await withSignal(() => reader.read(),signal);
      if (next.done) { text += decoder.decode(); complete = true; break; }
      if (!(next.value instanceof Uint8Array)) fail('response yielded a non-byte chunk');
      bytes += next.value.byteLength;
      if (bytes > bound) fail('response exceeds its byte bound');
      text += decoder.decode(next.value,{stream:true});
    }
    aborted(signal);
    return JSON.parse(text);
  } finally { releaseReader(reader,complete); }
}

async function* readRecords(response,{maxRecordBytes,maxStreamBytes},signal) {
  const reader = bodyReader(response,maxStreamBytes),decoder = new TextDecoder('utf-8',{fatal:true});
  let total = 0,pendingBytes = 0,pending = '',complete = false;
  const parse = line => {
    const record = JSON.parse(line);
    if (!record || typeof record !== 'object' || Array.isArray(record)) fail('NDJSON must contain prepared record objects');
    return record;
  };
  try {
    while (true) {
      const next = await withSignal(() => reader.read(),signal);
      if (next.done) {
        pending += decoder.decode();
        if (pending.trim()) yield parse(pending);
        aborted(signal);
        complete = true;
        return;
      }
      const chunk = next.value;
      if (!(chunk instanceof Uint8Array)) fail('response yielded a non-byte chunk');
      total += chunk.byteLength;
      if (total > maxStreamBytes || chunk.byteLength > Math.max(maxRecordBytes,MiB)) fail('record stream exceeds its byte bound');
      let start = 0;
      while (start < chunk.byteLength) {
        aborted(signal);
        const newline = chunk.indexOf(10,start),end = newline < 0 ? chunk.byteLength : newline;
        pendingBytes += end - start;
        if (pendingBytes > maxRecordBytes) fail('record exceeds its byte bound');
        pending += decoder.decode(chunk.subarray(start,end),{stream:newline < 0});
        if (newline >= 0) {
          if (pending.trim()) yield parse(pending);
          pending = ''; pendingBytes = 0;
        }
        start = end + (newline >= 0 ? 1 : 0);
      }
    }
  } finally { releaseReader(reader,complete); }
}

export function createDatalakeTransport({fetchImpl = globalThis.fetch,baseURL = globalThis.location?.href,apiPath='/api/prepared',apiOrigin=null,
  maxMetadataBytes = 16 * MiB,maxResolvedMetadataBytes = maxMetadataBytes,maxProjectionBytes = 16 * MiB,maxRecordBytes = 4 * MiB,maxStreamBytes = 128 * MiB} = {}) {
  if (typeof fetchImpl !== 'function') fail('fetch access is unavailable');
  let base;
  try { base = new URL(baseURL); } catch { fail('an explicit current loopback origin is required'); }
  const loopback=['localhost','127.0.0.1','[::1]'].includes(base.hostname);
  if ((!loopback && base.protocol!=='https:') || !['http:','https:'].includes(base.protocol)
    || base.username || base.password || (globalThis.location?.origin && globalThis.location.origin !== base.origin)) fail('access must use the current application origin over HTTPS or loopback');
  if(typeof apiPath!=='string'||!/^\/api\/(?:[a-z0-9-]+\/)*prepared$/u.test(apiPath))fail('an explicit same-origin prepared API path is required');
  // Deployment configuration may place the existing read-only prepared API on
  // another loopback port. Dataset identities never choose an API or renderer.
  let endpoint=base;
  if(apiOrigin!==null){
    try{endpoint=new URL(apiOrigin);}catch{fail('an explicit loopback API origin is required');}
    if(endpoint.origin!==apiOrigin||(!loopback&&endpoint.origin!==base.origin)||endpoint.protocol!==base.protocol||endpoint.hostname!==base.hostname
      ||endpoint.username||endpoint.password)fail('prepared API must use the configured local application host');
  }
  const sameOrigin=endpoint.origin===base.origin;
  maxMetadataBytes = limit(maxMetadataBytes,'metadata',16 * MiB);
  maxResolvedMetadataBytes = limit(maxResolvedMetadataBytes,'resolved metadata',64 * MiB);
  maxProjectionBytes = limit(maxProjectionBytes,'projection',64 * MiB);
  maxRecordBytes = limit(maxRecordBytes,'record',16 * MiB);
  maxStreamBytes = limit(maxStreamBytes,'stream',1024 * MiB);
  const identities = (purpose,{datasetId,revision} = {},pin = false) => {
    if (!isIdentity(purpose) || (datasetId !== undefined && !isIdentity(datasetId)) || (revision !== undefined && !isIdentity(revision)) || (pin && (!isIdentity(datasetId) || !isIdentity(revision)))) fail('purpose and pinned dataset identities are required');
    return {purpose,...(datasetId === undefined ? {} : {datasetId}),...(revision === undefined ? {} : {revision})};
  };
  const request = async (operation,parameters,signal) => {
    const url = new URL(`${apiPath}/${operation}`,endpoint.origin);
    for (const [key,value] of Object.entries(parameters)) url.searchParams.set(key,value);
    const response = await withSignal(() => fetchImpl(url.href,{method:'GET',mode:sameOrigin?'same-origin':'cors',credentials:sameOrigin?'same-origin':'omit',
      cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal,
      headers:{Accept:operation === 'records' ? 'application/x-ndjson' : 'application/json'}}),signal,cancelResponse);
    try {
      if (!response || !response.ok) fail(`${operation} request failed (HTTP ${response?.status ?? 'unavailable'})`);
      if (response.redirected || (response.url && response.url !== url.href)) fail('redirected prepared access is not permitted');
      const type = response.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase();
      if (operation === 'records' ? !['application/x-ndjson','application/ndjson'].includes(type) : type !== 'application/json') fail('unexpected prepared response content type');
    } catch (error) { cancelResponse(response); throw error; }
    return response;
  };
  return Object.freeze({
    async projectObject({projectId,datasetId,revision,signal}={}){
      if(!['quantum_routing','quantum_fairness_routing','quantum_kernel'].includes(projectId)
        ||!isIdentity(datasetId)||!isIdentity(revision))fail('an exact registered project and dataset selection is required');
      const response=await request('project-object',{projectId,datasetId,revision},signal);
      return readJSON(response,4*MiB,signal);
    },
    async catalog({purpose,includeLegacy = false,signal} = {}) {
      if (typeof includeLegacy !== 'boolean') fail('catalog legacy permission must be boolean');
      const response = await request('catalog',{...identities(purpose),includeLegacy:String(includeLegacy)},signal);
      return readJSON(response,maxMetadataBytes,signal);
    },
    async resolve(purpose,{datasetId,revision,signal} = {}) {
      const response = await request('resolve',identities(purpose,{datasetId,revision}),signal);
      return readJSON(response,datasetId && revision ? maxResolvedMetadataBytes : maxMetadataBytes,signal);
    },
    async *stream(metadata,{signal} = {}) {
      const parameters = identities(metadata?.purpose,metadata,true);
      const response = await request('records',parameters,signal);
      yield* readRecords(response,{maxRecordBytes,maxStreamBytes},signal);
    },
    async projection(metadata,key,{signal} = {}) {
      if (!isIdentity(key) || !Object.hasOwn(metadata?.projections ?? {},key)) fail('only declared prepared projection keys may be read');
      const response = await request('projection',{...identities(metadata?.purpose,metadata,true),key},signal);
      return readJSON(response,maxProjectionBytes,signal);
    },
  });
}
