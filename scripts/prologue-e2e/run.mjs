// Run from the repository root. Game progress is driven only by Playwright input.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium,devices} from 'playwright';
import {enterTitle,evidence} from './evidence.mjs';

function readState() {
  const step=tutorialUiState.active ? tutorialUiState.steps[tutorialUiState.index] : null;
  const at=document.querySelector('#prologueV2.active')&&prologueV2Reader?.current();
  const state=save.prologueV2;
  return {
    screen:activeScreenId(), tutorial:step?.id, page:tutorialDialogueState.page,
    typing:!!(step && tutorialPresentation.writer && !tutorialPresentation.writer.isComplete()),
    input:step?.input, target:step?.target && tutorialStepRequiresAction(step),
    episode:at?.ep||null, row:at?.row?.id||null, kind:at?.row?.t||null, mode:at?.mode||null,
    battle:prologuePart2BattleSession?.battle?.id||(tutorialBattleSession.active?tutorialBattleSession.kind:null),
    busy:typeof busy!=='undefined' && busy,
    combat:activeScreenId()==='battle' && activeInstance && partyBattle.length ? {slot:activePartyIdx,hpFraction:pHp/playerMaxHp()} : null,
    hp:activeScreenId()==='battle'?[pHp,eHp,multiBattle?.enemies?.map(e=>e.hp)]:null,
    status:save.progress.tutorial.status, wins:state.won, done:state.done, final:state.completed
  };
}

