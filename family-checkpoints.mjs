import {mountCheckpoint} from './checkpoint-cycle.mjs?v=20261210-fast-checkpoints';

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
    const legend = [...root.querySelectorAll('.policy-legend span')];
    const cards = payload.families.map(({pipeline,leaders}) => {
      const card = root.querySelector(`[data-family-pipeline="${pipeline}"]`);
      return {card, leaders, model:card.querySelector('.f-model'),
        value:card.querySelector('.f-value'), count:card.querySelector('.f-n b')};
    });

    mountCheckpoint(host, root, checkpoint => {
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
    console.error(error);
  }
}
if (root) load();
