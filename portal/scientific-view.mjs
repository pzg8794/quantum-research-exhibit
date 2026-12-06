import {modelPresentation,describePerformance} from './model-presentation.mjs';
// Native SVG presentation for Q-07 temporal learning and separate replay families.
import {ConfigurationPanel} from './configuration-panel.mjs';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = value => Number.isFinite(value) ? `${Number(value).toFixed(1)}%` : 'Unavailable';
const num = value => Number.isFinite(value) ? Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 }) : 'Unavailable';
const metricNum=(value,metric)=>!metric?num(value):!Number.isFinite(value)?'Unavailable':value!==0&&(Math.abs(value)<.0001||Math.abs(value)>=1e6)?value.toExponential(3):Number(value).toLocaleString('en-US',{maximumSignificantDigits:4});
const payoffUnit = value => {
  const scaled = value * 1e6;
  if (!Number.isFinite(scaled)) return 'Unavailable';
  if (scaled === 0) return '0';
  return Math.abs(scaled) < .05 ? scaled.toExponential(1) : num(scaled);
};
const sourceAttr = key => `data-scientific-source="${esc(JSON.stringify(key))}"`;
const shape = (x, y, policy, size = 4.5, cls = 'sci-point') => {
  policy=modelPresentation(policy);
  const color = esc(policy.color ?? '#43566f');
  switch (policy.shape) {
    case 'square': return `<rect class="${cls}" x="${x-size}" y="${y-size}" width="${size*2}" height="${size*2}" fill="${color}"/>`;
    case 'triangle': return `<path class="${cls}" d="M ${x} ${y-size-1} L ${x+size+1} ${y+size} L ${x-size-1} ${y+size} Z" fill="${color}"/>`;
    case 'diamond': return `<path class="${cls}" d="M ${x} ${y-size-1} L ${x+size+1} ${y} L ${x} ${y+size+1} L ${x-size-1} ${y} Z" fill="${color}"/>`;
    case 'cross': return `<path class="${cls}" d="M ${x-size} ${y-size} L ${x+size} ${y+size} M ${x+size} ${y-size} L ${x-size} ${y+size}" stroke="${color}" stroke-width="2"/>`;
    default: return `<circle class="${cls}" cx="${x}" cy="${y}" r="${size}" fill="${color}"/>`;
  }
};

function policyLegend(policies) {
  policies=policies.map(policy=>modelPresentation(policy,{roster:policies}));
  return `<div class="sci-legend" aria-label="Policy legend">${policies.map(p => `<span><i class="sci-legend-marker ${esc(p.shape)}" style="--sci-policy-color:${esc(p.color)}" aria-hidden="true"></i>${esc(p.name)}</span>`).join('')}</div>`;
}

function selectedBand(x, y, height, active) {
  return active ? `<rect class="sci-selection-band" x="${x-7}" y="${y}" width="14" height="${height}" rx="2"/>` : '';
}

function xTicks(bins, left, right) {
  if (!bins.length) return [];
  const indices = [...new Set([0, Math.floor((bins.length - 1) / 3), Math.floor(2 * (bins.length - 1) / 3), bins.length - 1])];
  const centers = windowCenters(bins.length, left, right);
  return indices.map(i => ({ bin: bins[i], x: centers[i] }));
}

function windowCenters(count, left, right) {
  const slot = (right - left) / Math.max(1, count);
  return Array.from({ length: count }, (_, i) => left + slot * (i + .5));
}

function payoffSvg(block, data, selectedWindow, maxValue, showLabels) {
  const width = 500, height = 204, left = 68, right = 490, top = 16, bottom = 166, bins = data.bins;
  const metric=data.metric,format=metric?.format==='decimal'?value=>metricNum(value,metric):metric?.format==='percent'?num:payoffUnit;
  const centers = windowCenters(bins.length, left, right), x = i => centers[i];
  const domain=data.payoffDomain??[0,maxValue],y = value => bottom - ((value-domain[0])/(domain[1]-domain[0])) * (bottom-top);
  const ticks = data.payoffDomain?Array.from({length:4},(_,i)=>domain[0]+i*(domain[1]-domain[0])/3):[0, maxValue/3, 2*maxValue/3, maxValue];
  const grid = ticks.map(v => `<line class="sci-grid" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text class="sci-tick" x="${left-8}" y="${y(v)+4}" text-anchor="end">${format(v)}</text>`).join('');
  const panels = block.series.map(originalSeries => {
    const series={...originalSeries,policy:modelPresentation(originalSeries.policy,{roster:data.policies??block.series.map(item=>item.policy)})};
    const lines = series.segments.filter(segment => segment.length > 1).map(segment => `<polyline class="sci-policy-line" points="${segment.map(point => `${x(bins.findIndex(bin => bin.id === point.window))},${y(point.value)}`).join(' ')}" style="--sci-policy-color:${esc(series.policy.color)}"/>`).join('');
    const points = series.points.map((point, i) => {
      if (!point || !Number.isFinite(point.value)) return '';
      const px = x(i), py = y(point.value), active = point.window === selectedWindow;
      const label = `${series.policy.name}, ${block.label}, frames ${point.frameStart}–${point.frameEnd}: ${format(point.value)} ${['decimal','percent'].includes(metric?.format)?(metric.displayUnit??metric.unit):'×10^-6 source reward units per decision frame'}`;
      return `<g class="sci-inspectable" role="button" tabindex="0" ${sourceAttr(point.sourceKey)} aria-label="${esc(label)}"><title>${esc(label)}${point.support?` Mean support ${point.support.available}/${point.support.expected}.`:''} ${data.endpointCoordinates?'Inspect original prepared endpoints and method.':'Inspect original Q-07 members and method.'}</title><circle class="sci-hit-target" cx="${px}" cy="${py}" r="11"/><circle class="sci-point-halo" cx="${px}" cy="${py}" r="8" style="stroke:${esc(series.policy.color)}" opacity="${active ? 1 : 0}"/>${shape(px,py,series.policy,4.2)}${active ? `<circle class="sci-active-ring" cx="${px}" cy="${py}" r="10"/>` : ''}</g>`;
    }).join('');
    return `${lines}${points}`;
  }).join('');
  const bands = bins.map((bin,i) => selectedBand(x(i), top, bottom-top, bin.id === selectedWindow)).join('');
  const axis = xTicks(bins,left,right).map(t => `<text class="sci-tick" x="${t.x}" y="${bottom+18}" text-anchor="middle">${Number(t.bin.frameEnd).toLocaleString('en-US')}</text>`).join('');
  return `<svg class="sci-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${metric?.format==='percent'?esc(metric.title):'Mean payoff'} by original ${data.endpointCoordinates?'recorded horizon':'decision-frame window'}, ${esc(block.label)}"><title>${esc(metric?.title??'Recorded learner payoff')} · ${esc(block.label)}</title><desc>${data.endpointCoordinates?'Original recorded endpoint values':'Unsmoothed original-window source values'}; selected metric ${esc(metric?.label??'payoff per decision frame')}.  Select a marker to inspect its exact source row. Selecting a ${data.endpointCoordinates?'horizon':'window'} highlights that ${data.endpointCoordinates?'horizon':'window'} in every panel.</desc>${bands}${grid}${panels}<text class="sci-axis-title" x="${(left+right)/2}" y="${height-5}" text-anchor="middle">${data.endpointCoordinates?'Original recorded horizon (frames)':'Decision-frame endpoint · fixed source windows'}</text><text class="sci-axis-title sci-y-axis" x="14" y="${(top+bottom)/2}" text-anchor="middle" transform="rotate(-90 14 ${(top+bottom)/2})">${esc(metric?.axisLabel??'Reward mean · ×10⁻⁶ source units')}</text>${axis}${showLabels ? `<text class="sci-unit" x="${right}" y="12" text-anchor="end">${esc(metric?.displayUnit??metric?.unit??'per decision frame')}</text>` : ''}</svg>`;
}

