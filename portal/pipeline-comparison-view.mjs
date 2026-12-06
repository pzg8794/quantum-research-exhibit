const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));
const finite = value => typeof value === 'number' && Number.isFinite(value);
const numberText = value => finite(value) ? value.toFixed(3) : 'Unsupported';
const metricText = (value, unit = '') => finite(value) ? `${numberText(value)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}` : 'Unsupported';
const countText = value => Array.isArray(value) ? value.length : value ?? 'Unknown';
const safeColor = value => /^(#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d.,%\s]+\))$/i.test(value ?? '') ? value : '#60748f';
const supported = score => finite(score.score) && score.complete !== false;
const list = value => Array.isArray(value) ? value : [];

export function markerShape(shape, centerX, centerY, size, color) {
  const fill = escapeHTML(safeColor(color));
  const radius = finite(size) && size > 0 ? size : 6;
  const positionX = finite(centerX) ? centerX : 0;
  const positionY = finite(centerY) ? centerY : 0;
  const coordinates = vertices => vertices.map(([horizontal, vertical]) => `${positionX + horizontal * radius},${positionY + vertical * radius}`).join(' ');
  const regular = (sides, inner = 1) => Array.from({length: sides}, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / sides;
    const length = sides === 10 && index % 2 ? inner : 1;
    return [Math.cos(angle) * length, Math.sin(angle) * length];
  });
  const polygons = {
    square: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
    triangle: [[0, -1.2], [1.1, 0.9], [-1.1, 0.9]],
    diamond: [[0, -1.3], [1, 0], [0, 1.3], [-1, 0]],
    star: regular(10, 0.45), pentagon: regular(5), hexagon: regular(6), octagon: regular(8),
    cross: [[-0.35, -1], [0.35, -1], [0.35, -0.35], [1, -0.35], [1, 0.35], [0.35, 0.35], [0.35, 1], [-0.35, 1], [-0.35, 0.35], [-1, 0.35], [-1, -0.35], [-0.35, -0.35]],
    x: [[-0.7, -1], [0, -0.3], [0.7, -1], [1, -0.7], [0.3, 0], [1, 0.7], [0.7, 1], [0, 0.3], [-0.7, 1], [-1, 0.7], [-0.3, 0], [-1, -0.7]],
    bowtie: [[-1, -1], [1, 1], [1, -1], [-1, 1]],
    'triangle-down': [[-1.1, -0.9], [1.1, -0.9], [0, 1.2]],
    'triangle-left': [[-1.2, 0], [0.9, -1.1], [0.9, 1.1]],
    'triangle-right': [[1.2, 0], [-0.9, 1.1], [-0.9, -1.1]]
  };
  if (shape === 'asterisk') {
    const arms = [[-1, 0, 1, 0], [-0.5, -0.866, 0.5, 0.866], [-0.5, 0.866, 0.5, -0.866]];
    return `<path data-shape="asterisk" fill="${fill}" stroke="${fill}" stroke-width="2" d="${arms.map(([startX, startY, endX, endY]) => `M${positionX + startX * radius},${positionY + startY * radius} L${positionX + endX * radius},${positionY + endY * radius}`).join(' ')}"/>`;
  }
  if (polygons[shape]) return `<polygon data-shape="${escapeHTML(shape)}" fill="${fill}" stroke="white" stroke-width="1" points="${coordinates(polygons[shape])}"/>`;
  return `<circle data-shape="circle" fill="${fill}" stroke="white" stroke-width="1" cx="${positionX}" cy="${positionY}" r="${radius}"/>`;
}

function selectSetting(name, label, value, choices, allLabel, attribute = 'data-comparison-setting') {
  const options = choices.map(choice => typeof choice === 'object' ? {value: choice.value ?? choice.id, label: choice.label ?? choice.value ?? choice.id} : {value: choice, label: choice});
  if (allLabel) options.unshift({value: 'all', label: allLabel});
  return `<label class="pc-field"><span>${escapeHTML(label)}</span><select ${attribute}="${escapeHTML(name)}"${options.length ? '' : ' disabled'}>${options.map(option => `<option value="${escapeHTML(option.value)}"${String(option.value) === String(value) ? ' selected' : ''}>${escapeHTML(option.label)}</option>`).join('')}</select></label>`;
}

function configuration(state) {
  const settings = state.settings ?? {};
  const options = state.options ?? {};
  const pipelines = list(state.catalog?.pipelines);
  const selected = list(settings.pipelines).map(String);
  const baseline = settings.baseline ?? state.catalog?.defaultBaseline ?? 140;
  const scheduleSize = settings.scheduleSize ?? 5;
  const baselineChoices = pipelines.length ? pipelines.map(pipeline => ({value: pipeline.pipelineId, label: pipeline.label ?? `P${pipeline.pipelineId} ${pipeline.family}`})) : [{value: baseline, label: `P${baseline} · catalog pending`}];
  return `<section class="pc-card pc-configuration" aria-label="Comparison settings">
    <div class="pc-section-head"><h2>Configuration / Settings</h2><fieldset class="pc-view-options"><legend>Model comparison</legend>
      <label><input type="radio" name="comparison-view" data-comparison-setting="view" value="all"${settings.view !== 'top' ? ' checked' : ''}> All selected models</label>
      <label><input type="radio" name="comparison-view" data-comparison-setting="view" value="top"${settings.view === 'top' ? ' checked' : ''}> Top models per pipeline</label>
      ${selectSetting('topK', 'Top K', settings.topK ?? 1, [{value: 1, label: 'Top1 per pipeline'}, {value: 3, label: 'Top3 per pipeline'}])}
    </fieldset></div>
    <div class="pc-settings-grid">
      ${selectSetting('baseline', 'Baseline', baseline, baselineChoices)}
      <fieldset class="pc-pipelines"><legend>Comparison pipelines</legend><div class="pc-checks">${pipelines.map(pipeline => `<label><input type="checkbox" data-comparison-pipeline="${escapeHTML(pipeline.pipelineId)}" value="${escapeHTML(pipeline.pipelineId)}"${selected.includes(String(pipeline.pipelineId)) ? ' checked' : ''}> ${escapeHTML(pipeline.label ?? `P${pipeline.pipelineId} ${pipeline.family}`)}</label>`).join('') || '<span>Waiting for the source catalog.</span>'}</div></fieldset>
      ${selectSetting('metric', 'Fairness measure', settings.metric ?? 'parityGap', [{value: 'parityGap', label: 'Reward parity gap (proxy)'}, {value: 'minMax', label: 'Min/max group parity (%)'}, {value: 'jain', label: 'Jain group parity (%)'}])}
      ${selectSetting('allocator', 'Allocator', settings.allocator ?? 'all', list(options.allocators), 'All allocators')}
      ${selectSetting('mode', 'Replay', settings.mode ?? 'all', list(options.modes), 'T + Tb / all recorded')}
      ${selectSetting('scale', 'Scale', settings.scale ?? 'all', list(options.scales), 'All scales')}
      ${selectSetting('threat', 'Threat scope', settings.threat ?? 'all', list(options.threats), 'All recorded threats')}
      ${state.mixedRunCounts ? selectSetting('cohortView', 'Cohort view', settings.cohortView ?? 'combined', [{value:'combined',label:'All combined'},{value:'individual',label:'All individual'}]) : Array.isArray(options.scheduleSizes) ? selectSetting('scheduleSize', 'Schedule positions', scheduleSize, [...options.scheduleSizes,{value:'shared-horizons',label:'Shared horizons · keep original schedules'}]) : `<div class="pc-field"><span>Schedule</span><strong>${escapeHTML(scheduleSize)}-position subset</strong></div>`}
    </div>
    <div class="pc-configuration-foot"><details class="pc-model-filter" data-disclosure="comparison-model-filter"><summary>Selected models${list(settings.models).length ? ` · ${settings.models.length}` : ' · all available'}</summary><p class="pc-note">No model boxes selected means all available models.</p><div class="pc-checks">${list(options.models).map(model => {
      const identity = typeof model === 'object' ? model.value ?? model.id ?? model.model : model;
      const label = typeof model === 'object' ? model.label ?? identity : model;
      return `<label><input type="checkbox" data-comparison-setting="models" value="${escapeHTML(identity)}"${list(settings.models).includes(identity) ? ' checked' : ''}> ${escapeHTML(label)}</label>`;
    }).join('') || '<span>Model choices unavailable until the source loads.</span>'}</div></details>
    <span>Changes apply automatically.</span><button type="button" data-comparison-action="refresh"${state.status === 'loading' ? ' disabled' : ''}>Refresh sources</button></div>
    ${state.mixedRunCounts?'<p class="pc-note">Each pipeline uses its own recorded results. Run counts and experiment settings do not have to match.</p>':scheduleSize==='shared-horizons'?'<p class="pc-note">Shared-horizon comparison: only matching frame horizons and run positions are compared. A ten-position source stays ten-position; unmatched positions are excluded, not relabeled.</p>':''}
    ${allocatorAvailability(options,state.status!=='empty'||state.result?.scope?.matchedConditions!==0,state.mixedRunCounts)}
  </section>`;
}

