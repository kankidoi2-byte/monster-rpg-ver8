/* 序章「偽りの世界と本当の愛」の進行役。
   会話は prologue-v2-reader.js が見せ、ここではセーブ・報酬・戦闘・操作の案内だけを扱う。
   第1〜6話の操作は tutorial.js の手順をそのまま借り、買い物や合成の実習は prologue-part2-events.js を借りる。 */
let prologueV2Reader=null;
let prologueV2Segment=null;      // 操作の案内を借りているあいだだけ入る
let prologueV2BattleRun=null;    // 物語の戦闘中だけ入る
let prologueV2PartyVisit=false;
const PROLOGUE_V2_LAST=36;

/* exp, コイン, 前の序章で同じ場面にあたる話（受け取り済みなら二重に出さない） */
const PROLOGUE_V2_REWARDS=Object.freeze({
  7:[180,50,'pb_07'],8:[0,100,'pb_08'],9:[360,100,'pb_09'],10:[0,50,'pb_10'],11:[0,50],12:[0,50,'pb_11'],
  13:[420,100,'pb_12'],14:[560,120,'pb_13'],15:[600,120,'pb_14'],16:[720,150,'pb_15'],17:[0,100,'pb_16'],18:[0,50],
  19:[840,180,'pb_17'],20:[540,130,'pb_18'],21:[900,180,'pb_19'],22:[0,50],23:[1000,200,'pb_20'],24:[1100,200],
  25:[0,50],26:[0,100,'pb_21'],27:[0,50],28:[0,50],29:[0,50],30:[1200,200],31:[0,50],32:[1400,300],33:[0,50],
  34:[0,100],35:[0,150,'pb_22'],36:[0,100,'pb_ep']
});
const prologueV2Foe=(speciesId,level,attackMultiplier=.8,hpMultiplier=1,moves=3)=>({speciesId,level,attackMultiplier,hpMultiplier,
  moveIds:Array.isArray(moves)?moves:Array.from({length:moves},(_,i)=>`skill_${speciesId}_0${i+1}`)});
/* waves：続けて戦う相手。1つの波に2体いるものは三つ巴か乱入 */
const PROLOGUE_V2_BATTLES=Object.freeze({
  'e02-012':{map:'grassland',waves:[[prologueV2Foe('slime',1,.8,.85)],[prologueV2Foe('slime',1,.8,.85)]]},
  'e04-041':{map:'magic_academy',waves:[[prologueV2Foe('stella_apprentice',3,.8,.85)]]},
  'e07-030':{map:'light_plain',guest:'vera',waves:[[prologueV2Foe('goblin',5)]]},
  'e09-017':{map:'light_plain',guest:'vera',waves:[[prologueV2Foe('grassbeat',6,.8,1,6)]]},
  'e09-024':{map:'light_plain',guest:'vera',waves:[[prologueV2Foe('volteck',6,.8,1,7)]]},
  'e13-010':{map:'forest',guest:'vera',mode:'three_way',waves:[[prologueV2Foe('thornbeat',8),prologueV2Foe('nightmare',8)]]},
  'e14-005':{map:'forest',guest:'vera',waves:[[prologueV2Foe('morglum',9,.45,.5)]]},
  'e14-022':{map:'forest',guest:'vera',waves:[[prologueV2Foe('nightmare',9)]]},
  'e15-024':{map:'ruined_village',guest:'vera',mode:'invasion',waves:[[prologueV2Foe('nocle',10),prologueV2Foe('noclaid',10)]]},
  'e16-004':{map:'ruined_village',guest:'vera',waves:[[prologueV2Foe('noxvelg',11,.65,.75)]]},
  'e19-005':{map:'highland_ruins',guest:'vera',waves:[[prologueV2Foe('volmoog',12)]]},
  'e19-013':{map:'highland_ruins',guest:'vera',waves:[[prologueV2Foe('character_remnes_2',12,.75,.9)]]},
  'e20-005':{map:'highland_ruins',guest:'vera',waves:[[prologueV2Foe('noclaid',13)]]},
  'e21-011':{map:'starry_plain',guest:'vera',waves:[[prologueV2Foe('nemes',13,.8,1,5)],[prologueV2Foe('nemesia',14)]]},
  'e23-028':{map:'starsea',waves:[[prologueV2Foe('nemesion',15,.48,.55)]]},
  'e24-020':{map:'starsea',guest:'nemesion',waves:[[prologueV2Foe('character_vera_5',16,.4,.45)]]},
  'e30-019':{map:'light_plain',waves:[[prologueV2Foe('kimeragna',16,.5,.5,['skill_kimeragna_apex_01','skill_kimeragna_apex_02'])],[prologueV2Foe('kimeragna',17,.5,.55,['skill_kimeragna_apex_01','skill_kimeragna_apex_02'])]]},
  'e32-014':{map:'golden_land',guest:'nemesion',waves:[[prologueV2Foe('elixion',18,.42,.5)]]}
});
const PROLOGUE_V2_GUESTS=Object.freeze({vera:'character_vera_3',nemesion:'nemesion'});