const ZERO_STYLE = {
  positive: ['sci-positive', '#d5dfea'], structural: ['sci-structural', '#718197'],
  unavailable: ['sci-unavailable', '#9eafb9'], joint: ['sci-joint', '#b28a68'], other: ['sci-other', '#45566b'],
};

function zeroSvg(block, selectedWindow, showLabels, blockIndex) {
  const descriptor=block.endpointComposition;
  const width=500,height=174,left=68,right=490,top=14,bottom=137,bins=descriptor?.rows??block.composition;
  const slot=(right-left)/Math.max(1,bins.length),barWidth=Math.min(27,slot*.72),x=i=>left+slot*(i+.5);
  const hatchIds=Object.fromEntries(['structural','unavailable','joint','other'].map(id=>[id,`sci-hatch-${String(block.id).replace(/[^a-zA-Z0-9_-]/g,'-')}-${blockIndex}-${id}`]));
  const grid=[0,50,100].map(v=>`<line class="sci-grid" x1="${left}" x2="${right}" y1="${bottom-v*(bottom-top)/100}" y2="${bottom-v*(bottom-top)/100}"/><text class="sci-tick" x="${left-8}" y="${bottom-v*(bottom-top)/100+4}" text-anchor="end">${v}</text>`).join('');
  const bars=bins.map((bin,i)=>{
    if (bin.missing) return '';
    const px=x(i);let cursor=bottom;
    const segments=bin.categories.map(cat=>{
      if (!Number.isFinite(cat.value)||cat.value<0) return '';
      const h=cat.value*(bottom-top)/100;cursor-=h;
      const appearance=cat.appearance??cat.id;
      const [cls,fill]=appearance==='nonpositive'?['sci-other','#45566b']:ZERO_STYLE[appearance]??['sci-other',''];
      if (h === 0) return '';
      const paint = hatchIds[appearance] ? `url(#${hatchIds[appearance]})` : fill;
      const name=`${cat.label}: ${pct(cat.value)}`;
      return `<rect class="sci-stack ${cls}" x="${px-barWidth/2}" y="${cursor}" width="${barWidth}" height="${h}" fill="${paint}"><title>${esc(name)}</title></rect>`;
    }).join('');
    const inspect=`<g class="sci-inspectable" role="button" tabindex="0" ${sourceAttr(bin.sourceKey)} aria-label="Inspect ${esc(block.label)}, ${esc(bin.window)} source outcomes"><title>${esc(block.label)}, ${esc(bin.window)}: inspect ${descriptor?'fairness factors and calculation formulas':'original disjoint outcome and denominator counts'}.</title><rect class="sci-hit-target" x="${px-slot/2}" y="${top}" width="${slot}" height="${bottom-top}"/>${segments}${bin.window===selectedWindow?`<rect class="sci-active-column" x="${px-slot/2}" y="${top}" width="${slot}" height="${bottom-top}"/>`:''}</g>`;
    return inspect;
  }).join('');
  const ticks=xTicks(bins,left,right).map(t=>`<text class="sci-tick" x="${t.x}" y="${bottom+16}" text-anchor="middle">${Number(t.bin.row?.frame_end ?? t.bin.frameEnd).toLocaleString('en-US')}</text>`).join('');
  const defs=`<defs><pattern id="${hatchIds.structural}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#718197"/><path d="M0 6L6 0" stroke="#fff" stroke-width="1"/></pattern><pattern id="${hatchIds.unavailable}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#9eafb9"/><path d="M0 0L6 6" stroke="#fff" stroke-width="1"/></pattern><pattern id="${hatchIds.joint}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#b28a68"/><path d="M0 3H6M3 0V6" stroke="#fff" stroke-width=".8"/></pattern><pattern id="${hatchIds.other}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#45566b"/><circle cx="3" cy="3" r=".8" fill="#fff"/></pattern></defs>`;
  return `<svg class="sci-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${esc(descriptor?.title??'Disjoint outcome composition')}, ${esc(block.label)}"><title>${esc(descriptor?.title??'Selected-policy outcome mix')} · ${esc(block.label)}</title><desc>${esc(descriptor?.description??'Positive-payoff remainder and mutually exclusive realized-zero categories, shown as percent of decision frames. Structural incidence includes joint zero and is not added to the disjoint stack.')}</desc>${defs}${bins.map((bin,i)=>selectedBand(left+slot*(i+.5),top,bottom-top,bin.window===selectedWindow)).join('')}${grid}${bars}<text class="sci-axis-title sci-y-axis" x="14" y="${(top+bottom)/2}" text-anchor="middle" transform="rotate(-90 14 ${(top+bottom)/2})">${esc(descriptor?.yLabel??'Outcome mix · % of frames')}</text><text class="sci-axis-title" x="${(left+right)/2}" y="${height-4}" text-anchor="middle">${esc(descriptor?.xLabel??'Decision-frame endpoint · fixed source windows')}</text>${ticks}${showLabels?`<text class="sci-unit" x="${right}" y="10" text-anchor="end">Selected policy</text>`:''}</svg>`;
}

export function fairnessDiagnosticReadout(comparison,{compact=false}={}) {
  if(!comparison)return '';
  const models=comparison.policies??[],low=comparison.lowest,high=comparison.highest;
  const pct2=value=>Number.isFinite(value)?value.toFixed(2)+'%':'Undefined';
  const actualMean=models.length&&models.every(model=>Number.isFinite(model.value))?models.reduce((sum,model)=>sum+model.value,0)/models.length:null;
  const tint=(value,options)=>{const cue=describePerformance(value,options);return `<span class="sci-value-cue" style="background:${cue.fill};color:${cue.ink}" title="${esc(cue.label)}">${esc(cue.glyph)} ${pct2(value)}<small>${esc(cue.label)}</small></span>`;};
  const context=`<p class="sci-diagnostic-context">${esc(comparison.contextLabel)}</p>`;
  const metrics=`<div class="sci-diagnostic-indices"><span><i class="sci-diagnostic-key jain"></i>Jain fairness <strong>${tint(comparison.jain,{domain:[0,100],goal:'high',reference:100})}</strong></span><span><i class="sci-diagnostic-key equity"></i>Lowest/highest equity <strong>${tint(comparison.equity,{domain:[0,100],goal:'high',reference:100})}</strong></span></div>`;
  const extremes=low&&high?`<p><strong>Lowest:</strong> ${esc(low.labels.join(', '))} · ${pct2(low.value)}<br><strong>Highest:</strong> ${esc(high.labels.join(', '))} · ${pct2(high.value)}</p>`:'<p>Equity is undefined for this selection.</p>';
  if(compact)return `<strong>Fairness across ${models.length} models · ${num(comparison.horizon)} frames</strong>${context}${metrics}${extremes}<p>Values are ${esc(comparison.referenceLabel)}-relative attainment. 100% equity means equal outcomes across these models.</p>`;
  return `<header><strong>Fairness across ${models.length} compared models</strong><span>${num(comparison.horizon)} frames</span></header>${context}${metrics}<p class="sci-diagnostic-reference"><strong>Reference: 100% = equal model outcomes.</strong> These two lines compare the listed model group; they are not individual-model curves.</p><table><caption>Model outcomes used at this point · % of paired ${esc(comparison.referenceLabel)} reward</caption><thead><tr><th scope="col">Compared model</th><th scope="col">Attainment</th></tr></thead><tbody>${models.map(model=>{const identity=modelPresentation(model,{roster:models}),glyph={circle:'●',triangle:'▲',square:'■',diamond:'◆',cross:'✕'}[identity.shape];return `<tr><th scope="row"><span class="sci-model-identity" style="color:${identity.color}" aria-hidden="true">${glyph}</span>${esc(model.label)}${low?.labels.includes(model.label)?' <span class="sci-diagnostic-rank">Lowest</span>':''}${high?.labels.includes(model.label)?' <span class="sci-diagnostic-rank">Highest</span>':''}</th><td>${tint(model.value,{domain:[0,Math.max(100,...models.map(item=>item.value).filter(Number.isFinite))],goal:'high',reference:100,mean:actualMean})}</td></tr>`;}).join('')}</tbody></table>${low&&high?`<p class="sci-diagnostic-formula">Equity = ${num(low.value)} ÷ ${num(high.value)} × 100 = <strong>${pct2(comparison.equity)}</strong>. Higher equity means closer model outcomes; equal outcomes may still be low.</p>`:''}<small>Hover or focus any horizon in this chart to update these values; click to inspect its saved inputs.</small>`;
}

