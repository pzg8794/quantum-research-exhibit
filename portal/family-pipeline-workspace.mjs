import {FamilyPipelineClient,FAMILY_KEYS,SPECTRUM_LEVELS,FRAME_RUN_FIELDS} from './family-pipeline-client.mjs';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const entries=value=>Array.isArray(value)?value.map((entry,index)=>[String(index),entry]):object(value)?Object.entries(value):[];
const own=(value,key)=>object(value)&&Object.hasOwn(value,key);
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const metadata=value=>escapeHTML(JSON.stringify(value,null,2));
const routeRoot='#crisp/families';
const fieldLabels=['BaseFrames','StepFrames','EndFrames','Runs'];
const count=value=>Number.isSafeInteger(value)&&value>=0?String(value):'Unknown';

export function normalizeFamilyRoute(route={}){
  if(!object(route))throw new Error('A family route object is required.');
  if(Object.keys(route).some(key=>!['family','variant','key','level','review'].includes(key)))throw new Error('Unknown family route field.');
  const result={};
  if(route.family!==undefined){
    if(!FAMILY_KEYS.includes(route.family))throw new Error('Unknown route family.');
    result.family=route.family;
  }
  if(route.variant!==undefined){
    if(!result.family||![result.family,result.family+'-S'].includes(route.variant))throw new Error('Variant does not belong to this family.');
    result.variant=route.variant;
  }
  if(route.key!==undefined){
    if(!result.variant||typeof route.key!=='string'||!/^[1-9]\d{3,63}$/.test(route.key))throw new Error('A numeric string frame-run key is required.');
    result.key=route.key;
  }
  if(route.level!==undefined){
    if(!result.key||result.variant!==result.family+'-S'||!SPECTRUM_LEVELS.includes(route.level))throw new Error('Invalid Spectrum level route.');
    result.level=route.level;
  }
  if(route.review!==undefined&&route.review!==false){
    if(route.review!==true||!result.family||result.variant)throw new Error('Review belongs directly to a family.');
    result.review=true;
  }
  return result;
}

export function familyPipelineHash(route={}){
  const selected=normalizeFamilyRoute(route);
  return routeRoot+[selected.family,selected.review?'review':selected.variant,selected.key,selected.level].filter(value=>value!==undefined).map(value=>'/'+encodeURIComponent(value)).join('');
}

export function familyPipelineRoute(hash){
  if(typeof hash!=='string'||hash!==routeRoot&&!hash.startsWith(routeRoot+'/'))return null;
  try{
    const segments=hash===routeRoot?[]:hash.slice(routeRoot.length+1).split('/').map(decodeURIComponent);
    if(segments.length>4||segments.some(value=>!value))return null;
    const [family,variant,key,level]=segments;
    if(variant==='review')return segments.length===2?normalizeFamilyRoute({family,review:true}):null;
    return normalizeFamilyRoute(Object.fromEntries(Object.entries({family,variant,key,level}).filter(([,value])=>value!==undefined)));
  }catch{return null;}
}

export function parentFamilyRoute(route){
  const selected=normalizeFamilyRoute(route);
  if(selected.level){delete selected.level;return selected;}
  if(selected.key){delete selected.key;return selected;}
  if(selected.variant){delete selected.variant;return selected;}
  if(selected.review){delete selected.review;return selected;}
  return {};
}

export class FamilyPipelineModel {
  constructor(){this.catalog=null;this.familyDetail=null;this.pipelineDetail=null;this.route={};this.loading=false;this.loaded=false;this.error='';}
  get family(){return this.familyDetail?.record??null;}
  get variant(){return this.family?.variants[this.route.variant]??null;}
  get pipeline(){return this.pipelineDetail?.record??null;}
  get level(){return this.pipeline?.levels?.[this.route.level]??null;}
}

