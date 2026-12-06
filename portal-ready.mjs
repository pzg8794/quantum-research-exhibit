export async function preparePublicPortal(manifestSha256){
  if(!('serviceWorker' in navigator)||!globalThis.isSecureContext)throw new Error('This research exhibit requires HTTPS and service-worker support.');
  const worker=new URL('./sw.mjs',import.meta.url);
  worker.searchParams.set('manifest',manifestSha256);
  const registration=await navigator.serviceWorker.register(worker,{scope:new URL('./',import.meta.url).pathname,type:'module',updateViaCache:'none'});
  await navigator.serviceWorker.ready;
  if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  if(registration.active?.scriptURL!==worker.href)throw new Error('Research snapshot is updating. Reload to use one complete published generation.');
}