export function fairnessDiagnosticDisclosure(comparison){
  if(!comparison)return '';
  return `<button type="button" data-fairness-details="${esc(JSON.stringify(comparison))}" aria-haspopup="dialog">Comparison details · ${num(comparison.horizon)} frames</button>`;
}

function availabilitySvg(block, selectedWindow, showLabels) {
  const descriptor=block.pairedDiagnostic;
  const format=value=>descriptor?.format==='percent'||!descriptor?pct(value):metricNum(value,{format:'decimal'});
  const width=500,height=174,left=68,right=490,top=14,bottom=137,rows=descriptor?.rows??block.availability,centers=windowCenters(rows.length,left,right),x=i=>centers[i],domain=descriptor?.domain??[0,100],y=v=>bottom-(v-domain[0])*(bottom-top)/(domain[1]-domain[0]);
  const diagnostic=rows.some(row=>row.comparison);
  const grid=(descriptor?Array.from({length:3},(_,i)=>domain[0]+i*(domain[1]-domain[0])/2):[0,50,100]).map(v=>`<line class="sci-grid" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text class="sci-tick" x="${left-8}" y="${y(v)+4}" text-anchor="end">${format(v)}</text>`).join('');
  const lines=(descriptor?descriptor.series.map(s=>[s.field,s.color,s.label,s.marker]):[['selected','#d72891','Selected route · % decision frames','square'],['global','#718197','All routes · % route-frames','cross']]).map(([field,color,seriesLabel,marker])=>{
    const pieces=[];let segment=[];
    rows.forEach((row,i)=>{if(Number.isFinite(row[field]))segment.push({i,value:row[field],row});else if(segment.length){pieces.push(segment);segment=[];}});if(segment.length)pieces.push(segment);
    const poly=pieces.filter(s=>s.length>1).map(s=>`<polyline fill="none" stroke="${color}" stroke-width="2" points="${s.map(p=>`${x(p.i)},${y(p.value)}`).join(' ')}"/>`).join('');
    const points=pieces.flat().map(p=>{
      const px=x(p.i),py=y(p.value),active=p.row.window===selectedWindow,key=p.row.sourceKey;
      const policy={shape:marker,color};
      const pointLabel=`${seriesLabel}: ${format(p.value)}, ${p.row.window}, ${block.label}`;
      return `<g class="sci-inspectable" role="button" tabindex="0" ${sourceAttr(key)} aria-label="${esc(pointLabel)}"><title>${esc(pointLabel)}. Inspect original source denominators.</title><circle class="sci-hit-target" cx="${px}" cy="${py}" r="11"/>${shape(px,py,policy,4)}${active?`<circle class="sci-active-ring" cx="${px}" cy="${py}" r="9"/>`:''}</g>`;
    }).join('');
    return poly+points;
  }).join('');
  const ticks=xTicks(rows.map(row=>({ ...row, frameEnd:row.row?.frame_end??row.frameEnd })),left,right).map(t=>`<text class="sci-tick" x="${t.x}" y="${bottom+16}" text-anchor="middle">${Number(t.bin.frameEnd).toLocaleString('en-US')}</text>`).join('');
  const svg=`<svg class="sci-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${esc(descriptor?.title??'Selected and global availability')}, ${esc(block.label)}"><title>${esc(descriptor?.title??'Availability with distinct denominators')} · ${esc(block.label)}</title><desc>${esc(descriptor?.description??'Selected route availability uses decision frames; global availability uses route-frames. Missing values stay missing.')}</desc>${rows.map((row,i)=>selectedBand(x(i),top,bottom-top,row.window===selectedWindow)).join('')}${grid}${diagnostic?`<line class="sci-equality-reference" x1="${left}" x2="${right}" y1="${y(100)}" y2="${y(100)}"/>`:''}${lines}${diagnostic?rows.map((row,i)=>`<g class="sci-inspectable sci-diagnostic-hit${row.window===selectedWindow?' sci-diagnostic-active':''}" role="button" tabindex="0" ${sourceAttr(row.sourceKey)} data-fairness-diagnostic="${esc(JSON.stringify(row.comparison))}" aria-label="${esc(row.comparison.contextLabel)}. Jain fairness ${format(row.jain)}, min/max equity ${format(row.equity)}. Hover for all compared model values."><rect class="sci-diagnostic-column" x="${left+(right-left)*i/rows.length}" y="${top}" width="${(right-left)/rows.length}" height="${bottom-top}"/></g>`).join(''):''}<text class="sci-axis-title sci-y-axis" x="14" y="${(top+bottom)/2}" text-anchor="middle" transform="rotate(-90 14 ${(top+bottom)/2})">${esc(descriptor?.yLabel??'Availability (%)')}</text><text class="sci-axis-title" x="${(left+right)/2}" y="${height-4}" text-anchor="middle">${esc(descriptor?.xLabel??'Decision-frame endpoint · fixed source windows')}</text>${ticks}${showLabels?`<text class="sci-unit" x="${right}" y="10" text-anchor="end">${diagnostic?'100% = equal model outcomes':descriptor?.format==='percent'?'Comparable policy outcomes':descriptor?'Original endpoint means':'Distinct denominators'}</text>`:''}</svg>`;
  if(!diagnostic)return svg;
  const initial=rows.find(row=>row.window===selectedWindow)??rows[0];
  return `<div class="sci-fairness-plot">${svg}<div class="sci-fairness-actions" data-fairness-readout role="status" aria-live="polite" aria-atomic="true">${fairnessDiagnosticDisclosure(initial.comparison)}</div></div>`;
}

function windowButtons(data) {
  if(data.preparedLearningTemplate)return `<div class="sci-window-picker" role="group" aria-label="Select one aligned recorded horizon">${data.bins.map(bin=>`<button type="button" data-scientific-window="${esc(bin.id)}" aria-pressed="${bin.id===data.selectedWindow}" aria-label="Select recorded horizon ${esc(bin.frameEnd)} frames">${Number(bin.frameEnd).toLocaleString('en-US')}</button>`).join('')}</div>`;
  return `<div class="sci-window-picker" role="group" aria-label="Select one aligned decision-frame window">${data.bins.map(bin=>`<button type="button" data-scientific-window="${esc(bin.id)}" aria-pressed="${bin.id===data.selectedWindow}" aria-label="Select one-based window ${esc(bin.id)}, frames ${bin.frameStart} to ${bin.frameEnd}">${Number(bin.frameStart).toLocaleString('en-US')}–${Number(bin.frameEnd).toLocaleString('en-US')}</button>`).join('')}</div>`;
}
function learningControls(data){
  return `<div class="sci-learning-controls">${data.bins?.length?windowButtons(data):''}<div data-runtime-learning-grouping></div></div>`;
}

export class ScientificViews {
  constructor(model) { this.model = model; }

  navigation() {
    return `<nav class="sci-view-nav" aria-label="Scientific views">${this.model.controls.views.map(view=>`<button type="button" data-scientific-view="${view.id}" aria-pressed="${this.model.state.view===view.id}">${esc(view.label)}</button>`).join('')}</nav>`;
  }

