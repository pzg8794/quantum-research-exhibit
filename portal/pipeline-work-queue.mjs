const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const canonical = value => JSON.stringify(ordered(value));
const ordered = value => Array.isArray(value) ? value.map(ordered) : object(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value;
const freeze = value => {
  if (value && typeof value === 'object') {Object.values(value).forEach(freeze); Object.freeze(value);}
  return value;
};
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const reference = value => object(value) && (/^[a-f0-9]{64}$/.test(value.sha256 ?? '')
  && /^[a-f0-9]{40}$/.test(value.commit ?? '') && typeof value.repository === 'string'
  && /^[\w.-]+\/[\w.-]+$/.test(value.repository) && typeof value.path === 'string'
  && value.path.length > 0 && !value.path.startsWith('/') && !value.path.split('/').includes('..')
  || /^[a-f0-9]{64}$/.test(value.content_sha256 ?? '') && typeof value.provider_id === 'string'
  && value.provider_id.length > 0 && typeof value.storage_version === 'string' && value.storage_version.length > 0);
const axes = ['allocators', 'attacks', 'models', 'modes', 'scales', 'runs', 'runPositions'];
const fields = ['allocator', 'attack', 'model', 'mode', 'scale', 'runCount', 'runPosition'];
const settingsFields = ['groupId', 'context', ...fields].sort();
const queueReference = value => object(value) && typeof value.path === 'string'
  && /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.md$/.test(value.path)
  && /^[a-f0-9]{64}$/.test(value.sha256 ?? '') && Number.isSafeInteger(value.bytes)
  && value.bytes > 0 && value.bytes <= 1024 * 1024;
const unknown = source => freeze({schema: 'pipeline-work-queue/v1', source: source ?? null, state: 'unknown',
  expectedCount: null, verifiedCount: null, missingCount: null, pendingKeys: [],
  duplicateRecords: 0, rejectedRecords: 0, unexpectedRecords: 0,
  reason: 'Canonical expected configuration and pinned completion evidence are not bound.'});

function domain(values, name) {
  if (!Array.isArray(values) || !values.length || values.length > 10000
    || values.some(value => value == null || typeof value === 'number' && !Number.isFinite(value))
    || new Set(values.map(canonical)).size !== values.length) throw new Error(`Explicit unique ${name} values required.`);
  return values;
}

function reconcile(entry, maximumWork) {
  const plan = entry.executionPlan;
  if (!reference(entry.source) || plan == null || Array.isArray(plan.groups) && !plan.groups.length) {
    return {work: unknown(entry.source), components: {}};
  }
  if (plan.schema !== 'pipeline-work-plan/v1' || !Array.isArray(plan.groups) || plan.groups.length > 128) throw new Error('Canonical compatible configuration groups required.');
  const expected = new Map(), groups = new Set();
  const components = Object.fromEntries(axes.map(axis => [axis, new Map()]));
  for (const group of plan.groups) {
    if (typeof group.id !== 'string' || !group.id || groups.has(group.id) || !object(group.context)) throw new Error('Unique compatible group and original context required.');
    groups.add(group.id);
    const choices = [domain(group.allocators, 'allocators'), domain(group.attacks, 'attacks'),
      domain(group.models, 'models'), domain(group.modes, 'modes'), domain(group.scales, 'scales')];
    if (choices.slice(0, 4).some(values => values.some(value => typeof value !== 'string' || !value))
      || group.scales.some(value => typeof value !== 'number' || value <= 0)) throw new Error('Named configuration identities and positive scales required.');
    const schedules = domain(group.schedules, 'schedules'), runCounts = new Set();
    for (const schedule of schedules) {
      if (!Number.isSafeInteger(schedule.runCount) || schedule.runCount < 1 || runCounts.has(schedule.runCount)) throw new Error('Distinct explicit run-count schedules required.');
      runCounts.add(schedule.runCount);
      const positions = domain(schedule.positions, 'run positions');
      if (positions.length !== schedule.runCount) throw new Error('Run positions must preserve their declared schedule.');
      const count = choices.reduce((total, values) => total * values.length, positions.length);
      if (!Number.isSafeInteger(count) || expected.size + count > maximumWork) throw new Error('Expected work exceeds the configured bound.');
      const visit = (index, selected) => {
        if (index < choices.length) {for (const value of choices[index]) visit(index + 1, [...selected, value]); return;}
        for (const position of positions) {
          const values = [...selected, schedule.runCount, position];
          const settings = {groupId: group.id, context: group.context, ...Object.fromEntries(fields.map((field, fieldIndex) => [field, values[fieldIndex]]))};
          const key = canonical(settings);
          expected.set(key, settings);
          axes.forEach((axis, axisIndex) => {
            const identity = canonical(values[axisIndex]);
            if (!components[axis].has(identity)) components[axis].set(identity, {value: values[axisIndex], keys: []});
            components[axis].get(identity).keys.push(key);
          });
        }
      };
      visit(0, []);
    }
  }
  const actual = new Set();
  let duplicateRecords = 0, rejectedRecords = 0, unexpectedRecords = 0;
  if (!Array.isArray(entry.completionRecords ?? [])) throw new Error('Explicit verified completion records required.');
  for (const row of entry.completionRecords ?? []) {
    if (row.verified !== true || typeof row.sourceRecordId !== 'string' || !row.sourceRecordId
      || !reference(row.sourceRef) || !reference(row.receiptRef) || !object(row.settings)
      || canonical(Object.keys(row.settings).sort()) !== canonical(settingsFields)) {rejectedRecords++; continue;}
    const key = canonical(row.settings);
    if (!expected.has(key)) {unexpectedRecords++; continue;}
    if (actual.has(key)) duplicateRecords++;
    actual.add(key);
  }
  const pendingKeys = [...expected.keys()].filter(key => !actual.has(key));
  const work = {schema: 'pipeline-work-queue/v1', source: entry.source, scope: 'source-set',
    state: pendingKeys.length ? actual.size ? 'partial' : 'pending' : 'complete',
    expectedCount: expected.size, verifiedCount: actual.size, missingCount: pendingKeys.length,
    pendingKeys, duplicateRecords, rejectedRecords, unexpectedRecords};
  const summaries = Object.fromEntries(axes.map(axis => {
    const values = [...components[axis].values()];
    const verified = values.filter(item => item.keys.every(key => actual.has(key)));
    const missing = values.filter(item => !item.keys.every(key => actual.has(key)));
    return [axis, {expected: values.map(item => item.value), verified: verified.map(item => item.value),
      missing: missing.map(item => item.value), expectedCount: values.length, verifiedCount: verified.length,
      missingCount: missing.length, completed: verified.length, expectedWork: values.reduce((total, item) => total + item.keys.length, 0),
      workCounts: values.map(item => ({value: item.value, expectedCount: item.keys.length,
        verifiedCount: item.keys.filter(key => actual.has(key)).length,
        missingCount: item.keys.filter(key => !actual.has(key)).length}))}];
  }));
  return freeze(structuredClone({work, components: summaries}));
}

function reconcileMatrix(entry, maximumWork, sourceValue) {
  const matrix = entry.executionPlan?.pipelineMatrix;
  if (matrix === undefined) return sourceValue;
  const requirements = matrix?.requirements;
  if (matrix?.schema !== 'pipeline-expected-matrix/v1' || !object(requirements)
    || !reference(requirements.sourceRef) || !Array.isArray(matrix.groups) || !matrix.groups.length
    || matrix.groups.length > 128) throw new Error('Pinned full-pipeline requirements and compatible matrix groups required.');
  for (const axis of ['allocators', 'attacks', 'modes', 'scales']) domain(requirements[axis], axis);
  if (!Array.isArray(requirements.spectrumLevels)
    || requirements.spectrumLevels.length && domain(requirements.spectrumLevels, 'spectrum levels').some(level => typeof level !== 'string' || !level)) throw new Error('Explicit regular or Spectrum requirements required.');
  const originalGroups = new Map(entry.executionPlan.groups.map(group => [group.id, group]));
  const bindings = new Map(), contexts = new Set(), groups = [];
  const attackAliases = requirements.attackAliases ?? {};
  if (!object(attackAliases) || Object.values(attackAliases).some(value => !requirements.attacks.includes(value))) throw new Error('Threat aliases must resolve to declared canonical identities.');
  for (const group of matrix.groups) {
    if (typeof group.id !== 'string' || !group.id || !object(group.context) || !reference(group.basisRef)
      || !Array.isArray(group.members) || !group.members.length
      || !['family', 'campaign'].every(key => typeof group.context[key] === 'string' && group.context[key].length)
      || !['frameSchedule', 'heldSettings'].every(key => object(group.context[key])) || !reference(group.context.sourceLineage)
      || Object.hasOwn(group.context, 'spectrumLevel')) throw new Error('Explicit compatible campaign, frame, settings and source-lineage bindings required.');
    const identity = canonical({context: group.context, models: [...domain(group.models, 'models')].sort(),
      schedules: domain(group.schedules, 'schedules').map(schedule => ({runCount: schedule.runCount,
        positions: [...domain(schedule.positions, 'positions')].map(canonical).sort()})).sort((first, second) => first.runCount - second.runCount)});
    if (contexts.has(identity)) throw new Error('Duplicate compatible matrix cohort.');
    contexts.add(identity);
    const levels = requirements.spectrumLevels.length ? requirements.spectrumLevels : [null];
    for (const level of levels) groups.push({id: `${group.id}:${level ?? 'regular'}`,
      context: {...group.context, spectrumLevel: level}, models: group.models, schedules: group.schedules,
      ...Object.fromEntries(['allocators', 'attacks', 'modes', 'scales'].map(axis => [axis, requirements[axis]]))});
    for (const member of group.members) {
      const original = originalGroups.get(member.groupId);
      if (!original || bindings.has(member.groupId) || canonical(member.context) !== canonical(original.context)
        || !levels.some(level => canonical(level) === canonical(member.spectrumLevel))
        || original.models.some(model => !group.models.includes(model))
        || ['allocators', 'modes', 'scales'].some(axis => original[axis].some(value => !requirements[axis].includes(value)))
        || original.attacks.some(value => !requirements.attacks.includes(attackAliases[value] ?? value))
        || original.schedules.some(schedule => !group.schedules.some(target => target.runCount === schedule.runCount
          && schedule.positions.every(position => target.positions.some(value => canonical(position) === canonical(value)))))) throw new Error('Matrix member must bind its exact original context, schedule and required identities once.');
      bindings.set(member.groupId, {original, group: groups.find(value => value.id === `${group.id}:${member.spectrumLevel ?? 'regular'}`)});
    }
  }
  if (bindings.size !== originalGroups.size) throw new Error('Every source group must be retained in the full pipeline matrix.');
  const completionRecords = [];
  let unboundRecords = 0;
  for (const row of entry.completionRecords ?? []) {
    const binding = bindings.get(row.settings?.groupId);
    const original = binding?.original;
    const matchesRef = (references, actual) => !references || canonical(references[row.settings.allocator]) === canonical(actual);
    if (!binding || canonical(row.settings.context) !== canonical(original.context)
      || canonical(Object.keys(row.settings).sort()) !== canonical(settingsFields)
      || fields.slice(0, 5).some((field, index) => !original[axes[index]].includes(row.settings[field]))
      || !original.schedules.some(schedule => schedule.runCount === row.settings.runCount
        && schedule.positions.some(position => canonical(position) === canonical(row.settings.runPosition)))
      || !matchesRef(original.sourceRefsByAllocator, row.sourceRef)
      || !matchesRef(original.receiptRefsByAllocator, row.receiptRef)) {unboundRecords++; continue;}
    completionRecords.push({...row, settings: {...row.settings, groupId: binding.group.id,
      context: binding.group.context, attack: attackAliases[row.settings.attack] ?? row.settings.attack}});
  }
  const value = reconcile({...entry, executionPlan: {schema: 'pipeline-work-plan/v1', groups}, completionRecords}, maximumWork);
  return freeze(structuredClone({...value, sourceWork: sourceValue.work, work: {...value.work, scope: 'full-pipeline-matrix',
    requirementsRef: requirements.sourceRef, unboundRecords,
    basis: 'Distinct compatible matrix keys; source captures and preparation remain independent.'}}));
}

function validateQueueWork(work, source) {
  const pendingValid = Array.isArray(work?.pendingKeys)
    ? work.pendingKeys.length === work.missingCount && new Set(work.pendingKeys).size === work.pendingKeys.length
      && work.pendingKeys.every(key => typeof key === 'string')
    : queueReference(work?.pendingRef);
  if (!object(work) || work.schema !== 'pipeline-work-queue/v1' || canonical(work.source) !== canonical(source)
    || ![work.expectedCount, work.verifiedCount, work.missingCount].every(nonnegative) || !work.expectedCount
    || work.expectedCount !== work.verifiedCount + work.missingCount || !pendingValid
    || work.state !== (work.missingCount ? work.verifiedCount ? 'partial' : 'pending' : 'complete')) throw new Error('Tracker projection counts disagree with its pending queue.');
}

export function validateWorkQueueProjection(value, source) {
  if (!object(value) || value.schema !== 'pipeline-tracker-entry/v1' || !reference(source)
    || canonical(value.source) !== canonical(source) || !object(value.components)) throw new Error('Tracker projection must match its exact canonical record pin.');
  const work = value.work;
  validateQueueWork(work, source);
  if (work.scope === 'full-pipeline-matrix') {
    if (!reference(work.requirementsRef) || !object(value.sourceWork)) throw new Error('Full matrix must retain pinned requirements and independent source work.');
    validateQueueWork(value.sourceWork, source);
  }
  for (const axis of axes) {
    const component = value.components[axis];
    if (!object(component) || ![component.expectedCount, component.verifiedCount, component.missingCount].every(nonnegative)
      || component.expectedCount !== component.verifiedCount + component.missingCount
      || !['expected', 'verified', 'missing'].every(key => Array.isArray(component[key]) && component[key].length === component[`${key}Count`])
      || new Set(component.expected.map(canonical)).size !== component.expectedCount
      || canonical([...component.verified, ...component.missing].map(canonical).sort()) !== canonical(component.expected.map(canonical).sort())) throw new Error('Tracker component sets disagree with their counts.');
    if (component.workCounts !== undefined && (!Array.isArray(component.workCounts)
      || component.workCounts.length !== component.expectedCount
      || canonical(component.workCounts.map(row => row.value)) !== canonical(component.expected)
      || component.workCounts.some(row => ![row.expectedCount, row.verifiedCount, row.missingCount].every(nonnegative)
        || row.expectedCount !== row.verifiedCount + row.missingCount)
      || ['expectedCount', 'verifiedCount', 'missingCount'].some(key => component.workCounts.reduce((total, row) => total + row[key], 0) !== work[key]))) throw new Error('Tracker per-value work counts must conserve the exact matrix.');
  }
  return freeze(structuredClone(value));
}

class PipelineTrackerEntry {
  constructor(entry, maximumWork) {
    this.pipelineId = entry.pipelineId;
    this.name = entry.name ?? `Pipeline${entry.pipelineId}`;
    this.source = structuredClone(entry.source ?? null);
    const value = entry.projection ? validateWorkQueueProjection(entry.projection, entry.source)
      : reconcileMatrix(entry, maximumWork, reconcile(entry, maximumWork));
    this.values = new Map(Object.entries(value.components));
    this.values.set('work', value.work);
    this.values.set('sourceWork', value.sourceWork ?? value.work);
    this.values.set('threats', this.values.get('attacks'));
    this.components = value.components;
  }
  get(key) {return this.values.get(key) ?? null;}
  toJSON({pendingRef} = {}) {
    const work = structuredClone(this.get('work'));
    const sourceWork = work.scope === 'full-pipeline-matrix' ? structuredClone(this.get('sourceWork')) : undefined;
    if (pendingRef !== undefined) {
      if (!queueReference(pendingRef)) throw new Error('Bounded version-relative queue reference required.');
      delete work.pendingKeys;
      work.pendingRef = structuredClone(pendingRef);
      if (sourceWork) {delete sourceWork.pendingKeys; sourceWork.pendingRef = structuredClone(pendingRef);}
    }
    return {schema: 'pipeline-tracker-entry/v1', pipelineId: this.pipelineId, name: this.name,
      source: structuredClone(this.source), work, ...(sourceWork ? {sourceWork} : {}), components: structuredClone(this.components)};
  }
}

export function decodeWorkRecords(payload) {
  if (!object(payload) || payload.schema !== 'pipeline-work-records/v1') throw new Error('Versioned work records required.');
  if (!object(payload.executionPlan) || payload.executionPlan.schema !== 'pipeline-work-plan/v1'
    || !Array.isArray(payload.executionPlan.groups) || payload.executionPlan.groups.length === 0) throw new Error('Canonical execution plan required in a work sidecar.');
  if (Array.isArray(payload.completionRecords)) return {executionPlan: payload.executionPlan, completionRecords: payload.completionRecords};
  if (!Array.isArray(payload.contexts) || !payload.contexts.every(object) || !Array.isArray(payload.evidence)
    || !payload.evidence.every(object) || !Array.isArray(payload.completed) || payload.completed.length > 100000) throw new Error('Bounded compact work evidence required.');
  const completionRecords = payload.completed.map(row => {
    if (!Array.isArray(row) || row.length !== 11 || !Number.isInteger(row[1]) || !Number.isInteger(row[9])
      || !Object.hasOwn(payload.contexts, row[1]) || !Object.hasOwn(payload.evidence, row[9])) throw new Error('Compact work indices must resolve to retained context and evidence.');
    return {...payload.evidence[row[9]], sourceRecordId: row[10], settings: {groupId: row[0], context: payload.contexts[row[1]],
      ...Object.fromEntries(fields.map((field, index) => [field, row[index + 2]]))}};
  });
  return {executionPlan: payload.executionPlan, completionRecords};
}

export class PipelineTracker {
  constructor(entries = [], {revision, maximumWork = 100000} = {}) {
    if (!/^[a-f0-9]{40}$/.test(revision ?? '') || !Number.isSafeInteger(maximumWork) || maximumWork < 1) throw new Error('Pinned Git revision and bounded work required.');
    this.revision = revision;
    this.maximumWork = maximumWork;
    this.entries = new Map();
    this.aliases = new Map();
    entries.forEach(entry => this.register(entry));
  }
  register(entry) {
    if (!Number.isSafeInteger(entry.pipelineId) || entry.pipelineId < 1) throw new Error('Exact positive pipeline ID required.');
    const value = new PipelineTrackerEntry(entry, this.maximumWork);
    this.entries.set(entry.pipelineId, value);
    for (const alias of [String(entry.pipelineId), `Pipeline${entry.pipelineId}`, `Pipeline ${entry.pipelineId}`, entry.name]) {
      if (typeof alias === 'string' && alias) this.aliases.set(alias, this.aliases.has(alias) && this.aliases.get(alias) !== entry.pipelineId ? null : entry.pipelineId);
    }
    return value;
  }
  get(key) {return this.entries.get(this.aliases.get(String(key))) ?? null;}
  toJSON() {return {schema: 'pipeline-tracker/v1', revision: this.revision,
    pipelines: Object.fromEntries([...this.entries].map(([pipelineId, entry]) => [`Pipeline${pipelineId}`, entry.toJSON()]))};}
}

export function projectFamilyChildWork(entry, {maximumWork = 100000} = {}) {
  const identity = entry?.identity, source = entry?.source;
  if (!object(identity) || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(identity.family ?? '')
    || ![identity.family, `${identity.family}-S`].includes(identity.variant)
    || !/^[0-9]+$/.test(identity.key ?? '') || typeof identity.key !== 'string'
    || !reference(source) || !/^[a-f0-9]{40}$/.test(source.commit ?? '')
    || !/^[a-f0-9]{64}$/.test(source.sha256 ?? '') || !/^[\w.-]+\/[\w.-]+$/.test(source.repository ?? '')
    || source.path !== `${identity.variant}/${identity.key}/PIPELINE.md`
    || !Number.isSafeInteger(maximumWork) || maximumWork < 1 || maximumWork > 100000
    || entry.pipelineId !== undefined || entry.projection !== undefined) {
    throw new Error('Exact family-child identity, Git pin and bounded projection required; no numeric alias.');
  }
  const matrix = entry.executionPlan?.pipelineMatrix;
  if (!matrix || canonical(matrix.requirements?.sourceRef) !== canonical(source)
    || !Array.isArray(matrix.groups) || matrix.groups.some(group => group.context?.family !== identity.family)
    || canonical(matrix.requirements.spectrumLevels) !== canonical(identity.variant === identity.family ? [] : ['LOW', 'MEDIUM', 'HIGH'])
    || !Array.isArray(entry.executionPlan.groups) || !entry.executionPlan.groups.length
    || !Array.isArray(entry.completionRecords) || entry.completionRecords.length > 100000
    || entry.executionPlan.groups.some(group => !object(group.sourceRefsByAllocator)
      || !object(group.receiptRefsByAllocator)
      || !Array.isArray(group.allocators) || group.allocators.some(allocator =>
        !reference(group.sourceRefsByAllocator[allocator]) || !reference(group.receiptRefsByAllocator[allocator])))) {
    throw new Error('Child-pinned matrix and exact source/receipt bindings required.');
  }
  const originalGroups = new Map(entry.executionPlan.groups.map(group => [group.id, group]));
  for (const row of entry.completionRecords) {
    const settings = row?.settings, original = originalGroups.get(settings?.groupId);
    if (!original || !object(settings) || canonical(Object.keys(settings).sort()) !== canonical(settingsFields)
      || canonical(settings.context) !== canonical(original.context)
      || fields.slice(0, 5).some((field, index) => !original[axes[index]].includes(settings[field]))
      || !original.schedules.some(schedule => schedule.runCount === settings.runCount
        && schedule.positions.some(position => canonical(position) === canonical(settings.runPosition)))
      || canonical(row.sourceRef) !== canonical(original.sourceRefsByAllocator[settings.allocator])
      || canonical(row.receiptRef) !== canonical(original.receiptRefsByAllocator[settings.allocator])) {
      throw new Error('Completion must match its exact original group settings, source and receipt before either reconciliation.');
    }
  }
  const value = reconcileMatrix(entry, maximumWork, reconcile(entry, maximumWork));
  return freeze(structuredClone({schema: 'family-child-work-projection/v1', identity, source,
    childCompleteness: 'unknown', ...value, work: {...value.work, scope: 'family-child-bound-cohorts'},
    boundary: 'Only explicitly bound cohorts; not whole-child completeness or physical object counts.'}));
}

export const unknownPipelineWork = unknown;
