import {PreparedAnalysisDataset} from './prepared-analysis-dataset.mjs';

export const PROJECT_OBJECT_SCHEMA='quantum-pipeline-project/v1';
export const PROJECT_MODEL_TYPES=Object.freeze({quantum_routing:'QuantumRoutingModel',
  quantum_fairness_routing:'FairnessRoutingModel',quantum_kernel:'KernelModel'});
const text=value=>typeof value==='string'&&value.trim().length>0;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
const commit=value=>typeof value==='string'&&/^[a-f0-9]{40}$/u.test(value);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

function plainJSON(value,ancestors=new Set(),depth=0){
  if(depth>64)throw new TypeError('Project state exceeds its nesting bound.');
  if(value===null||typeof value==='boolean'||typeof value==='string')return;
  if(typeof value==='number'&&Number.isFinite(value))return;
  if(!object(value)&&!Array.isArray(value))throw new TypeError('Project state must be plain JSON data.');
  const array=Array.isArray(value),prototype=Object.getPrototypeOf(value);
  if(ancestors.has(value)||(array?prototype!==Array.prototype:![Object.prototype,null].includes(prototype)))
    throw new TypeError('Project state cannot contain cycles, runtime instances or live resources.');
  ancestors.add(value);
  const keys=Reflect.ownKeys(value);
  for(const key of keys){
    const descriptor=Object.getOwnPropertyDescriptor(value,key);
    if(typeof key!=='string'||!descriptor||!Object.hasOwn(descriptor,'value'))
      throw new TypeError('Project state cannot contain symbols or accessors.');
    if(array&&key==='length')continue;
    if(!descriptor.enumerable||(array&&(!/^(?:0|[1-9][0-9]*)$/u.test(key)||Number(key)>=value.length)))
      throw new TypeError('Project state cannot contain properties omitted by JSON.');
    if(/^(?:credentials?|password|authorization|accessToken|refreshToken)$/iu.test(key))
      throw new TypeError('Credentials cannot enter a project object.');
    plainJSON(descriptor.value,ancestors,depth+1);
  }
  if(array&&keys.length!==value.length+1)throw new TypeError('Project state cannot contain sparse arrays.');
  ancestors.delete(value);
}

export function validateProjectObject(document,{projectId,modelType}={}){
  plainJSON(document);
  const expected=PROJECT_MODEL_TYPES[document?.projectId];
  if(!object(document)||document.schema!==PROJECT_OBJECT_SCHEMA||!expected
    ||document.modelType!==expected||(projectId!==undefined&&document.projectId!==projectId)
    ||(modelType!==undefined&&document.modelType!==modelType)
    ||!Number.isSafeInteger(document.pipelineId)||document.pipelineId<1
    ||!object(document.codeRef)||!text(document.codeRef.repository)||!commit(document.codeRef.commit)
    ||!text(document.codeRef.module)||!object(document.availability)
    ||typeof document.availability.ready!=='boolean'||!text(document.availability.reason)
    ||!object(document.pages)||!object(document.state)||!Array.isArray(document.artifacts))
    throw new TypeError('Versioned project identity, state and artifact contract required.');
  const reference=document.preparedRef;
  if(reference!==null){
    const artifact=reference?.artifact;
    if(!object(reference)||!text(reference.datasetId)||!/^sha256:[a-f0-9]{64}$/u.test(reference.revision)
      ||!object(artifact)||!text(artifact.repository)||!commit(artifact.commit)||!text(artifact.path)
      ||artifact.path.includes('..')||artifact.path.startsWith('/')||!digest(artifact.sha256)
      ||(artifact.decodedSha256!==undefined&&!digest(artifact.decodedSha256)))
      throw new TypeError('An exact immutable prepared-data reference is required.');
  }
  if(document.availability.ready&&reference===null)throw new TypeError('A ready project requires prepared evidence.');
  if(document.artifacts.length>2048||Object.keys(document.pages).length>64)
    throw new TypeError('Project artifact or page limits exceeded.');
  for(const [key,page] of Object.entries(document.pages)){
    if(!text(key)||!object(page)||!text(page.purpose)||typeof page.available!=='boolean')
      throw new TypeError('Named project pages require explicit purpose and availability.');
  }
  return document;
}

export function createProjectObject({projectId,pipelineId,codeRef,preparedRef=null,
  availability,pages={},state={},artifacts=[]}){
  const document={schema:PROJECT_OBJECT_SCHEMA,projectId,pipelineId,
    modelType:PROJECT_MODEL_TYPES[projectId],codeRef,preparedRef,availability,pages,state,artifacts};
  validateProjectObject(document);
  return structuredClone(document);
}

export function assertProjectDataset(document,preparedDataset){
  validateProjectObject(document);
  if(!(preparedDataset instanceof PreparedAnalysisDataset)
    ||document.preparedRef?.datasetId!==preparedDataset.datasetId
    ||document.preparedRef?.revision!==preparedDataset.revision)
    throw new TypeError('Project object and collected prepared dataset do not match.');
  return preparedDataset;
}
