import {ConfigurationPanel} from './configuration-panel.mjs';
import {AXES,ALL,filterValueLabel,normalizeFilterValue} from './experiment-filter.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export class ExperimentFilterViews {
  constructor(projection){this.projection=projection;}
  get filter(){return this.projection.filter;}
  sourceDetails(){
    const f=this.filter,groups=new Map();
    for(const record of f.records){
      if(f.draft.population!==ALL&&normalizeFilterValue('population',record.population)!==f.draft.population)continue;
      const values=record.dimensions.networkScale;
      if(values===undefined)continue;
      if(!groups.has(record.population))groups.set(record.population,{label:record.label??record.population,values:new Set()});
      for(const value of Array.isArray(values)?values:[values])groups.get(record.population).values.add(value);
    }
    if(!groups.size)return '';
    return `<details class="configuration-summary" data-experiment-source-details><summary>Source details · recorded network size</summary><p>Metadata for the draft Source population; plots change only on Load. Network size describes nodes and routes, not the replay-capacity multiplier. Original descriptions and unknowns are preserved.</p>${[...groups.values()].map(group=>`<p><strong>${esc(group.label)}</strong></p><ul>${[...group.values].map(value=>`<li><strong>${esc(filterValueLabel('networkScale',value))}</strong> — ${esc(value??'Unknown / unrecorded')}</li>`).join('')}</ul>`).join('')}</details>`;
  }
  render(view){
    const f=this.filter,status=this.projection.status(view);
    const fields=AXES.map(axis=>{
      const options=f.options(axis.key),selected=f.draft[axis.key];
      if(!options.some(option=>option.value===selected))options.push({value:selected,label:filterValueLabel(axis.key,selected)+' · unavailable in current draft scope'});
      return {key:axis.key,label:axis.label,attribute:'data-experiment-filter',value:selected,options,note:[axis.note,options.length===1?'No recorded choices in this scope. Broaden Source population or another axis to inspect coverage.':null].filter(Boolean).join(' ')};
    });
    const named=AXES.filter(axis=>f.applied[axis.key]!==ALL).map(axis=>`${axis.label}: ${f.options(axis.key,{selection:f.applied}).find(option=>option.value===f.applied[axis.key])?.label??filterValueLabel(axis.key,f.applied[axis.key])}`);
    return new ConfigurationPanel({id:'shared-experiment-settings',fields,loadAttribute:'data-experiment-load',pending:f.pending,
      summary:'Applied selection for this analysis: '+(named.join(' · ')||'All available conditions; original source populations stay distinct')+'.',
      note:'Each analysis retains its own settings. All analyses use the same filtering implementation and source catalog. All uses this analysis’s established descriptive summary; unsupported measurements remain unavailable.'}).render()+this.sourceDetails()+
      `<div class="configuration-summary"><button type="button" data-experiment-clear>Set all filters to All</button> <span data-experiment-revision="${f.revision}">Applied selection revision ${f.revision}</span></div>`+
      `<p class="configuration-summary" role="status" data-experiment-coverage="${esc(view)}">${status.matched} / ${status.total} source contexts match this analysis.${status.reason?' '+esc(status.reason):''}${view==='kernel'?' Kernel has source readiness only; evaluated experimental measurements are not yet present.':''}</p>`;
  }
  unavailable(view){const status=this.projection.status(view);return `<section class="card" role="status" data-experiment-unavailable="${esc(view)}"><h2>Selected experiment coverage</h2><p>${esc(status.reason)}</p><p>This analysis’s settings are retained. Choose a matching source population or broaden its applied filters to inspect available evidence.</p></section>`;}
}
