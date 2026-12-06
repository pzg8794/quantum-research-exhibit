const digestPattern=/^[a-f0-9]{64}$/;
const identity=value=>value&&typeof value.id==='string'&&value.id.length>0&&digestPattern.test(value.sha256??'')&&Number.isSafeInteger(value.bytes)&&value.bytes>0;
const same=(first,second)=>first.sha256===second.sha256&&first.bytes===second.bytes;

export function canonicalReferences(entry){
  const projection=entry.status?.reference_consolidation;if(!projection)return null;
  if(projection.schema!=='pipeline-canonical-references/v1'||projection.pipelineNumber!==Number(entry.pipelineId)
    ||projection.sourcePin?.sha256!==entry.status?.queryIndex?.source?.sha256
    ||!Array.isArray(projection.sources)||!projection.sources.every(source=>identity(source)&&source.pipelineNumber===Number(entry.pipelineId))
    ||new Set(projection.sources.map(source=>source.id)).size!==projection.sources.length
    ||!Array.isArray(projection.activeSourceIds)||new Set(projection.activeSourceIds).size!==projection.activeSourceIds.length
    ||!Array.isArray(projection.aliases)||!Array.isArray(projection.incomingAliases)
    ||projection.originalCount!==projection.sources.length||projection.activeCount!==projection.activeSourceIds.length
    ||projection.aliases.length+projection.activeCount!==projection.originalCount)throw new Error('Canonical reference projection is invalid.');
  const sources=new Map(projection.sources.map(source=>[source.id,source])),active=new Set(projection.activeSourceIds),aliases=new Set();
  for(const alias of projection.aliases){
    const source=sources.get(alias.source?.id),target=alias.canonical;
    if(!identity(alias.source)||!identity(target)||!source||!same(source,alias.source)||!same(source,target)
      ||alias.source.pipelineNumber!==Number(entry.pipelineId)||!Number.isSafeInteger(target.pipelineNumber)||target.pipelineNumber<=0||active.has(source.id)||aliases.has(source.id)
      ||target.id===source.id||target.pipelineNumber===Number(entry.pipelineId)&&!active.has(target.id))throw new Error('Duplicate reference does not match its canonical source.');
    aliases.add(source.id);
  }
  if([...active].some(id=>!sources.has(id))||projection.sources.some(source=>!active.has(source.id)&&!aliases.has(source.id))
    ||new Set([...active].map(id=>sources.get(id)?.sha256)).size!==active.size
    ||!Array.isArray(projection.eligibleSourceIds)||new Set(projection.eligibleSourceIds).size!==projection.eligibleSourceIds.length
    ||projection.eligibleSourceIds.some(id=>!active.has(id)))throw new Error('Canonical reference membership is incomplete.');
  const incoming=new Set();
  for(const alias of projection.incomingAliases){
    const target=sources.get(alias.canonical?.id);
    if(!identity(alias.source)||!identity(alias.canonical)||!target||!active.has(target.id)||!same(target,alias.source)||!same(target,alias.canonical)
      ||alias.canonical.pipelineNumber!==Number(entry.pipelineId)||!Number.isSafeInteger(alias.source.pipelineNumber)||alias.source.pipelineNumber<=0
      ||alias.source.id===target.id||incoming.has(alias.source.id))throw new Error('Canonical source alias is invalid.');
    incoming.add(alias.source.id);
  }
  for(const key of ['complete','fairness','prepared','spectrum']){
    const counts=projection.coverageCounts?.[key];
    if(!counts||counts.expected!==projection.activeCount||!Number.isSafeInteger(counts.yes)||counts.yes<0||counts.yes>counts.expected
      ||!Number.isSafeInteger(counts.unknown)||counts.unknown<0||counts.unknown>counts.expected-counts.yes)throw new Error('Canonical reference counters are invalid.');
  }
  return projection;
}

export function projectCanonicalRows(entry,rows,recordHash){
  const projection=canonicalReferences(entry);if(!projection)return rows;
  if(recordHash!==projection.sourcePin.sha256||rows.length!==projection.originalCount)throw new Error('Canonical source snapshot changed.');
  const actual=new Map(rows.map(row=>[row.id,row]));
  if(actual.size!==rows.length||projection.sources.some(source=>{
    const row=actual.get(source.id);return !row||source.sha256!==row.sha256Checksum||source.bytes!==row.size;
  }))throw new Error('Canonical source identity changed.');
  const active=new Set(projection.activeSourceIds);
  return rows.filter(row=>active.has(row.id)).map(row=>({...row,sourceRecord:{...row.sourceRecord,
    canonicalReference:{pipelineNumber:Number(entry.pipelineId),provider_id:row.id,sha256:row.sha256Checksum},
    retainedAliases:projection.incomingAliases.filter(alias=>alias.canonical.id===row.id)}}));
}
