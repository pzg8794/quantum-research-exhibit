import {GitPipelineCrispClient} from './git-pipeline-crisp-client.mjs';

const indexPath='docs/evaluator-recovery/ui/INDEX.md';
const pathPattern=/^docs\/evaluator-recovery\/ui\/[A-Z0-9_-]+\.md$/;
const esc=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const count=value=>Number.isSafeInteger(value)&&value>=0;
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const digest=async bytes=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),value=>value.toString(16).padStart(2,'0')).join('');
const originalLink=(url,id)=>{try{const value=new URL(url);return value.protocol==='https:'&&value.hostname==='drive.google.com'&&value.pathname===`/file/d/${id}/view`&&!value.username&&!value.password?value.href:null;}catch{return null;}};

export function recoverySettingsSections(files,mode='configuration'){
  const sections=new Map(),collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  const fields={configuration:['mode','scale','allocator','targetIdentifier','scope'],allocator:['allocator'],mode:['mode'],scale:['scale'],horizon:['targetIdentifier']};
  for(const row of files){
    const settings=row.settings??{},keys=fields[mode]??fields.configuration;
    const label=keys.map(key=>`${({mode:'Replay',scale:'Scale',allocator:'Allocator',targetIdentifier:'Target / frames',scope:'Environment / threat'})[key]}: ${settings[key]??'Not recorded'}`).join(' · ');
    if(!sections.has(label))sections.set(label,[]);sections.get(label).push(row);
  }
  return [...sections].sort(([first],[second])=>collator.compare(first,second)).map(([label,rows])=>({label,files:rows}));
}

const recoveryFileRows=(files,mode)=>recoverySettingsSections(files,mode).map(section=>`<tr class="crisp-recovery-setting-group"><th colspan="4">${esc(section.label)} <small>(${section.files.length} source references on this page)</small></th></tr>`+section.files.map(row=>`<tr><td><strong>${esc(row.settingsLabel??section.label)}</strong><a href="${esc(originalLink(row.url,row.id))}" target="_blank" rel="noopener noreferrer">${esc(row.name)}</a><small>${esc(row.role)}</small><details><summary>Full settings label / original source</summary><code>${esc(row.fullSettingsLabel??JSON.stringify(row.settings??{}))}</code><p>${esc(row.settings?.basis??'Metadata declaration')}</p><code>${esc(row.id)}</code><p>${esc(row.path)}</p><code>${esc(row.sha256??row.md5??'No provider checksum recorded')}</code></details></td><td>${esc(row.format)}<small>${esc(row.drive)}</small></td><td>${esc(row.recommendation)}<small>${esc(row.evidence)}</small></td><td><details><summary>Placement reasoning</summary><p>${esc(row.reason)}</p></details></td></tr>`).join('')).join('');

