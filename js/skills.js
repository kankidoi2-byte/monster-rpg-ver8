const SKILL_CARD_INVENTORY_MIGRATION = 'equipped_skill_cards_v1';
const EVOLUTION_NATIVE_CARDS_MIGRATION = 'evolution_native_cards_v1';
// Frozen v1 scope, audited from all evolution routes and legal levels at f2c8e8f.
// Only cards the former default-loadout reward could omit; never infer past owners.
const EVOLUTION_NATIVE_CARD_TARGETS = Object.freeze({
  freiwolf: Object.freeze(["skill_freiwolf_03"]),
  highaquaron: Object.freeze(["skill_highaquaron_03"]),
  shenhairon: Object.freeze(["skill_orca_abyss_02"]),
  tienhairon: Object.freeze(["skill_tienhairon_03"]),
  thornbeat: Object.freeze(["skill_thornbeat_03"]),
  granbeat: Object.freeze(["skill_granbeat_03"]),
  seralphia: Object.freeze(["skill_seralphia_03"]),
  voltax: Object.freeze(["skill_voltax_03","skill_voltax_04"]),
  nemesia: Object.freeze(["skill_nemesia_03"]),
  nemesion: Object.freeze(["skill_nemesion_03"]),
  elna_middle: Object.freeze(["skill_elna_middle_03"]),
  elna_advanced: Object.freeze(["skill_elna_advanced_03"]),
  gran_volmoog: Object.freeze(["skill_gran_volmoog_03"]),
  stella_wizard: Object.freeze(["skill_stella_wizard_03"]),
  stella_sorcerer: Object.freeze(["skill_stella_sorcerer_03"]),
  lumina_wizard: Object.freeze(["skill_stella_wizard_03"]),
  lumina_sorcerer: Object.freeze(["skill_lumina_sorcerer_03"]),
  orca_stream: Object.freeze(["skill_orca_abyss_02"]),
  orca_abyss: Object.freeze(["skill_orca_abyss_03"]),
  kimeragna_apex: Object.freeze(["skill_kimeragna_apex_02","skill_kimeragna_apex_03"]),
  zephyray: Object.freeze(["skill_zephyray_03"]),
  tempestray: Object.freeze(["skill_tempestray_03"]),
  noclaid: Object.freeze(["skill_noclaid_03"]),
  noxvelg: Object.freeze(["skill_noxvelg_02","skill_noxvelg_03"]),
  luxiard: Object.freeze(["skill_luxiard_03"]),
  lux_galdion: Object.freeze(["skill_lux_galdion_03"]),
  elna_water: Object.freeze(["skill_elna_water_03"]),
  doom_nemesion: Object.freeze(["skill_doom_nemesion_03"]),
  elna_kaen: Object.freeze(["skill_elna_kaen_03"]),
});

