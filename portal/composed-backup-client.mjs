import {currentWorkflowPipelineNumbers} from './pipeline-workflow.mjs?v=portal-v2026.12.02.16';
import {currentFamilyWorkflowRows,configLabel} from './family-workflow-adapter.mjs?v=portal-v2026.12.02.21';
import {FAMILY_KEYS} from './family-pipeline-client.mjs';
import {categoryPresentation} from './category-presentation.mjs';

const components=['framework_state','model_state','notebooks','quantum_logs'];
const folderType='application/vnd.google-apps.folder';
const folder=(id,name,metadata={})=>({id,name,mimeType:folderType,...metadata});
const frameMetadata=(item,settings={})=>{
  const experiment=/^(?:(?:QuantumExperimentRunner|ExperimentRunner)_)?(\d+)_(\d+)-/.exec(item.name??'');
  const recorded=/(?:^|[-_])(\d+)_(\d+)_(\d+)_S\d+(?:\.\d+)?Tb?(?:_|\.)/.exec(item.name??'');
  const [base,step,runs]=recorded?recorded.slice(1).map(Number):[];
  const start=experiment?Number(experiment[1]):recorded?base:settings.baseFrames,end=experiment?Number(experiment[2]):recorded?base+(runs-1)*step:settings.endFrames;
  const valid=Number.isSafeInteger(start)&&start>0&&Number.isSafeInteger(end)&&end>=start
    &&(!recorded||Number.isSafeInteger(step)&&step>=0&&Number.isSafeInteger(runs)&&runs>0);
  return {...item.tableMetadata,...(valid?{frames:[start,end],bases:{...item.tableMetadata?.bases,frames:experiment?'Recorded leading experiment filename frame range.':recorded?'Recorded filename base, step and run count.':'Registered parent base/end frame schedule.'}}:{})};
};
const directoryParts=value=>{
  if(typeof value!=='string'||value.length>1024)throw new Error('Invalid backup folder.');
  const parts=value?value.split('/'):[];
  if(parts.length>12||parts.some(part=>!part||part==='.'||part==='..'||!/^[A-Za-z0-9][A-Za-z0-9_. ()-]{0,159}$/.test(part)))throw new Error('Invalid backup folder.');
  return parts;
};
const validModelName=value=>typeof value==='string'&&value.length>0&&value.length<=160&&value.trim()===value
  &&value!=='.'&&value!=='..'&&!/[\\/\x00-\x1f\x7f]/.test(value);
const modelGroupName=token=>{
  if(typeof token!=='string'||!token.startsWith('group_'))throw new Error('Invalid model group.');
  let name;
  try{name=decodeURIComponent(token.slice(6));}catch{throw new Error('Invalid model group.');}
  if(name&&!validModelName(name)||encodeURIComponent(name)!==token.slice(6))throw new Error('Invalid model group.');
  return name.replace(/^NeuralUCB_\d+$/,'NeuralUCB');
};
const retainedItemId=(value,component,folder)=>{
  if(value.startsWith('composed'))return true;
  let parts;
  try{parts=JSON.parse(value);}catch{return false;}
  if(!Array.isArray(parts)||![4,5].includes(parts.length)||JSON.stringify(parts)!==value
    ||parts[1]!==component||!/^[1-9][0-9]{0,8}$/.test(parts[0]??'')||!/^[a-f0-9]{40}$/.test(parts[2]??'')
    ||folder?.split(':')[3]!==`pipeline_${parts[0]}`)return false;
  return parts.slice(3).every(part=>typeof part==='string'&&part.length<=1024&&(!part||part.split('/').every(segment=>segment&&segment!=='.'&&segment!=='..'&&!/[\\\x00-\x1f]/.test(segment))))
    &&(parts.length!==5||!parts[4].includes('/'));
};

export function composedDatalakeRoute(hash){
  if(!String(hash).startsWith('#crisp/datalake?'))return null;
  const query=new URLSearchParams(String(hash).slice('#crisp/datalake?'.length));
  const component=query.get('component')??'all',stage=query.get('stage')??'all',folder=query.get('folder');
  const page=Number(query.get('page')??1),cursor=query.get('cursor'),item=query.get('item'),sortBy=query.get('sort'),sortOrder=query.get('order')??'asc';
  if(!['all',...components].includes(component)||!['all','raw','prepared'].includes(stage)
    ||folder&&(folder.length>2048||!folder.startsWith(`dictionary:${component}:${stage}:pipeline_`))
    ||!Number.isSafeInteger(page)||page<1||page>300||cursor!==null&&(!/^\d{1,5}$/.test(cursor)||Number(cursor)>30000)
    ||page>1&&cursor===null||item&&(item.length>2048||!retainedItemId(item,component,folder))
    ||sortBy!==null&&!['name','family','frames','size','actions'].includes(sortBy)||!['asc','desc'].includes(sortOrder))return null;
  if(folder?.split(':').length>5){
    const tokens=folder.split(':');
    if(component!=='model_state'||!['all','raw'].includes(stage)||tokens.length!==6)return null;
    try{directoryParts(decodeURIComponent(tokens[4]));modelGroupName(tokens[5]);}catch{return null;}
  }
  return {component,stage,folder,page,cursor,item,sortBy,sortOrder};
}

