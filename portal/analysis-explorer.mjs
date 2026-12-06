// DASH-01: presentation only. The AnalysisObject owns selection, metrics and export.
import {EvidenceLabels} from './evidence-labels.mjs';
import {allocatorPresentation} from './allocator-presentation.mjs';
import {preparedFilename} from './record-order.mjs';
import {categoryPresentation,threatLegendHTML} from './category-presentation.mjs';
const escape = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const display = value => value === undefined ? 'Absent' : value === null ? 'Unknown (null)' : value === '' ? 'Empty string' : typeof value === 'object' ? 'Structured field' : String(value);
const own = (object, key) => object != null && Object.hasOwn(object, key) ? object[key] : undefined;
const DEFAULT_COLUMNS = [{key:'id',label:'Record'}, {key:'grain',label:'Observation unit'}];
const cellValue = (row,key) => key === 'id' && !Object.hasOwn(row,'id') ? own(row,'recordId') : own(row,key);
const columnValue=(row,column)=>column.path?column.path.reduce((value,key)=>own(value,key),row):cellValue(row,column.key);
const nameKeys=['filename','originalFilename','original_filename','datasetName','dataset_name','name','label','id','recordId'];
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const allocatorAttributes=row=>{
  const {label,tint,edge}=allocatorPresentation(own(own(row,'dimensions'),'allocator'));
  const threat=categoryPresentation('threat',row.dimensions?.threat??row.threatId??row.threat);
  return `class="evidence-allocator-row" data-evidence-allocator="${escape(label)}" data-evidence-threat="${escape(threat.value??'unknown')}" title="Threat: ${escape(threat.label)} · Allocator: ${escape(label)}" style="--evidence-allocator-tint:${tint};--evidence-allocator-edge:${edge};--evidence-threat-tint:${threat.tint}"`;
};
// Never stringify a source object: an upstream reference may contain protected extras.
const SOURCE_FIELDS = ['id','version','digest','artifactId','artifactRef','sourceArtifactRef','objectId','recordId','pointer','jsonPointer','filename','originalFilename','datedLocation','storageDay','storageVersion','revision','sha256','role','relationship','artifact_id','provider_id','storage_version','content_sha256','original_filename','storage_day'];
const STATUS_TEXT = {
  idle:'Prepared evidence has not been opened for this analysis.',
  loading:'Loading selected prepared evidence…',
  partial:'Partial results · selected evidence is still streaming.',
  complete:'Complete selected evidence.',
  empty:'No prepared records match this selection.',
  error:'This analysis is unavailable. Other analyses remain independent.',
  cancelled:'Selection cancelled · any displayed records are partial.',
  disposed:'Analysis released.'
};
let nextId = 0;

export class AnalysisExplorer {
  constructor({analysis, renderScientific = () => '', columns = DEFAULT_COLUMNS, pageSize = 20, onChange = () => {},referenceContext={}} = {}) {
    if (!analysis || typeof analysis.subscribe !== 'function' || typeof analysis.export !== 'function') throw new TypeError('AnalysisExplorer requires one subscribable, exportable AnalysisObject');
    if (typeof renderScientific !== 'function' || typeof onChange !== 'function') throw new TypeError('Explorer callbacks must be functions');
    if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError('pageSize must be a positive integer');
    if (!Array.isArray(columns) || !columns.length || columns.some(column => !column || typeof column.key !== 'string' || !column.key)) throw new TypeError('Explicit table columns require field keys');
    this.analysis = analysis;
    this.referenceContext=referenceContext;this.referenceLabels=null;this.referenceRevision=null;
    this.renderScientific = renderScientific;
    this.columns = columns.map(({key,label,path}) => {
      if(path!==undefined&&(!Array.isArray(path)||!path.length||path.some(part=>typeof part!=='string'||!part||['__proto__','prototype','constructor'].includes(part))))throw new TypeError('Explicit nested column path is invalid');
      return Object.freeze({key,label:label ?? key,...(path===undefined?{}:{path:Object.freeze([...path])})});
    });
    this.pageSize = pageSize;
    this.onChange = onChange;
    this.id = `analysis-explorer-${++nextId}`;
    this.page = 0;
    this.nameColumn=nameKeys.map(key=>this.columns.find(column=>column.key===key)).find(Boolean)??this.columns[0];
    this.sortKey=this.nameColumn.key;
    this.sortDirection='asc';
    this.inspectedIndex = null;
    this.disposed = false;
    this.current = {status:'idle',rows:[]};
    this.unsubscribe = analysis.subscribe(snapshot => {
      if (this.disposed) return;
      const previous = this.current;
      this.current = snapshot;
      // A new pinned selection must not keep an inspection from its predecessor.
      if (snapshot.status === 'loading' || previous.metadata?.revision !== snapshot.metadata?.revision || previous.settings?.revision !== snapshot.settings?.revision) {
        this.page = 0;
        this.inspectedIndex = null;
        this.referenceLabels=null;this.referenceRevision=null;
      }
      this.page = Math.min(this.page, this.pages - 1);
      if (this.inspectedIndex !== null && this.inspectedIndex >= this.rows.length) this.inspectedIndex = null;
      this.onChange(this);
    });
  }