/* 第1〜6話の操作：借りる手順のはじめ（begin）と、物語へ戻る手順（end）、もう一度挑む手順（retry） */
const PROLOGUE_V2_SEGMENTS=Object.freeze({
  'e02-012':{transition:'start_elna_rescue',begin:'battle_enemy',end:['elna_rescue_complete'],retry:['elna_rescue_start'],save:'elna_rescue_start'},
  'e03-003':{begin:'home_party',end:['home_dex_open']},
  'e03-006':{begin:'home_dex_open',end:['home_growth_open']},
  'e03-011':{begin:'home_growth_open',end:['home_requests']},
  'e03-016':{begin:'home_requests',end:['stella_intro'],done:t=>t.alchemySuppliesGranted},
  'e04-032':{transition:'grant_stella_skill_card',begin:'stella_skill_open',end:['stella_mock_battle']},
  'e04-041':{transition:'start_stella_mock_battle',begin:'stella_mock_enemy',end:['stella_mock_victory'],retry:['stella_mock_battle'],save:'stella_mock_battle'},
  'e05-043':{transition:'prepare_lumina_alchemy',begin:'lumina_start',end:['lumina_alchemy_result'],done:t=>t.alchemyLessonCompleted},
  'e06-008':{begin:'expedition_party_open',end:['prologue_epilogue','expedition_replay'],done:t=>t.expeditionDispatched}
});
/* 台本の案内文。手順の文のうち、この序章で相手や場面が変わるところだけ差しかえる */
const PROLOGUE_V2_GUIDE_TEXT=Object.freeze({
  party_save:{text:'フレイガル、アクアロン、スライムを確認したら「決定」を押そう！　先頭がリーダーだぞ！'},
  dex_elna_open:{text:'エルナを押すと、出会った人の記録を見られるぞ！　呼び出せる仲間とは別の記録だ。'},
  home_growth_open:{text:'ここを押すと、仲間の育成や技を確認できるぞ！　スライムを見てみよう！'},
  home_growth_overview:{text:'ここを押して、スライムのアニマを見てみよう！'},
  request_reward_received:{nextLabel:'次へ'},
  stella_skill_open:{text:'技カードの内容を確認したら、ここを押してスライムの技編集を開こう！'},
  stella_skill_unequip:{title:'空きを作ろう',text:'ここを押して、今の技を外そう。新しいカードを入れる空きを作るぞ！'},
  stella_skill_equip:{title:'新しい技カードを装備',text:'ここを押して新しい技カードを装備しよう！'},
  stella_mock_enemy:{text:'準備はできたかしら！？　私の魔法でコテンパンにしてあげる！'},
  expedition_party_save:{text:'ガルドラ・アクアロン・スライムの3体に入れ替えたら、「決定」を押そう！'},
  expedition_home_open:{text:'フレイガルを控えにして、ガルドラを含む3体の編成を保存できたな！　「バトル」を押そう！'}
});