  coverageNavigation(){
    if(this.model.family==='quantum-routing')return `<details class="sci-limit sci-source-conditions" data-disclosure="recorded-source-conditions"><summary>Recorded source conditions · ${this.model.controls.endpointConditions.length}</summary><p>${esc(this.model.controls.metricContract.definition)}</p><ul>${this.model.controls.endpointConditions.map(c=>`<li>${esc(c.label)}</li>`).join('')}</ul><p>These are the source conditions in the applied dataset query. Chart calculations and original source references remain inspectable.</p></details>`;
    const families=this.model.controls.replayFamilies;
    const temporalDescription=this.model.temporalSelection?'Learning summarizes the selected temporal source groups separately, with each original population and validation history retained. No cross-source pooling.':this.model.activeTemporalId==='q07'?'Learning uses Q07 disjoint temporal bins only.':'Learning uses the separate '+esc(this.model.controls.temporalPipelines.find(p=>p.id===this.model.activeTemporalId)?.label??this.model.activeTemporalId)+' temporal population; this is not the accepted Q07 75-run population.';
    const inventory=this.model.sourceCoverage;
    const catalog=inventory?`<details><summary>Collected source inventory · ${inventory.entries.length} source entries · audit states and duplicate lineage</summary><p>Indexed does not mean eligible for plots. Conflicting/derived variants remain preserved, not counted as additional independent experiments. The bounded scan is not an exhaustive archive census.</p><div style="max-height:360px;overflow:auto"><table><thead><tr><th>Source / lineage</th><th>Records</th><th>State</th><th>Recorded dimensions</th></tr></thead><tbody>${inventory.entries.map(entry=>`<tr><th>${esc(entry.path??entry.id)}<small>${esc(entry.duplicateOf?`Exact duplicate of ${entry.duplicateOf}`:entry.grain)}</small></th><td>${esc(entry.records??'Unknown')}</td><td>${esc(entry.state)}<small>${esc(entry.note)}</small></td><td>${esc(Object.entries(entry.axes??{}).map(([key,values])=>`${key}: ${Array.isArray(values)?values.join(' / '):values}`).join(' · '))}</td></tr>`).join('')}</tbody></table></div><a href="./data/source-coverage.json" download>Download source hashes, coverage and lineage inventory</a></details>`:'<p role="status">Broader source inventory unavailable (not loaded or invalid metadata); valid plots remain available. Complete archive coverage is not claimed.</p>';
    return `<details class="sci-limit sci-source-conditions" data-disclosure="source-families-observation-units"><summary>Source families and observation units</summary><p>${temporalDescription} Endpoint evaluator summaries are separate evidence; they do not establish equivalent temporal coverage.</p><p>${families.map(family=>`${esc(family.label)}: ${family.contexts} held contexts · ${family.members===null?'Shard not loaded':family.members+' original members'} · ${esc(family.grain)}`).join('<br>')}</p><button type="button" data-scientific-view="interactions">Inspect replay endpoint families</button> <button type="button" data-domain="quantum">Open Quantum routing · medium original-block evidence</button><p>Source families remain separate. Original block, original schedule position and independent trial are different observation units.</p>${this.pipelineCatalog()}${catalog}</details>`;
  }

  settingsLearning(data) {
    if(data.preparedLearningTemplate)return '';
    const controls=this.model.controls,facets=data.facets??[data],shared=Boolean(this.model.experimentFilter);
    const axis=key=>{const a=controls.learningAxes.find(item=>item.key===key);return {label:a.label,key,attribute:'data-scientific-setting',value:this.model.draft[key],options:[{value:controls.q07AllValue,label:a.allLabel},...a.options],note:a.note};};
    const fields=shared?[
      {label:'Metric',key:'learningMetric',attribute:'data-scientific-setting',value:this.model.draft.learningMetric,options:controls.learningMetrics.map(metric=>({value:metric.id,label:metric.label})),note:'View-local analysis tool. The shared experiment selection controls source context; metric changes only the displayed measure.'},
      {label:'Zero / availability policies',key:'selectedPolicyId',attribute:'data-scientific-setting',value:this.model.draft.selectedPolicyId,options:[{value:controls.q07AllValue,label:'All policies/models — average'},...controls.q07Learners.map(p=>({value:p.id,label:p.name}))],note:'Independent diagnostic policy. Primary curves retain the shared policy selection.'},
    ]:[
      {label:'Temporal analysis pipeline',key:'temporalPipeline',attribute:'data-temporal-pipeline',value:controls.temporalPipelineDraft,options:controls.temporalPipelines.map(pipeline=>({value:pipeline.id,label:pipeline.label})),note:'Each temporal pipeline keeps its own original population and validated windows. Endpoint summaries never enter these curves.'},
      {label:'Threat scope',key:'threatId',attribute:'data-scientific-setting',value:this.model.draft.threatId,options:[{value:controls.q07AllValue,label:'All threats — average'},...controls.q07Threats.map(t=>({value:t.id,label:t.name}))]},
      {label:'Zero / availability policies',key:'selectedPolicyId',attribute:'data-scientific-setting',value:this.model.draft.selectedPolicyId,options:[{value:controls.q07AllValue,label:'All policies/models — average'},...controls.q07Learners.map(p=>({value:p.id,label:p.name}))]},
      axis('learningHorizon'),axis('learningTopology'),axis('learningNetworkScale'),axis('learningAllocator'),axis('learningReplay'),axis('learningMultiplier'),axis('learningBlock'),
      {label:'Metric',key:'learningMetric',attribute:'data-scientific-setting',value:this.model.draft.learningMetric,options:controls.learningMetrics.map(metric=>({value:metric.id,label:metric.label})),note:'Primary policy curves only; linked zero/availability diagnostics retain their own denominators.'},
      axis('learningEnvironment'),
    ];
    const pending=shared?['learningMetric','selectedPolicyId'].some(key=>this.model.draft[key]!==this.model.state[key]):this.model.pending;
    return new ConfigurationPanel({id:'learning-settings',title:shared?'Learning analysis tools':'Configuration / Settings',fields,loadAttribute:'data-scientific-load',pending,
      summary:data.groups?`${data.groups.filter(g=>g.data).length} available source groups · ${data.metric?.label??'Metric unavailable'} · equal-weight selected block summaries. Each group shows its own learner roster and coverage.`:`Applied: ${data.threat?.name??'Unavailable threat'}${facets.length>1?` — average of ${facets.length} threats`:''} · ${data.selectedPolicy?.name??`Mean of ${controls.q07Learners.length} learners`} zero/availability · ${data.metric?.label??'Metric unavailable'} · ${this.model.state.learningBlock===controls.q07AllValue?'all original blocks':`original block ${this.model.state.learningBlock}`}.`,
      note:data.groups?'All summarizes the selected evidence within each source group. Inspect points for block values, weights, sample SD and range. Choose one source population for original block trajectories.':'All averages selected threats/diagnostic learners with complete support; original block traces remain distinct. Context menus list actual loaded temporal evidence, not every experiment elsewhere. A single recorded option does not imply a completed spectrum. Oracle remains an inspectable reference.'}).render();
  }

  pipelineCatalog(){
    const pipelines=this.model.controls.pipelineDescriptors;
    if(!pipelines.length)return '';
    return `<details><summary>Selectable analysis pipelines · ${pipelines.length} profile / lineage entries</summary><p>Quality labels describe source-local profiling. Native/corrected variants stay separate; aliases and derived aggregates do not add observations.</p><table><thead><tr><th>Pipeline</th><th>State / kind</th><th>Lineage</th><th>Inspect / select</th></tr></thead><tbody>${pipelines.map(pipeline=>`<tr><th>${esc(pipeline.label)}<small>${esc(pipeline.source_path)}</small></th><td>${esc(pipeline.state)} · ${esc(pipeline.kind)}</td><td>${esc(pipeline.aliasOf??(pipeline.parents??[]).join(' · '))}</td><td><button type="button" data-analysis-pipeline="${esc(pipeline.id)}">Select pipeline</button> <button type="button" ${sourceAttr({kind:'pipeline-profile',pipelineId:pipeline.id,source_sha256:pipeline.source_sha256})}>Inspect quality / lineage</button></td></tr>`).join('')}</tbody></table></details>`;
  }

