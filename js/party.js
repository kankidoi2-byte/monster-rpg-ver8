/* Roster preferences are device-local; player save schema and IDs are unchanged. */
var ROSTER_FILTERS = {all:'すべて',star1:'★1',star2:'★2',star3:'★3+',duplicates:'重複'};
var ROSTER_SORTS = {newest:'入手が新しい順',oldest:'入手が古い順',rarity:'レアリティ順',level:'Lv順',dex:'図鑑番号順'};
var rosterUi = {identity:null,filter:'all',sort:'newest',selecting:false,selected:new Set(),detailUid:null,confirmation:null,busy:false,returnFocus:null};
function rosterEscape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function rosterLineMark(kind,fallback){
  return typeof gameLineIcon==='function'?gameLineIcon(kind):fallback;
}
function rosterIdentity(){return typeof saveTransactionIdentity==='function'?saveTransactionIdentity():'mb_v95c';}
function rosterPreferenceKey(){return `mb_roster_view_v1:${rosterIdentity()}`;}
function ensureRosterState(){
  if(rosterUi.identity===rosterIdentity())return;
  Object.assign(rosterUi,{identity:rosterIdentity(),renderLimit:0,filter:'all',sort:'newest',selecting:false,selected:new Set(),detailUid:null,confirmation:null,busy:false,returnFocus:null});
  Object.assign(rosterUi,{type:'',rarity:'',tag:'',uncaught:false});
  try{
    const pref=JSON.parse(localStorage.getItem(rosterPreferenceKey())||'null');
    if(pref&&Object.hasOwn(ROSTER_FILTERS,pref.filter)){
      const rarity={star1:'1',star2:'2',star3:'3+'}[pref.filter]||pref.rarity;
      Object.assign(rosterUi,animaFilterValues({...pref,rarity}),{filter:pref.filter==='duplicates'?'duplicates':'all'});
    }
    if(pref&&Object.hasOwn(ROSTER_SORTS,pref.sort))rosterUi.sort=pref.sort;
  }catch(_error){/* The roster works with storage disabled. */}
}
function setRosterView(kind,value){
  ensureRosterState();
  if(kind==='filter'&&value==='all')Object.assign(rosterUi,animaFilterValues(),{filter:'all'});
  else if(kind==='filter'&&value==='duplicates')rosterUi.filter=rosterUi.filter==='duplicates'?'all':'duplicates';
  else if(['type','rarity','tag'].includes(kind))Object.assign(rosterUi,animaFilterValues({...rosterUi,[kind]:value}));
  else if(kind==='sort'&&Object.hasOwn(ROSTER_SORTS,value))rosterUi.sort=value;
  else return;
  const {filter,sort,type,rarity,tag}=rosterUi;
  try{localStorage.setItem(rosterPreferenceKey(),JSON.stringify({filter,sort,type,rarity,tag}));}catch(_error){}
  rosterUi.renderLimit=0;
  const list=document.getElementById('partyList');if(list)list.scrollTop=0;
  renderParty();
}
/* Large rosters render in windows: the first window covers ordinary players in full;
   further tiles append when the end comes into view. Data, order and selection
   remain whole; only DOM creation is deferred. */
