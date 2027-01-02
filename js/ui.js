const GAME_LINE_ICONS=Object.freeze({
  lock:'<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
  unlock:'<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 0 1 5.7-1.3"/>',
  edit:'<path d="m5 15-1 5 5-1L20 8l-4-4ZM14 6l4 4"/>',
  check:'<path d="m5 12 4 4L19 6"/>'
});
function gameLineIcon(name){
  const paths=Object.hasOwn(GAME_LINE_ICONS,name)?GAME_LINE_ICONS[name]:'';
  return paths?`<svg class="game-line-icon" aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`:'';
}
function typesHtml(ts) {
  return skillTypeChips(ts);
}
function vis(m, imageAttributes = '') {
  if (m.imgKey && IMG[m.imgKey]) {
    const attributes = imageAttributes ? ` ${imageAttributes}` : '';
    return `<img${attributes} src="${IMG[m.imgKey]}" alt="${m.name}" style="width:120px;height:120px;object-fit:contain;border-radius:12px;display:block;margin:0 auto;">`;
  }
  if (m.artworkPending && isCharacterUnit(m)) return `<div class="character-artwork-pending" role="img" aria-label="${m.name}"><div class="emoji" aria-hidden="true">画像準備中</div><small>${m.name}</small></div>`;
  return `<div class="unit-artwork-placeholder" role="img" aria-label="${escapeGameHtml(m.name)}">画像準備中</div>`;
}
const uiMotionTimers = new WeakMap();
function replayUiMotion(element, className, duration=700) {
  if (!element) return;
  let timers = uiMotionTimers.get(element);
  if (!timers) uiMotionTimers.set(element, timers = new Map());
  clearTimeout(timers.get(className));
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
  timers.set(className, setTimeout(() => {
    element.classList.remove(className);
    timers.delete(className);
  }, duration));
}
function showUiNotice(message, kind='success') {
  if(kind==='error'&&typeof gameAudioPlay==='function')gameAudioPlay('error');
  let notice = document.getElementById('uiNotice');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'uiNotice';
    notice.className = 'ui-notice';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    document.body.appendChild(notice);
  }
  notice.className = `ui-notice is-${kind}`;
  notice.textContent = message;
  replayUiMotion(notice, 'is-visible', 2200);
}
function dismissUiNotice() {
  const notice = document.getElementById('uiNotice');
  if (!notice) return;
  const timers = uiMotionTimers.get(notice);
  clearTimeout(timers?.get('is-visible'));
  timers?.delete('is-visible');
  notice.classList.remove('is-visible');
  notice.textContent = '';
}
let gameConfirmSession=null;
function closeGameConfirmForNavigation(){
  gameConfirmSession?.finish(false,{restoreFocus:false});
}
function gameConfirm({title='確認',body='',okLabel='OK',cancelLabel='キャンセル',danger=false}={}){
  // Reject overlapping confirmations rather than replacing an approved action.
  if(gameConfirmSession||document.getElementById('itemQuantityDialog')?.open)return Promise.resolve(false);
  const dialog=document.createElement('dialog');
  if(typeof dialog.showModal!=='function')return Promise.resolve(false);
  dialog.id='gameConfirmDialog';
  dialog.className='game-confirm-dialog';
  dialog.setAttribute('aria-labelledby','gameConfirmTitle');
  if(body)dialog.setAttribute('aria-describedby','gameConfirmBody');
  const sheet=document.createElement('section');
  sheet.className='game-confirm-sheet roster-sheet';
  const heading=document.createElement('h2');heading.id='gameConfirmTitle';heading.textContent=title;
  const copy=document.createElement('p');copy.id='gameConfirmBody';copy.className='game-confirm-body';copy.textContent=body;
  const actions=document.createElement('div');actions.className='roster-sheet-buttons';
  const cancel=document.createElement('button');cancel.type='button';cancel.dataset.gameConfirmAction='cancel';cancel.textContent=cancelLabel;cancel.autofocus=true;
  const ok=document.createElement('button');ok.type='button';ok.dataset.gameConfirmAction='ok';ok.textContent=okLabel;
  if(danger)ok.className='roster-danger';
  actions.append(cancel,ok);sheet.append(heading);if(body)sheet.append(copy);sheet.append(actions);dialog.append(sheet);
  const previousFocus=document.activeElement;
  return new Promise(resolve=>{
    const session={finish};
    function onNavigation(){finish(false,{restoreFocus:false});}
    function finish(accepted,{restoreFocus=true}={}){
      if(gameConfirmSession!==session)return;
      gameConfirmSession=null;
      ok.disabled=true;cancel.disabled=true;
      window.removeEventListener('pagehide',onNavigation);
      window.removeEventListener('popstate',onNavigation);
      if(dialog.open)dialog.close();
      dialog.remove();
      if(restoreFocus&&previousFocus?.isConnected)previousFocus.focus?.({preventScroll:true});
      resolve(accepted===true);
    }
    gameConfirmSession=session;
    cancel.addEventListener('click',()=>finish(false));
    ok.addEventListener('click',()=>finish(true));
    dialog.addEventListener('click',event=>{if(event.target===dialog)finish(false);});
    dialog.addEventListener('cancel',event=>{event.preventDefault();event.stopPropagation();finish(false);});
    dialog.addEventListener('close',()=>finish(false));
    dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
    try{
      document.body.append(dialog);
      dialog.showModal();
      window.addEventListener('pagehide',onNavigation);
      window.addEventListener('popstate',onNavigation);
    }catch(_error){finish(false);}
  });
}
function show(id,{readOnlyStoryReplay=false}={}) {
  if(id==='characterDex')id='dex';
  const replayNavigation=readOnlyStoryReplay&&(id==='prologuePart2'||id==='prologueV2'||id==='storyMode');
  const feedbackPreviousScreen=prepareScreenChange(id);
  const {screenId,gachaTarget}=resolveScreenRoute(id);
  if(screenId==='expedition'&&feedbackPreviousScreen!=='expedition'){
    expeditionNavSection=appNavigationSection(feedbackPreviousScreen)==='battle'?'battle':'more';
  }
  if(!activateGameScreen(screenId,feedbackPreviousScreen))return;
  // Replay switches between two story screens without refreshing lazy save state
  // (including G-BLESS's weekly reset) or presenting a pending rank reward.
  if(!replayNavigation&&!document.body?.dataset?.storyPractice){
    updateAppResourceBar();
    updateContractorRankHeader();
  }
  renderScreenContent(screenId);
  finishScreenChange(screenId,gachaTarget,replayNavigation);
}

