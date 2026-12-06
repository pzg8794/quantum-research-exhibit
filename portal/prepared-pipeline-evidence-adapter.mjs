import {pipelineEvidenceBinding} from './shared-prepared-pipeline-client.mjs';
import {verifyPreparedManifest,verifyPreparedRecord,validatePipelineDescriptor} from './prepared-data-client.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export class PreparedPipelineEvidenceAdapter{
  static async open({handle,settings,signal}={}){
    const binding=pipelineEvidenceBinding(handle);
    if(!binding)throw new Error('Private prepared-pipeline evidence binding required');
    validatePipelineDescriptor(settings.metadata);
    await verifyPreparedManifest(settings.metadata,{required:true,signal});
    if(settings.metadata.preparedManifest?.sha256!==handle.metadata.preparedManifest?.sha256)throw new Error('Prepared settings/handle changed');
    return new PreparedPipelineEvidenceAdapter(handle,binding);
  }
  constructor(handle,binding){
    this.handle=handle;this.binding=binding;this.workspace=null;
    this.columns=[{key:'policy',label:'Policy',path:['dimensions','policy']},
      {key:'allocator',label:'Allocator',path:['dimensions','allocator']},
      {key:'threat',label:'Threat',path:['dimensions','threat']},
      {key:'run',label:'Run',path:['dimensions','run']},
      {key:'frames',label:'Frames',path:['dimensions','horizon']},
      {key:'reward',label:'Recorded reward',path:['outcome','reward']}];
    this.reducer={initial:()=>null,add:async(state,record,context)=>{
      await verifyPreparedRecord(record,handle.metadata,{signal:context.signal});return state;
    },finish:(_state,context)=>({available:context.selectedCount>0,nativeMeasurementAvailable:false,
      selectedCount:context.selectedCount,reason:'Prepared records available; native measurement not published.'})};
  }
  render(snapshot){
    if(snapshot.status!=='complete')return '';
    return `<section class="card" data-shared-pipeline-evidence><h2>Prepared pipeline evidence</h2><p>The same prepared pipeline is available here for filtering, inspection and exact dataset download.</p><p role="status">Native measurement <strong>${esc(this.binding.requestedPurpose)}</strong> is not published by this dataset. Recorded model rewards are not substituted for routing efficiency, physical service equity, learning trajectories or quantum-kernel measures.</p><p>${esc(snapshot.selectedCount)} selected prepared records · source purpose ${esc(this.binding.sourcePurpose)}. Original metrics and provenance remain unchanged.</p></section>`;
  }
  handleAction(){return false;}
  dispose(){this.handle=null;this.binding=null;}
}
