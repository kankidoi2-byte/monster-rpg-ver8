/* ===== 初期化 ===== */
function initSaveManagementUi(){
  const resetButton=document.querySelector('#moreMenu .ui-danger-button');
  if(!resetButton||document.querySelector('#moreMenu .save-management'))return;
  const panel=document.createElement('details');
  panel.className='save-management';
  panel.innerHTML=`<summary>セーブ管理</summary>
    <p>機種変更や破損に備えて、セーブデータを端末へ保存できます。</p>
    <p id="replacementRecoveryStatus">${replacementRecoveryStatusText()}</p>
    <p id="backupGenerationStatus"></p>
    <div class="save-management-actions">
      <button type="button" onclick="exportSaveData()">セーブを書き出す</button>
      <button type="button" onclick="openSaveImport()">セーブを読み込む</button>
      <button type="button" onclick="restoreLastKnownGood()">直前のバックアップへ戻す</button>
      <button type="button" id="undoSaveReplacement" onclick="undoSaveReplacement()" hidden></button>
      <button type="button" id="exportPreviousReplacement" onclick="exportReplacementRecovery('before',true)" hidden>1世代前の置換前のセーブを書き出す</button>
      <button type="button" onclick="exportReplacementRecovery()">読込・復旧の記録全体を書き出す</button>
      <button type="button" onclick="exportReplacementRecovery('before')">置換前のセーブを書き出す</button>
      <button type="button" onclick="exportReplacementRecovery('after')">置換後候補のセーブを書き出す</button>
      <button type="button" onclick="exportReplacementRecovery('backupBefore')">元のバックアップを書き出す</button>
      <button type="button" onclick="acknowledgeReplacementRecovery()">書き出した復旧記録を確認済みにする</button>
      <button type="button" id="resumeSoulContractReplacement" onclick="resumeSoulContractReplacement()" ${soulContractReplacementBlocked?'':'hidden'} disabled>現在の主セーブを基準として再開する</button>
      <button type="button" onclick="showSaveRecoveryReport()">修復・移行記録を見る</button>
      <button type="button" onclick="copySaveText('current')">現在の内容をコピー</button>
      <button type="button" onclick="copySaveText('corrupt')">破損内容をコピー</button>
    </div>
    <input id="saveImportInput" type="file" accept="application/json,.json" hidden onchange="importSaveData(this)">`;
  panel.addEventListener('toggle',()=>{if(panel.open)refreshBackupGenerationStatus();});
  resetButton.before(panel);
  refreshReplacementRecoveryStatus();
  refreshBackupGenerationStatus();
}
initSaveManagementUi();
if(typeof MonsterProfiles!=='undefined')MonsterProfiles.mount();
if(typeof MonsterAnalytics!=='undefined')MonsterAnalytics.start();
if(typeof MonsterFeedback!=='undefined')MonsterFeedback.start();
if(typeof PersonalGifts!=='undefined')PersonalGifts.start();
// Backfill only actual loaded individuals, before legacy starter reconstruction
// can create individuals from encyclopedia history alone.
const evolutionNativeMigrationInstances = [...(save.instances || [])];
initStarters();
migrateSkillSystem(evolutionNativeMigrationInstances);
saveStartupState();
renderSaveHoldBanner();
renderParty();

function initTitleScreen(){
  const screen=document.getElementById('titleScreen');
  if(!screen)return;
  const guide=screen.querySelector('.title-instruction');
  let firstInput=true;
  function activate(event){
    if(firstInput){
      firstInput=false;
      screen.setAttribute('aria-label','ゲームを開始');
      if(guide)guide.textContent='もう一度タップして開始';
      if(event.isTrusted && typeof GameAudio!=='undefined')GameAudio.unlock();
      return;
    }
    startFromTitle();
  }
  screen.addEventListener('click',activate);
  screen.addEventListener('keydown',event=>{
    if(event.key!=='Enter' && event.key!==' ')return;
    event.preventDefault();
    if(!event.repeat)activate(event);
  });
  // Advertise both gestures only once input handlers are ready on this page.
  if(guide)guide.textContent='タップして音を再生・もう一度で開始';
  screen.setAttribute('aria-label','タイトル曲を再生。もう一度押すとゲームを開始');
  screen.removeAttribute('aria-disabled');
}
function showSkill110MigrationNotice(){
  if(!save.skill110Migration?.noticePending)return;
  const message='技体系を110種類に更新しました。所持カードを引き継ぎ、属性・装備コストに合わせて技装備を調整しました。技図鑑と装備画面をご確認ください。';
  if(typeof showUiNotice!=='function')return;
  showUiNotice(message,'info');
  save.skill110Migration.noticePending=false;
  if(!saveGame())save.skill110Migration.noticePending=true;
}
function startFromTitle(){
  if(titleStarted) return;
  titleStarted=true;
  if(typeof gameAudioPlay==='function')gameAudioPlay('start');
  const screen=document.getElementById('titleScreen');
  if(screen) screen.classList.add('title-leaving');
  setTimeout(()=>{
    document.body.classList.remove('title-mode');
    if(screen) screen.remove();
    show('home');
    // While saving is held, never start story flows that would expect to persist.
    if(typeof saveHoldActive==='function'&&saveHoldActive()){renderSaveHoldBanner();return;}
    showSkill110MigrationNotice();
    if(typeof autoResumeSavedRun==='function'&&autoResumeSavedRun())return;
    if (typeof resumeTutorialIfNeeded === 'function') setTimeout(resumeTutorialIfNeeded,0);
  },620);
}
try{ initTitleScreen(); }catch(err){
  console.error('initTitleScreen threw synchronously, forcing home:', err);
  document.body.classList.remove('title-mode');
  const screen=document.getElementById('titleScreen');
  if(screen) screen.remove();
  if (typeof show === 'function') show('home');
  if (typeof resumeTutorialIfNeeded === 'function') setTimeout(resumeTutorialIfNeeded,0);
}
