// Presentation only. This registry adds no policy roster or scientific values.
const known = Object.freeze({
  GNeuralUCB: Object.freeze({short:'G',color:'#2865ed',shape:'circle',order:0}),
  EXPNeuralUCB: Object.freeze({short:'EXP',color:'#00a58b',shape:'triangle',order:1}),
  CPursuitNeuralUCB: Object.freeze({short:'CP',color:'#d72891',shape:'square',order:2}),
  iCPursuitNeuralUCB: Object.freeze({short:'iCP',color:'#cf920e',shape:'diamond',order:3}),
});
const colors=Object.freeze(['#2865ed','#00a58b','#d72891','#cf920e','#8257cf','#ad5427']);
const shapes=Object.freeze(['circle','triangle','square','diamond','cross']);

export function policyPresentation(id){
  if(typeof id!=='string'||!id)throw new TypeError('An observed policy identity is required');
  if(Object.hasOwn(known,id))return {name:id,...known[id]};
  // Identity-based fallback stays stable across subsets and source ordering.
  let hash=2166136261;
  for(const character of id)hash=Math.imul(hash^character.codePointAt(0),16777619)>>>0;
  return {name:id,short:id,color:colors[hash%colors.length],shape:shapes[hash%shapes.length],order:4+hash};
}
