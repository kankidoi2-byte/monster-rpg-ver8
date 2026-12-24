/* Material picker and presentation. Draw and durable inventory transaction live in skill-synthesis.js. */
let skillSynthesisUiBusy=false;
let skillSynthesisUiTier='synth_tier_low_v1';
let skillSynthesisUiOwner=null;
let skillSynthesisSlots=[];
let skillSynthesisKeepOne=true;
let skillSynthesisShortage=false;

function skillSynthesisOddsMarkup(recipe){
  return recipe.outcomes.map(outcome=>`${skillSynthesisTierLabel(outcome.tier)} ${Math.round(outcome.chance*100)}%`).join(' ／ ');
}
function clearSynthesisSelection(){
  skillSynthesisSlots=[];
  skillSynthesisShortage=false;
}
function showSkillSynthesis(){
  skillSynthesisKeepOne=true;
  clearSynthesisSelection();
  show('skillSynthesis');
}
function synthesisPractice(){return typeof ProloguePart2Events!=='undefined'&&ProloguePart2Events.practice('synthesis');}
function currentSynthesisRecipe(){
  return SKILL_SYNTHESIS_TIERS.find(recipe=>recipe.id===skillSynthesisUiTier);
}
function selectSkillSynthesisTier(recipeId){
  if(synthesisPractice()||skillSynthesisUiBusy||!SKILL_SYNTHESIS_TIERS.some(recipe=>recipe.id===recipeId))return;
  skillSynthesisUiTier=recipeId;
  clearSynthesisSelection();
  renderSkillSynthesis();
  document.querySelector?.(`[data-synthesis-id="${recipeId}"]`)?.focus?.({preventScroll:true});
}
// Keep tap order (including duplicates) in the slots. Only the transaction needs counts.
function synthesisSelection(slots=skillSynthesisSlots){
  const counts={};
  for(const id of slots)counts[id]=(counts[id]||0)+1;
  return counts;
}
function synthesisInventory(recipe){
  const equipped=equippedSkillCardCounts();
  return skillSynthesisPool(recipe.tier)
    .filter(card=>Number(save.skillCards?.[card.id])>0)
    .map(card=>({card,owned:Number(save.skillCards[card.id]),equipped:equipped[card.id]||0}))
    .sort((a,b)=>(b.owned-b.equipped)-(a.owned-a.equipped)||a.card.cost-b.card.cost);
}
function synthesisSpare(row,used){
  return row.owned-Math.max(row.equipped,skillSynthesisKeepOne?1:0)-(used[row.card.id]||0);
}
function autoSynthesisSlots(recipe,rows,slots){
  const next=[...slots],used=synthesisSelection(next);
  while(next.length<recipe.required){
    let best=null,most=0;
    // Iterate in display order so exact ties retain the earlier tile.
    for(const row of rows){
      const spare=synthesisSpare(row,used);
      if(spare>most||(best&&spare===most&&row.card.cost<best.cost)){
        best=row.card;
        most=spare;
      }
    }
    if(!best)break;
    next.push(best.id);
    used[best.id]=(used[best.id]||0)+1;
  }
  return next;
}
function autoSelectSynthesis(){
  if(skillSynthesisUiBusy||synthesisPractice())return;
  if(skillSynthesisUiOwner!==save)return renderSkillSynthesis();
  const recipe=currentSynthesisRecipe();
  skillSynthesisSlots=autoSynthesisSlots(recipe,synthesisInventory(recipe),skillSynthesisSlots);
  skillSynthesisShortage=skillSynthesisSlots.length<recipe.required;
  renderSkillSynthesis();
  document.getElementById(skillSynthesisShortage?'synthesisAuto':'skillSynthesisSubmit')?.focus?.({preventScroll:true});
}
function setSynthesisKeepOne(checked){
  if(skillSynthesisUiBusy||synthesisPractice())return;
  skillSynthesisKeepOne=checked;
  skillSynthesisShortage=false;
  renderSkillSynthesis();
  document.getElementById('synthesisKeepOne')?.focus?.({preventScroll:true});
}
function changeSkillSynthesisMaterial(id,delta,slot=skillSynthesisSlots.indexOf(id)){
  if(skillSynthesisUiBusy||![1,-1].includes(delta))return;
  if(synthesisPractice()){
    const card=ProloguePart2Events.trainingModel().materials.find(card=>card.id===id);
    if(card&&card.selected===(delta<0)&&ProloguePart2Events.toggleSynthesisMaterial(id))renderSkillSynthesis();
    return;
  }
  if(skillSynthesisUiOwner!==save)return renderSkillSynthesis();
  const recipe=currentSynthesisRecipe();
  if(delta>0){
    if(!skillSynthesisPool(recipe.tier).some(card=>card.id===id))return;
    if(skillSynthesisSlots.length>=recipe.required||(synthesisSelection()[id]||0)>=(Number(save.skillCards?.[id])||0))return;
    skillSynthesisSlots.push(id);
  }else{
    if(skillSynthesisSlots[slot]!==id)return;
    skillSynthesisSlots.splice(slot,1);
  }
  skillSynthesisShortage=false;
  renderSkillSynthesis();
  const tile=document.getElementById(`synthesis-add-${id}`);
  (tile?.disabled?document.getElementById('skillSynthesisSubmit'):tile)?.focus?.({preventScroll:true});
}

