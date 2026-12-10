/* Two device-local anonymous profiles. Slot 1 retains the published save key. */
(function(global){
  'use strict';
  const META='mb_profiles_v1', PICK='mb_profile_tab_v1', BASE='mb_v95c';
  let state=null, slot=1, baseline=null, conflict=false, available=true;
  // crypto.randomUUID is missing on older browsers (e.g. Safari before 15.4);
  // without an ID the profiles became unavailable and saving stopped.
  const uuid=()=>{
    if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
    const b=crypto.getRandomValues(new Uint8Array(16));
    b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;
    const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
  };
  try{
    const pinned=sessionStorage.getItem(PICK);
    slot=Number(pinned)===2?2:1;
    const raw=localStorage.getItem(META);
    if(raw!==null){
      const candidate=JSON.parse(raw);
      if(candidate?.version!==1||!Array.isArray(candidate.profiles)||candidate.profiles.length!==2||
         candidate.profiles.some((p,i)=>p?.slot!==i+1||typeof p.id!=='string'||typeof p.token!=='string'))
        throw Error('プロフィール情報を読み込めません。');
      state=candidate;
    }
    else{state={version:1,selected:1,profiles:[1,2].map(n=>({slot:n,id:uuid(),token:uuid()+uuid(),name:n===1?'プレイヤー1':'プレイヤー2'}))};localStorage.setItem(META,JSON.stringify(state));}
    const requested=Number(pinned||state.selected);slot=requested===2?2:1;
    // Pin this tab before other tabs can change the shared default selection.
    sessionStorage.setItem(PICK,String(slot));
    baseline=localStorage.getItem(key(BASE));
  }catch(error){available=false;console.error('Profile storage unavailable',error);}
  function key(k){return slot===1?k:(k.startsWith(BASE)?`${BASE}_profile2${k.slice(BASE.length)}`:k);}
  function current(){return available?(state?.profiles.find(p=>p.slot===slot)||null):null;}
  function persist(){const fresh=JSON.parse(localStorage.getItem(META)||JSON.stringify(state));fresh.profiles=fresh.profiles.map(p=>p.slot===slot?current():p);fresh.selected=state.selected;localStorage.setItem(META,JSON.stringify(fresh));state=fresh;}
  function notify(text){if(typeof alert==='function')alert(text);}
  function canSwitch(){return !(typeof evolutionSaveBusy!=='undefined'&&evolutionSaveBusy)&&!(typeof battleItemSaveBusy!=='undefined'&&battleItemSaveBusy)&&!(typeof normalVictoryPending==='function'&&normalVictoryPending())&&!(typeof isCharacterGachaPresenting==='function'&&isCharacterGachaPresenting())&&(typeof busy==='undefined'||!busy||document.getElementById('battle')?.classList.contains('is-finished'));}
  global.MonsterProfiles={
    key,current,slot:()=>slot,available:()=>available,
    beforeSave(){if(!available)return false;let actual;try{actual=localStorage.getItem(key(BASE));}catch(_){notify('セーブを読み取れないため保存を停止しました。');return false;}if(conflict||actual!==baseline){conflict=true;notify('同じプロフィールが別の画面で更新されました。この画面からの保存を止めました。再読み込みしてください。');return false;}return true;},
    afterSave(raw){baseline=raw;},
    rename(name){if(!current())return false;const cleaned=String(name||'').trim().slice(0,20);if(!cleaned)return false;const old=current().name;current().name=cleaned;try{persist();return true;}catch(e){current().name=old;notify('名前を保存できませんでした。');return false;}},
    switchTo(n){
      if(!available||![1,2].includes(n)||n===slot)return false;
      if(!canSwitch()){notify('戦闘や演出が終わってから切り替えてください。');return false;}
      if(typeof saveGame==='function'&&!(typeof saveHoldActive==='function'&&saveHoldActive())&&!(typeof protectedPrimaryRaw!=='undefined'&&protectedPrimaryRaw!==null)&&!(typeof primaryReadFailed!=='undefined'&&primaryReadFailed)&&!saveGame())return false;
      const previousSelected=state.selected;let preferenceSaved=false;
      try{
        state.selected=n;persist();preferenceSaved=true;
        // Commit the tab selection last; a failed write leaves this tab pinned to its current slot.
        sessionStorage.setItem(PICK,String(n));
      }catch(error){
        state.selected=previousSelected;
        if(preferenceSaved){try{persist();}catch(_){/* Existing tabs keep their pinned selection. */}}
        notify('プロフィールを切り替えられませんでした。');return false;
      }
      try{location.reload();}catch(error){notify('切り替え先は保存済みです。画面を再読み込みしてください。');}
      return true;
    },
    mount(){const host=document.querySelector('#moreMenu .save-management');if(!host||host.querySelector('.profile-panel'))return;const panel=document.createElement('section');panel.className='panel profile-panel';const heading=document.createElement('h2');heading.textContent='アカウント切替';panel.append(heading);if(!available){const msg=document.createElement('p');msg.textContent='プロフィール情報を読み込めないため保存を停止しています。セーブを書き出してからブラウザ設定を確認してください。';panel.append(msg);host.append(panel);return;}const profile=current();const info=document.createElement('p');info.textContent=`使用中：${profile.name}（枠${slot}）`;panel.append(info);const id=document.createElement('p');id.className='profile-id';id.textContent=`管理用ID：${profile.id}`;panel.append(id);const input=document.createElement('input');input.type='text';input.maxLength=20;input.value=profile.name;input.setAttribute('aria-label','プロフィール名');panel.append(input);const rename=document.createElement('button');rename.type='button';rename.textContent='名前を保存';rename.onclick=()=>{if(this.rename(input.value))info.textContent=`使用中：${profile.name}（枠${slot}）`;};panel.append(rename);const change=document.createElement('button');change.type='button';const other=state.profiles.find(p=>p.slot!==slot);change.textContent=`${other.name}（枠${other.slot}）に切替`;change.onclick=()=>this.switchTo(other.slot);panel.append(change);const note=document.createElement('p');note.textContent='セーブは枠ごとに独立し、このブラウザに保存されます。ブラウザデータを削除する前に、各枠でセーブを書き出してください。';panel.append(note);host.append(panel);}
  };
  if(global.addEventListener)global.addEventListener('storage',event=>{if(event.key===key(BASE)&&event.newValue!==baseline)conflict=true;});
})(globalThis);
