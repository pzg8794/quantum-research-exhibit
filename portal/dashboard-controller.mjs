// DASH-01 composition only: authorized client access and domain adapters are injected.
import {AnalysisSettings, AnalysisObject} from './analysis-runtime.mjs';
import {AnalysisExplorer} from './analysis-explorer.mjs';
import {ALL,UNKNOWN,normalizeFilterValue,filterValueLabel} from './experiment-filter.mjs';
import {routingCohorts} from './routing-grouping.mjs';

const defaultHiddenReplays=settings=>settings?.replayGrouping==='grouped'||settings?.snapshot().applied.replay==='T'?[]:['T'];
const abortError = () => Object.assign(new Error('Analysis opening superseded.'),{name:'AbortError'});
const errorInfo = error => ({name:error?.name ?? 'Error',message:error?.message ?? 'Analysis failed.'});
const canonical=value=>value===undefined?'null':value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const selectionPin=row=>canonical([row.datasetId,row.revision,row.publicationRef,row.classification,row.synthetic===true,row.preparation,row.pipeline]);

async function duringOpening(operation,signal,discard = () => {}) {
  if (signal.aborted) throw abortError();
  let abort,discarded = false;
  const discardOnce = value => { if (!discarded) { discarded = true; discard(value); } };
  const cancellation = new Promise((resolve,reject) => { abort = () => reject(abortError()); signal.addEventListener('abort',abort,{once:true}); });
  const work = Promise.resolve().then(() => { if (signal.aborted) throw abortError(); return operation(); }).then(value => {
    if (signal.aborted) { discardOnce(value); throw abortError(); }
    return value;
  });
  try {
    const value = await Promise.race([work,cancellation]);
    if (signal.aborted) { discardOnce(value); throw abortError(); }
    return value;
  } finally { signal.removeEventListener('abort',abort); }
}

export class DashboardController {
  constructor({client,definitions,onChange = () => {},sharedSettingsProjects = ['DSCI602','GA']} = {}) {
    if (!client || typeof client.open !== 'function') throw new TypeError('PreparedDatasetClient is required');
    if (!Array.isArray(definitions) || !definitions.length) throw new TypeError('Analysis definitions are required');
    if (typeof onChange !== 'function') throw new TypeError('onChange must be a function');
    this.client = client;
    this.onChange = onChange;
    this.disposed = false;
    this.entries = new Map();
    this.projectSelections = new Map();
    this.sharedSettingsProjects = new Set(sharedSettingsProjects);
    this.projectSettings = new Map();
    for (const definition of definitions) {
      if (!definition || ['id','projectKey','analysisKey','purpose'].some(key => typeof definition[key] !== 'string' || !definition[key].trim()) || typeof definition.create !== 'function' || this.entries.has(definition.id)) throw new TypeError('Invalid or duplicate analysis definition');
      const analysisClient=definition.createClient?definition.createClient(client):client;
      if(typeof analysisClient?.catalog!=='function'||typeof analysisClient?.open!=='function')throw new TypeError('Analysis client must provide catalog and open');
      this.entries.set(definition.id,{definition:{...definition},client:analysisClient,id:definition.id,status:'idle',error:null,generation:0,controller:null,handle:null,settings:null,analysis:null,explorer:null,adapter:null,showLegacy:false,selectedDatasetId:null,selectedRevision:null,dataset:null,catalog:null,pendingReason:null,pendingSelection:null,datasetSettings:new Map()});
    }
    this.activeId = definitions[0].id;
  }

  assertActive() { if (this.disposed) throw new Error('DashboardController is disposed'); }
  get(id = this.activeId) {
    const entry = this.entries.get(id);
    if (!entry) throw new RangeError(`Unknown analysis: ${id}`);
    return entry;
  }
  snapshot() {
    return {activeId:this.activeId,disposed:this.disposed,projectSelections:[...this.projectSelections].map(([projectKey,{datasetId,revision}])=>({projectKey,datasetId,revision})),analyses:[...this.entries.values()].map(entry => ({id:entry.id,label:entry.definition.label ?? entry.id,projectKey:entry.definition.projectKey,analysisKey:entry.definition.analysisKey,purpose:entry.definition.purpose,status:entry.status,error:entry.error,cleanupError:entry.cleanupError ?? null,showLegacy:entry.showLegacy,selectedDatasetId:entry.selectedDatasetId,selectedRevision:entry.selectedRevision,dataset:entry.dataset,catalog:entry.catalog,pendingReason:entry.pendingReason,settings:entry.settings?.snapshot() ?? null}))};
  }
  notify() { if (!this.disposed) { try { this.onChange(this); } catch { /* A shell cannot break lifecycle ownership. */ } } }
  select(id) { this.assertActive(); this.get(id); this.activeId = id; this.notify(); return this.get(id); }

