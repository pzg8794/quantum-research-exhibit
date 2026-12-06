export function ensureMonitorPipeline(document,number){
  const select=document.querySelector('#tae-pipeline');
  const value=String(number);
  if(!select||!/^[1-9][0-9]{0,8}$/.test(value))return null;
  if(!Array.from(select.options).some(option=>option.value===value)){
    const option=document.createElement('option');
    option.value=value;
    option.textContent=`Pipeline ${value}`;
    option.dataset.monitorOnly='yes';
    select.add(option);
  }
  return value;
}

export function syncPipelineSelection(document,catalog,selectedNumber=null){
  const select=document.querySelector('#tae-pipeline');
  if(select?.tagName!=='SELECT'||!catalog?.pipelines)return;
  const entries=Object.values(catalog.pipelines).sort((first,second)=>first.pipelineNumber-second.pipelineNumber);
  const previous=select.value;
  if(select.dataset.catalogRevision!==catalog.revision){
    const monitorOnly=Array.from(select.options).filter(option=>option.dataset?.monitorOnly==='yes'
      &&!entries.some(entry=>String(entry.pipelineNumber)===option.value));
    const options=entries.map(entry=>{
      const option=document.createElement('option');
      option.value=String(entry.pipelineNumber);
      option.textContent=`Pipeline ${entry.pipelineNumber}${entry.displayName?` — ${entry.displayName}`:''}`;
      return option;
    });
    select.replaceChildren(...options,...monitorOnly);
    select.dataset.catalogRevision=catalog.revision;
  }
  const wanted=selectedNumber!=null?String(selectedNumber):previous;
  select.value=Array.from(select.options).some(option=>option.value===wanted)?wanted:String(entries[0]?.pipelineNumber??'');
  if(select.value&&select.value!==previous){
    select.dispatchEvent(new document.defaultView.CustomEvent('change',{bubbles:true,detail:{source:'catalog'}}));
  }
}

export function pipelineMonitorHref(href,base){
  const target=new URL(href,base),origin=new URL(base);
  const number=target.searchParams.get('runHistoryPipeline');
  if(target.origin!==origin.origin||!target.pathname.endsWith('/management.html')||!/^[1-9][0-9]*$/.test(number??''))return href;
  target.hash=`crisp/run/${number}`;
  return target.pathname+target.search+target.hash;
}