function allocatorAvailability(options, allowComparison, independent) {
  const coverage = Object.entries(options.pipelineAllocators ?? {}),allocators = list(options.allocators);
  if (!coverage.length) return '';
  const groups = new Map();
  for (const [pipelineId, members] of coverage) {
    const key = JSON.stringify(members),group = groups.get(key) ?? {pipelines: [], members};
    group.pipelines.push(`P${pipelineId}`);groups.set(key, group);
  }
  const comparable = coverage.filter(([, members]) => independent?members.length:allocators.every(allocator => members.includes(allocator))).map(([pipelineId]) => pipelineId);
  const shared = allocators.filter(allocator => coverage.every(([, members]) => members.includes(allocator)));
  return `<div class="pc-allocator-coverage"><div><strong>Allocators in the saved data</strong>${[...groups.values()].map(group => `<p>${escapeHTML(group.pipelines.join(', '))}: ${escapeHTML(group.members.join(', '))}${group.members.length === 1 ? ' only' : ''}.</p>`).join('')}<p>${independent?'Each pipeline uses the allocators it recorded.':`Shared saved allocators: ${escapeHTML(shared.join(', ') || 'None')}. Comparisons use experiment settings shared by every selected pipeline.`}</p></div>${allowComparison && allocators.length > 1 && comparable.length > 1 ? `<button type="button" data-comparison-action="compare-allocators">Compare all ${allocators.length} allocators · ${escapeHTML(comparable.map(id => `P${id}`).join(' + '))}</button>` : ''}</div>`;
}

function pipelineLabel(result, row) {
  return result.pipelineStyles?.[row.pipelineId]?.label ?? `P${row.pipelineId} ${row.family ?? ''}`.trim();
}

function identity(result, row) {
  return {
    color: safeColor(result.pipelineStyles?.[row.pipelineId]?.color ?? row.color),
    shape: result.modelShapes?.[row.model] ?? row.shape ?? 'circle'
  };
}

function point(result, row, horizontal, vertical, value, unit, showValue = false) {
  const style = identity(result, row);
  const description = [`${pipelineLabel(result, row)} · ${row.model}`, `${result.metric?.label ?? 'Fairness measure'}: ${metricText(value, unit)}`, result.metric?.direction === 'higher' ? 'Higher means more even reward outcomes across threats.' : 'Lower means more even reward outcomes across threats.', `Mean reward: ${metricText(row.meanRewardPerFrame, 'reward/frame')}`, `Allocator: ${row.allocator === 'all' ? 'All selected allocators' : row.allocator ?? 'Selected allocator'}`, `${countText(row.groups)} threat groups · ${countText(row.conditions)} ${row.independentSupport?'recorded':'matched'} conditions · ${countText(row.captures)} captures`, 'Click to inspect the supporting data.'].join('\n');
  return `<g data-score-id="${escapeHTML(row.id)}" data-pipeline-id="${escapeHTML(row.pipelineId)}" data-model="${escapeHTML(row.model)}"><a href="#pipeline-comparison-sources" data-comparison-inspect="${escapeHTML(row.id)}" data-comparison-tooltip="${escapeHTML(description)}" aria-describedby="comparison-graph-tooltip" aria-label="${escapeHTML(`Inspect source: ${description}`)}"><circle class="pc-point-focus" cx="${horizontal}" cy="${vertical}" r="10"/>${markerShape(style.shape, horizontal, vertical, 6, style.color)}${showValue ? `<text class="pc-point-value" x="${horizontal}" y="${vertical - 13}" text-anchor="middle" fill="${escapeHTML(style.color)}" aria-hidden="true">${escapeHTML(numberText(value))}${unit === '%' ? '%' : ''}</text>` : ''}</a></g>`;
}

function axis(values, unit, left, right, bottom) {
  const actual = values.filter(finite);
  const minimum = Math.min(0, ...actual);
  const maximum = Math.max(unit === '%' ? 100 : 0, ...actual);
  const span = maximum - minimum || 1;
  const end = maximum + (unit === '%' && maximum <= 100 ? 0 : span * 0.08);
  const coordinate = value => left + (value - minimum) / (end - minimum) * (right - left);
  const markup = Array.from({length: 5}, (_, index) => {
    const value = minimum + (end - minimum) * index / 4;
    const position = coordinate(value);
    return `<line class="pc-gridline" x1="${position}" x2="${position}" y1="16" y2="${bottom}"/><text class="pc-tick" x="${position}" y="${bottom + 22}" text-anchor="middle">${escapeHTML(numberText(value))}${unit === '%' ? '%' : ''}</text>`;
  }).join('');
  return {coordinate, markup};
}

