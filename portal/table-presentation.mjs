// View-only category decoration. Never changes Models, records, measures,
// buttons, source hooks, exporters, or existing performance fills.
import {categoryPresentation} from './category-presentation.mjs';

const axes=new Set(['model','allocator','threat','scale','tier','replay']);
const aliases={policy:'model',capacity:'scale',multiplier:'scale',foundation:'tier'};
const headings=new Map([
  ['model','model'],['policy','model'],['allocator','allocator'],
  ['threat','threat'],['threat context','threat'],['scale','scale'],
  ['recorded scale','scale'],['replay multiplier','scale'],['capacity','scale'],
  ['tier','tier'],['foundation','tier'],['replay','replay']
]);
const own=(value,key)=>value!=null&&Object.hasOwn(value,key);
const normalize=value=>String(value??'').trim().replace(/\s+/g,' ').toLowerCase();
const axisFor=value=>{const axis=aliases[value]??value;return axes.has(axis)?axis:null;};
const scalar=value=>value==null||typeof value==='string'||typeof value==='number'&&Number.isFinite(value);
const identityValue=value=>scalar(value)||Array.isArray(value)&&value.every(scalar);
const values=value=>Array.isArray(value)?value:[value];
const actualThreat=value=>value!=null&&String(value).trim()!==''&&
  !/^(?:__all__|__unknown__|unknown|not recorded|all\b.*|overall\b.*)$/i.test(String(value).trim());
const distinct=items=>[...new Set(items)];
const symbols={circle:'●',triangle:'▲',square:'■',diamond:'◆',cross:'✚'};

function categoryValue(target,axis){
  if(own(target,'value'))return identityValue(target.value)?{ok:true,value:target.value}:{ok:false};
  const text=String(target.text??'').trim();
  if(!text||/^structured field$/i.test(text))return {ok:false};
  if(/^(?:unknown(?: \(null\))?|absent|not recorded|—|__unknown__)$/i.test(text))return {ok:true,value:null};
  // Only a declared scale identity is parsed; numeric measurement columns never
  // reach this branch. Lists require exact structured values, not text splitting.
  if(axis==='scale')return /^×?\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)?
    {ok:true,value:Number(text.replace(/^×\s*/,''))}:{ok:false};
  return {ok:true,value:text};
}

/** Pure, testable plan; targets are plain text or explicit scalar/list values.
 * headers: [{text,field?,value?,hasMarkup?,decorated?}]
 * rows: [{decorated?,cells:[{text,field?,value?,hasMarkup?,decorated?,parts?:[]}]}]
 * Mixed headings are ignored unless their plain subfields carry explicit fields.
 */
export function tablePresentationPlan({headers=[],rows=[],existingLegend=false}={}){
  const columns=headers.map(header=>{
    const explicit=axisFor(header.field),named=headings.get(normalize(header.text));
    const matrixThreat=explicit==='threat'&&own(header,'value')&&scalar(header.value)?header.value:
      !explicit&&!named&&categoryPresentation('threat',header.text).known?header.text:null;
    return {axis:explicit??named??null,matrixThreat};
  });
  const identities=[],rowThreats=[],matrixHeaders=[],matrixCells=[],observed=[];
  columns.forEach((column,index)=>{
    if(!actualThreat(column.matrixThreat))return;
    observed.push(column.matrixThreat);
    if(!headers[index].decorated&&!headers[index].hasMarkup)
      matrixHeaders.push({column:index,value:column.matrixThreat});
  });
  rows.forEach((row,rowIndex)=>{
    if(row.decorated||row.cells?.length!==headers.length)return;
    const threats=[];
    row.cells.forEach((cell,column)=>{
      if(actualThreat(columns[column].matrixThreat))matrixCells.push({row:rowIndex,column,value:columns[column].matrixThreat});
      const targets=[{...cell,part:null},...(cell.parts??[]).map((part,index)=>({...part,part:index}))];
      for(const target of targets){
        if(target.decorated||target.hasMarkup)continue;
        const axis=axisFor(target.field)??(target.part===null?columns[column].axis:null);
        if(!axis)continue;
        const parsed=categoryValue(target,axis);if(!parsed.ok)continue;
        // Matrix values are measures, even when the header identifies a threat.
        if(actualThreat(columns[column].matrixThreat)&&target.part===null&&!target.field)continue;
        const value=Array.isArray(parsed.value)?[...parsed.value]:parsed.value;
        identities.push({row:rowIndex,column,part:target.part,axis,value});
        if(axis==='threat')threats.push(...values(value).filter(actualThreat));
      }
    });
    const unique=distinct(threats);
    if(unique.length){rowThreats.push({row:rowIndex,value:unique.length===1?unique[0]:unique});observed.push(...unique);}
  });
  return {identities,rowThreats,matrixHeaders,matrixCells,
    legend:existingLegend?[]:distinct(observed).filter(actualThreat)};
}

