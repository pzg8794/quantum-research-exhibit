import {canonicalReferences,projectCanonicalRows} from './canonical-pipeline-references.mjs';
import {PipelineTracker,unknownPipelineWork,decodeWorkRecords} from './pipeline-work-queue.mjs';
import {validateStagePresentation} from './workflow-stage-presentation.mjs';
import {validateWorkflowReadiness} from './workflow-readiness.mjs';
import {pipelineNaming,pipelineDisplayName,preparedArtifactName,normalizePipelineFamily} from './pipeline-display-names.mjs';
import {historicalMasterRows,historicalWholePrepared,historicalComparisonRows} from './historical-pipeline-metadata.mjs';
import {referenceOnlyPipeline,catalogPipelineReferences} from './pipeline-record-references.mjs';
import {validatePipelineTableFacts} from './pipeline-table-facts.mjs';
import {crispPipelineSettings,crispPipelineLabel} from './crisp-table-sort.mjs';
import {FamilyPipelineClient} from './family-pipeline-client.mjs?v=portal-v2026.12.02.16';
import {familyStateRows} from './family-state-browser.mjs';
const folderType='application/vnd.google-apps.folder';
const copy=value=>structuredClone(value);
const validNumber=value=>/^[1-9]\d{0,8}$/.test(String(value));
const workflowStages=['allocators','experiments','models','evaluators'];
const workflowRepository='pzg8794/pipeline_runner';
const workflowMetadataSchema='pipeline-workflow-version/v2';
const workflowObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const workflowCounts=status=>{
  if(status===null)return null;
  const pairs=[...workflowStages.slice(0,3).map(stage=>status?.[stage]),...workflowStages.slice(0,3).map(stage=>status?.evaluators?.[stage])];
  if(!pairs.every(pair=>Number.isSafeInteger(pair?.completed)&&Number.isSafeInteger(pair?.expected)&&pair.completed>=0&&pair.expected>=pair.completed))throw new Error('Invalid registered workflow stage counts.');
  if(!workflowStages.slice(0,3).every(stage=>status.evaluators[stage].expected===status[stage].expected
    &&status.evaluators[stage].completed<=status[stage].completed))throw new Error('Registered evaluations exceed their declared workflow stage scope.');
  return pairs.map(pair=>[pair.completed,pair.expected]);
};
const workflowStageCountsMatch=(counts,expected,stage)=>{
  if(!workflowObject(counts))return false;
  const pairs=stage==='evaluators'?workflowStages.slice(0,3).map(key=>[counts[key],expected[key]]):[[counts,expected]];
  return pairs.every(([pair,registered])=>workflowObject(pair)&&pair.completed===registered.completed&&pair.expected===registered.expected);
};
const workflowReferenceValid=(reference,number)=>workflowObject(reference)&&reference.repository===workflowRepository&&/^[a-f0-9]{40}$/.test(reference.commit)&&/^[a-f0-9]{64}$/.test(reference.sha256)
  &&new RegExp(`^Pipeline${number}-(?:s[A-Za-z0-9_]+-)+v[1-9]\\d*$`).test(reference.tag)&&reference.path===`versions/${reference.tag}/WORKFLOW.md`;
const workflowReferenceKey=reference=>JSON.stringify(reference?[reference.repository,reference.commit,reference.tag,reference.path,reference.sha256]:null);
const pipelineReferenceValid=(reference,number,metadataSchema=false)=>reference===null||workflowObject(reference)&&/^[a-f0-9]{40}$/.test(reference.commit)&&/^[a-f0-9]{64}$/.test(reference.sha256)
  &&(reference.repository===`pzg8794/quantum-pipeline-${number}`&&reference.path==='PIPELINE.md'||metadataSchema&&reference.repository==='pzg8794/quantum-pipelines'&&reference.path===`Pipeline_${number}/INVENTORY.md`);
const pipelineReferenceKey=reference=>JSON.stringify(reference?[reference.repository,reference.commit,reference.path,reference.sha256]:null);
const validateWorkflowDetail=(data,number,entry)=>{
  const workflow=data?.workflow,metadataSchema=entry.detailSchema===workflowMetadataSchema;
  if(data?.schema!=='crisp-workflow-detail/v1'||data.pipelineNumber!==number||!workflowReferenceValid(data.reference,number)||workflowReferenceKey(data.reference)!==workflowReferenceKey(entry.latest)
    ||workflow?.schema!==(metadataSchema?workflowMetadataSchema:'pipeline-workflow-version/v1')||workflow.pipelineNumber!==number||!Array.isArray(workflow.nextActions)
    ||JSON.stringify(workflowCounts(workflow.stageStatus))!==JSON.stringify(workflowCounts(entry.stageStatus))
    ||workflow.pipelineRef!==undefined&&pipelineReferenceKey(workflow.pipelineRef)!==pipelineReferenceKey(entry.pipelineRef))throw new Error('Workflow detail identity or counts conflict with the pinned index.');
  if(metadataSchema&&![workflow.stageDocuments,data.stages].every(documents=>workflowObject(documents)&&Object.keys(documents).length===workflowStages.length&&workflowStages.every(stage=>Object.hasOwn(documents,stage))))throw new Error('Metadata workflows require all four pinned stage documents.');
  const nullCounts=workflow.stageStatus===null;
  for(const stage of workflowStages){
    const reference=workflow.stageDocuments?.[stage],document=data.stages?.[stage];
    const countsMatch=nullCounts?metadataSchema&&document?.counts===null:workflowStageCountsMatch(document?.counts,workflow.stageStatus[stage],stage);
    if(![`${stage}/${stage.slice(0,-1)}.md`,`${stage}/Pipeline${number}.md`].includes(reference?.path)||!/^[a-f0-9]{64}$/.test(reference?.sha256??'')||document?.schema!=='pipeline-stage-status/v1'||document.pipelineNumber!==number||document.stage!==stage
      ||!countsMatch||document.summary==null||!Array.isArray(document.artifacts)||!Array.isArray(document.nextActions))throw new Error('Workflow stage document identity does not match the pinned manifest.');
    if(!document.artifacts.every(artifact=>workflowObject(artifact)&&['id','name','kind','status'].every(key=>typeof artifact[key]==='string')&&(artifact.sha256==null||/^[a-f0-9]{64}$/.test(artifact.sha256))&&(artifact.url==null||typeof artifact.url==='string')))throw new Error('Invalid workflow artifact metadata.');
    if(document.presentation!==undefined)validateStagePresentation(document.presentation);
  }
  return data;
};
const scopeNotice='GitHub published metadata snapshot; no evaluator or prepared data was downloaded. Unsupported locations remain available in the legacy reference.';
const familyName=(...values)=>{for(const value of values){const text=typeof value==='string'?value:typeof value?.label==='string'?value.label:typeof value?.name==='string'?value.name:typeof value?.key==='string'?value.key:null;if(text?.trim()&&!/^(?:unknown|not recorded|unclassified)$/i.test(text.trim()))return normalizePipelineFamily(text.trim());}return 'Not recorded';};
const recordFamily=(entry,record,root)=>familyName(record?.family,record?.analysis_outputs?.[0]?.analysis_descriptor?.family,root?.record?.inventory?.recorded_group?.family,root?.record?.family,entry?.family);
const recordedBoolean=(...values)=>values.find(value=>typeof value==='boolean');
const preparedPublicationPath=item=>[item.publicationRef?.id,item.analysis_descriptor?.publicationRef?.id].find(value=>typeof value==='string'&&value.startsWith('quantum_data_lake/'));
const filterKeys=['runs','frames','family','allocator','environment','attack','scale','baseCapacity'];
const familyValues=value=>value==null||value==='all'||Array.isArray(value)&&(!value.length||value.includes('all'))?null:new Set((Array.isArray(value)?value:[value]).map(value=>String(normalizePipelineFamily(value)).toLowerCase()));
const hasFilter=params=>filterKeys.some(key=>key==='family'?familyValues(params.family)!==null:params[key]!=null&&params[key]!=='all');
const uniqueValues=items=>[...new Set(items.filter(value=>value!==null&&value!==undefined&&value!==''))].sort((first,second)=>String(first).localeCompare(String(second),undefined,{numeric:true}));
const indexedRows=entry=>{
  const index=entry.status?.queryIndex;if(!index)return [];
  const inventory=entry.status?.inventory_only===true&&entry.modules.DP===null;
  if(index.schema!=='crisp-pipeline-filter-index/v1'||(inventory?(index.source?.kind!=='management-inventory'||index.source?.path!==`Pipeline_${entry.pipelineId}/INVENTORY.md`):(index.source?.repository!==entry.modules.DP.repository||index.source?.commit!==entry.modules.DP.commit||index.source?.path!=='PIPELINE.md'))||!/^[a-f0-9]{64}$/.test(index.source?.sha256??'')||!Array.isArray(index.rows)||new Set(index.rows.map(row=>row.id)).size!==index.rows.length)throw new Error('Pipeline filter index does not match its pinned source.');
  const projection=canonicalReferences(entry),active=projection?new Set(projection.activeSourceIds):null;
  return index.rows.filter(row=>!active||active.has(row.id)).map(row=>({...row,family:normalizePipelineFamily(row.family),actualSavedRunCount:row.runs,tableMetadata:{family:normalizePipelineFamily(row.family),frames:row.frames},threats:Array.isArray(row.threats)?row.threats:[]}));
};
const enrichedArtifact=(root,kind,id,sha256)=>{
  const registry=root?.record?.artifact_metadata;if(!registry||!/^[a-f0-9]{64}$/.test(sha256??''))return null;
  if(!Array.isArray(registry))throw new Error('Invalid Git artifact metadata registry.');
  const expectedKind=kind==='raw'?'evaluator':'prepared',matches=registry.filter(candidate=>candidate?.kind===expectedKind&&String(kind==='raw'?candidate.provider_id:candidate.filename)===String(id));
  if(matches.some(candidate=>candidate.sha256!==sha256))throw new Error('Artifact metadata hash conflicts with the pinned pipeline record.');
  if(matches.length>1)throw new Error('Duplicate artifact metadata identity.');
  return matches[0]??null;
};
const verifiedFairnessReference=value=>workflowObject(value)&&value.status==='verified'
  &&typeof value.provider_id==='string'&&/^[A-Za-z0-9_-]+$/.test(value.provider_id)
  &&typeof value.storage_version==='string'&&value.storage_version.length>0
  &&/^[a-f0-9]{64}$/.test(value.content_sha256??'')&&Number.isSafeInteger(value.byte_length)&&value.byte_length>0;
