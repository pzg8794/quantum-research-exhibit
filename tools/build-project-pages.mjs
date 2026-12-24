import {readFileSync, writeFileSync} from 'node:fs';
import {routingData} from './portfolio/routing-findings.mjs';
import {coverage,ledgerCSV} from '../ga-coverage.mjs';
import {buildHome} from './portfolio/home.mjs';
import {buildFairness} from './portfolio/fairness.mjs';
import {buildKernel} from './portfolio/kernel.mjs';
import {buildScopePages} from './portfolio/scope-pages.mjs';
import {buildPublicProgress} from './portfolio/public-progress.mjs';

const base = 'https://pzg8794.github.io/quantum-research-exhibit/';
const root = new URL('../', import.meta.url);
const pages = [
  ['projects.html', 'Overview'],
  ['threat-aware-routing.html', 'Threat-Aware Routing'],
  ['routing.html', 'Fairness and Mediation'],
  ['quantum-kernel.html', 'Quantum Kernel'],
  ['bioinformatics.html', 'Bioinformatics'],
];
const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[character]);
const link = (href, label, current) => `<a href="${escape(href)}"${href === current ? ' aria-current="page"' : ''}>${escape(label)}</a>`;

function stylesheetList(theme, additions, production) {
  const existing = new Map(production.map(href => [href.split('?')[0], href]));
  const dependencies = additions.filter(href => existing.has(href.split('?')[0]));
  const custom = additions.filter(href => !existing.has(href.split('?')[0]));
  const layout = theme === 'evidence'
    ? [...production, 'project-pages.css']
    : [...dependencies.map(href => existing.get(href.split('?')[0])), 'portfolio-v1.css'];
  return [...new Set([...layout, ...custom, 'portfolio-navigation.css'])];
}

function renderPage({name, title, description, kind, theme, body, sections = [], scripts = [], styles = [], contentSecurityPolicy}, production) {
  const stylesheetTags = stylesheetList(theme, styles, production)
    .map(href => `<link rel="stylesheet" href="${escape(href)}">`).join('\n');
  const scriptTags = scripts.map(href => `<script type="module" src="${escape(href)}"></script>`).join('\n');
  const projectLinks = pages.map(([href, label]) => link(href, label, name)).join('');
  const sectionNav = sections.length
    ? `<nav class="portfolio-sections wrap" aria-label="On this page">${sections.map(([href, label]) => link(href, label)).join('')}</nav>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">${contentSecurityPolicy?`\n<meta http-equiv="Content-Security-Policy" content="${escape(contentSecurityPolicy)}">`:''}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} — Piter Garcia</title>
<meta name="description" content="${escape(description)}">
<meta property="og:title" content="${escape(title)} — Piter Garcia">
<meta property="og:description" content="${escape(description)}">
<meta property="og:type" content="website">
<link rel="canonical" href="${base}${escape(name)}">
${stylesheetTags}
${scriptTags}
</head>
<body class="project-page ${escape(kind)}"><a class="skip" href="#main">Skip to content</a>
<div class="draftbar"><div class="wrap"><span>RESEARCH PORTFOLIO · PITER GARCIA</span><span>Read-only exhibits · No sign-in</span></div></div>
<header class="mast"><div class="wrap"><a class="brand" href="projects.html"><span class="monogram" aria-hidden="true">PG</span><span><strong>Piter Garcia</strong><small>Research portfolio</small></span></a><nav class="nav" aria-label="Research projects">${projectLinks}${link('index.html#evidence', 'Original Exhibit')}</nav></div></header>
${sectionNav}
<main id="main">${body}</main>
<footer class="footer"><div class="wrap"><div><strong>Piter Garcia</strong>Adaptive decision-making · Reliable and equitable intelligent systems</div><div><a href="projects.html">All research projects</a> · <a href="index.html#evidence">Original combined exhibit</a></div></div></footer>
</body>
</html>
`;
}

const source = readFileSync(new URL('index.html', root), 'utf8');
const production = [...source.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, href]) => href);
const home = buildHome();
home.sections.push(['#research-command-center','Research Infrastructure']);
home.body += `<section class="section" id="research-command-center"><div class="wrap"><div class="link-band">
  <div><h2>Research Command Center</h2><p>Inspect timestamped, verified saved-experiment progress. No sign-in or live worker controls.</p></div>
  <a class="btn" href="research-command-center.html">Explore saved progress →</a>
</div></div></section>`;
const definitions = [home, buildFairness(source), buildKernel(source), ...buildScopePages(source)];
if (definitions.length !== pages.length || new Set(definitions.map(page => page.name)).size !== pages.length ||
    pages.some(([name]) => !definitions.some(page => page.name === name))) {
  throw new Error('The portfolio must contain the overview and all four project pages exactly once.');
}
const check = process.argv.includes('--check');
const hybridCSV = new URL('data/ga-p159-coverage.csv', root);
const all = {allocator:'all',replay:'all',scale:'all',threat:'all'};
const ledger = ledgerCSV(coverage(routingData(),10,all)).replaceAll('\r\n','\n')+'\n';
if (check) {
  if (readFileSync(hybridCSV,'utf8') !== ledger) throw new Error('Hybrid coverage CSV differs from the routing explorer.');
} else {
  writeFileSync(hybridCSV,ledger);
}
for (const page of [...definitions, buildPublicProgress()]) {
  const target = new URL(page.name, root);
  const body = renderPage(page, production).replace(/[ \t]+$/gm, '');
  if (check) {
    if (readFileSync(target, 'utf8') !== body) throw new Error(`${page.name} differs from the source modules; regenerate it.`);
  } else {
    writeFileSync(target, body);
  }
}
console.log(check ? 'Portfolio and progress page generation parity: 6/6' : 'Generated five portfolio pages and read-only progress');