// 読み込みのときに形をそろえてあるので、ここでは作り直さない（見るだけでセーブを変えないため）。
function prologueV2State(){return save.prologueV2??=normalizePrologueV2(null);}
function prologueV2Active(){return typeof PROLOGUE_V2_DATA!=='undefined'&&Boolean(save?.prologueV2);}
function prologueV2Episode(n){return PROLOGUE_V2_DATA.episodes.find(e=>e.n===n)||null;}
function prologueV2Current(){const s=prologueV2State();return s.completed?null:prologueV2Episode(s.ep);}
function prologueV2Done(n){return prologueV2State().done.includes(n);}
function prologueV2Practicing(){return !['completed','skipped'].includes(currentTutorialState().status);}
function prologueV2Background(episode){
  const row=episode.lines.find(r=>r.d?.bg);return PROLOGUE_V2_DATA.meta.bg[row?.d.bg[0]]||'images/maps/world_between.webp';
}
function prologueV2RowBackground(rowId){
  let key=null;
  for(const r of prologueV2Episode(Number(rowId.slice(1,3)))?.lines||[]){if(r.d?.bg)key=r.d.bg[0];if(r.id===rowId)break;}
  return PROLOGUE_V2_DATA.meta.bg[key]||null;
}
/* 次の行のid。選択で分かれる行も、戦闘中だけの行も飛ばして数える */
function prologueV2NextLine(rowId){
  const s=prologueV2State(),lines=prologueV2Episode(Number(rowId.slice(1,3)))?.lines||[];
  for(let i=lines.findIndex(r=>r.id===rowId)+1;i>0&&i<lines.length;i++){
    const r=lines[i];
    if(r.def||r.inb||r.cond&&s.ch[r.cond[0]]!==r.cond[1])continue;
    return r.id;
  }
  return rowId;
}

/* ---- 読んでいる場所 ---- */
function prologueV2BookmarkKey(){return 'fc-prologue-v2:'+saveTransactionIdentity();}
function prologueV2Bookmark(){
  try{
    const mark=JSON.parse(localStorage.getItem(prologueV2BookmarkKey())||'null'),s=prologueV2State();
    // しおりはセーブより先の行だけを使う。書き出したセーブを読み込んだときはセーブの位置が正しい。
    if(mark&&mark.ep===s.ep&&mark.base===s.line&&typeof mark.line==='string')return mark;
  }catch(_error){/* しおりが無くても、セーブの位置から読める */}
  return null;
}
function prologueV2SavePosition({ep,line,ch},checkpoint){
  const s=prologueV2State();
  if(ep!==s.ep||s.completed)return;
  if(checkpoint&&(s.line!==line||JSON.stringify(s.ch)!==JSON.stringify(ch)))
    commitSaveMutation(()=>{const n=prologueV2State();n.line=line;n.ch={...ch};});
  try{localStorage.setItem(prologueV2BookmarkKey(),JSON.stringify({ep,line,ch,base:prologueV2State().line}));}catch(_error){/* 同上 */}
}
/* 保存できるまで先へ進めない。失敗したら再試行をたずねる */
async function prologueV2Commit(mutate,then){
  const identity=saveTransactionIdentity();
  while(!commitSaveMutation(mutate,{requireReadable:true})){
    if(!await gameConfirm({title:'保存できませんでした',body:'空き容量を確認して、もう一度お試しください。',okLabel:'保存を再試行',cancelLabel:'話一覧へ'})){openStoryMode();return false;}
    if(identity!==saveTransactionIdentity())return false;
  }
  then?.();return true;
}