  get rows() { return Array.isArray(this.current.rows) ? this.current.rows : []; }
  get pages() { return Math.max(1, Math.ceil(this.rows.length / this.pageSize)); }
  get state() { return Object.freeze({page:this.page,inspectedIndex:this.inspectedIndex,status:this.current.status,disposed:this.disposed,sortKey:this.sortKey,sortDirection:this.sortDirection}); }
  get references(){
    const metadata=this.current.metadata??this.referenceContext.metadata??{};
    if(!this.referenceLabels||this.referenceRevision!==metadata.revision){
      this.referenceLabels=new EvidenceLabels({...this.referenceContext,metadata});
      this.referenceRevision=metadata.revision;
    }
    return this.referenceLabels;
  }

  button(action, value, label, disabled = false) {
    return `<button data-analysis-explorer="${escape(this.id)}" data-analysis-action="${escape(action)}"${value === undefined ? '' : ` data-analysis-value="${escape(value)}"`}${disabled ? ' disabled' : ''}>${escape(label)}</button>`;
  }

  renderStatus() {
    const snapshot = this.current, status = snapshot.status ?? 'idle';
    const coverage = snapshot.metadata?.coverage;
    const coverageFields = coverage && typeof coverage === 'object' ? ['status','scope','available','expected','eligible','missing'].filter(key => Object.hasOwn(coverage,key)) : [];
    const coverageHtml = coverageFields.length ? `<div class="workspace-facts">${coverageFields.map(key => `<div><span>Coverage · ${escape(key)}</span><strong>${escape(display(coverage[key]))}</strong></div>`).join('')}</div>` : '<p>Coverage details unavailable.</p>';
    const statusText=STATUS_TEXT[status]??'Evidence status unavailable.';
    const error=status==='error'?`<p role="alert">${escape(snapshot.error?.message??statusText)}</p>`:'';
    return `<section class="card workspace-evidence-status${status === 'error' ? ' workspace-errors' : ''}" data-analysis-status="${escape(status)}">${error}<details data-disclosure="selected-evidence-status-${escape(this.id)}"><summary><span role="status" aria-live="polite">${escape(statusText)}</span></summary><div class="workspace-facts"><div><span>Dataset revision</span><strong>${escape(this.references.label(snapshot.metadata?.revision,{fallback:display(snapshot.metadata?.revision)}))}</strong></div><div><span>Selected records</span><strong>${escape(display(snapshot.selectedCount))}</strong></div><div><span>Scanned records</span><strong>${escape(display(snapshot.scannedCount))}</strong></div></div>${coverageHtml}${this.references.render()}${['loading','partial'].includes(status) ? this.button('cancel',undefined,'Cancel selection') : ''}</details></section>`;
  }

  renderTable() {
    const rows = this.rows, start = this.page * this.pageSize;
    const column=this.columns.find(item=>item.key===this.sortKey)??this.nameColumn;
    const filename=(row,index)=>{
      const value=columnValue(row,this.nameColumn);
      return preparedFilename(row)??(['id','recordId'].includes(this.nameColumn.key)?this.references.entries.get(String(value))?.label??this.references.recordLabel(row,index):this.references.label(value,{fallback:display(value),role:this.nameColumn.label}));
    };
    const sortValue=(row,index)=>column===this.nameColumn?filename(row,index):columnValue(row,column);
    const missing=value=>value===undefined||value===null||value==='';
    const ordered=rows.map((record,index)=>({record,index})).sort((a,b)=>{
      const left=sortValue(a.record,a.index),right=sortValue(b.record,b.index);
      if(missing(left)!==missing(right))return missing(left)?1:-1;
      const comparison=missing(left)?0:typeof left==='number'&&typeof right==='number'?left-right:collator.compare(String(left),String(right));
      return comparison*(this.sortDirection==='desc'?-1:1)||collator.compare(String(filename(a.record,a.index)),String(filename(b.record,b.index)))||a.index-b.index;
    });
    const visible=ordered.slice(start,start + this.pageSize);
    visible.forEach(({record,index})=>this.references.addRecord(record,index));
    const tableCells = row => this.columns.map(column => {const value=columnValue(row,column);return `<td>${escape(this.references.label(value,{fallback:display(value),role:column.label}))}</td>`;}).join('');
    const downloadable = ['partial','complete','empty','cancelled'].includes(this.current.status) && !!this.current.metadata;
    const headers=this.columns.map(item=>`<th aria-sort="${item.key===column.key?(this.sortDirection==='asc'?'ascending':'descending'):'none'}"><button class="evidence-sort" type="button" data-analysis-explorer="${escape(this.id)}" data-analysis-action="sort" data-analysis-value="${escape(item.key)}" aria-label="Sort by ${escape(item===this.nameColumn?'filename / '+item.label:item.label)}">${escape(item.label)} <span aria-hidden="true">${item.key===column.key?(this.sortDirection==='asc'?'↑':'↓'):'↕'}</span></button></th>`).join('');
    const threats=rows.map(row=>row.dimensions?.threat??row.threatId??row.threat).filter(value=>value!=null);
    return `<section class="card evidence-table"><div class="evidence-table-heading"><div><h2>Selected prepared evidence</h2><p>Exact source members remain inspectable. Missing values and recorded zero retain their meaning.</p></div>${threatLegendHTML(threats)}</div><p class="evidence-sort-status">Sort: ${escape(column===this.nameColumn?'Filename / '+column.label:column.label)} · ${this.sortDirection==='asc'?'ascending':'descending'}. Select a column heading to sort.</p><div class="workspace-table-scroll" tabindex="0" role="region" aria-label="Selected prepared records"><table><thead><tr>${headers}<th>Source support</th></tr></thead><tbody>${visible.map(({record:row,index}) => `<tr ${allocatorAttributes(row)}>${tableCells(row)}<td>${this.button('inspect',index,'Source · inspect ›')}</td></tr>`).join('') || `<tr><td colspan="${this.columns.length + 1}">${this.current.status === 'empty' ? 'No selected records.' : 'No buffered records available.'}</td></tr>`}</tbody></table></div><div class="workspace-table-foot"><span>${visible.length ? `${start + 1}–${start + visible.length}` : '0'} of ${rows.length} buffered records${this.current.rowsComplete === false ? ' · buffer is not the full selection' : ''}</span><div>${this.button('page',this.page - 1,'Previous',this.page === 0)}<span>Page ${this.page + 1} / ${this.pages}</span>${this.button('page',this.page + 1,'Next',this.page + 1 >= this.pages)}</div>${this.button('download',undefined,'Download exact selected dataset',!downloadable)}</div></section>`;
  }