function dotPlot(result, scores, metric, title = 'Model score comparison') {
  const models = [...new Set(scores.map(score => score.model))];
  const bottom = Math.max(72, models.length * 36 + 24);
  const horizontalAxis = axis(scores.filter(supported).map(score => score.score), metric.unit, 250, 890, bottom);
  const rows = models.map((model, index) => {
    const vertical = 36 + index * 36;
    const members = scores.filter(score => score.model === model);
    return `<line class="pc-gridline" x1="250" x2="890" y1="${vertical}" y2="${vertical}"/><text class="pc-row-label" x="12" y="${vertical + 4}">${escapeHTML(model)}</text>${members.map((score, memberIndex) => supported(score) ? point(result, score, horizontalAxis.coordinate(score.score), vertical + (memberIndex - (members.length - 1) / 2) * 9, score.score, metric.unit) : '').join('')}`;
  }).join('');
  return `<div class="pc-chart-scroll" tabindex="0" role="region" aria-label="${escapeHTML(title)}"><svg viewBox="0 0 920 ${bottom + 66}" role="group" aria-label="${escapeHTML(title)}">${horizontalAxis.markup}${rows}<text class="pc-axis-label" x="570" y="${bottom + 52}" text-anchor="middle">${escapeHTML(`${metric.label} (${metric.unit})`)}</text></svg></div>`;
}

function overviewPlot(result, metric) {
  const summaries = list(result.overview);
  const scores = list(result.scores);
  const bottom = Math.max(80, summaries.length * 62 + 20);
  const values = [...scores.filter(supported).map(score => score.score), ...summaries.flatMap(summary => [summary.median, summary.worst])];
  const horizontalAxis = axis(values, metric.unit, 250, 890, bottom);
  const rows = summaries.map((summary, index) => {
    const vertical = index * 62 + 36;
    const members = scores.filter(score => String(score.pipelineId) === String(summary.pipelineId));
    return `<line class="pc-gridline" x1="250" x2="890" y1="${vertical}" y2="${vertical}"/><text class="pc-row-label" x="12" y="${vertical}">${escapeHTML(pipelineLabel(result, summary))}</text><text class="pc-tick" x="12" y="${vertical + 18}">${escapeHTML(countText(summary.models))} models · Median ${escapeHTML(metricText(summary.median, metric.unit))}</text>${members.map((score, memberIndex) => supported(score) ? point(result, score, horizontalAxis.coordinate(score.score), vertical + (memberIndex % 3 - 1) * 9, score.score, metric.unit, true) : '').join('')}${finite(summary.median) ? `<line class="pc-median" x1="${horizontalAxis.coordinate(summary.median)}" x2="${horizontalAxis.coordinate(summary.median)}" y1="${vertical - 18}" y2="${vertical + 18}"><title>Median ${escapeHTML(metricText(summary.median, metric.unit))}</title></line>` : ''}`;
  }).join('');
  return `<div class="pc-chart-scroll" tabindex="0" role="region" aria-label="Pipeline score distributions"><svg viewBox="0 0 920 ${bottom + 66}" role="group" aria-label="Pipeline score distributions">${horizontalAxis.markup}${rows}<text class="pc-axis-label" x="570" y="${bottom + 52}" text-anchor="middle">${escapeHTML(`${metric.label} (${metric.unit})`)}</text></svg></div><p class="pc-note">Each row shows the fairness scores of the models in one pipeline. The vertical line marks their median. Pipelines may contain different models, so this is not an overall winner ranking.</p>`;
}

function legends(result) {
  const memberships = new Map();
  for (const row of list(result.allScores ?? result.scores)) {
    const pipelines = memberships.get(row.model) ?? new Set();
    pipelines.add(String(row.pipelineId));memberships.set(row.model, pipelines);
  }
  const models = Object.entries(result.modelShapes ?? {}).map(([model, shape]) => {
    const pipelines = [...(memberships.get(model) ?? [])];
    const badges = pipelines.map(pipelineId => {
      const style = result.pipelineStyles?.[pipelineId] ?? {};
      const description = `${model}\n${style.label ?? `Pipeline ${pipelineId}`}\nShape identifies the model; color identifies the pipeline.`;
      return `<span class="pc-model-pipeline" data-model-pipeline="${escapeHTML(pipelineId)}" tabindex="0" data-comparison-tooltip="${escapeHTML(description)}" aria-describedby="comparison-graph-tooltip"><svg viewBox="0 0 22 22" aria-hidden="true">${markerShape(shape, 11, 11, 6, style.color)}</svg><span>P${escapeHTML(pipelineId)}</span></span>`;
    }).join('');
    return `<li class="pc-model-identity" data-legend-model="${escapeHTML(model)}"><strong>${escapeHTML(model)}</strong><span class="pc-model-pipelines">${badges || `<span class="pc-model-pipeline"><svg viewBox="0 0 22 22" aria-hidden="true">${markerShape(shape, 11, 11, 6, '#526680')}</svg><span>Not in this selection</span></span>`}</span></li>`;
  }).join('');
  return `<aside class="pc-legends"><section aria-label="Pipeline colors"><h3>Pipeline · color</h3><ul>${Object.entries(result.pipelineStyles ?? {}).map(([pipelineId, style]) => `<li><svg viewBox="0 0 22 22" aria-hidden="true"><rect x="4" y="4" width="14" height="14" rx="3" fill="${escapeHTML(safeColor(style.color))}"/></svg><span>${escapeHTML(style.label ?? `P${pipelineId}`)}</span></li>`).join('') || '<li>Pipeline identities unavailable.</li>'}</ul></section><section aria-label="Model shapes"><h3>Model · shape</h3><ul>${models || '<li>Model identities unavailable.</li>'}</ul></section></aside>`;
}

function supportDetails(result, metric) {
  return `<details class="pc-disclosure" data-disclosure="comparison-score-support"><summary>Scores &amp; supporting data · ${list(result.scores).length} model results</summary><ul class="pc-score-list">${list(result.scores).map(score => `<li><span><strong>${escapeHTML(pipelineLabel(result, score))} · ${escapeHTML(score.model)}</strong> — ${supported(score) ? escapeHTML(metricText(score.score, metric.unit)) : `Unsupported${score.reason ? ` · ${escapeHTML(score.reason)}` : ''}`}<small>${escapeHTML(countText(score.groups))} groups · ${escapeHTML(countText(score.conditions))} conditions · ${escapeHTML(countText(score.captures))} captures</small></span><button type="button" data-comparison-inspect="${escapeHTML(score.id)}">Inspect source</button></li>`).join('')}</ul></details>`;
}

