/* Automatic pseudonymous gameplay event reporting. No save payloads or administrator credentials. */
(function(global){
  'use strict';
  const ENDPOINT='https://fools-code.pages.dev/api/events';
  const profile=()=>global.MonsterProfiles?.current();
  let started=false,sending=false,queue=[],sessionId=null,lastInput=Date.now(),lastTick=Date.now(),lastProgress='',timer=null,wasVisible=document.visibilityState==='visible',retryAt=0,retryDelay=30000,lastSendStartedAt=-Infinity,queueWork=Promise.resolve();
  const preferenceKey=()=>`mb_analytics_enabled_${profile()?.id}`;
  function preference(){
    try{return localStorage.getItem(preferenceKey())??'default';}catch(_){return 'off';}
  }
  const enabled=()=>Boolean(profile()?.id&&profile()?.token&&preference()!=='off');
  let generation=0,activeRequest=null;
  function renderSetting(){
    const input=document.getElementById?.('analyticsEnabled');
    if(input){input.checked=enabled();input.disabled=!profile();}
  }
  function applyPreference(){
    clearMoves();generation++;activeRequest?.abort();queue=[];retryAt=0;retryDelay=30000;lastSendStartedAt=-Infinity;
    if(started&&enabled())begin();
    renderSetting();
  }
  function setEnabled(on){
    if(!profile()||on===enabled()){renderSetting();return;}
    try{
      // Forget queued activity before starting another reporting period.
      if(on)localStorage.removeItem(queueKey());
      localStorage.setItem(preferenceKey(),on?crypto.randomUUID():'off');
      if(!on)localStorage.removeItem(queueKey());
    }catch(_){global.showUiNotice?.('プレイ記録の設定を保存できませんでした。','error');}
    applyPreference();
  }
  global.addEventListener('storage',event=>{
    if(event.key===preferenceKey())applyPreference();
  });
  let device={};
  function collectDevice(){try{const api=global.navigator?.userAgentData;if(api?.getHighEntropyValues)Promise.resolve(api.getHighEntropyValues(['model'])).then(hints=>{if(typeof hints?.model==='string')device={model:hints.model.slice(0,60)};}).catch(()=>{});}catch(_){}}
  const queueKey=()=>`mb_analytics_queue_${profile()?.id}`;
  function readQueue(key){try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?value.filter(x=>x&&typeof x.id==='string'):[];}catch(_){return queue;}}
  // Merge only this operation into the latest shared queue; never restore a stale tab snapshot.
  function updateQueue(add=[],remove=[]){
    const key=queueKey(),period=preference(),epoch=generation,sent=new Set(remove);
    const change=()=>{
      if(!enabled()||generation!==epoch||preference()!==period||queueKey()!==key)return;
      const records=new Map();for(const item of [...readQueue(key),...add])if(!sent.has(item.id))records.set(item.id,item);queue=[...records.values()].sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-500);try{localStorage.setItem(key,JSON.stringify(queue));global.dispatchEvent?.(new Event('mb-outbox'));}catch(_){}};
    queueWork=queueWork.then(()=>global.navigator?.locks?.request?global.navigator.locks.request(key,change):change()).catch(()=>{});
    return queueWork;
  }
  function summary(){return {rank:typeof contractorRankFromExp==='function'?contractorRankFromExp(save.contractor?.exp||0):null,wins:Number(save.history?.wins||0),monsters:save.instances?.length||0,step:save.progress?.tutorial?.stepId||null,completed:save.progress?.tutorial?.completed===true};}
  function event(type,data={}){
    if(!enabled())return;
    // Attach the running build when the event occurs, not when the outbox drains.
    if(typeof UpdateReleases!=='undefined')data.build=UpdateReleases.current;
    void updateQueue([{id:crypto.randomUUID(),session:sessionId,type,at:new Date().toISOString(),data}]);}
  async function flush(force=false){
    // Lifecycle exits bypass both pacing and retry backoff, but never overlap a send.
    if(global.navigator?.onLine===false||!enabled()||sending||(!force&&(Date.now()<retryAt||Date.now()-lastSendStartedAt<10000)))return;
    const epoch=generation,period=preference();
    sending=true;let timeout;
    try{
      await updateQueue();
      if(!enabled()||generation!==epoch||preference()!==period||!queue.length)return;
      let batch=queue.slice(0,25);
      const p=profile(),controller=new AbortController(), snapshot=summary();
      const encode=()=>JSON.stringify({profileId:p.id,events:batch,snapshot,device});
      let payload=encode();
      // Leave room for UTF-8 even when the offline queue contains long party records.
      while(batch.length>1 && (typeof TextEncoder==='function'?new TextEncoder().encode(payload).length:payload.length*3)>23500){
        batch=batch.slice(0,Math.ceil(batch.length/2));payload=encode();
      }
      activeRequest=controller;
      const expired=new Promise((_,reject)=>{timeout=setTimeout(()=>{controller.abort();reject(Error('Analytics timeout'));},10000);});
      lastSendStartedAt=Date.now();
      const response=await Promise.race([fetch(ENDPOINT,{method:'POST',mode:'cors',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':`Bearer ${p.token}`},body:payload,keepalive:true,signal:controller.signal}),expired]);
      if(!enabled()||generation!==epoch||preference()!==period)return;
      if(!response.ok)throw Error(String(response.status));
      await updateQueue([],batch.map(x=>x.id));retryAt=0;retryDelay=30000;
    }catch(_){if(epoch===generation){retryAt=Date.now()+retryDelay;retryDelay=Math.min(300000,retryDelay*2);}}
    finally{clearTimeout(timeout);activeRequest=null;sending=false;}
  }
  // Keep the existing 30-second cap per settlement; excess is not carried forward.
  function settleTime(){
    const now=Date.now(),delta=Math.min(30000,Math.max(0,Math.min(now,lastInput+60000)-lastTick));
    lastTick=now;
    if(enabled()&&wasVisible&&delta>0)event('active_time',{seconds:Math.round(delta/1000)});
  }
  function prologueState(){
    const v2=save.prologueV2;
    if(v2&&!v2.completed&&(v2.done.length||v2.line))return 'v2_'+String(v2.ep).padStart(2,'0');
    if(save.prologuePart2?.completed===true)return 'cleared';
    const id=typeof prologuePart2CurrentEpisode==='function'?prologuePart2CurrentEpisode()?.id:null;
    return id||'first';
  }
  function tick(force=false){settleTime();if(enabled()){const s=summary(),prologue=prologueState(),key=JSON.stringify([s.step,s.completed,prologue]);if(key!==lastProgress){lastProgress=key;event('progress',{step:s.step,completed:s.completed,prologue});}}void flush(force);}
  function begin(){sessionId=crypto.randomUUID();lastTick=Date.now();lastInput=Date.now();wasVisible=document.visibilityState==='visible';lastProgress='';queue=readQueue(queueKey());event('session_start');void flush();}
  // One entry per executed player skill per battle, including misses. Movement,
  // disabled turns and enemy actions never enter either attack function as a player.
  const used=new Set();
  function clearMoves(){used.clear();}
  function trackMoves(){
    for(const name of ['beginChosenBattle','doAttack','performMultiAttack']){
      const original=global[name];
      if(typeof original!=='function')continue;
      global[name]=function(...args){
        try{
          if(name==='beginChosenBattle')clearMoves();
          else if(enabled()&&(name==='doAttack'?args[3]===true:args[0]?.kind==='player')){
            const id=args[2]?.[8];
            if(typeof id==='string'&&/^[a-z0-9_-]{1,64}$/i.test(id)&&used.size<12)used.add(id);
          }
        }catch(_){} // Reporting must not interrupt battle execution.
        return original.apply(this,args);
      };
    }
  }
  function recordBattle(kind,turns){
    try{
      if(!enabled())return;
      const group=typeof multiBattle!=='undefined'&&(multiBattle?.active||multiBattle?.finished)&&Array.isArray(multiBattle.enemies);
      event('battle_result',{result:kind,usedSkills:[...used],map:typeof selectedMap==='object'?selectedMap?.id:selectedMap,difficulty:typeof activeHuntRequest!=='undefined'?activeHuntRequest?.difficultyId:null,turns:turns??(typeof battleTurnCount==='number'?battleTurnCount:0),mode:group?(multiBattle.invasion?'invasion':'three_way'):'single',
        party:(save.party||[]).slice(0,3).map(uid=>{const ins=save.instances.find(x=>x.uid===uid);return {id:ins?.id,level:ins?.level,skills:(save.equippedSkills?.[uid]||[]).slice(0,3)};}),
        enemies:group?multiBattle.enemies.map(x=>x.mon.id):[typeof enemy!=='undefined'?enemy?.id:null]});
      void flush();
    }catch(_){}finally{clearMoves();}
  }
  global.MonsterAnalytics={
    recordBattle,
    storyProgress(){try{if(enabled())tick();}catch(_){}},

    setEnabled,
    pending(){return enabled()?readQueue(queueKey()).length:0;},
    feedbackDevice(){return {...device};},
    start(){if(started||!profile())return;started=true;collectDevice();renderSetting();
      trackMoves();
      const original=global.showBattleOutcome;
      global.showBattleOutcome=function(options){
        const result=original.apply(this,arguments);
        recordBattle(options?.kind||'victory');
        return result;
      };
      const showOriginal=global.show;global.show=function(id){const result=showOriginal.apply(this,arguments);if(id==='audioSettings')renderSetting();event('screen',{screen:String(id).slice(0,50)});return result;};
      if(enabled())begin();timer=setInterval(tick,30000);
      ['pointerdown','keydown'].forEach(type=>global.addEventListener(type,()=>{if(Date.now()-lastInput>=60000)settleTime();lastInput=Date.now();},{passive:true}));
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')tick(true);else {lastTick=Date.now();void flush(true);}wasVisible=document.visibilityState==='visible';});
      global.addEventListener('online',()=>void flush(true));
      global.addEventListener('pagehide',()=>{tick(true);wasVisible=false;});
      global.addEventListener('pageshow',()=>{lastTick=Date.now();wasVisible=document.visibilityState==='visible';});
    }
  };
})(globalThis);