function setIdentityStyle(element,identity){
  for(const [key,value] of Object.entries({color:identity.color,tint:identity.tint,
    'row-tint':identity.rowTint,edge:identity.edge,ink:identity.ink}))
    element.style.setProperty('--category-'+key,value);
}
function chip(document,axis,value,roster){
  const identity=categoryPresentation(axis,value,{roster}),span=document.createElement('span');
  span.classList.add('category-identity','category-'+identity.axis);
  span.setAttribute('data-category-axis',identity.axis);
  span.setAttribute('data-category-value',String(value??''));
  span.title=identity.axis+': '+(value==null?'Not recorded':String(value));
  setIdentityStyle(span,identity);
  const icon=document.createElement('span');icon.className='category-icon';icon.setAttribute('aria-hidden','true');icon.textContent=symbols[identity.shape]??symbols.circle;
  const label=document.createElement('span');label.className='category-label';label.textContent=identity.displayLabel;
  span.append(icon,label);return span;
}
function hasCategory(element){
  return element.matches?.('.category-identity,[data-table-category-decorated]')||
    Boolean(element.querySelector?.('.category-identity,[data-table-category-decorated]'));
}
function targetSpec(element){
  const spec={text:element.textContent,field:element.getAttribute('data-field'),
    hasMarkup:element.children.length>0,decorated:hasCategory(element)};
  if(element.hasAttribute('data-identity-value')){
    try{spec.value=JSON.parse(element.getAttribute('data-identity-value'));}
    catch{spec.value={invalid:true};} // malformed structured identities fail closed
  }
  return spec;
}
function existingLegend(table){
  // WorkspaceViews puts its legend immediately before the table scroll wrapper.
  // Do not treat another table's legend elsewhere in a shared card as this one's.
  return table.previousElementSibling?.hasAttribute('data-category-threat-legend')||
    table.parentElement?.previousElementSibling?.hasAttribute('data-category-threat-legend')||
    Boolean(table.parentElement?.querySelector(':scope > [data-category-threat-legend]'));
}

/** Decorate tables already rendered by the View. The root may itself be a table.
 * Returns operation counts, with no data collection or scientific calculations.
 * Call after rendering and before optional visual review. Safe to call repeatedly.
 */
export function annotateTables(root,{modelRoster=[]}={}){
  const counts={tables:0,cells:0,rows:0,matrixCells:0,legends:0};
  if(!root?.querySelectorAll)return counts;
  const tables=[...(root.matches?.('table')?[root]:[]),...root.querySelectorAll('table')];
  for(const table of tables){
    if(table.closest('[data-table-presentation="off"]'))continue;
    const headerRows=[...table.tHead?.rows??[]];
    // Multi-row or spanning schemas require an explicit View implementation.
    if(headerRows.length!==1)continue;
    const headers=[...headerRows[0].cells];
    if(!headers.length||headers.some(cell=>cell.colSpan!==1||cell.rowSpan!==1))continue;
    const bodyRows=[...table.tBodies].flatMap(body=>[...body.rows]);
    const rowTargets=bodyRows.map(row=>[...row.cells].map(cell=>({cell,
      parts:[...cell.querySelectorAll('[data-field]')].filter(part=>part.closest('table')===table)})));
    const spec={headers:headers.map(targetSpec),existingLegend:existingLegend(table),
      rows:bodyRows.map((row,index)=>({decorated:row.hasAttribute('data-category-row')||
        [...row.cells].some(cell=>cell.colSpan!==1||cell.rowSpan!==1),
        cells:rowTargets[index].map(({cell,parts})=>({...targetSpec(cell),parts:parts.map(targetSpec)}))}))};
    const plan=tablePresentationPlan(spec),document=table.ownerDocument;
    const roster=modelRoster.length?modelRoster:distinct(plan.identities.filter(item=>item.axis==='model').flatMap(item=>values(item.value)).filter(value=>value!=null))
      .map(value=>({id:String(value),label:String(value)}));
    let changed=false;
    for(const operation of plan.identities){
      const target=rowTargets[operation.row][operation.column],element=operation.part===null?target.cell:target.parts[operation.part];
      // Defense in depth: never replace a source control, native metric span,
      // model tag, or any other existing element markup.
      if(element.children.length||hasCategory(element)||element.closest('button,a,input,select,textarea'))continue;
      const fragment=document.createDocumentFragment();
      distinct(values(operation.value)).forEach((value,index)=>{if(index)fragment.append(document.createTextNode(' '));fragment.append(chip(document,operation.axis,value,roster));});
      element.replaceChildren(fragment);element.setAttribute('data-table-category-decorated','true');
      counts.cells++;changed=true;
    }
    for(const operation of plan.rowThreats){
      const row=bodyRows[operation.row];if(row.hasAttribute('data-category-row'))continue;
      const identity=categoryPresentation('threat',operation.value);
      row.classList.add('category-row','category-row-threat');row.setAttribute('data-category-row','threat');
      row.setAttribute('data-category-value',JSON.stringify(operation.value));setIdentityStyle(row,identity);
      counts.rows++;changed=true;
    }
    for(const operation of plan.matrixHeaders){
      const element=headers[operation.column];
      if(element.children.length||hasCategory(element))continue;
      element.replaceChildren(chip(document,'threat',operation.value,[]));
      element.setAttribute('data-table-category-decorated','true');counts.cells++;changed=true;
    }
    for(const operation of plan.matrixCells){
      const cell=rowTargets[operation.row][operation.column].cell;
      if(cell.hasAttribute('data-table-threat-column'))continue;
      const identity=categoryPresentation('threat',operation.value);
      cell.setAttribute('data-table-threat-column',String(operation.value));
      // An edge accent supplies column identity without overwriting the metric
      // background/color or replacing a native inspection button inside it.
      cell.style.setProperty('--category-column-color',identity.color);
      if(!cell.style.boxShadow)cell.style.boxShadow=`inset 2px 0 0 ${identity.color}`;
      counts.matrixCells++;changed=true;
    }
    if(plan.legend.length&&!existingLegend(table)){
      const legend=document.createElement('div');legend.className='category-threat-legend';
      legend.setAttribute('data-category-threat-legend','');legend.setAttribute('data-table-presentation-legend','');
      legend.setAttribute('role','group');legend.setAttribute('aria-label','Threat color key');
      const title=document.createElement('strong');title.textContent='Threats';legend.append(title);
      for(const threat of plan.legend)legend.append(chip(document,'threat',threat,[]));
      table.parentNode.insertBefore(legend,table);counts.legends++;changed=true;
    }
    if(changed)counts.tables++;
  }
  return counts;
}