function synthesisMaterialMarkup(card,selected,owned,equipped,total,recipe){
    return `<article class="panel synthesis-material" data-synthesis-material="${card.id}"><strong>${card.name}</strong><small>${skillTypes(card).map(type=>TN[type]||type).join(' / ')} · COST ${card.cost}</small><p>${equipped===null?'実習用 1枚':`所持 ${owned}枚 ／ 装備 ${equipped}枚`}</p><div class="synthesis-quantity"><button id="synthesis-remove-${card.id}" type="button" aria-label="${card.name}の素材を1枚減らす" onclick="changeSkillSynthesisMaterial('${card.id}',-1)" ${!selected||skillSynthesisUiBusy?'disabled':''}>−</button><span aria-label="選択枚数" data-selected-count="${card.id}">${selected}</span><button id="synthesis-add-${card.id}" type="button" aria-label="${card.name}の素材を1枚増やす" onclick="changeSkillSynthesisMaterial('${card.id}',1)" ${selected>=owned||total>=recipe.required||skillSynthesisUiBusy?'disabled':''}>＋</button></div></article>`;
}
function synthesisResultTitle(card){
  return `${skillSynthesisTierLabel(skillSynthesisTierOf(card))}の技が完成！`;
}
function synthesisResultSummary(card){
  return `${skillCardHeader(card)}${skillCardStats(card)}<p>${card.customDesc||card.description||''}</p>`;
}
function synthesisResultCard(result){
  if(!result)return '';
  const details=`<details><summary>詳しい効果</summary><p>${result.detailedDesc||''}</p></details>`;
  return `<article id="skillSynthesisResult" class="panel skill-synthesis-card synthesis-result" role="status" aria-live="polite"><span class="synthesis-flash" aria-hidden="true"></span><p class="synthesis-result-tier">${synthesisResultTitle(result)}</p><div class="synthesis-result-card">${synthesisResultSummary(result)}${details}<strong>1枚獲得しました</strong></div></article>`;
}
function renderSynthesisPractice(list,session){
  const model=ProloguePart2Events.trainingModel(),recipe=SKILL_SYNTHESIS_TIERS[0];
  const back='<button type="button" data-story-return onclick="ProloguePart2Events.finishPractice()">物語に戻る</button>';
  if(model.receipt||session.replay){
    list.innerHTML=synthesisResultCard(SKILL_BY_ID[model.receipt?.resultId]) + back;
    return;
  }
  const line=prologuePart2Episode('pb_11').steps.find(step=>step.id==='pb_11_pre_32');
  const materials=model.materials.map(card=>synthesisMaterialMarkup(SKILL_BY_ID[card.id],Number(card.selected),1,null,model.selected.length,recipe)).join('');
  list.innerHTML=`<p class="story-practice-guide">${prologuePart2Escape(line.speaker)}：${prologuePart2Escape(line.text)}</p>
    <div class="synthesis-selection" role="status"><strong>実習用の素材 ${model.selected.length} / 3枚</strong><p>手持ちのカードとコインは使いません。</p></div>
    <div class="synthesis-material-grid">${materials}</div>
    <button id="skillSynthesisSubmit" type="button" onclick="confirmSkillSynthesis()" ${model.ready?'':'disabled'}>選んだ素材で合成する</button>`;
}

