// Shared, source-metadata-driven condition selection. This module performs
// identity-preserving filtering only; domain adapters retain all calculations.
export const ALL = '__all__';
export const UNKNOWN = '__unknown__';

export const AXES = Object.freeze([
  Object.freeze({key:'population',label:'Source population'}),
  Object.freeze({key:'topology',label:'Topology'}),
  Object.freeze({key:'networkScale',label:'Network size (nodes / routes)',note:'Physical network size. Replay-capacity multiplier is a separate setting.'}),
  Object.freeze({key:'allocator',label:'Allocator'}),
  Object.freeze({key:'replay',label:'Replay'}),
  Object.freeze({key:'capacity',label:'Replay-capacity multiplier'}),
  Object.freeze({key:'horizon',label:'Horizon'}),
  Object.freeze({key:'block',label:'Block'}),
  Object.freeze({key:'run',label:'Run position',note:'Individual entry in the original run schedule.'}),
  Object.freeze({key:'scheduleSize',label:'Runs',note:'Number of runs in the original schedule. Horizons may differ; these are not necessarily independent repeats.'}),
  Object.freeze({key:'baseFrames',label:'Base frames'}),
  Object.freeze({key:'frameStep',label:'Frame step'}),
  Object.freeze({key:'environment',label:'Environment'}),
  Object.freeze({key:'tier',label:'Tier'}),
  Object.freeze({key:'threat',label:'Threat'}),
  Object.freeze({key:'policy',label:'Policy'}),
  Object.freeze({key:'catalog',label:'Catalog'}),
]);

const AXIS_KEYS = new Set(AXES.map(axis => axis.key));
const NUMERIC_AXES = new Set(['capacity','horizon','scheduleSize','baseFrames','frameStep']);
const IDENTIFIER_AXES = new Set(['threat','policy']);
const scalar = value => value === null || typeof value === 'string' || typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value));
const axisKey = axis => typeof axis === 'string' ? axis : axis?.key;

function canonicalNumeric(value) {
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(number)) return null;
  return Object.is(number, -0) ? '0' : String(number);
}

export function normalizeFilterValue(axis, value) {
  const key = axisKey(axis);
  if (!AXIS_KEYS.has(key)) throw new TypeError(`Unknown experiment filter axis: ${key}`);
  if (value === null || value === undefined) return UNKNOWN;
  if (!scalar(value)) throw new TypeError(`Filter values for ${key} must be scalar or null.`);
  if (typeof value === 'string' && value === ALL) return ALL;
  if (typeof value === 'string' && value === UNKNOWN) return UNKNOWN;
  if (NUMERIC_AXES.has(key)) {
    const normalized = canonicalNumeric(value);
    if (normalized === null) throw new TypeError(`Filter values for ${key} must be numeric.`);
    return normalized;
  }
  if (IDENTIFIER_AXES.has(key)) return String(value).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return String(value);
}

function dimensionValues(record, key) {
  if (key === 'population') return [record.population];
  if (!Object.hasOwn(record.dimensions, key)) return [];
  const value = record.dimensions[key];
  return Array.isArray(value) ? value : [value];
}

function validateRecord(record, index) {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
      typeof record.id !== 'string' || !record.id.trim() ||
      !scalar(record.population) || record.population === null ||
      (record.label !== undefined && typeof record.label !== 'string') ||
      !record.dimensions || typeof record.dimensions !== 'object' || Array.isArray(record.dimensions)) {
    throw new TypeError(`Invalid experiment record at index ${index}.`);
  }
  for (const [key, value] of Object.entries(record.dimensions)) {
    if (!AXIS_KEYS.has(key) || key === 'population') throw new TypeError(`Invalid record dimension: ${key}`);
    const values = Array.isArray(value) ? value : [value];
    if (!values.every(scalar)) throw new TypeError(`Invalid scalar/array dimension: ${key}`);
  }
}

function normalizeSelection(selection = {}) {
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) throw new TypeError('Selection must be an object.');
  const result = Object.fromEntries(AXES.map(({key}) => [key, ALL]));
  for (const [key, value] of Object.entries(selection)) {
    if (!AXIS_KEYS.has(key)) throw new TypeError(`Unknown experiment filter axis: ${key}`);
    result[key] = normalizeFilterValue(key, value);
  }
  return result;
}