function threatLegend(result, rows) {
  if (!rows.length) return '';
  const pipelines = [...new Map(rows.map(row => [row.pipelineId, row])).values()].sort((first, second) => first.pipelineId - second.pipelineId);
  const models = [...new Map(rows.map(row => [row.model, row])).values()].sort((first, second) => first.model.localeCompare(second.model));
  const item = (shape, color, label) => `<li><svg viewBox="0 0 22 22" aria-hidden="true">${markerShape(shape, 11, 11, 7, color)}</svg>${escapeHTML(label)}</li>`;
  return `<aside class="pc-threat-legends" aria-label="Threat table legends"><div><strong>Pipeline · color</strong><ul aria-label="Pipeline colors">${pipelines.map(row => item('square', identity(result, row).color, pipelineLabel(result, row))).join('')}</ul></div><div><strong>Model · shape</strong><ul aria-label="Model shapes">${models.map(row => item(identity(result, row).shape, '#526680', row.model)).join('')}</ul></div></aside>`;
}

function threatView(result, sorting = {}, {family = 'all', pipeline = 'all', inlineLegend = false} = {}) {
  const columns = [['pipelineId', 'Pipeline / family'], ['model', 'Model / policy'], ['threat', 'Threat'], ['value', 'Group mean (reward/frame)'], ['deviation', 'Deviation (reward/frame)'], ['conditions', 'Conditions']];
  const key = columns.some(([field]) => field === sorting.key) ? sorting.key : 'value',direction = sorting.direction === 'asc' ? 'asc' : 'desc';
  const numeric = ['pipelineId', 'value', 'deviation', 'conditions'].includes(key);
  const rows = list(result.threatRows).filter(row => (family === 'all' || row.family === family) &&
    (pipeline === 'all' || String(row.pipelineId) === pipeline)).sort((first, second) => {
    const firstValue = first[key],secondValue = second[key];
    if (numeric && (!finite(firstValue) || !finite(secondValue))) return finite(firstValue) ? -1 : finite(secondValue) ? 1 : 0;
    const order = numeric ? firstValue - secondValue : String(firstValue ?? '').localeCompare(String(secondValue ?? ''));
    return (direction === 'asc' ? order : -order) || Number(first.pipelineId) - Number(second.pipelineId) || String(first.model).localeCompare(String(second.model));
  });
  const headings = columns.map(([field, label]) => `<th aria-sort="${key === field ? direction === 'asc' ? 'ascending' : 'descending' : 'none'}"><button type="button" class="pc-sort-header" data-comparison-sort="${field}" aria-label="Sort by ${escapeHTML(label)}">${escapeHTML(label)} <span aria-hidden="true">${key === field ? direction === 'asc' ? '↑' : '↓' : '↕'}</span></button></th>`).join('');
  return `<h3>Contribution inputs · reward/frame</h3><p>Each row shows a model’s average reward for one threat. These averages feed the fairness measures above; a single row is not a fairness score. Click a column heading to sort.</p>${inlineLegend ? threatLegend(result, rows) : ''}<div class="pc-table-scroll" tabindex="0" role="region" aria-label="Threat contribution inputs"><table><thead><tr>${headings}<th>Source</th></tr></thead><tbody>${rows.map(row => {
    const style = identity(result, row),tint = /^#[\da-f]{6}$/i.test(style.color) ? `${style.color}0d` : '#f8faff';
    const description = `${pipelineLabel(result, row)} · ${row.model}\nThreat: ${row.threat}\nGroup mean: ${metricText(row.value, 'reward/frame')}\nDeviation from the model’s threat-group average: ${metricText(row.deviation, 'reward/frame')}\n${countText(row.conditions)} matched conditions`;
    return `<tr class="pc-contribution-result" data-contribution-id="${escapeHTML(row.id)}" style="--pc-row-color:${escapeHTML(style.color)};--pc-row-tint:${escapeHTML(tint)}"><th scope="row"><span class="pc-table-pipeline" tabindex="0" data-comparison-tooltip="${escapeHTML(description)}" aria-describedby="comparison-graph-tooltip"><svg viewBox="0 0 22 22" aria-hidden="true">${markerShape(style.shape, 11, 11, 6, style.color)}</svg>${escapeHTML(pipelineLabel(result, row))}</span></th><td>${escapeHTML(row.model)}</td><td>${escapeHTML(row.threat)}</td><td>${numberText(row.value)}</td><td>${finite(row.deviation) && row.deviation > 0 ? '+' : ''}${numberText(row.deviation)}</td><td>${escapeHTML(countText(row.conditions))}</td><td><button type="button" data-comparison-inspect="${escapeHTML(row.id)}">Inspect source</button></td></tr>`;
  }).join('') || '<tr><td colspan="7">No supported threat contribution inputs in this scope.</td></tr>'}</tbody></table></div>`;
}