  learning(data, embedded=false, groupIndex=0) {
    if(data.endpoint)return this.endpointLearning(data);
    if(data.groups){
      const groups=data.groups.map((group,index)=>`<section class="card sci-learning-summary" data-learning-population="${esc(group.id)}"><h3>${esc(group.label)}</h3><p>${esc(group.acceptance?.status??'Source validation unavailable')} · ${esc(group.acceptance?.scope??'No acceptance inferred')}</p>${group.error?`<p role="status">${esc(group.error)}</p>`:this.learning(group.data,true,index)}</section>`).join('');
      return `<section class="scientific-view sci-learning" aria-label="Learning and failure diagnosis"><header class="sci-header"><h2>Learning and failure diagnosis · selected-group means</h2><span class="sci-stage">DESCRIPTIVE BLOCK SUMMARIES</span></header>${this.navigation()}${this.settingsLearning(data)}<p class="sci-limit">${data.notes.map(esc).join(' ')}</p>${groups}${learningControls(data)}<details><summary>Source inventory and analysis pipelines</summary>${this.coverageNavigation()}</details></section>`;
    }
    if (data.error) return `<section class="scientific-view" aria-label="Learning and failure diagnosis"><p class="sci-error" role="status">${esc(data.error)} This view does not substitute another source.</p></section>`;
    const facets=data.displayFacets??data.facets??[data];
    const maxValue=data.metric?.format==='percent'?100:Math.max(1e-12,...facets.flatMap(facet=>facet.blocks.flatMap(block=>block.series.flatMap(series=>series.points.map(point=>point?.value).filter(Number.isFinite)))));
    const policyLegendHTML=policyLegend(data.policies);
    const zeroLegend=data.presentation?.compositionLegend?`<div class="sci-legend sci-zero-legend" aria-label="Prepared diagnostic categories">${data.presentation.compositionLegend.map(category=>`<span><i class="sci-zero ${esc(category.appearance??(category.id==='positive'?'positive':'other'))}"></i>${esc(category.label)}</span>`).join('')}</div>`:`<div class="sci-legend sci-zero-legend" aria-label="Disjoint outcome categories"><span><i class="sci-zero positive"></i>Positive payoff</span><span><i class="sci-zero structural"></i>Structural-only zero</span><span><i class="sci-zero unavailable"></i>Unavailable-only zero</span><span><i class="sci-zero joint"></i>Joint zero</span><span><i class="sci-zero other"></i>Other zero</span></div>`;
    const renderBlock=(block,facet,facetIndex,index,{nested=false}={})=>{
        const diagnostics=(block.diagnostics??[{policy:facet.selectedPolicy,composition:block.composition,availability:block.availability}]).map((diagnostic,policyIndex)=>{
          const diagnosticBlock={...block,label:`${block.label} · ${diagnostic.policy?.name??'Policy unavailable'}`,composition:diagnostic.composition,availability:diagnostic.availability,endpointComposition:diagnostic.endpointComposition,pairedDiagnostic:diagnostic.pairedDiagnostic};
          const pairedLegend=diagnostic.pairedDiagnostic?diagnostic.pairedDiagnostic.series.map(series=>`<span><i class="sci-legend-marker ${esc(series.marker)}" style="--sci-policy-color:${esc(series.color)}"></i>${esc(series.label)}</span>`).join(''):'<span><i class="sci-legend-marker square" style="--sci-policy-color:#d72891"></i>Selected route · % decision frames</span><span><i class="sci-legend-marker cross" style="--sci-policy-color:#718197"></i>All routes · % route-frames</span>';
          const prefix=data.preparedLearningTemplate?'':esc(diagnostic.policy?.name??'Policy unavailable')+' · ';
          return `<div class="sci-policy-diagnostic" data-learning-policy="${esc(diagnostic.policy?.id)}"><section><div class="sci-chart-heading"><h4>${prefix}${esc(data.presentation?.compositionTitle??'disjoint outcome composition')}</h4></div>${zeroSvg(diagnosticBlock,data.selectedWindow,index===0,`${groupIndex}-${facetIndex}-${policyIndex}`)}</section><section><div class="sci-chart-heading"><h4>${diagnostic.pairedDiagnostic?.rows[0]?.comparison?'Fairness across '+diagnostic.pairedDiagnostic.rows[0].comparison.policies.length+' routing models':prefix+esc(data.presentation?.pairedTitle??'availability · denominators differ')}</h4><div class="sci-availability-legend">${pairedLegend}</div></div>${availabilitySvg(diagnosticBlock,data.selectedWindow,index===0)}</section></div>`;
        }).join('');
        const stack=`<div class="sci-plot-stack"><section><div class="sci-chart-heading"><h4>${esc(data.metric?.title??'Mean learner payoff')}</h4></div>${payoffSvg(block,facet,data.selectedWindow,maxValue,index===0)}</section>${diagnostics}</div>`;
        return nested?stack:`<article class="sci-block"><h3>${esc(block.label)}</h3>${stack}</article>`;
    };
    const facetFigures=()=>facets.map((facet,facetIndex)=>{
      const blocks=facet.blocks.map((block,index)=>renderBlock(block,facet,facetIndex,index)).join('');
      const points=facet.blocks.flatMap(b=>b.series.flatMap(s=>s.points));
      const coverage=facet.aggregation?` · ${points.filter(p=>Number.isFinite(p?.value)).length}/${points.length} complete metric means · diagnostics average ${facet.aggregation.diagnosticPolicies} learner(s) within each threat`:'';
      return `<section class="sci-learning-facet" data-learning-threat="${esc(facet.threat?.id)}" aria-label="${esc(facet.threat?.name)} threat · ${data.summary?'descriptive block mean':'separate original blocks'}"><div class="sci-figure-heading"><div><strong>${esc(facet.threat?.name??'Selected threat')} · ${data.summary?`mean of ${data.summary.blocks} selected blocks`:facet.blocks.length+' '+(data.presentation?.blockUnit??'original blocks')} · ${data.bins.length} ${esc(data.presentation?.windowLabel??'fixed source windows')}</strong><p>${esc(data.metric?.label??'Source mean payoff per decision frame')} · shared metric scale within group · no smoothing${esc(coverage)}.</p></div>${policyLegendHTML}</div><div class="sci-block-grid">${blocks}</div></section>`;
    }).join('');
    const pairedFigures=()=>{
      const columns=new Map();
      facets.forEach((facet,facetIndex)=>facet.blocks.forEach(block=>{
        const column=block.comparisonColumn;
        if(!columns.has(column.key))columns.set(column.key,{...column,modes:new Map()});
        const modes=columns.get(column.key).modes;
        if(!modes.has(block.replayType))modes.set(block.replayType,[]);
        modes.get(block.replayType).push({block,facet,facetIndex});
      }));
      const groups=[...columns.values()].sort((a,b)=>Number(a.order)-Number(b.order)||a.label.localeCompare(b.label));
      const cards=groups.map((column,index)=>{
        const modes=data.presentation?.replayGrouped?['T + Tb']:['Tb','T',...[...column.modes.keys()].filter(mode=>!['T','Tb'].includes(mode))];
        return `<article class="sci-block sci-replay-group" data-learning-comparison-group="${esc(column.key)}"><h3>${esc(column.label)}</h3>${modes.map(mode=>`<section class="sci-replay-panel" data-learning-replay="${esc(mode)}" ${(this.model.state.hiddenReplays??[]).includes(mode)?'hidden':''} aria-label="${esc(column.label+' · Replay '+mode)}"><h4 class="sci-replay-heading">Replay ${esc(mode)}</h4><div class="sci-replay-charts">${column.modes.has(mode)?column.modes.get(mode).map(({block,facet,facetIndex})=>renderBlock(block,facet,facetIndex,index,{nested:true})).join(''):'<p class="sci-limit" role="status">No recorded outcomes for this replay mode in the applied selection.</p>'}</div></section>`).join('')}</article>`;
      }).join('');
      const visibility=data.presentation?.replayGrouped?'':this.replayVisibility();
      return `<section class="sci-learning-facet" data-learning-replay-comparison><div class="sci-figure-heading"><div><strong>${data.presentation?.allocatorOnly?'Allocator group: '+esc(data.presentation.allocatorLabel)+(data.presentation.scaleGrouped?' · combined scales':' · '+groups.length+' scale groups'):groups.length+' comparison groups'} · ${data.presentation?.replayGrouped?'T + Tb mean':'Tb above T'}</strong><p>${esc(data.metric?.label??'Source mean payoff per decision frame')} · ${data.presentation?.allocatorOnly?esc(data.presentation.chartRecordCount)+' chart outcomes · scale and horizon use the top settings':'shared scales'} · replay outcomes remain distinct.</p></div>${policyLegendHTML}</div>${visibility}<div class="sci-block-grid${data.presentation?.allocatorOnly&&(data.presentation.scaleGrouped||groups.length===1)?' sci-allocator-summary-grid':''}">${cards}</div></section>`;
    };
    const replayPaired=data.preparedLearningTemplate&&facets.every(facet=>facet.blocks.every(block=>block.comparisonColumn));
    const figures=replayPaired?pairedFigures():facetFigures();
    const policyScope=data.selectedPolicy?.name??'All policies/models — learner average';
    if(embedded)return `<div class="sci-zero-heading"><span>Zero/availability: ${esc(policyScope)}</span>${zeroLegend}</div>${figures}<p class="sci-limit">${esc(data.notes.at(-1))}</p><footer class="sci-source-foot">Source: ${esc(data.source?.file)} · SHA-256 ${esc(data.source?.sha256)}. Select a plotted point to inspect all block values, sample SD, range and original rows.</footer>`;
    return `<section class="scientific-view sci-learning" aria-label="Learning and failure diagnosis"><header class="sci-header"><div><p class="sci-kicker">${esc(data.presentation?.kicker??'Quantum · recorded source rows · not a new run')}</p><h2>Learning and failure diagnosis</h2><p>${esc(data.presentation?.question??'When do payoff, zero outcomes and availability change across the original blocks?')}</p></div><span class="sci-stage">SOURCE-GROUNDED · DESCRIPTIVE</span></header>${this.navigation()}${this.settingsLearning(data)}${this.coverageNavigation()}<div class="sci-zero-heading"><span>${esc(data.presentation?.diagnosticLabel??'Zero/availability')}: ${esc(policyScope)} · ${esc(replayPaired?'T / Tb':facets[0]?.threat?.name??'Selected threat')}</span>${zeroLegend}</div>${figures}${learningControls(data)}<p class="sci-limit">${data.notes.map(esc).join(' ')}</p><footer class="sci-source-foot">${data.presentation?.footer?esc(data.presentation.footer):`Source: ${esc(data.source?.file ?? data.source?.filename ?? 'prepared Q-07 windows projection')} · SHA-256 ${esc(data.source?.sha256 ?? 'unavailable')}. Selecting a marker opens its mean recipe and original member rows; selecting a window highlights the same bin in every block and measure.`}</footer></section>`;
  }