/* ---- 画面 ---- */
function prologueV2EnsureReader(){
  if(prologueV2Reader)return prologueV2Reader;
  document.getElementById('prologueV2').classList.add('is-ready');
  const tutorial=()=>currentTutorialState();
  return prologueV2Reader=createPrologueV2Reader(document.getElementById('prologueV2Host'),{
    css:document.getElementById('prologueV2Host').dataset.css,
    sound:key=>{if(key==='text'&&typeof gameAudioPlay==='function')gameAudioPlay('text');},
    scene:()=>{},
    playerName:()=>tutorial().playerName||'',
    saveName:name=>commitSaveMutation(()=>{if(setTutorialPlayerName(name)===false)throw new Error('prologue_player_name');}),
    systemText:text=>animaDisplayText(text),
    position:prologueV2SavePosition,
    guides:row=>prologueV2Practicing()&&PROLOGUE_V2_SEGMENTS[row.id]?prologueV2StartSegment(row):prologueV2Reader.showGuideCard(row,()=>prologueV2Advance(row.id)),
    task:prologueV2Task,
    battle:prologueV2StartBattle,
    battleInfo:prologueV2BattleInfo,
    party:prologueV2OpenParty,
    complete:prologueV2Complete,
    openEpisode:n=>openPrologueV2(n),
    canSkipPractice:()=>prologueV2Practicing(),
    skipPractice:prologueV2SkipPractice,
    leave:()=>openStoryMode(),
    home:()=>{prologueV2Reader.stop();show('home');}
  });
}
function openPrologueV2(n=prologueV2State().ep,{replay=prologueV2Done(n)}={}){
  const s=prologueV2State(),episode=prologueV2Episode(n);
  if(!episode||!replay&&(s.completed||n!==s.ep)||replay&&!prologueV2Done(n)||typeof soulContractReplacementBlocked!=='undefined'&&soulContractReplacementBlocked)return false;
  if(!replay&&currentTutorialState().status==='not_started'&&!commitSaveMutation(()=>setTutorialStep('intro_gnosis'))){
    showUiNotice('物語を始められませんでした。保存容量を確認してください。','error');return false;
  }
  prologueV2Segment=null;
  if(tutorialUiState.active)clearTutorialUi();
  const mark=replay?null:prologueV2Bookmark(),reader=prologueV2EnsureReader();
  show('prologueV2',{readOnlyStoryReplay:replay});
  void reader.start(n,replay?{readOnly:true}:{line:mark?.line||s.line,ch:mark?.ch||s.ch});
  return true;
}
/* ほかの画面から物語へ戻る。読み込み直したあとなど、中身が無ければ保存した場所から開く */
function prologueV2Show(){
  const at=prologueV2Reader?.current(),s=prologueV2State();
  if(!at||at.ep!==s.ep&&!at.replay)return openPrologueV2();
  show('prologueV2');prologueV2Reader.refresh();return true;
}
function prologueV2Advance(rowId,mutate){
  return prologueV2Commit(()=>{
    mutate?.();
    const s=prologueV2State();
    if(s.ep===Number(rowId.slice(1,3)))s.line=prologueV2NextLine(rowId);
  },()=>{prologueV2Show();prologueV2Reader.proceed(rowId);});
}
function prologueV2ScreenChanged(id){
  const hosted=prologuePart2Ui?.hosted;
  if(hosted&&id!==hosted.screen&&id!=='prologuePart2'){
    prologuePart2Ui=null;prologuePart2LinkPracticeClear();
    if(!hosted.done&&id!=='prologueV2'&&typeof showUiNotice==='function')showUiNotice('物語は、ストーリーから続きを読めます。','info');
  }
  if(id!=='partySet')prologueV2PartyVisit=false;
  if(id==='prologueV2')return;
  prologueV2Reader?.pause();
  if(document.getElementById('prologueV2')?.classList.contains('active'))prologueV2Reader?.report(true);
}