export class CrispRecoveryModel {
  constructor({client=new GitPipelineCrispClient()}={}){this.client=client;this.pending=null;this.snapshot=null;this.pages=new Map();}
  async read(catalog,path,expected){
    if(!pathPattern.test(path))throw new Error('Recovery metadata path is invalid.');
    const response=await this.client.get('inspect',{pipelineId:String(catalog.defaultPipeline),entity:'CATALOG',path});
    if(response.repository!==catalog.repository||response.commit!==catalog.commit||response.path!==path||typeof response.text!=='string'||!count(response.bytes)||response.bytes>1400000)throw new Error('Recovery metadata revision changed. Refresh this section.');
    const bytes=new TextEncoder().encode(response.text);
    if(bytes.length!==response.bytes||await digest(bytes)!==response.sha256||expected&&(expected.sha256!==response.sha256||expected.bytes!==response.bytes))throw new Error('Recovery metadata identity does not match its published reference.');
    const match=response.text.match(/^<!-- CRISP-RECOVERY-RECORD -->\n```json\n([\s\S]*?)\n```\n$/);
    if(!match)throw new Error('Recovery metadata record is invalid.');
    return JSON.parse(match[1]);
  }
  async open(refresh=false){
    if(refresh){this.pending=null;this.snapshot=null;this.pages.clear();}
    if(!this.pending){
      const pending=(async()=>{
        const catalog=await this.client.catalog(refresh),index=await this.read(catalog,indexPath);
        if(index.schema!=='crisp-recovery-index/v1'||!Array.isArray(index.groups)||index.groups.length>1000||!index.totals||!['candidates','aliases','runners'].every(kind=>count(index.totals[kind])))throw new Error('Recovery group index is invalid.');
        const ids=new Set(),totals={candidates:0,aliases:0,runners:0};
        for(const group of index.groups){
          if(!/^group-[a-f0-9]{16}$/.test(group.id)||ids.has(group.id)||!Object.hasOwn(totals,group.kind)||!count(group.count)||!['label','destination','searchText','basis','reason'].every(key=>typeof group[key]==='string')||!Array.isArray(group.formats)||!group.sharedSettings||!group.varyingAxes||!Array.isArray(group.checksBeforeCombining)||!Array.isArray(group.pages)||!group.pages.length||group.pages.some(page=>!pathPattern.test(page.path)||!/^[a-f0-9]{64}$/.test(page.sha256)||!count(page.bytes)||!count(page.count)||page.count>100)||group.pages.reduce((total,page)=>total+page.count,0)!==group.count||!Array.isArray(group.targets)||group.targets.some(value=>!Number.isSafeInteger(value)||value<=0))throw new Error('Recovery group references are inconsistent.');
          ids.add(group.id);totals[group.kind]+=group.count;
        }
        if(Object.keys(totals).some(kind=>totals[kind]!==index.totals[kind]))throw new Error('Recovery totals do not match their member groups.');
        const snapshot=freeze({catalog:structuredClone(catalog),index});if(this.pending===pending)this.snapshot=snapshot;return snapshot;
      })().catch(error=>{if(this.pending===pending)this.pending=null;throw error;});
      this.pending=pending;
    }
    return this.pending;
  }
  async page(groupId,position=0){
    const snapshot=await this.open(),group=snapshot.index.groups.find(value=>value.id===groupId);
    if(!group||!Number.isSafeInteger(position)||position<0||position>=group.pages.length)throw new Error('Select a published recovery group page.');
    const descriptor=group.pages[position],key=snapshot.catalog.commit+':'+descriptor.path;
    if(!this.pages.has(key)){
      const pending=this.read(snapshot.catalog,descriptor.path,descriptor).then(page=>{
        if(page.schema!=='crisp-recovery-page/v1'||page.groupId!==group.id||page.offset!==position*100||page.total!==group.count||!Array.isArray(page.files)||page.files.length!==descriptor.count||new Set(page.files.map(row=>row.id)).size!==page.files.length||page.files.some(row=>typeof row.id!=='string'||!row.id||typeof row.name!=='string'||!originalLink(row.url,row.id)||row.kind!==group.kind||!Array.isArray(row.targets)||row.targets.some(value=>!Number.isSafeInteger(value)||value<=0)))throw new Error('Recovery page does not match its source group.');
        return freeze(page);
      }).catch(error=>{if(this.pages.get(key)===pending)this.pages.delete(key);throw error;});
      if(this.pages.size>=64)this.pages.delete(this.pages.keys().next().value);
      this.pages.set(key,pending);
    }
    return this.pages.get(key);
  }
}