const ROSTER_RENDER_CHUNK=240;
// Keep a tutorial/focus target addressable even when it sorts last. Reserve a
// tile for it instead of rendering every preceding individual.
function renderRosterWindow(list,visible,current,required,renderItem,onLimit){
  list._rosterObserver?.disconnect?.();list._rosterObserver=null;
  const limit=Math.min(visible.length,Math.max(ROSTER_RENDER_CHUNK,current||0));
  const wanted=new Set(required.filter(Boolean));
  const pins=visible.map((ins,index)=>wanted.has(ins.uid)?index:-1).filter(i=>i>=0);
  let end=0,count=pins.length;
  while(end<visible.length&&(count<limit||pins.includes(end))){
    if(!pins.includes(end))count++;
    end++;
  }
  const rest=pins.filter(i=>i>=end);
  const first=visible.slice(0,end).concat(rest.map(i=>visible[i]));
  const remaining=()=>visible.length-count;
  const label=()=>`さらに表示（残り${remaining()}体）`;
  list.innerHTML=first.map(renderItem).join('')+(remaining()?`<button type="button" class="roster-more" data-roster-more>${label()}</button>`:'');
  onLimit(count);
  const more=list.querySelector?.('[data-roster-more]');if(!more)return;
  const anchors=rest.map((i,n)=>({i,el:list.children[end+n]}));
  const extend=()=>{
    if(!more.isConnected||!remaining())return;
    let budget=Math.min(ROSTER_RENDER_CHUNK,remaining());
    while(budget>0){
      const next=Math.min(end+budget,anchors[0]?.i??visible.length);
      if(next>end)(anchors[0]?.el||more).insertAdjacentHTML('beforebegin',visible.slice(end,next).map(renderItem).join(''));
      count+=next-end;budget-=next-end;end=next;
      if(anchors[0]?.i===end){anchors.shift();end++;}
    }
    onLimit(count);
    if(!remaining()){list._rosterObserver?.disconnect?.();more.remove();}
    else more.textContent=label();
  };
  more.onclick=extend;
  if(typeof IntersectionObserver==='function'){
    list._rosterObserver=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))extend();},{rootMargin:'600px 0px'});
    list._rosterObserver.observe(more);
  }
}
function rosterSpeciesCounts(){const counts=new Map();for(const ins of save.instances)counts.set(ins.id,(counts.get(ins.id)||0)+1);return counts;}
function rosterVisibleInstances(view=rosterUi){
  const counts=rosterSpeciesCounts(),order=new Map(save.instances.map((ins,i)=>[ins.uid,i]));
  const stars=ins=>(by(ins.id)?.rarity.match(/★/g)||[]).length;
  const filtered=view.type||view.rarity||view.tag;
  return save.instances.filter(ins=>{
    const mon=by(ins.id);if(!mon)return false;
    return (!filtered||animaMatches(mon,view))&&(view.filter!=='duplicates'||counts.get(ins.id)>1);
  }).sort((a,b)=>{
    const s=view.sort;
    const primary=s==='newest'?order.get(b.uid)-order.get(a.uid):s==='oldest'?order.get(a.uid)-order.get(b.uid):
      s==='rarity'?stars(b)-stars(a):s==='level'?b.level-a.level:animaDexNumber(by(a.id))-animaDexNumber(by(b.id));
    return primary||b.level-a.level||order.get(a.uid)-order.get(b.uid);
  });
}
function rosterTutorialProtected(ins){
  const tutorial=save.progress?.tutorial;
  if(!tutorial||tutorial.completed||tutorial.skipped||['completed','skipped'].includes(tutorial.status))return false;
  const targets=[];
  if(typeof tutorialContractInstanceUid==='function')targets.push(tutorialContractInstanceUid());
  if(typeof tutorialElnaContractInstance==='function')targets.push(tutorialElnaContractInstance()?.uid);
  if(typeof tutorialExpeditionCandidateInstance==='function')targets.push(tutorialExpeditionCandidateInstance()?.uid);
  if(typeof tutorialOwnedStarterInstance==='function')for(const id of ['freigal','aquaron','grassbeat','volteck'])targets.push(tutorialOwnedStarterInstance(id)?.uid);
  return ins.guest===true||ins.tutorialContract===true||ins.tutorialAlchemyLesson===true||Boolean(ins.tutorialRole)||targets.includes(ins.uid);
}
function rosterRecycleReward(ins){
  const mon=by(ins?.id);if(!mon)return null;
  return ANIMA_RECYCLE_REWARDS[(mon.rarity.match(/★/g)||[]).length]||null;
}
function instanceConsumeBlockReason(ins){
  if(!ins||!by(ins.id))return '対象の個体が見つかりません。';
  if(ins.locked)return 'ロック中です。';
  if(save.expeditions?.active?.some(e=>e.memberUids?.includes(ins.uid)))return '遠征中です。';
  if(rosterTutorialProtected(ins))return 'チュートリアルで使用する個体です。';
  if((typeof currentEvolution!=='undefined'&&currentEvolution?.uid===ins.uid)||(typeof pendingEvolutions!=='undefined'&&pendingEvolutions.some(e=>e.uid===ins.uid)))return '進化の確認待ちです。';
  if(typeof normalVictoryPending==='function'&&normalVictoryPending())return '戦闘結果の保存待ちです。';
  const battleActive=typeof battleFeedback!=='undefined'&&typeof enemy!=='undefined'&&enemy&&!battleFeedback.finished&&typeof partyBattle!=='undefined'&&partyBattle.some(e=>e.inst?.uid===ins.uid);
  if(battleActive)return '戦闘中です。';
  if(Object.values(save.mapStories||{}).some(story=>story?.resume?.participantUids?.includes(ins.uid)))return '物語の戦闘で使用中です。';
  if(save.instances.length<=1)return '最後の所持アニマは変換できません。';
  return '';
}
function rosterRecycleError(ins){
  const reason=instanceConsumeBlockReason(ins);if(reason)return reason;
  if((save.party||[]).includes(ins.uid))return 'パーティー編成中です。';
  if(typeof selectedAlchemyCatalystUid!=='undefined'&&selectedAlchemyCatalystUid===ins.uid)return '錬成の触媒に選択中です。';
  if(typeof alchemyBusy!=='undefined'&&alchemyBusy)return '錬成中です。';
  if(typeof postBattleContractBusy!=='undefined'&&postBattleContractBusy)return '契約の処理中です。';
  if(!rosterRecycleReward(ins))return '変換報酬が未設定です。';
  return '';
}
function rosterRecyclePlan(uids){
  if(!Array.isArray(uids)||!uids.length)return {error:'変換する個体を選択してください。'};
  if(new Set(uids).size!==uids.length)return {error:'同じ個体が重複しています。選び直してください。'};
  const instances=uids.map(getInstance),items={},lastNames=[],warnings=[];
  for(const ins of instances){const error=rosterRecycleError(ins);if(error)return {error};}
  let coins=0;const selectedCounts=new Map(),owned=rosterSpeciesCounts();
  for(const ins of instances){const reward=rosterRecycleReward(ins);items[reward.itemId]=(items[reward.itemId]||0)+reward.count;coins+=reward.coins;selectedCounts.set(ins.id,(selectedCounts.get(ins.id)||0)+1);}
  for(const [id,count] of selectedCounts)if(owned.get(id)===count)lastNames.push(by(id).name);
  if(lastNames.length)warnings.push(`最後の1体：${lastNames.join('、')}（この種類の手持ちがなくなります）`);
  const high=instances.filter(i=>i.level>=20||by(i.id).rarity.length>=3);
  if(high.length)warnings.push(`Lv20以上または★3以上を${high.length}体含みます：${[...new Set(high.map(i=>by(i.id).name))].slice(0,3).join('、')}${high.length>3?' ほか':''}`);
  return {instances,items,coins,warnings,...(uids.length>=save.instances.length?{error:'手持ちを0体にはできません。1体以上残してください。'}:{})};
}
function rosterRewardText(plan){
  return plan?.items?[...Object.entries(plan.items).map(([id,count])=>`${ITEM_BY_ID[id].name} × ${count}`),`${plan.coins}コイン`].join(' ＋ '):'';
}
function rosterRewardForInstance(ins){const r=rosterRecycleReward(ins);return r?`${ITEM_BY_ID[r.itemId].name} × ${r.count} ＋ ${r.coins}コイン`:'';}
function rosterNotice(message){if(typeof showUiNotice==='function')showUiNotice(message,'warning');}
function rosterShortBlockLabel(error){
  if(!error)return '';
  if(error.includes('ロック'))return 'ロック';
  if(error.includes('編成'))return '編成中';
  if(error.includes('遠征'))return '遠征中';
  if(error.includes('チュートリアル'))return '進行中';
  if(error.includes('錬成'))return '錬成中';
  if(error.includes('進化'))return '進化中';
  if(error.includes('戦闘')||error.includes('物語'))return '戦闘中';
  if(error.includes('最後'))return '最終1体';
  return error.replace(/です。$/,'');
}
function renderParty(){
  const list=document.getElementById('partyList');if(!list)return;
  ensureRosterState();
  const scroll=list.scrollTop||0,visible=rosterVisibleInstances();
  // Keep selections across filters, but drop stale/protected individual references.
  for(const uid of rosterUi.selected)if(rosterRecycleError(getInstance(uid)))rosterUi.selected.delete(uid);
  const tutorialContractUid=typeof tutorialContractInstanceUid==='function'?tutorialContractInstanceUid():null;
  const tutorialElnaUid=typeof tutorialElnaContractInstance==='function'?tutorialElnaContractInstance()?.uid:null;
  const controls=document.getElementById('rosterControls');
  const ownedUnits=save.instances.map(i=>by(i.id)).filter(Boolean);
  if(controls)controls.innerHTML=animaFilterControls(rosterUi,'setRosterView',true,{units:ownedUnits})+`<label class="roster-sort"><span>並び替え</span><select aria-label="並び替え" onchange="setRosterView('sort',this.value)">${Object.entries(ROSTER_SORTS).map(([id,label])=>`<option value="${id}" ${rosterUi.sort===id?'selected':''}>${label}</option>`).join('')}</select></label>`;
  const count=document.getElementById('rosterCount');
  if(count)count.innerHTML=rosterUi.selecting?`<span>${rosterUi.selected.size}体を選択中</span><button type="button" onclick="rosterSelectVisible()">${rosterAllVisibleSelected()?'選択を外す':rosterUi.filter==='duplicates'?'重複分を選ぶ（1体残す）':'表示中をすべて選ぶ'}</button>`:`<span>${visible.length} / ${save.instances.length}体</span>`;
  const rosterTile=ins=>{
    const mon=by(ins.id),error=rosterUi.selecting?rosterRecycleError(ins):'',selected=rosterUi.selected.has(ins.uid);
    const badges=[ins.locked?'ロック':'',(save.party||[]).includes(ins.uid)?'編':'',save.expeditions?.active?.some(e=>e.memberUids?.includes(ins.uid))?'遠':''].filter(Boolean).join(' ');
    return `<button type="button" class="roster-icon${selected?' is-selected':''}${error?' is-unavailable':''}" data-stars="${Math.min(4,mon.rarity.length)}" data-monster-id="${rosterEscape(ins.id)}" data-instance-uid="${rosterEscape(ins.uid)}"${ins.uid===tutorialElnaUid?' data-tutorial-elna-instance="true"':''}${ins.uid===tutorialContractUid?' data-tutorial-contract-instance="true"':''} aria-label="${rosterEscape(mon.name)} Lv.${ins.level}${badges?' '+badges:''}${error?' '+rosterEscape(error):''}"${rosterUi.selecting?` aria-pressed="${selected}" aria-disabled="${Boolean(error)}"`:''} onclick="rosterTap(this.dataset.instanceUid)">${vis(mon,'loading="lazy" decoding="async"')}<span class="roster-badges">${ins.locked?badges.replace('ロック',rosterLineMark('lock','ロック')):badges}</span><span class="roster-level">Lv.${ins.level}<small>${mon.rarity}</small></span>${selected?`<span class="roster-check" aria-label="選択済み">${rosterLineMark('check','選択済み')}</span>`:''}${error?`<span class="roster-blocked">${rosterEscape(rosterShortBlockLabel(error))}</span>`:''}</button>`;
  };
  if(visible.length){
    renderRosterWindow(list,visible,rosterUi.renderLimit,[rosterUi.detailUid,rosterUi.returnFocus?.dataset?.instanceUid,tutorialElnaUid,tutorialContractUid],rosterTile,shown=>{rosterUi.renderLimit=shown;});
  }else list.innerHTML='<p class="roster-empty">表示する仲間がいません。</p>';
  list.scrollTop=scroll;
  const actions=document.getElementById('rosterActions'),plan=rosterRecyclePlan([...rosterUi.selected]);
  if(actions)actions.innerHTML=rosterUi.selecting?`<button type="button" onclick="endRosterSelection()">やめる</button><div class="roster-total" aria-live="polite"><b>${rosterUi.selected.size}体</b><small>${rosterEscape(rosterRewardText(plan))}</small>${plan.error&&rosterUi.selected.size?`<small role="alert">${rosterEscape(plan.error)}</small>`:''}</div><button type="button" class="roster-danger" onclick="openRosterConfirmation()" ${!plan.items?'disabled':''}>変換</button>`:`<button type="button" data-roster-party onclick="show('partySet')">パーティー編成</button><button type="button" onclick="startRosterSelection()">まとめて変換</button>`;
  document.getElementById('party')?.classList?.toggle('is-selecting',rosterUi.selecting);
  renderRosterSheet();
}
function startRosterSelection(){ensureRosterState();rosterUi.selecting=true;rosterUi.detailUid=null;rosterUi.confirmation=null;rosterUi.selected.clear();renderParty();}
function endRosterSelection(){rosterUi.selecting=false;rosterUi.selected.clear();rosterUi.confirmation=null;renderParty();if(typeof scheduleContractorRankUpPresentation==='function')scheduleContractorRankUpPresentation();}
function findRosterButton(uid){
  if(!uid)return null;
  const buttons=document.querySelectorAll?.('#partyList [data-instance-uid]')||[];
  return Array.from(buttons).find(button=>button.dataset.instanceUid===uid);
}
function rosterTap(uid){
  if(!rosterUi.selecting){openRosterDetail(uid);return;}
  const error=rosterRecycleError(getInstance(uid));if(error){rosterNotice(error);return;}
  if(rosterUi.selected.has(uid))rosterUi.selected.delete(uid);else rosterUi.selected.add(uid);
  renderParty();findRosterButton(uid)?.focus?.();
}
function rosterDuplicateKeepers(){
  // Existing order breaks level ties: the oldest owned individual stays.
  const keep=new Map();for(const ins of save.instances){const prev=keep.get(ins.id);if(!prev||ins.level>prev.level)keep.set(ins.id,ins);}return keep;
}
function rosterSelectableVisible(){
  const visible=rosterVisibleInstances();if(rosterUi.filter!=='duplicates')return visible.filter(i=>!rosterRecycleError(i));
  const keep=rosterDuplicateKeepers();
  return visible.filter(i=>keep.get(i.id)?.uid!==i.uid&&!rosterRecycleError(i));
}
function rosterAllVisibleSelected(){const eligible=rosterSelectableVisible();return eligible.length>0&&eligible.every(i=>rosterUi.selected.has(i.uid));}
function rosterSelectVisible(){
  const eligible=rosterSelectableVisible(),clear=rosterAllVisibleSelected();
  // Enforce the promised keeper even if it was manually selected earlier.
  if(rosterUi.filter==='duplicates'){
    const visibleIds=new Set(rosterVisibleInstances().map(ins=>ins.id));
    for(const [id,ins] of rosterDuplicateKeepers())if(visibleIds.has(id))rosterUi.selected.delete(ins.uid);
  }
  for(const ins of eligible)if(clear)rosterUi.selected.delete(ins.uid);else rosterUi.selected.add(ins.uid);renderParty();
}
function openRosterDetail(uid){ensureRosterState();if(!getInstance(uid))return false;rosterUi.returnFocus=document.activeElement;rosterUi.detailUid=uid;rosterUi.confirmation=null;renderRosterSheet();rosterFocusSheet();return true;}
function rosterSheetCloseBlocked(){return typeof tutorialCurrentStepId==='function'&&tutorialCurrentStepId()==='growth_skill_open';}
function closeRosterSheet(){if(rosterSheetCloseBlocked())return false;rosterUi.confirmation=null;rosterUi.detailUid=null;renderRosterSheet();const focus=findRosterButton(rosterUi.returnFocus?.dataset?.instanceUid);(focus||rosterUi.returnFocus)?.focus?.();if(typeof scheduleContractorRankUpPresentation==='function')scheduleContractorRankUpPresentation();}
function rosterFocusSheet(){document.querySelector?.('#rosterSheetHost [data-sheet-focus]')?.focus?.();}
function rosterSheetKeydown(event){
  if(event.key==='Escape'){event.preventDefault();if(rosterUi.confirmation)backRosterConfirmation();else closeRosterSheet();return;}
  if(event.key!=='Tab')return;
  const nodes=[...event.currentTarget.querySelectorAll('button:not(:disabled),select,[tabindex="0"]')];if(!nodes.length)return;
  const first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
}
function renderRosterSheet(){
  const host=document.getElementById('rosterSheetHost');if(!host)return;
  const focused=document.activeElement?.getAttribute?.('data-roster-action');
  const ins=getInstance(rosterUi.detailUid),confirmation=rosterUi.confirmation;
  let content='';
  if(confirmation){
    const plan=rosterRecyclePlan(confirmation.uids),valid=!plan.error;
    content=`<h2 id="rosterSheetTitle">${confirmation.uids.length}体を変換しますか？</h2><div class="roster-confirm-icons">${confirmation.uids.slice(0,20).map(uid=>{const i=getInstance(uid);return i?`<div>${vis(by(i.id),'loading="lazy"')}<small>${rosterEscape(by(i.id).name)} Lv.${i.level}</small></div>`:'';}).join('')}${confirmation.uids.length>20?`<p>ほか${confirmation.uids.length-20}体</p>`:''}</div><div class="roster-rewards">${rosterEscape(rosterRewardText(valid?plan:confirmation.plan))}</div>${(plan.warnings||[]).map(w=>`<p class="roster-warning">${rosterEscape(w)}</p>`).join('')}<p>選んだ個体は消費され、元に戻せません。</p>${plan.error?`<p role="alert">${rosterEscape(plan.error)}</p>`:''}<div class="roster-sheet-buttons"><button type="button" data-sheet-focus onclick="backRosterConfirmation()">戻る</button><button type="button" class="roster-danger" onclick="confirmRosterRecycle()" ${!valid||rosterUi.busy?'disabled':''}>変換する</button></div>`;
  }else if(ins){
    const mon=by(ins.id),error=rosterRecycleError(ins),skills=getEquippedSkillIds(ins).map(id=>SKILL_BY_ID[id]).filter(Boolean);
    content=`<button type="button" class="roster-sheet-close" ${rosterSheetCloseBlocked()?'disabled':''} data-sheet-focus onclick="closeRosterSheet()" aria-label="詳細を閉じる">閉じる ×</button><div class="roster-detail-portrait">${vis(mon,'loading="lazy"')}</div><h2 id="rosterSheetTitle">${rosterEscape(mon.name)}</h2><p>${formatAnimaDexNumber(mon)} / ${mon.rarity} / ${typesHtml(mon.types)}</p><p>Lv.${rosterEscape(ins.level)} ・ ${isMaxLevel(ins.level)?'EXP MAX':`EXP ${rosterEscape(ins.exp)}/${needExp(ins.level)}`} ・ 所持 ${save.instances.filter(i=>i.id===ins.id).length}体</p>${statusMiniStats(ins)}${instanceAlchemySummary(ins)}<div ${typeof tutorialElnaContractInstance==='function'&&tutorialElnaContractInstance()?.uid===ins.uid?'data-tutorial-elna-instance="true"':''} class="roster-detail-actions"><p data-tutorial-skill-summary>装備技：${skills.map(sk=>rosterEscape(sk.name)).join(' / ')}<br>コスト ${equippedSkillCost(ins)}/${skillCostLimitFor(mon,ins)}</p><button type="button" class="roster-status-open" data-uid="${rosterEscape(ins.uid)}" onclick="openMonsterStatus(this.dataset.uid)" ${rosterSheetCloseBlocked()?'disabled':''}>ステータス</button><button type="button" data-tutorial-skill-edit data-roster-action="skills" data-uid="${rosterEscape(ins.uid)}" onclick="openSkillEdit(this.dataset.uid)">技変更</button><details class="roster-data-items"><summary>データを使う</summary>${getDataItems().map(it=>`<button type="button" data-roster-action="${it.id}" data-uid="${rosterEscape(ins.uid)}" onclick="openExpItemQuantity(this.dataset.rosterAction,this.dataset.uid)" ${(save.items[it.id]||0)<=0?'disabled':''}>${itemInlineVisual(it)}${it.name} × ${rosterEscape(save.items[it.id]||0)}</button>`).join('')}</details><button type="button" data-roster-action="lock" data-uid="${rosterEscape(ins.uid)}" onclick="toggleInstanceLock(this.dataset.uid)">${ins.locked?'ロック解除':'ロックする'}</button><button type="button" data-roster-action="convert" data-uid="${rosterEscape(ins.uid)}" onclick="openRosterConfirmation([this.dataset.uid])" ${error?'disabled':''}>変換：${rosterEscape(rosterRewardForInstance(ins))}</button>${error?`<p class="roster-warning">${rosterEscape(error)}</p>`:''}</div><p>${rosterEscape(animaDisplayText(mon.desc))}</p>`;
  }else rosterUi.detailUid=null;
  const dataOpen=host.querySelector?.('.roster-data-items')?.open;
  host.innerHTML=content?`<div class="roster-sheet-backdrop" onclick="if(event.target===this){if(rosterUi.confirmation)backRosterConfirmation();else closeRosterSheet();}"><section class="roster-sheet" role="dialog" aria-modal="true" aria-labelledby="rosterSheetTitle" onkeydown="rosterSheetKeydown(event)">${content}</section></div>`:'';
  const data=host.querySelector?.('.roster-data-items');if(data)data.open=Boolean(dataOpen);
  for(const id of ['rosterControls','rosterCount','partyList','rosterActions']){const el=document.getElementById(id);if(el)el.inert=Boolean(content);}
  const tabs=document.querySelector?.('#party .monster-section-tabs');if(tabs)tabs.inert=Boolean(content);
  // The sheet replaces its content after lock/data actions without changing the individual.
  if(focused)host.querySelector?.(`[data-roster-action="${focused}"]`)?.focus?.();
}
function openRosterConfirmation(uids=[...rosterUi.selected]){
  ensureRosterState();const plan=rosterRecyclePlan(uids);if(plan.error&&!plan.items){rosterNotice(plan.error);return false;}
  rosterUi.confirmation={uids:[...uids],identity:rosterIdentity(),before:JSON.stringify(save),plan};renderRosterSheet();rosterFocusSheet();return true;
}
function backRosterConfirmation(){rosterUi.confirmation=null;renderRosterSheet();rosterFocusSheet();}
function performRosterRecycle(uids,{identity=rosterIdentity(),before=null}={}){
  if(rosterUi.busy)return {ok:false,error:'変換を処理中です。'};
  if(identity!==rosterIdentity()||(before!==null&&before!==JSON.stringify(save)))return {ok:false,error:'状態が変わりました。内容を確認して選び直してください。'};
  const plan=rosterRecyclePlan(uids);if(plan.error)return {ok:false,error:plan.error};
  const snapshot=captureSaveTransaction(),removed=new Set(uids);rosterUi.busy=true;
  try{
    save.instances=save.instances.filter(i=>!removed.has(i.uid));
    if(Array.isArray(save.partyPresets))for(const preset of save.partyPresets)if(Array.isArray(preset?.uids))preset.uids=preset.uids.filter(uid=>!removed.has(uid));
    for(const uid of uids)if(save.equippedSkills)delete save.equippedSkills[uid];
    for(const [id,count] of Object.entries(plan.items)){save.items[id]=(save.items[id]||0)+count;registerItemDex(id);}
    save.coins=(save.coins||0)+plan.coins;
    if(save.homeFavoriteId&&!save.instances.some(i=>i.id===save.homeFavoriteId))save.homeFavoriteId=save.instances[0]?.id||null;
    if(!saveGame({requireReadable:true}))throw Error('recycle_save');
  }catch(error){rollbackSaveTransaction(snapshot);return {ok:false,error:'保存できなかったため、変換前の状態に戻しました。'};}
  finally{rosterUi.busy=false;}
  // Clear transient references only after the single durable commit succeeds.
  if(typeof editingSkillUid!=='undefined'&&removed.has(editingSkillUid))editingSkillUid=null;
  if(typeof expeditionSelectedUids!=='undefined')expeditionSelectedUids=expeditionSelectedUids.filter(uid=>!removed.has(uid));
  return {ok:true,items:plan.items,coins:plan.coins,count:uids.length};
}
function confirmRosterRecycle(){
  const confirmation=rosterUi.confirmation;if(!confirmation)return false;
  const result=performRosterRecycle(confirmation.uids,confirmation);
  if(!result.ok){rosterUi.confirmation=null;renderParty();rosterNotice(result.error);rosterFocusSheet();return false;}
  rosterUi.confirmation=null;rosterUi.detailUid=null;rosterUi.selecting=false;rosterUi.selected.clear();
  showCommittedSaveResult(()=>{renderParty();if(typeof updateAppResourceBar==='function')updateAppResourceBar();if(typeof refreshContractorRankUi==='function')refreshContractorRankUi();if(typeof showUiNotice==='function')showUiNotice(`${result.count}体を変換しました`);});
  document.querySelector?.('#rosterActions button')?.focus?.();return true;
}
function rosterScreenChanged(id){
  if(typeof closeMonsterStatus==='function')closeMonsterStatus(false);
  if(id!=='partySet'){partySetupUi.slot=null;finishPartyPresetDialog();}
  if(id==='party')return;
  rosterUi.detailUid=null;rosterUi.confirmation=null;rosterUi.selecting=false;rosterUi.selected.clear();
  renderRosterSheet();document.getElementById('party')?.classList?.remove('is-selecting');
}
function instanceAlchemySummary(ins){
  if(!ins?.alchemy) return '';
  const archetype = alchemyArchetypeFor(ins);
  const label = archetype?.label || '不明な錬成タイプ';
  const mod = ins.alchemy.statModifiers || {};
  const pct = value => `${value >= 1 ? '+' : ''}${Math.round((Number(value||1)-1)*100)}%`;
  return `<div class="mini"><b>錬成個体：${escapeGameHtml(label)}</b><br><span class="small">HP ${pct(mod.hp)} / 攻撃 ${pct(mod.attack)} / 素早さ ${pct(mod.speed)}</span></div>`;
}
function toggleInstanceLock(uidValue){
  if(!getInstance(uidValue))return false;
  if(!commitSaveMutation(()=>{const ins=getInstance(uidValue);ins.locked=!ins.locked;}))return false;
  showCommittedSaveResult(()=>{
    renderParty();
    if(typeof renderAlchemy === 'function' && document.getElementById('alchemy')?.classList.contains('active')) renderAlchemy();
  });
  return true;
}
// The screen has three visual slots, but authoritative order is always a compact UID list.
const partySetupUi={identity:null,slot:null,preset:0,filter:'all',type:'',rarity:'',tag:'',sort:'newest',confirmation:null};
const samePartyOrder=(a,b)=>a.length===b.length&&a.every((uid,index)=>uid===b[index]);
function partyPresetAvailable(){
  const tutorial=save.progress?.tutorial;
  return !!tutorial&&(tutorial.completed||tutorial.skipped||['completed','skipped'].includes(tutorial.status));
}
function partySetupPreferenceKey(){return `mb_party_view_v1:${rosterIdentity()}`;}
function validPartyType(type){return typeof TN!=='undefined'&&typeof type==='string'&&Object.hasOwn(TN,type);}
function ensurePartySetupState(){
  const identity=rosterIdentity();if(partySetupUi.identity===identity)return;
  Object.assign(partySetupUi,{identity,renderLimit:0,slot:null,preset:0,filter:'all',sort:'newest',confirmation:null},animaFilterValues());
  try{
    const v=JSON.parse(localStorage.getItem(partySetupPreferenceKey())||'null');
    if(v){
      const rarity={star1:'1',star2:'2',star3:'3+'}[v.filter]||v.rarity;
      const type=validPartyType(v.type)?v.type:'';
      Object.assign(partySetupUi,animaFilterValues({...v,type,rarity}),{filter:v.filter==='duplicates'?'duplicates':'all'});
      if(Object.hasOwn(ROSTER_SORTS,v.sort))partySetupUi.sort=v.sort;
    }
  }catch(_error){}
}
function setPartySetupView(kind,value){
  ensurePartySetupState();
  if(kind==='filter'&&value==='all')Object.assign(partySetupUi,animaFilterValues(),{filter:'all'});
  else if(kind==='filter'&&value==='duplicates')partySetupUi.filter=partySetupUi.filter==='duplicates'?'all':'duplicates';
  else if(['type','rarity','tag'].includes(kind))Object.assign(partySetupUi,animaFilterValues({...partySetupUi,[kind]:value}));
  else if(kind==='sort'&&Object.hasOwn(ROSTER_SORTS,value))partySetupUi.sort=value;
  else return;
  // Keep the original device preference format when only an element is selected.
  const {filter,type,rarity,tag,sort}=partySetupUi;
  const prefs={filter:filter==='duplicates'?filter:type?'type':'all',type,sort};
  if(rarity)prefs.rarity=rarity;
  if(tag)prefs.tag=tag;
  try{localStorage.setItem(partySetupPreferenceKey(),JSON.stringify(prefs));}catch(_error){}
  partySetupUi.renderLimit=0;
  const list=document.getElementById('partySelectList');if(list)list.scrollTop=0;
  renderPartySetup();
  const focusId={type:'partyType',rarity:'partyRarity',tag:'partyTag',sort:'partySort'}[kind]||('partyFilter-'+value);
  document.getElementById(focusId)?.focus();
}
function partySetupNotice(message){if(typeof showUiNotice==='function')showUiNotice(message,'warning');}
function partyInstanceOnExpedition(uid){
  return typeof isInstanceOnExpedition==='function'?isInstanceOnExpedition(uid):
    (save.expeditions?.active||[]).some(entry=>entry.memberUids?.includes(uid));
}
function partySetupRefresh(focus){
  renderPartySetup();
  if(typeof refreshTutorialPartyGuide==='function')refreshTutorialPartyGuide();
  if(focus)document.querySelector?.(focus)?.focus();
}
function partyCommitOrder(next,{preset=null,notice='',focus=null}={}){
  const current=save.party||[];
  if(!samePartyOrder(current,next)&&!commitSaveMutation(()=>{save.party=next;}))return false;
  if(preset!==null)partySetupUi.preset=preset;
  partySetupUi.slot=null;
  showCommittedSaveResult(()=>{
    partySetupRefresh(focus);
    if(notice)partySetupNotice(notice);
  });
  return true;
}
function choosePartySlot(index){
  ensurePartySetupState();
  if(!Number.isInteger(index)||index<0||index>=3)return false;
  const from=partySetupUi.slot;
  const focus=`[data-party-slot="${index}"]`;
  if(from===null||from===index){partySetupUi.slot=from===index?null:index;partySetupRefresh(focus);return true;}
  const slots=[...(save.party||[])];slots.length=3;
  [slots[from],slots[index]]=[slots[index],slots[from]];
  return partyCommitOrder(slots.filter(Boolean),{focus});
}
function usePartySlotAction(action){
  ensurePartySetupState();
  const index=partySetupUi.slot,order=[...(save.party||[])];
  if(index===null||!order[index])return false;
  if(action==='remove')order.splice(index,1);
  else if(action==='leader'&&index>0)[order[0],order[index]]=[order[index],order[0]];
  else return false;
  return partyCommitOrder(order,{focus:`[data-party-slot="${action==='leader'?0:index}"]`});
}
function togglePartyMember(uid) {
  ensurePartySetupState();
  if(!getInstance(uid))return false;
  const next=[...(save.party||[])],from=next.indexOf(uid),slot=partySetupUi.slot;
  if(from===-1&&partyInstanceOnExpedition(uid)){partySetupNotice('遠征中は編成できません');return false;}
  if(slot===null){
    if(from>=0)next.splice(from,1);
    else if(next.length<3)next.push(uid);
    else {partySetupNotice('入れ替える枠を上で選んでください');return false;}
  }else if(from>=0){
    next.length=3;[next[from],next[slot]]=[next[slot],next[from]];
  }else next[slot]=uid;
  return partyCommitOrder(next.filter(Boolean),{focus:slot===null?null:`[data-party-slot="${slot}"]`});
}
function partyPresetsForEdit(){
  return normalizePartyPresets(save.partyPresets,new Set((save.instances||[]).map(ins=>ins.uid)));
}
function loadPartyPreset(index){
  ensurePartySetupState();
  if(!partyPresetAvailable()||!Number.isInteger(index)||index<0||index>=3)return false;
  const record=save.partyPresets?.[index],preset=partyPresetsForEdit()[index];
  const raw=Array.isArray(record?.uids)?record.uids:[];
  const missing=raw.filter(uid=>!getInstance(uid)).length;
  const available=preset.uids.filter(uid=>!partyInstanceOnExpedition(uid));
  const away=preset.uids.length-available.length;
  const notice=[away?`${away}体は遠征中のため外しました`:'',missing?`${missing}体は手持ちにいないため外しました`:''].filter(Boolean).join('。');
  return partyCommitOrder(available,{preset:index,notice,focus:`[data-party-preset="${index}"]`});
}
function finishPartyPresetDialog(){
  partySetupUi.confirmation=null;
  const dialog=document.getElementById('partyPresetDialog');if(dialog?.open)dialog.close();
}
function showPartyPresetDialog(action){
  ensurePartySetupState();
  if(!partyPresetAvailable())return false;
  const index=partySetupUi.preset,record=partyPresetsForEdit()[index];
  if(action==='register'&&!record.uids.length)return writePartyPreset(action,index);
  if(action!=='rename'&&action!=='register')return false;
  const dialog=document.getElementById('partyPresetDialog');if(!dialog)return false;
  partySetupUi.confirmation={action,index,identity:rosterIdentity(),before:JSON.stringify(save)};
  dialog.innerHTML=action==='rename'?
    `<form onsubmit="event.preventDefault();confirmPartyPresetDialog()"><h2>編成名を変更</h2><label>編成名 <input name="partyPresetName" value="${rosterEscape(record.name)}" maxlength="10" required autofocus></label><div class="party-preset-dialog-actions"><button type="button" onclick="finishPartyPresetDialog()">キャンセル</button><button type="submit">変更</button></div></form>`:
    `<h2>${rosterEscape(record.name)}を上書きしますか？</h2><div class="party-preset-dialog-actions"><button type="button" onclick="finishPartyPresetDialog()" autofocus>キャンセル</button><button type="button" onclick="confirmPartyPresetDialog()">上書きする</button></div>`;
  dialog.showModal();
  return true;
}
function writePartyPreset(action,index,name){
  if(!partyPresetAvailable())return false;
  const records=partyPresetsForEdit();
  if(action==='register')records[index].uids=[...(save.party||[])];
  else records[index].name=normalizedPartyPresetName(name,index);
  if(!commitSaveMutation(()=>{save.partyPresets=records;})){
    // A modal must not cover the existing save failure notification.
    finishPartyPresetDialog();return false;
  }
  finishPartyPresetDialog();
  showCommittedSaveResult(()=>partySetupRefresh(`[data-party-preset="${index}"]`));
  return true;
}
function confirmPartyPresetDialog(){
  const c=partySetupUi.confirmation;
  if(!c||!partyPresetAvailable())return false;
  if(c.identity!==rosterIdentity()||c.before!==JSON.stringify(save)){
    finishPartyPresetDialog();partySetupNotice('状態が変わりました。もう一度お試しください');return false;
  }
  const input=document.querySelector?.('#partyPresetDialog [name="partyPresetName"]');
  return writePartyPreset(c.action,c.index,input?.value);
}
function renderPartySetup() {
  const cur=document.getElementById('currentPartyView'),list=document.getElementById('partySelectList');
  if(!cur||!list)return;
  ensurePartySetupState();
  const party=getPartyInstances(),slot=partySetupUi.slot;
  cur.innerHTML=Array.from({length:3},(_,i)=>{
    const ins=party[i],m=ins&&by(ins.id);
    return `<button type="button" class="party-edit-slot ${m?'party-current-member':'is-empty'}" data-party-slot="${i}" aria-pressed="${slot===i}" onclick="choosePartySlot(${i})"><span>${i===0?'LEADER':i+1}</span>${m?`${vis(m)}<strong>${rosterEscape(m.name)}</strong><small>Lv.${ins.level}</small><small>${typesHtml(m.types)}</small>`:'<strong>空き</strong>'}</button>`;
  }).join('');
  const actions=document.getElementById('partySlotActions');
  if(actions)actions.innerHTML=slot!==null&&party[slot]?`${slot>0?'<button type="button" onclick="usePartySlotAction(\'leader\')">リーダーにする</button>':''}<button type="button" onclick="usePartySlotAction('remove')">外す</button>`:'';
  const presets=document.getElementById('partyPresets');
  if(presets){
    presets.hidden=!partyPresetAvailable();
    presets.innerHTML=presets.hidden?'':`<div class="party-preset-tabs" role="group" aria-label="編成プリセット">${partyPresetsForEdit().map((p,i)=>`<button type="button" data-party-preset="${i}" aria-pressed="${partySetupUi.preset===i}" onclick="loadPartyPreset(${i})">${rosterEscape(p.name)}${p.uids.length&&samePartyOrder(p.uids,save.party||[])?`<span aria-label="現在のパーティーと一致">${rosterLineMark('check','一致')}</span>`:''}</button>`).join('')}</div><div class="party-preset-actions"><button type="button" onclick="showPartyPresetDialog('register')">今の編成を登録</button><button type="button" aria-label="選んだ編成の名前を変更" onclick="showPartyPresetDialog('rename')">${rosterLineMark('edit','編集')}</button></div>`;
  }
  const prefs=document.getElementById('partyViewControls');
  if(prefs){
    prefs.hidden=!partyPresetAvailable();
    const ownedUnits=save.instances.map(i=>by(i.id)).filter(Boolean);
    prefs.innerHTML=animaFilterControls(partySetupUi,'setPartySetupView',true,{units:ownedUnits,partySetup:true})+`<label class="roster-sort"><span>並び替え</span><select id="partySort" aria-label="並び替え" onchange="setPartySetupView('sort',this.value)">${Object.entries(ROSTER_SORTS).map(([id,label])=>`<option value="${id}" ${partySetupUi.sort===id?'selected':''}>${label}</option>`).join('')}</select></label>`;
  }
  const tutorialContractUid=typeof tutorialContractInstanceUid==='function'?tutorialContractInstanceUid():null;
  const visible=rosterVisibleInstances(partyPresetAvailable()?partySetupUi:{...animaFilterValues(),filter:'all',sort:partySetupUi.sort}),scroll=list.scrollTop||0;
  const partyTile=ins=>{
    const m=by(ins.id),index=(save.party||[]).indexOf(ins.uid),away=partyInstanceOnExpedition(ins.uid);
    const badges=[index===0?'L':index>0?index+1:'',away?'遠':'',ins.locked?rosterLineMark('lock','ロック'):''].filter(Boolean).join(' ');
    const operation=away?'遠征中':slot!==null?`枠${slot+1}に入れる`:index>=0?'パーティーから外す':'パーティーに入れる';
    return `<button type="button" class="roster-icon${index>=0?' is-selected':''}${away?' is-unavailable':''}" data-stars="${Math.min(4,m.rarity.length)}" data-monster-id="${rosterEscape(ins.id)}" data-party-uid="${rosterEscape(ins.uid)}"${ins.uid===tutorialContractUid?' data-tutorial-contract-party="true"':''} aria-label="${rosterEscape(m.name)} Lv.${ins.level} ${operation}" onclick="togglePartyMember(this.dataset.partyUid)">${vis(m,'loading="lazy" decoding="async"')}<span class="roster-badges">${badges}</span><span class="roster-level">Lv.${ins.level}<small>${m.rarity}</small></span></button>`;
  };
  if(visible.length){
    renderRosterWindow(list,visible,partySetupUi.renderLimit,[tutorialContractUid],partyTile,shown=>{partySetupUi.renderLimit=shown;});
  }else list.innerHTML='<p class="roster-empty">表示する仲間がいません。</p>';
  list.scrollTop=scroll;
}