export class FamilyPipelineController {
  constructor({client,model=new FamilyPipelineModel(),onChange=()=>{},onNavigate=null}={}){
    this.client=client??new FamilyPipelineClient();this.model=model;this.onChange=onChange;this.onNavigate=onNavigate;
    this.sequence=0;this.navigationSequence=0;this.disposed=false;
  }
  async load(route={}){
    if(this.disposed)return false;
    this.navigationSequence++;
    const sequence=++this.sequence,current=()=>!this.disposed&&sequence===this.sequence;
    const model=this.model;
    model.loading=true;model.loaded=false;model.error='';model.familyDetail=null;model.pipelineDetail=null;model.route={};
    try{
      const selected=typeof route==='string'?familyPipelineRoute(route):normalizeFamilyRoute(route);
      if(selected===null)throw new Error('Invalid family workspace route.');
      model.route=selected;this.onChange();
      const catalog=await this.client.getFamilies();
      if(!current())return false;
      model.catalog=catalog;
      if(selected.family){
        if(!own(catalog.families,selected.family))throw new Error('Family is not registered in this catalog.');
        const detail=await this.client.getFamily(selected.family);
        if(!current())return false;
        model.familyDetail=detail;
        if(selected.variant&&!own(detail.record.variants,selected.variant))throw new Error('Variant is not registered.');
        if(selected.key){
          if(!own(detail.record.variants[selected.variant].pipelines,selected.key))throw new Error('Frame-run key is not registered in this variant.');
          const pipeline=await this.client.getPipeline(selected.family,selected.variant,selected.key);
          if(!current())return false;
          model.pipelineDetail=pipeline;
          if(selected.level&&!own(pipeline.record.levels,selected.level))throw new Error('Spectrum level is not registered.');
        }
      }
      model.loaded=true;
    }catch(error){
      if(!current())return false;
      model.error=error instanceof Error?error.message:String(error);model.pipelineDetail=null;
    }finally{
      if(current()){model.loading=false;this.onChange();}
    }
    return model.loaded;
  }
  async navigate(route){
    const selected=normalizeFamilyRoute(route),hash=familyPipelineHash(selected);
    if(this.disposed)return false;
    const navigation=++this.navigationSequence;this.sequence++;
    try{
      if(this.onNavigate)await this.onNavigate(selected,{hash});
      else if(globalThis.location)globalThis.location.hash=hash;
      if(this.disposed||navigation!==this.navigationSequence)return false;
      return this.load(selected);
    }catch(error){
      if(!this.disposed&&navigation===this.navigationSequence){this.model.error=error instanceof Error?error.message:String(error);this.model.loading=false;this.onChange();}
      return false;
    }
  }
  refresh(){if(this.disposed)return Promise.resolve(false);this.client.clear();return this.load(this.model.route);}
  dispose(){this.disposed=true;this.sequence++;this.navigationSequence++;}
}