function migrateSkillSystem(evolutionNativeInstances = save.instances || []){
  if (typeof skill110MigrationAvailable === 'function' && skill110MigrationAvailable()) {
    if (!save.saveMeta || typeof save.saveMeta !== 'object') save.saveMeta = {migrations:[]};
    if (!Array.isArray(save.saveMeta.migrations)) save.saveMeta.migrations = [];
    migrateSkill110Save(save, typeof saveRecoveryReport !== 'undefined' ? saveRecoveryReport : []);
    (save.instances || []).forEach(ins => ensureInstanceSkills(ins));
    return;
  }
  if (!save.saveMeta || typeof save.saveMeta !== 'object') save.saveMeta = {migrations:[]};
  if (!Array.isArray(save.saveMeta.migrations)) save.saveMeta.migrations = [];
  if (!save.equippedSkills) save.equippedSkills = {};
  (save.instances || []).forEach(ins => ensureInstanceSkills(ins));
  const equippedCounts = equippedSkillCardCounts();
  if (!save.saveMeta.migrations.includes(SKILL_CARD_INVENTORY_MIGRATION)) {
    // 旧仕様の全技99枚を廃止し、現在装備している1枠をカード1枚として引き継ぐ。
    save.skillCards = Object.fromEntries(MOVE_CARDS.map(sk => [sk.id,equippedCounts[sk.id] || 0]));
    save.saveMeta.migrations.push(SKILL_CARD_INVENTORY_MIGRATION);
    if (typeof saveRecoveryReport !== 'undefined' && Array.isArray(saveRecoveryReport)) saveRecoveryReport.push('技カード所持数を現在の装備内容から再構築');
  }
  if (!save.skillCards || typeof save.skillCards !== 'object') save.skillCards = {};
  MOVE_CARDS.forEach(sk => {
    const owned = Math.max(0,Math.floor(Number(save.skillCards[sk.id]) || 0));
    save.skillCards[sk.id] = Math.max(owned,equippedCounts[sk.id] || 0);
  });
  migrateEvolutionNativeSkillCards(evolutionNativeInstances);
}
function migrateEvolutionNativeSkillCards(instances = save.instances || []){
  if (typeof isSkill110Save === 'function' && isSkill110Save(save)) return;
  if (save.saveMeta.migrations.includes(EVOLUTION_NATIVE_CARDS_MIGRATION)) return;
  const required = Object.create(null);
  instances.forEach(ins => {
    const mon = by(ins.id);
    if (!mon) return;
    const nativeIds = new Set(evolutionSkillCardIdsForMonster(mon));
    const targets = new Set((EVOLUTION_NATIVE_CARD_TARGETS[mon.id] || []).map(canonicalSkillId));
    targets.forEach(id => {
      if (nativeIds.has(id)) required[id] = (required[id] || 0) + 1;
    });
  });
  let added = 0;
  Object.entries(required).forEach(([id,count]) => {
    const owned = Math.max(0,Math.floor(Number(save.skillCards[id]) || 0));
    added += Math.max(0,count-owned);
    save.skillCards[id] = Math.max(owned,count);
  });
  // init.js saves inventory and marker together; profiles switch by reloading that save.
  save.saveMeta.migrations.push(EVOLUTION_NATIVE_CARDS_MIGRATION);
  if (typeof saveRecoveryReport !== 'undefined' && Array.isArray(saveRecoveryReport)) {
    saveRecoveryReport.push('進化固有技の不足カードを補填: ' + added + '枚');
  }
}
function equippedSkillCardCounts(){
  const counts=Object.create(null);
  Object.values(save.equippedSkills || {}).forEach(ids => {
    if (!Array.isArray(ids)) return;
    ids.forEach(id => { if (SKILL_BY_ID[id]) counts[id]=(counts[id] || 0)+1; });
  });
  return counts;
}
function grantEquippedSkillCardsForInstance(ins){
  if (!ins?.uid) return;
  if (!save.skillCards || typeof save.skillCards !== 'object') save.skillCards = {};
  ensureInstanceSkills(ins);
  (save.equippedSkills?.[ins.uid] || []).forEach(id => {
    if (!SKILL_BY_ID[id] || SKILL_BY_ID[id].deprecated || SKILL_BY_ID[id].cost === 25) return;
    save.skillCards[id]=Math.max(0,Math.floor(Number(save.skillCards[id]) || 0))+1;
  });
}
// Evolution rewards use every declared move, independently of equipment eligibility,
// slot count and COST. Normalize old aliases before deduplicating merged cards.
function evolutionSkillCardIdsForMonster(mon){
  return [...new Set((mon?.moves || []).map(skillIdFromMove).map(canonicalSkillId))]
    .filter(id => SKILL_BY_ID[id] && !SKILL_BY_ID[id].deprecated && SKILL_BY_ID[id].cost !== 25);
}
function grantEvolutionSkillCardsForInstance(ins){
  if (!ins?.uid) return [];
  const mon = by(ins.id);
  if (!mon) return [];
  if (!save.skillCards || typeof save.skillCards !== 'object') save.skillCards = {};
  const ids = evolutionSkillCardIdsForMonster(mon);
  ids.forEach(id => {
    if (!SKILL_BY_ID[id] || SKILL_BY_ID[id].deprecated || SKILL_BY_ID[id].cost === 25) return;
    save.skillCards[id]=Math.max(0,Math.floor(Number(save.skillCards[id]) || 0))+1;
  });
  return ids;
}
function ensureInstanceSkills(ins){
  if (typeof skill110MigrationAvailable === 'function' && skill110MigrationAvailable()) {
    if (!ins?.uid) return;
    if (!save.equippedSkills) save.equippedSkills = {};
    const mon = by(ins.id); if (!mon) return;
    const current = save.equippedSkills[ins.uid];
    if (!Array.isArray(current)) {
      save.equippedSkills[ins.uid] = defaultSkillIdsForMonster(mon,ins).filter(id => SKILL_BY_ID[id]?.cost !== 25);
      return;
    }
    let total = 0;
    save.equippedSkills[ins.uid] = current.filter(id => {
      const sk = SKILL_BY_ID[id];
      if (!sk || sk.deprecated || !isSkillAllowedForMonster(id,mon) || total + sk.cost > skillCostLimitFor(mon,ins)) return false;
      total += sk.cost; return true;
    }).slice(0,3);
    return;
  }
  if (!ins || !ins.uid) return;
  if (!save.equippedSkills) save.equippedSkills = {};
  const mon = by(ins.id);
  let arr = save.equippedSkills[ins.uid];
  if (!Array.isArray(arr) || !arr.length) {
    save.equippedSkills[ins.uid] = defaultSkillIdsForMonster(mon, ins);
    return;
  }
  // 旧セーブで装備中の統合前技は使用可能なまま保持する。
  // キャラクター／モンスター区分や武器・身体条件に違反する技だけを安全に外す。
  arr = arr.filter(id => SKILL_BY_ID[id] && isEquippedSkillUsableForMonster(id, mon)).slice(0,3);
  let total = 0, kept = [];
  const limit = skillCostLimitFor(mon, ins);
  arr.forEach(id => {
    const c = SKILL_BY_ID[id].cost;
    if (total + c <= limit) { kept.push(id); total += c; }
  });
  // Repair only the former guard-only Golem default; preserve other custom loadouts.
  const oldGolemDefault = mon.id === 'proto_icegolem' && arr.length === 1 &&
    canonicalSkillId(arr[0]) === canonicalSkillId('skill_proto_icegolem_02');
  save.equippedSkills[ins.uid] = oldGolemDefault ? defaultSkillIdsForMonster(mon, ins) :
    (kept.length ? kept : defaultSkillIdsForMonster(mon, ins));
  if (oldGolemDefault) {
    if (!save.skillCards || typeof save.skillCards !== 'object') save.skillCards = {};
    const equippedCounts = equippedSkillCardCounts();
    save.equippedSkills[ins.uid].forEach(id => {
      save.skillCards[id] = Math.max(Number(save.skillCards[id]) || 0, equippedCounts[id] || 0);
    });
  }
}
function getEquippedSkillIds(ins){
  ensureInstanceSkills(ins);
  return (save.equippedSkills?.[ins.uid] || []).filter(id => SKILL_BY_ID[id]);
}
function getEquippedMovesForInstance(ins){
  if (!ins) return [['通常攻撃',24,'normal']];
  return getEquippedSkillIds(ins).map(skillToMove);
}
function equippedSkillCost(ins){ return getEquippedSkillIds(ins).reduce((sum,id)=>sum+(SKILL_BY_ID[id]?.cost||0),0); }
function countEquippedSkill(skillId, exceptUid=null){
  if (!save.equippedSkills) return 0;
  return Object.entries(save.equippedSkills).reduce((sum,[uid,arr]) => {
    if (exceptUid && uid === exceptUid) return sum;
    return sum + (Array.isArray(arr) ? arr.filter(id => id === skillId).length : 0);
  },0);
}
function availableSkillCount(skillId, exceptUid=null){
  return (save.skillCards?.[skillId] || 0) - countEquippedSkill(skillId, exceptUid);
}
function renderSkillButtons(){
  const moves = getEquippedMovesForInstance(activeInstance);
  const el = document.getElementById('commands');
  if (!el) return;
  const rescueBasicAttack=(typeof isTutorialRescueBattleActive==='function'&&isTutorialRescueBattleActive())||(typeof isTutorialStellaMockBattleActive==='function'&&isTutorialStellaMockBattleActive())
    ? `<button onclick="turn(-1)" data-tutorial-normal-attack data-tutorial-stella-advantage class="skill-button normal" aria-label="通常攻撃、威力24、COST 0"><span>${typeChip('normal')}</span><strong>通常攻撃</strong><small>威力 24 / COST 0</small></button>`
    : '';
  el.innerHTML = '<p class="battle-panel-note">COSTは編成用。戦闘では減らない</p>' + rescueBasicAttack + moves.map((mv,i) => {
    const power = Number(mv[1]) || 0;
    const role = power > 0 ? `威力 ${power}` : '補助';
    const cost = Number.isFinite(mv[5]) ? Number(mv[5]) : skillCostFromMove(mv);
    const strength = power >= 50 ? ' is-strong-skill' : '';
    const stellaAdvantage=typeof isTutorialStellaMockAdvantageMove==='function'&&isTutorialStellaMockAdvantageMove(mv)?' data-tutorial-stella-advantage':'';
    return `<button onclick="turn(${i})" data-tutorial-skill${stellaAdvantage} class="skill-button ${skillButtonClass(moveTypes(mv))}${strength}" aria-label="${mv[0]}、${role}、COST ${cost}"><span>${skillTypeChips(moveTypes(mv))}</span><strong>${mv[0]}</strong><small>${role} / <b data-tutorial-skill-cost>COST ${cost}</b></small>${typeof battleUiSkillInfo==='function'?battleUiSkillInfo(mv):''}</button>`;
  }).join('');
  if(!moves.length&&!rescueBasicAttack)el.innerHTML+='<p>装備中の技がありません。</p>';
  if(typeof renewalDecorateSkills==='function')renewalDecorateSkills();
}
function openSkillEdit(uid){
  editingSkillUid = uid;
  show('skillEdit');
  renderSkillEdit();
}
// Keep a visible card anchored when equipping changes the height above the list.
function captureSkillEditPosition(){
  const list=document.getElementById('skillCardList');
  if(!list?.querySelectorAll || typeof window==='undefined')return null;
  const top=document.getElementById('skillEditTarget')?.getBoundingClientRect().bottom||0;
  const anchors=[...list.querySelectorAll('[data-skill-card-id]')]
    .filter(el=>{const rect=el.getBoundingClientRect();return rect.bottom>top&&rect.top<window.innerHeight;})
    .map(el=>({id:el.dataset.skillCardId,top:el.getBoundingClientRect().top}));
  return {x:window.scrollX,y:window.scrollY,anchors};
}
function restoreSkillEditPosition(position){
  if(!position)return;
  const cards=[...document.querySelectorAll('#skillCardList [data-skill-card-id]')];
  const anchor=position.anchors.find(entry=>cards.some(el=>el.dataset.skillCardId===entry.id));
  const card=anchor&&cards.find(el=>el.dataset.skillCardId===anchor.id);
  window.scrollTo({left:position.x,top:card?window.scrollY+card.getBoundingClientRect().top-anchor.top:position.y,behavior:'instant'});
}
let skillEditHeaderObserver;
function syncSkillEditInsets(){
  const screen=document.getElementById('skillEdit');
  const header=document.querySelector?.('.app-topbar');
  if(!screen?.style || !header)return;
  const update=()=>screen.style.setProperty('--skill-header-height',`${header.getBoundingClientRect().height}px`);
  update();
  if(!skillEditHeaderObserver && typeof ResizeObserver!=='undefined'){
    skillEditHeaderObserver=new ResizeObserver(update);
    skillEditHeaderObserver.observe(header);
  }
}
function renderSkillEdit({preservePosition=false}={}){
  const position=preservePosition?captureSkillEditPosition():null;
  const ins = getInstance(editingSkillUid);
  const target = document.getElementById('skillEditTarget');
  const current = document.getElementById('skillEditCurrent');
  const list = document.getElementById('skillCardList');
  const practice=typeof ProloguePart2Events!=='undefined'&&ProloguePart2Events.practice('equipment');
  const guide=document.getElementById('storySkillEditGuide');
  if(guide){
    guide.hidden=!practice;
    if(practice){
      const select=guide.querySelector('select');
      select.replaceChildren(...save.instances.map(unit=>new Option(by(unit.id)?.name||unit.id,unit.uid,false,unit.uid===editingSkillUid)));
      if(!ins){target.textContent='仲間がいません。';current.replaceChildren();list.replaceChildren();}
    }
  }
  if (!ins || !target || !current || !list) return;
  ensureInstanceSkills(ins);
  const mon = by(ins.id);
  const limit = skillCostLimitFor(mon, ins);
  const equipped = getEquippedSkillIds(ins);
  const used = equippedSkillCost(ins);
  const keyword = (document.getElementById('skillSearchInput')?.value || '').trim().toLowerCase();
  const typeFilter = document.getElementById('skillTypeFilter')?.value || 'all';
  const costFilter = document.getElementById('skillCostFilter')?.value || 'all';
  const equipableOnly = !!document.getElementById('skillEquipableOnly')?.checked;
  syncSkillEditInsets();
  target.innerHTML = `<div class="skill-edit-name"></div><div class="skill-edit-numbers" role="status" aria-live="polite" aria-atomic="true"><span>使用コスト<strong>${used}<small> / ${limit}</small></strong></span><span>残りコスト<strong>${limit-used}</strong></span><span>技枠<strong>${equipped.length}<small> / 3</small></strong></span></div>`;
  const name=target.querySelector?.('.skill-edit-name');
  if(name){name.textContent=mon.name;name.title=mon.name;}

  current.innerHTML = equipped.map((id,idx) => {
    const sk = SKILL_BY_ID[id];
    const tutorialTarget=typeof shouldMarkTutorialStellaUnequip==='function'&&shouldMarkTutorialStellaUnequip(ins.uid)?' data-tutorial-stella-unequip':'';
    return `<div class="card ${skillCardClass(skillTypes(sk))}">${typeof tcgSkillCardMarkup==='function'?tcgSkillCardMarkup(sk,{unit:mon}):skillCardHeader(sk)+skillCardStats(sk)}${skillCardEffect(skillToMove(id))}<button${tutorialTarget} ${practice?.replay?'disabled':''} onclick="unequipSkill(${idx})" style="background:linear-gradient(135deg,#7f1d1d,#991b1b)">外す</button></div>`;
  }).join('') || '<div class="card">技が未装備です。</div>';
  const skillPool = typeof SKILL110_CATALOG !== 'undefined' ? SKILL110_CATALOG : (mon.entityKind === 'character' ? CHARACTER_MOVE_CARDS : MONSTER_MOVE_CARDS);
  const filteredCards = skillPool.filter(sk => {
    if(practice)return sk.id==='s110_061';
    const allowed = isSkillAllowedForMonster(sk.id, mon);
    const slotOk = equipped.length < 3;
    const costOk = used + sk.cost <= limit;
    const avail = availableSkillCount(sk.id);
    const can = allowed && slotOk && costOk && avail > 0;
    if (keyword && !sk.name.toLowerCase().includes(keyword)) return false;
    if (typeFilter !== 'all' && !skillTypes(sk).includes(typeFilter)) return false;
    if (costFilter !== 'all') {
      if (['low','high','super','ultimate'].includes(costFilter)) {
        const tier = sk.cost <= 5 ? 'low' : sk.cost <= 10 ? 'high' : sk.cost <= 20 ? 'super' : 'ultimate';
        if (tier !== costFilter) return false;
      } else if (costFilter === '5plus') {
        if (sk.cost < 5) return false;
      } else if (sk.cost !== Number(costFilter)) {
        return false;
      }
    }
    if (equipableOnly && !can) return false;
    return true;
  });
  list.innerHTML = filteredCards.map(sk => {
    const allowed = isSkillAllowedForMonster(sk.id, mon);
    const slotOk = equipped.length < 3;
    const costOk = used + sk.cost <= limit;
    const avail = availableSkillCount(sk.id);
    const can = allowed && slotOk && costOk && avail > 0;
    const wornBySelected=equipped.includes(sk.id);
    const reasons=[];
    if(!allowed)reasons.push('この仲間の区分・属性・タグ条件に合いません');
    if(!slotOk)reasons.push('技枠満杯：装備中の技を1つ外してください');
    if(!costOk)reasons.push(`コストがあと${used+sk.cost-limit}必要`);
    if(avail<=0)reasons.push((save.skillCards[sk.id]||0)>0?'所持カードは全て使用中：同じ技を外すか追加で入手':'未所持：技カードの入手が必要');
    const tutorialTarget=typeof shouldMarkTutorialStellaSkillCard==='function'&&shouldMarkTutorialStellaSkillCard(sk.id,ins.uid);
    const status=wornBySelected?`<p class="skill-equip-reason" data-skill-equipped-status>${escapeGameHtml(mon.name)}に装備中</p>`:'';
    const restriction=reasons.length?`<p class="skill-equip-reason">${reasons.join('<br>')}</p>`:'';
    const action=practice?.replay?'':can||!wornBySelected?`<button${tutorialTarget?' data-tutorial-stella-skill-equip':''} onclick="equipSkill('${sk.id}')" ${can?'':'disabled'}>${can?'装備する':'装備できません'}</button>`:'';
    return `<div data-skill-card-id="${sk.id}" class="card ${skillCardClass(skillTypes(sk))} ${can?'':'is-disabled'}"${tutorialTarget?' data-tutorial-stella-skill-card':''}>${typeof tcgSkillCardMarkup==='function'?tcgSkillCardMarkup(sk,{unit:mon}):skillCardHeader(sk)+skillCardStats(sk)}<p class="small">所持:${save.skillCards[sk.id]||0} / 使用中:${countEquippedSkill(sk.id)}</p>${skillCardEffect(skillToMove(sk.id))}${status}${restriction}${action}</div>`;
  }).join('') || '<div class="card" role="status">条件に合う技カードがありません。検索・絞り込みを変更してください。</div>';
  restoreSkillEditPosition(position);
}
function resetSkillFilters(){
  const keyword = document.getElementById('skillSearchInput');
  const typeFilter = document.getElementById('skillTypeFilter');
  const costFilter = document.getElementById('skillCostFilter');
  const equipableOnly = document.getElementById('skillEquipableOnly');
  if (keyword) keyword.value = '';
  if (typeFilter) typeFilter.value = 'all';
  if (costFilter) costFilter.value = 'all';
  if (equipableOnly) equipableOnly.checked = false;
  renderSkillEdit();
}
function equipSkill(skillId){
  const ins = getInstance(editingSkillUid); if (!ins) return;
  ensureInstanceSkills(ins);
  const mon = by(ins.id);
  const arr = save.equippedSkills[ins.uid] || [];
  const sk = SKILL_BY_ID[skillId];
  if (!sk) return;
  if (arr.length >= 3) { showUiNotice('技は最大3つまでです。','warning'); return; }
  if (!isSkillAllowedForMonster(skillId, mon)) { showUiNotice('このユニットは区分・属性・タグ条件を満たしていません。','warning'); return; }
  if (equippedSkillCost(ins) + sk.cost > skillCostLimitFor(mon, ins)) { showUiNotice('コスト上限を超えています。','warning'); return; }
  if (availableSkillCount(skillId) <= 0) { showUiNotice('この技カードの未使用分がありません。','warning'); return; }
  const previous=[...arr];
  arr.push(skillId);
  save.equippedSkills[ins.uid] = arr;
  if(saveGame()===false){
    save.equippedSkills[ins.uid]=previous;
    if(typeof showUiNotice==='function')showUiNotice('技カードを保存できませんでした。もう一度お試しください。','warning');
    renderSkillEdit({preservePosition:true});
    // A failed write still rebuilt the buttons. Reattach guidance without advancing it.
    if(typeof tutorialCurrentStepId==='function'&&['stella_skill_unequip','stella_skill_equip'].includes(tutorialCurrentStepId())&&typeof renderTutorialStep==='function')renderTutorialStep();
    return false;
  }
  renderSkillEdit({preservePosition:true}); renderParty();
  if(typeof handleTutorialStellaSkillEquipped==='function')handleTutorialStellaSkillEquipped(skillId,ins.uid);
  return true;
}
function unequipSkill(idx){
  const ins = getInstance(editingSkillUid); if (!ins) return;
  const arr = save.equippedSkills?.[ins.uid] || [];
  if(!Number.isInteger(idx)||idx<0||idx>=arr.length)return false;
  const previous=[...arr];
  arr.splice(idx,1);
  save.equippedSkills[ins.uid] = arr;
  if(saveGame()===false){
    save.equippedSkills[ins.uid]=previous;
    if(typeof showUiNotice==='function')showUiNotice('技カードを保存できませんでした。もう一度お試しください。','warning');
    renderSkillEdit({preservePosition:true});
    // A failed write still rebuilt the buttons. Reattach guidance without advancing it.
    if(typeof tutorialCurrentStepId==='function'&&['stella_skill_unequip','stella_skill_equip'].includes(tutorialCurrentStepId())&&typeof renderTutorialStep==='function')renderTutorialStep();
    return false;
  }
  renderSkillEdit({preservePosition:true}); renderParty();
  if(typeof handleTutorialStellaSkillUnequipped==='function')handleTutorialStellaSkillUnequipped(ins.uid);
  return true;
}