  sourceSettings(id = this.activeId) {
    const entry=this.get(id),selection=this.projectSelections.get(entry.definition.projectKey);
    if(!this.sharedSettingsProjects.has(entry.definition.projectKey)||!selection)return null;
    return this.projectSettings.get(JSON.stringify([entry.definition.projectKey,selection.datasetId,selection.revision]))?.settings??null;
  }
  bindSourceSettings(entry,handle,settings,{saved}={}) {
    const projectKey=entry.definition.projectKey;
    if(!this.sharedSettingsProjects.has(projectKey))return;
    const {datasetId,revision}=handle.metadata,key=JSON.stringify([projectKey,datasetId,revision]);
    let scope=this.projectSettings.get(key);
    if(!scope){
      // Option metadata only: every tab keeps its own exact observation index.
      const purposes=new Set([...this.entries.values()].filter(item=>item.definition.projectKey===projectKey).map(item=>item.definition.purpose));
      const dimensions={},views=Object.values(handle.preparedDataset?.views??{current:{metadata:handle.metadata}}).filter(view=>purposes.has(view.metadata.purpose));
      const privateAxes=new Set(['population','baseFrames','environment','frameStep','scheduleSize']);
      const axes=Object.keys(views[0].metadata.dimensions??{}).filter(axis=>!privateAxes.has(axis)&&views.every(view=>Object.hasOwn(view.metadata.dimensions??{},axis)));
      for(const view of views){
        for(const axis of axes){
          const values=view.metadata.dimensions[axis];
          const distinct=new Map((dimensions[axis]??[]).map(value=>[canonical(value),value]));
          for(const value of values)distinct.set(canonical(value),value);
          dimensions[axis]=[...distinct.values()];
        }
      }
      scope={settings:new AnalysisSettings({projectKey,analysisKey:'shared-source-query',metadata:{dimensions},initial:{}}),axes,generation:0};
      this.projectSettings.set(key,scope);
      while(this.projectSettings.size>1000)this.projectSettings.delete(this.projectSettings.keys().next().value);
    }
    settings.sourceSettings=scope.settings;
    if(['DSCI602','GA'].includes(projectKey)){
      scope.settings.replayGrouping??='grouped';scope.settings.draftReplayGrouping??=scope.settings.replayGrouping;
      scope.settings.scaleGrouping??=projectKey==='DSCI602'?'ungrouped':'grouped';scope.settings.draftScaleGrouping??=scope.settings.scaleGrouping;
    }
    if(projectKey==='DSCI602')settings.sourceAuthoritative=true;
    settings.sharedAxes=scope.axes;
    settings.localGrouping=entry.definition.localGrouping??null;
    settings.privateGroupExplicit=saved?.privateGroupExplicit===true;
    if(projectKey==='GA'&&entry.definition.analysisKey.startsWith('quantum-')&&!['quantum-overview','quantum-explorer'].includes(entry.id)){
      settings.filter.applied=Object.freeze({...settings.filter.applied,population:ALL});
      settings.filter.draft={...settings.filter.draft,population:ALL};
      settings.localGrouping={axis:'routingCohort',mode:'exact-compatible'};
      settings.privateGroupExplicit=true;
    }
    if(settings.sourceAuthoritative){const all=Object.fromEntries(Object.keys(settings.metadata.dimensions??{}).filter(axis=>!settings.sharedAxes.includes(axis)).map(axis=>[axis,ALL]));settings.filter.applied=Object.freeze({...settings.filter.applied,...all});settings.filter.draft={...settings.filter.draft,...all};settings.privateGroupExplicit=true;settings.localGrouping={axis:'source',mode:'shared'};}
    if(entry.definition.analysisKey==='interactions'&&!settings.sourceAuthoritative){
      const unrestricted=Object.fromEntries(['population','scheduleSize',...['baseFrames','frameStep'].filter(axis=>(settings.metadata.dimensions?.[axis]??[]).length<=1)].filter(axis=>Object.hasOwn(settings.metadata.dimensions??{},axis)).map(axis=>[axis,ALL]));
      settings.filter.applied=Object.freeze({...settings.filter.applied,...unrestricted});settings.filter.draft={...settings.filter.draft,...unrestricted};
      settings.localGrouping={axis:'population',mode:'selected'};settings.privateGroupExplicit=true;
    }
    const allocatorOnly=entry.definition.analysisKey==='learning'&&(handle.metadata.family==='quantum-routing'||handle.preparedDataset?.views['service-access']?.metadata.family==='quantum-routing');
    if(allocatorOnly){
      // Allocator is a transient analysis perspective. Old source-family groups
      // must not silently discard T/Tb or scales before the Model sees them.
      const privateAxes=Object.keys(settings.metadata.dimensions??{}).filter(axis=>!settings.sharedAxes.includes(axis));
      const unrestricted=Object.fromEntries(privateAxes.map(axis=>[axis,ALL]));
      settings.filter.applied=Object.freeze({...settings.filter.applied,...unrestricted});
      settings.filter.draft={...settings.filter.draft,...unrestricted};
      settings.localGrouping={axis:'allocator',mode:'model'};
      settings.privateGroupExplicit=true;
    }
    if(projectKey==='GA'&&['quantum-overview','quantum-explorer'].includes(entry.id)&&!saved){settings.filter.applied=Object.freeze({...settings.filter.applied,population:ALL});settings.filter.draft={...settings.filter.draft,population:ALL};settings.privateGroupExplicit=true;}
    entry.groupingNotice=this.syncSourceSettings(settings,{initial:!saved});
  }
  privateGroups(settings) {
    const common=settings.sourceSettings.snapshot().applied;
    const selection=Object.fromEntries(Object.keys(common).map(axis=>[axis,settings.sharedAxes.includes(axis)?common[axis]:ALL]));
    const records=settings.filter.select(settings.filter.records,selection),groups=new Map();
    for(const record of records){if(!groups.has(record.population))groups.set(record.population,[]);groups.get(record.population).push(record);}
    return [...groups].sort(([a],[b])=>String(a).localeCompare(String(b))).map(([value,rows],index)=>{
      const values=axis=>{
        const distinct=new Map();
        for(const row of rows)for(const raw of Array.isArray(row.dimensions[axis])?row.dimensions[axis]:Object.hasOwn(row.dimensions,axis)?[row.dimensions[axis]]:[]){
          const key=normalizeFilterValue(axis,raw);if(key!==ALL)distinct.set(key,raw);
        }
        return [...distinct].sort(([a],[b])=>['capacity','horizon'].includes(axis)?Number(a)-Number(b):String(a).localeCompare(String(b))).map(([key,raw])=>({key,raw}));
      };
      const fact=axis=>values(axis).map(({key,raw})=>key===UNKNOWN?'unrecorded':axis==='environment'?JSON.stringify(raw):filterValueLabel(axis,raw)).join(' / ')||'unrecorded';
      const coordinates=axis=>values(axis).filter(({key})=>key!==UNKNOWN&&Number.isFinite(Number(key))).map(({key})=>key);
      const capacityCoordinates=coordinates('capacity'),horizonCoordinates=coordinates('horizon');
      return {value,label:`Group ${index+1} · Allocator ${fact('allocator')} · Replay ${fact('replay')} · Recorded environment ${fact('environment')} · Multipliers ${fact('capacity')} · Horizons ${fact('horizon')} frames`,capacityCoordinates,horizonCoordinates,originalBlocks:values('block').some(({key})=>key!==UNKNOWN),recordCount:rows.length};
    });
  }
  rankPrivateGroups(settings) {
    let groups=this.privateGroups(settings);
    if(settings.projectKey==='GA'&&settings.analysisKey==='quantum-medium'&&groups.some(group=>group.originalBlocks))groups=groups.filter(group=>group.originalBlocks);
    if(settings.projectKey==='GA'&&['quantum-response','quantum-patterns'].includes(settings.analysisKey)&&groups.some(group=>group.capacityCoordinates.length))groups=groups.filter(group=>group.capacityCoordinates.length);
    return groups.sort((a,b)=>b.capacityCoordinates.length-a.capacityCoordinates.length||b.horizonCoordinates.length-a.horizonCoordinates.length||b.recordCount-a.recordCount||String(a.value).localeCompare(String(b.value)));
  }
  syncSourceSettings(settings,{initial=false}={}) {
    if(!settings.sourceSettings)return;
    const common=settings.sourceSettings.snapshot(),selection=Object.fromEntries(settings.sharedAxes.map(axis=>[axis,common.applied[axis]]));
    const changed=settings.sharedAxes.some(axis=>settings.filter.applied[axis]!==selection[axis]);
    settings.filter.applied=Object.freeze({...settings.filter.applied,...selection});
    settings.filter.draft={...settings.filter.draft,...selection};
    if(settings.sourceAuthoritative){const all=Object.fromEntries(Object.keys(settings.metadata.dimensions??{}).filter(axis=>!settings.sharedAxes.includes(axis)).map(axis=>[axis,ALL]));settings.filter.applied=Object.freeze({...settings.filter.applied,...all});settings.filter.draft={...settings.filter.draft,...all};settings.privateGroupExplicit=true;}
    if(changed)settings.filter.revision++;
    if(settings.projectKey==='GA'&&settings.localGrouping?.axis==='routingCohort'){
      settings.filter.applied=Object.freeze({...settings.filter.applied,population:ALL});
      settings.filter.draft={...settings.filter.draft,population:ALL};
      return null;
    }
    const groups=this.rankPrivateGroups(settings),declared=settings.metadata.initialSelections?.[settings.analysisKey]?.population;
    const single=settings.localGrouping?.axis==='population'&&settings.localGrouping.mode==='single';
    const invalid=single&&settings.filter.applied.population===ALL||settings.filter.applied.population!==ALL&&!groups.some(group=>group.value===settings.filter.applied.population);
    const chooseInitial=initial&&!settings.privateGroupExplicit&&(single||declared!==undefined&&normalizeFilterValue('population',declared)!==ALL);
    if(groups.length&&(invalid||chooseInitial)){
      const population=groups[0].value,previous=settings.filter.applied.population;
      settings.filter.applied=Object.freeze({...settings.filter.applied,population});
      settings.filter.draft={...settings.filter.draft,population};
      if(population!==previous)return invalid?'Analysis grouping updated for the selected data scope.':'Analysis grouping selected for the widest available coordinate coverage.';
    }
    return null;
  }
  localOptions(id,axis) {
    const settings=this.get(id).settings;
    if(!settings?.sourceSettings||settings.sharedAxes.includes(axis))return [];
    if(axis==='population')return [...(settings.localGrouping?.axis===axis&&settings.localGrouping.mode==='single'?[]:[{value:ALL,label:'All eligible native analysis groups'}]),...(settings.projectKey==='GA'?this.rankPrivateGroups(settings):this.privateGroups(settings))];
    const common=settings.sourceSettings.snapshot().applied;
    const selection=Object.fromEntries(Object.keys(common).map(key=>[key,settings.sharedAxes.includes(key)?common[key]:ALL]));
    const records=settings.filter.select(settings.filter.records,selection);
    const filter=new AnalysisSettings({projectKey:settings.projectKey,analysisKey:settings.analysisKey,metadata:{experiments:records}});
    return filter.options(axis);
  }
  setLocalDraft(id,axis,value) {
    this.assertActive();const settings=this.get(id).settings;
    if(!settings?.sourceSettings||settings.sourceAuthoritative||settings.sharedAxes.includes(axis))return false;
    if(!this.localOptions(id,axis).some(option=>option.value===value))return false;
    const changed=settings.setDraft(axis,value);if(changed&&axis==='population')settings.privateGroupExplicit=true;this.notify();return changed;
  }
  routingCohortOptions(id){
    const entry=this.get(id),workspace=entry.adapter?.workspace,settings=entry.settings;
    if(entry.definition.projectKey!=='GA'||entry.definition.analysisKey==='quantum-overview'||entry.definition.analysisKey==='quantum-explorer'||!workspace?.m||!settings)return [];
    const records=settings.filter.select(settings.filter.records,{...settings.filter.applied,population:ALL});
    return routingCohorts(workspace.m.bundle.collections,records,{view:workspace.m.view}).map(cohort=>({
      value:cohort.id,label:cohort.label,collections:[...cohort.collections],replays:[...cohort.replays],
      recordCount:cohort.recordCount,commonScales:[...cohort.commonScales],commonHorizons:[...cohort.commonHorizons],
      paired:cohort.paired,literalMedium:cohort.literalMedium}));
  }
  setRoutingCohort(id,value){
    this.assertActive();const entry=this.get(id),option=this.routingCohortOptions(id).find(item=>item.value===value);
    if(!option)return false;
    entry.routingCohort=value;entry.adapter.workspace.routingCohortId=value;this.notify();return true;
  }
  setRoutingReplayVisibility(id,mode,visible){
    this.assertActive();const entry=this.get(id),model=entry.adapter?.routingModel;
    if(entry.definition.projectKey!=='GA'||!model?.setReplayVisibility?.(mode,visible))return false;
    this.notify();return true;
  }
  setAllocatorGroup(id,value){
    this.assertActive();
    const entry=this.get(id),model=entry.adapter?.workspace?.scientific;
    if(entry.definition.analysisKey!=='learning'||!model?.controls.learningAllocators)return false;
    const changed=model.setState('learningAllocator',value);
    if(changed)this.notify();
    return changed;
  }

