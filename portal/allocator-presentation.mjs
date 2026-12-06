// Shared allocator identity colors, preserved from the approved evidence table.
const COLORS=new Map([
  ['Default',['#f0f5ff','#799ce6']],
  ['Dynamic',['#edf8f3','#65aa8f']],
  ['Random',['#fff7e8','#d4ad54']],
  ['ThompsonSampling',['#f5f0ff','#aa90d6']],
  ['__unknown__',['#f7f8fa','#c4cad3']]
]);
export function allocatorPresentation(allocator){
  const [tint,edge]=COLORS.get(allocator)??COLORS.get('__unknown__');
  const label=typeof allocator==='string'&&allocator?allocator:'Unrecorded allocator';
  return {label,displayLabel:label==='ThompsonSampling'?'ThompsonS*':label,tint,edge};
}