  interactionControls(fields,pending) {
    const panel=new ConfigurationPanel({id:'interaction-settings',loadAttribute:'data-scientific-load'});
    const selectable=fields.filter(field=>Array.isArray(field.options));
    if(!selectable.length)return '';
    return `<div class="sci-policy-controls" role="group" aria-label="Policy comparison and schedule controls">${selectable.map((field,index)=>panel.field({...field,note:undefined},index)).join('')}<button type="button" class="sci-policy-apply" data-scientific-load>Apply tools</button>${pending?'<small role="status">Changes not yet applied</small>':''}</div>`;
  }

  settingsInteractions(data) {
    if(data.family==='quantum-routing')return '';
    return this.interactionControls([{label:'Coverage',key:'interactionSupportMode',attribute:'data-scientific-setting',value:this.model.draft.interactionSupportMode,options:this.model.controls.supportModes}],this.model.draft.interactionSupportMode!==this.model.state.interactionSupportMode);
  }

  supportCoverage(data){
    const rows=(data.family==='quantum-routing'?(data.displayMain??data.main??[]):(data.main??[])).flatMap(group=>group.panels.flatMap(panel=>panel.series.flatMap(series=>series.points.flatMap(point=>(point.support?.perThreat??[]).map(threat=>({policy:series.policy,point,threat,conditionLabel:group.label}))))));
    const missing=rows.some(row=>row.threat.usedContexts<row.threat.selectedContexts);
    return `<section class="sci-horizon-section" aria-label="${data.family==='quantum-routing'?'Coverage by source condition, threat and horizon':'Coverage by threat and scale'}"><h3>${esc(data.supportLabel)} · used / selected source support</h3><p>${data.family==='quantum-routing'?'A descriptive mean is withheld when a selected original endpoint cell is absent. Source conditions stay separate; horizons are original schedule positions, not independent repeated trials.':data.supportMode==='available-contexts'?'Only finite strict cell means enter these descriptive means. Context and threat populations may differ across scales; the chart does not represent a matched response or full experimental design.':'A mean is withheld when any selected cell lacks complete original-member metrics. Use narrower context axes, or explicitly select Available recorded contexts (descriptive) and Load to inspect an observed-data summary.'}</p>${missing?'<p role="status">Some selected cells are unavailable. The table identifies each excluded context; original rows and quality reasons remain inspectable.</p>':''}<div class="sci-chart-scroll sci-support-scroll"><table class="sci-support-table"><thead><tr><th>Policy</th><th>Threat</th><th>${esc(data.coordinateLabel??'Multiplier')}</th><th>Contexts used / selected</th><th>Threats used / selected</th><th>Excluded contexts / evidence</th></tr></thead><tbody>${rows.map(({policy,point,threat,conditionLabel})=>`<tr><th>${esc(policy.name)}</th><td>${esc(threat.threatId)}</td><td>${data.family==='quantum-routing'?esc(point[data.coordinateKey]):'×'+esc(point.scale)}</td><td>${threat.usedContexts} / ${threat.selectedContexts}</td><td>${point.support.usedThreats} / ${point.support.selectedThreats}</td><td>${threat.exclusions.length?`<details><summary>${threat.exclusions.length} excluded contexts</summary>${threat.exclusions.map(cell=>`<p>${esc(cell.contextId)}: ${esc(cell.reason)} <button type="button" ${sourceAttr(cell.sourceKey)}>Inspect cell</button></p>`).join('')}</details>`:'Complete selected context support'} <button type="button" ${sourceAttr(point.sourceKey)}>Inspect mean and all members</button></td></tr>`).join('')}</tbody></table></div></section>`;
  }

  pipelineInspection(data){
    return `<section class="scientific-view sci-interactions" aria-label="Endpoint pipeline quality inspection"><header class="sci-header"><h2>${esc(data.source.label??data.source.sourceId)} · source inspection</h2></header>${this.navigation()}${this.settingsInteractions(data)}<p class="sci-limit" role="status">${esc(data.inspection.reason)}</p><p><button type="button" ${sourceAttr(data.inspection.profileKey)}>Inspect quality, profile, source hash and lineage</button></p><div class="sci-chart-scroll" style="max-height:420px;overflow:auto"><table><thead><tr><th>Original record</th><th>Analysis state</th><th>Issues</th><th>Source</th></tr></thead><tbody>${data.inspection.records.map(record=>`<tr><th>${record.record}</th><td>${esc(record.analysis_state??'Recorded')}</td><td>${esc(record.issues.join(' · '))}</td><td><button type="button" ${sourceAttr(record.sourceKey)}>Inspect original fields</button></td></tr>`).join('')}</tbody></table></div>${this.coverageNavigation()}</section>`;
  }