/* ---- 第1〜6話の操作（tutorial.js の手順を借りる） ---- */
function prologueV2StartSegment(row){
  const segment=PROLOGUE_V2_SEGMENTS[row.id];
  if(segment.done?.(currentTutorialState()))return prologueV2Advance(row.id);
  prologueV2Segment=null;
  if(segment.save&&!commitSaveMutation(()=>setTutorialStep(segment.save))){showUiNotice('進行を保存できませんでした。もう一度お試しください。','error');prologueV2Reader.showRow();return false;}
  if(segment.transition&&!runTutorialTransition(segment.transition)){prologueV2Show();prologueV2Reader.showGuideCard(row.t==='guides'?row:{items:[{text:'準備ができませんでした。もう一度お試しください。'}]},()=>prologueV2StartSegment(row));return false;}
  prologueV2Segment={rowId:row.id,...segment};
  // 技カードを着け終えたあとで開き直したときは、属性の説明から続ける。
  const begin=row.id==='e04-032'&&tutorialStellaSkillIsEquipped()?'stella_attribute_intro':segment.begin;
  return startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:begin,persist:true,lessonReady:true});
}
/* 手順が物語の場面に差しかかったら止めて、会話画面へ戻す */
function prologueV2InterceptStep(stepId){
  if(!prologueV2Active()||!tutorialUiState.persist||tutorialUiState.flowId!==TUTORIAL_MAIN_FLOW_ID)return false;
  const segment=prologueV2Segment;
  if(segment&&!segment.end.includes(stepId)&&!segment.retry?.includes(stepId))return false;
  clearTutorialUi();prologueV2Segment=null;
  if(!segment){setTimeout(()=>openPrologueV2(),0);return true;}
  if(segment.retry?.includes(stepId)){
    const row=prologueV2Episode(Number(segment.rowId.slice(1,3))).lines.find(r=>r.id===segment.rowId);
    setTimeout(()=>prologueV2StartSegment(row),0);return true;
  }
  if(typeof hideBattleOutcome==='function')hideBattleOutcome();
  setTimeout(()=>prologueV2Advance(segment.rowId),0);
  return true;
}
function prologueV2GuideView(step,view){
  const text=prologueV2Segment&&PROLOGUE_V2_GUIDE_TEXT[step?.id];
  return text?{...view,...text}:view;
}
function prologueV2AutoResume(){
  if(!prologueV2Practicing())return false;
  const s=prologueV2State();
  // 1話を読み終えたところなら、話一覧で次の話を案内する。
  if(s.ep>1&&!s.line&&!prologueV2Bookmark()){show('storyMode');return true;}
  return openPrologueV2();
}
async function prologueV2SkipPractice(then){
  if(!await gameConfirm({title:'操作の練習を飛ばす',body:'第6話までの操作の練習を飛ばします。練習で受け取る仲間と報酬は、いま受け取ります。',okLabel:'飛ばす'}))return then(false);
  then(prologueV2Practicing()?commitTutorialFullSkip():true);
}

/* ---- 契約・買い物・合成・ココロリンク・無料ガチャ ---- */
const PROLOGUE_V2_TASKS=Object.freeze({
  shop:{id:'pb_08_shop',ui:'pb_08',action:'shop',screen:'shop'},
  synth:{id:'pb_11_battle',ui:'pb_11',action:'synthesis',screen:'skillSynthesis',receipt:()=>prologuePart2EpisodeState('pb_11').grants?.skillSynthesis,note:'合成した「捨て身打ち」は受け取り済みです。'},
  link:{id:'pb_14_link_practice',ui:'pb_14',action:'linkPractice',screen:'prologuePart2',skippable:true},
  gacha:{id:'pb_ep_gacha_draw',ui:'pb_ep',action:'freeCharacterGacha',screen:'characterGacha',receipt:()=>prologuePart2EpisodeState('pb_ep').grants?.freeCharacter,note:'この無料のガチャは、もう引き終えています。'}
});
function prologueV2Task(row){
  const reader=prologueV2Reader,pass=()=>prologueV2Advance(row.id);
  if(row.task==='contract')return reader.showTaskCard(row,()=>prologueV2Contract(row));
  const task=PROLOGUE_V2_TASKS[row.task];
  if(task.receipt?.())return reader.showGuideCard({items:[{text:task.note}]},pass);
  reader.showTaskCard(row,()=>prologueV2OpenHosted(row,task),task.skippable?pass:null);
}
/* 前の序章の実習画面に、この行を1つだけの話として渡す */
function prologueV2OpenHosted(row,task){
  prologuePart2Ui={id:task.ui,replay:false,index:0,identity:saveTransactionIdentity(),seen:[],auto:false,
    hosted:{rowId:row.id,screen:task.screen,step:{id:task.id,kind:'event',action:task.action}}};
  if(task.action==='shop')return ProloguePart2Events.openShop(task.id);
  if(task.action==='linkPractice'){show('prologuePart2');renderProloguePart2();return true;}
  return ProloguePart2Events.openPractice(prologuePart2Ui.hosted.step);
}
function prologueV2HostedAdvance(context,expectedId,{mutate,onSaved}={}){
  const hosted=context.hosted;
  if(hosted.done||hosted.step.id!==expectedId||context.identity!==saveTransactionIdentity())return false;
  return commitSaveMutation(()=>{mutate?.();prologueV2State().line=prologueV2NextLine(hosted.rowId);},{requireReadable:true})
    ?(hosted.done=true,showCommittedSaveResult(onSaved||prologueV2HostedReturn),true)
    :(showUiNotice('進行を保存できませんでした。もう一度お試しください。','error'),false);
}
function prologueV2HostedReturn(){
  const hosted=prologuePart2Ui?.hosted;
  prologuePart2Ui=null;prologueV2Show();
  if(hosted?.done)prologueV2Reader.proceed(hosted.rowId);
}
function prologueV2HostedRender(root,context){
  const back='<button type="button" onclick="prologueV2HostedReturn()">物語へ戻る</button>';
  root.innerHTML=`<div class="prologue-part2-finish">${context.hosted.step.action==='linkPractice'?prologuePart2LinkPracticeMarkup(context.hosted.step.id):''}${back}</div>`;
}
let prologueV2ContractBusy=false;
async function prologueV2Contract(row){
  if(prologueV2ContractBusy)return;
  prologueV2ContractBusy=true;
  try{
    // 練習が済んでいる人は仲間がそろっているので、演出だけにする。
    if(prologueV2Practicing()){
      const ok=await prologueV2Commit(()=>{
        const s=prologueV2State();
        const starters=TUTORIAL_STARTER_CONTRACT_IDS.map(id=>tutorialOwnedStarterInstance(id)||addInstance(id,1,0,{tutorialContract:true}));
        let slime=tutorialElnaContractInstance();
        if(!s.grants.slime&&!slime)slime=addInstance('slime',1,0,{tutorialContract:true,tutorialRole:'contract_body'});
        if(!slime||starters.some(i=>!i))throw new Error('prologue_slime_contract');
        s.grants.slime=true;
        markTutorialStarterContractsGranted();markTutorialElnaContractGranted();
        setTutorialElnaGuestActive(false);
        save.party=[...new Set([...starters.map(i=>i.uid),slime.uid])].slice(0,3);
      });
      if(!ok)return;
      if(typeof updateParty==='function')updateParty();
      renderParty();
    }
    try{await playContractAnimation({monsterName:'スライム',stage:3});}catch(error){console.error('契約の演出を完了できませんでした。',error);}
    await prologueV2Advance(row.id);
  }finally{prologueV2ContractBusy=false;}
}