function synthesisCardFace(card){
  return `<b>${card.name}</b><small>${skillTypeChips(skillTypes(card))} COST ${card.cost}</small>`;
}
function synthesisSlotMarkup(_,index){
  const card=SKILL_BY_ID[skillSynthesisSlots[index]];
  if(!card)return '<span class="synthesis-slot">素材</span>';
  return `<button type="button" class="synthesis-slot type-chip--${displayType(skillTypes(card)[0])}" data-slot="${index}"
    aria-label="${card.name}を外す" onclick="changeSkillSynthesisMaterial('${card.id}',-1,${index})">${synthesisCardFace(card)}</button>`;
}
function synthesisTileMarkup({card,owned,equipped},selected,full){
  const left=Math.max(0,owned-selected);
  return `<button type="button" class="synthesis-tile type-chip--${displayType(skillTypes(card)[0])}${selected?' is-selected-material':''}"
    id="synthesis-add-${card.id}" data-synthesis-material="${card.id}"
    onclick="changeSkillSynthesisMaterial('${card.id}',1)" ${!left||full?'disabled':''}>
    ${synthesisCardFace(card)}<span class="synthesis-owned">×${left}</span>
    ${equipped?`<span class="synthesis-equipped">装備${equipped}</span>`:''}
    ${selected?`<span class="synthesis-used" data-selected-count="${card.id}" aria-label="選択${selected}枚">${selected}</span>`:''}
  </button>`;
}
function renderSkillSynthesis(){
  const list=document.getElementById('skillSynthesisList');if(!list)return;
  const session=synthesisPractice();
  if(session)return renderSynthesisPractice(list,session);
  if(skillSynthesisUiOwner!==save){
    skillSynthesisUiOwner=save;
    skillSynthesisKeepOne=true;
    clearSynthesisSelection();
  }
  const recipe=currentSynthesisRecipe(),rows=synthesisInventory(recipe),used=synthesisSelection();
  const remaining=recipe.required-skillSynthesisSlots.length;
  const ready=!remaining&&skillSynthesisPlan(recipe.id,used).ok;
  const tiers=SKILL_SYNTHESIS_TIERS.map(entry=>`<button type="button" data-synthesis-id="${entry.id}"
    aria-pressed="${entry.id===recipe.id}" onclick="selectSkillSynthesisTier('${entry.id}')">${entry.label}</button>`).join('');
  const slots=Array.from({length:recipe.required},synthesisSlotMarkup).join('');
  const tiles=rows.map(row=>synthesisTileMarkup(row,used[row.card.id]||0,!remaining)).join('');
  const hand=list.querySelector?.('.synthesis-hand');
  const scrollTop=hand?.dataset.tier===recipe.id?hand.scrollTop:0;
  list.innerHTML=`<div class="synthesis-tier-picker" role="group" aria-label="合成する級">${tiers}</div>
    <div class="synthesis-tray">
      <div class="synthesis-slots" style="grid-template-columns:repeat(${recipe.required},minmax(0,1fr))">${slots}</div>
      <div class="synthesis-meta"><span>${skillSynthesisOddsMarkup(recipe)}</span>
        <label><input id="synthesisKeepOne" type="checkbox" ${skillSynthesisKeepOne?'checked':''} onchange="setSynthesisKeepOne(this.checked)">各技1枚は残す</label>
      </div>
      <div class="synthesis-actions">
        <button type="button" id="synthesisAuto" onclick="autoSelectSynthesis()" ${!remaining||!rows.length?'disabled':''}>おまかせ</button>
        <button type="button" id="skillSynthesisSubmit" onclick="confirmSkillSynthesis()" ${ready?'':'disabled'}>${remaining?`あと${remaining}枚`:'合成する'}</button>
      </div>
      <p class="synthesis-note" role="status">${skillSynthesisShortage?'おまかせで選べるカードが足りません':''}</p>
    </div>
    <div class="synthesis-hand-heading"><strong>手持ち</strong><small>${rows.length}種類</small><small>タップで素材に追加</small></div>
    <div class="synthesis-hand" data-tier="${recipe.id}">${tiles||'<p class="synthesis-empty">この級の技カードを持っていません</p>'}</div>`;
  if(scrollTop)list.querySelector('.synthesis-hand').scrollTop=scrollTop;
}

