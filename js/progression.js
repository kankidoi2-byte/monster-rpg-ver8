function showFusion() { show('fusion'); renderFusion(); }
function renderFusion() {
  const itemText = document.getElementById('fusionItemText');
  if (itemText) {
    const fusionItems = [...new Map(FUSIONS.map(r => [r.item, r])).values()];
    itemText.innerHTML = '所持アイテム：' + fusionItems.map(r => `${r.item === 'fire_orb' ? `${itemInlineVisual(ITEM_DEX_BY_ID.fire_orb)} ` : ''}${r.itemName} × ${save.items[r.item]||0}`).join(' / ');
  }
  document.getElementById('fusionList').innerHTML = FUSIONS.map((r,idx) => {
    const from = by(r.from), to = by(r.to);
    const hasM = save.instances.some(ins => ins.id === r.from && !(typeof isInstanceOnExpedition==='function'&&isInstanceOnExpedition(ins.uid)));
    const hasI = (save.items[r.item]||0) >= r.count, done = caughtHas(r.to);
    const can = hasM && hasI && (r.repeatable || !done);
    return `<div class="card fusion-card ${can?'':'locked'}" onclick="${can?`tryFusion(${idx})`:''}">
      ${vis(to)}<h3>${from.name} + ${r.item === 'fire_orb' ? `${itemInlineVisual(ITEM_DEX_BY_ID.fire_orb)} ` : ''}${r.itemName}</h3>
      <p>進化先：<b>${to.name}</b></p>
      <div class="fusion-recipe">
        <p>${from.name}（${hasM?'対象あり':'対象なし'}）${!hasM&&caughtHas(r.from)?'（遠征中）':''}</p>
        <p>${hasI?'所持：':'不足：'}${r.item === 'fire_orb' ? `${itemInlineVisual(ITEM_DEX_BY_ID.fire_orb)} ` : ''}${r.itemName} × ${r.count}</p>
        <p style="color:${can?'#4ade80':'#f87171'}">${(!r.repeatable && done)?'合成済み':can?'タップで合成':'条件不足'}</p>
      </div></div>`;
  }).join('');
}
function chooseFusionInstance(mon, candidates) {
  if (gameConfirmSession || document.getElementById('itemQuantityDialog')?.open) return Promise.resolve(null);
  const dialog = document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') return Promise.resolve(null);
  dialog.id = 'fusionChoiceDialog';
  dialog.className = 'game-confirm-dialog';
  dialog.setAttribute('aria-labelledby','fusionChoiceTitle');
  const sheet = document.createElement('section');
  sheet.className = 'game-confirm-sheet roster-sheet';
  const heading = document.createElement('h2');
  heading.id = 'fusionChoiceTitle';
  heading.textContent = '進化させる個体を選ぶ';
  const list = document.createElement('div');
  list.className = 'fusion-choice-list';
  const actions = document.createElement('div');
  actions.className = 'roster-sheet-buttons';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'キャンセル';
  cancel.autofocus = true;
  actions.append(cancel);
  sheet.append(heading,list,actions);
  dialog.append(sheet);
  const previousFocus = document.activeElement;
  return new Promise(resolve => {
    const session = {finish};
    function onNavigation() { finish(null,{restoreFocus:false}); }
    function finish(selected,{restoreFocus=true}={}) {
      if (gameConfirmSession !== session) return;
      gameConfirmSession = null;
      window.removeEventListener('pagehide',onNavigation);
      window.removeEventListener('popstate',onNavigation);
      if (dialog.open) dialog.close();
      dialog.remove();
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus?.({preventScroll:true});
      resolve(selected || null);
    }
    for (const ins of candidates) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'fusion-choice-option';
      option.dataset.fusionUid = ins.uid;
      const visual = document.createElement('span');
      visual.className = 'fusion-choice-visual';
      visual.setAttribute('aria-hidden','true');
      if (mon.imgKey && IMG[mon.imgKey]) {
        const image = document.createElement('img');
        image.src = IMG[mon.imgKey];
        image.alt = '';
        visual.append(image);
      } else {
        visual.textContent = '画像準備中';
      }
      const copy = document.createElement('span');
      const name = document.createElement('strong');
      name.textContent = mon.name;
      const details = document.createElement('span');
      details.textContent = `${mon.rarity} / Lv.${ins.level} / EXP ${ins.exp}`;
      const badges = [ins.locked && 'ロック',save.homeFavoriteId === ins.id && 'ホームのお気に入り',save.party.includes(ins.uid) && '編成中'].filter(Boolean);
      copy.append(name,details);
      if (badges.length) {
        const status = document.createElement('small');
        status.textContent = badges.join(' / ');
        copy.append(status);
      }
      option.append(visual,copy);
      option.addEventListener('click',() => finish(ins));
      list.append(option);
    }
    gameConfirmSession = session;
    cancel.addEventListener('click',() => finish(null));
    dialog.addEventListener('click',event => { if (event.target === dialog) finish(null); });
    dialog.addEventListener('cancel',event => { event.preventDefault(); event.stopPropagation(); finish(null); });
    dialog.addEventListener('close',() => finish(null));
    dialog.addEventListener('keydown',event => { if (event.key === 'Escape') event.stopPropagation(); });
    try {
      document.body.append(dialog);
      dialog.showModal();
      window.addEventListener('pagehide',onNavigation);
      window.addEventListener('popstate',onNavigation);
    } catch (_error) { finish(null); }
  });
}
let fusionConfirmBusy=false;
async function tryFusion(idx) {
  if(fusionConfirmBusy||!FUSIONS[idx])return;
  const r = FUSIONS[idx], from = by(r.from), to = by(r.to);
  const log = document.getElementById('fusionLog');
  const candidates = save.instances.filter(x => x.id === r.from && !(typeof isInstanceOnExpedition==='function'&&isInstanceOnExpedition(x.uid)));

  if (!candidates.length) { log.innerHTML = `${from.name}を所持していない、または対象個体が遠征中です！`; return; }
  if ((save.items[r.item]||0) < r.count) { log.innerHTML = `${r.itemName}が足りない！`; return; }
  if (!r.repeatable && caughtHas(r.to)) { log.innerHTML = `${to.name}はすでに合成済み！`; return; }

  const owner = save;
  fusionConfirmBusy=true;
  try{
  const ins = candidates.length > 1 ? await chooseFusionInstance(from,candidates) : candidates[0];
  if (!ins || save !== owner || !candidates.includes(ins) || !save.instances.includes(ins) || ins.id !== r.from ||
      (typeof isInstanceOnExpedition==='function'&&isInstanceOnExpedition(ins.uid)) ||
      (save.items[r.item]||0)<r.count || (!r.repeatable&&caughtHas(r.to))) return;
  const sourceUid=ins.uid, sourceLevel=ins.level, sourceExp=ins.exp;
  if(!await gameConfirm({title:'素材で進化',body:`${from.name}と${r.itemName} × ${r.count}を合成して${to.name}に進化させますか？`,okLabel:'進化させる'}))return;
  if(save!==owner||!save.instances.includes(ins)||ins.uid!==sourceUid||ins.id!==r.from||
      ins.level!==sourceLevel||ins.exp!==sourceExp||(typeof isInstanceOnExpedition==='function'&&isInstanceOnExpedition(sourceUid))||
      (save.items[r.item]||0)<r.count||(!r.repeatable&&caughtHas(r.to)))return;

  if(!commitSaveMutation(()=>{
  const firstRegistration=!caughtHas(r.to);
  save.items[r.item] -= r.count;
  if(from.entityKind==='monster'&&save.homeMissions)save.homeMissions.evolutionCount++;
  ins.id = r.to;
  if (typeof ensureInstanceSkills === 'function') ensureInstanceSkills(ins);
  if (typeof grantEvolutionSkillCardsForInstance === 'function') grantEvolutionSkillCardsForInstance(ins);
  if (firstRegistration) {
    save.caught.push(r.to);
    if(typeof grantContractorDexRegistration==='function')grantContractorDexRegistration(r.to);
  }
  if(typeof grantContractorEvolution==='function')grantContractorEvolution({special:true});


  },{requireReadable:true}))return;
  showCommittedSaveResult(()=>{
  renderFusion();
  renderParty();
  renderDex();
  if (typeof renderPartySetup === 'function') renderPartySetup();
  log.innerHTML = `合成成功！${from.name}は${to.name}に進化した！`;
  if(typeof replayUiMotion==='function')replayUiMotion(log,'ui-reward-pop',850);
  if(typeof showUiNotice==='function')showUiNotice(`${to.name}への合成成功！`);
  });
  }finally{fusionConfirmBusy=false;}
}
function grantPartyExp(baseExp,{saveNow=true,animate=true}={}) {
  const battleParty=typeof traitRewardParty==='function'?traitRewardParty():[];
  const targets = battleParty.length?battleParty.filter(ins=>!ins.guest):getPartyInstances();
  const msgs = [];
  targets.forEach(ins => {
    if (isMaxLevel(ins.level)) { ins.level=MAX_LEVEL; ins.exp=0; checkEvolution(ins); msgs.push(`${by(ins.id).name} は Lv.MAX！`); return; }
    const earned=typeof traitExperienceReward==='function'?traitExperienceReward(ins,baseExp,battleParty):baseExp;
    ins.exp = (ins.exp||0) + earned;
    msgs.push(`${by(ins.id).name} EXP +${earned}`);
    while (!isMaxLevel(ins.level) && ins.exp >= needExp(ins.level)) {
      ins.exp -= needExp(ins.level);
      ins.level++;
      msgs.push(`${by(ins.id).name} は Lv.${ins.level} に上がった！`);
      // LVUPアニメ
      const pv = document.getElementById('pVis');
      if (animate && pv) { pv.classList.remove('levelup-anim'); void pv.offsetWidth; pv.classList.add('levelup-anim'); }
    }
    if (isMaxLevel(ins.level)) ins.exp=0;
    checkEvolution(ins);
  });
  if(saveNow)/* save-result-allow: party-exp-helper */saveGame();else syncItemDexFromInventory();
  return msgs.join('<br>');
}
function getEvoCandidates(ins) {
  return instanceEvolutionRoutes(ins).filter(route=>ins.level>=route.level).map(route=>route.to);
}
function checkEvolution(ins) {
  const choices = getEvoCandidates(ins);
  if (!choices.length) return;
  if (!pendingEvolutions.some(p => p.uid === ins.uid)) {
    pendingEvolutions.push({uid:ins.uid, from:ins.id, choices});
  }
}
function processNextEvolution() {
  if(typeof normalVictoryPending==='function'&&normalVictoryPending())return;
  // Never replace an unresolved battle result or its contract animation.
  const outcome=document.getElementById('battleOutcome');
  if(typeof battleFeedback!=='undefined'&&battleFeedback.finished&&outcome&&!outcome.classList.contains('hidden'))return;
  if (!currentEvolution && !pendingEvolutions.length) return;
  currentEvolution = currentEvolution || pendingEvolutions.shift();
  const ins = getInstance(currentEvolution.uid);
  if (!ins) { currentEvolution=null; processNextEvolution(); return; }
  if(ins.id!==currentEvolution.from){currentEvolution=null;processNextEvolution();return;}
  currentEvolution.choices=getEvoCandidates(ins);
  if(!currentEvolution.choices.length){currentEvolution=null;processNextEvolution();return;}
  const from = by(currentEvolution.from);
  document.getElementById('evoVisual').innerHTML =
    `<div class="card">${vis(from)}<h2>${from.name}</h2><p>Lv.${ins.level}</p></div>` +
    currentEvolution.choices.map(toId => { const to=by(toId); return `<div class="card">${vis(to)}<h2>${to.name}</h2><p>${typesHtml(to.types)}</p></div>`; }).join('');
  document.getElementById('evoQuestion').textContent = `${from.name}を進化させますか？`;
  document.getElementById('evoChoices').innerHTML =
    currentEvolution.choices.map(toId => `<button onclick="confirmEvolution('${toId}')">${by(toId).name}に進化する</button>`).join('') +
    `<button onclick="cancelEvolution()" style="background:linear-gradient(135deg,#374151,#4b5563)">進化しない</button>`;
  show('evolution');
}
let evolutionSaveBusy = false;
function confirmEvolution(toId) {
  if (evolutionSaveBusy || !currentEvolution) return;
  const ins = getInstance(currentEvolution.uid);
  if (!ins) { currentEvolution=null; processNextEvolution(); return; }
  // Ignore stale or invalid choices; only a currently eligible transition grants cards.
  if (ins.id !== currentEvolution.from || !currentEvolution.choices.includes(toId) ||
      !getEvoCandidates(ins).includes(toId)) return;
  const from = by(ins.id), to = by(toId), firstRegistration=!caughtHas(toId);
  evolutionSaveBusy = true;
  try {
  if(!commitSaveMutation(()=>{
  if(from.entityKind==='monster'&&save.homeMissions)save.homeMissions.evolutionCount++;
  ins.id = toId;
  if (save.homeFavoriteId === from.id && !save.instances.some(other => other.id === from.id)) {
    save.homeFavoriteId = toId;
  }
  if (typeof ensureInstanceSkills === 'function') ensureInstanceSkills(ins);
  if (typeof grantEvolutionSkillCardsForInstance === 'function') grantEvolutionSkillCardsForInstance(ins);
  if (firstRegistration) {
    save.caught.push(toId);
    if(typeof grantContractorDexRegistration==='function')grantContractorDexRegistration(toId);
  }
  if(typeof grantContractorEvolution==='function')grantContractorEvolution();
  },{requireReadable:true}))return;
  // Retire the committed choice before any fallible presentation.
  currentEvolution = null;
  showCommittedSaveResult(()=>{
  renderParty(); renderDex();
  showUiNotice(`${from.name}は${to.name}に進化した！`);
  if(pendingEvolutions.length)processNextEvolution();
  else if(typeof autoEvolutionFinished!=='function'||!autoEvolutionFinished())show('partySet');
  });
  } finally { evolutionSaveBusy = false; }
}
function cancelEvolution() {
  if(evolutionSaveBusy)return;
  currentEvolution = null;
  if(pendingEvolutions.length)processNextEvolution();
  else if(typeof autoEvolutionFinished!=='function'||!autoEvolutionFinished())show('partySet');
}
