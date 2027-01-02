function homeMissionStoryProgress(){
  const number=typeof currentStoryEpisode==='function'?currentStoryEpisode()?.number:null;
  return Number.isInteger(number)&&number>0?`序章 第${number}話を進行中`:'序章ストーリーを進めよう';
}
function syncHomeMissionDialogTimer(){
  if(typeof syncHomeBannerTimer==='function')syncHomeBannerTimer();
}
let missionGroup='explore';
function homeMissionRows(){
  const state=normalizeHomeMissions(save.homeMissions,save);
  const monsters=M.filter(m=>!isCharacterUnit(m));
  const prologue=monsters.filter(m=>(m.chapter||'序章')==='序章');
  const elements=[...new Set(monsters.flatMap(m=>m.types))];
  const owned=new Set([...save.caught,...save.instances.map(m=>m.id)]);
  const totals={maps:MAPS.length,prologueDex:prologue.length,elements:elements.length};
  const metrics={
    maps:MAPS.filter(m=>state.winsByMap[m.id]>0).length,
    dex:monsters.filter(m=>owned.has(m.id)).length,
    prologueDex:prologue.filter(m=>owned.has(m.id)).length,
    elements:elements.filter(type=>state.elementIds.includes(type)).length,
    cards:state.skillCardIds.filter(id=>SKILL110_IDS.includes(id)).length,
    firstHalf:Number((save.progress?.storyFlags?.prologueCompleted??save.progress?.tutorial?.prologueCompleted)===true),
    finale:Number(save.prologuePart2?.completed===true),
    mapStories:typeof MAP_STORIES==='undefined'?0:MAP_STORIES.filter(story=>story.episodes.length&&
      story.episodes.every(ep=>save.mapStories?.[story.id]?.episodes?.[ep.id]?.completed===true)).length,
    material:Number(!!save.materialQuest?.clearedDifficultyIds?.length),
    expeditions:save.expeditions?.completedCount||0
  };
  const rows=[];
  for(const group of Object.keys(MISSION_TABS)){
    const chain=HOME_MISSIONS.filter(m=>m.group===group).sort((a,b)=>Number(a.hidden)-Number(b.hidden)||a.order-b.order);
    let blocked=false;
    for(const m of chain){
      if(blocked&&!m.hidden)continue;
      const claimed=state.claimedIds.includes(m.id);
      if(!claimed&&!m.hidden)blocked=true;
      const [type,key]=m.metric.split(':');
      const value=type==='map'?state.winsByMap[key]:type==='difficulty'?state.winsByDifficulty[key]:
        type==='caught'?Number(owned.has(key)):metrics[type]??state[type];
      const target=m.target==='all'?totals[type]:m.target;
      const current=Math.min(Number(value)||0,target);
      const status=claimed?'claimed':target>0&&current>=target?'ready':'locked';
      rows.push({...m,current,target,state:status,isNew:!claimed&&m.added>MISSION_BASE_DATE&&!state.seenIds.includes(m.id)});
    }
  }
  return rows;
}
function updateHomeMissionBadge(rows=homeMissionRows()){
  const count=rows.filter(row=>row.state==='ready').length;
  const badge=document.getElementById('homeMissionCount');
  if(badge){badge.textContent=String(count);badge.hidden=count===0;}
  const button=document.getElementById('homeMissionButton');
  if(button)button.setAttribute('aria-label',count?`ミッション・受け取り可能 ${count} 件`:'ミッション');
}
function missionRewardView(r){
  const name=r.kind==='coins'?`コイン ${r.amount}枚`:r.kind==='title'?`称号「${r.name}」`:`${ITEM_BY_ID[r.id].name} ×${r.amount}`;
  const art=r.kind==='item'&&ITEM_IMG[r.id];
  const path=r.kind==='coins'?'M12 2a10 10 0 1 0 .01 0M12 6l4 6-4 6-4-6Z':
    r.kind==='title'?'M3 6l5 5 4-7 4 7 5-5-2 11H5ZM5 20h14':
    r.id==='gold_dust'?'M3 17l4-6 5 6-5 4ZM12 9l4-6 5 6-5 4ZM16 17h6m-3-3v6':
    r.id==='strong_incense'?'M3 13h18l-4 6H7ZM7 21h10M10 10c-6-4 3-4 0-8m5 8c-5-3 3-4 1-7':
    'M8 3h8M9 3v5a7 7 0 1 0 6 0V3M9 14h6m-3-3v6';
  return `<div class="home-mission-reward">${art?`<img alt="" src="${art}">`:`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="${path}"/></svg>`}<span>${name}</span></div>`;
}
function missionMarkup(row){
  const concealed=row.hidden&&row.state==='locked';
  const label=concealed?'？？？':row.name;
  const progress=concealed||row.state==='claimed'?'':`<small class="home-mission-progress">${row.current} / ${row.target} ${row.unit}</small>`;
  const action=row.state==='ready'?`<button type="button" class="home-mission-claim" onclick="claimHomeMission('${row.id}')">受け取る</button>`:
    `<span class="home-mission-status">${row.state==='claimed'?'受け取り済み':'進行中'}</span>`;
  return `<div class="home-mission-row" data-state="${row.state}"><div class="home-mission-copy">
    <div class="mission-meta">${row.isNew?'<b>NEW</b>':''}${row.hidden?'隠し':'第'+row.order+'段階'} ${progress}</div>
    <h3>${label}</h3>${missionRewardView(row.reward)}</div>${action}</div>`;
}
function selectMissionGroup(key){
  missionGroup=key;
  renderHomeMissions();
  document.querySelector('#missionTabs [aria-pressed="true"]')?.focus({preventScroll:true});
}
function renderHomeMissions(){
  const rows=homeMissionRows(),ready=rows.filter(r=>r.state==='ready');
  const visible=rows.filter(r=>r.group===missionGroup);
  const list=document.getElementById('homeMissionsList');
  const tabs=document.getElementById('missionTabs');
  if(tabs)tabs.innerHTML=Object.entries(MISSION_TABS).map(([key,label])=>{
    const mark=ready.some(r=>r.group===key)?'<i aria-label="受け取り可能"></i>':'';
    return `<button type="button" aria-pressed="${missionGroup===key}" onclick="selectMissionGroup('${key}')">${label}${mark}</button>`;
  }).join('');
  if(list){
    list.innerHTML=visible.map(missionMarkup).join('');
    const current=list.querySelector?.('[data-state]:not([data-state="claimed"])');
    list.scrollTop=current?Math.max(0,current.offsetTop-36):0;
  }
  const all=document.getElementById('missionClaimAll');
  if(all)all.disabled=!ready.length;
  updateHomeMissionBadge(rows);
  const fresh=visible.filter(r=>r.isNew).map(r=>r.id);
  if(fresh.length&&document.getElementById('homeMissionsSheet')?.open){
    commitSaveMutation(()=>save.homeMissions.seenIds.push(...fresh),{requireReadable:true});
  }
}
function showHomeMissions(){
  const sheet=document.getElementById('homeMissionsSheet');
  if(sheet&&!sheet.open){
    if(!sheet.dataset.missionCloseBound){
      // Native Escape also fires close; resume banner cycling for that path too.
      sheet.addEventListener('close',syncHomeMissionDialogTimer);
      sheet.dataset.missionCloseBound='true';
    }
    sheet.showModal();
    const ready=homeMissionRows().find(row=>row.state==="ready");
    if(ready)missionGroup=ready.group;
    renderHomeMissions();
    document.getElementById('homeMissionsClose')?.focus();
    syncHomeMissionDialogTimer();
  }
}
function closeHomeMissions(){
  const sheet=document.getElementById('homeMissionsSheet');
  if(!sheet?.open||typeof sheet.close!=='function')return;
  sheet.close();
  syncHomeMissionDialogTimer();
}
function claimHomeMission(id){return receiveMissionRewards([id]);}
function claimAllHomeMissions(){
  // Snapshot the visible steps across tabs. The next steps must be shown before claiming.
  return receiveMissionRewards(homeMissionRows().filter(r=>r.state==='ready').map(r=>r.id));
}
function receiveMissionRewards(ids){
  if(!ids.length||new Set(ids).size!==ids.length)return false;
  const available=()=>new Map(homeMissionRows().filter(r=>r.state==='ready').map(r=>[r.id,r.reward]));
  const preview=available();
  if(!ids.every(id=>preview.has(id)))return false;
  const committed=commitSaveMutation(()=>{
    const rewards=available();
    save.homeMissions=normalizeHomeMissions(save.homeMissions,save);
    for(const id of ids){
      const reward=rewards.get(id);
      if(!reward)throw new Error('mission_not_claimable');
      if(reward.kind==='title'){
        if(!contractorTitleById(reward.id))throw new Error('mission_unknown_title');
        unlockContractorTitle(reward.id);
      }else{
        const coins=reward.kind==='coins';
        if(!coins&&(reward.kind!=='item'||!ITEM_BY_ID[reward.id]))throw new Error('mission_unknown_reward');
        const bag=coins?save:save.items,key=coins?'coins':reward.id;
        const next=(bag[key]??0)+reward.amount;
        if(!Number.isSafeInteger(next)||!(reward.amount>0))throw new Error('mission_reward_limit');
        bag[key]=next;
      }
      save.homeMissions.claimedIds.push(id);
    }
  },{requireReadable:true});
  if(!committed)return false;
  showCommittedSaveResult(()=>{
    renderHomeMissions();
    if(typeof updateAppResourceBar==='function')updateAppResourceBar();
    const sheet=document.getElementById('homeMissionsSheet');
    if(sheet?.open)document.getElementById('homeMissionsClose')?.focus({preventScroll:true});
    if(typeof showUiNotice==='function')showUiNotice('報酬を受け取りました。','success');
  });
  return true;
}

// A quick tap after dismissing a rank-up may have no synthetic click.
// Use the shared touch handler, which also keeps keyboard activation and deduplicates clicks.
if(typeof bindTouchTapFallback==='function'){
  const button=document.getElementById('homeMissionButton');
  if(button?.addEventListener)bindTouchTapFallback(button,target=>button.contains(target)?button:null,showHomeMissions);
}
