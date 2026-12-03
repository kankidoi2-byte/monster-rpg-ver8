/* Feedback outbox and receipts are profile-local and never part of the game save. */
(function(global){
 'use strict';
 const ENDPOINT='https://monster-battle-records.kanki-doi-2.chatgpt.site/api/feedback';
 const VERSION='Ver8.0-pwa-feedback-1';
 const THANKS_MIN_LENGTH=10;
 const KINDS={
  bug:{nm:'不具合',ds:'動かない・表示がおかしい',ph:'例：バトルで技を選んだあと画面が止まった。\n・何をしていた時に\n・どうなったか\n・何回起きたか'},
  idea:{nm:'改善要望',ds:'使いにくい・こうしてほしい',ph:'例：世界地図で行きたい場所を探しにくいので、最後に行った場所を覚えておいてほしい。'},
  praise:{nm:'感想',ds:'楽しかった・好きなところ',ph:'例：ナイトレイヴに進化した時の演出が格好よかった。'}
 };
 const SCREENS={home:'ホーム',battle:'バトル',battleChoices:'世界地図(行き先選択)',gachaHub:'ガチャ',contractConfirm:'魂の契約',party:'モンスター一覧',growthHub:'育成・錬成',skillEdit:'技の編集',dexHub:'図鑑',shop:'ショップ',expedition:'遠征',storyMode:'ストーリー',tutorial:'チュートリアル',other:'その他・特定の画面ではない'};
 const profile=()=>global.MonsterProfiles?.current();
 const key=id=>`mb_feedback_v1_${id}`;
 const day=(at=Date.now())=>new Date(at+9*3600000).toISOString().slice(0,10);
 const nextDay=()=>new Date(Date.parse(day()+'T00:00:00+09:00')+86400000).toISOString();
 const empty=()=>({history:[],queue:[],quota:{day:day(),count:0},blockedUntil:null});
 let lastScreen='home',contextScreen='home',draft={kind:null,screen:'home',body:''},sending=false,started=false,error='',completion=null;
 const root=()=>document.getElementById('feedbackBox');
 function read(id){const raw=localStorage.getItem(key(id));if(!raw)return empty();const s=JSON.parse(raw);if(!Array.isArray(s.history)||!Array.isArray(s.queue)||!s.quota)throw Error('控えを読み込めませんでした。');return s;}
 function write(id,s){localStorage.setItem(key(id),JSON.stringify(s));global.dispatchEvent?.(new Event('mb-outbox'));}
 function remaining(s){return s.blockedUntil&&Date.parse(s.blockedUntil)>Date.now()?0:Math.max(0,5-(s.quota.day===day()?s.quota.count:0));}
 function scopedLock(id,fn){return global.navigator?.locks?.request?global.navigator.locks.request(key(id),fn):fn();}
 function classify(id){
  if(Object.hasOwn(SCREENS,id))return id;
  if(['dex','characterDex','mapDex','itemDex','skillDex','typeChart'].includes(id))return 'dexHub';
  if(['evolution','fusion','alchemy','alchemyConfirm','alchemyResult','skillSynthesis'].includes(id))return 'growthHub';
  if(['characterGacha','skillGacha','itemGacha'].includes(id))return 'gachaHub';
  if(['mapStory','tutorialRequestReport','tutorialStellaCard'].includes(id))return id==='mapStory'?'storyMode':'tutorial';
  if(['partySet','monsterDetail','roster'].includes(id))return 'party';
  if(['contractAnimation','postBattleContract'].includes(id))return 'contractConfirm';
  return 'other';
 }
 function context(){
  const p=profile(),device=global.MonsterAnalytics?.feedbackDevice?.()||{};
  const progress=typeof save==='object'?save.progress?.tutorial:null;
  return {profileName:p?.name||'',version:VERSION,device,progress:progress?.completed?'序章 クリア済み':`序章 ${progress?.stepId||'開始前'}`};
 }
 function deviceLabel(d){const ua=global.navigator?.userAgent||'';const os=/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)?'iPad':/Android/.test(ua)?'Android':/CrOS/.test(ua)?'ChromeOS':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':'端末不明';return os+(d.model?' ・ '+d.model:'');}
 const stamp=at=>new Date(at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
 function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
 function button(label,fn,cls='ghost'){const b=el('button',cls,label);b.type='button';b.onclick=fn;return b;}
 function chip(kind){return el('span','chip '+kind,KINDS[kind]?.nm||kind);}
 function badge(){try{const seen=localStorage.getItem('mb_feedback_seen_v1')==='1';const b=document.getElementById('feedbackMenuButton');b?.classList.toggle('feedback-new',!seen);const tag=document.getElementById('feedbackNew');if(tag)tag.hidden=seen;}catch(_){}}
 function refresh(){
  const host=root();if(!host)return;const len=draft.body.length,count=host.querySelector('#fb-count'),send=host.querySelector('#fb-send');
  if(count){count.textContent=`${len} / 1000`;count.classList.toggle('over',len>1000);}
  const thanks=host.querySelector('#fb-thanks-min');if(thanks)thanks.hidden=draft.body.trim().length>=THANKS_MIN_LENGTH;
  let left=0;try{left=remaining(read(profile().id));}catch(_){}
  if(send){send.disabled=sending||!draft.kind||draft.body.trim().length<2||len>1000||left===0;send.textContent=sending?'送信中…':left?'送る':'今日はもう送れません';}
  const quota=host.querySelector('.quota');if(quota)quota.textContent=`今日あと${left}件送れます`;
 }
 function render(){
  const host=root();if(!host)return;host.replaceChildren();
  host.append(button('‹ メニュー',()=>global.show('moreMenu'),'back'));
  const head=el('div','head');head.append(el('span','eyebrow','FEEDBACK'),el('h1','', '意見箱'),el('p','','届いた意見は開発者がすべて読みます。返信はできません。'));head.append(el('p','','送るとお礼にコイン500枚(1日1回)。内容によっては特別なお礼が届くこともあります。'));host.append(head);
  let s;try{if(!profile()||global.MonsterProfiles?.available?.()===false)throw Error('プロフィール情報を読み込めません。');s=read(profile().id);}catch(e){host.append(el('p','err',e.message));return;}
  if(completion){const panel=el('div','panel done');panel.setAttribute('role','status');panel.append(el('div','seal','受'),el('h2','',completion==='gift'?'届きました。お礼をプレゼントBOXに届けました。':completion==='sent'?'届きました':'送信を予約しました'),el('p','',['sent','gift'].includes(completion)?'ありがとうございます。今後の更新の参考にします。':'今は通信できません。次にゲームを開いた時に自動で送ります。'));const actions=el('div','done-actions');actions.append(button('続けて書く',()=>{completion=null;render();}),button('メニューへ戻る',()=>global.show('moreMenu')));if(completion==='gift')actions.append(button('プレゼントBOXへ',()=>global.show('giftBox')));panel.append(actions);host.append(panel);}
  else{
   const form=el('form','panel');form.id='fbform';form.noValidate=true;
   form.append(el('div','lbl','種類'));
   const kinds=el('div','kinds');kinds.setAttribute('role','group');kinds.setAttribute('aria-label','意見の種類');
   for(const [k,v] of Object.entries(KINDS)){const b=button('',()=>{draft.kind=k;for(const x of kinds.children)x.setAttribute('aria-pressed',x===b?'true':'false');form.querySelector('textarea').placeholder=v.ph;refresh();},'kind');b.dataset.k=k;b.setAttribute('aria-pressed',String(draft.kind===k));b.append(el('b','',v.nm),el('small','',v.ds));kinds.append(b);}form.append(kinds);
   const label=el('label','lbl','どの画面のこと？');label.htmlFor='fb-screen';const select=el('select');select.id='fb-screen';for(const [id,name] of Object.entries(SCREENS)){const option=el('option','',name);option.value=id;select.append(option);}select.value=draft.screen;select.onchange=()=>{draft.screen=select.value;};form.append(label,select);
   const bodyLabel=el('label','lbl','内容');bodyLabel.htmlFor='fb-body';const count=el('small','count');count.id='fb-count';const thanks=el('small','hint',`お礼は${THANKS_MIN_LENGTH}文字から`);thanks.id='fb-thanks-min';bodyLabel.append(count,thanks);const body=el('textarea');body.id='fb-body';body.maxLength=1200;body.placeholder=KINDS[draft.kind]?.ph||'先に種類を選んでください';body.value=draft.body;body.oninput=()=>{draft.body=body.value;refresh();};form.append(bodyLabel,body,el('p','hint','名前・連絡先・SNSのIDなど、個人が分かることは書かないでください。'));
   const c=context(),attach=el('details','attach'),info=el('dl','info');attach.append(el('summary','','一緒に送られる情報'));
   for(const [label,value] of [['端末',deviceLabel(c.device)],['直前の画面',SCREENS[classify(contextScreen)]],['進み具合',c.progress],['プロフィール名',c.profileName]])info.append(el('dt','',label),el('dd','',value));attach.append(info,el('p','hint','セーブデータそのものは送りません。'));form.append(attach);
   if(error){const e=el('p','err',error);e.setAttribute('role','alert');form.append(e);}const send=el('button','send','送る');send.type='submit';send.id='fb-send';form.append(send,el('p','quota'));form.onsubmit=e=>{e.preventDefault();void submit();};host.append(form);
  }
  const hist=el('section','panel hist');hist.append(el('h2','','送った意見'));if(!s.history.length)hist.append(el('p','empty','まだ送った意見はありません。'));
  const labels={sent:'届きました',wait:'送信待ち',rejected:'送信失敗',auth:'認証待ち'};
  for(const h of s.history){
   const row=el('div','hist-item'),meta=el('div','meta');
   meta.append(chip(h.kind),el('span','',stamp(h.createdAt)),el('span','chip '+(h.state==='sent'?'sent':'wait'),labels[h.state]||labels.wait));
   row.append(meta,el('p','',h.body));
   if(h.reason)row.append(el('small','err',h.reason));
   hist.append(row);
  }
  host.append(hist);refresh();
 }
 async function transmit(p,item){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{const {build:_deferredBuild,...payload}=item.payload; // Older preview outboxes may still contain build.
   const response=await fetch(ENDPOINT,{method:'POST',mode:'cors',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,token:p.token}),signal:controller.signal});
   if(response.ok){let result;try{result=await response.json();}catch(_){return {state:'wait'};}return result.accepted===1?{state:'sent',day:result.day,remaining:result.remaining,gift:result.gift}:{state:'wait'};}
   if(response.status===429){let result={};try{result=await response.json();}catch(_){}return {state:'wait',limited:true,notBefore:typeof result.retryAt==='string'&&Number.isFinite(Date.parse(result.retryAt))?result.retryAt:nextDay()};}
   if([401,403].includes(response.status))return {state:'auth',error:'プロフィールの認証を確認できませんでした。'};
   if([400,413].includes(response.status))return {state:'rejected',error:'送れませんでした。内容を確認してください。'};
   return {state:'wait'};
  }catch(_){return {state:'wait'};}finally{clearTimeout(timer);}
 }
 function applyResult(id,item,result){
  const s=read(id),h=s.history.find(x=>x.id===item.payload.id),q=s.queue.find(x=>x.payload.id===item.payload.id);
  if(!q)return;
  if(result.state==='sent'){
   if(result.gift&&global.PersonalGifts)global.PersonalGifts.accept(result.gift,id);
   if(result.day===day()&&Number.isInteger(result.remaining)&&result.remaining>=0&&result.remaining<=5)
    s.quota={day:day(),count:Math.max(s.quota.day===day()?s.quota.count:0,5-result.remaining)};
   if(h){h.state='sent';delete h.reason;}
   s.queue=s.queue.filter(x=>x.payload.id!==item.payload.id);
  }else if(result.state==='rejected'&&item.payload.version===VERSION){
   // Preserve even permanently rejected PWA messages for a corrected receiver.
   q.notBefore=nextDay();if(h){h.state='wait';}
  }else if(result.state==='rejected'||result.state==='cancelled'){
   s.history=s.history.filter(x=>x.id!==item.payload.id);
   if(result.state==='rejected'){
    const receipt={...(h||item.payload),state:'rejected',reason:result.error};
    s.history=[receipt,...s.history].slice(0,20);
   }
   s.queue=s.queue.filter(x=>x.payload.id!==item.payload.id);
   if(s.quota.day===day(item.reservedAt))s.quota.count=Math.max(0,s.quota.count-1);
  }else if(result.state==='auth'){
   const receipt=h||{...item.payload};
   receipt.state='auth';receipt.reason=result.error;
   if(!h)s.history=[receipt,...s.history].slice(0,20);
  }
  if(result.notBefore){q.notBefore=result.notBefore;s.blockedUntil=result.notBefore;}
  write(id,s);
  if(result.state==='sent'&&global.PersonalGifts?.pending?.()){
   // If reconnect started a gift lookup before feedback arrived, reconcile after that lookup.
   const gifts=global.PersonalGifts;void gifts.sync().then(()=>gifts.pending()?gifts.sync():undefined).catch(()=>{});
  }
 }
 async function flush(){
  const p=profile();if(global.navigator?.onLine===false||!p||global.MonsterProfiles?.available?.()===false)return;
  try{
   await scopedLock(p.id,async()=>{
    const s=read(p.id);
    if(Date.parse(s.blockedUntil)>Date.now())return;
    for(const item of s.queue.slice()){
     if(Date.parse(item.notBefore)>Date.now())continue;
     const result=await transmit(p,item);
     applyResult(p.id,item,result);
     if(result.state==='auth'||result.state==='wait')break;
    }
   });
   if(root()?.classList.contains('active')&&!sending)render();
  }catch(_){/* Storage/network failures never block game startup. */}
 }
 async function submit(){
  if(sending||!draft.kind||draft.body.trim().length<2||draft.body.length>1000)return;
  const p=profile();if(!p)return;let staged=false;sending=true;error='';refresh();
  try{await scopedLock(p.id,async()=>{
   const s=read(p.id);if(!remaining(s))throw Error('今日はもう送れません');
   const at=Date.now(),payload={id:crypto.randomUUID(),profileId:p.id,...context(),
    kind:draft.kind,screen:draft.screen,body:draft.body.trim(),createdAt:new Date(at).toISOString()};
   // Reserve the daily gift and the message in one durable write before any network work.
   const today=day(at), legacy=s.history.some(h=>h.version!==VERSION&&h.state==='sent'&&
     h.body.trim().length>=THANKS_MIN_LENGTH&&day(Date.parse(h.createdAt))===today);
   payload.localThanks=payload.body.length>=THANKS_MIN_LENGTH&&s.lastThanksDay!==today&&!legacy&&!global.PersonalGifts?.alreadyThanked?.(today);
   if(payload.localThanks){
     s.lastThanksDay=today;
     s.rewards=(s.rewards||[]).filter(g=>!(typeof save==='object'&&save.giftClaimedIds?.includes(g.id)));
     s.rewards.push({id:'pg-auto-'+payload.id,profileId:p.id,feedbackId:payload.id,type:'auto',title:'意見箱のお礼',
       letter:'意見を送ってくれてありがとう。開発の参考にします。',createdAt:payload.createdAt,claimedAt:null,rewards:[{kind:'coins',amount:500}]});
   }
   const item={payload,reservedAt:at};s.queue.push(item);s.history.unshift({...payload,state:'wait'});s.history=s.history.slice(0,20);
   s.quota={day:today,count:(s.quota.day===today?s.quota.count:0)+1};write(p.id,s);staged=true;
   completion=payload.localThanks?'gift':'sent';draft={kind:null,screen:classify(contextScreen),body:''};
  });}catch(e){if(staged){completion='wait';draft={kind:null,screen:classify(contextScreen),body:''};}else error=e.message||'控えを保存できませんでした。もう一度お試しください。';}finally{sending=false;render();if(staged)void flush();}
 }
 global.MonsterFeedback={
  screenChanged(id,previous){if(id==='feedbackBox'){contextScreen=previous==='moreMenu'?lastScreen:previous||lastScreen;draft.screen=classify(contextScreen);completion=null;error='';try{localStorage.setItem('mb_feedback_seen_v1','1');}catch(_){}badge();render();void flush();}else if(id!=='moreMenu'){lastScreen=id;}},
  start(){if(started)return;started=true;badge();void flush();global.document?.addEventListener?.('visibilitychange',()=>{if(!document.hidden)void flush();});global.addEventListener('online',()=>void flush());global.addEventListener('storage',event=>{if(event.key===key(profile()?.id)&&root()?.classList.contains('active')&&!sending)render();});},
  awaits(id,uuid){return read(id).queue.some(i=>i.payload.id===uuid);},
  pending(){try{return read(profile().id).queue.length;}catch{return 0;}},
  rewards(id){try{return id===profile()?.id?(read(id).rewards||[]):[];}catch{return [];}},
  flush
 };
})(globalThis);