export class CrispRecoveryWorkspace {
  constructor({model=new CrispRecoveryModel(),onChange=()=>{}}={}){
    this.model=model;this.onChange=onChange;this.status='idle';this.index=null;this.kind='candidates';this.format='all';this.query='';this.draft='';this.groupPage=0;this.selected=null;this.memberPage=0;this.members=null;this.memberStatus='idle';this.error='';this.generation=0;
    this.fileGrouping='configuration';
  }
  groups(){return (this.index?.groups??[]).filter(group=>(this.kind==='all'||group.kind===this.kind)&&(this.format==='all'||group.formats.includes(this.format))&&(!this.query||group.searchText.includes(this.query.toLowerCase())));}
  notify(){this.onChange();}
  async open(refresh=false){
    const generation=++this.generation;this.status='loading';this.error='';this.notify();
    try{
      const {index}=await this.model.open(refresh);if(generation!==this.generation)return;
      this.index=index;this.status='ready';this.selected=null;this.members=null;this.groupPage=0;this.notify();
      const first=this.groups()[0];if(first)await this.select(first.id);
    }catch(error){if(generation===this.generation){this.status='error';this.error=error.message;this.notify();}}
  }
  async select(identity,position=0){
    const group=this.index?.groups.find(value=>value.id===identity);if(!group)return;
    if(!Number.isSafeInteger(position)||position<0||position>=group.pages.length)return;
    const groupIndex=this.groups().findIndex(value=>value.id===identity);if(groupIndex>=0)this.groupPage=Math.floor(groupIndex/20);
    const generation=++this.generation;this.selected=group;this.memberPage=position;this.members=null;this.memberStatus='loading';this.error='';this.notify();
    try{const page=await this.model.page(identity,position);if(generation!==this.generation)return;this.members=page;this.memberStatus='ready';this.notify();}
    catch(error){if(generation===this.generation){this.memberStatus='error';this.error=error.message;this.notify();}}
  }
  change(target){
    const field=target?.dataset?.recoveryField;
    if(field==='query'){this.draft=String(target.value).slice(0,200);return true;}
    if(field==='group'){if(this.groups().some(group=>group.id===target.value))void this.select(target.value);return true;}
    if(field==='fileGrouping'){this.fileGrouping=target.value;this.notify();return true;}
    if(['kind','format'].includes(field)){this[field]=target.value;this.apply();return true;}
    return false;
  }
  apply(){
    this.query=this.draft.trim();this.groupPage=0;
    const groups=this.groups();if(!groups.some(group=>group.id===this.selected?.id)){this.generation++;this.selected=null;this.members=null;this.memberStatus='idle';if(groups.length){void this.select(groups[0].id);return;}}
    this.notify();
  }
  click(target){
    const action=target?.dataset?.recoveryAction;
    if(action==='refresh'){void this.open(true);return true;}
    if(action==='apply'){this.apply();return true;}
    if(action==='group'){void this.select(target.dataset.group);return true;}
    if(action==='group-prev'||action==='group-next'){const groups=this.groups();this.groupPage+=action==='group-prev'?-1:1;this.groupPage=Math.max(0,Math.min(this.groupPage,Math.max(0,Math.ceil(groups.length/20)-1)));const first=groups[this.groupPage*20];if(first&&!groups.slice(this.groupPage*20,this.groupPage*20+20).some(group=>group.id===this.selected?.id)){void this.select(first.id);return true;}this.notify();return true;}
    if(action==='selected-prev'||action==='selected-next'){const groups=this.groups(),position=groups.findIndex(group=>group.id===this.selected?.id)+(action==='selected-prev'?-1:1);if(position>=0&&position<groups.length)void this.select(groups[position].id);return true;}
    if(action==='member-prev'||action==='member-next'){if(this.selected)void this.select(this.selected.id,this.memberPage+(action==='member-prev'?-1:1));return true;}
    if(action==='retry'){if(this.selected)void this.select(this.selected.id,this.memberPage);else void this.open(true);return true;}
    return false;
  }
  render(){
    const heading='<h2>Loose files &amp; recovery candidates</h2><p>CRISP subsection. Review settings-based groups and display labels; original filenames, files and assignments remain unchanged.</p>';
    if(this.status==='idle'||this.status==='loading')return `<section class="crisp-recovery">${heading}<p role="status">Reading the small Git recovery index—not evaluator or prepared datasets…</p></section>`;
    if(this.status==='error')return `<section class="crisp-recovery">${heading}<p role="alert">${esc(this.error)}</p><button data-recovery-action="refresh">Retry recovery index</button></section>`;
    const totals=this.index.totals,groups=this.groups(),shown=groups.slice(this.groupPage*20,this.groupPage*20+20);
    const options=(values,current)=>values.map(([value,label])=>`<option value="${value}"${value===current?' selected':''}>${esc(label)}</option>`).join('');
    const groupRows=shown.map(group=>`<tr><td><button data-recovery-action="group" data-group="${group.id}"${group.id===this.selected?.id?' aria-pressed="true"':''}>${esc(group.label)}</button></td><td>${esc(group.destination)}</td><td>${group.count} file references</td><td>${esc(group.formats.join(', '))}</td><td>${esc(group.kind==='aliases'?'Checksum copies—not new observations':group.kind==='runners'?'Runner composition candidates':'Proposed combination—settings review required')}</td></tr>`).join('');
    const group=this.selected;
    const groupIndex=groups.findIndex(value=>value.id===group?.id);
    const groupNavigation=group?`<div class="crisp-recovery-filters"><label>Select recovery group<select data-recovery-field="group">${options(groups.map(value=>[value.id,`${value.label} — ${value.count} files`]),group.id)}</select></label><button data-recovery-action="selected-prev"${groupIndex<=0?' disabled':''}>Previous recovery group</button><button data-recovery-action="selected-next"${groupIndex<0||groupIndex+1>=groups.length?' disabled':''}>Next recovery group</button></div><p><strong>Recovery group ${groupIndex+1} of ${groups.length} · ${group.count} files in this group.</strong> The file-page count below applies only to this group, not the whole inventory.</p>`:'';
    const fileStart=this.members?.offset??this.memberPage*100,fileCount=this.members?.files.length??0;
    const fileNavigation=group?`<div class="crisp-actions"><button data-recovery-action="member-prev"${this.memberPage===0||this.memberStatus==='loading'?' disabled':''}>Previous files</button><span>File page ${this.memberPage+1} / ${group.pages.length} · ${this.memberStatus==='ready'?`Showing files ${fileCount?fileStart+1:0}–${fileStart+fileCount} of ${group.count} in this group`:`${group.count} files in this group`}</span><button data-recovery-action="member-next"${this.memberPage+1>=group.pages.length||this.memberStatus==='loading'?' disabled':''}>Next files</button></div>`:'';
    const shared=group?Object.entries(group.sharedSettings).map(([key,value])=>`<tr><th>${esc(key)}</th><td>${esc(value??'Not recorded')}</td></tr>`).join(''):'';
    const axes=group?Object.entries(group.varyingAxes).map(([key,values])=>`${esc(key)}: ${esc(values.join(', '))}`).join(' · '):'';
    const files=recoveryFileRows(this.members?.files??[],this.fileGrouping);
    const arrangement=`<label>Arrange this file page by <select data-recovery-field="fileGrouping">${options([['configuration','Replay → scale → allocator → target'],['allocator','Allocator'],['mode','Replay mode T / Tb'],['scale','Scale'],['horizon','Target / frame identifier']],this.fileGrouping)}</select></label><p>Settings labels are for organization, not raw-file renaming. Filename declarations remain distinct from verified stored settings.</p>`;
    return `<section class="crisp-recovery">${heading}<div class="crisp-toolbar"><strong>${totals.candidates} placement-review files · ${totals.aliases} checksum copies · ${totals.runners} runner components</strong><button data-recovery-action="refresh">Refresh recovery references</button></div><p>Suggested groups use the displayed declared settings and source context. They are not verified merges or completed pipelines. Copies and continuation snapshots are not extra runs.</p><div class="crisp-recovery-filters"><label>Reference type<select data-recovery-field="kind">${options([['candidates','Needs placement'],['aliases','Checksum copies'],['runners','ExperimentRunner components'],['all','All reference types']],this.kind)}</select></label><label>Groups containing format<select data-recovery-field="format">${options([['all','All formats'],['PKL','.pkl'],['JSON','.json'],['BKP','.bkp']],this.format)}</select></label><label>Find groups by settings / date / pipeline<input data-recovery-field="query" value="${esc(this.draft)}" placeholder="For example: Paper12, 4000, Pipeline 110"></label><button data-recovery-action="apply">Filter groups</button></div><h2>Suggested pipelines / recovery groups</h2><p>${groups.length} matching groups · ${groups.reduce((total,row)=>total+row.count,0)} file references. Only a selected page is loaded.</p><div class="crisp-recovery-table"><table><thead><tr><th>Shared context / declared plan</th><th>Recommended destination</th><th>Files</th><th>Formats</th><th>Evidence level</th></tr></thead><tbody>${groupRows||'<tr><td colspan="5">No groups match these filters.</td></tr>'}</tbody></table></div><div class="crisp-actions"><button data-recovery-action="group-prev"${this.groupPage===0?' disabled':''}>Previous groups</button><span>Group page ${this.groupPage+1} / ${Math.max(1,Math.ceil(groups.length/20))}</span><button data-recovery-action="group-next"${(this.groupPage+1)*20>=groups.length?' disabled':''}>Next groups</button></div>${group?`<section class="crisp-recovery-detail"><h2>${esc(group.destination)}</h2><p><strong>${esc(group.label)}</strong> · ${group.count} source references</p><p>${esc(group.reason)}</p><details><summary>Matching settings, comparison axes and checks before combining</summary><p>${esc(group.basis)}</p><table><tbody>${shared}</tbody></table><p>Recorded comparison axes: ${axes}</p><p>Still check stored contents for: ${esc(group.checksBeforeCombining.join('; '))}. Declared runs are not verified completed run counts.</p></details><h3>Files organized by settings</h3>${groupNavigation}${arrangement}${fileNavigation}${this.memberStatus==='loading'?'<p role="status">Reading this member page…</p>':this.memberStatus==='error'?`<p role="alert">${esc(this.error)}</p><button data-recovery-action="retry">Retry this member page</button>`:`<div class="crisp-recovery-table"><table><thead><tr><th>Settings label / Original file</th><th>Type / location</th><th>Recommended pipeline</th><th>Reasoning / recovery action</th></tr></thead><tbody>${files}</tbody></table></div>`}</section>`:''}<p>Read-only metadata · no assignments, combinations, preparation or experiment execution. Existing pipeline controls remain in the Pipelines section.</p></section>`;
  }
}
