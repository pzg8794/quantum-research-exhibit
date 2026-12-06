// CONNECT-81 composition only. Reads existing prepared API; no preparation or writes.
import {PreparedDatasetClient} from './prepared-data-client.mjs';
import {createDatalakeTransport} from './datalake-transport.mjs';
import {CrispPreparedAdmission} from './crisp-prepared-admission.mjs';
import {CrispClient} from './crisp-workspace.mjs';
import {FairnessDatasetClient} from './fairness-dataset-client.mjs';

// Owner-selected lightest current prepared target. Identity is configuration;
// all current revision/publication/coverage pins still come from the live API.
export const LIGHTEST_FAIRNESS_DATASET_ID='P130_paper8-1run-Tb-4c9d4c784323:saved-ready-set:4c9d4c7843237fbc83f5cce0bf22464ea83d827ae2b5243caf59b17a8cc1c327';

export function createFairnessPreparedClient({baseURL=globalThis.location?.href,
  fetchImpl=globalThis.fetch,managementAdmission,pipelineNumbers=['130']}={}){
  const admission=managementAdmission??new CrispPreparedAdmission({client:new CrispClient({fetch:fetchImpl}),pipelineNumbers});
  const prepared=new PreparedDatasetClient({transport:createDatalakeTransport({baseURL,fetchImpl}),
    // Current metadata catalog is 5.6 MiB. Align the client's supported bound
    // with the existing transport's 16 MiB metadata limit; records stay bounded
    // by their unchanged transport limits and all admission checks remain active.
    maxValueBytes:16*1024*1024,managementAdmission:admission});
  // Admission state and cancellation/generation belong to one analysis instance.
  return new FairnessDatasetClient(prepared);
}
