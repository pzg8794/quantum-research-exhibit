// DSCI602 reservation-service analysis. All catalog measures and eligibility
// come from the already validated FairnessModel; this module only composes views.
import {previewEvidence} from './source-model.mjs';
const clone = value => structuredClone(value);
const pct = value => value === null || !Number.isFinite(value) ? null : value * 100;
const ratio = (n, d) => d > 0 ? n / d : null;
const gap = run => run.access_gap == null ? null : pct(run.access_gap);

export class ServiceAnalysisModel {
  constructor(fairnessModel, slotPayload) {
    this.fairness = fairnessModel;
    this.slotsPayload = slotPayload ?? null;
    this.state = { catalog: 'all' };
    this.draft = { catalog: 'all' };
    this.pending = false;
    this.sources = new Map();
    this.error = fairnessModel?.error ?? null;
    const feed = fairnessModel?.feed;
    if (!this.error && (!feed || !Array.isArray(fairnessModel.catalogs) || !fairnessModel.comparison)) {
      this.error = 'Validated reservation catalog unavailable.';
    }
    this.catalogs = this.error ? [] : fairnessModel.catalogs;
    this.comparison = this.error ? null : fairnessModel.comparison;
    this.classes = this.error ? [] : fairnessModel.classes;
    this.baseline = this.error ? null : (fairnessModel.reference ?? fairnessModel.catalogs.find(r => r.role === 'reference'));
    this.validTimeline = this.timelineMatchesBaseline(slotPayload, this.baseline);
  }

  timelineMatchesBaseline(payload, baseline) {
    if (!payload || payload.schema !== 'rcc-reservation-slots-v1' || payload.synthetic !== false || !baseline) return false;
    const serviceTrace = baseline.raw_files?.find(file => file.name === 'service_trace.jsonl');
    const feedHash = this.fairness?.feedSha256 ?? this.fairness?.sourceSha256;
    if (!serviceTrace || payload.source?.file !== 'service_trace.jsonl' || payload.source?.sha256 !== serviceTrace.sha256 ||
        !/^[a-f0-9]{64}$/.test(payload.source?.feed_sha256 ?? '') || feedHash !== payload.source.feed_sha256 ||
        payload.source?.unit !== baseline.unit || payload.source?.serialized_unit_conflicts?.length !== 0 ||
        payload.source_observed_at !== (this.fairness.feed.source_observed_at ?? null)) return false;
    const run = payload.runs?.find(item => item.id === baseline.id);
    if (!run || run.run_id !== baseline.run_id || run.unit !== baseline.unit || run.slot_count !== baseline.slots ||
        !Array.isArray(run.slots) || run.slots.length !== run.slot_count) return false;
    const fields = ['offered_requests', 'awarded_requests', 'unserved_requests', 'demand_units', 'allocated_units'];
    const sum = Object.fromEntries(fields.map(k => [k, 0]));
    const roster = this.fairness.feed.classes.map(c => c.id).sort();
    const seenRows = new Set();
    for (let i = 0; i < run.slots.length; i++) {
      const slot = run.slots[i];
      if (!slot || slot.slot !== i || !Array.isArray(slot.classes) || !Array.isArray(slot.source_rows) || !slot.source_rows.length ||
          slot.source_rows.some(row => !Number.isSafeInteger(row) || row < 1 || seenRows.has(row))) return false;
      for (const row of slot.source_rows) seenRows.add(row);
      if (slot.classes.map(c => c.id).sort().join('\0') !== roster.join('\0')) return false;
      for (const k of fields) {
        if (!Number.isSafeInteger(slot[k]) || slot[k] < 0) return false;
        sum[k] += slot[k];
        if (slot.classes.reduce((n, c) => n + c[k], 0) !== slot[k]) return false;
      }
      if (slot.offered_requests !== slot.awarded_requests + slot.unserved_requests || slot.allocated_units > slot.demand_units) return false;
      for (const c of slot.classes) {
        for (const k of fields) if (!Number.isSafeInteger(c[k]) || c[k] < 0) return false;
        if (c.offered_requests !== c.awarded_requests + c.unserved_requests || c.allocated_units > c.demand_units) return false;
      }
    }
    return seenRows.size === serviceTrace.rows && [...seenRows].every(row => row <= serviceTrace.rows) &&
      fields.every(k => sum[k] === baseline[k]);
  }

  setState(key, value) {
    if (key !== 'catalog') return false;
    if (value !== 'all' && !this.catalogs.some(run => run.id === value)) return false;
    this.state.catalog = value;
    this.draft.catalog = value;
    this.pending = false;
    return true;
  }

  setDraft(key, value) {
    if (key !== 'catalog' || (value !== 'all' && !this.catalogs.some(run => run.id === value))) return false;
    this.draft.catalog = value;
    this.pending = this.draft.catalog !== this.state.catalog;
    return true;
  }

  load() {
    if (!this.pending) return false;
    this.state.catalog = this.draft.catalog;
    this.pending = false;
    return true;
  }

  applyDraft() { return this.load(); }

  source(id) {
    if (!this.sources.has(id)) throw new Error('Unknown service source identity');
    return previewEvidence(this.sources.get(id));
  }

