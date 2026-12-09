export const escapeProgressHTML=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));

export function workflowProgressHTML(completed,expected,label,percentage=false,execution=false,{inlineHue=true}={}){
  const valid=Number.isSafeInteger(completed)&&Number.isSafeInteger(expected)&&expected>0&&completed>=0&&completed<=expected;
  const fraction=percentage?(valid?`${Math.floor(100*completed/expected)}%`:'—%'):(valid?`${completed} / ${expected}`:expected===null&&Number.isSafeInteger(completed)&&completed>=0?`${completed} / —`:'— / —');
  const accessible=valid?`${completed} / ${expected} · ${Math.floor(100*completed/expected)}%`:fraction;
  const extra=execution&&!percentage&&valid?`<small class="workflow-progress-extra">${Math.floor(100*completed/expected)}%</small>`:'';
  const state=valid?(completed===expected?'complete':completed===0?'pending':'partial'):'placeholder';
  const style=valid&&inlineHue?` style="--workflow-hue:${120*completed/expected}"`:'';
  const escapedLabel=escapeProgressHTML(label);
  return `<span class="workflow-progress workflow-progress-${state}${percentage?' workflow-progress-percent':''}"${style} title="${escapedLabel}${percentage?' evaluated':''}: ${accessible}"><span>${escapeProgressHTML(percentage?label.charAt(0):label)}</span><strong aria-label="${escapedLabel}${percentage?' evaluated':''}: ${accessible}${valid?'':'; not connected yet'}">${fraction}${extra}</strong></span>`;
}