function prepareScreenChange(id){
  if(document.querySelector('.screen.active')?.id!==id){
    closeGameConfirmForNavigation();
    if(typeof closeItemQuantity==='function')closeItemQuantity();
  }
  if(typeof prologuePart2ScreenChanged==='function')prologuePart2ScreenChanged(id);
  if(typeof prologueV2ScreenChanged==='function')prologueV2ScreenChanged(id);
  if(typeof renewalScreenChanged==='function')renewalScreenChanged(id);
  if(typeof autoScreenChange==='function')autoScreenChange(id);
  if(typeof closeRoadmapSheet==='function')closeRoadmapSheet();
  if(id!=='giftBox'&&typeof closeGiftDialog==='function')closeGiftDialog();
  if(id!=='home'&&typeof closeHomeMissions==='function')closeHomeMissions();
  const feedbackPreviousScreen=document.querySelector('.screen.active')?.id;
  if(typeof rosterScreenChanged==='function')rosterScreenChanged(id);
  if(typeof worldMapPartyScreenChanged==='function')worldMapPartyScreenChanged(id);
  if(typeof materialQuestScreenChanged==='function')materialQuestScreenChanged(id);
  if(typeof gachaResultSession!=='undefined'&&gachaResultSession&&typeof dismissGachaResult==='function')dismissGachaResult(false);
  if(typeof gachaCinema!=='undefined'&&gachaCinema)gachaCinema.finish();
  if(typeof closeGachaRates==='function')closeGachaRates();
  if(id==='gachaHub'&&document.querySelector('.screen.active')?.id!=='gachaHub'&&typeof gachaTab!=='undefined')gachaTab='character';
  return feedbackPreviousScreen;
}

// Cancellation uses the requested gacha route even when all tabs share one screen.
function resolveScreenRoute(gachaLogicalId){
  const gachaTarget=typeof gachaRoute==='function'&&gachaRoute(gachaLogicalId);
  const id=gachaTarget?'gachaHub':gachaLogicalId;
  if(id!=='battleChoices'&&typeof cleanupWorldMapViewport==='function')cleanupWorldMapViewport({reset:true});
  if(gachaLogicalId!=='characterGacha'&&typeof cancelPendingCharacterGacha==='function')cancelPendingCharacterGacha();
  if(typeof cancelSoulContractPresentation==='function')cancelSoulContractPresentation();
  // Finishing the cinema above can open a fresh result before navigation.
  if(typeof gachaResultSession!=='undefined'&&gachaResultSession)dismissGachaResult(false);
  if(id==='contractConfirm')setTimeout(refreshContractScrollDisplay,0);
  return {screenId:id,gachaTarget};
}

function activateGameScreen(id,feedbackPreviousScreen){
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(id);
  if (!target) return false;
  if (id !== feedbackPreviousScreen && (id === 'battle' || id === 'evolution')) dismissUiNotice();
  target.classList.add('active');
  if(typeof syncHomeBannerTimer==='function')syncHomeBannerTimer(id);
  if(id==='expedition'&&typeof markExpeditionReturnsSeen==='function')markExpeditionReturnsSeen();
  if(typeof gameAudioScreenChanged==='function')gameAudioScreenChanged(id);
  if(typeof MonsterFeedback!=='undefined')MonsterFeedback.screenChanged(id,feedbackPreviousScreen);
  if(typeof PersonalGifts!=='undefined')PersonalGifts.screenChanged(id);
  replayUiMotion(target, 'ui-screen-enter', 320);
  updateAppNavigation(id);
  return true;
}

