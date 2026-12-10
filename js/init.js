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
    <p id="saveStorageUsage"></p>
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
      <button type="button" onclick="freeSaveStorage()">空き容量を増やす</button>
      <button type="button" id="resumeSoulContractReplacement" onclick="resumeSoulContractReplacement()" ${soulContractReplacementBlocked?'':'hidden'} disabled>現在の主セーブを基準として再開する</button>
      <button type="button" onclick="showSaveRecoveryReport()">修復・移行記録を見る</button>
      <button type="button" onclick="copySaveText('current')">現在の内容をコピー</button>
      <button type="button" onclick="copySaveText('corrupt')">破損内容をコピー</button>
    </div>
    <input id="saveImportInput" type="file" accept="application/json,.json" hidden onchange="importSaveData(this)">`;
  panel.addEventListener('toggle',()=>{if(panel.open){refreshBackupGenerationStatus();refreshSaveStorageUsage();}});
  resetButton.before(panel);
  refreshReplacementRecoveryStatus();
  refreshBackupGenerationStatus();
}
// A failure in an optional startup service is recorded (diagnostics) but must
// not stop the title, the save-hold banner or the prologue from starting.
function reportStartupError(label,error){
  console.error(`${label} failed during startup:`,error);
  try{
    if(typeof reportError==='function')reportError(error);
    else setTimeout(()=>{throw error;},0);
  }catch(_error){/* Reporting must never interrupt startup. */}
}
function runStartupStep(label,step){
  try{return step();}catch(error){reportStartupError(label,error);return undefined;}
}
initSaveManagementUi();
runStartupStep('MonsterProfiles.mount',()=>{if(typeof MonsterProfiles!=='undefined')MonsterProfiles.mount();});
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
  let firstInput=true;
  function activate(event){
    if(firstInput){
      firstInput=false;
      screen.setAttribute('aria-label','ゲームを開始');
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
  // bootstrap-guard.js leaves a working title alone.
  globalThis.__mbTitleReady=true;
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
  runStartupStep('title sound',()=>{if(typeof gameAudioPlay==='function')gameAudioPlay('start');});
  const screen=document.getElementById('titleScreen');
  if(screen) screen.classList.add('title-leaving');
  setTimeout(enterGameFromTitle,620);
}
// Shared by the title tap and bootstrap-guard.js. Each step runs even when an
// earlier one throws, so the save-hold banner and the prologue still appear.
// The flag lives on the function: bootstrap-guard.js may call this after an
// earlier line of this file threw, before any let/const below it ran.
function enterGameFromTitle(){
  if(enterGameFromTitle.entered)return;
  enterGameFromTitle.entered=true;titleStarted=true;
  document.body.classList.remove('title-mode');
  document.getElementById('titleScreen')?.remove();
  runStartupStep('home',()=>show('home'));
  // While saving is held, never start story flows that would expect to persist.
  if(runStartupStep('save hold',()=>typeof saveHoldActive==='function'&&saveHoldActive())){
    runStartupStep('save hold banner',renderSaveHoldBanner);return;
  }
  runStartupStep('skill110 notice',showSkill110MigrationNotice);
  if(runStartupStep('auto resume',()=>typeof autoResumeSavedRun==='function'&&autoResumeSavedRun()))return;
  // Runs in its own task, so a failure there cannot stop the steps above.
  if (typeof resumeTutorialIfNeeded === 'function') setTimeout(resumeTutorialIfNeeded,0);
}
try{ initTitleScreen(); }catch(err){
  console.error('initTitleScreen threw synchronously, forcing home:', err);
  enterGameFromTitle();
}
// Network services start after the game itself is ready. Each one is optional.
runStartupStep('MonsterAnalytics.start',()=>{if(typeof MonsterAnalytics!=='undefined')MonsterAnalytics.start();});
runStartupStep('MonsterFeedback.start',()=>{if(typeof MonsterFeedback!=='undefined')MonsterFeedback.start();});
runStartupStep('PersonalGifts.start',()=>{if(typeof PersonalGifts!=='undefined')PersonalGifts.start();});