function hypothesisMatrix(result, level) {
  if (Object.hasOwn(result.modelShapes ?? {}, 'iCEpochGreedyNeuralUCB')) return '';
  const existing = [
    {model: 'GNeuralUCB', role: 'Base NeuralUCB model'},
    {model: 'EXPNeuralUCB', role: 'Earlier hybrid: EXP3 + NeuralUCB'},
    {model: 'iCPursuit', role: 'Standalone policy that motivated the current hybrid'},
    {model: 'iCPursuitNeuralUCB', role: 'Current hybrid: iCPursuit + NeuralUCB'},
    {model: 'iCEpochGreedy', role: 'Standalone candidate for the next hybrid'}
  ];
  const rows = existing.map(({model, role}) => {
    const scores = list(result.scores).filter(score => score.model === model);
    const label = `<strong>${escapeHTML(model)}</strong><br><small>${escapeHTML(role)}</small>`;
    return scores.length ? scores.map(score => {
      const style = identity(result, score);
      const tint = /^#[\da-f]{6}$/i.test(style.color) ? `${style.color}0d` : '#f8faff';
      return `<tr class="pc-hypothesis-result" data-hypothesis-model="${escapeHTML(model)}" data-hypothesis-pipeline="${escapeHTML(score.pipelineId)}" style="--pc-row-color:${escapeHTML(style.color)};--pc-row-tint:${escapeHTML(tint)}"><th scope="row">${label}</th><td><span class="pc-table-pipeline"><svg viewBox="0 0 22 22" aria-hidden="true">${markerShape(style.shape, 11, 11, 6, style.color)}</svg>${escapeHTML(pipelineLabel(result, score))}</span>${score.allocator && score.allocator !== 'all' ? ` · ${escapeHTML(score.allocator)}` : ''}</td><td>${score.complete === false ? 'Unsupported' : numberText(score.parityGap)}</td><td>${score.complete === false ? 'Unsupported' : metricText(score.minMax, '%')}</td><td>${score.complete === false ? 'Unsupported' : metricText(score.jain, '%')}</td><td>${score.complete === false ? 'Unsupported' : numberText(score.meanRewardPerFrame)}</td><td><button type="button" data-comparison-inspect="${escapeHTML(score.id)}">Inspect existing evidence</button></td></tr>`;
    }).join('') : `<tr><th scope="row">${label}</th><td colspan="6">No selected evidence for ${escapeHTML(model)}. Choose All selected models and include its pipeline to compare it.</td></tr>`;
  }).join('');
  return `<details class="pc-disclosure" data-disclosure="comparison-hypotheses-${escapeHTML(level)}"${level === 'overall' ? ' open' : ''}><summary>Hypothesis matrix · existing evidence / proposed experiment</summary><ol class="pc-development-path" aria-label="Model-development progression"><li><strong>GNeuralUCB</strong><small>Base model</small></li><li><strong>EXP3NeuralUCB</strong><small>Earlier hybrid · saved as EXPNeuralUCB</small></li><li><strong>iCPursuitNeuralUCB</strong><small>Current hybrid</small></li><li class="pc-development-proposed"><strong>iCEpochGreedy + NeuralUCB</strong><small>Next intervention · design in progress · not yet tested</small></li></ol><p><strong>Development path:</strong> GNeuralUCB is the base model. EXP3 + NeuralUCB was the earlier hybrid. The decision to build iCPursuit + NeuralUCB was motivated by iCPursuit’s standalone performance, not by a fairness-based selection.</p><p><strong>Next hypothesis:</strong> use the observed iCEpochGreedy results to motivate iCEpochGreedy + NeuralUCB. We will test whether adding NeuralUCB improves both its reward parity and overall performance, and whether the new hybrid outperforms iCPursuitNeuralUCB on both.</p><p>Read fairness and performance separately: lower parity gap and higher min/max or Jain mean more even reward outcomes across threats; higher mean reward means better overall performance. A smaller absolute gap can accompany lower reward; check min/max and Jain before describing a model as fairer. Row colors and model shapes match the graph and its legends. The table shows the current matched selection. The proposed hybrid has not been tested, so its result cells are blank.</p><div class="pc-table-scroll" tabindex="0" role="region" aria-label="Hypothesis evidence matrix"><table><thead><tr><th>Model / role</th><th>Pipeline / allocator</th><th>Parity gap ↓ (reward/frame)</th><th>Min/max ↑ (%)</th><th>Jain ↑ (%)</th><th>Mean reward ↑ (reward/frame)</th><th>Evidence</th></tr></thead><tbody>${rows}<tr class="pc-hypothesis-proposed" data-hypothesis="proposed"><th scope="row">iCEpochGreedy + NeuralUCB<br><small>Proposed next hybrid</small></th><td>Proposed · unrun<br>Design in progress</td><td data-hypothesis-metric="parityGap"></td><td data-hypothesis-metric="minMax"></td><td data-hypothesis-metric="jain"></td><td data-hypothesis-metric="meanRewardPerFrame"></td><td>No experimental result</td></tr></tbody></table></div></details>`;
}

function metricExplanation(metric,independent=false) {
  const descriptions = {
    parityGap: ['Parity gap = highest threat average − lowest threat average.', 'For example, 0.65 − 0.55 = a gap of 0.10 reward/frame (not 10%). Lower is more even; zero means equal threat averages.'],
    minMax: ['Min/max parity = lowest threat average ÷ highest threat average × 100.', 'For example, 0.50 ÷ 0.625 × 100 = 80%. Higher is more even; 100% means equal threat averages.'],
    jain: ['Jain parity compares all threat averages together on a 0–100% scale.', 'Higher is more even; 100% means equal threat averages. This index requires nonnegative rewards and is undefined when all threat averages are zero.']
  };
  const description = descriptions[metric] ?? descriptions.parityGap;
  return `<section class="pc-metric-guide" aria-label="How to read this fairness measure"><p><strong>What does this mean for fairness?</strong> We compare how evenly each model performs across the selected threat scenarios. Each threat average is the model’s mean reward per frame ${independent?'on that pipeline’s recorded conditions':'under matched experiment settings'}.</p><p><strong>${escapeHTML(description[0])}</strong> ${escapeHTML(description[1])}</p><p>This is a reward-based fairness proxy, not a measure of how network resources are shared among users. Equal outcomes can still be equally poor; a smaller gap alone does not mean better performance.</p></section>`;
}

function calculationDetails(independent=false) {
  const basis=independent?'<strong>Start with each pipeline’s recorded results.</strong> Apply the same filters and formulas without requiring shared experiment settings across pipelines.':'<strong>Start with matched settings.</strong> We compare only recorded experiment conditions shared by the selected pipelines: allocator, T/Tb mode, scale, schedule, environment, threat, run position, horizon and capacity.';
  return `<details class="pc-disclosure" data-disclosure="comparison-calculations"><summary>Calculations · formulas &amp; worked example</summary><p>${basis}</p><ol><li><strong>Reward per frame:</strong> total recorded reward ÷ horizon frames.</li><li><strong>One value per condition:</strong> average the saved captures of the same model under the same experiment condition. A duplicate capture does not create another independent experiment.</li><li><strong>Threat-group mean:</strong> average those condition values within each threat, weighting conditions equally.</li></ol><p>Let g₁ … gₙ be the resulting threat-group means, and n the number of threat groups.</p><ul><li><strong>Parity gap = max(g) − min(g).</strong> Lower is more even. Its unit is reward/frame, not percent.</li><li><strong>Min/max parity (%) = 100 × min(g) ÷ max(g).</strong> Higher is more even.</li><li><strong>Jain parity (%) = 100 × (Σg)² ÷ (n × Σg²).</strong> Higher is more even; 100% means equal threat-group means.</li><li><strong>Overall performance:</strong> mean reward/frame across the model’s ${independent?'recorded':'matched'} conditions. Higher is better performance, not automatically better fairness.</li><li><strong>Pipeline median:</strong> the middle model fairness score in that pipeline; it is not a pooled reward average.</li></ul><p><strong>Worked example, not experiment results:</strong> with two threat-group means of 0.55 and 0.65 reward/frame, the gap is 0.10 reward/frame, min/max is 84.6%, and Jain is 99.3%.</p><p>Min/max and Jain require nonnegative group means and are undefined when all are zero. A zero parity gap can still describe equally poor outcomes. These reward-based proxies do not measure how network resources are shared among users.</p></details>`;
}

