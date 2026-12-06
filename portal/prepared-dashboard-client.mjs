// Generic composition for an already-prepared source. Same protocol for every
// dataset/purpose; callers inject test storage or current authorized API access.
import {PreparedDatasetClient} from './prepared-data-client.mjs';
import {createDatalakeTransport} from './datalake-transport.mjs';
import {PreparedDatasetRepository} from './prepared-dataset-repository.mjs';
import {DashboardDataClient} from './dashboard-data-client.mjs';

export function createPreparedDashboardClient({client,transport,managementAdmission,
  baseURL=globalThis.location?.href,fetchImpl=globalThis.fetch,allowSynthetic=false,purposes=[],additionalSources=[]}={}){
  const source=client??new PreparedDatasetClient({
    transport:transport??createDatalakeTransport({baseURL,fetchImpl}),
    // The API catalog is qualified upstream. This composition does not start
    // CRISP management or repeat pipeline qualification inside dashboard MVC.
    ...(managementAdmission===undefined?{}:{managementAdmission}),
    allowSynthetic,maxValueBytes:16*1024*1024});
  const repository=new PreparedDatasetRepository({client:source});
  const gateway=new DashboardDataClient({sources:[repository,...additionalSources],purposes});
  return gateway;
}
