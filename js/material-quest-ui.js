function materialQuestViewItems(tier){
  return MATERIAL_QUEST_DATA.itemIds.filter((_,index)=>!tier||tier.weights[index]>0);
}

function materialQuestDataArt(id){
  const {name}=ITEM_DEX_BY_ID[id];
  return `<img class="mq-item-art" src="${ITEM_IMG[id]}" alt="" aria-hidden="true"><span>${name}</span>`;
}

function materialQuestHeroArt(){
  return '<span class="mq-crystal" aria-hidden="true"></span>';
}

function materialQuestEntryMarkup(seen){
  return `<button type="button" class="mq-entry" data-mq-action="enter">${seen?'':'<span class="mq-new">NEW</span>'}<strong>素材クエスト</strong><small>レベルアップ素材</small></button>`;
}

function materialQuestListMarkup(clearedIds){
  return `<header class="mq-controls"><button type="button" data-mq-action="map">‹ 世界地図</button><button type="button" data-mq-action="bag">所持データ</button></header>
  <div class="mq-hero">${materialQuestHeroArt()}<div><h1>電脳回廊</h1><p>レベルアップ素材</p></div></div>
  <ul class="mq-layers">${MATERIAL_QUEST_DATA.tiers.map(tier=>{
    const difficulty=HUNT_DIFFICULTIES[tier.id];
    return `<li><button type="button" data-mq-tier="${tier.id}"><b class="mq-tier">${difficulty.shortLabel}</b>
      <span class="mq-layer-name"><strong>${tier.name}</strong><small>推奨Lv ${difficulty.levelRange[1]}</small></span>
      ${clearedIds.includes(tier.id)?'':'<span class="mq-first">初回</span>'}
      <span class="mq-layer-items">${materialQuestViewItems(tier).map(id=>`<img class="mq-item-art" src="${ITEM_IMG[id]}" alt="${ITEM_DEX_BY_ID[id].name}">`).join('')}</span>
    </button></li>`;
  }).join('')}</ul>`;
}

function materialQuestSheetMarkup(title,body){
  return `<button type="button" class="mq-scrim" data-mq-action="close" tabindex="-1" aria-label="詳細を閉じる"></button>
  <section class="wm-sheet mq-sheet" role="dialog" aria-modal="true" aria-labelledby="mqDetailTitle">
    <div class="wm-sheet-handle" aria-hidden="true"></div>
    <button type="button" class="wm-close mq-close" data-mq-action="close" aria-label="パネルを閉じる">×</button>
    <div class="wm-sheet-scroll"><div class="wm-detail-art mq-detail-art">${materialQuestHeroArt()}<h2 id="mqDetailTitle">${title}</h2></div>
    <div class="wm-detail-body">${body}</div></div>
  </section>`;
}

function materialQuestDetailMarkup(tierId,cleared,selectedRuns){
  const tier=materialQuestTier(tierId);
  if(!tier)return '';
  return materialQuestSheetMarkup('電脳回廊',`<p>データの海に沈んだ回廊。深い層ほど、大きなデータが眠っている。</p>
    <fieldset class="wm-difficulty"><legend class="wm-sr-only">素材クエストの難易度</legend>
      ${MATERIAL_QUEST_DATA.tiers.map(t=>`<button type="button" data-mq-tier="${t.id}" aria-pressed="${t.id===tierId}">${HUNT_DIFFICULTIES[t.id].label}<small>推奨Lv ${HUNT_DIFFICULTIES[t.id].levelRange[1]}</small></button>`).join('')}
    </fieldset>
    ${worldMapPartyBandHTML()}
    <p class="mq-section-label">手に入るデータ</p><ul class="mq-data-list">${materialQuestViewItems(tier).map(id=>`<li>${materialQuestDataArt(id)}</li>`).join('')}</ul>
    ${cleared?'':`<p class="mq-section-label">初回クリア報酬</p><p>コイン ×${tier.firstCoins.toLocaleString('ja-JP')}</p>`}
    <fieldset class="mq-runs"><legend>オートで周回</legend>
      ${MATERIAL_QUEST_DATA.runCounts.map(runs=>`<button type="button" data-mq-runs="${runs}" ${!cleared?'disabled':''} aria-pressed="${runs===selectedRuns}">${runs}回</button>`).join('')}
    </fieldset>
    <button type="button" class="wm-depart" data-mq-action="depart">出発</button>`);
}

function materialQuestBagMarkup(inventory){
  return materialQuestSheetMarkup('所持データ',`<ul class="mq-data-list">${materialQuestViewItems().map(id=>`<li>${materialQuestDataArt(id)}<strong>×${(inventory[id]||0).toLocaleString('ja-JP')}</strong></li>`).join('')}</ul>`);
}

function materialQuestRewardRows(totals){
  return [...MATERIAL_QUEST_DATA.itemIds].reverse().filter(id=>totals[id]>0)
    .map(id=>`<span class="mq-result-item">${materialQuestDataArt(id)}<strong>×${totals[id].toLocaleString('ja-JP')}</strong></span>`).join('');
}

function materialQuestResultActions(){
  return '<button type="button" data-mq-result="corridor">回廊に戻る</button><button type="button" data-mq-result="repeat">もう一度</button>';
}