  // A source-list switch changes only data access. The public Model, analysis
  // definitions, settings lifecycle and approved Views remain the same.
  async replaceProjectClient(projectKey,client,{selection}={}) {
    this.assertActive();
    if(typeof client?.catalog!=='function'||typeof client?.open!=='function')throw new TypeError('Prepared client catalog/open access is required');
    const entries=[...this.entries.values()].filter(entry=>entry.definition.projectKey===projectKey);
    if(!entries.length)throw new RangeError('Unknown analysis project');
    this.projectSelections.delete(projectKey);
    for(const entry of entries){
      entry.generation++;this.release(entry);entry.client=client;entry.catalog=null;
      entry.status='idle';entry.error=null;entry.pendingReason=null;entry.pendingSelection=null;
      entry.dataset=null;entry.selectedDatasetId=null;entry.selectedRevision=null;
    }
    if(selection)this.setProjectSelection(projectKey,{datasetId:selection.datasetId,revision:selection.revision,row:selection});
    this.notify();
    if(this.get().definition.projectKey===projectKey)return this.open(this.activeId);
  }

  setProjectSelection(projectKey,{datasetId,revision=null,row=null},{keep=null}={}) {
    const previous=this.projectSelections.get(projectKey),pin=row?selectionPin(row):null;
    if(previous?.datasetId===datasetId&&previous.revision===revision&&(!pin||previous.pin===pin))return previous;
    const enrich=previous?.datasetId===datasetId&&previous.revision===null;
    const selection=enrich?Object.assign(previous,{revision,row,pin}):{datasetId,revision,row,pin};
    this.projectSelections.set(projectKey,selection);
    for(const entry of this.entries.values())if(entry.definition.projectKey===projectKey){
      const initialLoading=(!previous||enrich)&&entry.status==='loading'&&!entry.handle;
      if(entry!==keep&&!initialLoading){entry.generation++;this.release(entry);entry.status='idle';entry.error=null;entry.pendingReason=null;entry.pendingSelection=null;}
      entry.selectedDatasetId=datasetId;entry.selectedRevision=revision;
      const known=entry.catalog?.datasets.find(value=>value.datasetId===datasetId&&(!revision||value.revision===revision))??row;
      entry.dataset=known??null;
      if(entry!==keep&&!initialLoading&&known&&!known.purposes.includes(entry.definition.purpose)){
        if(!entry.catalog)entry.catalog={schema:'prepared-dataset-catalog/v1',datasets:[known],selectionOnly:true};
        else if(!entry.catalog.datasets.some(value=>value.datasetId===datasetId))entry.catalog={...entry.catalog,datasets:[...entry.catalog.datasets,known]};
        entry.status='pending';entry.pendingSelection=selection;
        entry.pendingReason='This exact prepared dataset has no available native view for '+(entry.definition.label??entry.id)+'. Pipeline selection is retained; no example or substitute observations have been loaded.';
      }
    }
    return selection;
  }

