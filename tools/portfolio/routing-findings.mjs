import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const approved = {
  'latest-findings.json': '252364771cb74391c9bb002cea5984f8a40f4b8f08bff2fec37df809932d754c',
  'comparisons/paper12-p167.json': '392ab8e14020e97a25b9f16b6b07a538b3d7b0fe5e00be162fe531d8def129fc',
};

const models = ['GNeuralUCB', 'EXPNeuralUCB', 'Oracle'];
const threats = ['none', 'stochastic', 'markov', 'adaptive', 'onlineadaptive'];
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

function paired(path, expected) {
  const bytes = readFileSync(new URL('../../data/' + path, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), approved[path], 'Revalidate routing rows before updating the exhibit');
  const source = JSON.parse(bytes);
  const settings = new Map();
  for (const row of source.rows) {
    if (!models.includes(row.model)) continue;
    const replay = row.replay ?? row.mode;
    const key = JSON.stringify([replay, row.scale, row.allocator, row.threat, row.position, row.frames ?? row.horizon]);
    if (!settings.has(key)) settings.set(key, {replay, threat: row.threat});
    const setting = settings.get(key);
    assert(!Object.hasOwn(setting, row.model) && Number.isFinite(row.rewardPerFrame));
    setting[row.model] = row.rewardPerFrame;
  }
  assert.equal(settings.size, expected);
  for (const setting of settings.values()) {
    assert(models.every(model => Object.hasOwn(setting, model)) && setting.Oracle > 0);
    assert(threats.includes(setting.threat) && ['T','Tb'].includes(setting.replay));
  }
  return [...settings.values()];
}

function chart(name, path, expected) {
  const cases = paired(path, expected);
  const groups = threats.map(threat => cases.filter(row => row.threat === threat));
  assert(groups.every(group => group.length === expected / 5));
  const score = (group, model) => mean(group.map(row => 100 * row[model] / row.Oracle)).toFixed(2);
  const panels = groups.slice(3).map((group, index) => {
    const bars = models.slice(0, 2).map((model, position) =>
      `<div class="ga-bar"><b>${position ? 'EXP3' : 'G'}</b><span aria-hidden="true"><i style="width:${score(group, model)}%"></i></span><strong>${score(group, model)}%</strong></div>`).join('');
    const wins = group.filter(row => row.EXPNeuralUCB > row.GNeuralUCB).length;
    return `<div class="ga-group"><h4>${index ? 'OnlineAdaptive' : 'Adaptive'}</h4>${bars}<p>EXP3 outscored G in <b>${wins} of ${group.length}</b> settings.</p></div>`;
  }).join('');
  const rows = ['T','Tb'].map(replay => groups.map((group, index) => {
    const subset = group.filter(row => row.replay === replay);
    assert(subset.length);
    return `<tr><th scope="row">${['None','Stochastic','Markov','Adaptive','OnlineAdaptive'][index]} · ${replay}</th><td>${subset.length}</td><td>${score(subset, models[0])}%</td><td>${score(subset, models[1])}%</td></tr>`;
  }).join('')).join('');
  return `<article class="card"><p class="eyebrow">${expected.toLocaleString('en-US')} public settings · 5 threats</p><h3>${name}</h3>${panels}
  <details><summary>All five threats by replay type</summary><div class="ga-scroll" tabindex="0" role="region" aria-label="${name} replay breakdown"><table><caption>Mean reward relative to Oracle</caption><thead><tr><th>Threat · replay</th><th>Pairs</th><th>G</th><th>EXP3</th></tr></thead><tbody>${rows}</tbody></table></div></details>
  <a href="data/${path.replace('latest-findings','latest-outcomes').replace('.json','.csv')}">Source CSV · ${name} (use G, EXP and Oracle only)</a></article>`;
}

export function routingFindings() {
  return `<section id="findings" class="section ga-results" style="--section-color:#117e79"><div class="wrap">
  <div class="section-head"><div><p class="eyebrow"><span class="num">02</span>Routing findings</p><h2>When the threat changes,<br>the ranking reverses</h2></div>
  <p>G leads under Adaptive disruption. EXP3 leads under OnlineAdaptive disruption on both testbeds. Both selectors use NeuralUCB within the chosen route. The bars show mean reward relative to each setting’s Oracle on a 0–100% scale.</p></div>
  <div class="grid2">${chart('Chaudhary · P165','latest-findings.json',1200)}${chart('QuARC · P167','comparisons/paper12-p167.json',1000)}</div>
  <div class="callout"><strong>Read the comparisons within each testbed.</strong> Chaudhary includes 600 T and 600 Tb settings. The public QuARC subset includes 400 T and 600 Tb, not the full 1,200. The two testbeds have different coverage, so their scores are not pooled.</div>
  <details><summary>How to reproduce the comparison</summary><p>Use only GNeuralUCB, EXPNeuralUCB and Oracle in each export. Match allocator, replay type (T or Tb), scale, threat, position and frame count. Divide each policy’s reward per frame by its matched Oracle value, multiply by 100, then average the percentages with equal weight. Count a win only when EXP strictly exceeds G. Other model rows in the public files are not used.</p></details></div></section>`;
}