function coverage(result,cohort=null) {
  const scope = result.scope ?? {};
  const counts=scope.byPipeline?`<strong>Recorded support by pipeline</strong>${scope.byPipeline.map(row=>`<span>P${escapeHTML(row.pipelineId)} · ${countText(row.conditions)} conditions · ${countText(row.threatGroups)} threats</span>`).join('')}`:
    `<strong>${escapeHTML(countText(scope.matchedConditions))} matched conditions · ${escapeHTML(countText(scope.threatGroups))} threat groups</strong>${scope.allocators ? `<span>Matched allocators: ${escapeHTML(scope.allocators.join(', ') || 'None')}</span>` : ''}${scope.scales ? `<span>Matched scales: ${escapeHTML(scope.scales.map(scale => `×${scale}`).join(', ') || 'None')}</span>` : ''}${scope.modes ? `<span>Replay: ${escapeHTML(scope.modes.join(', ') || 'None')}</span>` : ''}${scope.excludedConditions != null ? `<span>${escapeHTML(countText(scope.excludedConditions))} excluded conditions</span>` : ''}`;
  return `<div class="pc-scope" role="note">${counts}</div><details class="pc-disclosure" data-disclosure="comparison-coverage${cohort?'-'+escapeHTML(cohort):''}"><summary>Groups, weighting &amp; coverage</summary><p>Average captures per ${scope.byPipeline?'recorded':'matched'} condition; equal-weight contexts within each threat, then the declared group disparity. Missing support is not zero. All-zero group parity indices are undefined.</p><ul>${list(scope.notes).map(note => `<li>${escapeHTML(note)}</li>`).join('')}</ul></details>`;
}

const matrixThreatLabel = name => ['none', 'baseline'].includes(name) ? 'No attack' : name;