function renderScreenContent(id){
  if (id === 'home') renderHome();
  if (id === 'homeFavoriteSelect') renderHomeFavoriteOptions();
  if (id === 'giftBox' && typeof renderGiftBox === 'function') renderGiftBox();
  if (id === 'roadmap' && typeof renderRoadmap === 'function') renderRoadmap();
  if (id === 'notices' && typeof renderNotices === 'function') renderNotices();
  if (id === 'growthHub' && typeof renderAuthority==='function') renderAuthority();
  if (id === 'party')    renderParty();
  if (id === 'skillDex') renderSkillDex();
  if (id === 'skillSynthesis') renderSkillSynthesis();
  if (id === 'dexHub')   renderDexHub();
  if (id === 'dex')      renderDex();
  if (id === 'mapDex')   renderMapDex();
  if (id === 'itemDex')  renderItemDex();
  if (id === 'contractorRank') renderContractorRank();
  if (id === 'contractorRankRewards') renderContractorRankRewards();
  if (id === 'contractorTitles') renderContractorTitles();
  if (id === 'storyMode' && typeof renderStoryMode === 'function') renderStoryMode();
  if (id === 'partySet') {
    renderPartySetup();
    if (typeof renderProloguePart2PartyReturn==='function') renderProloguePart2PartyReturn();
    if (typeof renderPrologueV2PartyReturn==='function') renderPrologueV2PartyReturn();
    if (typeof renderMapStoryPartyReturn==='function') renderMapStoryPartyReturn();
    if (typeof renderWorldMapPartyReturn==='function') renderWorldMapPartyReturn();
  }
  if (id === 'battleChoices' && typeof renderProloguePart2ReturnRoute==='function') renderProloguePart2ReturnRoute();
  if (id === 'shop')     renderShop();
  if (id === 'itemGacha') renderItemGacha();
  if (id === 'characterGacha') renderCharacterGacha();
  if (id === 'skillGacha') renderSkillGacha();
  if (id === 'battleItemSelect') renderBattleItemSelect();
  if (id === 'skillEdit') renderSkillEdit();
  if (id === 'moreMenu' && typeof updateTutorialMenuSummary === 'function') updateTutorialMenuSummary();
}

function finishScreenChange(id,gachaTarget,replayNavigation){
  if(gachaTarget)openGachaTab(typeof gachaTarget==='string'?gachaTarget:gachaTab,{guide:false});
  // Rendering can enter or exit practice. Read its current state again.
  if(!replayNavigation&&!document.body?.dataset?.storyPractice){
    if(typeof handleTutorialScreenChange==='function')handleTutorialScreenChange(gachaTarget&&gachaTab==='skill'?'skillGacha':id);
    scheduleContractorRankUpPresentation();
  }else clearTimeout(contractorRankUpTimer);
  if(typeof prologuePart2RenderOptionalEntry==='function')prologuePart2RenderOptionalEntry(id);
  if(typeof battleUiScreenChanged==='function')battleUiScreenChanged(id);
  if(typeof syncBattleIdleMedia==='function')syncBattleIdleMedia();
  if(typeof syncWaterHomeMedia==='function')syncWaterHomeMedia();
  if(typeof applyNonbattleTheme==='function')applyNonbattleTheme(document.querySelector('.screen.active')?.id || id);
}