function savePartySetup(){
  const party=typeof getPartyInstances==='function'?getPartyInstances():[];
  if(!party.length||party.length>3){
    if(typeof showUiNotice==='function')showUiNotice('パーティーを1〜3体で編成してください。','warning');
    return false;
  }
  if(typeof canConfirmTutorialParty==='function'&&!canConfirmTutorialParty(party))return false;
  if(typeof saveGame==='function'&&!saveGame()){
    if(typeof showUiNotice==='function')showUiNotice('編成を保存できませんでした。もう一度お試しください。','warning');
    return false;
  }
  renderPartySetup();
  if(typeof handleTutorialPartySaved==='function'&&handleTutorialPartySaved())return true;
  if(typeof handleProloguePart2PartySaved==='function'&&handleProloguePart2PartySaved())return true;
  if(typeof handlePrologueV2PartySaved==='function'&&handlePrologueV2PartySaved())return true;
  if(typeof returnToMaterialQuestFromParty==='function'&&returnToMaterialQuestFromParty())return true;
  if(typeof returnToWorldMapFromParty==='function'&&returnToWorldMapFromParty())return true;
  show('home');
  return true;
}

// Legacy callers share the new transaction; the UI uses a single confirmation sheet.
function isLastCharacterInstance(ins){return isCharacterUnit(by(ins?.id))&&save.instances.filter(i=>i.id===ins.id).length===1;}
function characterRecycleReward(ins){return rosterRecycleReward(ins);}
function characterRecycleRewardText(ins){return rosterRewardForInstance(ins);}
function characterRecycleError(ins){return !ins||!isCharacterUnit(by(ins.id))?'アニマを選択してください。':rosterRecycleError(ins);}
function performCharacterRecycle(uidValue){const error=characterRecycleError(getInstance(uidValue));if(error)return {ok:false,error};return performRosterRecycle([uidValue]);}
function recycleCharacter(uidValue){return openRosterConfirmation([uidValue]);}