/* ---- 戦闘 ---- */
function prologueV2BattleInfo(row){
  const battle=PROLOGUE_V2_BATTLES[row.id];
  const foes=battle.waves.flatMap(w=>battle.mode==='invasion'?w.slice(0,1):w).map(f=>by(f.speciesId).name);
  const names=[...new Set(foes)].map(n=>{const c=foes.filter(x=>x===n).length;return c>1?`${n} ×${c}`:n;}).join('・');
  const guest=row.id==='e02-012'?'初級剣士エルナ':battle.guest?by(PROLOGUE_V2_GUESTS[battle.guest]).name:'';
  return `相手：${names}${guest?`\nいっしょに戦う：${guest}`:''}`;
}
function prologueV2BattleParty(battle,level){
  const own=getPartyInstances().filter(i=>i.guest!==true);
  const id=battle.guest&&PROLOGUE_V2_GUESTS[battle.guest];
  if(!id)return own.slice(0,3);
  return [...own.slice(0,2),{uid:'prologue_guest_'+battle.guest,id,sourceId:id,level,exp:0,locked:true,guest:true,equippedSkills:[]}];
}
function prologueV2StartBattle(row){
  if(prologueV2Practicing()&&PROLOGUE_V2_SEGMENTS[row.id])return prologueV2StartSegment(row);
  if(!getPartyInstances().some(i=>i.guest!==true)){showUiNotice('戦える仲間を編成してください。','warning');return false;}
  return prologueV2StartWave(row,0);
}
function prologueV2StartWave(row,wave){
  const battle=PROLOGUE_V2_BATTLES[row.id],enemies=battle.waves[wave],last=wave===battle.waves.length-1;
  const text=r=>({id:r.id,kind:r.t==='say'?'dialogue':'narration',speaker:r.name||'',text:r.text,stage:{left:'gnosis',right:'noclaid'}});
  const spec={id:`v2_${row.id}_${wave+1}`,v2:true,mapId:battle.map,mode:battle.mode||'single',enemies,contractAllowed:false,invasionRound:2,
    background:prologueV2RowBackground(row.id),note:battle.waves.length>1?`連戦 ${wave+1}／${battle.waves.length}`:'',
    interruptCards:battle.mode==='invasion'?prologueV2Episode(Number(row.id.slice(1,3))).lines.filter(r=>r.inb===row.id&&r.t!=='guides').map(text):[]};
  const party=prologueV2BattleParty(battle,Math.max(...enemies.map(e=>e.level)));
  const started=startProloguePart2Battle('v2_'+row.id.slice(1,3),spec,{
    party,
    onOutcome(kind,_request,finish){
      if(kind!=='victory'||!last)return finish();
      void prologueV2Commit(()=>{
        const s=prologueV2State();
        if(!s.won.includes(row.id))s.won.push(row.id);
        s.line=prologueV2NextLine(row.id);
      },finish);
    },
    onFinished(kind){
      const leave=()=>{
        closeProloguePart2Battle();
        if(kind==='victory'&&!last){if(!prologueV2StartWave(row,wave+1)){prologueV2Show();prologueV2Reader.showRow();}return;}
        prologueV2Show();
        if(kind==='victory')prologueV2Reader.proceed(row.id);
        else prologueV2Reader.showDefeat(row,kind==='retreat');
      };
      // 勝った戦闘は、ほかの物語と同じく結果を見せてから会話へ戻る（最後の戦闘は保存のあと）。
      if(kind==='victory'&&typeof showStoryVictory==='function'){
        if(typeof activeScreenId==='function'&&activeScreenId()!=='battle')show('battle');
        showStoryVictory({title:last?'戦闘に勝利！':`連戦 ${wave+1}／${battle.waves.length}を突破`},leave);
        return;
      }
      leave();
    },
    onInvasion(resume,cards){prologuePart2Raid={cards,index:0,resume};renderProloguePart2Raid();}
  });
  if(!started)showUiNotice('戦闘を始められませんでした。もう一度お試しください。','warning');
  return Boolean(started);
}
function prologueV2OpenParty(){show('partySet');prologueV2PartyVisit=true;renderPrologueV2PartyReturn();}
function renderPrologueV2PartyReturn(){
  const button=document.getElementById('prologueV2PartyReturn');if(button)button.hidden=!prologueV2PartyVisit;
}
function handlePrologueV2PartySaved(){if(!prologueV2PartyVisit)return false;prologueV2Show();return true;}

