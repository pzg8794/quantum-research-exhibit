export function pipelineCreationSettings(data){
  const mode=data.get('prepare_dataset')||'none',prepare=mode!=='none';
  if(!['none','cohorts_split','cohorts_combined'].includes(mode))throw new Error('Choose a supported dataset grouping.');
  const options={fairness:data.has('fairness'),prepare_data:prepare,prep_cohort_set:prepare&&mode==='cohorts_split',prep_allocator_set:prepare&&mode==='cohorts_combined'};
  const settings={name:data.get('name'),spectrum:data.get('group')==='Spectrum',options,prepare_dataset:prepare?mode:null,last_backup:data.get('last_backup')!=='no',overwrite:data.get('overwrite')==='yes',shared_settings:JSON.parse(data.get('shared_settings')||'{}')};
  for(const name of ['runs','base_frames','frame_step','base_seed'])settings[name]=Number(data.get(name));
  for(const [field,input] of [['threats','threat'],['allocators','allocator'],['models','model'],['scales','scale']]){
    const selected=data.get(input)||'all';
    if(selected!=='all')settings[field]=[field==='scales'?Number(selected):selected];
  }
  return settings;
}

export function mountPipelineCreation(document,{fetch:fetcher=(...args)=>globalThis.fetch(...args),bindOpen=true,onCreated}={}){
  const open=document.getElementById('tae-create-pipeline'),dialog=document.getElementById('tae-create-dialog'),form=document.getElementById('tae-create-form'),notice=document.getElementById('tae-create-notice');
  if((bindOpen&&!open)||!dialog||!form)return;
  if(bindOpen)open.addEventListener('click',()=>dialog.showModal());
  document.getElementById('tae-create-cancel').addEventListener('click',()=>dialog.close());
  let busy=false;
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;
    const submit=form.querySelector('button[type="submit"]');
    try{
      const settings=pipelineCreationSettings(new FormData(form)),fingerprint=JSON.stringify(settings);
      let pending=JSON.parse(sessionStorage.getItem('tae-pipeline-create')||'null');
      if(!pending||pending.fingerprint!==fingerprint){pending={fingerprint,requestId:crypto.randomUUID()};sessionStorage.setItem('tae-pipeline-create',JSON.stringify(pending));}
      busy=true;submit.disabled=true;notice.textContent='Registering pipeline and workflow. Keep this form open; retries reuse the same request.';
      const configResponse=await fetcher('/api/crisp/config',{cache:'no-store'});
      if(!configResponse.ok)throw new Error('Existing management authentication is unavailable.');
      const config=await configResponse.json();
      if(!config.requestToken)throw new Error('Existing management request token is unavailable.');
      const response=await fetcher('/api/tae-pipelines/create',{method:'POST',headers:{'Content-Type':'application/json','X-CRISP-Token':config.requestToken},body:JSON.stringify({requestId:pending.requestId,settings})});
      if(!response.ok){
        let detail;try{detail=await response.json();}catch{}
        throw new Error(detail?.error??`Pipeline registration pending (${response.status}). Retry unchanged settings; do not create another Drive manually.`);
      }
      const result=await response.json();
      notice.textContent=`Created ${result.pipeline}. ${result.driveId?'Drive and workflow registered.':'Workflow registered. Dedicated Drive is created at sync.'} No experiments started.`;
      sessionStorage.removeItem('tae-pipeline-create');
      if(onCreated)onCreated(result);
      else document.getElementById('tae-refresh-pipeline-status')?.click();
    }catch(error){notice.textContent=error.message;}
    finally{busy=false;submit.disabled=false;}
  });
}