function openBattleHub(){
  const party = typeof getPartyInstances === 'function' ? getPartyInstances() : [];
  if(party.length && typeof startBattleFromParty === 'function'){
    startBattleFromParty();
    return;
  }
  show('partySet');
}
function openHomeAdventure(){
  if(typeof tutorialCurrentStepId==='function'&&tutorialCurrentStepId()==='home_requests'){
    openBattleHub();
    return;
  }
  if(typeof openStoryMode==='function')openStoryMode();
}
function compactAppCoinText(coins){
  for(const [unit,label] of [[1e16,'京'],[1e12,'兆'],[1e8,'億'],[1e4,'万']]){
    if(coins>=unit)return Math.floor(coins/unit).toLocaleString('ja-JP')+label;
  }
  return coins.toLocaleString('ja-JP');
}
function updateAppCoinBalance(coins=Number(save?.coins||0)){
  const coinView = document.getElementById('appCoinView');
  if(coinView){
    const full=coins.toLocaleString('ja-JP');
    const compact=coins>=100000;
    coinView.textContent=compact?compactAppCoinText(coins):full;
    // Keep the full balance available to assistive technology and on hover.
    const resource=coinView.closest?.('.app-resource');
    resource?.setAttribute('aria-label',`所持コイン ${full}`);
    coinView.title=full;
  }
}
function updateAppResourceBar(){
  if(typeof renderGBless==='function')renderGBless();
  updateAppCoinBalance();
  if(typeof updateExpeditionReturnBadges==='function')updateExpeditionReturnBadges();
}
const CONTRACTOR_EXP_SOURCE_LABELS=Object.freeze({
  battle_easy:'難易度Ⅰ討伐勝利',battle_normal:'難易度Ⅱ討伐勝利',battle_hard:'難易度Ⅳ討伐勝利',battle_d1:'難易度Ⅰ討伐勝利',battle_d2:'難易度Ⅱ討伐勝利',battle_d3:'難易度Ⅲ討伐勝利',battle_d4:'難易度Ⅳ討伐勝利',battle_d5:'難易度Ⅴ討伐勝利',battle_extreme:'Extreme討伐勝利',multi_battle_bonus:'三つ巴・乱入戦勝利',
  contract_success:'契約成功',first_species_contract:'初めての種族と契約',dex_registration:'アニマ図鑑登録',item_dex_registration:'アイテム図鑑登録',map_dex_registration:'マップ図鑑登録',dex_milestone:'図鑑登録数達成',
  evolution:'進化',special_evolution:'特殊進化・合成',alchemy_success:'錬成成功',expedition_short:'短距離遠征',expedition_medium:'中距離遠征',expedition_long:'長距離遠征',boss_first_win:'ボス初回撃破',
  legacy_activity:'これまでの冒険記録',legacy_dex_milestone:'これまでの図鑑達成'
});
let contractorRankUpTimer=null;
let contractorRankUpPreviousFocus=null;
let contractorRewardSavePending=false;
function contractorExpSourceLabel(source){return CONTRACTOR_EXP_SOURCE_LABELS[source]||'冒険の記録';}
function updateContractorRankHeader(){
  if(typeof contractorRankProgress!=='function')return;
  const progress=contractorRankProgress(save?.contractor?.exp||0);
  const title=typeof equippedContractorTitle==='function'?equippedContractorTitle():null;
  const view=document.getElementById('contractorRankView');
  const summary=document.getElementById('contractorRankMenuSummary');
  const titleSummary=document.getElementById('contractorTitleMenuSummary');
  const unlockedTitleCount=Array.isArray(save?.contractor?.unlockedTitleIds)?CONTRACTOR_TITLE_CATALOG.filter(entry=>save.contractor.unlockedTitleIds.includes(entry.id)).length:0;
  if(view)view.textContent=`Rank ${progress.rank}`;
  if(typeof syncWaterHomeRank==='function')syncWaterHomeRank();
  if(summary)summary.textContent=`Rank ${progress.rank}・${title?.name||'称号未設定'}`;
  if(titleSummary)titleSummary.textContent=title?`装備中：${title.name}`:`${unlockedTitleCount}個獲得・称号未設定`;
}
function showContractorRank(){show('contractorRank');}
function showContractorRankRewards(){show('contractorRankRewards');}
function showContractorTitles(){show('contractorTitles');}
function contractorRecentExpTime(value){
  const date=new Date(value);
  if(!value||Number.isNaN(date.getTime()))return '';
  return new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(date);
}
function renderContractorRank(){
  const content=document.getElementById('contractorRankContent');
  if(!content||typeof contractorRankProgress!=='function')return;
  const state=ensureContractorState();
  const progress=contractorRankProgress(state.exp);
  const equipped=equippedContractorTitle();
  const nextTitle=CONTRACTOR_TITLE_CATALOG.find(title=>title.category==='rank'&&title.rank>progress.rank)||null;
  const recent=[...state.recentExp].reverse().slice(0,8);
  const unlockedRankTitles=CONTRACTOR_TITLE_CATALOG.filter(title=>title.category==='rank'&&state.unlockedTitleIds.includes(title.id));
  const pendingRewardRanks=unclaimedContractorRankRewardRanks();
  const nextReward=progress.rank<CONTRACTOR_MAX_RANK?contractorRankReward(progress.rank+1):null;
  const progressText=progress.isMax?'MAX':`${progress.currentExp.toLocaleString('ja-JP')} / ${progress.requiredExp.toLocaleString('ja-JP')} EXP`;
  const migration=state.legacyMigrationSummary?.eligible?`<p class="contractor-migration-note">以前の勝利・図鑑・遠征記録から <strong>${Number(state.legacyMigrationSummary.grantedExp||0).toLocaleString('ja-JP')} EXP</strong> を復元済みです。</p>`:'';
  content.innerHTML=`
    <section class="contractor-rank-hero">
      <span>CONTRACTOR STATUS</span><strong>Rank ${progress.rank}</strong><p>${equipped?.name||'称号未設定'}</p><button type="button" class="contractor-title-link" onclick="showContractorTitles()">称号を変更 ›</button>
      <div class="contractor-rank-progress" role="progressbar" aria-label="次の契約者ランクまで" aria-valuemin="0" aria-valuemax="${progress.requiredExp||1}" aria-valuenow="${progress.isMax?1:progress.currentExp}"><i style="width:${Math.round(progress.ratio*100)}%"></i></div>
      <div class="contractor-rank-progress-copy"><span>${progressText}</span><span>${progress.isMax?'最高ランク到達':`あと ${progress.remainingExp.toLocaleString('ja-JP')} EXP`}</span></div>
      <small>累計 ${progress.totalExp.toLocaleString('ja-JP')} EXP</small>
    </section>
    ${migration}
    <section class="contractor-rank-card contractor-reward-preview">
      <div class="contractor-rank-card-heading"><div><span class="ui-eyebrow">RANK REWARDS</span><h2>ランク報酬</h2></div><b>${pendingRewardRanks.length?`未受取 ${pendingRewardRanks.length}件`:'未受取なし'}</b></div>
      ${pendingRewardRanks.length?`<p>${pendingRewardRanks.length===1?`Rank ${pendingRewardRanks[0]}の報酬`:`Rank ${pendingRewardRanks[0]}など${pendingRewardRanks.length}件`}を受け取れます。</p><button type="button" onclick="claimAllContractorRewardsUi()">未受取をまとめて受け取る</button>`:nextReward?`<p>次はRank ${nextReward.rank}で新しい報酬を受け取れます。</p>`:'<p>Rank 50までの報酬をすべて受け取りました。</p>'}
      <button type="button" class="secondary-button" onclick="showContractorRankRewards()">報酬一覧を見る ›</button>
    </section>
    <section class="contractor-rank-card">
      <div class="contractor-rank-card-heading"><div><span class="ui-eyebrow">NEXT TITLE</span><h2>次の称号</h2></div><b>${unlockedRankTitles.length} / ${CONTRACTOR_TITLE_CATALOG.filter(title=>title.category==='rank').length}</b></div>
      ${nextTitle?`<div class="contractor-next-title"><span>Rank ${nextTitle.rank}</span><div><strong>${nextTitle.name}</strong><small>${nextTitle.description}</small></div></div>`:`<div class="contractor-next-title is-complete"><span>★</span><div><strong>ランクの称号をすべて獲得</strong><small>星を結ぶ契約者として歩み続けましょう。</small></div></div>`}
    </section>
    <section class="contractor-rank-card">
      <div class="contractor-rank-card-heading"><div><span class="ui-eyebrow">RECENT EXP</span><h2>最近の契約者EXP</h2></div></div>
      <div class="contractor-exp-history">${recent.length?recent.map(entry=>`<div><span>＋${Number(entry.amount||0).toLocaleString('ja-JP')}</span><strong>${contractorExpSourceLabel(entry.source)}</strong><small>${contractorRecentExpTime(entry.awardedAt)}</small></div>`).join(''):'<p>まだ契約者EXPの獲得記録はありません。</p>'}</div>
    </section>
    <section class="contractor-rank-card contractor-exp-guide">
      <div class="contractor-rank-card-heading"><div><span class="ui-eyebrow">HOW TO GROW</span><h2>契約者ランクの上げ方</h2></div></div>
      <div><span><strong>討伐・ボス撃破</strong></span><span><strong>契約・図鑑登録</strong></span><span><strong>進化・錬成</strong></span><span><strong>遠征完了</strong></span></div>
      <p>ランクで能力や機能は変わらない</p>
    </section>`;
}
function contractorRewardItemMeta(itemId){return (typeof ITEM_BY_ID!=='undefined'&&ITEM_BY_ID[itemId])||{id:itemId,name:itemId,icon:'🎁'};}
function contractorRewardParts(reward){
  if(!reward)return [];
  const parts=[];
  if(reward.coins>0)parts.push(`コイン ${reward.coins.toLocaleString('ja-JP')}枚`);
  Object.entries(reward.items).forEach(([itemId,count])=>{const item=contractorRewardItemMeta(itemId);parts.push(`${item.icon||'🎁'} ${item.name} ×${count}`);});
  const title=reward.titleId?contractorTitleById(reward.titleId):null;
  if(title)parts.push(`称号「${title.name}」（到達時獲得）`);
  return parts;
}
function contractorRewardCard(reward,{compact=false}={}){
  const state=ensureContractorState();
  const currentRank=contractorRankFromExp(state.exp);
  const claimed=state.claimedRankRewards.includes(reward.rank);
  const available=currentRank>=reward.rank&&!claimed;
  const status=claimed?'受取済み':available?'受取可能':`Rank ${reward.rank}で解放`;
  const action=available?`<button type="button" onclick="claimContractorRewardUi(${reward.rank})">受け取る</button>`:`<button type="button" disabled>${status}</button>`;
  return `<article class="contractor-reward-card${claimed?' is-claimed':''}${available?' is-available':''}${currentRank<reward.rank?' is-locked':''}${compact?' is-compact':''}">
    <div class="contractor-reward-rank"><small>RANK</small><strong>${reward.rank}</strong></div>
    <div class="contractor-reward-copy"><span>${status}</span><div>${contractorRewardParts(reward).map(part=>`<p>${part}</p>`).join('')}</div></div>${action}
  </article>`;
}
function renderContractorRankRewards(){
  const content=document.getElementById('contractorRewardContent');
  if(!content||typeof contractorRankReward!=='function')return;
  const progress=contractorRankProgress(save?.contractor?.exp||0);
  const pendingRanks=unclaimedContractorRankRewardRanks();
  const pendingRewards=pendingRanks.map(contractorRankReward).filter(Boolean);
  const nextRewards=CONTRACTOR_RANK_REWARD_CATALOG.filter(reward=>reward.rank>progress.rank).slice(0,5);
  content.innerHTML=`<section class="contractor-reward-summary">
      <div><span class="ui-eyebrow">CURRENT RANK</span><strong>Rank ${progress.rank}</strong>${pendingRanks.length?`<small>未受取 ${pendingRanks.length}件</small>`:''}</div>
      <button type="button" onclick="claimAllContractorRewardsUi()" ${pendingRanks.length?'':'disabled'}>すべて受け取る</button>
    </section>
    <section class="contractor-reward-section"><div class="contractor-rank-card-heading"><div><span class="ui-eyebrow">AVAILABLE</span><h2>受取可能な報酬</h2></div></div>
      <div class="contractor-reward-list">${pendingRewards.length?pendingRewards.map(reward=>contractorRewardCard(reward)).join(''):'<p class="contractor-reward-empty">現在受け取れる報酬はありません。</p>'}</div>
    </section>
    ${nextRewards.length?`<section class="contractor-reward-section"><div class="contractor-rank-card-heading"><div><span class="ui-eyebrow">UP NEXT</span><h2>次の報酬</h2></div></div><div class="contractor-reward-list">${nextRewards.map(reward=>contractorRewardCard(reward,{compact:true})).join('')}</div></section>`:''}
    <details class="contractor-reward-all"><summary>Rank 2〜50の全報酬を見る</summary><div class="contractor-reward-list">${CONTRACTOR_RANK_REWARD_CATALOG.map(reward=>contractorRewardCard(reward,{compact:true})).join('')}</div></details>`;
}
function contractorClaimNotice(result){
  const count=Array.isArray(result.claimedRanks)?result.claimedRanks.length:result.claimed?1:0;
  const parts=[];
  if(result.coins>0)parts.push(`コイン${result.coins.toLocaleString('ja-JP')}枚`);
  const itemCount=Object.values(result.items||{}).reduce((sum,value)=>sum+Number(value||0),0);
  if(itemCount)parts.push(`アイテム${itemCount}個`);
  return `ランク報酬${count>1?`${count}件`:''}を受け取りました${parts.length?`（${parts.join('・')}）`:''}。`;
}
function finishContractorRewardClaim(claimReward){
  let result,committed=false;
  // Item registration can grant EXP and request a Rank redraw inside the claim.
  // Keep that display unchanged until the whole reward has been saved.
  contractorRewardSavePending=true;
  try{committed=commitSaveMutation(()=>{result=claimReward();});}
  finally{contractorRewardSavePending=false;}
  if(!committed)return false;
  if(!result?.claimed)return false;
  showCommittedSaveResult(()=>{
    if(typeof updateItems==='function')updateItems();
    updateAppResourceBar();
    refreshContractorRankUi();
    if(typeof showUiNotice==='function')showUiNotice(contractorClaimNotice(result));
  });
  return true;
}
function claimContractorRewardUi(rank){
  const reward=contractorRankReward(rank);
  if(!reward||!unclaimedContractorRankRewardRanks().includes(reward.rank))return false;
  return finishContractorRewardClaim(()=>claimContractorRankReward(rank));
}
function claimAllContractorRewardsUi(){
  if(!unclaimedContractorRankRewardRanks().length)return false;
  return finishContractorRewardClaim(()=>claimAllContractorRankRewards());
}
function renderContractorTitles(){
  const content=document.getElementById('contractorTitleContent');
  if(!content||typeof contractorTitleById!=='function')return;
  const state=ensureContractorState();
  const equipped=equippedContractorTitle();
  const unlocked=new Set(state.unlockedTitleIds);
  const unlockedCount=CONTRACTOR_TITLE_CATALOG.filter(title=>unlocked.has(title.id)).length;
  const cards=CONTRACTOR_TITLE_CATALOG.filter(title=>title.category!=='mission'||unlocked.has(title.id)).map(title=>{
    const isUnlocked=unlocked.has(title.id);
    const isEquipped=state.equippedTitleId===title.id;
    const action=isUnlocked
      ?`<button type="button" aria-pressed="${isEquipped}" onclick="setContractorTitle('${isEquipped?'':title.id}')">${isEquipped?'称号を外す':'この称号を装備'}</button>`
      :`<button type="button" disabled>Rank ${title.rank}で獲得</button>`;
    return `<article class="contractor-title-card${isUnlocked?' is-unlocked':' is-locked'}${isEquipped?' is-equipped':''}">
      <div class="contractor-title-medal" aria-hidden="true">${isUnlocked?gameLineIcon('check'):gameLineIcon('lock')}</div>
      <div class="contractor-title-copy"><span>${title.category==='mission'?'ミッション':'RANK '+title.rank}${isEquipped?'・装備中':''}</span><h2>${title.name}</h2>${title.description?'<p>'+title.description+'</p>':''}<small>${isUnlocked?'獲得済み':`契約者ランク ${title.rank}で獲得`}</small></div>${action}
    </article>`;
  }).join('');
  content.innerHTML=`<section class="contractor-title-current">
      <span class="ui-eyebrow">EQUIPPED TITLE</span><div><p><small>現在の称号</small><strong>${equipped?.name||'称号未設定'}</strong></p></div>
      <small>獲得済み ${unlockedCount} / ${CONTRACTOR_TITLE_CATALOG.length}</small>
    </section>
    <section class="contractor-title-list" aria-label="称号一覧">${cards}</section>
    `;
}
function setContractorTitle(titleId){
  if(titleId&&(!contractorTitleById(titleId)||!ensureContractorState().unlockedTitleIds.includes(titleId))){
    if(typeof showUiNotice==='function')showUiNotice('未獲得の称号は装備できません。','warning');
    return false;
  }
  const previous=equippedContractorTitle();
  let equipped=false;
  if(!commitSaveMutation(()=>{equipped=equipContractorTitle(titleId||null);}))return false;
  if(!equipped){
    if(typeof showUiNotice==='function')showUiNotice('未獲得の称号は装備できません。','warning');
    return false;
  }
  showCommittedSaveResult(()=>{
    const current=equippedContractorTitle();
    updateContractorRankHeader();
    renderContractorTitles();
    if(document.getElementById('contractorRank')?.classList.contains('active'))renderContractorRank();
    if(typeof showUiNotice==='function')showUiNotice(current?`称号「${current.name}」を装備しました。`:previous?'称号を外しました。':'称号未設定です。');
  });
  return true;
}
// A native modal makes the rank overlay behind it impossible to dismiss.
document.addEventListener('close',event=>{
  if(event.target?.id==='homeMissionsSheet'||event.target?.classList?.contains('gb-dialog'))scheduleContractorRankUpPresentation();
},true);
function contractorRankUpCanPresent(){
  if(typeof saveHoldActive==='function'&&saveHoldActive())return false;
  if(document.body?.dataset?.storyPractice)return false;
  if(document.getElementById('driftDialog')?.open)return false;
  if(['homeFaq','homeMissionsSheet','gBlessDialog','gBlessIchorDialog'].some(id=>document.getElementById(id)?.open))return false;
  const active=document.querySelector('.screen.active')?.id;
  return !(typeof monsterStatusUi!=='undefined'&&monsterStatusUi)&&!(typeof tutorialDefersRankUpPresentation==='function'&&tutorialDefersRankUpPresentation())&&!(typeof rosterUi!=='undefined'&&(rosterUi.selecting||rosterUi.detailUid||rosterUi.confirmation))&&!(typeof gachaResultBlocksRank==='function'&&gachaResultBlocksRank())&&!(typeof isCharacterGachaPresenting==='function'&&isCharacterGachaPresenting())&&!document.body.classList.contains('title-mode')&&!['battle','battleItemSelect','contractConfirm'].includes(active||'')&&document.getElementById('contractorRankUpOverlay')?.classList.contains('hidden');
}
function scheduleContractorRankUpPresentation(){
  clearTimeout(contractorRankUpTimer);
  const pending=save?.contractor?.pendingRankUps;
  if(!Array.isArray(pending)||!pending.length)return;
  contractorRankUpTimer=setTimeout(()=>{if(contractorRankUpCanPresent())presentNextContractorRankUp();},450);
}
function presentNextContractorRankUp(){
  const state=ensureContractorState();
  const entry=state.pendingRankUps[0];
  const overlay=document.getElementById('contractorRankUpOverlay');
  if(!entry||!overlay||!contractorRankUpCanPresent())return;
  contractorRankUpPreviousFocus=document.activeElement;
  document.getElementById('contractorRankUpValue').textContent=`Rank ${entry.fromRank} → Rank ${entry.toRank}`;
  const titles=(entry.unlockedTitleIds||[]).map(contractorTitleById).filter(Boolean);
  document.getElementById('contractorRankUpTitles').innerHTML=`${titles.length?titles.map(title=>`<p>称号「<strong>${title.name}</strong>」を獲得</p>`).join(''):'<p>新しいRankに到達しました。</p>'}<p>Rank ${entry.toRank}までの報酬を受け取れます。</p>`;
  overlay.classList.remove('hidden');
  overlay.querySelector('button')?.focus();
}
function closeContractorRankUp(){
  const overlay=document.getElementById('contractorRankUpOverlay');
  if(!overlay||overlay.classList.contains('hidden'))return;
  if(!commitSaveMutation(()=>{ensureContractorState().pendingRankUps.shift();}))return false;
  showCommittedSaveResult(()=>{
    overlay.classList.add('hidden');
    updateContractorRankHeader();
    if(document.getElementById('contractorRank')?.classList.contains('active'))renderContractorRank();
    if(document.getElementById('contractorTitles')?.classList.contains('active'))renderContractorTitles();
    if(document.getElementById('contractorRankRewards')?.classList.contains('active'))renderContractorRankRewards();
    contractorRankUpPreviousFocus?.focus?.();
    contractorRankUpPreviousFocus=null;
    scheduleContractorRankUpPresentation();
  });
  return true;
}
function refreshContractorRankUi(){
  if(contractorRewardSavePending)return;
  updateContractorRankHeader();
  if(document.getElementById('contractorRank')?.classList.contains('active'))renderContractorRank();
  if(document.getElementById('contractorTitles')?.classList.contains('active'))renderContractorTitles();
  if(document.getElementById('contractorRankRewards')?.classList.contains('active'))renderContractorRankRewards();
  scheduleContractorRankUpPresentation();
}
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.getElementById('contractorRankUpOverlay')?.classList.contains('hidden'))closeContractorRankUp();});
let expeditionNavSection='more';
function appNavigationSection(screenId){
  if(screenId==='expedition')return expeditionNavSection;
  if(['gachaHub','itemGacha','skillGacha','characterGacha'].includes(screenId)) return 'gacha';
  if(['party','partySet','skillEdit'].includes(screenId)) return 'monsters';
  if(['battleChoices','battleItemSelect','contractConfirm','battle'].includes(screenId)) return 'battle';
  if(['growthHub','fusion','alchemy','alchemyConfirm','alchemyResult','evolution','skillSynthesis'].includes(screenId)) return 'monsters';
  if(['roadmap','feedbackBox','moreMenu','contractorRank','contractorRankRewards','contractorTitles','notices','diagnosticsScreen','shop','typeChart','dexHub','dex','mapDex','itemDex','skillDex'].includes(screenId)) return 'more';
  return 'home';
}
function updateAppNavigation(screenId){
  const nav = document.querySelector('.app-bottom-nav');
  if(!nav) return;
  const battleActive = ['battle','battleItemSelect','contractConfirm'].includes(screenId);
  nav.classList.toggle('is-battle-hidden', battleActive);
  const section = appNavigationSection(screenId);
  nav.querySelectorAll('[data-nav]').forEach(button => button.classList.toggle('is-current', button.dataset.nav === section));
}
function homeFavoriteChoices(){
  return [...new Set((save.instances || []).map(instance=>instance.id))].map(id=>by(id)).filter(Boolean);
}
function homeFavoriteMonster(){
  const owned=homeFavoriteChoices();
  return owned.find(mon=>mon.id===save.homeFavoriteId) || owned[0] || null;
}
function renderHomeFavorite(){
  const stage=document.getElementById('homeFavoriteStage');
  if(!stage)return;
  const mon=homeFavoriteMonster();
  if(typeof renderWaterHomeFavorite==='function')renderWaterHomeFavorite(stage,mon);
}
function renderHomeFavoriteOptions(){
  const list=document.getElementById('homeFavoriteOptions');
  if(!list)return;
  const selected=homeFavoriteMonster();
  list.replaceChildren();
  const choices=homeFavoriteChoices();
  if(!choices.length){list.textContent='仲間を迎えると、ここから選べるようになります。';return;}
  choices.forEach(mon=>{
    const button=document.createElement('button');
    button.type='button';
    button.className='home-favorite-option';
    button.setAttribute('aria-pressed',String(mon.id===selected?.id));
    button.innerHTML=`${vis(mon, 'loading="lazy"')}<strong>${mon.name}</strong>${mon.id===selected?.id?'<small>表示中</small>':''}`;
    button.addEventListener('click',()=>selectHomeFavorite(mon.id));
    list.appendChild(button);
  });
}
function selectHomeFavorite(id){
  if(!homeFavoriteChoices().some(mon=>mon.id===id))return false;
  const previous=save.homeFavoriteId;
  save.homeFavoriteId=id;
  if(!saveGame()){save.homeFavoriteId=previous;return false;}
  show('home');
  return true;
}
function renderHome(){
  if(typeof DriftRecord!=='undefined')DriftRecord.refresh();
  if(typeof refreshGiftUi==='function')refreshGiftUi();
  if(typeof renderNonbattleHomeContext==='function')renderNonbattleHomeContext();
  if(typeof renderHomeBanners==='function')renderHomeBanners();
  if(typeof updateHomeMissionBadge==='function')updateHomeMissionBadge();
  renderHomeFavorite();
  if (typeof updateNoticeIndicators === 'function') updateNoticeIndicators();
  if (typeof renderHomeStoryCard === 'function') renderHomeStoryCard();
}
function showTypeChart() {
  show('typeChart');
  const el = document.getElementById('typeChartList');
  const basic6 = [['fire','ice','water'],['ice','grass','fire'],['grass','wind','ice'],['wind','thunder','grass'],['thunder','water','wind'],['water','fire','thunder']];
  const special3 = [['light','dark','star'],['dark','star','light'],['star','light','dark']];
  const row = ([atk,adv,bad]) =>
    `<div class="tw-item"><span class="tw-type ${atk}">${TN[atk]}</span>
     <span class="tw-adv">→×1.5 </span><span class="tw-type ${adv}">${TN[adv]}</span>
     <span class="tw-bad"> →×0.7 </span><span class="tw-type ${bad}">${TN[bad]}</span></div>`;
  el.innerHTML =
    `<div id="typeBasicChart" class="chart-group"><h2>基本6属性</h2><div class="type-wheel">${basic6.map(row).join('')}</div></div>` +
    `<div id="typeSpecialChart" class="chart-group"><h2>特殊3属性</h2><div class="type-wheel">${special3.map(row).join('')}</div></div>` +
    `<div id="typeDragonChart" class="chart-group"><h2><span class="dragon">竜</span>属性</h2><p style="text-align:left">竜は独立属性。竜同士の攻撃で少し有利（×1.2）。</p></div>`;
}