const publishedFairnessLinks=(item,metadata)=>{
  const links=metadata?.fairness_source_refs;
  if(links===undefined||links===null)return null;
  const source=item.source_ref??item.original_evaluator_ref??item.sourceRef;
  const identity=['provider_id','storage_version','content_sha256','byte_length','drive_root_id','path','component','original_filename'];
  const exact=reference=>verifiedFairnessReference(reference)&&identity.every(key=>reference[key]===source?.[key]);
  if(links.schema!=='source-bound-fairness-links/v1'||!verifiedFairnessReference(source)
    ||source.provider_id!==item.provider_id||source.content_sha256!==item.sha256||source.byte_length!==item.bytes
    ||!['drive_root_id','path','component','original_filename'].every(key=>typeof source[key]==='string'&&source[key].length>0)
    ||!exact(metadata.sourceRef)||!exact(links.sourceRef)||!verifiedFairnessReference(links.receipt)
    ||!['outcomes','manifest','records','summary','sourceBinding'].every(key=>verifiedFairnessReference(links.artifacts?.[key]))
    ||!Number.isSafeInteger(links.population)||links.population<=0||links.validation?.sourceBound!==true
    ||links.validation?.savedStateOnly!==true||links.validation?.scientificExecutions!==0){
    throw new Error('Published fairness attachments do not match the exact saved evaluator and verified artifact receipts.');
  }
  return links;
};
const wholeMembership=({record,root})=>{
  const ids=root.record?.inventory?.physical_assigned_evaluator_ids,actual=record.evaluators.map(item=>item.provider_id),count=actual.length,coverage=record.coverage??{};
  return count>0&&Array.isArray(ids)&&ids.length===count&&ids.every(id=>typeof id==='string'&&id.length>0)&&actual.every(id=>typeof id==='string'&&id.length>0)
    &&new Set(ids).size===count&&new Set(actual).size===count&&actual.every(id=>ids.includes(id))&&coverage.expected_evaluators===count&&coverage.observed_evaluators===count;
};
const summarySnapshot=data=>{
  const projection=canonicalReferences(data.entry);if(projection&&projection.activeCount!==projection.originalCount)return {};
  const snapshot=data.root.record?.inventory?.summary_snapshot,ids=snapshot?.physical_assigned_evaluator_ids,actual=data.record.evaluators.map(item=>item.provider_id);
  if(!wholeMembership(data)||!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||!Array.isArray(ids)||ids.length!==actual.length
    ||new Set(ids).size!==actual.length||!actual.every(id=>ids.includes(id))||!/^[a-f0-9]{64}$/.test(snapshot.source?.sha256??'')
    ||typeof snapshot.source?.capturedAt!=='string'||!Number.isFinite(Date.parse(snapshot.source.capturedAt))
    ||!Array.isArray(snapshot.groups)||!Array.isArray(snapshot.allocatorFrames)||!Array.isArray(snapshot.levels)
    ||!Number.isSafeInteger(snapshot.exportsExcluded)||snapshot.exportsExcluded<0||!Number.isSafeInteger(snapshot.unparsedFiles)||snapshot.unparsedFiles<0
    ||!snapshot.groups.every(group=>group&&typeof group==='object'&&!Array.isArray(group)&&Number.isSafeInteger(group.evaluatorFiles)&&group.evaluatorFiles>=0
      &&['allocatorFrames','allocators','expectedAllocators','expectedThreats','frames','missingAllocators','missingCells','modeCoverage'].every(key=>group[key]==null||Array.isArray(group[key])))
    ||snapshot.groups.reduce((sum,group)=>sum+group.evaluatorFiles,0)!==actual.length)return {};
  const {groups,allocatorFrames,levels,exportsExcluded,unparsedFiles}=snapshot;
  return {groups,allocatorFrames,levels,exportsExcluded,unparsedFiles};
};
const preparationSnapshot=(data,rows)=>{
  const snapshot=data.root.record?.inventory?.preparation_snapshot;
  const result={preparationComplete:false};
  const projection=canonicalReferences(data.entry);
  if(projection&&projection.activeCount!==projection.originalCount)return {};
  if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))return result;
  const {eligibleEvaluatorFiles,queuedEvaluatorFiles,eligibleModeLabels,runCounts}=snapshot;
  if(Number.isSafeInteger(eligibleEvaluatorFiles)&&eligibleEvaluatorFiles>=0)result.eligibleEvaluatorFiles=eligibleEvaluatorFiles;
  if(Number.isSafeInteger(queuedEvaluatorFiles)&&queuedEvaluatorFiles>=0)result.queuedEvaluatorFiles=queuedEvaluatorFiles;
  if(Array.isArray(eligibleModeLabels))result.eligibleModeLabels=eligibleModeLabels;
  const recorded=Array.isArray(runCounts)&&runCounts.length>0&&runCounts.every(value=>Number.isSafeInteger(value)&&value>0)?new Set(runCounts):null;
  const actual=new Set(rows.map(row=>row.actualSavedRunCount));
  const runsMatch=recorded&&actual.size===recorded.size&&[...actual].every(value=>recorded.has(value));
  if(runsMatch)result.unsupportedPreparationRunCounts=[...actual].filter(value=>![1,3,5,10].includes(value));
  const preparedRefs=preparedMembers(data),sourceInventoryQualified=data.record.whole_prepared===true
    &&Number.isSafeInteger(data.record.coverage?.recorded_outcomes)&&data.record.coverage.recorded_outcomes>0
    &&(data.record.prepared_outputs??[]).some(output=>output.evaluators===rows.length&&output.outcomes===data.record.coverage.recorded_outcomes)
    &&rows.every(row=>preparedRefs.some(ref=>ref.provider_id===row.id&&ref.content_sha256===row.sha256Checksum&&ref.byte_length===row.size));
  result.preparationComplete=Boolean(wholeMembership(data)&&data.entry.status?.capture_complete===true&&rows.length>0&&rows.every(row=>row.tableMetadata.complete===true)
    &&Number.isSafeInteger(eligibleEvaluatorFiles)&&eligibleEvaluatorFiles===rows.length&&queuedEvaluatorFiles===0&&runsMatch
    &&result.unsupportedPreparationRunCounts.length===0&&((Array.isArray(eligibleModeLabels)&&eligibleModeLabels.length>0&&eligibleModeLabels.every(label=>label==='T'||label==='Tb'))||sourceInventoryQualified));
  return result;
};
const preparedMembers=data=>{
  const members=[];
  if(data.entry.status?.prepared!==true||!wholeMembership(data))return members;
  for(const output of [...(data.record.prepared_outputs??[]),...(data.record.analysis_outputs??[])]){
    const descriptor=output.analysis_descriptor,refs=descriptor?.pipeline?.memberRefs;
    if(!/^[a-f0-9]{64}$/.test(output.sha256??'')||!Number.isSafeInteger(output.bytes)||output.bytes<=0
      ||!/^sha256:[a-f0-9]{64}$/.test(output.revision??'')||descriptor?.revision!==output.revision
      ||descriptor?.classification!=='prepared'||!Array.isArray(refs)||refs.length!==output.evaluators||refs.length===0
      ||new Set(refs.map(ref=>ref?.provider_id)).size!==refs.length
      ||!refs.every(ref=>typeof ref?.provider_id==='string'&&ref.provider_id.length>0&&/^[a-f0-9]{64}$/.test(ref.content_sha256??'')&&Number.isSafeInteger(ref.byte_length)&&ref.byte_length>0))continue;
    members.push(...refs);
  }
  return members;
};
const validatedCoverageCounts=entry=>{
  const counts=entry.status?.tableMetadata?.coverageCounts;
  if(counts===undefined)return undefined;
  const index=entry.status?.queryIndex,source=counts?.source;
  if(counts?.schema!=='pipeline-y-coverage/v1'||typeof counts.scope!=='string'||!counts.scope.trim()
    ||source?.repository!==entry.modules?.DP?.repository||source?.commit!==entry.modules?.DP?.commit||source?.path!=='PIPELINE.md'
    ||!/^[a-f0-9]{64}$/.test(source?.sha256??'')||source.sha256!==index?.source?.sha256
    ||!Array.isArray(index?.rows)||!Number.isSafeInteger(counts.observedEvaluators)||counts.observedEvaluators<0||counts.observedEvaluators!==index.rows.length
    ||!['spectrum','fairness','complete','prepared'].every(key=>{
      const value=counts[key];return value&&Number.isSafeInteger(value.yes)&&Number.isSafeInteger(value.expected)&&Number.isSafeInteger(value.unknown)
        &&value.yes>=0&&value.yes<=counts.observedEvaluators&&value.expected>=counts.observedEvaluators
        &&value.unknown>=0&&value.unknown<=counts.observedEvaluators-value.yes;
    }))throw new Error('Published pipeline Y counts do not match their pinned source scope.');
  return copy(counts);
};

const sourceDocumentRows=data=>{
  if(data.entry.status?.inventory_only!==true){
    const documents=data.record.collected_source_documents??[];
    if(!Array.isArray(documents)||documents.length>256||new Set(documents.map(reference=>reference?.provider_id)).size!==documents.length)throw new Error('Bounded unique collected source documents required.');
    const imported=documents.map(reference=>{
      let url;try{url=new URL(reference?.url);}catch{throw new Error('Invalid collected source URL.');}
      const metadata=data.root.record?.artifact_metadata?.find(row=>row.provider_id===reference.provider_id&&row.sha256===reference.sha256);
      if(!metadata||metadata.bytes!==reference.bytes||metadata.filename!==reference.filename||!/^[A-Za-z0-9_-]+$/.test(reference.provider_id??'')||!/^[a-f0-9]{64}$/.test(reference.sha256??'')||!Number.isSafeInteger(reference.bytes)||reference.bytes<1||typeof reference.filename!=='string'||reference.filename.includes('/')||url.protocol!=='https:'||url.hostname!=='drive.google.com'||url.port||url.username||url.password||url.pathname!==`/file/d/${reference.provider_id}/view`)throw new Error('Exact collected source metadata required.');
      return {id:`git-source-document:${data.record.pipeline_id}:collected:${reference.provider_id}`,name:reference.filename,artifactKind:'source-document',documentKind:'collected-source',mimeType:reference.mime_type,component:'framework_state',dataStage:'metadata',path:reference.path,size:reference.bytes,sha256Checksum:reference.sha256,webViewLink:url.href,status:'listed',contentVerified:reference.contentVerified===true,tableMetadata:copy(reference.tableMetadata??{family:data.record.family}),sourceRecord:copy(reference)};
    });
    return [...historicalMasterRows(data),...historicalComparisonRows(data),...imported];
  }
  const references=data.record.data_preparation?.available_master_refs;
  if(references==null)return [];
  if(!Array.isArray(references)||references.length>16||new Set(references.map(reference=>reference?.provider_id)).size!==references.length)throw new Error('Bounded unique master references required.');
  if(references.length===0)return [];
  const number=String(data.record.pipeline_id);
  if(!validNumber(number)||!/^[A-Za-z0-9-]+\/quantum-pipelines$/.test(data.root.repository)||!/^[a-f0-9]{40}$/.test(data.root.commit)||!/^[a-f0-9]{64}$/.test(data.recordHash)||!Number.isSafeInteger(data.recordBytes)||data.recordBytes<1)throw new Error('Pinned source inventory identity required.');
  const rows=references.map(reference=>{
    let url;try{url=new URL(reference?.url);}catch{throw new Error('Invalid source master URL.');}
    if(typeof reference.provider_id!=='string'||!/^[A-Za-z0-9_-]+$/.test(reference.provider_id)||typeof reference.filename!=='string'||!reference.filename.endsWith('.csv')||reference.filename.includes('/')||!/^[a-f0-9]{64}$/.test(reference.sha256)||!Number.isSafeInteger(reference.bytes)||reference.bytes<1||url.protocol!=='https:'||url.hostname!=='drive.google.com'||url.port||url.username||url.password||url.pathname!==`/file/d/${reference.provider_id}/view`)throw new Error('Exact source master metadata required.');
    return {id:`git-source-document:${number}:master:${reference.provider_id}`,name:reference.filename,artifactKind:'source-document',documentKind:'existing-master',mimeType:'text/csv',component:'framework_state',dataStage:'metadata',path:reference.path,size:reference.bytes,sha256Checksum:reference.sha256,webViewLink:url.href,status:'listed',contentVerified:false,tableMetadata:{family:data.record.family},sourceRecord:copy(reference)};
  });
  rows.push({id:`git-source-document:${number}:inventory`,name:`Pipeline ${number} source inventory (INVENTORY.md)`,artifactKind:'source-document',documentKind:'source-inventory',mimeType:'text/markdown',component:'framework_state',dataStage:'metadata',path:`Pipeline_${number}/INVENTORY.md`,size:data.recordBytes,sha256Checksum:data.recordHash,webViewLink:`https://github.com/${data.root.repository}/blob/${data.root.commit}/Pipeline_${number}/INVENTORY.md`,status:'listed',contentVerified:false,tableMetadata:{family:data.record.family},sourceRecord:{provider:'github',repository:data.root.repository,commit:data.root.commit,path:`Pipeline_${number}/INVENTORY.md`,sha256:data.recordHash,bytes:data.recordBytes,analysis_admitted:false}});
  return rows;
};