function matchesRecord(record, selection, exceptAxis = null) {
  for (const {key} of AXES) {
    if (key === exceptAxis || selection[key] === ALL) continue;
    const wanted = selection[key];
    const available = dimensionValues(record, key);
    if (!available.some(value => normalizeFilterValue(key, value) === wanted)) return false;
  }
  return true;
}

function displayValue(value) {
  if (value === UNKNOWN) return 'Unknown / unrecorded';
  return String(value);
}

// Labels only: use dimensions constant within an original population, never a
// representative row's varying run/horizon as a source-family description.
function distinguishPopulations(choices, rows) {
  const groups = new Map();
  for (const choice of choices) {
    if (!groups.has(choice.label)) groups.set(choice.label, []);
    groups.get(choice.label).push(choice);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const summaries = group.map(choice => {
      const population = rows.filter(row => normalizeFilterValue('population', row.population) === choice.value);
      return new Map(AXES.filter(axis => axis.key !== 'population').flatMap(axis => {
        const values = population.flatMap(row => dimensionValues(row, axis.key));
        const unique = new Map(values.map(value => [normalizeFilterValue(axis.key, value), value]));
        return population.every(row => dimensionValues(row, axis.key).length > 0) && unique.size === 1
          ? [[axis.key, [...unique.values()][0]]] : [];
      }));
    });
    const axes = AXES.filter(axis => summaries.every(summary => summary.has(axis.key)) &&
      new Set(summaries.map(summary => normalizeFilterValue(axis.key, summary.get(axis.key)))).size > 1);
    group.forEach((choice, index) => {
      const details = axes.map(axis => `${axis.label} ${filterValueLabel(axis.key, summaries[index].get(axis.key))}`);
      if (details.length) choice.label += ' · ' + details.join(' · ');
    });
    // Identical recorded summaries must still expose distinct original IDs.
    for (const choice of group) {
      if (group.filter(other => other.label === choice.label).length > 1) {
        const peers = group.filter(other => other.label === choice.label);
        const suffixes = peers.map(other => other.value.slice(-12));
        for (const peer of peers) peer.label += ' · ' + (new Set(suffixes).size === peers.length ? peer.value.slice(-12) : peer.value);
      }
    }
  }
}

// Display-only summaries of recorded network metadata. Original filter keys,
// source descriptions and matching remain intact; no evidence is transformed.
function networkSizeLabel(value) {
  let counts;
  try {
    const tuple=JSON.parse(String(value));
    if(Array.isArray(tuple)&&tuple.length===2&&tuple.every(n=>n===null||(Number.isSafeInteger(n)&&n>=0)))counts=tuple;
  } catch { /* Legacy source facts are prose, retained in Source details. */ }
  const structured=Boolean(counts);
  if(!counts){
    const text=String(value);
    const recordedCount=kind=>{
      const noun=kind==='nodes'?'nodes?':'(?:candidate\\s+)?routes?';
      // Accept explicit complete metadata clauses, not ranges, estimates,
      // decimal fragments, resource allocations or numbers embedded in prose.
      const values=[...text.matchAll(new RegExp(`(?:^|[;:])\\s*(?:(\\d+)\\s+${noun}|${noun}\\s*[:=]?\\s+(\\d+))(?=\\s*(?:;|\\.(?!\\d)|$))`,'gi'))]
        .map(match=>Number(match[1]??match[2]));
      const unique=[...new Set(values)];
      return unique.length===1&&Number.isSafeInteger(unique[0])?unique[0]:null;
    };
    counts=[recordedCount('nodes'),recordedCount('routes')];
  }
  const [nodes,routes]=counts;
  if(nodes===null&&routes===null)return structured?'Size unrecorded · see Source details':'See Source details';
  if(nodes===null)return `${routes} routes · ${structured?'nodes unrecorded':'see Source details'}`;
  if(routes===null)return `${nodes} nodes · ${structured?'routes unrecorded':'see Source details'}`;
  return `${nodes} nodes / ${routes} routes`;
}

export function filterValueLabel(axis,value) {
  const key=axisKey(axis),normalized=normalizeFilterValue(key,value);
  if(normalized===ALL)return 'All';
  if(normalized===UNKNOWN)return displayValue(normalized);
  if(key==='capacity')return '×'+normalized;
  if(key==='networkScale')return networkSizeLabel(value);
  return String(value);
}