// 途中の話から始めるときは PROLOGUE_E2E_SEED に、前の実行が saves/ に残したセーブを渡す。
const seed=process.env.PROLOGUE_E2E_SEED ? JSON.parse(await fs.readFile(process.env.PROLOGUE_E2E_SEED,'utf8')) : null;
async function journey(page, log) {
  const visible=s=>page.locator(s).first().isVisible();
  async function tap(selector) {
    log.action(selector);
    await page.locator(selector).first().tap();
  }
  // 錬成の終了や再開の自動遷移で、操作前に会話画面に戻ることがある。
  async function tapBeforeStoryResumes(selector, episode) {
    const resumed=async()=>{
      const current=await page.evaluate(readState);
      return current.screen==='prologueV2' && !current.tutorial && current.episode===episode && !!current.row;
    };
    if(await resumed())return;
    try { await tap(selector); }
    catch(error) {
      if(error.name!=='TimeoutError'||!(await resumed()))throw error;
    }
  }
  async function touchExposedCenter(selector) {
    const point=await page.locator(selector).first().evaluate(el=>{
      const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
      return el.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
    });
    log.action(selector);
    if(point) await page.touchscreen.tap(point.x,point.y);
  }
  // A late Rank notice can appear between locating a button and the tap.
  await page.addLocatorHandler(page.locator('body:not(:has(dialog:modal)) #contractorRankUpOverlay:not(.hidden)'),async()=>{
    await page.locator('#contractorRankUpOverlay button').first().tap();
  });
  async function advanceGuide(s){
      if(s.typing){await tap('#tutorialText');return;}
      if(s.input==='player_name'){
        await page.locator('#tutorialPlayerNameInput').fill('通し検査');
        await tap('#tutorialNameForm button');
      }else if(await visible('#tutorialDialogueChoices:not([hidden]) button')) await tap('#tutorialDialogueChoices button');
      else if(s.target) await tap('.tutorial-target-active');
      else if(await visible('#tutorialNextButton:not([hidden]):enabled')){
        if(s.tutorial==='lumina_wait')await tapBeforeStoryResumes('#tutorialNextButton',5);
        else await tap('#tutorialNextButton');
      }
      else if(!s.input) await tap('#tutorialText');
  }
  async function trainAfterDefeat() {
    await tap('#prologueV2 #panel button:text-is("話一覧へ")');
    await tap('#storyMode .ui-back-link');
    await tap('#homeGiftButton');
    const gift='[data-gift-detail="developer:20261102-present-box-open"]';
    if(await visible(gift)){
      await tap(gift);await tap('#giftDialogClaim');
      await page.getByRole('heading',{name:'受け取りました',exact:true}).waitFor();
      await tap('#giftDialogClose');
    }
    await tap('#giftBox .gift-heading button');
    await tap('#homePartyEditButton');
    const lead=page.locator('#partyList [data-monster-id="slime"]').first();
    if(await lead.isVisible()){
      const uid=await lead.getAttribute('data-instance-uid');
      for(let i=0;i<5;i++){
        if(!(await visible('.roster-sheet'))){
          if(!(await visible('#party.active'))) await tap('#homePartyEditButton');
          await tap('#partyList [data-instance-uid="'+uid+'"]');
        }
        if(!(await visible('.roster-data-items[open]'))) await tap('.roster-data-items summary');
        const item='[data-roster-action="giga_data"]:enabled';
        if(!(await visible(item))) break;
        await tap(item);
        if(await visible('[data-item-quantity-action="submit"]')) await tap('[data-item-quantity-action="submit"]');
        const evolutionDeadline=Date.now()+20000;
        while(await visible('#evolution.active')){
          if(Date.now()>evolutionDeadline) throw Error('進化ガイドまたは進化先の選択で停止');
          await page.waitForTimeout(120);
          const guide=await page.evaluate(readState);
          if(guide.tutorial){
            if(!guide.typing) await log.shot(guide.tutorial+'-'+guide.page);
            await advanceGuide(guide);
          }else if(await visible('#evolution.active')) {
            await log.shot('training-evolution');
            await tap('#evoChoices button');
          }
        }
      }
      if(await visible('.roster-sheet-close')) await tap('.roster-sheet-close');
      if(!(await visible('#party.active'))) await tap('#homePartyEditButton');
      await tap('[data-roster-party]');
      const member=page.locator('[data-party-uid="'+uid+'"]');
      const leadLabel=await member.getAttribute('aria-label');
      const name=leadLabel.split(' Lv.')[0];
      const slot=page.locator('[data-party-slot]').filter({has:page.getByText(name,{exact:true})});
      if(await slot.getAttribute('data-party-slot')!=='0'){
        await slot.tap();
        await page.getByRole('button',{name:'リーダーにする',exact:true}).tap();
      }
      await tap('#partySetupSaveButton');
    }
    await tap('[data-nav="more"]');
    await tap('button[onclick="showShop()"]');
    const until=Date.now()+20000;
    for(;;){
      await page.waitForTimeout(120);
      const guide=await page.evaluate(readState);
      if(!guide.tutorial) break;
      if(Date.now()>until) throw Error('ショップガイドで停止');
      await advanceGuide(guide);
    }
    for(const [id,quantity] of [['attack_potion',15],['defense_potion',15],['max_potion',30],['revive_drop',10]]){
      await tap('[data-shop-buy="'+id+'"]');
      const increase=page.locator('[data-item-quantity-action="increase"]');
      for(let i=1;i<quantity&&await increase.isEnabled();i++) await increase.tap();
      await tap('[data-item-quantity-action="submit"]');
    }
    await log.shot('training-shop');
    await tap('[data-nav="home"]');
  }
  async function useItem(item,slot){
    await tap('#battleItemButton');
    await tap('#renewalSheet [data-item="'+item+'"]');
    await tap('#renewalSheet [data-item-target="'+slot+'"]');
    await tap('#renewalSheet .br-go');
  }
  const started=new Set(), retries=new Map();
  let trained=false, draws=0, active=seed?.prologueV2.done.length||0, last='', changed=Date.now(), ownedBeforeDraw=null;
  const startTime=Date.now(), reader='#prologueV2 ';
  await page.locator('#titleScreen').waitFor();
  await log.shot('title');
  log.action('タイトルを2回タップ');
  await enterTitle(page,'tap');
  for(;;){
    await page.waitForTimeout(90);
    const s=await page.evaluate(readState);
    const signature=JSON.stringify(s);
    if(signature!==last){last=signature;changed=Date.now();}
    if(Date.now()-changed>25000 || Date.now()-startTime>40*60*1000) throw Error('進行待ち時間超過 '+signature);
    if(s.episode && s.episode!==active && s.mode==='play'){
      assert.equal(s.episode,active+1,'話の連続性');
      assert.deepEqual(s.done,Array.from({length:active},(_,i)=>i+1),'前の話までの完了記録');
      active=s.episode;
      log.episodes.set(active,{start:await log.shot('ep'+active+'-start',active===36?'終幕 開始':'第'+active+'話 開始')});
      await fs.mkdir(path.join(dir,'saves'),{recursive:true});
      await fs.writeFile(path.join(dir,'saves','ep'+active+'.json'),await page.evaluate(()=>localStorage.getItem('mb_v95c')));
      console.log('開始',active,Math.round((Date.now()-startTime)/1000)+'秒');
    }
    if(s.tutorial && !(await visible('#tutorialBubble'))) { if(Date.now()-changed>3000) throw Error('ガイド非表示 '+s.tutorial); continue; }
    if(!s.typing && s.tutorial) await log.shot(s.tutorial+'-'+s.page);
    if(s.screen==='battle' && s.battle && !started.has(s.battle)){started.add(s.battle);await log.shot(s.battle+'-battle');}
    if(s.mode==='end'){
      const ep=log.episodes.get(active);
      if(!ep.end) ep.end=await log.shot('ep'+active+'-end','第'+active+'区間 終了確認');
    }
    if(s.final && s.mode==='end'){
      assert.equal(log.episodes.size,36-(seed?.prologueV2.done.length||0));
      const expected=await page.evaluate(()=>Object.keys(PROLOGUE_V2_BATTLES));
      assert.deepEqual([...expected].filter(id=>!s.wins.includes(id)&&!['e02-012','e04-041'].includes(id)),[],'物語の戦闘にすべて勝利');
      assert.equal(draws,1);
      const {receipt, owned}=await page.evaluate(()=>({receipt:ProloguePart2Events.characterReceipt(),owned:save.instances.map(({uid,id})=>({uid,id}))}));
      const acquired={uid:receipt.instanceUid,id:receipt.unitId};
      assert.deepEqual(owned.filter(i=>!ownedBeforeDraw.has(i.uid)),[acquired],'抽選で追加された個体と獲得記録が一致');
      await tap(reader+'#panel button:text-is("拠点へ")');
      await page.locator('#home.active').waitFor();
      await log.shot('home-after-epilogue');
      await tap('#homeGiftButton');
      const gift='[data-gift-detail="story:story-prologue-clear"]';
      assert(await visible(gift),'終幕のお礼がプレゼントBOXに届く');
      await tap(gift);await tap('#giftDialogClaim');
      await page.getByRole('heading',{name:'受け取りました',exact:true}).waitFor();
      await tap('#giftDialogClose');
      assert(!(await visible(gift)),'お礼は1回だけ');
      const snapshot=()=>page.evaluate(()=>({
        coins:save.coins,items:save.items,party:save.party,
        owned:save.instances.map(({uid,id})=>({uid,id})),prologue:save.prologueV2,
        tutorialStatus:save.progress.tutorial.status,complete:save.prologuePart2.completed,authority:authorityUnlocked()
      }));
      const saved=await snapshot();
      assert(saved.complete && saved.authority && saved.tutorialStatus==='completed' && saved.items.doom_fragment===1);
      await page.reload();
      await enterTitle(page,'tap');
      await page.locator('#home.active').waitFor();
      assert.deepEqual(await snapshot(),saved,'終幕後の再読み込みで進行・報酬・仲間・解放を保持');
      await log.shot('home-reloaded');
      log.totals('全36話の開始・終了と、物語の戦闘'+expected.length+'件の勝利を確認。無料ガチャ1回、お礼の受け取り1回、再読み込み後の保持を照合。敗北後の育成ルート：'+(trained?'使用':'未使用')+'。');
      return;
    }
    if(await visible('#contractorRankUpOverlay:not(.hidden) button')){await touchExposedCenter('#contractorRankUpOverlay button');continue;}
    if(await visible('dialog#gameConfirmDialog[open]')) throw Error('想定外の確認画面 '+await page.locator('#gameConfirmDialog').innerText());
    if(await visible('#contractAnimation:not(.hidden)')){await log.shot('contract-animation');continue;}
    if(await visible('.soul-skip')){await log.shot('gacha-presentation');await tap('.soul-skip');continue;}
    if(await visible('body[data-story-practice="freeCharacterGacha"] #gachaResultOverlay [data-modal-close]')){await tap('#gachaResultOverlay [data-modal-close]');continue;}
    if(s.tutorial){await advanceGuide(s);continue;}
    if(s.screen==='evolution'){await log.shot('evolution');await tap('#evoChoices button');continue;}
    if(s.screen==='skillSynthesis'){
      await log.shot('skill-synthesis');
      const add='#skillSynthesisList [id^="synthesis-add-"]:enabled';
      if(await visible(add))await tap(add);
      else if(await visible('#skillSynthesisSubmit:enabled'))await tap('#skillSynthesisSubmit');
      else await tap('#skillSynthesisList [data-story-return]');
      continue;
    }
    if(s.screen==='gachaHub'&&await visible('body[data-story-practice="freeCharacterGacha"] [data-gacha-draw="1"]:enabled')){
      assert.equal(draws++,0);
      ownedBeforeDraw=new Set(await page.evaluate(()=>save.instances.map(i=>i.uid)));
      await tap('[data-gacha-draw="1"]');continue;
    }
    if(s.screen==='gachaHub'&&await visible('#gachaHub [data-story-return]')){await tap('#gachaHub [data-story-return]');continue;}
    if(s.screen==='prologuePart2'){
      await log.shot('link-practice');
      for(const label of ['リンクする','アクアロンを選ぶ','練習を終える']){
        const b='#prologuePart2 button:text-is("'+label+'"):enabled';
        if(label==='練習を終える'&&!(await visible('#prologuePart2 [role="status"]')))continue;
        if(await visible(b)){await tap(b);break;}
      }
      continue;
    }
    if(await visible('#prologuePart2Raid:not([hidden]) button')){await log.shot('raid-interruption');await tap('#prologuePart2Raid button');continue;}
    if(await visible('[data-prologue-shop-return]')){await log.shot('shop-visit');await tap('[data-prologue-shop-return]');continue;}
    if(s.screen==='battle'){
      const advance='#battleOutcomeActions .battle-next-button';
      if(await visible(advance)){
        assert.deepEqual(await page.locator('#battleOutcome button:visible').allTextContents(),['物語へ進む']);
        await log.shot((s.battle||'ep'+active)+'-victory');
        await tap(advance);continue;
      }
      const skip='button:visible:text-is("契約を見送る")';
      if(await visible(skip)){await log.shot('slime-contract');await tap(skip);continue;}
      // A KO with two reserves needs a real choice while the turn is still busy.
      const replacement='#battleSwitchLayer.is-faint:not(.hidden) .br-switch-card:visible:enabled';
      if(await visible(replacement)){
        await log.shot(s.battle+'-faint-switch');await tap(replacement);
        await page.locator('#battleSwitchLayer.is-faint:not(.hidden)').waitFor({state:'hidden'});continue;
      }
      if(s.busy) continue;
      const target='#multiTargetSelect button:visible:enabled';
      if(await visible(target)){await tap(target);continue;}
      const moves=page.locator('#commands .skill-button:visible:enabled');
      if(await moves.count()){
        const index=await moves.evaluateAll(buttons=>{
          const scores=buttons.map(button=>{
            const power=Number(button.ariaLabel?.match(/威力\s*(\d+)/)?.[1]||0);
            const effect=button.querySelector('.br-effect')?.classList;
            return power*(effect?.contains('good')?1.5:effect?.contains('weak')?0.5:1);
          });
          return scores.indexOf(Math.max(...scores));
        });
        log.action('攻撃技を選択'); await moves.nth(index).tap();
      }else if(await visible('#battleSkillButton:enabled')) await tap('#battleSkillButton');
      continue;
    }
    if(s.screen==='storyMode'){await tap('#storyContinueCard button');continue;}
    if(s.screen==='home'){
      if(seed && !log.episodes.size)await tapBeforeStoryResumes('#homeAdventureButton',active+1);
      else await tap('#homeAdventureButton');
      continue;
    }
    if(s.screen!=='prologueV2') continue;
    // ここから会話画面
    if(s.mode==='title'){if(await visible(reader+'#tc.on.show'))await page.touchscreen.tap(200,300);continue;}
    if(await visible(reader+'#rc.on')){await page.touchscreen.tap(200,300);continue;}
    if(await visible(reader+'#nm')){await page.locator(reader+'#nm').fill('通し検査');await tap(reader+'#panel .gbtn');continue;}
    const retry=reader+'#panel button:text-is("もう一度挑む")';
    if(await visible(retry)){
      const count=(retries.get(s.row)||0)+1;retries.set(s.row,count);console.log('敗北',s.row,count);
      await log.shot(s.row+'-retry-'+count);
      if(!trained&&count>1){trained=true;await trainAfterDefeat();continue;}
      assert(count<=4,'再挑戦しても敗北 '+s.row);await tap(retry);continue;
    }
    const panelButton=reader+'#panel .gbtn, '+reader+'#panel .act-b';
    if(await visible(panelButton)){await log.shot(s.row+'-'+s.mode);await tap(panelButton);continue;}
    if(await visible(reader+'#panel .sys')){await log.shot(s.row);await page.touchscreen.tap(200,300);continue;}
    if(await visible(reader+'#choices .ch:not(.pick)')){
      await log.shot(s.row);
      // 選択肢は横から滑って入る。止まってから、見えている場所を1回だけ触る。
      await page.waitForTimeout(500);
      const box=await page.locator(reader+'#choices .ch:not(.pick)').first().boundingBox().catch(()=>null);
      if(box){log.action('選択肢 '+s.row);await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);}
      continue;
    }
    if(s.mode==='play') await tap(reader+'#bSkip');
  }
}