  release(entry) {
    if (entry.settings && entry.handle) entry.datasetSettings.set(JSON.stringify([entry.handle.metadata.datasetId,entry.handle.metadata.revision]),{...entry.settings.snapshot(),privateGroupExplicit:entry.settings.privateGroupExplicit===true});
    while (entry.datasetSettings.size > 1000) entry.datasetSettings.delete(entry.datasetSettings.keys().next().value);
    entry.controller?.abort();
    entry.explorer?.dispose();
    entry.analysis?.dispose();
    try { entry.adapter?.dispose?.(); }
    catch (error) { entry.cleanupError = errorInfo(error); }
    entry.controller = entry.handle = entry.settings = entry.analysis = entry.explorer = entry.adapter = null;
  }

  async open(id, {datasetId,revision,reuseCatalog=false,force=false} = {}) {
    this.assertActive();
    const entry = this.get(id),projectKey=entry.definition.projectKey;
    if(datasetId!==undefined){
      const known=entry.catalog?.datasets.find(row=>row.datasetId===datasetId&&(!revision||row.revision===revision));
      const previous=this.projectSelections.get(projectKey);
      this.setProjectSelection(projectKey,{datasetId,revision:revision??known?.revision??(previous?.datasetId===datasetId?previous.revision:null),row:known??(previous?.datasetId===datasetId?previous.row:null)});
    }
    let selection=this.projectSelections.get(projectKey);
    if(!force&&selection&&entry.handle&&['complete','empty'].includes(entry.status)&&entry.handle.metadata.datasetId===selection.datasetId&&entry.handle.metadata.revision===selection.revision&&(!selection.pin||selectionPin(entry.handle.metadata)===selection.pin))return entry;
    if(!force&&selection&&entry.status==='pending'&&entry.pendingSelection===selection)return entry;
    const generation = ++entry.generation;
    this.release(entry);
    const controller = entry.controller = new AbortController();
    const current = () => !this.disposed && entry.generation === generation && !controller.signal.aborted&&(!selection||this.projectSelections.get(projectKey)===selection);
    entry.status = 'loading'; entry.error = null; entry.pendingReason = null;entry.pendingSelection=null;
    this.notify();
    let adapter;
    try {
      const definition = entry.definition;
      let catalog;
      try {
        catalog = reuseCatalog===true&&!entry.catalog?.selectionOnly&&entry.catalog?.datasets.some(row=>row.datasetId===entry.selectedDatasetId) ? entry.catalog : await duringOpening(() => entry.client.catalog({purpose:definition.purpose,includeLegacy:false,signal:controller.signal}),controller.signal);
      } catch (error) {
        if (!current()) throw error;
        const retained=this.projectSelections.get(projectKey);entry.dataset=retained?.row??null;entry.selectedDatasetId=retained?.datasetId??null;entry.selectedRevision=retained?.revision??null;entry.status = 'pending';
        entry.pendingReason = `Required prepared products are not yet published or available through this catalog. ${error.message}`;
        this.notify(); return entry;
      }
      if (!current()) throw abortError();
      entry.catalog = catalog;
      selection=this.projectSelections.get(projectKey);
      const visible = catalog.datasets.filter(row => ['prepared','example'].includes(row.classification));
      const requested = datasetId ?? selection?.datasetId ?? entry.selectedDatasetId ?? catalog.defaultDatasetId;
      const selected = requested !== null && requested !== undefined ? visible.find(row => row.datasetId === requested&&(!selection?.revision||row.revision===selection.revision))
        : visible.find(row=>row.classification==='example') ?? visible[0];
      if (!selected) {
        entry.dataset = selection?.row??null;entry.selectedDatasetId=requested??null;entry.selectedRevision=selection?.revision??null;entry.status = 'pending';entry.pendingSelection=selection??null;
        if(selection?.row&&!catalog.datasets.some(row=>row.datasetId===requested))entry.catalog={...catalog,datasets:[...catalog.datasets,{...selection.row,integrationPending:true}]};
        entry.pendingReason = catalog.eligibility?.required ? catalog.eligibility.reason+' No eligible dataset is selected.' : requested === null || requested === undefined ? 'Required prepared pipelines are not yet published or available in this catalog. Source collections may still exist; standalone and legacy data cannot bypass preparation.' : 'The selected dataset is not available for this analysis in the permitted catalog. No substitute dataset was loaded.';
        this.notify(); return entry;
      }
      if(selection?.pin&&selectionPin(selected)!==selection.pin){entry.dataset=selected;entry.status='pending';entry.pendingSelection=selection;entry.pendingReason='The selected publication changed for this analysis. No substitute dataset or revision was loaded.';this.notify();return entry;}
      selection=this.setProjectSelection(projectKey,{datasetId:selected.datasetId,revision:selected.revision,row:selected},{keep:entry});
      entry.dataset = selected; entry.selectedDatasetId = selected.datasetId;
      entry.selectedRevision=selected.revision;
      this.notify();
      if(selected.integrationPending===true||!selected.purposes.includes(definition.purpose)){
        entry.status='pending';entry.pendingSelection=selection;entry.pendingReason='This exact prepared dataset has no available native view for '+definition.label+'. Pipeline selection is retained; no example or substitute observations have been loaded.';this.notify();return entry;
      }
      const handle = await duringOpening(() => entry.client.open(definition.purpose,{datasetId:selected.datasetId,revision:selected.revision,signal:controller.signal}),controller.signal);
      if (!current()) throw abortError();
      if (handle.metadata.datasetId !== selected.datasetId || handle.metadata.revision !== selected.revision) throw new Error('Catalog dataset identity or revision mismatch.');
      const actual = handle.metadata.preparation,expected = selected.preparation;
      const pipeline = selected.pipeline !== undefined;
      // The already-published R14 migration predates the classification field.
      // This exact historical source schema is legacy only, never preparation.
      const historicalLegacy = selected.classification === 'legacy' && handle.metadata.classification === undefined &&
        handle.metadata.sourceSchema === 'rcc-prepared-projections/v1' && actual === undefined;
      if ((!historicalLegacy && handle.metadata.classification !== selected.classification) || (selected.classification === 'prepared' &&
        (!actual || (pipeline ? canonical(actual)!==canonical(expected)||canonical(handle.metadata.pipeline)!==canonical(selected.pipeline)
          : ['status','masterRevision','recipeId'].some(key => actual[key] !== expected[key]) ||
          ['id','version'].some(key => actual.masterRef?.[key] !== expected.masterRef[key]))))) throw new Error('Catalog preparation provenance does not match the resolved dataset.');
      if (['id','version','sha256','digest'].some(key => Object.hasOwn(selected.publicationRef,key) && handle.metadata.publicationRef?.[key] !== selected.publicationRef[key])) throw new Error('Catalog publication reference does not match the resolved dataset.');
      if (handle.metadata.coverage?.recordCount !== selected.coverage.recordCount) throw new Error('Catalog coverage does not match the resolved dataset.');
      const saved = entry.datasetSettings.get(JSON.stringify([selected.datasetId,selected.revision]));
      const initial = saved?.applied ?? (Object.hasOwn(definition,'initial') ? definition.initial : handle.metadata.initialSelections?.[definition.id] ?? {});
      const settings = new AnalysisSettings({projectKey:definition.projectKey,analysisKey:definition.analysisKey,metadata:handle.metadata,initial});
      if (saved) {
        settings.filter.revision = saved.revision;
        for (const [axis,value] of Object.entries(saved.draft)) settings.setDraft(axis,value);
      }
      this.bindSourceSettings(entry,handle,settings,{saved});
      adapter = await duringOpening(() => definition.create({handle,settings,signal:controller.signal}),controller.signal,late => {
        try { late?.dispose?.(); } catch (cleanup) { entry.cleanupError = errorInfo(cleanup); this.notify(); }
      });
      if (!current()) {
        try { adapter?.dispose?.(); } catch (cleanup) { entry.cleanupError = errorInfo(cleanup); this.notify(); }
        adapter = null;
        throw abortError();
      }
      if (!adapter || typeof adapter.render !== 'function') throw new TypeError('Analysis adapter must provide a scientific renderer');
      entry.groupingNotice=this.syncSourceSettings(settings)??entry.groupingNotice;
      entry.handle = handle; entry.settings = settings; entry.adapter = adapter;
      if(projectKey==='GA'&&adapter.routingModel&&entry.definition.analysisKey.startsWith('quantum-')&&
        !['quantum-overview','quantum-explorer'].includes(entry.id)){
        const options=this.routingCohortOptions(id),chosen=options.find(option=>option.value===entry.routingCohort)??options[0];
        entry.routingCohort=chosen?.value??null;adapter.workspace.routingCohortId=entry.routingCohort;
        adapter.routingModel.configurePresentation({replayGrouping:settings.sourceSettings?.replayGrouping??'grouped',
          scaleGrouping:settings.sourceSettings?.scaleGrouping??'grouped',appliedReplay:settings.sourceSettings?.snapshot().applied.replay??ALL});
      }
      if(definition.analysisKey==='learning'&&adapter.workspace?.scientific?.family==='quantum-routing')adapter.workspace.scientific.setState('learningScaleMode',settings.sourceSettings?.scaleGrouping??'grouped');
      if(adapter.workspace?.scientific&&['learning','interactions'].includes(definition.analysisKey)){adapter.workspace.scientific.setState('hiddenReplays',defaultHiddenReplays(settings.sourceSettings));adapter.workspace.scientific.setState('replayGrouping',settings.sourceSettings?.replayGrouping??'separate');}
      const analysis = entry.analysis = new AnalysisObject({settings,reducer:adapter.reducer,maxRows:definition.maxRows ?? 500,batchSize:definition.batchSize ?? 32});
      entry.explorer = new AnalysisExplorer({analysis,referenceContext:{dataset:entry.dataset,metadata:handle.metadata},renderScientific:(snapshot,ui) => adapter.render(snapshot,ui),columns:adapter.columns,pageSize:definition.pageSize ?? 20,onChange:() => {
        if (!current()) return;
        const snapshot = analysis.snapshot();
        entry.status = snapshot.status; entry.error = snapshot.error;
        if (entry.explorer) this.notify();
      }});
      this.notify();
      await duringOpening(() => analysis.run(handle),controller.signal);
      if (!current()) throw abortError();
      if (analysis.snapshot().status === 'error') throw Object.assign(new Error(analysis.snapshot().error?.message ?? 'Analysis failed'),{name:analysis.snapshot().error?.name ?? 'Error'});
      return entry;
    } catch (error) {
      if (current()) {
        const assigned = entry.adapter === adapter;
        this.release(entry);
        entry.status = 'error'; entry.error = errorInfo(error);
        // Failed construction still releases an adapter's task-owned resources.
        if (!assigned && adapter) { try { adapter.dispose?.(); } catch (cleanup) { entry.cleanupError = errorInfo(cleanup); } }
        this.notify();
      }
      throw error;
    }
  }