export class ExperimentFilter {
  constructor({records = [], initial = {}} = {}) {
    this.records = [];
    this.applied = Object.freeze(normalizeSelection(initial));
    this.draft = {...this.applied};
    this.revision = 0;
    this.replaceRecords(records);
  }

  replaceRecords(records) {
    if (!Array.isArray(records)) throw new TypeError('Experiment records must be an array.');
    const ids = new Set();
    records.forEach((record, index) => {
      validateRecord(record, index);
      if (ids.has(record.id)) throw new TypeError(`Duplicate experiment record id: ${record.id}`);
      ids.add(record.id);
    });
    // Keep original row identities: selection never rewrites or joins evidence.
    this.records = [...records];
    return this.snapshot();
  }

  get pending() {
    return AXES.some(({key}) => this.draft[key] !== this.applied[key]);
  }

  setDraft(axis, value) {
    const key = axisKey(axis);
    if (!AXIS_KEYS.has(key)) return false;
    let normalized;
    try { normalized = normalizeFilterValue(key, value); } catch { return false; }
    if (normalized !== ALL && !this.options(key).some(option => option.value === normalized)) return false;
    this.draft[key] = normalized;
    return true;
  }

  applyDraft() {
    if (!this.pending) return false;
    this.applied = Object.freeze({...this.draft});
    this.revision += 1;
    return true;
  }

  resetDraft() {
    this.draft = {...this.applied};
    return this.snapshot();
  }

  options(axis, {selection = this.draft} = {}) {
    const key = axisKey(axis);
    if (!AXIS_KEYS.has(key)) throw new TypeError(`Unknown experiment filter axis: ${key}`);
    const normalized = normalizeSelection(selection);
    // Source selection must always remain discoverable. Other option lists are
    // scoped only to that population, not to a cross-axis combination that may
    // have no matching rows; unsupported combinations remain a coverage result.
    const rows = key === 'population' || normalized.population === ALL
      ? this.records
      : this.records.filter(record => normalizeFilterValue('population', record.population) === normalized.population);
    const seen = new Set();
    const choices = [];
    for (const record of rows) {
      for (const value of dimensionValues(record, key)) {
        const normalizedValue = normalizeFilterValue(key, value);
        if (normalizedValue === ALL || seen.has(normalizedValue)) continue;
        seen.add(normalizedValue);
        let label = filterValueLabel(key,value);
        if (key === 'population' && record.label) label = record.label;
        choices.push({value: normalizedValue, label});
      }
    }
    if (key === 'population') distinguishPopulations(choices, rows);
    // Run position retains identifier normalization/matching; numeric-looking
    // positions are ordered numerically for presentation only.
    if (NUMERIC_AXES.has(key) || key === 'run') choices.sort((a, b) => {
      if (a.value === UNKNOWN) return b.value === UNKNOWN ? 0 : 1;
      if (b.value === UNKNOWN) return -1;
      const numeric = value => String(value).trim() !== '' && Number.isFinite(Number(value));
      return numeric(a.value) && numeric(b.value) ? Number(a.value) - Number(b.value)
        : String(a.value).localeCompare(String(b.value), undefined, {numeric:true});
    });
    return [{value: ALL, label: 'All'}, ...choices];
  }

  select(records = this.records, selection = this.applied) {
    if (!Array.isArray(records)) throw new TypeError('Records to select must be an array.');
    const normalized = normalizeSelection(selection);
    return records.filter(record => matchesRecord(record, normalized));
  }

  coverage(records = this.records, selection = this.applied) {
    if (!Array.isArray(records)) throw new TypeError('Records to inspect must be an array.');
    const normalized = normalizeSelection(selection);
    const unavailableAxes = AXES.filter(({key}) => normalized[key] !== ALL &&
      !records.some(record => dimensionValues(record, key).length > 0)).map(({key}) => key);
    return {matched: this.select(records, normalized).length, total: records.length, unavailableAxes};
  }

  snapshot() {
    return {applied: {...this.applied}, draft: {...this.draft}, pending: this.pending, revision: this.revision};
  }
}