export class GitPipelineCrispClient {
  constructor({fetch:request=globalThis.fetch,liveClient,familyClient,familyTableEnabled=false,familyPipelineScope=null,familyWorkflow=null}={}){
    this.request=request.bind(globalThis);this.liveClient=liveClient;this.catalogPromise=null;this.catalogExpires=0;this.records=new Map();this.inspections=new Map();this.selectedPipeline=null;
    this.familyClient=familyClient??new FamilyPipelineClient({fetch:request});
    this.familyTableEnabled=familyTableEnabled===true;
    this.familyStateSources=new Map();
    this.familyPipelineScope=familyPipelineScope;
    this.familyWorkflow=familyWorkflow;
    this.workflowRegistry=null;this.workflowDetails=new Map();this.tracker=null;this.statusRegistryPromise=null;this.statusRegistryExpires=0;this.statusRegistryError=null;
    this.tableFacts=new WeakMap();this.catalogEntries=new WeakMap();this.workflowRegistryRequest=0;this.statusRegistryListeners=new Set();
    this.fairnessPreflights=new Map();this.fairnessJobSources=new Map();
    this.workflowCatalogPromise=null;this.workflowCatalogExpires=0;
  }
  async currentFamilyCatalog(){
    const metadata=this.familyClient.metadata,generation=this.familyClient.generation,key='workflow:catalog';
    if(!metadata.requests.has(key)){
      const pending=this.familyWorkflow.catalog({refresh:generation>0});metadata.requests.set(key,pending);
      pending.catch(()=>{if(metadata.requests.get(key)===pending)metadata.requests.delete(key);});
    }
    const catalog=await metadata.requests.get(key);
    if(generation!==this.familyClient.generation)throw new Error('Family metadata changed; refresh metadata.');
    return catalog;
  }
  async get(endpoint,params={}){
    const query=new URLSearchParams(params),response=await this.request('/api/git-crisp/'+endpoint+(query.size?'?'+query:''),{credentials:'same-origin',cache:'no-store'});
    const text=await response.text();if(new TextEncoder().encode(text).length>2*1024*1024)throw new Error('Git metadata response exceeds its bounded size.');
    let result;try{result=JSON.parse(text);}catch{const error=new Error('Git metadata response is invalid.');error.status=response.status;throw error;}
    if(!response.ok){const error=new Error(result.error??'Git metadata request failed.');error.status=response.status;throw error;}return result;
  }
  async catalog(refresh=false){
    if(refresh||this.catalogExpires&&Date.now()>=this.catalogExpires){this.catalogPromise=null;this.catalogExpires=0;}
    if(!this.catalogPromise){const pending=this.get('catalog').then(data=>{
      if(data.schema!=='git-crisp-catalog/v1'||!Array.isArray(data.pipelines))throw new Error('Invalid Git pipeline catalog.');
      const pipelines=data.pipelines.filter(row=>validNumber(row.pipelineId)&&(['DC','DP','DM'].every(key=>row.modules?.[key]?.repository&&row.modules[key].commit)||['DC','DP','DM'].every(key=>row.modules?.[key]===null)&&(row.status?.inventory_only===true||row.record?.path===`Pipeline_${row.pipelineId}/PIPELINE.md`&&/^[a-f0-9]{64}$/.test(row.record.sha256)&&Number.isSafeInteger(row.record.bytes)&&row.record.bytes>0)));
      const entries=new Map();
      pipelines.forEach(entry=>{
        const key=String(entry.pipelineId);if(entries.has(key))throw new Error('Duplicate pipeline ID in Git catalog.');
        indexedRows(entry);this.pipelineTableFacts(entry);entries.set(key,entry);
      });
      if(this.catalogPromise===pending&&this.tracker?.revision!==data.commit){
        this.tracker=new PipelineTracker(pipelines.map(entry=>{
          const source=entry.status?.queryIndex?.source,projection=entry.status?.tracker;
          if(projection&&(!source||source.repository!==entry.modules.DP?.repository||source.commit!==entry.modules.DP?.commit||source.path!=='PIPELINE.md'))throw new Error('Tracker source must match the pinned canonical pipeline record.');
          return {pipelineId:entry.pipelineId,name:entry.status?.naming?.name??entry.name,source,projection};
        }),{revision:data.commit});
      }
      const catalog={...data,pipelines};this.catalogEntries.set(catalog,entries);
      if(this.catalogPromise===pending)this.catalogExpires=Date.now()+60000;
      return catalog;
    }).catch(error=>{if(this.catalogPromise===pending){this.catalogPromise=null;this.catalogExpires=0;}throw error;});this.catalogPromise=pending;}
    return this.catalogPromise;
  }
  async displayNamingCatalog(){
    if(!this.namingCatalogPromise||Date.now()>=this.namingCatalogExpires){
      this.namingCatalogExpires=Date.now()+60000;
      this.namingCatalogPromise=this.get('catalog').then(data=>{
        if(data.schema!=='git-crisp-catalog/v1'||!Array.isArray(data.pipelines))throw new Error('Invalid Git pipeline catalog.');
        return {pipelines:data.pipelines.filter(entry=>pipelineNaming(entry?.status?.naming,entry?.pipelineId))};
      }).catch(error=>{this.namingCatalogPromise=null;throw error;});
    }
    return this.namingCatalogPromise;
  }
  async pipelineNames(){
    const catalog=await this.catalog();
    return {periods:catalog.pipelines.filter(row=>validNumber(row?.pipelineId)&&!referenceOnlyPipeline(row)).map(row=>({key:'window:pipeline-'+row.pipelineId,label:pipelineDisplayName(row.pipelineId,row.status?.naming),pipelineName:pipelineNaming(row.status?.naming,row.pipelineId)?.name}))};
  }
  async workflowIndex(){
    const request=++this.workflowRegistryRequest;
    this.workflowRegistry=null;
    if(!this.liveClient)throw new Error('Workflow metadata service is not connected.');
    const data=await this.liveClient.call('workflow-index');
    if(data?.schema!=='crisp-workflow-index/v1'||data.repository!==workflowRepository||!/^[a-f0-9]{40}$/.test(data.commit)||!workflowObject(data.pipelines))throw new Error('Invalid workflow index identity.');
    for(const [key,entry] of Object.entries(data.pipelines)){
      const number=entry?.pipelineNumber;
      if(!Number.isSafeInteger(number)||!validNumber(number)||key!==`Pipeline ${number}`||!pipelineReferenceValid(entry.pipelineRef,number,entry.detailSchema===workflowMetadataSchema)
        ||entry.latest!==null&&!workflowReferenceValid(entry.latest,number)||!Array.isArray(entry.history)||!entry.history.every(reference=>workflowReferenceValid(reference,number))||!Array.isArray(entry.nextActions))throw new Error('Invalid pinned workflow index entry.');
      workflowCounts(entry.stageStatus);
      validateWorkflowReadiness(entry.readiness,entry.pipelineRef);
      if(entry.detailSchema!==undefined&&(entry.detailSchema!==workflowMetadataSchema||entry.latest===null||entry.pipelineRef===null))throw new Error('Metadata workflow details require pinned workflow and pipeline references.');
      if(entry.stageStatus!==null&&entry.latest===null)throw new Error('Workflow counts require an immutable version reference.');
    }
    if(request===this.workflowRegistryRequest)this.workflowRegistry=copy(data);
    return copy(data);
  }
  async workflowDetail(number){
    if(!Number.isSafeInteger(number)||!validNumber(number))throw new Error('Select a registered workflow number.');
    const index=this.workflowRegistry??await this.workflowIndex(),entry=index.pipelines[`Pipeline ${number}`];
    if(!entry?.latest||entry.stageStatus===null&&entry.detailSchema===undefined)return null;
    const identity=JSON.stringify([number,workflowReferenceKey(entry.latest),pipelineReferenceKey(entry.pipelineRef)]);
    if(!this.workflowDetails.has(identity))this.workflowDetails.set(identity,Promise.resolve().then(()=>this.liveClient.call('workflow-detail',{pipelineNumber:number}))
      .then(data=>copy(validateWorkflowDetail(data,number,entry))).catch(error=>{this.workflowDetails.delete(identity);throw error;}));
    return copy(validateWorkflowDetail(await this.workflowDetails.get(identity),number,entry));
  }
  async workflowCatalog({refresh=false}={}){
    if(this.workflowCatalogExpires&&(refresh||Date.now()>=this.workflowCatalogExpires))this.workflowCatalogPromise=null;
    if(!this.workflowCatalogPromise){
      this.workflowCatalogExpires=0;
      const pending=(async()=>{
        const catalog=await this.catalog(true),references=catalogPipelineReferences(catalog);
        const {sourceCollectionRows}=await import('./family-crisp-adapter.mjs');
        const collections=new Set(sourceCollectionRows(catalog).map(row=>String(row.legacyPipelineId)));
        const families=await this.familyClient.getFamilies({refresh:true});
        if(families.repository!==catalog.repository||families.commit!==catalog.commit)throw new Error('Family and numbered catalog revisions differ; waiting for a coherent refresh.');
        const index=await this.workflowIndex(),pipelines={},archivedPipelines={...index.pipelines};
        for(const entry of catalog.pipelines){
          const number=Number(entry.pipelineId),key=`Pipeline ${number}`;
          if(referenceOnlyPipeline(entry)||references[number]||collections.has(String(number))||this.pipelineTableFacts(entry)?.dataArtifacts===0)continue;
          pipelines[key]=index.pipelines[key]??{pipelineNumber:number,origin:'empty-template',status:index.emptyWorkflowTemplate?.status??'not-started',latest:null,pipelineRef:null,stageStatus:copy(index.emptyWorkflowTemplate?.stageStatus??null),templateRef:index.emptyWorkflowTemplate?.reference??null,history:[],nextActions:['Workflow has not started; empty template is not evidence of execution.']};
          delete archivedPipelines[key];
        }
        return {...index,pipelines,archivedPipelines,catalogRef:{repository:catalog.repository,commit:catalog.commit},familyRef:{repository:families.repository,commit:families.commit},retiredPipelineReferences:references};
      })().then(data=>{if(this.workflowCatalogPromise===pending)this.workflowCatalogExpires=Date.now()+60000;return data;})
        .catch(error=>{if(this.workflowCatalogPromise===pending){this.workflowCatalogPromise=null;this.workflowCatalogExpires=0;}throw error;});
      this.workflowCatalogPromise=pending;
    }
    return copy(await this.workflowCatalogPromise);
  }
  subscribeStatusRegistry(listener){
    if(typeof listener!=='function')throw new TypeError('Status registry listener must be a function.');
    this.statusRegistryListeners.add(listener);
    return ()=>this.statusRegistryListeners.delete(listener);
  }
  async loadStatusRegistry(refresh=false){
    if(!this.liveClient)return;
    if(refresh||this.statusRegistryExpires&&Date.now()>=this.statusRegistryExpires){this.statusRegistryPromise=null;this.statusRegistryExpires=0;}
    if(!this.statusRegistryPromise){
      const pending=this.workflowIndex().then(()=>{if(this.statusRegistryPromise===pending)this.statusRegistryError=null;})
        .catch(error=>{if(this.statusRegistryPromise===pending)this.statusRegistryError=error.message;})
        .then(()=>{
          if(this.statusRegistryPromise!==pending||this.workflowRegistryRequest!==request)return;
          this.statusRegistryExpires=Date.now()+60000;
          for(const listener of [...this.statusRegistryListeners]){
            try{Promise.resolve(listener({request})).catch(()=>{});}catch{}
          }
        });
      const request=this.workflowRegistryRequest;
      this.statusRegistryPromise=pending;
    }
    await this.statusRegistryPromise;
  }
  workflowStatus(entry){
    const registered=this.workflowRegistry?.pipelines?.[`Pipeline ${entry.pipelineId}`],source=entry.status?.queryIndex?.source;
    if(!registered?.stageStatus||!registered.latest||!source)return null;
    const reference=registered.pipelineRef,inventory=entry.status?.inventory_only===true;
    const repository=inventory?'pzg8794/quantum-pipelines':entry.modules?.DP?.repository;
    if(reference?.repository!==repository||reference.path!==source.path||reference.sha256!==source.sha256
      ||!inventory&&reference.commit!==source.commit)return null;
    return copy({reference:registered.latest,pipelineRef:reference,stageStatus:registered.stageStatus,origin:registered.origin,readiness:registered.readiness});
  }
  async pipeline(number){
    const catalog=await this.catalog(),entry=this.catalogEntries.get(catalog).get(String(number));
    void this.loadStatusRegistry();
    if(!entry)throw new Error('Pipeline is not registered in the Git catalog.');
    const inventory=entry.status?.inventory_only===true&&entry.modules.DP===null,module=inventory?{repository:catalog.repository,commit:catalog.commit}:entry.modules.DP;
    const identity=JSON.stringify([catalog.commit,String(number),module.repository,module.commit]);
    if(!this.records.has(identity))this.records.set(identity,(async()=>{
      const params={pipelineId:String(number),entity:inventory?'ROOT':'DP'},root=await this.get('browse',params);
      if(root.repository!==module.repository||root.commit!==module.commit||String(root.pipelineId)!==String(number))throw new Error('Pipeline Git revision changed; refresh the catalog.');
      const file=root.entries?.find(row=>row.path===(inventory?'INVENTORY.md':'PIPELINE.md')&&row.readable===true);if(!file||!/^[a-f0-9]{40}$/.test(file.sha??''))throw new Error('Pinned pipeline record or Git blob identity is unavailable.');
      const detail=await this.get('inspect',{...params,path:file.path});
      if(detail.repository!==root.repository||detail.commit!==root.commit||detail.path!==file.path||detail.bytes!==file.bytes||!/^([a-f0-9]{64})$/.test(detail.sha256??''))throw new Error('Pipeline record identity does not match the pinned Git tree.');
      const bytes=new TextEncoder().encode(detail.text);if(bytes.length!==detail.bytes)throw new Error('Pipeline record length mismatch.');
      const digest=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),value=>value.toString(16).padStart(2,'0')).join('');
      if(digest!==detail.sha256)throw new Error('Pipeline record hash mismatch.');
      {const prefix=new TextEncoder().encode('blob '+bytes.length+'\0'),blob=new Uint8Array(prefix.length+bytes.length);blob.set(prefix);blob.set(bytes,prefix.length);const treeHash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1',blob)),value=>value.toString(16).padStart(2,'0')).join('');if(treeHash!==file.sha)throw new Error('Pipeline record does not match its pinned Git blob.');}
      const blocks=[...detail.text.matchAll(/<!-- PIPELINE-QUERY-RECORD -->\s*```json\s*([\s\S]*?)\s*```/g)];if(blocks.length!==1)throw new Error('Expected exactly one pipeline query record.');
      const record=JSON.parse(blocks[0][1]);if(record.schema!=='quantum-pipeline-record/v1'||String(record.pipeline_id)!==String(number)||!Array.isArray(record.evaluators))throw new Error('Invalid pipeline query record.');
      if(entry.status?.queryIndex&&entry.status.queryIndex.source.sha256!==detail.sha256)throw new Error('Pipeline filter index record hash mismatch.');
      for(const item of record.evaluators)enrichedArtifact(root,'raw',item.provider_id,item.sha256);
      for(const item of [...(record.prepared_outputs??[]),...(record.analysis_outputs??[])])enrichedArtifact(root,'prepared',item.filename,item.sha256);
      const source={repository:detail.repository,commit:detail.commit,path:detail.path,sha256:detail.sha256};
      let executionPlan=record.executionPlan,completionRecords=record.completionRecords;
      if(record.workQueueRef!==undefined){
        const reference=record.workQueueRef;
        if(!reference||typeof reference.path!=='string'||!/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.md$/.test(reference.path)
          ||!/^[a-f0-9]{64}$/.test(reference.sha256??'')||!Number.isSafeInteger(reference.bytes)||reference.bytes<1||reference.bytes>1024*1024)throw new Error('Bounded version-relative work queue required.');
        const projectedReference=entry.status?.tracker?.work?.pendingRef;
        if(projectedReference&&['path','sha256','bytes'].some(key=>projectedReference[key]!==reference[key]))throw new Error('Catalog queue reference differs from the canonical pipeline.');
        const queue=await this.get('inspect',{...params,path:reference.path}),raw=new TextEncoder().encode(queue.text);
        const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',raw)),value=>value.toString(16).padStart(2,'0')).join('');
        if(queue.repository!==source.repository||queue.commit!==source.commit||queue.path!==reference.path
          ||queue.sha256!==reference.sha256||hash!==reference.sha256||queue.bytes!==reference.bytes||raw.length!==reference.bytes)throw new Error('Work queue does not match its pinned pipeline record.');
        const blocks=[...queue.text.matchAll(/<!-- PIPELINE-WORK-RECORDS -->\s*```json\s*([\s\S]*?)\s*```/g)];
        if(blocks.length!==1)throw new Error('Exactly one work-records block required.');
        ({executionPlan,completionRecords}=decodeWorkRecords(JSON.parse(blocks[0][1])));
      }
      if(this.tracker?.revision===catalog.commit&&(executionPlan!==undefined||!entry.status?.tracker)){
        const input={pipelineId:Number(number),name:entry.status?.naming?.name??entry.name,executionPlan,completionRecords,source};
        const calculated=new PipelineTracker([input],{revision:catalog.commit}).get(Number(number));
        const projected=entry.status?.tracker;
        if(projected&&(['expectedCount','verifiedCount','missingCount'].some(key=>projected.work[key]!==calculated.get('work')[key])
          ||Object.keys(calculated.components).some(axis=>['expectedCount','verifiedCount','missingCount','expected','verified','missing'].some(key=>JSON.stringify(projected.components[axis]?.[key])!==JSON.stringify(calculated.components[axis][key])))))throw new Error('Catalog tracker disagrees with its canonical queue.');
        this.tracker.entries.set(Number(number),calculated);
      }
      return {entry,root,record,identity,recordPath:detail.path,recordHash:detail.sha256,recordBytes:detail.bytes};
    })().catch(error=>{this.records.delete(identity);throw error;}));
    return this.records.get(identity);
  }
  pipelineTableFacts(entry){
    if(!this.tableFacts.has(entry))this.tableFacts.set(entry,validatePipelineTableFacts(entry.status?.tableFacts,entry));
    return this.tableFacts.get(entry);
  }
  metadata(entry,record,root){
    const status=entry.status??{};
    const explicit={...(status.tableMetadata??{}),...(entry?.tableMetadata??{}),...(root?.record?.tableMetadata??{}),...(record?.tableMetadata??{})};
    const declaredCounts=Array.isArray(explicit.runCounts)?[...new Set(explicit.runCounts.filter(value=>Number.isSafeInteger(value)&&value>0))]:[];
    const facts=this.pipelineTableFacts(entry);
    const savedRuns=record?.coverage?.saved_run_positions_per_evaluator,runs=facts?(facts.runs.length===1?facts.runs[0]:null):Number.isSafeInteger(savedRuns)&&savedRuns>0?savedRuns:Number.isSafeInteger(explicit.runs)&&explicit.runs>0?explicit.runs:declaredCounts.length===1?declaredCounts[0]:null;
    const runCounts=facts?copy(facts.runs):Number.isSafeInteger(savedRuns)&&savedRuns>0?[savedRuns]:declaredCounts.length?declaredCounts:runs==null?[]:[runs];
    const {eligibleEvaluatorFiles,preparedTargets,tableFacts,...safeExplicit}=explicit;
    const naming=pipelineNaming(status.naming,entry.pipelineId);
    const projection=canonicalReferences(entry);
    const workQueue=this.tracker?this.tracker.get(entry.pipelineId)?.get('work')??unknownPipelineWork():undefined;
    if(workQueue?.scope==='full-pipeline-matrix'){
      explicit.matrixDefinitionPending=false;
      safeExplicit.matrixDefinitionPending=false;
    }
    const workflowStatus=this.workflowStatus(entry);
    return {...safeExplicit,...(facts?{tableFacts:copy(facts),frames:copy(facts.frames)}:{}),pipelineName:naming?.name,familyName:normalizePipelineFamily(naming?.family),coverageCounts:projection?copy(projection.coverageCounts):validatedCoverageCounts(entry),family:familyName(record?.family,record?.analysis_outputs?.[0]?.analysis_descriptor?.family,naming?.family,explicit.family,recordFamily(entry,record,root)),runs,runCounts,spectrum:recordedBoolean(explicit.spectrum,record?.spectrum,root?.record?.spectrum,entry?.spectrum,status.spectrum),lifecycle:explicit.lifecycle??status.lifecycle??status.lifecycleCurrentCompleted,...(workQueue?{workQueue}:{}),...(workflowStatus?{workflowStatus}:{}),statusCountNotice:this.statusRegistryError,complete:explicit.matrixDefinitionPending===true?null:workQueue?workQueue.state==='unknown'?null:workQueue.state==='complete':status.capture_complete===true,fairness:status.fairness===true,prepared:status.prepared===true,running:'S',bases:{...explicit.bases,...(facts?{frames:facts.framesBasis,runs:'Source-bound run-count schedule lengths within saved sets; horizons are not independent repetitions.'}:{}),...(status.spectrum_basis?{spectrum:status.spectrum_basis}:{}),complete:workQueue?workQueue.state==='unknown'?workQueue.reason:'Canonical expected work minus unique source/receipt-verified completion keys.':status.scope_label??scopeNotice},scientificMatrixComplete:status.scientific_matrix_complete};
  }
  evaluatorSettings(item,indexed,fallbackFamily,enriched){
    if(indexed&&(indexed.id!==item.provider_id||indexed.sha256!==undefined&&indexed.sha256!==item.sha256
      ||indexed.bytes!==undefined&&indexed.bytes!==item.bytes))throw new Error('Evaluator settings index does not match the exact source identity.');
    const config={...enriched?.recorded_configuration,...Object.fromEntries(Object.entries(item.recorded_configuration??{}).filter(([,value])=>value!==null&&value!==undefined))},count=value=>Number.isSafeInteger(value)&&value>=0;
    const first=(values,valid)=>values.find(valid)??null;
    const named=value=>typeof value==='string'&&value.trim().length>0&&!/^(?:unknown|not recorded|unclassified|mixed(?: historical captures)?)$/i.test(value.trim());
    const runIds=item.saved_run_ids,savedRuns=Array.isArray(runIds)&&runIds.every(value=>typeof value==='string'&&value.trim().length>0||Number.isSafeInteger(value))
      &&new Set(runIds.map(String)).size===runIds.length?runIds.length:null;
    const runs=first([item.actual_saved_run_count,item.saved_counts?.actualCompletedRunCount,savedRuns,enriched?.actual_saved_run_count,indexed?.runs],count);
    const frames=first([indexed?.frames,config.base_frames,config.baseFrames,item.tableMetadata?.frames],value=>Number.isSafeInteger(value)&&value>=0);
    const family=familyName(...[indexed?.family,config.family,item.family,item.tableMetadata?.family,enriched?.tableMetadata?.family,fallbackFamily].filter(named));
    const baseCapacity=recordedBoolean(config.base_capacity,config.baseCapacity,config.is_base_t,item.base_capacity,indexed?.baseCapacity)??null;
    const replayEvidence=enriched?.replayEvidence??item.replayEvidence;
    if(replayEvidence!==undefined){
      const reference=replayEvidence.reviewRef,mode=value=>value===null||value==='T'||value==='Tb';
      if(replayEvidence.schema!=='saved-evaluator-replay-evidence/v1'||replayEvidence.sourceId!==item.provider_id
        ||replayEvidence.sourceSha256!==item.sha256||replayEvidence.sourceBytes!==item.bytes
        ||!mode(replayEvidence.declaredReplay)||!mode(replayEvidence.recordedRuntimeReplay)
        ||replayEvidence.conflict!==Boolean(replayEvidence.declaredReplay&&replayEvidence.recordedRuntimeReplay&&replayEvidence.declaredReplay!==replayEvidence.recordedRuntimeReplay)
        ||replayEvidence.allFileBytesAccountedFor!==true||replayEvidence.uniformCohortReplayValidated!==false
        ||reference?.repository!=='pzg8794/quantum-pipelines'||!/^[a-f0-9]{40}$/.test(reference.commit??'')
        ||reference.path!=='docs/code-review/EVALUATOR_REPLAY_SERIALIZATION.json'||!/^[a-f0-9]{64}$/.test(reference.sha256??''))throw new Error('Replay evidence does not match the exact inspected source and pinned review.');
      const equivalent=replayEvidence.capacityEquivalence;
      if(equivalent!==undefined&&(equivalent.kind!=='observed-base-horizon-capacity-equivalence'
        ||replayEvidence.declaredReplay!==null||replayEvidence.recordedRuntimeReplay!==null||replayEvidence.conflict
        ||!Number.isSafeInteger(equivalent.baseFrames)||equivalent.baseFrames<=0||equivalent.framesCount!==equivalent.baseFrames
        ||equivalent.recordedCapacity!==equivalent.baseFrames||runs!==1||equivalent.savedRunCount!==runs
        ||!Array.isArray(equivalent.observedOutcomeFrames)||equivalent.observedOutcomeFrames.length!==1||equivalent.observedOutcomeFrames[0]!==equivalent.baseFrames
        ||!Number.isSafeInteger(equivalent.observedModelResults)||equivalent.observedModelResults<1
        ||equivalent.scope!=='unscaled-capacity-at-observed-horizon-only'))throw new Error('Replay capacity equivalence does not match the sole observed base horizon.');
    }
    const replayBasis=replayEvidence?.conflict?'Conflicting saved evidence: declared '+replayEvidence.declaredReplay+'; recorded runtime '+replayEvidence.recordedRuntimeReplay+'. Neither establishes uniform cohort Replay.'
      :replayEvidence?.declaredReplay?'Declared '+replayEvidence.declaredReplay+' recovered from the verified saved configuration encoding; not filename inference.'
      :replayEvidence?.recordedRuntimeReplay?'Recorded runtime '+replayEvidence.recordedRuntimeReplay+' recovered from the verified saved capacity branch; original uniform cohort Replay is not established.'
      :replayEvidence?.capacityEquivalence?'Capacity-equivalent at the observed base horizon; original declaration unretained. One saved regime—not two executed modes. Both unscaled capacity formulas give '+replayEvidence.capacityEquivalence.baseFrames+'.'
      :replayEvidence?'Full-file inspection verified this source, but its equal base/frame/capacity values do not distinguish T from Tb. Additional source-linked evidence is required.':null;
    return {family,runs,frames,baseCapacity,...(replayEvidence?{replayEvidence:copy(replayEvidence)}:{}),
      allocator:first([config.allocator,config.allocator_id,item.allocator,indexed?.allocator],named),
      scale:first([config.scale,config.t_scale,item.scale,indexed?.scale],value=>typeof value==='number'&&Number.isFinite(value)&&value>0),
      bases:{family:indexed?.family&&named(indexed.family)?'Per-evaluator family in the exact source-ID, hash-bound query index.':enriched?.tableMetadata?.bases?.family??'Recorded source family; a mixed pipeline label is not an evaluator family.',
        allocator:'Per-evaluator allocator from the hash-bound source index or recorded configuration; no filename inference.',
        scale:'Per-evaluator scale from the hash-bound source index or recorded configuration; absent values remain unknown.',
        frames:Number.isSafeInteger(indexed?.frames)&&indexed.frames>=0?'Per-evaluator recorded frame setting in the hash-bound query index; not the filename identifier.':frames!==null?'Recorded evaluator configuration frame setting; not filename parsing or proof of execution.':'Recorded frame setting is unknown; no filename value is substituted.',
        runs:count(item.actual_saved_run_count)?'Per-evaluator actual saved run count.':count(item.saved_counts?.actualCompletedRunCount)?'Per-evaluator saved outcome roster completed-run count.':savedRuns!==null?'Unique per-evaluator saved run IDs; not the filename or configured schedule.':count(enriched?.actual_saved_run_count)?'Exact-source saved-content audit run count in the pinned Git artifact metadata.':count(indexed?.runs)?'Per-evaluator saved run count in the hash-bound query index.':'Actual saved run count is unknown; configured or filename run counts are not completed runs.',
        replay:replayBasis??(typeof baseCapacity==='boolean'?'Recorded per-evaluator replay setting from the hash-bound source index or saved configuration; not filename inference.':'Replay is not recorded in this evaluator source; no T/Tb value is inferred from its filename.')}};
  }
  preparedMetadata(data,item,enriched,sourceIndex=new Map()){
    const explicit={...item.analysis_descriptor?.tableMetadata,...item.tableMetadata,...enriched?.tableMetadata};
    const companions=(data.record.analysis_outputs??[]).filter(output=>output.revision===item.revision&&output.evaluators===item.evaluators&&output.outcomes===item.outcomes&&output.analysis_descriptor?.revision===item.revision);
    const companion=companions.length===1&&(data.record.prepared_outputs??[]).includes(item)?companions[0]:null;
    const historical=historicalWholePrepared(data,item)||Boolean(companion&&historicalWholePrepared(data,companion));
    const descriptor=item.analysis_descriptor??companion?.analysis_descriptor,pipeline=descriptor?.pipeline,coverage=pipeline?.coverage;
    const validated=descriptor?.classification==='prepared'&&descriptor.preparation?.status==='validated'&&descriptor.revision===item.revision
      &&/^sha256:[a-f0-9]{64}$/.test(item.revision??'')&&/^[a-f0-9]{64}$/.test(item.sha256??'')&&Number.isSafeInteger(item.bytes)&&item.bytes>0;
    const covered=validated&&coverage?.complete===true&&Number.isSafeInteger(item.evaluators)&&item.evaluators>0&&Number.isSafeInteger(item.outcomes)&&item.outcomes>0
      &&coverage.expectedMembers===item.evaluators&&coverage.observedMembers===item.evaluators&&coverage.expectedOutcomes===item.outcomes&&coverage.observedOutcomes===item.outcomes
      &&Array.isArray(pipeline.memberRefs)&&pipeline.memberRefs.length===item.evaluators
      &&pipeline.memberRefs.every(reference=>/^[a-f0-9]{64}$/.test(reference?.content_sha256??'')&&Number.isSafeInteger(reference.byte_length)&&reference.byte_length>0);
    const counts=historical?data.record.counts:null;
    const refs=pipeline?.memberRefs,members=Array.isArray(refs)&&refs.length>0&&new Set(refs.map(ref=>ref.provider_id)).size===refs.length?refs.map(ref=>{
      const row=sourceIndex.get(ref.provider_id);return row&&row.sha256Checksum===ref.content_sha256&&row.size===ref.byte_length?row:null;
    }):[];
    const bound=members.length===item.evaluators&&members.every(Boolean)?members:[];
    const derived={};
    if(bound.length){
      if(bound.every(row=>typeof row.tableMetadata?.family==='string'&&!/^(?:not recorded|unknown)$/i.test(row.tableMetadata.family))){const families=uniqueValues(bound.map(row=>row.tableMetadata.family));derived.family=families.length===1?families[0]:families;}
      if(bound.every(row=>Number.isSafeInteger(row.tableMetadata?.frames)||Array.isArray(row.tableMetadata?.frames)&&row.tableMetadata.frames.length>0))derived.frames=uniqueValues(bound.flatMap(row=>row.tableMetadata.frames));
      if(bound.every(row=>typeof row.baseCapacity==='boolean'))derived.replayModes=['T','Tb'].filter(mode=>bound.some(row=>(row.baseCapacity?'Tb':'T')===mode));
      if(bound.every(row=>Number.isSafeInteger(row.actualSavedRunCount)&&row.actualSavedRunCount>=0))derived.runCounts=uniqueValues(bound.map(row=>row.actualSavedRunCount));
      if(bound.some(row=>row.tableMetadata.spectrum===true))derived.spectrum=true;
      else if(bound.every(row=>row.tableMetadata.spectrum===false))derived.spectrum=false;
    }
    const declaredRuns=Number.isSafeInteger(pipeline?.runCount)?[pipeline.runCount]:undefined;
    const runCounts=uniqueValues((explicit.runCounts??counts?.runs??pipeline?.runCounts??declaredRuns??derived.runCounts??[]).filter(value=>Number.isSafeInteger(value)&&value>=0));
    const links=pipeline?.fairnessRefs;
    if(!historical&&!validated&&!runCounts.length&&!Object.keys(explicit).length)return undefined;
    return {...derived,...(historical?data.entry.status?.tableMetadata:{}),...explicit,
      ...(historical?{family:data.record.family,frames:copy(counts.frames),replayModes:copy(counts.modes),scales:copy(counts.scales),spectrum:recordedBoolean(explicit.spectrum,data.entry.status?.spectrum)}:{}),
      ...(runCounts.length?{runCounts,runs:runCounts.length===1?runCounts[0]:null}:{}),
      ...(validated?{prepared:true,complete:covered,running:'S',fairness:historical?data.entry.status?.fairness===true:Array.isArray(links)&&links.length>0&&links.every(verifiedFairnessReference)}:{}),
      bases:{...(bound.length?{family:'Families of exact provider-ID, hash and size-bound prepared members.',frames:'Recorded frame settings of exact bound evaluator sources; not all prepared observation horizons.',replay:'Replay modes of every exact bound evaluator source; not the containing pipeline.'}:{}),...explicit.bases,...(runCounts.length?{runs:'Saved run schedules in this exact prepared revision; not inferred from the product name.'}:{}),
        ...(validated?{complete:'Coverage of this prepared product only; not the current pipeline matrix.',prepared:'Validated preparation descriptor for this exact product revision.',fairness:'Verified fairness artifact references in this prepared descriptor.'}:{})}};
  }
  rows(data,{includeReferences=false}={}){
    const {entry,record,identity,root}=data;
    const indexedMap=new Map(indexedRows(entry).map(row=>[row.id,row]));
    if(includeReferences)for(const row of entry.status?.queryIndex?.rows??[])indexedMap.set(row.id,row);
    const projection=canonicalReferences(entry),activeIds=projection?new Set(projection.activeSourceIds):null,spectrumCounts=projection?.coverageCounts?.spectrum;
    const uniformSpectrum=spectrumCounts?.expected>0&&spectrumCounts.unknown===0?(spectrumCounts.yes===0?false:spectrumCounts.yes===spectrumCounts.expected?true:undefined):undefined;
    if(entry.status?.queryIndex&&entry.status.queryIndex.source.sha256!==data.recordHash)throw new Error('Evaluator settings index does not match the pinned source record hash.');
    const fairness=record.fairness_evidence??{},coverage=record.coverage??{},count=record.evaluators.length;
    const membershipVerified=wholeMembership(data);
    const fairnessAll=entry.status?.inventory_only!==true&&membershipVerified&&entry.status?.fairness===true&&((fairness.source_envelope_integrity_validated===true&&fairness.source_bound_summary_and_records_present===count&&fairness.expected_evaluators===count)||!record.fairness_evidence);
    const completeOutput=(record.prepared_outputs??[]).find(output=>output.evaluators===count&&output.outcomes===coverage.recorded_outcomes&&/^sha256:[a-f0-9]{64}$/.test(output.revision??'')&&/^[a-f0-9]{64}$/.test(output.sha256??''));
    const preparedAll=entry.status?.prepared===true&&membershipVerified&&Boolean(completeOutput);
    const preparedRefs=preparedMembers(data);
    const rows=record.evaluators.map(item=>{
      const config=item.recorded_configuration??{},id=String(item.provider_id??'');if(!id||!item.filename||!item.sha256)throw new Error('Evaluator source identity is incomplete.');
      const enriched=enrichedArtifact(root,'raw',id,item.sha256),settings=this.evaluatorSettings(item,indexedMap.get(id),recordFamily(entry,record,root),enriched),runs=settings.runs;
      const recordedThreats=Array.isArray(record.threats)&&record.threats.length?record.threats:item.threats;
      const expectedThreats=Array.isArray(recordedThreats)?[...new Set(recordedThreats.filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()))]:[],ids=item.saved_run_ids??[],observed=item.frames_per_threat_and_run??{};
      const detailedComplete=Number.isSafeInteger(runs)&&runs>0&&ids.length===runs&&new Set(ids).size===runs&&expectedThreats.length>0&&expectedThreats.every(threat=>ids.every(run=>Number.isSafeInteger(observed[threat]?.[run])&&observed[threat][run]>0));
      const saved=item.saved_counts,rewardRosterComplete=Number.isSafeInteger(runs)&&runs>0&&saved?.actualCompletedRunCount===runs&&expectedThreats.length>0&&expectedThreats.every(threat=>Array.isArray(saved.requiredThreats)&&saved.requiredThreats.includes(threat)&&ids.length===runs&&new Set(ids).size===runs&&ids.every(run=>saved.completeRunIdsPerThreat?.[threat]?.includes(run)));
      const complete=detailedComplete||rewardRosterComplete||(membershipVerified&&entry.status?.capture_complete===true&&(!item.frames_per_threat_and_run||!expectedThreats.length))||(entry.status?.inventory_only===true&&item.tableMetadata?.complete===true);
      const frames=settings.frames;
      const prepared=preparedAll||preparedRefs.some(ref=>ref.provider_id===id&&ref.content_sha256===item.sha256&&ref.byte_length===item.bytes);
      const fairnessLinks=publishedFairnessLinks(item,enriched),explicit={...(item.tableMetadata??{}),...(enriched?.tableMetadata??{})},metadata={...explicit,family:settings.family,runs,runCounts:runs==null?[]:[runs],frames,spectrum:recordedBoolean(explicit.spectrum,item.spectrum,activeIds?.has(id)?uniformSpectrum:undefined),fairness:Boolean(fairnessLinks)||fairnessAll||Boolean(item.fairness_source_refs),complete,prepared,running:'S',bases:{...explicit.bases,...settings.bases,...(activeIds?.has(id)&&uniformSpectrum!==undefined?{spectrum:'Source-hash-bound canonical inventory records the same Spectrum designation for every active evaluator; not a physical Spectrum-parameter measurement.'}:{}),complete:detailedComplete?'Per-evaluator saved run/threat metadata.':'Published whole-membership capture status; not an independent per-file run verification.',fairness:fairnessLinks?'Verified source-bound published fairness artifacts and receipt; original evaluator bytes are unchanged.':fairnessAll?'Published whole-membership fairness status.':'Source-bound item reference, if present.',prepared:preparedAll?'Published whole-membership prepared output.':prepared?'Exact source ID, hash and size in a pinned prepared product.':'No exact prepared product membership established for this source.'}};
      const attack=expectedThreats.length>1?'Multiple threats':expectedThreats[0]??config.attack_id;
      if(settings.replayEvidence)metadata.replayEvidence=settings.replayEvidence;
      const source=enriched?.sourceRef??item.sourceRef??item.original_evaluator_ref,asset=item.github_asset;
      const sourceVerified=source?.status==='verified'&&source.content_sha256===item.sha256&&source.provider_id===id;
      const assetVerified=asset?.verification==='github-server-sha256-readback'&&asset.sha256===item.sha256&&asset.bytes===item.bytes;
      const row={id,name:item.filename,path:enriched?.path??item.original_dated_path??source?.path??item.path??item.group??'',datedDirectory:enriched?.datedDirectory,component:'framework_state',dataStage:'raw',mimeType:'application/octet-stream',size:item.bytes,sha256Checksum:item.sha256,status:'saved',contentVerified:enriched?.contentVerified===true||sourceVerified||assetVerified,tableMetadata:metadata,sourceRecord:enriched?{...item,managementMetadata:enriched}:item,gitIdentity:identity,allocator:settings.allocator,environment:config.env_id??indexedMap.get(id)?.environment,attack,threats:expectedThreats,scale:settings.scale,baseCapacity:settings.baseCapacity,actualSavedRunCount:runs};
      if(rewardRosterComplete)row.tableMetadata.bases.complete='Verified saved scenario/run/model reward roster; physical frame traces are separately qualified.';
      if(enriched?.duplicateReview)row.duplicateReview=copy(enriched.duplicateReview);
      return row;
    });
    const projected=projectCanonicalRows(entry,rows,data.recordHash);
    if(includeReferences)return rows.map(row=>({...row,sourceRecord:{...row.sourceRecord,
      referenceConsolidation:copy(projection?.aliases.find(alias=>alias.source.id===row.id)??null),
      retainedAliases:copy(projection?.incomingAliases.filter(alias=>alias.canonical.id===row.id)??[])}}));
    projected.forEach(row=>this.inspections.set(row.id,row));return projected;
  }
  async familySourceMetadata(metadata){
    const originals=new Map();
    for(const row of metadata.sourceRows){
      const source=row.sourceRecord,number=String(source.legacyPipelineId??'');
      if(!validNumber(number))continue;
      if(!originals.has(number)){
        try{
          const data=await this.pipeline(number);
          originals.set(number,{rows:this.rows(data,{includeReferences:true}),reference:{repository:data.root.repository,commit:data.root.commit,path:data.entry.status?.inventory_only?`Pipeline_${number}/${data.recordPath}`:data.recordPath,sha256:data.recordHash}});
        }catch(error){originals.set(number,{error:error.message});}
      }
      const original=originals.get(number),matches=original.rows?.filter(candidate=>candidate.id===source.provider_id&&candidate.sha256Checksum===source.sha256&&candidate.size===source.bytes)??[];
      if(matches.length!==1){row.projectionNotice=original.error??'Exact original provider/hash/length projection unavailable; retained child source metadata only.';continue;}
      const projected=matches[0];
      for(const field of ['tableMetadata','path','datedDirectory','allocator','environment','attack','threats','scale','baseCapacity','actualSavedRunCount','duplicateReview'])if(projected[field]!==undefined)row[field]=copy(projected[field]);
      row.originalPipelineNumber=Number(number);row.projectedMetadataRef=copy(original.reference);
      row.artifactKind='evaluator';row.isEvaluator=true;
      row.originalProjection=copy(projected.sourceRecord);
    }
    return metadata;
  }
  filter(rows,params){
    const families=familyValues(params.family);
    const fields={runs:row=>row.actualSavedRunCount,frames:row=>row.tableMetadata.frames,family:row=>row.tableMetadata.family,allocator:row=>row.allocator,environment:row=>row.environment,attack:row=>row.attack,scale:row=>row.scale,baseCapacity:row=>row.baseCapacity};
    return rows.filter(row=>Object.entries(fields).every(([key,get])=>key==='family'?!families||(Array.isArray(get(row))?get(row):[get(row)]).some(value=>families.has(String(value).toLowerCase())):params[key]==null||params[key]==='all'||String(get(row)).toLowerCase()===String(params[key]).toLowerCase()||(key==='attack'&&row.threats.some(threat=>threat.toLowerCase()===String(params[key]).toLowerCase()))));
  }
  async fairnessSource(number,source){
    if(!validNumber(number))throw new Error('Select a registered pipeline for fairness preflight.');
    const catalog=await this.catalog(),entry=catalog.pipelines.find(row=>String(row.pipelineId)===String(number));
    const facts=entry&&this.pipelineTableFacts(entry);
    if(!facts||facts.fairness.yes>=facts.fairness.expected)throw new Error('No source-bound numeric fairness deficit is recorded for this pipeline.');
    if(!workflowObject(source)||!['kind','repository','commit','path','sha256'].every(key=>source[key]===facts.source[key]))throw new Error('Fairness source changed; refresh the pipeline before preflight.');
    const inventory=source.kind==='management-inventory';
    const reference={repository:inventory?catalog.repository:source.repository,commit:inventory?catalog.commit:source.commit,path:source.path,sha256:source.sha256};
    if(!/^[\w.-]+\/[\w.-]+$/.test(reference.repository??'')||!/^[a-f0-9]{40}$/.test(reference.commit??'')||!/^[a-f0-9]{64}$/.test(reference.sha256??''))throw new Error('An exact Git source pin is required for fairness preflight.');
    return {sourceRef:reference,gitMissingFairness:facts.fairness.expected-facts.fairness.yes};
  }
  fairnessPublicationRetry(plan,gitMissingFairness){
    return plan?.action==='reconcile-publication'&&plan.publicationOnly===true&&plan.publicationRequired===true
      &&plan.missingFairness===0&&Number.isSafeInteger(gitMissingFairness)&&gitMissingFairness>0&&plan.gitMissingFairness===gitMissingFairness
      &&Array.isArray(plan.targetSourceRefs)&&plan.targetSourceRefs.length===0&&Array.isArray(plan.reuseSourceRefs)
      &&plan.reuseSourceRefs.length>0&&plan.reuseSourceRefs.every(verifiedFairnessReference)
      &&plan.workSourceSets===plan.reuseSourceRefs.length&&Number.isSafeInteger(plan.linkedFairness)&&plan.linkedFairness>=plan.workSourceSets;
  }
  async fairnessPreflight(params){
    if(!this.liveClient)throw new Error('The local saved-state fairness service is not connected.');
    const number=String(params.pipelineNumber??'');this.fairnessPreflights.delete(number);
    const {sourceRef:source,gitMissingFairness}=await this.fairnessSource(number,params.sourceRef);
    const plan=await this.liveClient.call('fairness-generation-plan',{pipelineNumber:number,sourceRepository:source.repository,sourceCommit:source.commit,sourcePath:source.path,sourceSha256:source.sha256});
    if(pipelineReferenceKey(plan.sourceRef)!==pipelineReferenceKey(source)||String(plan.pipelineNumber)!==number
      ||plan.savedStateOnly!==true||plan.fairnessRequested!==true||plan.targetMissingOnly!==true
      ||!['native-saved-evaluator','historical-csv'].includes(plan.sourceKind)||typeof plan.restorationRequired!=='boolean'
      ||!Array.isArray(plan.targetSourceRefs)||!plan.targetSourceRefs.every(workflowObject)
      ||typeof plan.canGenerate!=='boolean'||!Array.isArray(plan.blockers)||!plan.blockers.every(value=>typeof value==='string')
      ||!Number.isSafeInteger(plan.evaluatorFiles)||plan.evaluatorFiles<0||!Number.isSafeInteger(plan.missingFairness)
      ||plan.missingFairness<0||plan.missingFairness>plan.evaluatorFiles)throw new Error('Source-bound fairness preflight identity or safety boundary changed.');
    const reconciliation=this.fairnessPublicationRetry(plan,gitMissingFairness);
    if((plan.publicationOnly===true||plan.action==='reconcile-publication')&&!reconciliation
      ||plan.canGenerate&&plan.missingFairness===0&&!reconciliation)throw new Error('Fairness publication retry requires explicit verified reuse and the matching Git deficit.');
    this.fairnessPreflights.set(number,{plan:copy(plan),gitMissingFairness});return copy(plan);
  }
  async dispatchFairness(body){
    const number=String(body.pipelineNumber??''),admitted=this.fairnessPreflights.get(number),plan=admitted?.plan;
    if(!this.liveClient||!plan?.canGenerate||plan.blockers.length||plan.missingFairness<=0&&!this.fairnessPublicationRetry(plan,admitted.gitMissingFairness)
      ||pipelineReferenceKey(body.sourceRef)!==pipelineReferenceKey(plan.sourceRef))throw new Error('A matching successful saved-state fairness preflight is required.');
    this.fairnessPreflights.delete(number);
    if(!this.liveClient.config)await this.liveClient.call('config');
    const job=await this.liveClient.call('generate-numbered-pipeline-fairness',{}, {pipelineNumber:number,sourceRef:copy(plan.sourceRef)});
    if(typeof job.id!=='string'||!job.id||String(job.pipelineNumber)!==number||job.kind!=='fairness-generation'
      ||job.analysisReady!==false||pipelineReferenceKey(job.sourceRef)!==pipelineReferenceKey(plan.sourceRef))throw new Error('Fairness job does not match its admitted Git source.');
    this.fairnessJobSources.set(job.id,copy(plan.sourceRef));return job;
  }
  async call(operation,params={},body){
    if(operation==='family-state-items'){
      if(body!==undefined)throw new Error('State inventory is read-only.');
      const row=this.familyClient.metadata.workflowRows.get(params.id),kinds=['evaluators','experiments','models'];
      if(!row||!kinds.includes(params.type)||!Number.isSafeInteger(params.cursor??0)||(params.cursor??0)<0)throw new Error('Select a registered state view.');
      const selected=row.workflowSelection,query=new URLSearchParams({pipeline:`Pipeline_${selected.pipelineNumber}`,version:row.reference.commit,
        execution:selected.execution,kind:params.type,cursor:String(params.cursor??0)});
      const response=await this.request('/api/tae-state-inventory?'+query,{credentials:'same-origin',cache:'no-store'});
      const text=await response.text();if(new TextEncoder().encode(text).length>8*1024*1024)throw new Error('State metadata exceeds its bounded size.');
      let result;try{result=JSON.parse(text);}catch{throw new Error(`State inventory unavailable (${response.status}).`);}
      if(!response.ok)throw new Error(result.error??`State inventory unavailable (${response.status}).`);
      if(!['loading','ready','error'].includes(result.status)||!Array.isArray(result.items)||result.items.length>100)throw new Error('Bounded state inventory required.');
      const sourceKind={evaluators:'evaluator',experiments:'experiment-runner',models:'model-state'}[params.type];
      const items=result.items.map(item=>{
        if(typeof item.id!=='string'||typeof item.name!=='string'||!Number.isSafeInteger(item.size)||item.size<=0||!Array.isArray(item.storage)
          ||!item.storage.length||!item.storage.every(provider=>['Git','Drive','Local','Server'].includes(provider)))throw new Error('Exact saved item metadata required.');
        const id=`family-native:${params.type}:${item.id}`;
        const value={...copy(item),id,kind:'family-source',sourceKind,nativeStateItem:true,tableMetadata:{family:row.family},
          sha256Checksum:item.sha256??item.gitRef?.sha256??item.driveRef?.content_sha256,mimeType:'application/octet-stream'};
        this.familyStateSources.set(id,value);return value;
      });
      return {...result,items};
    }
    if(operation==='family-child'&&params.id!==undefined){
      if(body!==undefined)throw new Error('Family metadata operations are read-only.');
      const metadata=this.familyClient.metadata,row=metadata.workflowRows.get(params.id);
      if(!row||!this.familyWorkflow)throw new Error('Select a current registered pipeline view.');
      const {currentFamilyWorkflowMetadata}=await import('./family-workflow-adapter.mjs?v=portal-v2026.12.02.16');
      const generation=this.familyClient.generation,selection=row.workflowSelection;
      const key=`workflow:${selection.pipelineNumber}:${row.reference.commit}:${selection.execution}`;
      if(!metadata.requests.has(key)){
        const pending=this.familyWorkflow.read(selection.pipelineNumber,selection.execution,row.reference);
        metadata.requests.set(key,pending);
        pending.catch(()=>{if(metadata.requests.get(key)===pending)metadata.requests.delete(key);});
      }
      const document=await metadata.requests.get(key);
      if(generation!==this.familyClient.generation)throw new Error('Family metadata changed; refresh metadata.');
      return currentFamilyWorkflowMetadata(row,document);
    }
    if(operation==='family-state'){
      if(body!==undefined)throw new Error('State inspection is read-only.');
      const row=this.familyStateSources.get(params.id);
      if(!row||familyStateRows({sourceRows:[row]},params.type).length!==1)throw new Error('Select a registered state item from this family pipeline.');
      if(row.nativeStateItem){
        const drive=row.driveRef?.provider_id??row.driveRef?.id;
        return {metadata:copy(row),contentVerified:false,canPrepare:false,canRegister:false,
          notice:'Recorded saved-state metadata only. No serialized state was downloaded or executed.',preview:JSON.stringify(row,null,2),
          ...(/^[A-Za-z0-9_-]+$/.test(drive??'')?{driveFileURL:`https://drive.google.com/file/d/${drive}/view`}:{})};
      }
      if(params.type==='experiments')throw new Error('This family index has no connected Git/Drive experiment-state item resolver. No state was loaded.');
      const reference=row.sourceRecord?.originalRef??row.sourceRecord?.sourceRef??row.sourceRecord?.source?.original_evaluator_ref;
      const providerId=row.sourceIdentity?.providerId;
      if(!/^[A-Za-z0-9_-]+$/.test(providerId??'')||!/^[a-f0-9]{64}$/.test(row.sha256Checksum??'')
        ||!Number.isSafeInteger(row.size)||row.size<=0||reference?.provider_id!==providerId
        ||(reference.content_sha256??reference.sha256)!==row.sha256Checksum
        ||(reference.byte_length??reference.bytes)!==row.size)throw new Error('Exact Drive state identity, hash and length are required.');
      if(!this.liveClient)throw new Error('The existing Drive item reader is unavailable.');
      const component=params.type==='models'?'model_state':'framework_state';
      let result;
      try{result=await this.liveClient.call('inspect',{component,id:providerId});}
      catch(error){return {metadata:copy(row),contentVerified:false,canPrepare:false,canRegister:false,
        notice:'Drive item read unavailable: '+error.message+' Showing its pinned reference only; state bytes were not loaded.',
        preview:JSON.stringify(row.sourceRecord,null,2),driveFileURL:`https://drive.google.com/file/d/${providerId}/view`};}
      if(result.metadata?.id!==providerId)throw new Error('Drive item identity changed.');
      return {...result,canPrepare:false,canRegister:false,contentVerified:false,
        driveFileURL:`https://drive.google.com/file/d/${providerId}/view`};
    }
    if(body!==undefined&&['prepare-numbered-pipeline','generate-numbered-pipeline-fairness','run-pipeline'].includes(operation)){
      const catalog=await this.catalog(),entry=this.catalogEntries.get(catalog).get(String(body.pipelineNumber));
      if(entry?.status?.family_reconciliation!==undefined)throw new Error('Reference-only source collection: aggregate dispatch is disabled. Use an independently verified assigned-child scope.');
    }
    if(['source-collections','family-table','family-children','family-child'].includes(operation)){
      if(body!==undefined)throw new Error('Family metadata operations are read-only.');
      const adapter=await import('./family-crisp-adapter.mjs?v=portal-v2026.12.02.14');
      if(operation==='source-collections')return {items:adapter.sourceCollectionRows(await this.catalog())};
      if(operation==='family-table'){
        let families;
        try{
          families=await this.familyClient.getFamilies({refresh:params.refresh==='true'});
        }catch(error){return {items:[],sourceCollections:[],error:error.message};}
        let sourceCollections=[],sourceCollectionsNotice=null;
        try{sourceCollections=adapter.sourceCollectionRows(await this.get('catalog'));}
        catch(error){sourceCollectionsNotice='Original numbered references unavailable: '+error.message;}
        let items=adapter.familyTableRows(families),currentWorkflowNotice=null;
        if(this.familyWorkflow){
          try{
            const catalog=await this.currentFamilyCatalog();
            const {currentFamilyWorkflowRows,currentFamilySummary}=await import('./family-workflow-adapter.mjs?v=portal-v2026.12.02.16');
            items=items.map(row=>({...row,...currentFamilySummary(currentFamilyWorkflowRows(catalog,row.family))}));
          }catch(error){currentWorkflowNotice=error.message;}
        }
        return {items,sourceCollections,sourceCollectionsNotice,currentWorkflowNotice,
          review:families.review?{...families.review,repository:families.repository,commit:families.commit}:null};
      }
      if(operation==='family-children'){
        if(this.familyWorkflow){
          const metadata=this.familyClient.metadata,catalog=await this.familyClient.getFamilies();
          if(!Object.hasOwn(catalog.families,params.family))throw new Error('Family is not registered in this catalog.');
          const current=await this.currentFamilyCatalog();
          const {currentFamilyWorkflowRows}=await import('./family-workflow-adapter.mjs?v=portal-v2026.12.02.16');
          const items=currentFamilyWorkflowRows(current,params.family);
          for(const row of items)metadata.workflowRows.set(row.id,copy(row));
          return {items,reference:copy(catalog.families[params.family])};
        }
        const detail=await this.familyClient.getFamily(params.family);
        let items=adapter.familyChildRows(detail);
        if(this.familyPipelineScope){
          const active=new Set(await this.familyPipelineScope()),visible=[];
          for(const item of items){
            const child=await this.familyClient.getPipeline(item.family,item.variant,item.key);
            if(Object.values(child.record.legacyRecords).some(record=>active.has(Number(record.pipelineNumber))))visible.push(item);
          }
          items=visible;
        }
        return {items,review:copy(detail.record.review),reference:copy(detail.reference)};
      }
      const generation=this.familyClient.generation,family=await this.familyClient.getFamily(params.family);
      const detail=await this.familyClient.getPipeline(params.family,params.variant,params.key);
      if(generation!==this.familyClient.generation||['repository','commit'].some(field=>detail.reference[field]!==undefined&&detail.reference[field]!==family.reference[field]))throw new Error('Family child ancestry changed; refresh metadata.');
      detail.reference={...detail.reference,repository:family.reference.repository,commit:family.reference.commit};
      const pinned=adapter.familyChildMetadata(detail,{projectEvaluatorSettings:this.evaluatorSettings.bind(this)});
      const metadata=params.sourceProjection==='pinned'?pinned:await this.familySourceMetadata(pinned);
      if(generation!==this.familyClient.generation)throw new Error('Family metadata changed during source projection; refresh metadata.');
      for(const row of metadata.sourceRows)this.familyStateSources.set(row.id,copy(row));
      return metadata;
    }
    if(operation==='generate-numbered-pipeline-fairness'&&body!==undefined)return this.dispatchFairness(body);
    if(body!==undefined){if(!this.liveClient||!['prepare-numbered-pipeline','generate-numbered-pipeline-fairness','run-pipeline'].includes(operation))throw new Error('This operation is unavailable in the Git metadata provider.');if(!this.liveClient.config)await this.liveClient.call('config');return this.liveClient.call(operation,params,body);}
    if(operation==='pipeline-object'){
      const number=String(params.pipelineNumber??'');if(!validNumber(number))throw new Error('Select a registered pipeline number.');
      const data=await this.pipeline(number),inventory=await this.call('pipeline-artifacts',{period:'window:pipeline-'+number,component:'framework_state',stage:'all',sourceTypes:'evaluators'});
      const rootInventory=data.entry.status?.inventory_only===true;
      if(rootInventory&&data.entry.name!=='Pipeline_'+number)throw new Error('Pinned inventory directory identity changed.');
      const path=rootInventory?data.entry.name+'/'+data.recordPath:data.recordPath;
      return copy({schema:'crisp-pipeline-object/v1',pipelineNumber:Number(number),summary:inventory.pipelineSummary,record:data.record,sources:this.rows(data),source:{repository:data.root.repository,commit:data.root.commit,path,sha256:data.recordHash}});
    }
    if(operation==='execution-config'){
      if(!this.liveClient)throw new Error('Local execution service is not connected.');
      const config=await this.liveClient.call('config');
      return config.pipelineExecution??{profiles:[],backends:{local:{available:false,requirements:['No reviewed execution profile is registered.']},github:{available:false,requirements:['No approved workflow is configured.']}}};
    }
    if(operation==='config')return {defaultPipeline:6,canonicalFamilyTableSupported:this.familyTableEnabled,familyPipelineGroupingSupported:true,multiFamilyFilteringSupported:true,pipelineExecutionSupported:true,pipelineRunMonitoringSupported:true,fairnessGenerationSupported:false,fairnessRerunSupported:Boolean(this.liveClient),maxImportBytes:0,components:[{key:'framework_state',available:true,importSupported:false},{key:'model_state',available:false},{key:'notebooks',available:false},{key:'quantum_logs',available:false}],notice:scopeNotice};
    if(operation==='pipelines'){
      const selected=/^window:pipeline-([1-9]\d{0,8})$/.exec(params.period??'');this.selectedPipeline=selected?.[1]??null;
      const catalogRequest=this.catalog(params.refresh==='true');
      void this.loadStatusRegistry(params.refresh==='true');
      const catalog=await catalogRequest;
      const sourceCollections=[],sourceCollectionErrors=[];
      if(catalog.pipelines.some(entry=>entry.status?.family_reconciliation!==undefined)){
        const adapter=await import('./family-crisp-adapter.mjs?v=portal-v2026.12.02.14');
        for(const entry of catalog.pipelines.filter(entry=>entry.status?.family_reconciliation!==undefined)){
          try{
            const rows=adapter.sourceCollectionRows({...catalog,pipelines:[entry]});
            if(rows.length!==1)throw new Error('Unsupported source collection identity.');
            sourceCollections.push(rows[0]);
          }catch(error){sourceCollectionErrors.push({pipelineNumber:String(entry.pipelineId),error:error.message});}
        }
      }
      const data=selected?await this.pipeline(selected[1]):null;
      const visibleEntries=catalog.pipelines.filter(entry=>!referenceOnlyPipeline(entry)&&this.pipelineTableFacts(entry)?.dataArtifacts!==0);
      const matchingEntries=data||!hasFilter(params)?visibleEntries:visibleEntries.filter(entry=>this.filter(indexedRows(entry),params).length>0);
      const periods=matchingEntries.map(entry=>{
        const metadata={...this.metadata(entry,String(entry.pipelineId)===selected?.[1]?data.record:null,String(entry.pipelineId)===selected?.[1]?data.root:null),...crispPipelineSettings(entry)};
        return {key:'window:pipeline-'+entry.pipelineId,pipelineNumber:String(entry.pipelineId),label:crispPipelineLabel(entry.pipelineId,metadata),pipelineName:pipelineNaming(entry.status?.naming,entry.pipelineId)?.name,tableMetadata:metadata};
      });
      const selectedRows=data?this.rows(data):catalog.pipelines.flatMap(indexedRows),names=uniqueValues(selectedRows.flatMap(row=>row.tableMetadata.family??[]));
      const facets={allocators:uniqueValues(selectedRows.map(row=>row.allocator)),environments:uniqueValues(selectedRows.map(row=>row.environment)),attacks:uniqueValues(selectedRows.flatMap(row=>row.threats.length?row.threats:[row.attack])),scales:uniqueValues(selectedRows.map(row=>row.scale)),baseCapacities:uniqueValues(selectedRows.map(row=>row.baseCapacity))};
      return {items:[],periods,sourceCollections,sourceCollectionErrors,retiredPipelineReferences:catalogPipelineReferences(catalog),families:names.map(name=>({key:name,label:name})),executionOptions:[],facets,discovery:{notice:scopeNotice}};
    }
    if(operation==='fairness-generation-plan')return this.fairnessPreflight(params);
    if(operation==='prepared'){
      if(!this.selectedPipeline)return {items:[],discovery:{notice:'Select a registered pipeline to inspect its published prepared references. '+scopeNotice}};
      const result=await this.call('pipeline-artifacts',{period:'window:pipeline-'+this.selectedPipeline,stage:'prepared'});return {items:result.items,discovery:{notice:scopeNotice}};
    }
    if(operation==='inspect'){
      const row=this.inspections.get(String(params.id));if(!row)throw new Error('Select a Git metadata item before inspecting it.');
      return {metadata:copy(row),contentVerified:false,notice:'Metadata reference only; source artifact was not downloaded.',preview:JSON.stringify(row.sourceRecord,null,2)};
    }
    if(operation==='inventory'||operation==='pipeline-artifacts'){
      const match=/^window:pipeline-([1-9]\d{0,8})$/.exec(params.period??'');
      if(!match){
        if(params.folder)throw new Error('This location is not supported by the Git metadata provider; use the legacy reference.');
        return {items:[],breadcrumbs:[],scope:'Choose Pipelines and select a registered pipeline. '+scopeNotice};
      }
      if(params.component&&!['all','framework_state'].includes(params.component))throw new Error('This component is not yet supported by the Git metadata provider.');
      if(this.selectedPipeline===null&&params.assignedOnly==='true'){
        const entry=(await this.catalog()).pipelines.find(row=>String(row.pipelineId)===match[1]);if(!entry)throw new Error('Pipeline is not registered in the Git catalog.');
        return {items:[],pipelineSummary:{pipelineNumber:match[1],canPrepare:false,preparationBlockers:['Select this pipeline to inspect its pinned metadata; live preparation requires an explicit operation.']},scope:scopeNotice};
      }
      const data=await this.pipeline(match[1]),metadata=this.metadata(data.entry,data.record,data.root),allRows=this.rows(data),rows=this.filter(allRows,params);
      if(params.sortBy){const fields={name:row=>row.name,family:row=>row.tableMetadata.family,frames:row=>row.tableMetadata.frames,spectrum:row=>row.tableMetadata.spectrum,fairness:row=>row.tableMetadata.fairness,complete:row=>row.tableMetadata.complete,prepared:row=>row.tableMetadata.prepared,running:row=>row.tableMetadata.running};const getter=fields[params.sortBy];if(getter)rows.sort((first,second)=>{const a=getter(first),b=getter(second);if(a==null||b==null)return a==null?(b==null?0:1):-1;return String(a).localeCompare(String(b),undefined,{numeric:true})*(params.sortOrder==='desc'?-1:1);});}
      if(params.sourceTypes&&params.sourceTypes!=='evaluators')rows.length=0;
      const products=new Map();for(const item of [...(data.record.prepared_outputs??[]),...(data.record.analysis_outputs??[])]){if(typeof item.filename!=='string'||!item.filename||item.filename.includes('/'))throw new Error('Invalid prepared artifact reference.');const prior=products.get(item.filename);if(prior&&prior.sha256!==item.sha256)throw new Error('Prepared artifact references disagree on content identity.');if(!prior)products.set(item.filename,item);}
      const assignedSources=new Map(allRows.map(row=>[row.id,row])),assignedIds=new Set(assignedSources.keys());
      const preparedSourceIndex=new Map(assignedSources),referenceProjection=canonicalReferences(data.entry);
      for(const alias of [...(referenceProjection?.aliases??[]),...(referenceProjection?.incomingAliases??[])]){
        const target=assignedSources.get(alias.canonical.id);
        if(target&&alias.canonical.pipelineNumber===Number(match[1])&&target.sha256Checksum===alias.source.sha256&&target.size===alias.source.bytes)preparedSourceIndex.set(alias.source.id,target);
      }
      const targets=[...products.values()].map(item=>{const enriched=enrichedArtifact(data.root,'prepared',item.filename,item.sha256);return {id:'git-prepared:'+match[1]+':'+item.filename,name:preparedArtifactName(data.entry.status?.naming,Number(match[1]),item)??item.filename,originalFilename:item.filename,displayLabel:preparedArtifactName(data.entry.status?.naming,Number(match[1]),item),path:enriched?.path??preparedPublicationPath(item)??data.root.repository+'@'+data.root.commit+'/'+item.filename,datedDirectory:enriched?.datedDirectory??preparedPublicationPath(item)?.split('/').find(part=>/^day_\d{8}$/.test(part))??(data.entry.status?.as_of?'Metadata as of '+String(data.entry.status.as_of).slice(0,10):null),mimeType:item.content_encoding==='gzip'?'application/gzip':'application/json',component:'framework_state',dataStage:'prepared',size:item.bytes,purposes:item.analysis_descriptor?.purposes??item.purposes,sha256Checksum:item.sha256,status:enriched?.status==='verified'?'verified':'listed',contentVerified:enriched?.contentVerified===true,tableMetadata:this.preparedMetadata(data,item,enriched,preparedSourceIndex),sourceRecord:enriched?{...item,managementMetadata:enriched}:item};});
      targets.forEach(row=>this.inspections.set(row.id,row));
      const preparedReferences=targets.map(artifact=>{
        const output=artifact.sourceRecord,descriptor=output.analysis_descriptor;
        const {sourceRecord,...metadata}=artifact;
        const members=Array.isArray(output.source_ids)?output.source_ids:descriptor?.pipeline?.memberRefs?.map(ref=>ref.provider_id);
        const known=Array.isArray(members)&&members.length>0&&members.every(id=>typeof id==='string')&&new Set(members).size===members.length;
        const refs=descriptor?.pipeline?.memberRefs;
        const historicalWhole=historicalWholePrepared(data,output);
        const whole=known&&members.length===assignedIds.size&&members.every(id=>assignedIds.has(id))
          &&/^sha256:[a-f0-9]{64}$/.test(output.revision??'')&&descriptor?.revision===output.revision
          &&Array.isArray(refs)&&refs.length===assignedIds.size
          &&new Set(refs.map(ref=>ref?.provider_id)).size===refs.length
          &&refs.every(ref=>{const source=assignedSources.get(ref?.provider_id);return source&&ref.content_sha256===source.sha256Checksum&&ref.byte_length===source.size;});
        return {label:descriptor?.label??output.label??artifact.name,displayLabel:artifact.displayLabel,artifact:metadata,
          receipt:{provider:'github',provider_id:artifact.id,original_filename:artifact.originalFilename??artifact.name,content_sha256:artifact.sha256Checksum,byte_length:artifact.size,storage_version:data.root.commit,path:artifact.path},
          coverage:{expectedMembers:output.evaluators??descriptor?.pipeline?.coverage?.expectedMembers,expectedOutcomes:output.outcomes??descriptor?.pipeline?.coverage?.expectedOutcomes},
          preparedRevision:output.revision,currentSourceOverlap:known?members.filter(id=>assignedIds.has(id)).length:null,
          activeCurrentTarget:whole||historicalWhole,scopeLabel:historicalWhole?'Current whole historical-master reconstruction':whole?'Current whole-source prepared product':'Prepared source subset or retained version'};
      });
      if(params.stage==='prepared')return {items:targets,breadcrumbs:[],scope:scopeNotice};
      const counts=values=>[...new Set(values.filter(value=>value!=null))].map(name=>({name,count:values.filter(value=>value===name).length}));
      const runCounts=counts(allRows.map(row=>row.actualSavedRunCount)),allocators=counts(allRows.map(row=>row.allocator));
      const framesFor=values=>counts(values.map(row=>row.tableMetadata.frames)).map(({name,count})=>({value:name,count})).sort((a,b)=>a.value-b.value);
      const frameRange=values=>{const frames=framesFor(values);return frames.length?[frames[0].value,frames.at(-1).value]:null;};
      const includePrepared=(params.stage==='all'||params.stage==null)&&!hasFilter(params)&&!params.sourceTypes;
      const documents=params.assignedOnly==='true'?sourceDocumentRows(data):[];
      documents.forEach(row=>this.inspections.set(row.id,row));
      const visibleDocuments=params.sourceTypes?[]:documents;
      const result={items:includePrepared?[...rows,...targets,...visibleDocuments]:[...rows,...visibleDocuments],breadcrumbs:[{id:'pipelines',name:'Pipelines'},{id:'pipeline-folder:'+match[1],name:pipelineDisplayName(match[1],data.entry.status?.naming)}],scope:scopeNotice,
        pipelineSummary:{pipelineNumber:match[1],pipelineName:metadata.pipelineName,familyName:metadata.familyName,statusCountNotice:metadata.statusCountNotice,notice:[data.entry.status.scope_label,canonicalReferences(data.entry)?.notice,'Prepared references are listed alongside evaluator references.',scopeNotice].filter(Boolean).join(' '),flags:{complete:metadata.complete,prepared:metadata.prepared,running:metadata.running},fairness:metadata.fairness,...preparationSnapshot(data,allRows),...summarySnapshot(data),evaluatorFiles:allRows.length,runCounts,allocators,frames:framesFor(allRows),framesRange:frameRange(allRows),runSummaries:runCounts.map(group=>{const members=allRows.filter(row=>row.actualSavedRunCount===group.name);return {runs:group.name,evaluatorFiles:group.count,allocators:counts(members.map(row=>row.allocator)),frames:framesFor(members),framesRange:frameRange(members)};}),canPrepare:false,preparationBlockers:['Published Git metadata is read-only; use an explicit live operation to prepare and publish a new revision.'],preparedTargets:[]}};
      if(metadata.workQueue)result.pipelineSummary.workQueue=metadata.workQueue;
      if(metadata.matrixDefinitionPending)result.pipelineSummary.matrixDefinitionPending=true;
      if(metadata.workflowStatus)result.pipelineSummary.workflowStatus=metadata.workflowStatus;
      if(metadata.coverageCounts)result.pipelineSummary.coverageCounts=metadata.coverageCounts;
      if(metadata.tableFacts)result.pipelineSummary.tableFacts=metadata.tableFacts;
      result.pipelineSummary.runConsolidation=data.entry.status.run_consolidation;
      result.pipelineSummary.pipelineReferences=data.entry.status.retired_pipeline_references;
      result.pipelineSummary.preparedReferences=preparedReferences;
      return copy(result);
    }
    if(['job','pipeline-runs'].includes(operation)&&this.liveClient){
      const result=await this.liveClient.call(operation,params),source=operation==='job'&&this.fairnessJobSources.get(params.id);
      if(source&&pipelineReferenceKey(result.sourceRef)!==pipelineReferenceKey(source))throw new Error('Fairness job source pin changed while monitoring.');
      return result;
    }
    throw new Error('Operation '+operation+' is not supported by the Git metadata provider.');
  }
}