export function composedDatalakeHash(workspace){
  const query=new URLSearchParams({component:workspace.component,stage:workspace.stage});
  if(workspace.folder)query.set('folder',workspace.folder);
  if(workspace.inventoryPage>1){query.set('page',String(workspace.inventoryPage));query.set('cursor',String(workspace.inventoryCursors[workspace.inventoryPage-1]));}
  if(workspace.item)query.set('item',workspace.item.id);
  if(workspace.sortBy){query.set('sort',workspace.sortBy);query.set('order',workspace.sortOrder);}
  const hash='#crisp/datalake?'+query;
  return composedDatalakeRoute(hash)?hash:null;
}

export class ComposedBackupClient{
  constructor(git,table,{fetch:request=(...args)=>globalThis.fetch(...args),pipeline=null}={}){
    this.git=git;this.table=table;this.request=request;this.files=new Map();this.directories=new Map();this.catalogPromise=null;
    this.pipeline=/^[1-9][0-9]{0,8}$/.test(String(pipeline??''))?String(pipeline):null;this.components=null;this.stateLists=new Map();this.modelPools=new Map();this.generation=0;
  }
  refresh(){this.files.clear();this.directories.clear();this.catalogPromise=null;this.components=null;this.stateLists.clear();this.modelPools.clear();this.generation++;}
  async catalog(){
    if(!this.catalogPromise){
      const pending=this.git.familyWorkflow?this.git.familyWorkflow.catalog({includeStructure:false}):this.table.workflowCatalog();
      this.catalogPromise=Promise.resolve(pending).catch(error=>{this.catalogPromise=null;throw error;});
    }
    return this.catalogPromise;
  }
  async componentDirectories(){
    if(this.components)return this.components;
    const config=this.git.liveClient?this.git.liveClient.config??await this.git.liveClient.call('config'):null;
    this.components=(config?.components??components.map(key=>({key}))).filter(item=>components.includes(item.key))
      .map(item=>({key:item.key,available:true,importSupported:false}));
    return this.components;
  }
  parents(catalog,pipeline){
    const rows=FAMILY_KEYS.flatMap(family=>currentFamilyWorkflowRows(catalog,family))
      .filter(row=>row.workflowSelection.pipelineNumber===Number(pipeline)&&!row.workflowSelection.milestone);
    return [...new Map(rows.map(row=>[row.workflowSelection.execution,row])).values()];
  }
  async flatStates(catalog,pipeline,type){
    const parents=this.parents(catalog,pipeline),generation=this.generation;
    if(!parents.length)throw new Error('Exact registered parent executions are unavailable.');
    const key=JSON.stringify([pipeline,type,parents.map(row=>[row.reference.commit,row.workflowSelection.execution])]);
    if(!this.stateLists.has(key)){
      const pending=(async()=>{
        const items=new Map();
        await Promise.all(parents.map(async parent=>{
          this.git.familyClient.metadata.workflowRows.set(parent.id,parent);
          let cursor=0;
          do{
            let page;
            for(let attempt=0;attempt<30;attempt++){
              page=await this.git.call('family-state-items',{id:parent.id,type,cursor});
              if(page.status!=='loading')break;
              await new Promise(resolve=>setTimeout(resolve,1000));
            }
            if(page.status!=='ready'||page.partial)throw new Error(page.error??'Saved-state metadata is pending or incomplete; refresh to retry.');
            for(const item of page.items){
              if(type==='experiments'&&(item.fileKind==='completed-results-only'||/^evaluator[-_]derived[-_]runner(?:\.|[_-])/i.test(item.name??'')))continue;
              const id='composed:'+item.id,previous=items.get(id);
              const provenance={execution:parent.workflowSelection.execution,cohort:item.cohort,experiment:item.experiment,reference:parent.reference};
              if(previous)previous.provenance.push(provenance);
              else items.set(id,{...item,id,kind:'composed-state',readOnly:true,component:type==='models'?'model_state':'framework_state',pipelineNumber:Number(pipeline),pipeline_no:String(pipeline),
                configuration:parent.configuration,tableMetadata:{...frameMetadata(item,parent.settings),configurationLabel:parent.configuration},
                provenance:[provenance],path:item.driveRef?.path??item.gitRef?.path??item.path});
            }
            const next=page.nextCursor==null?null:Number(page.nextCursor);
            if(next!==null&&(!Number.isSafeInteger(next)||next<=cursor||next>30000))throw new Error('Bounded saved-state metadata cursor required.');
            cursor=next;
          }while(cursor!==null);
        }));
        if(generation!==this.generation)throw new Error('Datalake selection changed; refresh metadata.');
        const rows=[...items.values()].sort((first,second)=>first.name.localeCompare(second.name,undefined,{numeric:true}));
        rows.forEach(row=>this.files.set(row.id,{row,native:true}));
        return rows;
      })();
      this.stateLists.set(key,pending);
      pending.catch(()=>{if(this.stateLists.get(key)===pending)this.stateLists.delete(key);});
    }
    return this.stateLists.get(key);
  }
  preparedRows(catalog,pipeline){
    const entry=catalog.pipelines[`Pipeline ${pipeline}`],parents=this.parents(catalog,pipeline);
    const products=[...parents.map(row=>({name:row.name,configuration:row.configuration,reference:row.preparedDataset})),
      {name:`Pipeline ${pipeline}`,configuration:configLabel(entry.taeTable??{}),reference:entry.taeTable?.composedPreparedDataset}];
    return [...new Map(products.filter(item=>item.reference?.datasetId&&/^sha256:[a-f0-9]{64}$/.test(item.reference.revision??''))
      .map(item=>{
        const id='composed-prepared:'+item.reference.datasetId+':'+item.reference.revision;
        const row={id,name:item.name+' · prepared data',component:'framework_state',pipeline_no:String(pipeline),pipelineNumber:Number(pipeline),
          mimeType:'application/json',status:'indexed',configuration:item.configuration,preparedDataset:item.reference};
        this.files.set(id,{row,prepared:true});return [id,row];
      })).values()];
  }
  async index(params){
    const response=await this.request('/api/tae-backup-index?'+new URLSearchParams(params),{cache:'no-store'});
    if(!response.ok)throw new Error(params.file?'Indexed file could not be resolved in Drive.':'Git backup index is unavailable.');
    return response.json();
  }
  async directory(catalog,pipeline,path,commit=null){
    const key=`${catalog.revision}:${pipeline}:${path}`;
    if(!this.directories.has(key))this.directories.set(key,this.git.get('browse',{pipelineId:pipeline,entity:'ROOT',path})
      .catch(error=>{this.directories.delete(key);throw error;}));
    const listing=await this.directories.get(key);
    if(listing.repository!=='pzg8794/quantum-pipelines'||!/^([a-f0-9]{40})$/.test(listing.commit)
        ||commit&&listing.commit!==commit||String(listing.pipelineId)!==pipeline||listing.path!==path||!Array.isArray(listing.entries))
      throw new Error('Backup folder identity differs.');
    return listing;
  }
  async componentLocation(catalog,pipeline,component){
    if(['framework_state','model_state'].includes(component))return {root:'datalake',path:`quantum_data_lake/${component}`};
    const listing=await this.directory(catalog,pipeline,'');
    if(listing.entries.some(entry=>entry.name===component&&entry.path===component&&entry.type==='directory'))
      return {root:'pipeline',path:component,commit:listing.commit,listing};
    if(listing.entries.some(entry=>entry.name==='quantum_data_lake'&&entry.path==='quantum_data_lake'&&entry.type==='directory')){
      const lake=await this.directory(catalog,pipeline,'quantum_data_lake',listing.commit);
      if(lake.entries.some(entry=>entry.name===component&&entry.path===`quantum_data_lake/${component}`&&entry.type==='directory'))
        return {root:'datalake',path:`quantum_data_lake/${component}`,commit:listing.commit,listing};
    }
    return {root:null,path:null,commit:listing.commit,listing};
  }
  sourceFiles(listing,pipeline,component,configuration){
    if(!['notebooks','quantum_logs'].includes(component))return [];
    return listing.entries.filter(entry=>entry.type==='file'&&!['backup_index.json','INVENTORY.md'].includes(entry.name)
      &&/\.(?:ipynb|py|md|txt|log|jsonl|json|yaml|yml|sh)$/i.test(entry.name)).map(entry=>{
      if(!/^[a-f0-9]{40}$/.test(entry.sha??'')||!Number.isSafeInteger(entry.bytes)||entry.bytes<0
        ||/[\\/\x00-\x1f]/.test(entry.name)||entry.path!==`${listing.path}/${entry.name}`)
        throw new Error('Exact pinned source blob required.');
      const gitRef={repository:listing.repository,commit:listing.commit,path:`Pipeline_${pipeline}/${entry.path}`,blobSha:entry.sha};
      const id='composed-source:'+JSON.stringify([pipeline,component,gitRef.commit,gitRef.path]);
      const row={id,name:entry.name,path:gitRef.path,component,pipeline_no:pipeline,pipelineNumber:Number(pipeline),
        configuration,kind:'composed-source',readOnly:true,mimeType:entry.name.endsWith('.ipynb')?'application/x-ipynb+json':'text/plain',
        size:entry.bytes,status:'indexed',gitRef};
      this.files.set(id,{row,source:true});return row;
    });
  }
  async notebookSources(catalog,pipeline,configuration){
    const version=catalog.pipelines[`Pipeline ${pipeline}`]?.taeWorkflowRef?.commit;
    if(!/^[a-f0-9]{40}$/.test(version??''))return {items:[],notice:'Notebook source location is not registered in the current workflow metadata.'};
    const key=`notebooks:${pipeline}:${version}`;
    if(!this.directories.has(key))this.directories.set(key,(async()=>{
      const response=await this.request('/api/tae-workflow?'+new URLSearchParams({pipeline:`Pipeline_${pipeline}`,version}),{cache:'no-store'});
      if(!response.ok)throw new Error('Registered notebook metadata is unavailable.');
      const value=await response.json(),document=value.document;
      if(value.source!=='git'||value.revision!==version||document?.pipeline!==`Pipeline_${pipeline}`)
        throw new Error('Registered notebook workflow identity differs.');
      const items=new Map();
      for(const [execution,record] of Object.entries(document.registeredExecutions??{})){
        const reference=record.notebookRef??record.sourceNotebookRef??(typeof record.notebook==='object'?record.notebook:null);
        const name=typeof record.notebook==='string'?record.notebook:reference?.name??reference?.original_filename??reference?.path?.split('/').at(-1);
        if(typeof name!=='string'||!name||name.length>1024||/[\x00-\x1f]/.test(name))continue;
        const pinned=reference&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(reference.repository??'')
          &&/^[a-f0-9]{40}$/.test(reference.commit??'')&&/^[a-f0-9]{64}$/.test(reference.sha256??'')
          &&typeof reference.path==='string'&&reference.path.length<=1024&&reference.path.split('/').every(part=>part&&part!=='.'&&part!=='..'&&!/[\\\x00-\x1f]/.test(part));
        const storage=record.executionBinding?.storage??record.storage??document.storage;
        if(storage&&String(storage.pipelineId)!==pipeline)throw new Error('Notebook pipeline storage binding differs.');
        const drive=reference?.driveRef??reference;
        const driveFile=drive?.provider_id??drive?.fileId??drive?.id;
        const driveBound=/^[-_A-Za-z0-9]+$/.test(driveFile??'')&&storage?.driveId===(drive?.driveId??drive?.drive_root_id);
        const id='composed-notebook:'+JSON.stringify([pipeline,version,name,pinned?reference:record.sourceNotebookSha256??null]);
        if(items.has(id)){items.get(id).executions.push(execution);continue;}
        const row={id,name,component:'notebooks',pipelineNumber:Number(pipeline),pipeline_no:pipeline,configuration,
          kind:'composed-source',readOnly:true,mimeType:'application/x-ipynb+json',size:null,
          status:pinned||driveBound?'registered-source':'source-unresolved',executions:[execution],
          sourceNotebookSha256:record.sourceNotebookSha256??reference?.sha256,
          workflowRef:{repository:catalog.repository??'pzg8794/TAE_Workflow',commit:version,path:'workflow.json'},
          ...(pinned?{gitRef:structuredClone(reference)}:{}),
          ...(storage?{pipelineStorage:structuredClone(storage)}:{}),...(driveBound?{driveRef:structuredClone(drive)}:{}),
          sourceNotice:pinned||driveBound?'Registered exact source reference; source file availability has not been verified.':'Registered notebook name/hash only; source repository/path and Drive file are unresolved.'};
        items.set(id,row);
      }
      return [...items.values()];
    })().catch(error=>{this.directories.delete(key);throw error;}));
    try{
      const items=await this.directories.get(key);
      items.forEach(row=>this.files.set(row.id,{row,source:true}));
      return {items,notice:items.some(row=>row.status==='source-unresolved')?'Some registered notebooks have unresolved source locations.':undefined};
    }catch(error){return {items:[],notice:error.message};}
  }
  async mergeModels(result,nativePromise){
    if(!nativePromise)return result;
    const native=await nativePromise,items=[...result.items],known=new Map();
    const keys=row=>{
      const stored=this.files.get(row.id),drive=row.driveRef?.provider_id??row.driveRef?.fileId??row.driveRef?.id??stored?.driveFileId;
      const reference=row.gitRef;
      return [...(drive?['drive:'+drive]:[]),...[row.path,row.driveRef?.path].filter(path=>typeof path==='string'&&path.startsWith('gdrive://')).map(path=>'uri:'+path),
        ...(reference?.repository&&reference.commit&&reference.path?['git:'+JSON.stringify([reference.repository,reference.commit,reference.path])]:[])];
    };
    items.forEach(row=>keys(row).forEach(key=>known.set(key,row)));
    for(const row of native.items){
      const identities=keys(row),existing=identities.map(key=>known.get(key)).find(Boolean);
      if(existing){
        existing.nativeReferences=[...(existing.nativeReferences??[]),row];
        const drive=row.driveRef?.provider_id??row.driveRef?.fileId??row.driveRef?.id;
        if(drive)this.files.get(existing.id).driveFileId=drive;
        identities.forEach(key=>known.set(key,existing));
      }else{items.push(row);identities.forEach(key=>known.set(key,row));}
    }
    return {...result,items,...(native.error?{nativeMetadataError:native.error,scope:result.scope+' Native model metadata unavailable: '+native.error}:{})};
  }
  modelGroups(result,catalog,pipeline,relative,stage,selected,params){
    const table=catalog.pipelines[`Pipeline ${pipeline}`].taeTable??{},declared=new Map();
    for(const values of [table.models,table.settings?.models,table.configuration?.models]){
      const entries=Array.isArray(values)?values:values&&typeof values==='object'?Object.keys(values):[];
      for(const value of entries){
        const name=typeof value==='string'?value:value?.id??value?.name;
        if(validModelName(name))declared.set(name,typeof value==='object'?{...value,id:name}:{id:name,label:name});
      }
    }
    const groups=new Map(),folders=result.items.filter(row=>row.mimeType===folderType),identityErrors=[];
    for(const row of result.items.filter(row=>row.mimeType!==folderType)){
      const explicit=[row,...row.nativeReferences??[]].flatMap(item=>[item.modelName,item.model?.name,item.model?.id,
        typeof item.model==='string'?item.model:null,item.modelMetadata?.name,item.metadata?.modelName,item.tableMetadata?.modelName,item.tableMetadata?.model])
        .filter(validModelName);
      const writer=/^([A-Za-z][A-Za-z0-9_]*)\([^()]*\)_/.exec(row.name??'');
      const stem=/^([A-Za-z][A-Za-z0-9_]*)\.(?:pkl|pickle)(?:\.gz|\.bak)?$/.exec(row.name??'');
      const identities=writer?[writer[1]]:[...new Set(explicit)];
      if(!identities.length&&stem&&row.nativeStateItem)identities.push(stem[1]);
      if(!identities.length)for(const name of declared.keys()){
        const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        if(new RegExp('(?:^|[^A-Za-z0-9])'+escaped+'(?=$|[^A-Za-z0-9])').test(row.name??''))identities.push(name);
      }
      const types=[...new Set(identities.map(name=>name.replace(/^NeuralUCB_\d+$/,'NeuralUCB')))];
      if(types.length!==1){
        const error=types.length?'Conflicting recorded model identities: '+identities.join(', '):'No model identity metadata or recognized writer filename prefix.';
        const item={...row,modelIdentityError:error,modelIdentityEvidence:{name:row.name,path:row.path,identities}};
        identityErrors.push(item);this.files.get(row.id).row=item;continue;
      }
      const name=types[0];
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(row);
    }
    const prefix=`dictionary:model_state:${stage}:pipeline_${pipeline}`;
    const groupFolder=name=>{
      const rows=groups.get(name)??[],metadata=rows[0]?.tableMetadata;
      const frames=[...new Set(rows.flatMap(row=>row.tableMetadata?.frames??[]))];
      return folder(`${prefix}:${encodeURIComponent(relative)}:group_${encodeURIComponent(name)}`,
        name==='NeuralUCB'?name:categoryPresentation('model',name,{roster:[...declared.values()]}).displayLabel,
        {component:'model_state',pipelineNumber:Number(pipeline),pipeline_no:pipeline,configuration:rows[0]?.configuration,
          modelName:name||null,readOnly:true,tableMetadata:{...metadata,...(frames.length?{frames}:{})}});
    };
    if(selected!==null&&selected!==''){
      const items=groups.get(selected)??[],cursor=Number(params.page??0);
      if(!Number.isSafeInteger(cursor)||cursor<0||cursor>items.length)throw new Error('Invalid saved-state metadata page.');
      return {...result,items:items.slice(cursor,cursor+100),breadcrumbs:[...result.breadcrumbs,groupFolder(selected)],
        totalItems:items.length,nextPage:cursor+100<items.length?String(cursor+100):null,
        emptyNotice:'No indexed files have this model identity. Configured storage is unchanged.'};
    }
    return {...result,items:[...folders,...[...groups.keys()].sort((first,second)=>first.localeCompare(second,undefined,{numeric:true})).map(groupFolder),...identityErrors],
      ...(identityErrors.length?{modelIdentityErrors:identityErrors.map(row=>({id:row.id,name:row.name,path:row.path,error:row.modelIdentityError})),
        scope:result.scope+' Model identity metadata required: '+identityErrors.map(row=>row.name+' — '+row.modelIdentityError).join('; ')}:{})};
  }
  async inventoryFiles(listing,pipeline,component,stage){
    const index=listing.entries.find(entry=>entry.name==='INVENTORY.md'&&entry.type==='file'&&entry.readable);
    if(!index)return null;
    const metadata=await this.git.get('inspect',{pipelineId:pipeline,entity:'ROOT',path:index.path});
    if(metadata.repository!==listing.repository||metadata.commit!==listing.commit||metadata.path!==index.path||metadata.bytes!==index.bytes)
      throw new Error('Backup inventory identity differs.');
    const matches=[...metadata.text.matchAll(/<!-- FRAMEWORK-BACKUP-INVENTORY -->\s*```json\s*([\s\S]*?)```/g)];
    if(!matches.length)return null;
    if(matches.length!==1)throw new Error('Exact backup inventory required.');
    const inventory=JSON.parse(matches[0][1]);
    if(inventory.schema!=='quantum-backup-directory/v1'||inventory.pipeline!==`Pipeline_${pipeline}`
        ||inventory.component!==component||typeof inventory.driveId!=='string'||!/^[-_A-Za-z0-9]+$/.test(inventory.driveId)
        ||!inventory.files||Array.isArray(inventory.files)||typeof inventory.files!=='object'||Object.keys(inventory.files).length>4000)
      throw new Error('Backup inventory scope differs.');
    return Object.entries(inventory.files).filter(([,item])=>stage==='all'||(/prepared/i.test(item.name))===(stage==='prepared')).map(([relative,item])=>{
      const parts=relative.split('/');
      if(parts.some(part=>!part||part==='.'||part==='..'||/[\\\x00-\x1f]/.test(part))
          ||parts.at(-1)!==item.name||typeof item.id!=='string'||!/^[-_A-Za-z0-9]+$/.test(item.id)
          ||!Number.isSafeInteger(item.size)||item.size<=0||!(/^[a-f0-9]{64}$/).test(item.sha256))
        throw new Error('Invalid exact backup file reference.');
      const id=JSON.stringify([pipeline,component,listing.commit,relative]);
      if(listing.record?.storage&&(String(listing.record.storage.pipelineId)!==pipeline||listing.record.storage.driveId!==inventory.driveId))
        throw new Error('Backup inventory Drive binding differs.');
      const expected=`gdrive://${inventory.driveId}/${listing.path}/${relative}`;
      if(item.path!==undefined&&item.path!==expected)throw new Error('Backup inventory file ancestry differs.');
      const row={id,name:item.name,path:item.path??expected,
        component,pipelineNumber:Number(pipeline),pipeline_no:String(pipeline),mimeType:'application/octet-stream',status:'indexed',size:item.size,sha256:item.sha256,tableMetadata:frameMetadata(item),
        ...(component==='model_state'?{modelName:item.modelName,model:item.model}:{})};
      this.files.set(id,{row,driveFileId:item.id});
      return row;
    });
  }
  async call(operation,params={},body){
    if(body!==undefined)throw new Error('Composed backup browsing is read-only.');
    if(operation==='config')return {components:await this.componentDirectories(),maxImportBytes:0};
    if(operation==='pipelines')return {items:[],periods:[],families:[],executionOptions:[]};
    if(operation==='prepared')return {items:[]};
    if(operation==='inspect'){
      const file=this.files.get(params.id);
      if(!file)throw new Error('Select a file from a pinned Git backup index.');
      if(file.source){
        const drive=file.row.driveRef?.provider_id??file.row.driveRef?.fileId??file.row.driveRef?.id;
        return {metadata:file.row,contentVerified:false,preview:JSON.stringify(file.row,null,2),
          notice:file.row.sourceNotice??'Exact pinned Git source blob metadata; file contents were not downloaded or executed.',
          ...(drive?{driveFileURL:`https://drive.google.com/file/d/${drive}/view`}:{})};
      }
      if(file.native||file.prepared){
        const drive=file.row.driveRef?.provider_id??file.row.driveRef?.fileId??file.row.driveRef?.id;
        return {metadata:file.row,contentVerified:false,preview:JSON.stringify(file.row,null,2),
          notice:file.prepared?'Registered prepared revision; use Open prepared dataset to access its data.':'Exact indexed saved-state metadata; serialized contents were not loaded.',
          ...(/^[A-Za-z0-9_-]+$/.test(drive??'')?{driveFileURL:`https://drive.google.com/file/d/${drive}/view`}:{})};
      }
      if(file.driveFileId)return {metadata:file.row,contentVerified:false,
        driveFileURL:`https://drive.google.com/file/d/${file.driveFileId}/view`,
        notice:'Exact Drive file resolved from the pinned Git inventory.'};
      const opened=await this.index({...file.selection,file:file.row.name});
      if(!/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view$/.test(opened.url))throw new Error('Invalid Drive file link.');
      file.driveFileId=opened.url.split('/')[5];
      if(Number.isSafeInteger(opened.size)&&opened.size>0)file.row.size=opened.size;
      return {metadata:file.row,contentVerified:false,driveFileURL:opened.url,notice:'Exact Drive file located from the Git backup index; serialized contents were not loaded.'};
    }
    if(!['inventory','pipeline-artifacts'].includes(operation))throw new Error('Composed backup browsing is read-only.');
    const {component='all',stage='all'}=params;
    const result=(items,breadcrumbs=[])=>({items,breadcrumbs,emptyNotice:'No items are listed in this Git index. Configured storage is unchanged.',scope:'Git backup index · Drive is read only when a file is opened.'});
    if(component==='all')return result((await this.componentDirectories()).map(({key})=>folder('component:'+key,key)));
    if(!components.includes(component))throw new Error('Unknown datalake component.');
    const tokens=String(params.folder??'').split(':');
    const [,selectedComponent,selectedStage,pipelineKey,encodedDirectory,encodedGroup]=tokens;
    if(params.folder&&(tokens[0]!=='dictionary'||selectedComponent!==component||selectedStage!==stage||!['all','raw','prepared'].includes(selectedStage)
        ||!/^pipeline_[1-9][0-9]{0,8}$/.test(pipelineKey??'')||tokens.length>6
        ||tokens.length===6&&(component!=='model_state'||!['all','raw'].includes(stage))))
      throw new Error('Invalid backup folder.');
    const selectedModel=encodedGroup===undefined?null:modelGroupName(encodedGroup);
    let relative;
    try{relative=decodeURIComponent(encodedDirectory??'');}catch{throw new Error('Invalid backup folder.');}
    const parts=directoryParts(relative);
    const prefix=`dictionary:${component}:${stage}`,catalog=await this.catalog();
    const visible=new Set(currentWorkflowPipelineNumbers(catalog));
    const breadcrumbs=[folder('component:'+component,component)];
    if(component==='framework_state'&&stage==='all'&&!pipelineKey)return result(['raw','prepared'].map(branch=>folder(`dictionary:${component}:${branch}`,branch)),breadcrumbs);
    if(component==='framework_state'&&stage!=='all')breadcrumbs.push(folder(`dictionary:${component}:${stage}`,stage));
    if(!pipelineKey)return result(Object.values(catalog.pipelines).filter(row=>visible.has(row.pipelineNumber))
      .sort((first,second)=>first.pipelineNumber-second.pipelineNumber)
      .map(row=>folder(`${prefix}:pipeline_${row.pipelineNumber}`,`Pipeline ${row.pipelineNumber}`,row.taeTable?{configuration:configLabel(row.taeTable)}:{})),breadcrumbs);
    const pipeline=pipelineKey.slice(9);
    if(!catalog.pipelines[`Pipeline ${pipeline}`]||!visible.has(Number(pipeline)))throw new Error('Pipeline is not Done or Running in the current inventory.');
    this.pipeline=pipeline;
    const configuration=catalog.pipelines[`Pipeline ${pipeline}`].taeTable?configLabel(catalog.pipelines[`Pipeline ${pipeline}`].taeTable):undefined;
    breadcrumbs.push(folder(`${prefix}:${pipelineKey}`,`Pipeline ${pipeline}`));
    if(component==='framework_state'&&!relative){
      if(stage==='all')return result(['raw','prepared'].map(branch=>folder(`dictionary:${component}:${branch}:${pipelineKey}`,branch,{configuration})),breadcrumbs);
      if(stage==='prepared')return result(this.preparedRows(catalog,pipeline),breadcrumbs);
      return result([['evaluators','MultiRunEvaluators'],['experiments','QuantumExperimentRunners']].map(([type,name])=>folder(`${prefix}:${pipelineKey}:state_${type}`,name,{configuration})),breadcrumbs);
    }
    if(component==='framework_state'&&stage==='raw'&&['state_evaluators','state_experiments'].includes(relative)){
      const type=relative.slice(6),items=await this.flatStates(catalog,pipeline,type),cursor=Number(params.page??0);
      if(!Number.isSafeInteger(cursor)||cursor<0||cursor>items.length)throw new Error('Invalid saved-state metadata page.');
      breadcrumbs.push(folder(`${prefix}:${pipelineKey}:${relative}`,type==='evaluators'?'MultiRunEvaluators':'QuantumExperimentRunners'));
      return {...result(items.slice(cursor,cursor+100),breadcrumbs),totalItems:items.length,nextPage:cursor+100<items.length?String(cursor+100):null};
    }
    const read=async()=>{
    const nativeModels=component==='model_state'&&['all','raw'].includes(stage)&&!relative
      ?this.flatStates(catalog,pipeline,'models').then(items=>({items})).catch(error=>({items:[],error:error.message})):null;
    for(let depth=1;depth<=parts.length;depth++)breadcrumbs.push(folder(`${prefix}:${pipelineKey}:${encodeURIComponent(parts.slice(0,depth).join('/'))}`,parts[depth-1]));
    const location=await this.componentLocation(catalog,pipeline,component);
    const notebooks=component==='notebooks'&&!relative?await this.notebookSources(catalog,pipeline,configuration):{items:[]};
    if(!location.path)return {...result(notebooks.items,breadcrumbs),emptyNotice:notebooks.notice??'This configured component has no physical Git directory or indexed files.'};
    const path=location.path+(relative?'/'+relative:'');
    let listing;
    try{listing=await this.directory(catalog,pipeline,path,location.commit);}catch(error){
      if(error.status===404&&!relative)return this.mergeModels(result(notebooks.items,breadcrumbs),nativeModels);
      if(nativeModels){
        const native=await nativeModels;
        if(native.items.length)return {...result(native.items,breadcrumbs),indexMetadataError:error.message,scope:'Native model metadata; legacy index unavailable: '+error.message};
      }
      throw error;
    }
    const directories=listing.entries.filter(entry=>entry.type==='directory').map(entry=>{
      directoryParts(entry.name);
      if(entry.name.includes('/')||entry.path!==path+'/'+entry.name)throw new Error('Backup child folder identity differs.');
      return entry.name;
    }).sort((first,second)=>{
      const order=first.localeCompare(second,undefined,{numeric:true});
      return /^day_[0-9]{8}$/.test(first)&&/^day_[0-9]{8}$/.test(second)&&params.directoryOrder!=='oldest'?-order:order;
    });
    const folders=directories.map(name=>folder(`${prefix}:${pipelineKey}:${encodeURIComponent([...parts,name].join('/'))}`,name,{configuration}));
    const sources=[...this.sourceFiles(listing,pipeline,component,configuration),...notebooks.items];
    const inventory=await this.inventoryFiles(listing,pipeline,component,stage);
    if(inventory)return this.mergeModels(result([...folders,...inventory,...sources],breadcrumbs),nativeModels);
    if(!listing.entries.some(entry=>entry.type==='file'&&entry.name==='backup_index.json'))return this.mergeModels(result([...folders,...sources],breadcrumbs),nativeModels);
    const selection={pipeline,component,day:relative,commit:listing.commit,...(location.root==='pipeline'?{root:'pipeline'}:{})};
    const {items}=await this.index(selection);
    const files=items.filter(item=>stage==='all'||(/prepared/i.test(relative+'/'+item.name))===(stage==='prepared')).map(item=>{
      const reference=new URL(item.path);
      if(reference.protocol!=='gdrive:'||!/^[-_A-Za-z0-9]+$/.test(reference.host)||reference.pathname!==`/${path}/${item.name}`
        ||reference.search||reference.hash||listing.record?.storage&&reference.host!==listing.record.storage.driveId)
        throw new Error('Indexed file ancestry differs.');
      const id=JSON.stringify([pipeline,component,listing.commit,relative,item.name]);
      const row={id,name:item.name,path:item.path,component,pipelineNumber:Number(pipeline),pipeline_no:pipeline,configuration,mimeType:'application/octet-stream',status:'indexed',size:item.size??null,tableMetadata:frameMetadata(item),
        ...(component==='model_state'?{modelName:item.modelName,model:item.model}:{})};
      this.files.set(id,{row,selection});
      return row;
    });
    return this.mergeModels(result([...folders,...files,...sources],breadcrumbs),nativeModels);
    };
    if(component==='model_state'&&['all','raw'].includes(stage)){
      const key=JSON.stringify([catalog.revision,pipeline,stage,relative,params.directoryOrder??'newest']);
      if(!this.modelPools.has(key)){
        const generation=this.generation,pending=read().then(pool=>{
          if(generation!==this.generation)throw new Error('Datalake selection changed; refresh metadata.');
          return pool;
        });
        this.modelPools.set(key,pending);
        pending.catch(()=>{if(this.modelPools.get(key)===pending)this.modelPools.delete(key);});
      }
      return this.modelGroups(await this.modelPools.get(key),catalog,pipeline,relative,stage,selectedModel,params);
    }
    return read();
  }
}