function fairnessMatrixTable(matrixRows, columns, label) {
  if (!matrixRows.length || !columns.length) return '<p>No recorded outcomes in this scope.</p>';
  const displayedPercent = cell => finite(cell?.percent) ? Math.round(cell.percent * 10) / 10 : null;
  const best = Math.max(-1, ...matrixRows.flatMap(row => columns.map(name => displayedPercent(row.cells.get(name)) ?? -1)));
  const rows = matrixRows.map(row => `<tr><th scope="row">${escapeHTML(row.allocator)}</th>${columns.map(name => {
    const percent = displayedPercent(row.cells.get(name));
    if (percent === null) return '<td class="pc-matrix-missing" aria-label="No comparable data">—</td>';
    return `<td class="pc-matrix-percent${percent === best ? ' pc-matrix-best' : ''}" style="--pc-matrix-parity:${percent}%">${percent}%</td>`;
  }).join('')}</tr>`).join('');
  return `<table class="pc-matrix-table" aria-label="${escapeHTML(label)}"><thead><tr><th scope="col">Allocator</th>${columns.map(name => `<th scope="col">${escapeHTML(matrixThreatLabel(name))}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>${best < 0 ? '<p class="pc-note">No comparable attack results in this selection.</p>' : ''}`;
}

function allocatorMatrix(state, result) {
  const matrix = result.allocatorMatrix;
  if (!matrix) return '';
  const control = (key, label, value, options, allLabel) => selectSetting(key, label, value, options, allLabel, 'data-comparison-matrix');
  const otherModels = list(matrix.otherModels);
  const hasScores = [matrix, ...otherModels].some(entry => entry.rows.some(row => matrix.columns.some(name => finite(row.cells.get(name)?.percent))));
  const key = hasScores ? '<div class="pc-matrix-key" aria-label="Fairness color scale"><span class="pc-matrix-gradient" aria-hidden="true"></span><div><span>0% · Less even</span><span>100% · More even</span></div><span>Outlined: highest in each matrix</span></div>' : '';
  const content = `<p class="pc-note"><strong>${escapeHTML(matrix.model)} · ${escapeHTML(pipelineLabel(result, matrix))}</strong> — 100% means the model’s average reward matches its average under the other attack settings for the same allocator. Higher means more even performance.</p>${key}${fairnessMatrixTable(matrix.rows, matrix.columns, 'Fairness performance by allocator and attack')}`;
  const comparisons = otherModels.length ? `<div class="pc-matrix-comparisons">${otherModels.map(({name,rows}) => `<section class="pc-matrix-comparison"><h4>${escapeHTML(name)}</h4>${fairnessMatrixTable(rows, matrix.columns, `Fairness performance for ${name}`)}</section>`).join('')}</div>` : '';
  const pipelines = matrix.pipelines.map(pipelineId => ({value:pipelineId,label:pipelineLabel(result,{pipelineId})}));
  const models = matrix.models.map(({name}) => name);
  return `<section class="pc-matrix" data-matrix-scope="${escapeHTML(state.cohort ?? 'combined')}"><h3>Fairness performance matrix</h3>${content}${comparisons}<aside class="pc-matrix-controls" aria-label="Matrix options">${control('pipelineId', 'Pipeline', matrix.pipelineId, pipelines)}${control('model', 'Model', matrix.model, models)}${control('allocator', 'Allocator', matrix.allocator, matrix.allocators, 'All allocators')}${control('threat', 'Attack', matrix.threat, matrix.threats.map(name => ({value:name,label:matrixThreatLabel(name)})), 'All attacks')}</aside></section>`;
}

function results(state) {
  const result = state.result ?? {};
  const settings = state.settings ?? {};
  const metric = result.metric ?? {label: 'Metric unavailable', unit: '', direction: ''};
  const scores = list(result.scores);
  const level = settings.level ?? 'overall';
  const fullWidthThreats = state.mixedRunCounts && level === 'threats';
  const headings = {
    overall: 'How are selected model disparities distributed across pipelines?',
    models: state.mixedRunCounts?'How do the selected models compare across their recorded threat groups?':'How do the selected models compare across the same threat groups?',
    allocators: 'How does group disparity vary by allocator?',
    threats: 'Which threat-group outcomes contribute to disparity?'
  };
  let chart;
  if (level === 'overall') chart = overviewPlot(result, metric);
  else if (level === 'threats') chart = threatView(result, state.threatSort, fullWidthThreats
    ? {family: state.threatFamily, pipeline: state.threatPipeline, inlineLegend: true} : undefined);
  else if (level === 'allocators') {
    const allocators = [...new Set(scores.map(score => score.allocator ?? 'all'))].sort((first, second) => first.localeCompare(second));
    const scope = state.cohort ?? 'combined';
    const choice = state.allocatorTabs?.[scope];
    const selected = allocators.includes(choice) ? choice : allocators.includes('Default') ? 'Default' : allocators[0];
    const visible = state.mixedRunCounts ? allocators.filter(allocator => allocator === selected) : allocators;
    const label = allocator => allocator === 'all' ? 'Pooled allocators' : allocator;
    chart = `<div class="pc-allocator-panels">${visible.map(allocator => `<section class="pc-allocator-panel"><h3>${escapeHTML(label(allocator))}</h3>${dotPlot(result, scores.filter(score => (score.allocator ?? 'all') === allocator), metric, `${allocator} model scores`)}</section>`).join('') || '<p>No supported allocator panels in this scope.</p>'}</div>`;
    if (state.mixedRunCounts && allocators.length > 1) {
      const group = escapeHTML(scope);
      chart += `<div class="pc-tabs" role="group" aria-label="${state.cohort ? `${group} allocator chart` : 'Allocator chart'}">${allocators.map(allocator => `<label><input type="radio" name="comparison-allocator-${group}" data-comparison-allocator-tab="${group}" value="${escapeHTML(allocator)}"${allocator === selected ? ' checked' : ''}><span>${escapeHTML(label(allocator))}</span></label>`).join('')}</div>`;
    }
  } else chart = dotPlot(result, scores, metric);
  const cohort=state.cohort;
  const layout = fullWidthThreats ? `<div class="pc-threat-results">${chart}</div>` : `<div class="pc-plot-layout"><div class="pc-plot">${chart}</div>${legends(result)}</div>`;
  return `<section class="pc-card pc-results"><div class="pc-section-head"><h2>${escapeHTML(cohort?`${cohort} · ${headings[level] ?? headings.overall}`:headings[level] ?? headings.overall)}</h2>${cohort?'':'<button type="button" data-comparison-action="export">Export selected evidence</button>'}</div><p class="pc-chart-caption">${level === 'threats' ? 'These threat averages are used to calculate the fairness measures; an individual threat is not a fairness score.' : `Each mark is a pipeline + model. ${metric.direction === 'higher' ? 'Higher means more even group outcomes.' : metric.direction === 'lower' ? 'Lower means more even group outcomes.' : 'Metric direction unavailable.'}`} <strong>${escapeHTML(metric.label)}${metric.unit ? ` · ${escapeHTML(metric.unit)}` : ''}</strong></p><p class="pc-note">${settings.view === 'top' ? `Top${escapeHTML(settings.topK ?? 1)} models within each pipeline; ties are included.` : 'All selected models.'} Each result identifies one model within a pipeline, not the entire family.</p>${cohort?'':metricExplanation(settings.metric)+calculationDetails()}${coverage(result,cohort)}${layout}${state.mixedRunCounts && level === 'allocators' ? allocatorMatrix(state, result) : ''}${scores.some(score => !supported(score)) ? `<div class="pc-unsupported" role="note">${scores.filter(score => !supported(score)).map(score => `<p><strong>${escapeHTML(pipelineLabel(result, score))} · ${escapeHTML(score.model)}: Unsupported</strong>${score.reason ? ` — ${escapeHTML(score.reason)}` : ' — missing or incomplete group support.'} <button type="button" data-comparison-inspect="${escapeHTML(score.id)}">Inspect source</button></p>`).join('')}</div>` : ''}${supportDetails(result, metric)}${cohort?'':hypothesisMatrix(result, level)}</section>`;
}

function capacityNotice(pipelineId, coverage) {
  if (!coverage || coverage.verified === coverage.total) return '';
  return `P${pipelineId}: recorded capacity for ${coverage.verified.toLocaleString('en-US')} of ${coverage.total.toLocaleString('en-US')} outcomes. Unverified outcomes are excluded.`;
}

function preparedReadiness(row,mixedRunCounts) {
  if (row.comparisonReady !== true) return row.comparisonReady === false ? (mixedRunCounts?'No validated comparison profile':'No validated matched-condition profile') : 'Comparison profile availability unknown';
  if (!row.capacityCoverage) return 'Selectable for comparison';
  const query = new URLSearchParams({pipelineSource: 'git', comparison_pipelines: JSON.stringify([row.pipelineId]),
    comparison_baseline: String(row.pipelineId), comparison_scheduleSize: 'shared-horizons'});
  const status = capacityNotice(row.pipelineId, row.capacityCoverage) || 'Recorded capacity verified for all outcomes.';
  return `${escapeHTML(status)} <a data-comparison-preset href="${mixedRunCounts?'simulation-comparisons.html':'pipeline-comparisons.html'}?${escapeHTML(query.toString())}">View P${escapeHTML(row.pipelineId)} profile</a>`;
}

function preparedAvailability(state) {
  const rows = state.preparedDatasets;
  return `<details class="pc-card pc-disclosure" data-disclosure="prepared-datasets">
    <summary>Prepared datasets${rows ? ` · ${rows.length}` : ''}</summary>
    <p>Prepared datasets are listed by version. Pipeline comparisons require a validated ${state.mixedRunCounts?'':'matched-condition '}profile for that exact version.</p>
    ${state.preparedError ? '<p>Prepared dataset availability could not be refreshed. Use Refresh sources to retry.</p>' : ''}
    ${rows?.length ? `<div class="pc-table-scroll"><table><thead><tr><th>Pipeline</th><th>Prepared dataset</th><th>Outcomes</th><th>Comparison readiness</th></tr></thead><tbody>${rows.map(row => `<tr><th>${escapeHTML(row.pipelineId)}</th><td>${escapeHTML(row.label)}</td><td>${escapeHTML(row.records.toLocaleString('en-US'))}</td><td>${preparedReadiness(row,state.mixedRunCounts)}</td></tr>`).join('')}</tbody></table></div>` : !state.preparedError ? `<p>${rows ? 'No prepared datasets available.' : 'Loading prepared datasets…'}</p>` : ''}
  </details>`;
}

function emptyComparison(state) {
  if(state.mixedRunCounts)return '<p>No recorded outcomes remain for these filters. Adjust the cohort, allocator, threat, or model. Missing results are not treated as zero.</p>';
  const scope = state.result?.scope;
  if (scope?.matchedConditions !== 0) return '<p>No matching data was found. Adjust the pipelines or settings. Missing results are not treated as zero.</p>';
  const alternatives = list(scope.matchingPairs).map(({pipelineId, matchedConditions}) => {
    const {baseline} = state.settings;
    const query = new URLSearchParams({pipelineSource: 'git'});
    for (const [key, value] of Object.entries({...state.settings, pipelines: [baseline, pipelineId]})) {
      query.set('comparison_' + key, Array.isArray(value) ? JSON.stringify(value) : String(value));
    }
    return `<li><a data-comparison-preset href="pipeline-comparisons.html?${escapeHTML(query.toString())}">Compare P${escapeHTML(baseline)} with P${escapeHTML(pipelineId)}</a> · ${escapeHTML(matchedConditions.toLocaleString('en-US'))} matched conditions</li>`;
  });
  return `<p>The prepared profiles loaded, but no recorded conditions match across the selected pipelines and filters. Comparisons require matching frame settings, capacity, allocator, replay, threat and run position. Missing results are not treated as zero.</p>${alternatives.length ? `<p>Explore a pair that shares recorded conditions with the selected baseline:</p><ul>${alternatives.join('')}</ul>` : ''}`;
}

export class PipelineComparisonView {
  constructor({embedded=false}={}){this.embedded=embedded;}
  render(state = {}) {
    const status = ['loading', 'ready', 'empty', 'error'].includes(state.status) ? state.status : 'loading';
    const activeLevel = state.settings?.level ?? 'overall';
    const messages = {loading: 'Loading comparison sources…', ready: 'Selected comparison is ready.', empty: state.mixedRunCounts?'No recorded results for these filters.':'No supported comparison in this selection.', error: 'Comparison source could not be loaded.'};
    const error = typeof state.error === 'object' ? state.error?.message : state.error;
    const individual=Array.isArray(state.cohortResults)&&state.mixedRunCounts&&['empty','ready'].includes(status);
    const threatRows = state.mixedRunCounts && activeLevel === 'threats' && status === 'ready'
      ? individual ? state.cohortResults.flatMap(({result}) => list(result.threatRows)) : list(state.result?.threatRows)
      : [];
    const families = [...new Set(threatRows.map(row => row.family).filter(Boolean))].sort((first, second) => first.localeCompare(second));
    const defaultFamily = threatRows.find(row => row.pipelineId === Number(state.settings?.baseline) && row.family)?.family ?? families[0] ?? 'all';
    const threatFamily = state.threatFamily === 'all' || families.includes(state.threatFamily) ? state.threatFamily : defaultFamily;
    const pipelineChoices = [...new Map(threatRows.filter(row => threatFamily === 'all' || row.family === threatFamily)
      .map(row => [row.pipelineId, row])).values()].sort((first, second) => first.pipelineId - second.pipelineId)
      .map(row => ({value: String(row.pipelineId), label: pipelineLabel(state.result ?? {}, row)}));
    const threatPipeline = pipelineChoices.some(choice => choice.value === state.threatPipeline) ? state.threatPipeline : 'all';
    const contentTag=this.embedded?'section':'main';
    const headingTag=this.embedded?'h2':'h1';
    return `<div class="pipeline-comparison${state.mixedRunCounts?' pc-mixed-run-counts':''}${this.embedded?' pc-embedded':''}" data-comparison-status="${status}">
      ${this.embedded?'':`<a class="pc-skip" href="#pipeline-comparison-content">Skip to comparisons</a>
      <aside class="pc-sidebar"><a class="pc-brand" href="index.html?pipelineSource=git">Quantum</a>
        <nav aria-label="Research navigation">
          <a href="index.html?pipelineSource=git#quantum/response"><span aria-hidden="true">⌘</span> Quantum routing</a>
          <a href="index.html?pipelineSource=git#fairness/analysis" aria-current="page"><span aria-hidden="true">⚖</span> Fairness &amp; equity</a>
          <a href="index.html?pipelineSource=git#kernel/response"><span aria-hidden="true">◇</span> Quantum kernel</a>
          ${state.mixedRunCounts?'<a href="pipeline-comparisons.html?pipelineSource=git"><span aria-hidden="true">◈</span> Pipeline comparisons</a>':'<a href="simulation-comparisons.html"><span aria-hidden="true">◈</span> Simulation comparisons</a>'}
          <a href="management.html?pipelineSource=git#crisp"><span aria-hidden="true">▣</span> CRISP management</a>
        </nav><p>Pipeline comparisons<br>Explore saved experiment results</p>
      </aside>`}
      <${contentTag} class="pc-main" id="pipeline-comparison-content">
        <header><p class="pc-eyebrow">Fairness &amp; equity${state.mixedRunCounts?' · Mixed-run test view':''}</p><${headingTag}>${this.embedded&&state.mixedRunCounts?'Simulation comparisons':'Pipeline comparisons'}${this.embedded?'':' <span>/ Fairness &amp; equity</span>'}</${headingTag}>
          <p class="pc-status" role="${status === 'error' ? 'alert' : 'status'}" aria-live="polite"><strong>${escapeHTML(messages[status])}</strong>${status === 'error' && error ? ` ${escapeHTML(error)}` : ''}</p>
          ${state.comparisonVariant ? `<p class="pc-note"><strong>${escapeHTML(state.comparisonVariant.label)}</strong> · Separate prepared comparison dataset. <button type="button" data-comparison-setting="variant" value="">Use original dataset</button></p>` : ''}
        </header>
        <nav class="pc-tabs" aria-label="Comparison scope">${[['overall', 'Pipeline overall'], ['allocators', 'Allocators'], ['models', 'Models / policies'], ['threats', 'Threats']].map(([value, label]) => `<label><input type="radio" name="comparison-level" data-comparison-setting="level" value="${value}"${activeLevel === value ? ' checked' : ''}><span>${label}</span></label>`).join('')}</nav>
        ${configuration({...state, status})}
        ${list(state.catalog?.pipelines).filter(entry => state.settings?.pipelines?.includes(entry.pipelineId))
          .map(entry => entry.pipelineId === state.comparisonVariant?.entry.pipelineId ? state.comparisonVariant.entry : entry)
          .map(entry => capacityNotice(entry.pipelineId, entry.capacityCoverage)).filter(Boolean)
          .map(notice => `<p class="pc-note" role="note">${escapeHTML(notice)}</p>`).join('')}
        ${preparedAvailability(state)}
        ${families.length ? `<div class="pc-threat-filters">${selectSetting('family', 'Pipeline family', threatFamily, families, 'All families', 'data-comparison-threat-family')}${selectSetting('pipeline', 'Pipeline', threatPipeline, pipelineChoices, 'All pipelines', 'data-comparison-threat-pipeline')}</div>` : ''}
        ${individual?`${status==='ready'?'<div class="pc-section-head"><h2>Individual cohorts</h2><button type="button" data-comparison-action="export">Export selected evidence</button></div>':''}${state.cohortResults.map(({cohort,result})=>result.scores.length?results({...state,cohort,result,threatFamily,threatPipeline}):`<section class="pc-card pc-unavailable"><h2>${escapeHTML(cohort)}</h2><p>No recorded outcomes in this cohort for these filters.</p></section>`).join('')}`:status === 'ready' ? results({...state,threatFamily,threatPipeline}) : `<section class="pc-card pc-unavailable"><h2>${escapeHTML(messages[status])}</h2>${status === 'empty' ? emptyComparison(state) : `<p>${status === 'loading' ? 'Loading saved results for the selected pipelines…' : 'Choose Refresh sources to try again. Example data will not replace unavailable results.'}</p>`}</section>`}
        <footer class="pc-caveat"><strong>${state.mixedRunCounts?'Compare observed fairness side by side.':'Compare the same experiment settings.'}</strong> Pipelines may contain different models, and saved captures are not necessarily independent experiments. ${state.mixedRunCounts?'Different settings, threat coverage, or reward scales can affect scores. This is not a controlled comparison.':'Inspect the supporting data before drawing conclusions about an entire family.'}</footer>
        <div id="pipeline-comparison-sources">${state.explorerHTML ? `<details class="pc-card pc-disclosure" data-comparison-explorer data-disclosure="comparison-explorer"><summary>Selected records &amp; sources · Analysis Explorer</summary>${state.explorerHTML}</details>` : ''}</div>
        <div id="comparison-graph-tooltip" class="pc-graph-tooltip" data-comparison-graph-tooltip role="tooltip" hidden></div>
      </${contentTag}>
    </div>`;
  }
}
