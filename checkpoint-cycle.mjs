export const checkpoints = Object.freeze([3, 5, 8, 10]);

const INTERVAL_MS = 7000;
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

export function mountCheckpoint(container, zone, render) {
  if (!container || !zone) return;
  const label = document.createElement('span');
  label.textContent = 'Runs';
  label.className = 'checkpoint-label';
  const buttons = checkpoints.map(count => {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = String(count);
    button.textContent = count;
    button.setAttribute('aria-label', count + ' runs');
    button.setAttribute('aria-pressed', String(count === checkpoint));
    button.addEventListener('click', () => {
      setPlaying(false);
      show(count);
    });
    return button;
  });
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'checkpoint-play';
  play.textContent = playing ? 'Pause cycle' : 'Play cycle';
  play.addEventListener('click', () => setPlaying(!playing));
  container.replaceChildren(label, ...buttons, play);
  container.hidden = false;
  views.add({zone, render, buttons, play, visible:false});
  observer.observe(zone);
  render(checkpoint);
}
