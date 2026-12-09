export function buildPublicProgress(){
  return {
    name:'research-command-center.html',
    title:'Research Command Center',
    description:'Timestamped saved experiment progress and validated research evidence. Read-only; no sign-in.',
    kind:'public-progress',
    theme:'portfolio',
    contentSecurityPolicy:"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'",
    sections:[['#saved-progress','Saved Progress'],['#progress-method','How to Read This View']],
    scripts:['rcc-progress/public-progress-page.mjs'],
    styles:['rcc-progress/pipeline-workflow.css','rcc-progress/public-progress.css'],
    body:`<section class="section" id="saved-progress"><div class="wrap">
      <p class="eyebrow">Research Infrastructure · Read-Only Snapshot</p>
      <h1>Research Command Center</h1>
      <p class="lead">Inspect verified saved-experiment counts for the included pipeline scopes. All numbers are tied to a recorded observation, not live worker activity.</p>
      <section class="card pipeline-workflows" aria-label="Saved pipeline progress">
        <div class="public-progress-toolbar"><h2>Saved Pipeline Progress</h2><button type="button" class="btn" id="rcc-progress-refresh">Refresh snapshot</button></div>
        <p id="rcc-progress-notice" role="status">Checking the published snapshot…</p>
        <div id="rcc-progress-rows"><p>No verified progress snapshot has been loaded.</p></div>
        <noscript><p>Enable JavaScript to inspect the timestamped public progress snapshot.</p></noscript>
      </section></div></section>
    <section class="section" id="progress-method"><div class="wrap">
      <div class="section-head"><div><p class="eyebrow">Scope and Provenance</p><h2>How to Read This View</h2></div></div>
      <div class="grid2"><article class="card"><h3>Nested Run Scopes</h3>
      <p>The 3-, 5- and 8-run rows are shared checkpoint milestones of the 10-run execution. Do not add the rows together. Counts describe saved experiments, not model outcomes, prepared-data readiness or mediation completion.</p></article>
      <article class="card"><h3>Freshness and Missing Evidence</h3>
      <p>Counts are stale after 48 hours or when a refresh fails. Unavailable means we cannot verify a count for the approved scope; it never means zero. Refresh retrieves only the latest published snapshot.</p></article></div>
      <p><a href="index.html#evidence">Original fairness evidence</a> · <a href="portal/index.html">Read-only research results</a></p>
    </div></section>`
  };
}
