const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const nonnegative=value=>Number.isSafeInteger(value)&&value>=0;
const positiveValues=value=>Array.isArray(value)&&value.every(item=>Number.isSafeInteger(item)&&item>0)&&new Set(value).size===value.length;
const freeze=value=>{
  if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}
  return value;
};

export function validatePipelineTableFacts(value,entry){
  if(value===undefined)return null;
  const index=entry?.status?.queryIndex,expected=index?.source,source=value?.source;
  const inventory=entry?.status?.inventory_only===true&&entry.modules?.DP===null;
  const sourceValid=object(expected)&&/^[a-f0-9]{64}$/.test(expected.sha256??'')
    &&(inventory?expected.kind==='management-inventory'&&expected.path===`Pipeline_${entry.pipelineId}/INVENTORY.md`
      :text(expected.repository)&&text(expected.commit)&&expected.repository===entry?.modules?.DP?.repository
        &&expected.commit===entry?.modules?.DP?.commit&&expected.path==='PIPELINE.md');
  if(!object(value)||value.schema!=='pipeline-table-facts/v1'||index?.schema!=='crisp-pipeline-filter-index/v1'
    ||!Array.isArray(index.rows)||!sourceValid||!object(source)
    ||!['kind','repository','commit','path','sha256'].every(key=>source[key]===expected[key])){
    throw new Error('Pipeline table facts must match their exact pinned query-index source.');
  }
  if(!nonnegative(value.dataArtifacts)||!positiveValues(value.runs)||!positiveValues(value.frames)
    ||value.dataArtifacts>0&&(!value.runs.length||!value.frames.length)
    ||!text(value.framesBasis)||!text(value.scope)
    ||!['complete','spectrum','fairness','prepared'].every(key=>{
      const metric=value[key];return object(metric)&&nonnegative(metric.yes)&&nonnegative(metric.expected)
        &&metric.yes<=metric.expected&&text(metric.unit);
    })||value.inputRefs!==undefined&&(!Array.isArray(value.inputRefs)||!value.inputRefs.every(object))){
    throw new Error('Pipeline table facts require explicit saved-set counts, units and numeric schedules.');
  }
  return freeze(structuredClone(value));
}
