// MVC-80 composition root: inject prepared access, analysis lifecycle, view and browser controller.
import {DashboardController} from './dashboard-controller.mjs?v=81';
import {DashboardView} from './dashboard-view.mjs?v=portal-v2026.12.03.2';
import {DashboardBrowserController} from './dashboard-browser-controller.mjs?v=portal-v2026.12.03.2';
import {dashboardDefinitions} from './prepared-analysis-adapter.mjs?v=portal-v2026.12.03.2';
import {ExampleDatasetClient} from './example-dataset-client.mjs?v=76';
import {DashboardDataClient} from './dashboard-data-client.mjs?v=81';
import {createPreparedDashboardClient} from './prepared-dashboard-client.mjs';
import {PreparedDisplayClient} from './prepared-display-client.mjs?v=portal-v2026.12.02.29';

// Preserve the existing public entry exports for host and focused QA consumers.
export {datalakeConnectionHTML,settingsHTML,navigationHTML,dashboardHTML} from './dashboard-view.mjs?v=portal-v2026.12.03.2';
export {downloadSelection} from './dashboard-browser-controller.mjs?v=allocator-matrix3';

// Preserve each analysis definition's source-admission factory at bootstrap.
// CSCI739 uses the shared prepared-pipeline evidence adapter for other sources.
export function definitionClient(definition,source){
  return definition.createClient?definition.createClient(source):new PreparedDisplayClient(source);
}

export function bootstrap(root=globalThis.document?.querySelector('#app'),options={}){
  if(!root)throw new Error('Dashboard mount root is required.');
  const client=options.client??new DashboardDataClient({example:new ExampleDatasetClient()});
  // Quantum and Fairness share the same published prepared-data access; dispatch
  // follows project contracts, never dataset IDs or source filenames.
  const projectClients=options.clients??(options.client?{}:{DSCI602:createPreparedDashboardClient(),GA:createPreparedDashboardClient({purposes:['routing'],additionalSources:[new ExampleDatasetClient()]})});
  const definitions=(options.definitions??dashboardDefinitions()).map(definition=>({...definition,
    createClient:()=>definitionClient(definition,projectClients[definition.projectKey]??client),
    create:async options=>{const adapter=await definition.create(options);if(definition.id==='kernel-response'&&options.handle.metadata.classification==='example')adapter.workspace.kernel.setState('mode','illustrative');return adapter;}}));
  let browser;
  const controller=new DashboardController({client,definitions,onChange:()=>browser?.draw?.()});
  if(options.datasetMode||options.datasetModes){controller.datasetMode={enabled:(options.datasetModes?.DSCI602??options.datasetMode)?.enabled===true,switching:false};controller.datasetModes={DSCI602:controller.datasetMode,GA:{enabled:options.datasetModes?.GA?.enabled===true,switching:false}};}
  browser=new DashboardBrowserController({root,controller,view:new DashboardView(),options});
  return browser.mount();
}
