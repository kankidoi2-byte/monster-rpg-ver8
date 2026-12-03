/* Profile-authenticated personal developer gifts. Server pending is the durable outbox.
 * Receipts remain in giftClaimedIds forever; history retention never permits a second claim. */
(function(global){
 'use strict';
 const BASE='https://monster-battle-records.kanki-doi-2.chatgpt.site/api/gifts/';
 let owner=null,identity='',cache=new Map(),versions=new Map(),revision=0,inflight=null,lookupError=null;
 const profile=()=>global.MonsterProfiles?.available?.()===false?null:global.MonsterProfiles?.current();
 const disk=(id,kind)=>'mb_personal_gifts_'+kind+'_v1_'+id;
 function read(id,kind){try{return JSON.parse(global.localStorage?.getItem(disk(id,kind))||'[]');}catch{return [];}}
 function store(id,kind,value){global.localStorage?.setItem(disk(id,kind),JSON.stringify(value));global.dispatchEvent?.(new Event('mb-outbox'));}
 function snapshot(s){try{store(s.id,'inbox',[...cache.values()].map(g=>({...g,claimedAt:null})));}catch{/* In-memory inbox stays usable on quota failure. */}}
 function local(s){return global.MonsterFeedback?.rewards?.(s.id)||[];}
 function ackKey(id,gift){return disk(id,'ack')+'_'+gift;}
 function ackRows(id){const ls=global.localStorage;if(!ls)return [];const prefix=disk(id,'ack')+'_',rows=[];
   for(let i=0;i<ls.length;i++){const k=ls.key(i);if(k?.startsWith(prefix)){try{rows.push(JSON.parse(ls.getItem(k)));}catch{}}}return rows;}
 function reserveAck(s,id){const k=ackKey(s.id,id);try{
   const prior=global.localStorage?.getItem(k);if(prior)return JSON.parse(prior);
   const entry={ids:[id],requestId:global.crypto.randomUUID(),createdAt:new Date().toISOString()};
   global.localStorage?.setItem(k,JSON.stringify(entry));global.dispatchEvent?.(new Event('mb-outbox'));return entry;
 }catch{return {ids:[id]};}} // A permanent receipt plus a server-pending gift can recover a storage failure.
 function scope(){
  const p=profile(),s=typeof save==='object'?save:null,k=p?p.id+':'+p.token:'';
  if(owner!==s||identity!==k){owner=s;identity=k;cache=new Map();versions=new Map();inflight=null;lookupError=null;
    if(p&&s){const scoped={id:p.id,token:p.token,owner:s};for(const raw of read(p.id,'inbox'))ingest(raw,scoped);}
  }
  return p&&s?{id:p.id,token:p.token,owner:s,key:k}:null;
 }
 function current(s){const p=profile();return Boolean(p&&typeof save==='object'&&s.owner===save&&s.id===p.id&&s.token===p.token);}
 function valid(g,s){
  return g&&typeof g==='object'&&typeof g.id==='string'&&/^pg-[A-Za-z0-9_-]{1,160}$/.test(g.id)&&g.profileId===s.id&&
   typeof g.feedbackId==='string'&&g.feedbackId.length>0&&g.feedbackId.length<=160&&['auto','special'].includes(g.type)&&
   typeof g.title==='string'&&g.title.trim().length>0&&g.title.length<=200&&typeof g.letter==='string'&&g.letter.length<=5000&&
   typeof g.createdAt==='string'&&Number.isFinite(Date.parse(g.createdAt))&&g.claimedAt==null&&
   Array.isArray(g.rewards)&&g.rewards.length>0&&g.rewards.length<=100&&g.rewards.every(r=>r&&typeof r==='object'&&r.kind!=='bless'&&giftRewardValid(r));
 }
 function ingest(g,s){
  if(!current(s)||!valid(g,s))return false;
  // Copy only supported fields, never prototype keys or arbitrary server properties.
  const rewards=g.rewards.map(r=>r.kind==='coins'?{kind:r.kind,amount:r.amount}:['monster','character'].includes(r.kind)?{kind:r.kind,id:r.id,level:r.level}:{kind:r.kind,id:r.id,count:r.count});
  cache.set(g.id,{id:g.id,key:'developer:'+g.id,source:'developer',personal:true,profileId:s.id,feedbackId:g.feedbackId,type:g.type,title:g.title,letter:g.letter,rewards,createdAt:g.createdAt,until:null});
  versions.set(g.id,++revision);return true;
 }
 async function request(path,s,extra={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{const r=await fetch(BASE+path,{method:'POST',mode:'cors',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({profileId:s.id,token:s.token,...extra}),signal:controller.signal});
   if(!r.ok)throw new Error('Gift service rejected request');return await r.json();
  }finally{clearTimeout(timer);}
 }
 function entries(){const s=scope();if(!s)return [];const claimed=new Set(s.owner.giftClaimedIds||[]);const all=new Map(cache);for(const raw of local(s))if(valid(raw,s))all.set(raw.id,{...raw,key:"developer:"+raw.id,source:"developer",personal:true,until:null});return [...all.values()].filter(g=>g.profileId===s.id&&!claimed.has(g.id)&&g.rewards.every(giftRewardValid));}
 function accept(g,profileId){const s=scope();if(!s||s.id!==profileId)return false;const ok=ingest(g,s);if(ok)snapshot(s);if(ok&&typeof refreshGiftUi==='function')refreshGiftUi();return ok;}
 async function sync(){
  const s=scope();if(!s||global.navigator?.onLine===false)return;if(inflight)return inflight;
  const requestRevision=revision;
  const task=(async()=>{try{
   let response;
   try{
    response=await request('pending',s);
    if(!Array.isArray(response?.gifts))throw new Error('Invalid pending response');
   }catch(error){
    if(current(s))lookupError=error.name==='AbortError'||error.name==='TypeError'?'network':'service';
    return;
   }
   if(!current(s))return;
   lookupError=null;
   const counts=new Map();for(const g of response.gifts)counts.set(g?.id,(counts.get(g?.id)||0)+1);
   const claimed=new Set(s.owner.giftClaimedIds||[]),ack=[],seen=new Set();
   for(const g of response.gifts){if(counts.get(g?.id)!==1||!valid(g,s))continue;seen.add(g.id);if(claimed.has(g.id)){ack.push(g.id);cache.delete(g.id);}else ingest(g,s);}
   // Authoritative refresh removes stale gifts, except feedback accepted after this request began.
   for(const id of cache.keys())if(!seen.has(id)&&(versions.get(id)||0)<=requestRevision){cache.delete(id);versions.delete(id);}
   snapshot(s);if(typeof refreshGiftUi==='function')refreshGiftUi();
   // Local save was already committed. A failed ACK remains server-pending and retries next time.
   const queued=new Map(ackRows(s.id).map(q=>[q.ids[0],q]));
   for(const id of ack)if(!queued.has(id))queued.set(id,reserveAck(s,id));
   for(const [id,q] of queued){if(!current(s))return;
     // A local thank-you may be claimed before the feedback reached the receiver.
     if(!ack.includes(id)&&local(s).some(g=>g.id===id)&&global.MonsterFeedback?.awaits?.(s.id,id.slice(8)))continue;
     await request('claimed',s,q);global.localStorage?.removeItem(ackKey(s.id,id));global.dispatchEvent?.(new Event('mb-outbox'));
   }
  }catch(_){/* Offline and auth failures do not interrupt play or expose another profile. */}})();
  inflight=task;
  if(lookupError&&typeof refreshGiftUi==='function')refreshGiftUi();
  try{await task;}finally{
   if(inflight===task){inflight=null;if(typeof refreshGiftUi==='function')refreshGiftUi();}
  }
 }
 global.PersonalGifts={entries,accept,sync,
  pending(){const s=scope();return s?ackRows(s.id).length:0;},
  claimed(ids){const s=scope();if(s)for(const id of ids)reserveAck(s,id);},
  alreadyThanked(day){const s=scope();return s&&[...cache.values(),...(s.owner.giftHistory||[])].some(g=>g.type==='auto'&&g.profileId===s.id&&Number.isFinite(Date.parse(g.createdAt))&&new Date(Date.parse(g.createdAt)+32400000).toISOString().slice(0,10)===day);},
status(){scope();return {error:lookupError,busy:Boolean(inflight)};},afterRollback(previousOwner){const p=profile();if(owner===previousOwner&&p&&identity===p.id+':'+p.token&&typeof save==='object'){owner=save;inflight=null;}},screenChanged(id){if(id==='home'||id==='giftBox')void sync();},start(){void sync();}};
 global.document?.addEventListener?.('visibilitychange',()=>{if(!document.hidden)void sync();});
 global.addEventListener('online',()=>void sync());
})(globalThis);