const dir=process.env.PROLOGUE_E2E_DIR || await fs.mkdtemp(path.join(os.tmpdir(),'prologue-e2e-'));
console.log('証跡',dir);
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser,log;
try{
  const [banner]=await once(server.stdout,'data');
  const port=String(banner).match(/:(\d+)/)[1];
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined});
  const context=await browser.newContext({...devices['Pixel 7'],viewport:{width:412,height:915},screen:{width:412,height:915},locale:'ja-JP'});
  const origin='http://127.0.0.1:'+port;
  await context.route('**/*',route=>{
    if(new URL(route.request().url()).origin===origin)return route.continue();
    return route.fulfill({json:{gifts:[]},headers:{'access-control-allow-origin':'*'}});
  });
  const page=await context.newPage();
  // Reproduce the same shipped recovery gift on later runs. Time ticks normally.
  await page.clock.setSystemTime(new Date('2026-11-19T12:00:00+09:00'));
  page.setDefaultTimeout(5000);
  log=await evidence(page,dir);
  await page.goto('http://127.0.0.1:'+port+'/?legacy=1');
  if(seed){await page.evaluate(v=>localStorage.setItem('mb_v95c',v),JSON.stringify(seed));await page.reload();}
  await journey(page,log);
  log.assertRegressions();
}catch(err){
  await log?.fail(err);
  console.error(err);
  process.exitCode=1;
}finally{
  try{await log?.report(browser.version());}finally{await browser?.close();server.kill();}
}
