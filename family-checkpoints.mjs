import {grids} from './corrected.mjs';
import {mountCheckpoint} from './checkpoint-cycle.mjs?v=20261210-evidence-plots';

const root = document.getElementById('families');
const policies = {
  EXPNeuralUCB:['EXP3-NUCB','exp'],
  iCPursuitNeuralUCB:['iCPursuit-NUCB','pursuit'],
  iCEpochGreedyNeuralUCB:['iCEpochGreedy-NUCB','epoch']
};
const categories = {
  exp:'EXP3 hybrid', pursuit:'Informed pursuit', epoch:'Epoch-greedy', other:'Other leaders'
};

async function load() {
  const host = document.getElementById('family-checkpoints');
  if (!host) return;
  try {
    const response = await fetch(new URL('./data/family-checkpoints.json', import.meta.url));
    if (!response.ok) throw Error('Checkpoint summaries are unavailable.');
    const bytes = await response.arrayBuffer();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      b => b.toString(16).padStart(2, '0')).join('');
    if (digest !== host.dataset.sourceSha256) throw Error('Family checkpoint checksum differs.');
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (payload.schema !== 'quantum-research-family-checkpoints/v1' || payload.families.length !== 8) {
      throw Error('Family checkpoint schema differs.');
    }
    const corrected = await grids();
    const legend = [...root.querySelectorAll('.policy-legend span')];
    const cards = payload.families.map(({pipeline,leaders}) => {
      const card = root.querySelector(`[data-family-pipeline="${pipeline}"]`);
      if (corrected?.[pipeline]) {
        const link = card.querySelector('.id');
        link.href = 'data/corrected-grids.json';
        link.setAttribute('aria-label','Corrected statistics for P'+pipeline);
        for (const k of Object.keys(leaders)) {
          const {models,study} = corrected[pipeline][k].all;
          const [model,[percent]] = Object.entries(models).sort((a,b)=>b[1][0]-a[1][0])[0];
          leaders[k] = {model,percent,conditions:study.conditions};
        }
      }
      return {card, leaders, model:card.querySelector('.f-model'),
        value:card.querySelector('.f-value'), count:card.querySelector('.f-n b')};
    });

    mountCheckpoint(host, root, checkpoint => {
      if (corrected) showGrid(corrected, checkpoint);
      const counts = {exp:0, pursuit:0, epoch:0, other:0};
      for (const {card,leaders,model,value,count} of cards) {
        const current = leaders[checkpoint];
        const [name, style] = policies[current.model] || [current.model,'other'];
        counts[style] += 1;
        card.classList.remove(...Object.keys(categories).map(key => 'policy-'+key));
        card.classList.add('policy-'+style);
        model.className = 'f-model '+style;
        model.querySelector('i').className = 'policy-marker '+style;
        const label = model.querySelector('span');
        label.textContent = name;
        label.title = current.model;
        value.textContent = current.percent.toFixed(2)+'%';
        count.textContent = current.conditions.toLocaleString('en-US');
      }
      legend.forEach((item,i) => {
        const key = Object.keys(categories)[i];
        item.lastChild.textContent = categories[key]+' · '+counts[key];
      });
      document.getElementById('family-scope-note').textContent =
        `Positions 1–${checkpoint}. Leaders use mean paired Oracle attainment within each family’s own workload and policy roster.`;
    });
  } catch (error) {
    document.getElementById('family-scope-note').textContent = 'Update unavailable. Cards show historical results.';
    console.error(error);
  }
}
if (root) load();

function showGrid(products, k) {
  const names = {165:'UCB',166:'QBGP',167:'QuARC'};
  const models = Object.keys(products[165][k].all.models);
  const rows = Object.entries(names).flatMap(([id,name]) => ['T','Tb','all'].map(mode => {
    const {models: scores,study} = products[id][k][mode];
    const cells = models.map(m => '<td>'+scores[m].slice(0,2).map(x=>x.toFixed(2)+'%').join(' / ')+'</td>').join('');
    return '<tr><th scope="row">'+name+' · '+(mode==='all'?'Overall':mode)+'</th><td>'+study.conditions+'</td>'+cells+'</tr>';
  }));
  const table = document.getElementById('grid-table');
  const contrasts = Object.entries(names).flatMap(([id,name]) => ['T','Tb'].flatMap(mode => {
    const scores = products[id][k][mode].models;
    const pursuit = scores.iCPursuitNeuralUCB;
    return ['EXPNeuralUCB','iCEpochGreedyNeuralUCB'].map(model => {
      const other = scores[model];
      const delta = (x,y) => '<td>'+(x>y?'+':'')+(x-y).toFixed(2)+'</td>';
      return '<tr><th scope="row">'+name+' · '+mode+'</th><td>'+model+'</td>'+
        pursuit[3].map((x,i)=>delta(x,other[3][i])).join('')+
        delta(pursuit[0],other[0])+delta(pursuit[1],other[1])+'</tr>';
    });
  }));
  if (!table.children.length) {
    table.innerHTML = '<div></div><details><summary>Compare iCPursuitNeuralUCB against EXP and Epoch by threat · Figures 8–9</summary><div class="table-scroll"></div></details>';
  }
  table.querySelector('details div').innerHTML =
    '<table class="mediation-table"><caption>iCPursuitNeuralUCB minus comparator (percentage points). Positive values favor iCPursuit. Each threat covers '+12*k+' settings per row.</caption>'+
    '<thead><tr><th>Family · replay</th><th>Comparator</th><th>None</th><th>Stochastic</th><th>Markov</th><th>Adaptive</th><th>Online adaptive</th><th>Overall attainment</th><th>Threat Jain</th></tr></thead><tbody>'+contrasts.join('')+'</tbody></table>';
  table.firstElementChild.innerHTML =
    '<div class="table-scroll"><table class="mediation-table"><caption>Corrected · '+k+' runs · Oracle attainment / threat-reward Jain</caption><thead><tr><th>Family · replay</th><th>Settings</th>'+
    models.map(m=>'<th scope="col">'+m.replace('NeuralUCB','<wbr>NeuralUCB')+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'+
    '<p class="caption">Cards rank learners by overall attainment. Overall combines equal numbers of T and Tb settings. Jain uses the five mean rewards per frame across threats and does not measure route use or request access.</p>';
}
