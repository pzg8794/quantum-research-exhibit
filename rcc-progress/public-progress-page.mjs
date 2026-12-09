import {PublicProgressReader,recordedWorkflowProgressHTML} from './public-progress.mjs';

const view=document.querySelector('#rcc-progress-rows');
const notice=document.querySelector('#rcc-progress-notice');
const button=document.querySelector('#rcc-progress-refresh');
const render=reader=>{
  const html=recordedWorkflowProgressHTML(reader.snapshot,{now:reader.now(),refreshFailed:reader.failed});
  if(html!==lastHTML){view.innerHTML=html;lastHTML=html;}
  const status=reader.busy?'Checking the published snapshot…':reader.failed
    ?reader.snapshot?'Refresh failed. Last verified counts are retained and marked stale.':'Refresh failed. No verified counts are available.'
    :reader.snapshot?'Showing saved evidence only. This does not show worker activity.':'No verified progress snapshot has been loaded.';
  if(notice.textContent!==status)notice.textContent=status;
  button.disabled=reader.busy;
};
let lastHTML='';
let timer=null;
const reader=new PublicProgressReader({changed:render});
button.addEventListener('click',()=>reader.refresh());
const repaint=()=>render(reader);
const startClock=()=>{if(timer===null)timer=setInterval(repaint,30000);};
startClock();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)repaint();});
window.addEventListener('pagehide',event=>{
  clearInterval(timer);
  timer=null;
  if(!event.persisted)reader.dispose();
});
window.addEventListener('pageshow',event=>{if(event.persisted){repaint();startClock();}});
reader.refresh();