  buildViewModel() {
    if (this.error) return { error: this.error };
    this.sources.clear();
    const addSource = (id, payload) => { this.sources.set(id, payload); return id; };
    const classMeta = this.classes.map(c => ({ id: c.id, label: c.label, color: c.color }));
    const focusRun = this.state.catalog === 'all' ? this.baseline : this.catalogs.find(r => r.id === this.state.catalog);
    const selected = this.state.catalog === 'all' ? this.catalogs : this.catalogs.filter(r => r.id === this.state.catalog);
    const exposed = focusRun?.strata?.find(s => s.id === 'exposed');
    const strata = focusRun?.strata?.filter(s => s.id === 'exposed' || s.id === 'unexposed') ?? [];
    const focusRows = strata.flatMap(stratum => stratum.classes.map(row => {
      const meta = classMeta.find(c => c.id === row.id);
      return { classId: row.id, label: meta?.label ?? row.id, condition: stratum.label,
        offered: row.offered_requests, awarded: row.awarded_requests, unserved: row.unserved_requests,
        demandUnits: row.demand_units, allocatedUnits: row.allocated_units,
        access: pct(row.access), zeroDemand: row.demand_units === 0 };
    }));
    const focusId = addSource(`service:run:${focusRun.id}`, { domain: 'DSCI602_RESERVATION_ACCESS', comparison: this.comparison, run: focusRun, stratum: exposed });
    const focus = { catalogId: focusRun.id, label: focusRun.label, condition: exposed?.label ?? 'Bursty offers present',
      rows: focusRows, allSlotRows: (focusRun?.classes ?? []).map(row => clone(row)), sourceId: focusId,
      offered: exposed?.offered_requests, awarded: exposed?.awarded_requests,
      unserved: exposed?.unserved_requests, gap: gap(exposed),
      definitions: ['Bars are shares of offered requests; awarded + unserved = offered.',
        'Access = allocated units / demand units. Zero demand is undefined, not zero.',
        'Bursty offers present/absent is an exposure partition, not a congestion threshold. Classes are workload classes.'] };

    const points = this.catalogs.filter(run=>!this.sharedCatalogIds||this.sharedCatalogIds.has(run.id)).map(run => {
      const positive = run.classes.filter(c => c.demand_units > 0 && Number.isFinite(c.access));
      const worst = positive.length ? Math.min(...positive.map(c => c.access)) : null;
      const sourceId = addSource(`service:catalog:${run.id}`, { domain: 'DSCI602_RESERVATION_ACCESS', comparison: this.comparison, run });
      return { id: run.id, label: run.label, x: pct(run.access), y: pct(worst), gap: gap(run),
        shape: run.id === this.baseline?.id ? 'square' : 'circle', sourceId,
        description: `${run.label}: total demand-normalized access ${pct(run.access)?.toFixed(2) ?? 'undefined'}%; minimum positive-demand class access ${pct(worst)?.toFixed(2) ?? 'undefined'}%; all-class gap ${gap(run)?.toFixed(2) ?? 'undefined'} pp.` };
    });
    const timelineAvailable = this.state.catalog === 'all' || this.state.catalog === this.baseline?.id;
    let timeline = { available: false, message: 'Timeline unavailable for this catalog; baseline timeline is not substituted.' };
    if (timelineAvailable && this.validTimeline) {
      const run = this.slotsPayload.runs.find(item => item.id === this.baseline.id);
      const sourceId = addSource(`service:timeline:${run.id}`, { schema: this.slotsPayload.schema, source: this.slotsPayload.source, run });
      timeline = { available: true, runId: run.id, label: this.baseline.label, slotCount: run.slot_count,
        slots: clone(run.slots), sourceId, sourceObservedAt: this.slotsPayload.source_observed_at ?? null };
    } else if (timelineAvailable) timeline.message = 'Timeline unavailable: verified baseline slot data is not available.';
    const vm = { meta: { scope: 'DSCI602 · reservation access · local source-backed view', comparison: this.comparison.label,
      sourceObservedAt: this.fairness.feed.source_observed_at ?? null, preparedAt: this.fairness.feed.prepared_at ?? null,
      classMetadata: classMeta, catalogMetadata: this.catalogs.map(r => ({ id: r.id, label: r.label, role: r.role })) },
      controls: { catalogs: this.catalogs.map(r => ({ id: r.id, label: r.label })), selected: this.state.catalog,
        draft: this.draft.catalog, pending: this.pending },
      focus, points, timeline,
      boundaries: ['Reservation awards are simulated, not physical delivery; no causal or mediation effect is established.',
        'Minimum positive-demand class access is a display descriptor; max−min gap is the source all-class gap. No global winner.',
        'Only the shared-workload comparison members supplied by FairnessModel are plotted. Catalog conditions are not pooled.'],
      sourceIds: [...this.sources.keys()] };
    this.vm = vm;
    return vm;
  }

  viewModel() { return this.buildViewModel(); }
  export() {
    const vm = this.buildViewModel();
    if (vm.error) throw new Error(vm.error);
    return previewEvidence({ domain: this.fairness.feed.domain, prepared_at: this.fairness.feed.prepared_at,
      source_observed_at: this.fairness.feed.source_observed_at ?? null, selection: this.state,
      comparison: this.comparison, focus: vm.focus, points: vm.points, timeline: vm.timeline,
      boundaries: vm.boundaries });
  }
}
