// The historical snapshot owns recorded decisions. Only scalar views use this grid.
const historical = new URL(location.href).searchParams.get('edition') === 'historical';
export const edition = historical ? 'Historical' : 'Corrected';
let pending;
export function grids() {
  if (historical) return Promise.resolve(null);
  return pending ??= (async () => {
    const response = await fetch(new URL('./data/corrected-grids.json', import.meta.url));
    const bytes = await response.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      b => b.toString(16).padStart(2,'0')).join('');
    if (!response.ok || hash !== 'bb88db32099577bf7982a1dbdfcd4ea573412b71ce3437fae36a69d197ad2f3c') throw Error('Corrected grid checksum mismatch');
    return JSON.parse(new TextDecoder().decode(bytes));
  })();
}

export async function scalarView(original) {
  const grid = (await grids())?.[165];
  if (!grid) return original;
  const rows = grid.rates.flatMap(([allocator,replay,scale,threat,position,rates]) =>
    grid.order.map((model,i) => ({allocator,replay,scale,threat,position,model,
      frames:2000*(position+1), rewardPerFrame:rates[i],
      oracleAttainment:100*rates[i]/rates[grid.order.indexOf('Oracle')]})));
  return {...original, rows};
}

for (const link of document.querySelectorAll('[data-edition]')) {
  const url = new URL(location.href);
  url.searchParams.set('edition', historical ? 'corrected' : 'historical');
  url.searchParams.delete('med_assignment');
  url.hash = link.dataset.edition;
  link.href = url.href;
  link.textContent = historical ? 'View corrected results' : 'View historical results';
  link.previousElementSibling.textContent = edition + ' · UCB P165, QBGP P166 and QuARC P167';
}