/* ---- 1話の終わり ---- */
function prologueV2Reward(n){
  const [exp=0,coins=0,old]=PROLOGUE_V2_REWARDS[n]||[];
  const entry=old&&prologuePart2EpisodeState(old);
  return entry?.rewardClaimed||old==='pb_08'&&save.prologuePart2.grants.travelStipend?{exp:0,coins:0}:{exp,coins};
}
function prologueV2Complete(n,finish,failed){
  const s=prologueV2State();
  if(s.ep!==n||s.done.includes(n))return finish(null);
  // 第6話の終わりで操作の練習が終わり、ふだんの機能が開く。
  if(n===6&&prologueV2Practicing()&&!(currentTutorialState().expeditionDispatched===true?commitTutorialPrologueCompletion():commitTutorialFullSkip()))return failed();
  const reward=prologueV2Reward(n),targets=getPartyInstances().filter(i=>i.guest!==true).slice(0,3).map(i=>i.uid);
  const saved=commitSaveMutation(()=>{
    const state=prologueV2State();
    prologuePart2AwardExp(targets,reward.exp);save.coins+=reward.coins;
    if(PROLOGUE_V2_REWARDS[n]?.[2]==='pb_08')save.prologuePart2.grants.travelStipend=true;
    state.done=[...new Set([...state.done,n])].sort((a,b)=>a-b);
    state.ep=Math.min(n+1,PROLOGUE_V2_LAST);state.line=null;state.ch={};
    if(n===PROLOGUE_V2_LAST){
      state.completed=true;
      save.prologuePart2.completed=true;save.prologuePart2.hubArrived=true;
      save.authority=normalizeAuthoritySave(save.authority,save);
    }
  },{requireReadable:true});
  if(!saved)return failed();
  globalThis.MonsterAnalytics?.storyProgress?.();
  for(const uid of targets){const ins=getInstance(uid);if(ins&&typeof checkEvolution==='function')checkEvolution(ins);}
  finish(reward);
}
/* 終幕のお礼。プレゼントBOXに1回だけ届く */
const PROLOGUE_V2_CLEAR_GIFT='story-prologue-clear';
function prologueV2GiftEntries(){
  if(save.prologueV2?.completed!==true||(save.giftClaimedIds||[]).includes(PROLOGUE_V2_CLEAR_GIFT))return [];
  return [{id:PROLOGUE_V2_CLEAR_GIFT,key:'story:'+PROLOGUE_V2_CLEAR_GIFT,source:'story',title:'序章クリア報酬',
    letter:'世界の狭間まで、よくたどり着いたな！　これは君が持っていてくれ。',createdAt:'2027-01-03T00:00:00+09:00',until:null,
    rewards:[{kind:'item',id:'doom_fragment',count:1}]}];
}

