// Admission of prepared evidence, not raw preparation or scientific computation.
// One instance per analysis. Reuses the published client and existing validator.
import {ReservationFeed} from './fairness-model.mjs';
import {SpectrumFairnessModel} from './spectrum-fairness-model.mjs';
import {verifyPreparedManifest,verifyPreparedProjection} from './prepared-data-client.mjs';

const identity=row=>JSON.stringify([row.datasetId,row.revision,
  ...['id','version','sha256','digest'].map(key=>row.publicationRef?.[key]??null)]);
const cancelled=signal=>{if(signal?.aborted)throw signal.reason??new DOMException('Cancelled','AbortError');};
const reason='A validated prepared pipeline artifact for this measurement family is required; model reward is not request/service access.';
const catalogReason='Current CRISP-managed prepared descriptors with source-bound fairness references are listed; the selected artifact must pass identity, integrity and domain validation before analysis.';

export class FairnessDatasetClient {
  constructor(client){this.client=client;this.admitted=new Map();this.generation=0;}

  async catalog({purpose,includeLegacy=false,signal}={}){
    const generation=++this.generation;
    this.admitted.clear();
    const requested=await this.client.catalog({purpose,includeLegacy,signal});
    cancelled(signal);
    let evidence;
    if(requested.datasets.length&&purpose!=='routing-spectrum'){
      evidence=purpose==='service-access'?requested:await this.client.catalog({purpose:'service-access',includeLegacy,signal});
    }
    const datasets=[],excluded=[],admitted=new Map();
    for(const row of requested.datasets){
      cancelled(signal);
      const artifact=purpose==='routing-spectrum'?row:evidence.datasets.find(candidate=>identity(candidate)===identity(row));
      if(!artifact||!Array.isArray(artifact.pipeline?.fairnessRefs)||!artifact.pipeline.fairnessRefs.length){
        excluded.push({datasetId:row.datasetId,label:row.label,reason:'No same-dataset, same-revision source-bound fairness descriptor is published.'});continue;
      }
      datasets.push(row);admitted.set(JSON.stringify([purpose,row.datasetId,row.revision]),identity(row));
    }
    cancelled(signal);
    if(generation!==this.generation)throw new DOMException('Fairness selection superseded','AbortError');
    this.admitted=admitted;
    return {...requested,datasets,eligibility:{schema:'fairness-artifact-admission/v1',required:true,
      admitted:datasets.length,excluded,qualification:'descriptor-only',selectedArtifactValidation:'required-on-open',reason:catalogReason}};
  }

  async open(purpose,{datasetId,revision,signal}={}){
    const key=JSON.stringify([purpose,datasetId,revision]),proof=this.admitted.get(key),generation=this.generation;
    if(!proof)throw new Error('Dataset not admitted for Fairness: '+reason);
    const handle=await this.client.open(purpose,{datasetId,revision,signal});
    cancelled(signal);
    if(this.admitted.get(key)!==proof||identity(handle.metadata)!==proof)throw new Error('Fairness dataset admission changed; reload its catalog.');
    const reward=purpose==='routing-spectrum';
    const artifact=reward||purpose==='service-access'?handle:await this.client.open('service-access',{datasetId,revision,signal});
    cancelled(signal);
    if(identity(artifact.metadata)!==proof)throw new Error('Fairness publication identity differs.');
    await verifyPreparedManifest(artifact.metadata,{required:true,signal});
    if(reward&&(!artifact.metadata.capabilities?.measurementFamilies?.includes('model-reward-proxy')||!artifact.metadata.pipeline?.fairnessRefs?.length))throw new Error('Prepared reward-proxy capability missing.');
    const projectionKey=artifact.metadata.viewBindings?.[reward?'spectrum':'fairness'];
    if(!projectionKey||!artifact.metadata.projections?.[projectionKey])throw new Error('No declared fairness artifact.');
    const projection=await artifact.projection(projectionKey,{signal});
    await verifyPreparedProjection(projection,projectionKey,artifact.metadata,{signal});
    // ReservationFeed checks the domain/schema, counts, workload identity,
    // source hashes and denominators. A suggestive filename is insufficient.
    if(reward){const model=new SpectrumFairnessModel(projection);if(model.error||!model.reports.length)throw new Error('Prepared reward-proxy artifact invalid.');}
    else {const feed=new ReservationFeed(projection).data;if(!feed.runs.length)throw new Error('Fairness artifact has no recorded runs.');}
    cancelled(signal);
    if(generation!==this.generation||this.admitted.get(key)!==proof)throw new DOMException('Fairness selection superseded','AbortError');
    return handle;
  }
}
