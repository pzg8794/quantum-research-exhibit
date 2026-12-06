// Shared presentation only. Domain models own validation, selections and science.
const esc=value=>String(value??'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dataAttribute=value=>{if(!/^data-[a-z][a-z0-9-]*$/.test(value??''))throw new TypeError('Configuration control requires a data-* attribute');return value;};

export class ConfigurationPanel {
  constructor({id='analysis-settings',fields=[],loadAttribute,pending=false,summary='',note='',loadDisabled=false,title='Configuration / Settings',automatic=false}={}){
    this.id=String(id).replace(/[^a-zA-Z0-9_-]/g,'-');
    this.fields=fields;this.loadAttribute=dataAttribute(loadAttribute);
    this.pending=Boolean(pending);this.summary=summary;this.note=note;this.loadDisabled=loadDisabled;this.title=title;this.automatic=automatic;
  }
  field(field,index){
    const id=`${this.id}-${index}`,note=field.note?`<small class="configuration-note">${esc(field.note)}</small>`:'';
    let content;
    if(field.kind==='choices'){
      const attribute=dataAttribute(field.attribute),values=(field.values??[]).map(String);
      content=`<div class="configuration-choices" role="group" aria-label="${esc(field.label)}">${field.allAttribute?`<button type="button" ${dataAttribute(field.allAttribute)}>All</button>`:''}${(field.options??[]).map(option=>`<button type="button" ${attribute}="${esc(option.value)}" aria-pressed="${values.includes(String(option.value))}" ${field.disabled?'disabled':''}>${esc(option.label)}</button>`).join('')}</div>${note}`;
    }else if(Array.isArray(field.options)){
      const attribute=dataAttribute(field.attribute);
      content=`<select id="${id}" ${attribute}="${esc(field.key)}" ${field.disabled?'disabled':''}>${field.options.map(option=>`<option value="${esc(option.value)}" ${String(field.value)===String(option.value)?'selected':''}>${esc(option.label)}</option>`).join('')}</select>${note}`;
    }else{
      content=`<div class="configuration-fact" aria-label="${esc(field.label)}: ${esc(field.value)}">${esc(field.value)}${note}</div>`;
    }
    return `<div class="configuration-field"><label class="configuration-label" ${Array.isArray(field.options)&&field.kind!=='choices'?`for="${id}"`:''}>${esc(field.label)}</label>${content}</div>`;
  }
  render(){
    const metadata=`${this.summary?`<p class="configuration-summary">${esc(this.summary)}</p>`:''}${this.note?`<p class="configuration-boundary">${esc(this.note)}</p>`:''}`;
    return `<section class="configuration-panel card settings" id="${this.id}" aria-label="${esc(this.title)}"><div class="configuration-header"><div><h2>${esc(this.title)}</h2><p>${this.automatic?`Changes apply automatically · ${this.title==='Configuration / Settings'?'Load comparison':'Apply'} also available`:'Independent axes · apply selections on Load'}</p></div><button type="button" class="primary configuration-load" ${this.loadAttribute} ${this.loadDisabled?'disabled':''}>${this.title==='Configuration / Settings'?'Load comparison':'Apply analysis tools'}</button></div><div class="configuration-grid">${this.fields.map((field,index)=>this.field(field,index)).join('')}</div>${this.automatic&&metadata?`<details data-disclosure="${this.id}-metadata"><summary>Selection details</summary>${metadata}</details>`:metadata}<p class="configuration-status" role="status">${this.pending?(this.automatic?'Selection changed. Applying automatically…':'Selection changed. Load comparison to apply. Changes not loaded.'):'Applied settings shown.'}</p></section>`;
  }
}