const routeLink=(route,label)=>`<a class="crisp-artifact-name" data-family-route="${escapeHTML(familyPipelineHash(route))}" href="${escapeHTML(familyPipelineHash(route))}">${escapeHTML(label)}</a>`;
const safeURL=value=>{
  if(typeof value!=='string')return null;
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;
  }catch{return null;}
};
const gitURL=reference=>{
  if(!object(reference)||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(reference.repository??'')
    ||!/^[a-f0-9]{40}$/.test(reference.commit??'')||typeof reference.path!=='string'
    ||reference.path.split('/').some(part=>!part||part==='.'||part==='..')||/[\\\u0000-\u001f]/.test(reference.path))return null;
  return `https://github.com/${reference.repository}/blob/${reference.commit}/${reference.path.split('/').map(encodeURIComponent).join('/')}`;
};
const externalLink=(url,label)=>`<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`;
const referenceLinks=(value,inherited={})=>{
  const links=new Map();
  const visit=(node,depth,context)=>{
    if(!object(node)&&!Array.isArray(node)||depth>10)return;
    const reference=object(node)?{...context,...node}:context;
    const pinned=gitURL(reference);
    if(pinned)links.set(pinned,node.label??node.path??'Pinned metadata');
    for(const [key,entry] of Object.entries(node)){
      if(['url','webViewLink','href','webUrl'].includes(key)&&safeURL(entry))links.set(safeURL(entry),node.label??node.filename??key);
      else if(Array.isArray(node)&&safeURL(entry))links.set(safeURL(entry),'Original reference');
      else if(collectionValue(entry))visit(entry,depth+1,{});
    }
  };
  visit(value,0,inherited);
  return [...links].map(([url,label])=>externalLink(url,label)).join(' · ');
};
const collectionValue=value=>Array.isArray(value)||object(value);
const details=(label,value)=>value===undefined?'':`<details class="crisp-stamp-details"><summary>${escapeHTML(label)}</summary><pre>${metadata(value)}</pre></details>`;
const table=(label,headers,rows)=>`<div class="crisp-table-scroll"><table class="crisp-table" aria-label="${escapeHTML(label)}"><thead><tr>${headers.map(header=>`<th scope="col">${escapeHTML(header)}</th>`).join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${headers.length}">No entries listed in this metadata.</td></tr>`}</tbody></table></div>`;
const settingsCells=settings=>FRAME_RUN_FIELDS.map(field=>`<td>${escapeHTML(settings[field])}</td>`).join('');
const itemLabel=(key,value)=>object(value)?value.label??value.filename??value.id??value.key??value.path??key:value??key;

export class FamilyPipelineView {
  referenceTable(label,values,workflow=false,review=false){
    const headers=['Reference',...(review?['Reason']:[]),'Original bindings / metadata'];
    return `<h3>${escapeHTML(label)} (${entries(values).length})</h3>`+table(label,headers,entries(values).map(([key,value])=>{
      const number=object(value)?value.pipelineNumber??value.pipelineId??value.pipeline_id:null;
      const workflowLink=workflow&&/^[1-9]\d{0,8}$/.test(String(number))?`<a href="#crisp/run/${escapeHTML(number)}">Original workflow · ${escapeHTML(number)}</a>`:'';
      const reason=object(value)?value.reason??value.reasons:undefined;
      const reasonCell=review?`<td>${reason===undefined?'Reason not recorded':typeof reason==='string'?escapeHTML(reason):metadata(reason)}</td>`:'';
      return `<tr><td>${escapeHTML(itemLabel(key,value))}</td>${reasonCell}<td>${referenceLinks(value)}${workflowLink?' · '+workflowLink:''}${details('Exact reference',value)}</td></tr>`;
    }));
  }
  breadcrumbs(route){
    const crumbs=[routeLink({},'Families')];
    if(route.family)crumbs.push(routeLink({family:route.family},route.family));
    if(route.review)crumbs.push('<strong>Review</strong>');
    if(route.variant)crumbs.push(routeLink({family:route.family,variant:route.variant},route.variant));
    if(route.key)crumbs.push(routeLink({family:route.family,variant:route.variant,key:route.key},route.key));
    if(route.level)crumbs.push(`<strong>${escapeHTML(route.level)}</strong>`);
    return `<nav class="crisp-breadcrumbs" aria-label="Family folder path">${crumbs.join('<span aria-hidden="true">/</span>')}</nav>`;
  }
  families(model){
    const review=model.catalog.review;
    const reviewURL=review&&gitURL({repository:model.catalog.repository,commit:model.catalog.commit,path:review.path});
    return table('Family folders',['Family folder','Pipelines','Source references','Prepared references','Pinned repository','Metadata'],Object.entries(model.catalog.families).map(([family,reference])=>
      `<tr><td>${routeLink({family},family+'/')}</td><td>${count(reference.summary?.pipelineCount)}</td><td>${count(reference.summary?.sourceCount)}</td><td>${count(reference.summary?.preparedReferenceCount)}</td><td>${escapeHTML(reference.repository)} @ <code>${escapeHTML(reference.commit.slice(0,8))}</code></td><td>${referenceLinks(reference)}${details('Published reference / summary',reference)}</td></tr>`))
      +(reviewURL?`<p class="crisp-hierarchy-reference">${externalLink(reviewURL,'Unassigned family/schedule review · '+count(review.count)+' references')}</p>`:'');
  }
  variants(model){
    const family=model.route.family,review=entries(model.family.review);
    return table('Variant folders',['Variant folder','Workload','Frame-run children'],Object.entries(model.family.variants).map(([variant,entry])=>
      `<tr><td>${routeLink({family,variant},variant+'/')}</td><td>${entry.spectrum?'Spectrum · independent LOW / MEDIUM / HIGH':'Regular'}</td><td>${Object.keys(entry.pipelines).length}</td></tr>`))
      +`<p>${routeLink({family,review:true},'Review · '+review.length+' unresolved entries')}</p>`;
  }
  children(model){
    const {family,variant}=model.route;
    return table('Frame-run folders',['Frame-run key',...fieldLabels,'Source references','Prepared references','Metadata'],Object.entries(model.variant.pipelines).map(([key,reference])=>
      `<tr><td>${routeLink({family,variant,key},key+'/')}</td>${settingsCells(reference.settings)}<td>${count(reference.sourceCount)}</td><td>${count(reference.preparedReferenceCount)}</td><td>${details('Pinned child reference',reference)}</td></tr>`));
  }
  pipeline(model){
    const record=model.pipeline,{family,variant,key,level}=model.route;
    const inherited={repository:model.familyDetail.reference.repository,commit:model.familyDetail.reference.commit};
    const selected=level?record.levels[level]:record;
    const levels=record.levels?table('Spectrum level folders',['Level folder','Scope'],SPECTRUM_LEVELS.map(name=>
      `<tr><td>${routeLink({family,variant,key,level:name},name+'/')}</td><td>Independent full family workload · ${name}</td></tr>`)):'';
    const references=this.referenceTable('Context entries',selected.contexts??{})
      +this.referenceTable('Source references',selected.sources??[])
      +this.referenceTable('Prepared references',selected.preparedReferences??[]);
    return table('Explicit frame-run settings',['Key',...fieldLabels],[`<tr><td><code>${escapeHTML(key)}</code></td>${settingsCells(record.settings)}</tr>`])
      +`<p>${referenceLinks(model.pipelineDetail.reference,inherited)}</p>`+levels
      +(level?`<h3>${escapeHTML(level)} · independent Spectrum scope</h3>${details('Exact level metadata',selected)}${routeLink({family,variant,key},'All child references')}`:'')
      +references+this.referenceTable('Original pipelines / workflow references',record.legacyRecords,true)
      +details('Required settings · coverage / readiness limitations',{
        requiredSettings:record.requiredSettings,
        ...Object.fromEntries(Object.entries(record).filter(([name])=>/coverage|readiness|limitation/i.test(name)))
      })+details('Exact child record · original IDs, hashes and bindings',record);
  }
  scope(model){
    return `<details class="crisp-stamp-details"><summary>Scope &amp; provenance · contexts stay separate · duplicate locations ≠ observations</summary><p>Metadata only. Reorganization does not certify execution, fairness or preparation. Distinct physics, testbeds, versions and captures stay separate; hash-identical copies are locations, not extra observations. Partial captures remain partial.</p><p>Required: all four allocators, all five threats, scales 1 / 1.5 / 2, T and Tb; Spectrum requires the full workload independently at LOW, MEDIUM and HIGH. Whole-family analysis data is a future preparation deliverable.</p>${details('Catalog / legacy provenance',model.catalog?{repository:model.catalog.repository,commit:model.catalog.commit,legacyCatalog:model.catalog.legacyCatalog}:undefined)}${details('Family reference / review context',model.familyDetail?.reference)}</details>`;
  }
  render(model){
    let body='';
    if(model.loaded){
      if(model.route.review)body=this.referenceTable('Unresolved review entries',model.family.review,true,true);
      else if(model.pipeline)body=this.pipeline(model);
      else if(model.route.variant)body=this.children(model);
      else if(model.family)body=this.variants(model);
      else if(model.catalog)body=this.families(model);
    }
    return `<section class="crisp-workspace" data-family-workspace aria-label="Family pipeline browser" aria-busy="${model.loading}"><div class="crisp-browser-head">${this.breadcrumbs(model.route)}<div class="crisp-actions">${Object.keys(model.route).length?routeLink(parentFamilyRoute(model.route),'Up one folder'):''}<a href="#crisp/legacy">Legacy reference</a><a href="#crisp/run">Run Pipelines</a><a href="#crisp/recovery">Loose files &amp; recovery candidates</a><button type="button" data-family-action="refresh"${model.loading?' disabled':''}>Refresh metadata</button></div></div>${model.error?`<p class="crisp-error" role="alert">${escapeHTML(model.error)}</p>`:''}${model.loading?'<p role="status">Loading selected family metadata…</p>':''}${!model.loaded&&!model.loading&&!model.error?'<p>Select a family folder to browse its metadata.</p>':''}${body}${this.scope(model)}</section>`;
  }
}

export class FamilyPipelineWorkspace {
  constructor({client=new FamilyPipelineClient(),model=new FamilyPipelineModel(),view=new FamilyPipelineView(),onChange=()=>{},onNavigate=null}={}){
    this.model=model;this.view=view;this.container=null;this.listener=null;
    this.controller=new FamilyPipelineController({client,model,onChange:()=>onChange(this),onNavigate});
  }
  load(route={}){return this.controller.load(route);}
  render(){return this.view.render(this.model);}
  navigate(route){return this.controller.navigate(route);}
  refresh(){return this.controller.refresh();}
  bind(container){
    this.unbind();
    if(!container||typeof container.addEventListener!=='function')throw new Error('A family workspace event container is required.');
    this.container=container;
    this.listener=event=>{
      if(event.defaultPrevented||event.button!==undefined&&event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const control=event.target?.closest?.('[data-family-route], [data-family-action]');
      if(!control||!container.contains(control)||!control.closest('[data-family-workspace]'))return;
      const hash=control.getAttribute('data-family-route'),route=hash?familyPipelineRoute(hash):null;
      if(route){event.preventDefault();return this.navigate(route);}
      if(control.getAttribute('data-family-action')==='refresh'){event.preventDefault();return this.refresh();}
    };
    container.addEventListener('click',this.listener);
    return this;
  }
  unbind(){
    if(this.container&&this.listener)this.container.removeEventListener('click',this.listener);
    this.container=null;this.listener=null;
  }
  dispose(){this.unbind();this.controller.dispose();}
}
