import {preparePublicPortal} from '../portal-ready.mjs';
await preparePublicPortal('aed05a123abc830af8f1559e884632221959b26c3314b0c085d81dc8e9264c73');

import {bootstrap} from './dashboard-entry.mjs?v=portal-v2026.12.03.2';
import {PreparedDatasetClient} from './prepared-data-client.mjs?v=portal-v2026.12.03.2';
import {createDatalakeTransport} from './datalake-transport.mjs?v=unified-local-dashboard';
import {createPreparedDashboardClient} from './prepared-dashboard-client.mjs';
import {dashboardDefinitions} from './prepared-analysis-adapter.mjs?v=portal-v2026.12.03.2';
import {ExampleDatasetClient} from './example-dataset-client.mjs';
import {PreparedDisplayClient} from './prepared-display-client.mjs?v=portal-v2026.12.02.29';
import {localDashboardRedirect} from './dashboard-view.mjs?v=portal-v2026.12.03.2';
const pageURL=new URL(location.href);
const redirect=localDashboardRedirect(pageURL);
if(redirect)location.replace(redirect);
else {
const purposes=[...new Set(dashboardDefinitions().filter(row=>row.projectKey==='DSCI602').map(row=>row.purpose))];
if(pageURL.origin==='http://127.0.0.1:8791'&&pageURL.searchParams.get('pipelineSource')!=='git'){
 pageURL.searchParams.set('pipelineSource','git');
 history.replaceState(history.state,'',pageURL.href);
}
const gitPipelineSource=pageURL.searchParams.get('pipelineSource')==='git';
const sourceOptions=gitPipelineSource||location.protocol==='https:'?{apiOrigin:location.origin,maxResolvedMetadataBytes:64*1024*1024,maxProjectionBytes:64*1024*1024}:{apiOrigin:'http://127.0.0.1:8783'};
const createClient=(apiPath,requestedPurposes=purposes,additionalSources=[])=>createPreparedDashboardClient({purposes:requestedPurposes,additionalSources,client:new PreparedDatasetClient({transport:createDatalakeTransport({apiPath,...sourceOptions}),allowSynthetic:!gitPipelineSource,maxValueBytes:64*1024*1024})});
const clients={full:createClient('/api/prepared'),test:createClient('/api/test-samples/prepared')};
const quantumClients={full:createClient('/api/prepared',['routing'],gitPipelineSource?[]:[new ExampleDatasetClient()]),test:createClient('/api/test-samples/prepared',['routing'])};
const courseClient=new PreparedDatasetClient({transport:createDatalakeTransport({apiPath:'/api/csci739/prepared',...sourceOptions}),allowSynthetic:false,maxValueBytes:16*1024*1024});
const kernelClients=gitPipelineSource?{CSCI739:createClient('/api/prepared',['routing'],[courseClient])}:{};
const enabled=new URL(location.href).searchParams.get('datasetList')==='test-samples';
const enabledGA=new URL(location.href).searchParams.get('datasetListGA')==='test-samples';
async function toggleTestMode(controller){
 const active=controller.get(),projectKey=active.definition.projectKey,mode=controller.datasetModes?.[projectKey]??controller.datasetMode;
 if(mode.switching)return;
 const projectClients=projectKey==='GA'?quantumClients:clients;
 const nextEnabled=!mode.enabled,nextClient=nextEnabled?projectClients.test:projectClients.full;
 mode.switching=true;controller.notify();
 try{
  const catalog=await nextClient.catalog({purpose:active.definition.purpose});
  const previous=controller.projectSelections.get(projectKey)?.row??active.dataset;
  const parentId=mode.enabled?previous?.preparation?.parent?.datasetId:previous?.datasetId;
  let selected=nextEnabled?catalog.datasets.find(row=>row.preparation?.parent?.datasetId===parentId):catalog.datasets.find(row=>row.datasetId===parentId);
  if(!selected&&previous?.synthetic===true&&!mode.enabled)selected=catalog.datasets.find(row=>row.datasetId===catalog.defaultDatasetId)??catalog.datasets[0];
  if(!selected)throw new Error('No prepared copy of the selected dataset is currently in this list. Original selection retained.');
  mode.enabled=nextEnabled;
  await controller.replaceProjectClient(projectKey,new PreparedDisplayClient(nextClient),{selection:selected});
  const url=new URL(location.href);
  const modeKey=projectKey==='GA'?'datasetListGA':'datasetList';
  if(nextEnabled)url.searchParams.set(modeKey,'test-samples');else url.searchParams.delete(modeKey);
  history.replaceState(null,'',url.pathname+url.search+url.hash);
 }finally{mode.switching=false;controller.notify();}
}
window.fairnessReview83=bootstrap(document.querySelector('#app'),{clients:{...kernelClients,DSCI602:enabled?clients.test:clients.full,GA:enabledGA?quantumClients.test:quantumClients.full},datasetModes:{DSCI602:{enabled},GA:{enabled:enabledGA}},toggleTestMode});
await window.fairnessReview83.ready;
}