  openAll() { this.assertActive(); return Promise.allSettled([...this.entries.keys()].map(id => this.open(id))); }
  selectDataset(id,datasetId) {
    this.assertActive();
    if (typeof datasetId !== 'string' || !datasetId.trim()) throw new TypeError('A dataset identity is required.');
    return this.open(id,{datasetId,reuseCatalog:true});
  }
  setShowLegacy(id,showLegacy) {
    this.assertActive();
    if (typeof showLegacy !== 'boolean') throw new TypeError('Legacy visibility must be boolean.');
    if (showLegacy) throw new Error('Legacy data cannot bypass prepared pipeline admission.');
    const entry = this.get(id);
    entry.showLegacy = showLegacy;
    if (!showLegacy && entry.dataset?.classification === 'legacy') entry.selectedDatasetId = null;
    // open releases the current analysis synchronously, before catalog I/O.
    return this.open(id,{force:true});
  }
  setDraft(id,axis,value) { this.assertActive(); const entry = this.get(id),settings=this.sourceSettings(id)??entry.settings; if (!settings) throw new Error('Analysis settings unavailable'); const changed = settings.setDraft(axis,value); this.notify(); return changed; }
  setReplayDraft(id,value){
    const entry=this.get(id),settings=this.sourceSettings(id)??entry.settings;if(!settings)return false;
    settings.draftReplayGrouping=value==='__all_grouped__'?'grouped':'separate';
    return this.setDraft(id,'replay',['__all_grouped__','__all_ungrouped__'].includes(value)?ALL:value);
  }
  setScaleDraft(id,value){
    const entry=this.get(id);
    const shared=this.sourceSettings(id);
    if(entry.definition.projectKey==='GA'&&shared){
      const all=value==='__all_grouped__'||value==='__all_ungrouped__';
      shared.draftScaleGrouping=value==='__all_ungrouped__'?'ungrouped':'grouped';
      return this.setDraft(id,'capacity',all?ALL:value);
    }
    if(entry.definition.analysisKey!=='learning'||entry.adapter?.workspace?.scientific?.family!=='quantum-routing')return false;
    const all=value==='__all_grouped__'||value==='__all_ungrouped__';
    entry.draftScaleGrouping=value==='__all_ungrouped__'?'ungrouped':'grouped';
    if(shared)shared.draftScaleGrouping=entry.draftScaleGrouping;
    return this.setDraft(id,'capacity',all?ALL:value);
  }
  async load(id = this.activeId,{applySource=true} = {}) {
    this.assertActive();
    const entry = this.get(id);
    if (!entry.analysis || !entry.handle) throw new Error('Analysis is not open');
    const shared=this.sourceSettings(id);
    if(!shared){
      const analysis=entry.analysis,handle=entry.handle,signal=entry.controller.signal;
      entry.settings.apply();return duringOpening(()=>analysis.run(handle),signal);
    }
    const selection=this.projectSelections.get(entry.definition.projectKey);
    if(applySource){shared.apply();shared.replayGrouping=shared.snapshot().applied.replay!==ALL?'separate':shared.draftReplayGrouping??shared.replayGrouping??'grouped';shared.draftReplayGrouping=shared.replayGrouping;
      shared.scaleGrouping=shared.draftScaleGrouping??shared.scaleGrouping??'grouped';shared.draftScaleGrouping=shared.scaleGrouping;
    }else entry.settings.apply();
    const scope=this.projectSettings.get(JSON.stringify([entry.definition.projectKey,selection.datasetId,selection.revision]));
    const generation=applySource?++scope.generation:scope.generation;
    const targets=applySource?[...this.entries.values()].filter(item=>item.definition.projectKey===entry.definition.projectKey&&item.analysis&&item.handle?.metadata.datasetId===selection.datasetId&&item.handle.metadata.revision===selection.revision):[entry];
    const runs=targets.map(async item=>{
      item.groupingNotice=this.syncSourceSettings(item.settings);
      if(item.definition.projectKey==='GA'&&item.adapter?.routingModel&&item.definition.analysisKey.startsWith('quantum-')&&
        !['quantum-overview','quantum-explorer'].includes(item.id)){
        const options=this.routingCohortOptions(item.id),chosen=options.find(option=>option.value===item.routingCohort)??options[0];
        item.routingCohort=chosen?.value??null;item.adapter.workspace.routingCohortId=item.routingCohort;
        item.adapter.routingModel.configurePresentation({replayGrouping:shared.replayGrouping??'grouped',
          scaleGrouping:shared.scaleGrouping??'grouped',appliedReplay:shared.snapshot().applied.replay});
      }
      if(item.adapter?.workspace?.scientific&&['learning','interactions'].includes(item.definition.analysisKey)){
        if(applySource){item.adapter.workspace.scientific.setState('hiddenReplays',defaultHiddenReplays(shared));item.adapter.workspace.scientific.setState('learningAllocator','__all__');}
        item.adapter.workspace.scientific.setState('replayGrouping',shared.replayGrouping??'separate');
      }
      if(item.definition.analysisKey==='learning'&&item.adapter?.workspace?.scientific?.family==='quantum-routing'){
        if(applySource)item.scaleGrouping=shared.scaleGrouping??'grouped';
        item.adapter.workspace.scientific.setState('learningScaleMode',shared.scaleGrouping??item.scaleGrouping??'grouped');
      }
      const analysis=item.analysis,handle=item.handle,signal=item.controller.signal;
      const snapshot=await duringOpening(()=>analysis.run(handle),signal);
      if(this.projectSelections.get(entry.definition.projectKey)!==selection||item.analysis!==analysis||scope.generation!==generation)throw abortError();
      return snapshot;
    });
    const results=await Promise.allSettled(runs),active=results[targets.indexOf(entry)];
    if(active?.status==='rejected')throw active.reason;
    return active?.value;
  }
  handleAction(id,action) {
    this.assertActive();
    const entry = this.get(id);
    if (!entry.explorer) throw new Error('Analysis explorer unavailable');
    const result = entry.explorer.handleAction(action);
    if (result === false && entry.adapter?.handleAction) {
      const handled = entry.adapter.handleAction(action);
      this.notify();
      return handled;
    }
    return result;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.entries.values()) { entry.generation++; this.release(entry); entry.status = 'disposed'; }
    this.projectSelections.clear();
    this.projectSettings.clear();
    this.onChange = () => {};
  }
}
