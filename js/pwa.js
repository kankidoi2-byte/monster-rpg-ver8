(() => {
  'use strict';
  const $=id=>document.getElementById(id), standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  let reg,installPrompt,downloading=false,stop=false,switching=false,hadController=!!navigator.serviceWorker?.controller;
  const rpc=(worker,data,limit=60000)=>new Promise((resolve,reject)=>{
    if(!worker)return reject(Error('unavailable'));
    const {port1,port2}=new MessageChannel(),timer=setTimeout(()=>{port1.close();reject(Error('timeout'));},limit);
    port1.onmessage=e=>{clearTimeout(timer);port1.close();resolve(e.data);};
    worker.postMessage(data,[port2]);
  });
  const mb=n=>(n/1000000).toFixed(1)+' MB';
  function refresh(){
    if(!$('pwaDownload'))return;
    const n=(window.MonsterFeedback?.pending?.()||0)+(window.MonsterAnalytics?.pending?.()||0)+(window.PersonalGifts?.pending?.()||0);
    $('pwaPending').hidden=!n;$('pwaPending').textContent=n?'未送信 '+n+'件':'';
    $('pwaInstall').hidden=!installPrompt||standalone();
    $('pwaIos').hidden=standalone()||!!installPrompt||!(/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))||!/Safari\//.test(navigator.userAgent)||/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
    $('pwaUpdate').disabled=!navigator.onLine;
    $('pwaDownload').disabled=!reg?.active||(!navigator.onLine&&!downloading);
  }
  async function status(){
    refresh();
    if(reg?.active&&!downloading){
      try{const {initial,total,items}=await rpc(reg.active,{type:'inventory'});
        $('pwaSize').textContent='合計 '+mb(total);
        if(items.some(x=>x.done))$('pwaProgress').textContent=items.every(x=>x.done)?'保存済み':mb(items.filter(x=>x.done).reduce((n,x)=>n+x.n,initial))+' / '+mb(total);
      }catch{}
    }
  }
  async function download(){
    if(downloading){stop=true;return;}
    downloading=true;stop=false;
    void navigator.storage?.persist?.().catch(()=>{});
    const worker=reg.active;
    try{
      const {initial,total,items}=await rpc(worker,{type:'inventory'});
      let bytes=initial+items.filter(x=>x.done).reduce((sum,x)=>sum+x.n,0);
      const draw=()=>$('pwaProgress').textContent=mb(bytes)+' / '+mb(total);
      draw();$('pwaDownload').textContent='中断';
      for(const item of items){if(stop)break;if(item.done)continue;
        if(!await rpc(worker,{type:'download',path:item.p}))throw Error();
        bytes+=item.n;draw();
      }
      if(bytes===total)$('pwaProgress').textContent='保存済み';
    }catch{$('pwaProgress').textContent='ダウンロードを中断しました。';}
    finally{downloading=false;$('pwaDownload').textContent='すべてダウンロード';refresh();}
  }
  function atTitle(){return document.body.classList.contains('title-mode')&&!!$('titleScreen');}
  // Title input is held only while a switch is being decided, about 3 s at most.
  // A waiting worker can stay silent right after a restart (its activation waits
  // for the old worker); then the title is released and the switch is left to
  // the next start or to a return to this tab.
  let retryTitle,releaseTitle,stalled=false;
  function retryAtTitle(){
    switching=false;clearTimeout(retryTitle);
    if(atTitle()&&reg?.waiting)retryTitle=setTimeout(activate,1500);
  }
  async function activate(){
    if(!atTitle()||!reg?.waiting||switching||stalled)return;
    switching=true;
    let reply;
    try{reply=await rpc(reg.waiting,{type:'activateAtTitle'},3000);}catch{reply=null;}
    if(reply===null){switching=false;stalled=true;return;}
    // false: another open window still uses this release.
    if(!reply){retryAtTitle();return;}
    // controllerchange reloads at the title. If it does not come, release the title.
    clearTimeout(releaseTitle);releaseTitle=setTimeout(()=>{switching=false;},3000);
  }
  function updateStatus(text){
    const out=$('diagnosticsActionStatus');if(out)out.textContent=text;
  }
  function waitInstalled(worker){
    return new Promise(resolve=>{
      if(!worker||worker.state!=='installing')return resolve();
      worker.addEventListener('statechange',()=>{if(worker.state!=='installing')resolve();});
    });
  }
  // The diagnostics button: report the result instead of silently doing nothing outside the title.
  async function checkForUpdate(){
    if(!navigator.onLine)return;
    window.refreshDiagnosticsScreen?.();
    if(!reg){updateStatus('この環境では更新を確認できません。');return;}
    updateStatus('更新を確認しています…');
    try{await reg.update();}catch{updateStatus('更新を確認できませんでした。');return;}
    if(reg.installing){updateStatus('新しい版を取得しています…');await waitInstalled(reg.installing);}
    updateStatus(reg.waiting?'新しい版を取得しました。ゲームを閉じて開き直すと切り替わります。':'最新です。');
  }
  for(const name of ['click','keydown','pointerdown'])document.addEventListener(name,e=>{
    if(switching&&atTitle()){e.stopImmediatePropagation();e.preventDefault();}
  },true);
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;refresh();});
  window.addEventListener('appinstalled',()=>{installPrompt=null;refresh();});
  window.addEventListener('load',async()=>{
    $('pwaDownload').onclick=download;
    $('pwaInstall').onclick=async()=>{const p=installPrompt;installPrompt=null;refresh();if(p)await p.prompt();};
    $('pwaUpdate').onclick=checkForUpdate;
    refresh();
    if(standalone())void navigator.storage?.persist?.().catch(()=>{});
    new MutationObserver(()=>{if($('audioSettings').classList.contains('active'))void status();}).observe($('audioSettings'),{attributes:true,attributeFilter:['class']});
    if(!navigator.serviceWorker||!document.querySelector('meta[name="mb-offline-build"]'))return;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(hadController&&atTitle()){location.reload();return;}hadController=true;switching=false;void status();
    });
    try{
      reg=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
      const watch=()=>{const worker=reg.installing;if(worker)worker.addEventListener('statechange',()=>{if(worker.state==='installed')void activate();});};
      reg.addEventListener('updatefound',watch);watch();void activate();
      await navigator.serviceWorker.ready;void status();
    }catch{/* Unsupported or unavailable storage must never block normal play. */}
  });
  for(const event of ['online','offline','storage','mb-outbox'])window.addEventListener(event,refresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){stalled=false;void activate();refresh();}});
})();