  endpointLearning(data){
    const metric=data.metricContract;
    const label=key=>({runs:'Runs',base_frames:'Base frames',frame_step:'Frame step',env_type:'Environment'}[key]??key.replaceAll('_',' '));
    const cards=data.groups.map(group=>{
      if(group.error)return `<section class="card" role="status"><h3>${esc(group.source.label)}</h3><p>${esc(group.error)}</p><button type="button" ${sourceAttr(group.source.profileKey)}>Inspect source quality and lineage</button></section>`;
      const heading=Object.entries(group.held).map(([key,value])=>`${label(key)} ${value}`).join(' · '),horizon=group.coordinateKey==='horizon';
      const table=`<details><summary>Exact means, support and original sources</summary><table><thead><tr><th>Policy</th><th>${horizon?'Horizon (frames)':'Multiplier'}</th><th>${esc(metric?.axisLabel??'Efficiency (%)')}</th><th>Supported / selected cells</th><th>Evidence</th></tr></thead><tbody>${group.series.flatMap(series=>series.points.map(point=>`<tr><td>${esc(series.policy.name)}</td><td>${esc(point[group.coordinateKey])}</td><td>${metricNum(point.value,metric)}</td><td>${point.support.available} / ${point.support.expected}</td><td><button type="button" ${sourceAttr(point.sourceKey)}>Inspect source mean</button></td></tr>`)).join('')}</tbody></table></details>`;
      return `<section class="card" data-learning-endpoint-group="${esc(group.id)}"><h3>${esc(heading)}</h3><p>${group.contexts} selected recorded contexts · ${group.threats.length} selected threats · ${esc(group.allocators.join(' / '))} · replay ${esc(group.replays.join(' / '))}${horizon&&(!metric||group.scales.length)?' · multiplier ×'+esc(group.scales[0]):''}</p>${policyLegend(group.policies)}${group.coordinates.length?this.lineChart(group.series,group.coordinates,data.domain,heading,'Descriptive means of recorded endpoints. Original run schedules stay separate.',horizon?'Original recorded horizon (frames)':'Configured replay-capacity multiplier',group.coordinateKey,false,metric):'<p role="status">No recorded horizon coordinate in this source; no frames inferred.</p>'}${table}<p class="sci-source-foot">${esc(group.source.metricLabel)} · <button type="button" ${sourceAttr(group.source.profileKey)}>Inspect pipeline profile</button></p></section>`;
    }).join('');
    return `<section class="scientific-view sci-learning sci-endpoint-learning" aria-label="Learning and failure diagnosis"><header class="sci-header"><div><h2>Learning and failure diagnosis</h2><p>Recorded endpoint performance for the selected experiment conditions</p></div><span class="sci-stage">ENDPOINT RESPONSE · NOT FRAME TRACES</span></header>${this.navigation()}<p class="sci-limit">${data.notes.slice(0,3).map(esc).join(' ')}</p><div class="sci-endpoint-groups">${cards}</div><aside class="card" aria-label="Temporal diagnostic coverage"><h3>${esc(data.diagnosticTitle??'Zero-outcome and availability diagnostics')}</h3><p>${esc(data.notes[3])}</p></aside></section>`;
  }

  lineChart(series, scales, domain, title, description, axisLabel='Configured multiplier',coordinateKey='scale',landscape=false,metric=null) {
    const width=landscape?1120:332,height=landscape?300:212,left=landscape?70:43,right=landscape?1090:320,top=landscape?24:17,bottom=landscape?242:171;
    const minScale=Math.min(...scales.map(Number)),maxScale=Math.max(...scales.map(Number));
    const x=value=>maxScale===minScale?(left+right)/2:left+(Number(value)-minScale)*(right-left)/(maxScale-minScale),y=v=>bottom-(v-domain[0])/(domain[1]-domain[0])*(bottom-top);
    const ticks=[];const step=(domain[1]-domain[0])/4;for(let i=0;i<=4;i++)ticks.push(domain[0]+i*step);
    const grid=ticks.map(v=>`<line class="sci-grid" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text class="sci-tick" x="${left-6}" y="${y(v)+3}" text-anchor="end">${metricNum(v,metric)}</text>`).join('');
    const lines=series.map(original=>{
      const s={...original,policy:modelPresentation(original.policy,{roster:series.map(item=>item.policy)})};
      const poly=s.segments.filter(part=>part.length>1).map(part=>`<polyline class="sci-policy-line" points="${part.map(point=>`${x(point[coordinateKey])},${y(point.value)}`).join(' ')}" style="--sci-policy-color:${esc(s.policy.color)}"/>`).join('');
      const pts=s.points.map(point=>{
        const px=x(point[coordinateKey]),coordinate=coordinateKey==='horizon'?`${num(point.horizon)} frames`:`×${point.scale}`;
        if (point.value === null) return `<g><title>${esc(s.policy.name)} · ${esc(coordinate)}: ${esc(point.state)}</title></g>`;
        const py=y(point.value),label=metric?`${s.policy.name}, ${title}, ${coordinate}: ${metricNum(point.value,metric)} ${metric.unit}`:`${s.policy.name}, ${title}, ${coordinate}: ${num(point.value)}% source efficiency`;
        return `<g class="sci-inspectable" role="button" tabindex="0" ${sourceAttr(point.sourceKey)} aria-label="${esc(label)}"><title>${esc(label)}. Inspect mean recipe and exact original source-family members.</title><circle class="sci-hit-target" cx="${px}" cy="${py}" r="10"/>${shape(px,py,s.policy,4)}</g>`;
      }).join('');
      return poly+pts;
    }).join('');
    const labels=scales.map(scale=>`<text class="sci-tick" x="${x(scale)}" y="${bottom+18}" text-anchor="middle">${esc(scale)}</text>`).join('');
    return `<svg class="sci-chart sci-small-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${esc(title)}"><title>${esc(title)}</title><desc>${esc(description)} Missing support breaks the policy line and is never drawn as zero.</desc>${grid}${lines}${labels}<text class="sci-axis-title" x="${(left+right)/2}" y="${height-3}" text-anchor="middle">${esc(axisLabel)}</text></svg>`;
  }

