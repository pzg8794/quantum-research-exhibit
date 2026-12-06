// Already-collected, verified prepared inputs. This object has no transport,
// source driver or mutable scientific/query state.
const clone=value=>structuredClone(value);
const freeze=value=>{
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const item of Object.values(value))freeze(item);
    Object.freeze(value);
  }
  return value;
};

// A declared endpoint-only Learning view uses the retained endpoint renderer.
// A missing or malformed temporal declaration is never reclassified as endpoints.
export function isEndpointLearningView(metadata){
  const bindings=metadata?.viewBindings??{},kinds=metadata?.capabilities?.kinds;
  return Array.isArray(kinds)&&kinds.includes('endpoint')&&metadata.capabilities.temporal===false
    &&Boolean(bindings.routing&&metadata.projections?.[bindings.routing])
    &&!Object.hasOwn(bindings,'temporal')
    &&(metadata.temporalBindings===undefined||Array.isArray(metadata.temporalBindings)&&metadata.temporalBindings.length===0)
    &&Array.isArray(metadata.experiments)&&metadata.experiments.length>0&&metadata.experiments.every(record=>record.kind==='endpoint');
}

export class PreparedAnalysisDataset {
  constructor({views,metadata,projections}) {
    if(!views&&metadata)views=[{metadata,projections}];
    if(!Array.isArray(views)||!views.length)throw new TypeError('Collected prepared views are required.');
    const first=views[0].metadata;
    if(!first?.datasetId||!first?.revision)throw new TypeError('Prepared dataset identity is required.');
    this.schema='dashboard-prepared-analysis-dataset/v1';
    this.datasetId=first.datasetId;this.revision=first.revision;
    this.views=Object.create(null);
    for(const {metadata,projections,records=metadata.experiments} of views){
      if(metadata.datasetId!==this.datasetId||metadata.revision!==this.revision||metadata.synthetic!==first.synthetic||
        JSON.stringify(metadata.publicationRef??null)!==JSON.stringify(first.publicationRef??null))throw new Error('Prepared views must share one exact dataset publication and revision.');
      if(this.views[metadata.purpose])throw new Error('Duplicate collected prepared purpose.');
      this.views[metadata.purpose]={metadata:clone(metadata),contextIndex:clone(metadata.experiments),records:clone(records),projections:clone(projections)};
    }
    freeze(this);
  }
  getView(purpose){
    const view=Object.hasOwn(this.views,purpose)?this.views[purpose]:null;
    if(!view)throw new Error(`Prepared ${purpose} evidence is unavailable for this dataset.`);
    return view;
  }
  getProjection(purpose,key,{required=true}={}){
    const view=this.getView(purpose),binding=view.metadata.viewBindings?.[key]??key;
    if(Object.hasOwn(view.projections,binding))return view.projections[binding];
    if(required)throw new Error(`Prepared ${key} projection is unavailable for this purpose.`);
    return null;
  }
}

// Collection stays outside the Model. The supplied loader owns transport and
// digest verification; only explicitly declared native inputs are requested.
export async function collectPreparedAnalysisView({metadata,kind,loadProjection}){
  const projections={},bindings=metadata.viewBindings??{};
  const load=async(key,required=true)=>{
    const binding=bindings[key];
    if(!binding){if(required)throw new Error(`Prepared ${key} projection is unavailable for this purpose.`);return;}
    projections[binding]=await loadProjection(binding);
  };
  if(['quantum','overview','explorer'].includes(kind)){
    await load('routing');
    // The routing publication is sufficient for all GA analyses. Retained
    // example/native catalogs may additionally declare their older detail views.
    if(['overview','explorer'].includes(kind)){
      await load('registry',false);
      await load('historical',false);
      await load('feeds',false);
    }
  }else if(['learning','interactions'].includes(kind)){
    if(metadata.family==='quantum-routing'){
      if(bindings.quantumFairness!==undefined&&bindings.quantumFairness!==bindings.fairness)throw new Error('Quantum Fairness aliases must identify the same prepared projection.');
      await load('fairness');return {metadata,projections};
    }
    await load('routing');
    if(Array.isArray(metadata.temporalBindings)){
      for(const item of metadata.temporalBindings)projections[item.projection]=await loadProjection(item.projection);
    }else await load('temporal',kind==='learning'&&!isEndpointLearningView(metadata));
  }else if(['fairness','service'].includes(kind)){
    if(metadata.family==='quantum-routing'&&bindings.quantumFairness!==undefined&&bindings.quantumFairness!==bindings.fairness)throw new Error('Quantum Fairness aliases must identify the same prepared projection.');
    await load('fairness');
    if(metadata.family!=='quantum-routing'){
      await load('legacy',false);
      if(kind==='service')await load('slots',false);
    }
  }else if(kind==='spectrum')await load('spectrum');
  else throw new Error('Unsupported prepared analysis kind.');
  return {metadata,projections};
}
