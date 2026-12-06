const scope=new URL(self.registration.scope);
const manifestHash=new URL(self.location.href).searchParams.get('manifest');
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
let manifestPending;

async function manifest(){
  if(!/^[a-f0-9]{64}$/.test(manifestHash??''))throw new Error('An immutable research snapshot is required.');
  manifestPending??=(async()=>{
    const response=await fetch(new URL('data/prepared/routes.json',scope),{credentials:'omit',cache:'no-cache',redirect:'error'});
    if(!response.ok)throw new Error('Published research manifest is unavailable.');
    const raw=await response.arrayBuffer();
    if(raw.byteLength>4*1024*1024||await digest(raw)!==manifestHash)throw new Error('Published research manifest failed verification.');
    const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    if(value.schema!=='quantum-research-public-snapshot/v1'||value.liveManagement!==false||!value.routes)throw new Error('A read-only research snapshot is required.');
    return value;
  })();
  return manifestPending;
}

self.addEventListener('install',event=>event.waitUntil(manifest().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

async function read(request){
  if(request.method!=='GET')return Response.json({error:'This research exhibit is read-only.'},{status:405});
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/prepared/')&&!url.pathname.startsWith('/api/test-samples/prepared/'))return Response.json({error:'Operational services are not part of this research exhibit.'},{status:404});
  const captured=await manifest();
  const parameters=[...url.searchParams.entries()].sort(([first],[second])=>first.localeCompare(second));
  const key=url.pathname+'?'+new URLSearchParams(parameters);
  const entry=captured.routes[key];
  if(!entry)return Response.json({error:'The exact dataset, revision or read is not in this published snapshot.'},{status:409});
  if(!/^objects\/[a-f0-9]{64}\.gz$/.test(entry.object)||!Number.isSafeInteger(entry.bytes)||entry.bytes<1||entry.bytes>512*1024*1024||!Number.isSafeInteger(entry.gzipBytes)||entry.gzipBytes<1||entry.gzipBytes>128*1024*1024)throw new Error('Invalid published research object binding.');
  const response=await fetch(new URL('data/prepared/'+entry.object,scope),{credentials:'omit',redirect:'error',signal:request.signal});
  if(!response.ok)throw new Error('Published research object is unavailable.');
  const compressed=await response.arrayBuffer();
  if(compressed.byteLength!==entry.gzipBytes||await digest(compressed)!==entry.gzipSha256)throw new Error('Published research transport failed verification.');
  const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks=[];let length=0;
  try{
    while(true){const next=await reader.read();if(next.done)break;length+=next.value.byteLength;if(length>entry.bytes)throw new Error('Research response exceeds its exact original byte count.');chunks.push(next.value);}
  }finally{await reader.cancel();reader.releaseLock();}
  const raw=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.byteLength;}
  if(length!==entry.bytes||await digest(raw)!==entry.sha256)throw new Error('Published original research bytes failed verification.');
  return new Response(raw,{headers:{'Content-Type':entry.contentType,'Content-Length':String(length),'Cache-Control':'no-store','X-Prepared-Generation':manifestHash,'X-Prepared-Captured-At':captured.capturedAt,'X-Research-Access':'public-read-only'}});
}

self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin===scope.origin&&url.pathname.startsWith('/api/'))event.respondWith(read(event.request).catch(()=>Response.json({error:'Research snapshot integrity or availability check failed. No substitute data loaded.'},{status:503})));
});