  scheduleChart(schedule) {
    const width=1120,height=340,left=70,right=1090,top=24,bottom=277,positions=schedule.positions,domain=schedule.domain;
    const metric=schedule.metricContract;
    if (!positions.length) return '<p class="sci-empty">No recorded horizon positions match the selected schedule settings. No substitute is shown.</p>';
    const minFrames=Math.min(...positions.map(p=>Number(p.frames))),maxFrames=Math.max(...positions.map(p=>Number(p.frames)));
    const x=frames=>maxFrames===minFrames?(left+right)/2:left+(Number(frames)-minFrames)*(right-left)/(maxFrames-minFrames),y=v=>bottom-(v-domain[0])/(domain[1]-domain[0])*(bottom-top);
    const ticks=[];const step=(domain[1]-domain[0])/4;for(let i=0;i<=4;i++)ticks.push(domain[0]+i*step);
    const grid=ticks.map(v=>`<line class="sci-grid" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text class="sci-tick" x="${left-9}" y="${y(v)+4}" text-anchor="end">${metricNum(v,metric)}</text>`).join('');
    const lines=schedule.series.map(originalSeries=>{
      const series={...originalSeries,policy:modelPresentation(originalSeries.policy,{roster:schedule.series.map(item=>item.policy)})};
      const poly=series.segments.filter(part=>part.length>1).map(part=>`<polyline class="sci-policy-line" points="${part.map(point=>`${x(point.horizon)},${y(point.value)}`).join(' ')}" style="--sci-policy-color:${esc(series.policy.color)}"/>`).join('');
      const points=series.points.map(point=>point.value===null?'':`<g class="sci-inspectable" role="button" tabindex="0" ${sourceAttr(point.sourceKey)} aria-label="${esc(series.policy.name)} at original horizon ${point.horizon} frames: ${metric?metricNum(point.value,metric)+' '+esc(metric.unit):num(point.value)+' percent efficiency'}. Inspect source row."><title>${esc(series.policy.name)} · original schedule position ${esc(point.originalExperimentId??'Unknown / source missing')} · ${Number(point.horizon).toLocaleString('en-US')} frames: ${metric?metricNum(point.value,metric)+' '+esc(metric.unit):num(point.value)+'%'}. No replicate interpretation.</title><circle class="sci-hit-target" cx="${x(point.horizon)}" cy="${y(point.value)}" r="11"/>${shape(x(point.horizon),y(point.value),series.policy,4.5)}</g>`).join('');
      return poly+points;
    }).join('');
    const labelIndices=[...new Set([0,Math.floor((positions.length-1)/3),Math.floor(2*(positions.length-1)/3),positions.length-1])];
    const xlabels=labelIndices.map(i=>`<text class="sci-tick" x="${x(positions[i].frames)}" y="${bottom+19}" text-anchor="middle">${Number(positions[i].frames).toLocaleString('en-US')}</text>`).join('');
    return `<div class="sci-chart-scroll"><svg class="sci-schedule-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="Recorded increasing-horizon schedule response"><title>${metric?'Recorded horizon response · '+esc(schedule.conditionLabel)+' · '+esc(schedule.threatName):'Separate horizon response · '+esc(schedule.threatName)+' / replay '+esc(schedule.replayType)+' / ×'+esc(schedule.scale)}</title><desc>Actual increasing-horizon schedule positions for each policy, not independent same-horizon replications. Missing values break lines. No pooled estimate or uncertainty bars are shown.</desc>${grid}${lines}${xlabels}<text class="sci-axis-title" x="${(left+right)/2}" y="${height-6}" text-anchor="middle">Original scheduled horizon · frames</text><text class="sci-axis-title" x="16" y="${(top+bottom)/2}" text-anchor="middle" transform="rotate(-90 16 ${(top+bottom)/2})">${esc(metric?.axisLabel??'Recorded efficiency (%)')}</text></svg></div>`;
  }

  replayVisibility() {
    const hidden=new Set(this.model.state.hiddenReplays??[]);
    return `<div class="sci-replay-visibility" role="group" aria-label="Replay visibility for presentation">${['Tb','T'].map(mode=>`<button type="button" data-scientific-replay-toggle="${mode}" aria-expanded="${!hidden.has(mode)}" aria-pressed="${!hidden.has(mode)}" title="${hidden.has(mode)?'Show':'Hide'} ${mode} charts">${hidden.has(mode)?'Show':'Hide'} ${mode}</button>`).join('')}</div>`;
  }

  interactions(data) {
    if(data.inspection)return this.pipelineInspection(data);
    if (data.error) return `<section class="scientific-view" aria-label="Policy interactions"><p class="sci-error" role="status">${esc(data.error)} No substitute source context is used.</p></section>`;
    const metric=data.metricContract;
    const hiddenReplays=new Set(this.model.state.hiddenReplays??[]),replayOrder=mode=>mode==='Tb'?0:mode==='T'?1:2;
    const replayRows=[...(metric?(data.displayMain??data.main):data.main)].sort((a,b)=>replayOrder(a.replayType)-replayOrder(b.replayType));
    const mainGrid=replayRows.map(replay=>`<section class="sci-replay-row" data-policy-replay="${esc(replay.replayType)}" ${hiddenReplays.has(replay.replayType)?'hidden':''} aria-label="${metric?esc(replay.label):'Replay '+esc(replay.replayType)}"><h3 class="sci-replay-label">${metric?esc(metric.axisLabel):replay.aggregation?'Recorded efficiency (%)':'Replay '+esc(replay.replayType)}</h3><div class="sci-threat-grid${metric?' sci-mean-grid':''}" style="--sci-threat-count:${Math.max(1,replay.panels.length)}">${replay.panels.map(panel=>`<article class="sci-threat-panel"><h4>${esc(panel.threat.name)}</h4>${this.lineChart(panel.series,replay.coordinates??replay.scales,data.mainDomain,`${metric?replay.label:replay.replayType} · ${panel.threat.name}`,`Held original source context ${JSON.stringify(replay.held)}. ${replay.presentation?.reduction??replay.aggregation?.method??'One original source condition; no averaging required.'}`,replay.axisLabel??'Configured multiplier',replay.coordinateKey??'scale',replay.presentation?.landscape??(Boolean(replay.aggregation)||replay.panels.length===1),metric)}</article>`).join('')}</div></section>`).join('');
    const schedules=(data.schedules??[data.schedule]).filter(Boolean);
    const scheduleCharts=schedules.map(schedule=>{
      const held=Object.entries(schedule.held??{}).map(([key,value])=>`${key.replaceAll('_',' ')} ${typeof value==='object'?'selected source scope':value}`).join(' · ');
      const title='Horizon response · '+schedule.threatName+' / replay '+schedule.replayType+' / '+(schedule.scaleLabel??'×'+schedule.scale);
      return `<section class="sci-horizon-section" data-policy-schedule-replay="${esc(schedule.replayType)}" ${hiddenReplays.has(schedule.replayType)?'hidden':''}><div class="sci-figure-heading"><div><h3>${esc(title)}</h3><p>${schedule.positions.length} original selected horizon positions · ${esc(schedule.method??'Recorded source values')} · ${esc(held)}</p></div></div>${this.scheduleChart(schedule)}</section>`;
    }).join('');
    return `<section class="scientific-view sci-interactions" aria-label="Policy interactions with clocks visible"><header class="sci-header"><div><p class="sci-kicker">Quantum · ${esc(data.source.label??data.source.sourceId)} · recorded source members</p><h2>Policy interactions, with clocks visible</h2><p>${metric?esc(metric.definition):'Does response vary by threat and replay anchor, and how do original schedule positions change with horizon?'}</p></div><span class="sci-stage">SOURCE-GROUNDED · DESCRIPTIVE</span></header>${this.navigation()}<p><button type="button" ${sourceAttr(data.source.profileKey)}>Inspect pipeline profile, quality and lineage</button></p>${this.coverageNavigation()}<div class="sci-figure-heading"><div>${metric?`<strong>${data.main.length} source conditions · ${data.threats.length} source threats</strong><p>${esc(metric.axisLabel)}</p>`:`<strong>Replay ${[...new Set(data.main.map(group=>group.replayType))].map(esc).join(' / ')} · ${data.threats.length} source threats · ${data.position.scales.map(scale=>`×${scale}`).join(' / ')}</strong><p>Shared efficiency scale · held allocator ${esc(data.position.held.allocator)} · base ${esc(data.position.held.base_frames)} · ${esc(data.position.held.frames)} frames</p>`}</div>${policyLegend(data.policies)}</div>${data.replayPresentation?.grouped?'<p class="sci-limit">T + Tb · equal-weight mean of matched replay outcomes</p>':this.replayVisibility()}<div class="sci-policy-matrix">${mainGrid}</div>${this.supportCoverage(data)}${scheduleCharts}<div class="sci-policy-footer" data-policy-footer>${this.settingsInteractions(data)}<div data-runtime-policy-grouping></div></div><p class="sci-limit">${data.notes.map(esc).join(' ')}</p><footer class="sci-source-foot">Source: ${esc(data.source.label ?? data.source.sourceId)} · SHA-256 ${esc(data.source.sha256)}. Configured scale is not proof of executed buffer binding. Select any plotted point to inspect the exact original member row.</footer></section>`;
  }

  render() {
    const data=this.model.viewModel();
    return this.model.state.view === 'learning' ? this.learning(data) : this.interactions(data);
  }
}
