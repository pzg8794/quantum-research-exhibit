export const familyStateTypes=Object.freeze([
  Object.freeze({key:'evaluators',label:'Evaluator'}),
  Object.freeze({key:'experiments',label:'Experiment'}),
  Object.freeze({key:'models',label:'Model'})
]);

const kinds={
  evaluators:new Set(['evaluator']),
  experiments:new Set(['experiment-runner','experiment','runner']),
  models:new Set(['model-state','model_state','model'])
};
const requireType=type=>{
  if(typeof type!=='string'||!Object.hasOwn(kinds,type))throw new Error('Unknown family state type.');
};

export function familyStateRows(metadata,type){
  requireType(type);
  const rows=metadata?.sourceRows??[];
  if(!Array.isArray(rows))throw new Error('Validated family source rows required.');
  return rows.filter(row=>kinds[type].has(row?.sourceKind)
    ||type==='evaluators'&&row?.isEvaluator===true).map(row=>structuredClone(row));
}

export class FamilyStateBrowser{
  constructor(){
    this.pipeline=null;
    this.type=null;
  }
  open(row){
    if(row?.kind!=='family-child'||typeof row.id!=='string'||!row.id.startsWith('family-child:')
      ||row.id.length==='family-child:'.length)throw new Error('Family-child identity required.');
    this.pipeline=structuredClone(row);
    this.type=null;
  }
  select(type){
    if(!this.pipeline)throw new Error('Select a family pipeline first.');
    requireType(type);
    this.type=type;
  }
  back(){
    if(this.type!==null)this.type=null;
    else this.pipeline=null;
  }
  rows(metadata){
    return this.type===null?[]:familyStateRows(metadata,this.type);
  }
  clear(){
    this.pipeline=null;
    this.type=null;
  }
}
