export const checkpoints = Object.freeze([3, 5, 8, 10]);

const INTERVAL_MS = 3500;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const views = new Set();
let checkpoint = 10;
let playing = !motion.matches;
let timer;

function syncClock() {
  const shouldRun = playing && !document.hidden && [...views].some(view => view.visible);
  if (shouldRun && timer === undefined) {
    timer = setInterval(() => show(checkpoints[(checkpoints.indexOf(checkpoint) + 1) %
      checkpoints.length]), INTERVAL_MS);
  } else if (!shouldRun && timer !== undefined) {
    clearInterval(timer);
    timer = undefined;
  }
}

function show(next) {
  checkpoint = next;
  for (const view of views) {
    for (const button of view.buttons) {
      button.setAttribute('aria-pressed', String(Number(button.value) === next));
    }
    view.zone.dataset.activeCheckpoint = next;
    view.render(next);
  }
}

function setPlaying(next) {
  playing = next;
  for (const view of views) view.play.textContent = playing ? 'Pause cycle' : 'Play cycle';
  syncClock();
}

const observer = new IntersectionObserver(entries => {
  for (const view of views) {
    const entry = entries.find(item => item.target === view.zone);
    if (entry) view.visible = entry.isIntersecting;
  }
  syncClock();
});

document.addEventListener('visibilitychange', syncClock);
motion.addEventListener('change', event => setPlaying(!event.matches));

function runLabel() {
  const label = document.createElement('span');
  label.textContent = 'Runs';
  label.className = 'checkpoint-label';
  return label;
}

function runButton(count) {
  const button = document.createElement('button');
  button.type = 'button';
  button.value = String(count);
  button.textContent = count;
  button.setAttribute('aria-label', count + ' runs');
  return button;
}

export function fixedCheckpointMarkup(position, scope, showCoverage=false) {
  const positions = [...checkpoints, position].sort((a,b) => a-b);
  return `<div class="checkpoint-scale checkpoint-fixed" role="group" aria-label="Fixed evidence">
    <span class="checkpoint-label">Runs</span>${[...new Set(positions)].map(count=>count===position
      ? `<span class="checkpoint-recording" aria-current="true">Position ${position}</span>`
      : `<button type="button" disabled aria-label="${count} runs">${count}</button>`).join('')}
    <span class="checkpoint-scope">${scope}</span></div>${showCoverage?`<p class="checkpoint-coverage">${checkpoints.map(count=>
      `<span data-coverage-for="${count}"><strong>${count}-run checkpoint</strong> · ${count<position?`Position ${position} is outside this checkpoint.`:`Detailed history available for position ${position} only (1 of ${count} runs).`} ${count}-run result unavailable.</span>`).join('')}</p>`:''}`;
}

export function selectCheckpoint(count) {
  if (!checkpoints.includes(count)) throw new RangeError('Invalid checkpoint');
  setPlaying(false);
  show(count);
}

export function mountCheckpoint(container, zone, render) {
  if (!container || !zone) return;
  const buttons = checkpoints.map(count => {
    const button = runButton(count);
    button.setAttribute('aria-pressed', String(count === checkpoint));
    button.addEventListener('click', () => selectCheckpoint(count));
    return button;
  });
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'checkpoint-play';
  play.textContent = playing ? 'Pause cycle' : 'Play cycle';
  play.addEventListener('click', () => setPlaying(!playing));
  container.replaceChildren(runLabel(), ...buttons, play);
  container.hidden = false;
  views.add({zone, render, buttons, play, visible:false});
  observer.observe(zone);
  zone.dataset.activeCheckpoint = checkpoint;
  render(checkpoint);
}
