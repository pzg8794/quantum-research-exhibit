const escapeHTML=value=>String(value??'—').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const plainObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exactKeys=(value,keys)=>plainObject(value)&&Object.keys(value).sort().join('|')===[...keys].sort().join('|');
const textValid=(value,limit,empty=false)=>typeof value==='string'&&(empty||value.length>0)&&Array.from(value).length<=limit&&!/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value);

export function validateStagePresentation(presentation){
  if(!exactKeys(presentation,['schema','sections'])||presentation.schema!=='workflow-stage-presentation/v1'||!Array.isArray(presentation.sections)||presentation.sections.length>64)throw new Error('Invalid workflow component summary.');
  let totalRows=0;
  for(const section of presentation.sections){
    if(!exactKeys(section,['title','description','columns','rows'])||!textValid(section.title,512)||!textValid(section.description,8192,true)||!Array.isArray(section.columns)||section.columns.length<1||section.columns.length>10||!section.columns.every(column=>textValid(column,512))||!Array.isArray(section.rows))throw new Error('Invalid workflow component summary section.');
    totalRows+=section.rows.length;
    if(totalRows>6000||!section.rows.every(row=>Array.isArray(row)&&row.length===section.columns.length&&row.every(cell=>cell===null||typeof cell==='boolean'||typeof cell==='number'&&Number.isFinite(cell)&&Math.abs(cell)<=Number.MAX_SAFE_INTEGER||textValid(cell,8192,true))))throw new Error('Invalid workflow component summary rows.');
  }
  return presentation;
}

const sectionTableHTML=section=>`<p>${escapeHTML(section.description)}</p><div class="workflow-list-scroll"><table class="crisp-table workflow-component-table" aria-label="${escapeHTML(section.title)}"><thead><tr>${section.columns.map(column=>`<th scope="col">${escapeHTML(column)}</th>`).join('')}</tr></thead><tbody>${section.rows.map(row=>`<tr>${row.map(cell=>`<td>${escapeHTML(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

const captureIdentity=title=>{
  const match=/^(.+?) · (Tb|T) · scale (\d+(?:\.\d+)?)$/.exec(title);
  const scale=match?Number(match[3]):NaN;
  return match&&Number.isFinite(scale)&&scale>0?{allocator:match[1],mode:match[2],scale}:null;
};

export function stageSectionGroups(sections,{stage=null,contextPresentation=null}={}){
  const allocators=new Map(),other=[],targets=new Map(),configured=new Set();
  const context=stage==='allocators'&&contextPresentation!=null?new Map(stageSectionGroups(validateStagePresentation(contextPresentation).sections).groups.map(group=>[group.allocator,group])):new Map();
  const allocatorGroup=allocator=>{
    if(!allocators.has(allocator))allocators.set(allocator,{sections:[],modes:new Map()});
    return allocators.get(allocator);
  };
  const scaleGroup=({allocator,mode,scale})=>{
    const group=allocatorGroup(allocator);
    if(!group.modes.has(mode))group.modes.set(mode,new Map());
    const scales=group.modes.get(mode);
    if(!scales.has(scale))scales.set(scale,{scale,sections:[]});
    return scales.get(scale);
  };
  for(const section of sections){
    const identity=captureIdentity(section.title);
    if(identity){
      const target=scaleGroup(identity);
      target.sections.push(section);
      targets.set(section.title,targets.has(section.title)?null:target);
      continue;
    }
    if(context.size&&section.columns.length===4&&section.columns.every((column,index)=>column===['Allocator','Configuration scope','Models','Result count'][index])){
      const rowsByAllocator=new Map(),unmatched=[];
      for(const row of section.rows){
        if(!context.has(row[0])){unmatched.push(row);continue;}
        if(!rowsByAllocator.has(row[0]))rowsByAllocator.set(row[0],[]);
        rowsByAllocator.get(row[0]).push(row);
      }
      for(const [allocator,rows] of rowsByAllocator){
        allocatorGroup(allocator).sections.push({...section,title:`${section.title} — full scope`,rows});
        if(configured.has(allocator))continue;
        configured.add(allocator);
        for(const mode of context.get(allocator).modes)for(const scale of mode.scales)scaleGroup({allocator,mode:mode.mode,scale:scale.scale}).sections.push({title:'Configuration reference',description:'Configuration reference only; full-scope summaries above are not per-configuration counts.',columns:['Allocator','Replay','Scale'],rows:[[allocator,mode.mode,scale.scale]]});
      }
      if(unmatched.length||!section.rows.length)other.push(unmatched.length?{...section,rows:unmatched}:section);
    }else other.push(section);
  }
  const general=[];
  for(const section of other){
    if(stage!=='evaluators'||section.title!=='Saved fairness summaries'||section.columns[0]!=='Capture'||!section.rows.length){general.push(section);continue;}
    const matched=new Map(),unmatched=[];
    for(const row of section.rows){
      const target=targets.get(row[0]);
      if(!target){unmatched.push(row);continue;}
      if(!matched.has(target))matched.set(target,[]);
      matched.get(target).push(row);
    }
    for(const [target,rows] of matched)target.sections.push({...section,rows});
    if(unmatched.length)general.push({...section,rows:unmatched});
  }
  const groups=[...allocators].sort(([first],[second])=>first.localeCompare(second,'en',{numeric:true})).map(([allocator,group])=>({allocator,sections:group.sections,modes:['T','Tb'].filter(mode=>group.modes.has(mode)).map(mode=>({mode,scales:[...group.modes.get(mode)].sort(([first],[second])=>first-second).map(([,scale])=>scale)}))}));
  return {groups,other:general};
}

export const experimentSectionGroups=stageSectionGroups;

const groupedSectionHTML=section=>`<section><h4>${escapeHTML(section.title)}</h4>${sectionTableHTML(section)}</section>`;
const hierarchyHTML=(groups,label)=>`<div class="workflow-experiment-tree" aria-label="${escapeHTML(label)} by allocator, replay mode and scale">${groups.map(group=>`<details class="workflow-experiment-allocator" open><summary>${escapeHTML(group.allocator)}</summary>${group.sections.map(groupedSectionHTML).join('')}<div class="workflow-experiment-children">${group.modes.map(mode=>`<details class="workflow-experiment-replay"><summary>${escapeHTML(mode.mode)}</summary><div class="workflow-experiment-children">${mode.scales.map(scale=>`<details class="workflow-experiment-scale"><summary>Scale ${escapeHTML(scale.scale)}</summary>${scale.sections.map(groupedSectionHTML).join('')}</details>`).join('')}</div></details>`).join('')}</div></details>`).join('')}</div>`;

export function stagePresentationHTML(presentation,{stage=null,contextPresentation=null}={}){
  if(presentation==null)return '<p>Component summaries have not been published for this workflow version.</p>';
  validateStagePresentation(presentation);
  const flatSectionHTML=section=>presentation.sections.length===1?`<section><h4>${escapeHTML(section.title)}</h4>${sectionTableHTML(section)}</section>`:`<details><summary>${escapeHTML(section.title)}</summary>${sectionTableHTML(section)}</details>`;
  const labels={allocators:'Allocators',experiments:'Experiments',models:'Models',evaluators:'Evaluators'};
  if(!Object.hasOwn(labels,stage))return presentation.sections.map(flatSectionHTML).join('');
  const {groups,other}=stageSectionGroups(presentation.sections,{stage,contextPresentation});
  if(!groups.length)return presentation.sections.map(flatSectionHTML).join('');
  return `${hierarchyHTML(groups,labels[stage])}${other.map(flatSectionHTML).join('')}`;
}