  renderInspection() {
    if (this.inspectedIndex === null) return '';
    const row = this.rows[this.inspectedIndex];
    if (!row) return '';
    const sourceRefs = own(row,'sourceRefs');
    const renderRef = (ref,depth = 0) => {
      if (ref === null || typeof ref !== 'object') return `<p>${escape(display(ref))}</p>`;
      const fields = SOURCE_FIELDS.filter(key => Object.hasOwn(ref,key));
      return fields.length ? `<dl>${fields.map(key => `<dt>${escape(key)}</dt><dd>${key === 'artifactRef' && ref[key] && typeof ref[key] === 'object' && depth < 1 ? renderRef(ref[key],depth + 1) : escape(display(ref[key]))}</dd>`).join('')}</dl>` : '<p>Authorized source reference fields unavailable.</p>';
    };
    return `<section class="card" aria-label="Selected record source inspection"><h3>Source support · ${escape(display(cellValue(row,'id')))}</h3>${Array.isArray(sourceRefs) ? sourceRefs.map(ref => renderRef(ref)).join('') || '<p>No source references supplied.</p>' : renderRef(sourceRefs)}${this.button('close-inspection',undefined,'Close source inspection')}</section>`;
  }

  render() {
    if (this.disposed) return '';
    const table=this.renderTable();
    // Scientific renderers are injected trusted code; retain their exact chart markup.
    return `<div class="workspace-explorer" data-analysis-explorer-root="${escape(this.id)}">${this.renderStatus()}${this.renderScientific(this.current,this.state) ?? ''}${table}${this.renderInspection()}</div>`;
  }

  handleAction({action,value,signal} = {}) {
    if (this.disposed) throw new Error('Explorer is disposed');
    if (action === 'download') return this.download({signal});
    if (action === 'cancel') { this.analysis.cancel(); return true; }
    if (action === 'sort') {
      if(!this.columns.some(column=>column.key===value))return false;
      this.sortDirection=this.sortKey===value&&this.sortDirection==='asc'?'desc':'asc';
      this.sortKey=value;this.page=0;
    } else if (action === 'page') {
      const page = Number(value);
      if (!Number.isInteger(page) || page < 0 || page >= this.pages) return false;
      this.page = page;
    } else if (action === 'inspect') {
      const index = Number(value);
      if (!Number.isInteger(index) || index < 0 || index >= this.rows.length) return false;
      this.inspectedIndex = index;
    } else if (action === 'close-inspection') this.inspectedIndex = null;
    else return false;
    this.onChange(this);
    return true;
  }

  download(options = {}) {
    if (this.disposed) throw new Error('Explorer is disposed');
    if (!['partial','complete','empty','cancelled'].includes(this.current.status) || !this.current.metadata) throw new Error('No pinned selection available to export');
    return this.analysis.export(options);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof this.unsubscribe === 'function') this.unsubscribe();
    this.unsubscribe = null;
    this.current = {status:'disposed',rows:[]};
    this.inspectedIndex = null;
    this.renderScientific = () => '';
    this.referenceLabels=null;this.referenceContext={};
    this.onChange = () => {};
  }
}