// Use the same modal session, navigation cleanup and focus handling as the confirmation.
function showSynthesisResult(card,recipe){
  const canRepeat=autoSynthesisSlots(recipe,synthesisInventory(recipe),[]).length===recipe.required;
  const answer=gameConfirm({
    title:synthesisResultTitle(card),
    cancelLabel:'閉じる',okLabel:'続けておまかせ'
  });
  const dialog=document.querySelector('#gameConfirmDialog');
  if(dialog){
    dialog.classList.add('synthesis-result-dialog');
    dialog.querySelector('#gameConfirmTitle').insertAdjacentHTML('afterend',
      `<div id="skillSynthesisResult" class="synthesis-result-card">
        ${synthesisResultSummary(card)}<strong>1枚獲得しました</strong>
      </div>`);
    dialog.setAttribute('aria-describedby','skillSynthesisResult');
    dialog.querySelector('[data-game-confirm-action="ok"]').disabled=!canRepeat;
  }
  return answer;
}
async function confirmSkillSynthesis(){
  if(skillSynthesisUiBusy)return;
  const session=synthesisPractice();
  if(session){
    const completed=ProloguePart2Events.synthesize(session.eventId);
    renderSkillSynthesis();
    if(completed){
      document.getElementById('skillSynthesisResult')?.scrollIntoView({block:'center'});
    }
    return;
  }
  if(skillSynthesisUiOwner!==save){renderSkillSynthesis();showUiNotice('所持内容が変わりました。素材を選び直してください。','error');return;}
  const selection=synthesisSelection(),preview=previewSkillSynthesis(skillSynthesisUiTier,selection);
  if(!preview.ok){showUiNotice(preview.reason||'合成できません。','error');renderSkillSynthesis();return;}
  const changes=preview.equipmentChanges||[];
  const impact=changes.length?'\n\n素材の消費により次の装備が外れます。\n'+changes.map(change=>`${by(change.monsterId)?.name||change.monsterId}（${change.uid}）: ${SKILL_BY_ID[change.skillId]?.name||change.skillId}・枠${change.slot+1}`).join('\n'):'';
  const names=Object.entries(selection).map(([id,n])=>`${SKILL_BY_ID[id].name} ×${n}`).join(' ＋ ');
  const owner=save,tier=skillSynthesisUiTier;
  skillSynthesisUiBusy=true;
  let again=false;
  try{
    if(!await gameConfirm({title:'技カードの合成',body:names+impact,okLabel:'合成する'}))return;
    if(save!==owner||skillSynthesisUiOwner!==owner||skillSynthesisUiTier!==tier||
       JSON.stringify(synthesisSelection())!==JSON.stringify(selection))return renderSkillSynthesis();
    const completed=executeSkillSynthesis(preview.recipe.id,{selection,confirmEquipment:changes.length>0,token:preview.token});
    skillSynthesisUiOwner=save;
    if(!completed.ok){
      renderSkillSynthesis();
      showUiNotice(completed.reason||'合成を保存できませんでした。','error');
      return;
    }
    clearSynthesisSelection();
    renderSkillSynthesis();
    again=await showSynthesisResult(SKILL_BY_ID[completed.resultId],preview.recipe);
  }catch(error){
    showUiNotice('合成を完了できませんでした。所持数を確認してください。','error');
  }finally{
    skillSynthesisUiBusy=false;
  }
  if(again&&save===owner&&skillSynthesisUiTier===tier)autoSelectSynthesis();
}