/* ---- 話一覧とホーム ---- */
function renderPrologueV2EpisodeCards(){
  const s=prologueV2State();let act='';
  return PROLOGUE_V2_DATA.episodes.map(e=>{
    const done=s.done.includes(e.n),active=!s.completed&&e.n===s.ep,state=done?'completed':active?'current':'locked';
    const head=e.act&&e.act!==act?`<h3 class="story-act-title">${prologuePart2Escape(act=e.act)}</h3>`:'';
    const action=done?`<button type="button" data-prologue-replay="${e.n}" onclick="openPrologueV2(${e.n},{replay:true})">読み返す ›</button>`
      :active?`<button type="button" onclick="openPrologueV2()">${s.line||prologueV2Bookmark()?'つづきから':'読む'} ›</button>`:'';
    return `${head}<article class="story-episode-card is-${state}" data-prologue-episode="${e.n}"><img src="${prologuePart2Escape(prologueV2Background(e))}" alt="" loading="lazy"><div class="story-episode-copy"><span>序章 ${prologuePart2Escape(e.label)}</span><h3>${done||active?prologuePart2Escape(e.title):'？？？'}</h3>${done||active?'':'<p>前の話を読み終えると開きます。</p>'}${action}</div><strong class="story-episode-status">${done?'完了':active?'NEXT':'LOCKED'}</strong></article>`;
  }).join('');
}
function renderPrologueV2StoryMode(){
  const continueCard=document.getElementById('storyContinueCard'),list=document.getElementById('storyEpisodeList');
  if(!continueCard||!list)return;
  const s=prologueV2State(),current=prologueV2Current(),progress=document.getElementById('storyChapterProgress');
  if(progress)progress.textContent=`${current&&s.done.length?'続き：'+current.label+' ・ ':''}${s.done.length}/${PROLOGUE_V2_LAST} 完了`;
  const chapter=document.getElementById('storyPrologueChapter');if(chapter)chapter.open=Boolean(current);
  continueCard.hidden=!current;
  continueCard.innerHTML=current?`<div><span>${s.done.length||s.line?'つづきから':'新しい序章'}</span><h2>${prologuePart2Escape(current.label)}　${prologuePart2Escape(current.title)}</h2></div><button type="button" onclick="continuePrologueStory()">${s.done.length||s.line?'再開する':'始める'} ›</button>`:'';
  list.innerHTML=renderPrologueV2EpisodeCards();
}
function renderPrologueV2HomeCard(){
  const el=name=>document.getElementById('homeAdventure'+name);
  const kicker=el('Kicker'),title=el('Title'),summary=el('Summary'),action=el('Action');
  if(!kicker||!title||!summary||!action)return;
  if(tutorialCurrentStepId()==='home_requests'){
    kicker.textContent='序章 第3話';title.textContent='救援依頼を報告';summary.textContent='エルナ救援の報酬を受け取る';action.textContent='依頼へ ›';return;
  }
  const s=prologueV2State(),episode=prologueV2Current();
  title.textContent='ストーリー';
  if(!episode){kicker.textContent='序章完了';summary.textContent='メイン・マップ・アニマ・サイド';action.textContent='読み返す ›';return;}
  kicker.textContent=`序章 ${episode.label}`;summary.textContent=episode.title;
  action.textContent=s.done.length||s.line?'物語を進める ›':'物語を始める ›';
}
addEventListener('pagehide',()=>{if(document.getElementById('prologueV2')?.classList.contains('active'))prologueV2Reader?.report(true);});