function bindTouchTapFallback(container,buttonAt,activate){
  let press=null,legacyClick=null;
  const clicks=new Map();
  const observe={capture:true,passive:true};
  const moved=(event,p)=>Math.hypot(event.clientX-p.x,event.clientY-p.y)>=8;
  document.addEventListener('pointerdown',event=>{
    if(!event.isTrusted)return;
    const now=performance.now();
    for(const [id,p] of clicks)if(p.until<now||id===event.pointerId)clicks.delete(id);
    legacyClick=null;
    if(press&&event.pointerType==='touch'){press.valid=false;return;}
    if(event.pointerType!=='touch'||!event.isPrimary||event.button!==0)return;
    const button=buttonAt(event.target);
    if(button)press={button,id:event.pointerId,x:event.clientX,y:event.clientY,scrollX,scrollY,valid:true};
  },observe);
  document.addEventListener('scroll',()=>{if(press)press.valid=false;},observe);
  document.addEventListener('pointermove',event=>{
    if(press?.id===event.pointerId&&moved(event,press))press.valid=false;
  },observe);
  const cancel=event=>{if(press?.id===event.pointerId)press=null;};
  document.addEventListener('pointercancel',cancel,observe);
  document.addEventListener('lostpointercapture',cancel,observe);
  document.addEventListener('pointerup',event=>{
    if(!event.isTrusted||press?.id!==event.pointerId)return;
    const p=press;press=null;
    // Implicit capture can still produce click on the original button after
    // the finger has left it. Match only this touch and its original button,
    // regardless of whether the release completes a valid tap.
    legacyClick={button:p.button,id:p.id,until:performance.now()+700};
    clicks.set(p.id,legacyClick);
    if(!p.valid||!event.isPrimary||moved(event,p)||scrollX!==p.scrollX||scrollY!==p.scrollY
      ||buttonAt(document.elementFromPoint(event.clientX,event.clientY))!==p.button)return;
    // A rapid tap after a swipe can reach pointerup without a native click.
    activate(p.button);
  },observe);
  container.addEventListener('click',event=>{
    const button=buttonAt(event.target);
    if(!button)return;
    if(event.isTrusted&&event.detail>0){
      const touchClick=event.pointerType==='touch';
      const legacy=!event.pointerType&&event.sourceCapabilities?.firesTouchEvents!==false;
      const completed=touchClick?clicks.get(event.pointerId):legacy?legacyClick:null;
      if(completed?.button===button&&completed.until>=performance.now()){
        clicks.delete(completed.id);
        if(legacyClick===completed)legacyClick=null;
        return;
      }
    }
    activate(button);
  });
}
