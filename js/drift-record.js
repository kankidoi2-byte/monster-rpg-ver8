/* A record is spent only when the player takes the item from its card. */
const DriftRecord = (() => {
  const bottleIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 3h4v3l2 3v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V9l2-3zM9.5 3h5M10.5 12h3M10.5 15h3"/></svg>';
  const bottleArt = '<svg class="drift-bottle" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="driftGlass"><stop stop-color="#cfe2ff"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#9fbcf0"/></linearGradient></defs><g transform="rotate(-70 24 24)"><rect x="19" y="4" width="10" height="7" rx="2" fill="#a47a35"/><path d="M18 11h12l3 6v22a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4V17z" fill="url(#driftGlass)" stroke="#6f8fc9" stroke-width="1.5"/><rect x="19" y="20" width="10" height="15" rx="2" fill="#f5e8cd" stroke="#b08d55"/></g></svg>';
  const unavailable = '今は記録が届いていないようだ。';
  const providers = {
    house:{label:'記録', available:()=>DRIFT_RECORD_DATA.records.length>0, play:playHouse},
    ad:{label:'広告', available:()=>false, play:()=>{throw new Error('ad_unavailable');}}
  };
  const provider = providers[DRIFT_RECORD_DATA.source];
  const hasAdFreePass = () => false;
  const dialog = document.getElementById('driftDialog');
  const today = () => driftRecordState(save.driftRecord);
  const unlocked = () => save.prologuePart2?.completed===true;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let view = '', session = null, dailyTimer, arrivalTimer, cardTimer;

  function refresh(){
    clearTimeout(dailyTimer);
    let button=document.getElementById('homeDriftButton');
    if(!unlocked()){button?.remove();return;}
    if(!button){
      button=document.createElement('button');
      button.type='button';
      button.id='homeDriftButton';
      button.setAttribute('aria-haspopup','dialog');
      button.innerHTML='<span class="home-quick-icon" aria-hidden="true">'+bottleIcon+'<b></b></span><small>漂流記録</small>';
      button.onclick=open;
      document.getElementById('homeGiftButton').after(button);
    }
    const left=DRIFT_DAILY_LIMIT-today().used;
    button.classList.toggle("is-offline",navigator.onLine===false);
    button.dataset.spent=String(!left);
    button.querySelector('b').textContent=left;
    button.querySelector('b').hidden=!left;
    button.setAttribute('aria-label','漂流記録、今日の残り'+left+'回');
    if(view==='sheet')paintSheet();
    const next=new Date();
    next.setHours(4,0,0,0);
    if(next<=new Date())next.setDate(next.getDate()+1);
    dailyTimer=setTimeout(refresh,Math.max(1,next-Date.now()));
  }
  function display(name,html){
    view=name;
    dialog.dataset.view=name;
    dialog.innerHTML=html;
    if(!dialog.open)dialog.showModal();
  }
  function open(){
    if(navigator.onLine===false){showUiNotice('通信できる場所で見られます');return;}
    if(view||!unlocked())return;
    paintSheet();
    dialog.querySelector('button:not(:disabled)')?.focus();
  }
  function paintSheet(){
    const {used}=today(), left=DRIFT_DAILY_LIMIT-used;
    const pips=Array.from({length:DRIFT_DAILY_LIMIT},(_,i)=>'<span class="drift-pip'+(i<used?' got':'')+'">'+(i===DRIFT_DAILY_LIMIT-1?'★':i+1)+'</span>').join('');
    const progress=left?'今日の残り <b>'+left+'</b> / 5<br>5つめは特別な記録':'今日はすべて受け取った<br>毎日 4:00 に流れ着く';
    const ad=provider===providers.ad;
    let action;
    if(!left)action='<p class="drift-msg">今日の記録はすべて拾い上げた。<br>また明日、新しい記録が流れ着く。</p>';
    else if(hasAdFreePass())action='<button class="drift-watch">記録を受け取る</button>';
    else if(!provider.available())action='<button class="drift-watch" disabled>記録を受け取る</button><p class="drift-msg">'+unavailable+'<br>少し時間をおいて、また覗いてみよう。</p>';
    else action='<button class="drift-watch" data-sound="confirm"><span>'+(ad?'<small class="drift-mark">広告</small>広告を見て記録を受け取る':'記録を見て受け取る')+'</span><small>約30秒の'+provider.label+'が流れます。最後まで見ると受け取れます</small></button>';
    display('sheet','<section class="drift-sheet"><h2>'+bottleIcon+'漂流記録</h2><p>世界の狭間には、ときおり別の世界の記録が流れ着く。<br>記録を最後まで見届ければ、一緒に流れ着いた品を拾えるだろう。</p><div class="drift-progress"><div>'+pips+'</div><span>'+progress+'</span></div>'+action+'<button class="drift-close" data-sound="cancel">閉じる</button></section>');
    dialog.querySelector('.drift-close').onclick=close;
    const watch=dialog.querySelector('.drift-watch:not(:disabled)');
    if(watch)watch.onclick=start;
  }
  function cleanSession(){
    clearTimeout(arrivalTimer);
    clearTimeout(cardTimer);
    session?.stop?.();
    session=null;
    if(history.state?.driftPlaying)history.back();
  }
  function close(){
    cleanSession();
    view='';
    dialog.close();
    dialog.replaceChildren();
    scheduleContractorRankUpPresentation();
    refresh();
    document.getElementById('homeDriftButton')?.focus();
  }
  function interrupt(){
    if(view!=='player')return;
    cleanSession();
    paintSheet();
    dialog.querySelector('.drift-watch')?.focus();
  }
  function start(){
    if(navigator.onLine===false){showUiNotice('通信できる場所で見られます');return;}
    if(view!=='sheet'||!unlocked()||today().used>=DRIFT_DAILY_LIMIT)return;
    const current=session={identity:saveTransactionIdentity()};
    if(hasAdFreePass()){arrive();return;}
    display('player','<div class="drift-bar"><span>'+provider.label+'</span><em></em></div><button class="drift-finish" hidden>× 閉じて記録を受け取る</button>');
    history.pushState({...history.state,driftPlaying:true},'');
    GameAudio.setScene('driftRecord');
    const counter=dialog.querySelector('em'), finish=dialog.querySelector('.drift-finish');
    const active=()=>session===current&&view==='player';
    current.stop=()=>GameAudio.setScene('home');
    try{
      const dispose=provider.play({
        tick(seconds){if(active())counter.textContent='報酬まで '+seconds+'秒';},
        ended(){if(!active())return;counter.hidden=true;finish.hidden=false;finish.focus();},
        failed(){if(active()){close();showUiNotice(unavailable,'warning');}},
        interrupted:interrupt
      });
      current.stop=()=>{dispose();GameAudio.setScene('home');};
    }catch{close();showUiNotice(unavailable,'warning');return;}
    finish.onclick=()=>{if(active()&&!finish.hidden){current.stop();current.stop=null;arrive();}};
  }
  function playHouse({tick,ended,failed,interrupted}){
    const record=DRIFT_RECORD_DATA.records[0], video=document.createElement('video');
    video.playsInline=true;
    video.disablePictureInPicture=true;
    video.disableRemotePlayback=true;
    dialog.prepend(video);
    let active=true, watchdog;
    const arm=()=>{clearTimeout(watchdog);watchdog=setTimeout(failed,20000);};
    const progress=()=>{
      arm();
      tick(Math.ceil(Math.max(0,(Number.isFinite(video.duration)?video.duration:record.seconds)-video.currentTime)));
    };
    video.onloadedmetadata=progress;
    video.ontimeupdate=progress;
    video.onended=()=>{clearTimeout(watchdog);if(video.ended&&!document.hidden)ended();else interrupted();};
    video.onerror=failed;
    video.onseeking=interrupted;
    video.onpause=()=>{if(!video.ended&&video.currentTime>0)interrupted();};
    progress();
    video.src=record.file;
    video.play().catch(async error=>{
      if(!active)return;
      if(error.name!=='NotAllowedError'){failed();return;}
      video.muted=true;
      try{await video.play();}catch{if(active)failed();}
    });
    return ()=>{
      active=false;
      clearTimeout(watchdog);
      video.onloadedmetadata=video.ontimeupdate=video.onended=video.onerror=video.onseeking=video.onpause=null;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }
  function arrive(){
    display('arrival',bottleArt+'<i class="drift-ripple"></i>');
    const short=reduced();
    arrivalTimer=setTimeout(()=>{
      gameAudioPlay('notify');
      dialog.querySelector('.drift-ripple')?.classList.add('arrived');
      cardTimer=setTimeout(reveal,short?0:600);
    },short?0:2400);
  }
  function reveal(){
    const state=today();
    if(!unlocked()||state.used>=DRIFT_DAILY_LIMIT||session.identity!==saveTransactionIdentity()){close();return;}
    const item=DRIFT_RECORD_DATA.pick(state.used), gold=state.used===DRIFT_DAILY_LIMIT-1;
    const name=item.id==='coins'?'コイン':ITEM_DEX_BY_ID[item.id].name;
    const picture=item.id==='coins'?'<i class="drift-coin"></i>':'<img src="'+ITEM_IMG[item.id]+'" alt="">';
    display('reward','<section class="drift-card"><small>'+(gold?'特別な記録':'記録の欠片')+' '+(state.used+1)+' / 5</small><h2>'+(gold?'金色の記録を拾った':'流れ着いた品を拾った')+'</h2><div class="drift-halo'+(gold?' gold':'')+'">'+picture+'</div><strong>'+name+' <b>×'+item.quantity+'</b></strong><p>'+item.note+'</p><button data-sound="confirm">受け取る</button><span role="alert"></span></section>');
    gameAudioPlay(gold?'victory':'confirm');
    const claim=dialog.querySelector('button');
    claim.focus();
    claim.onclick=()=>{
      if(view!=='reward'||claim.disabled)return;
      if(!unlocked()||session.identity!==saveTransactionIdentity()){close();return;}
      const now=today();
      if(now.day!==state.day||now.used!==state.used){reveal();return;}
      claim.disabled=true;
      if(!commitSaveMutation(()=>{
        if(item.id==='coins')save.coins=giftAddSafe(save.coins,item.quantity);
        else {save.items[item.id]=giftAddSafe(save.items[item.id],item.quantity);registerItemDex(item.id);}
        save.driftRecord={day:state.day,used:state.used+1};
      },{requireReadable:true})){
        claim.disabled=false;
        dialog.querySelector('[role="alert"]').textContent='保存できませんでした。もう一度受け取ってください。';
        return;
      }
      close();
      updateAppResourceBar();
      showUiNotice(name+'×'+item.quantity+' を持ち物に追加しました');
    };
  }
  dialog.addEventListener('click',event=>{if(event.target===dialog&&view==='sheet')close();});
  dialog.addEventListener('cancel',event=>{
    event.preventDefault();
    if(view==='sheet')close();
    else interrupt();
  });
  window.addEventListener('popstate',()=>{if(view==='player')interrupt();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)interrupt();
    else if(document.getElementById('home').classList.contains('active'))refresh();
  });
  window.addEventListener('pagehide',interrupt);
  window.addEventListener('offline',()=>{if(view)close();if(document.getElementById('home').classList.contains('active'))refresh();});
  window.addEventListener('online',()=>{if(document.getElementById('home').classList.contains('active'))refresh();});
  return {refresh};
})();
