// The generated inventory is a worker dependency, so an asset-only change triggers an update.
importScripts('./pwa-assets.js');
const {version,rows,initial,total}=self.PWA_ASSETS;
const base=self.registration.scope, prefix='monbat:'+base+':', shell=prefix+'shell:'+version,media=prefix+'media';
const inventory=new Map(rows.map(r=>[new URL(r.p,base).href,r])),pending=new Map();
const url=r=>new URL(r.p,base).href, key=r=>r.lazy?new URL('.pwa-media/'+r.h,base).href:url(r)+'?revision='+r.h;
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
async function verified(r,response){
  if(response.status!==200||response.redirected)throw Error('asset status '+r.p);
  const b=await response.arrayBuffer();
  if(b.byteLength!==r.n||hex(await crypto.subtle.digest('SHA-256',b))!==r.h)throw Error('asset version '+r.p);
  const headers=new Headers(response.headers);
  headers.delete('Content-Encoding');headers.set('Content-Length',String(r.n));
  return new Response(b,{headers});
}
async function obtain(r){
  const c=await caches.open(r.lazy?media:shell),k=key(r);
  let hit=await c.match(k);if(hit)return hit;
  if(!pending.has(k)){
    const job=(async()=>{
      if(!r.lazy)for(const name of await caches.keys()){
        if(name===shell||!name.startsWith(prefix+'shell:'))continue;
        const old=await (await caches.open(name)).match(k);
        if(old){await c.put(k,old);return;}
      }
      await c.put(k,await verified(r,await fetch(url(r),{cache:'reload'})));
    })().finally(()=>pending.delete(k));
    pending.set(k,job);
  }
  await pending.get(k);
  return c.match(k);
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const core=rows.filter(r=>!r.lazy);
  await Promise.all(Array.from({length:5},async()=>{let r;while((r=core.pop()))await obtain(r);}));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(prefix+'shell:')&&name!==shell)await caches.delete(name);
  const c=await caches.open(media),keep=new Set(rows.filter(r=>r.lazy).map(key));
  for(const req of await c.keys())if(!keep.has(req.url))await c.delete(req);
  await self.clients.claim();
})()));
async function respondRange(req,response){
  const range=req.headers.get('Range');if(!range)return response;
  const blob=await response.blob(),size=blob.size;
  const m=/^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2])), end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  return new Response(blob.slice(start,end+1),{status:206,headers:{'Content-Type':response.headers.get('Content-Type')||'application/octet-stream','Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':String(end-start+1)}});
}
self.addEventListener('fetch',event=>{
  const req=event.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==self.location.origin)return;
  u.search=''; if(u.href.endsWith('/'))u.pathname+='index.html';
  const r=inventory.get(u.href);if(!r)return;
  event.respondWith((async()=>{
    if(r.p==='index.html'&&req.mode==='navigate'){
      try{return await verified(r,await fetch(req,{cache:'no-store',signal:AbortSignal.timeout(5000)}));}
      catch{ /* Offline or newer HTML: use the coherent active release until activation. */ }
    }
    try{return await respondRange(req,await obtain(r));}
    catch{return new Response(null,{status:503});}
  })());
});
self.addEventListener('message',event=>{
  if(!event.source?.url?.startsWith(base))return;
  const {type,path}=event.data||{},reply=value=>event.ports[0]?.postMessage(value);
  event.waitUntil((async()=>{
    try{
      if(type==='activateAtTitle'){
        // Never replace the controller of another open game in mid-battle.
        const onlyTitleClient=async()=>{
          const clients=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>c.url.startsWith(base));
          return clients.length===1&&clients[0].id===event.source.id;
        };
        if(!await onlyTitleClient()){reply(false);return;}
        // A reload can leave the previous worker serving the title's assets.
        // Activating in that burst can stall skipWaiting for ~5 min in Chromium.
        // The requesting title holds input until our reply. Recheck its identity
        // after the short grace period in case a second game opened or it left.
        await new Promise(resolve=>setTimeout(resolve,1000));
        if(!await onlyTitleClient()){reply(false);return;}
        await self.skipWaiting();reply(true);
      }else if(type==='inventory'){
        const c=await caches.open(media),saved=new Set((await c.keys()).map(q=>q.url));
        reply({initial,total,items:rows.filter(r=>r.lazy).map(r=>({p:r.p,n:r.n,done:saved.has(key(r))}))});
      }else if(type==='download'){
        const r=inventory.get(new URL(path,base).href);
        if(!r?.lazy)throw Error('unknown media');await obtain(r);reply(true);
      }
    }catch{reply(false);}
  })());
});
