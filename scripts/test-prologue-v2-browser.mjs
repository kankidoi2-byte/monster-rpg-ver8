// 前の序章のセーブから新しい序章へ移ること、途中で離れて戻れること、読み返しが何も変えないことを画面で確かめる。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {enterTitle} from './prologue-e2e/evidence.mjs';
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
const port=String((await once(server.stdout,'data'))[0]).match(/:(\d+)/)[1],origin='http://127.0.0.1:'+port;
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
try{
  const open=async()=>{
    const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
    await page.goto(origin+'/?legacy=1');
    return {context,page,errors};
  };
  const at=page=>page.evaluate(()=>prologueV2Reader?.current()?.row?.id||null);
  const reach=(page,id)=>page.waitForFunction(id=>prologueV2Reader?.current()?.row?.id===id,id);
  const skip=page=>page.locator('#prologueV2 #bSkip').tap();

  async function openEpisodeList(page){
    // 旧セーブのランク通知が先に表示されたときは、実際のボタンで閉じる。
    await page.evaluate(()=>{commitSaveMutation(()=>{ensureContractorState().pendingRankUps=[];});openStoryMode();});
    const rank=page.locator('#contractorRankUpOverlay');
    if(await rank.isVisible()){
      await rank.getByRole('button',{name:'冒険を続ける',exact:true}).tap();
      await rank.waitFor({state:'hidden'});
    }
  }

  // 1. 前の序章を終えた人：開放と持ちものはそのまま、第1話から。受け取った報酬は重ならない
  {
    const {context,page,errors}=await open();
    const before=await page.evaluate(()=>{
      commitSaveMutation(()=>{
        setTutorialPlayerName('検査');save.progress.tutorial=tutorialSaveDefaults({legacy:true});currentTutorialState().playerName='検査';
        for(const id of TUTORIAL_GUIDE_IDS)save.progress.tutorial.guides[id]=true;
        for(const e of prologuePart2Episodes())Object.assign(prologuePart2WritableEpisode(e.id),{completed:true,rewardClaimed:true});
        save.prologuePart2.grants.travelStipend=true;save.prologuePart2.completed=true;
        prologuePart2WritableEpisode('pb_11').grants={skillSynthesis:{id:'x',resultId:'s110_061',count:1}};
        save.party=['freigal','aquaron','galdra'].map(id=>addInstance(id,40).uid);save.coins=1234;
        save.authority=normalizeAuthoritySave(save.authority,save);delete save.prologueV2;
      });
      return {coins:save.coins,owned:save.instances.length};
    });
    await page.reload();await enterTitle(page,'tap');await page.locator('#home.active').waitFor();
    assert.deepEqual(await page.evaluate(()=>({coins:save.coins,owned:save.instances.length,auth:authorityUnlocked(),drift:save.prologuePart2.completed,ep:save.prologueV2.ep,done:save.prologueV2.done,hold:saveHoldActive()})),
      {...before,auth:true,drift:true,ep:1,done:[],hold:false});
    assert.match(await page.locator('#homeAdventureButton').innerText(),/第1話/);
    await openEpisodeList(page);
    assert.equal(await page.locator('#storyEpisodeList article').count(),36);
    assert.equal(await page.locator('#storyEpisodeList article.is-locked').count(),35);
    await page.locator('#storyContinueCard button').tap();await reach(page,'e01-001');
    // 第7話と第8話を終えても、受け取り済みの報酬は増えない。新しい話の分は入る
    const rewards=await page.evaluate(()=>{const out=[];for(const n of [7,8,11,24]){commitSaveMutation(()=>{save.prologueV2.ep=n;});const c=save.coins;prologueV2Complete(n,r=>out.push([n,r.coins,save.coins-c]),()=>out.push('失敗'));}return out;});
    assert.deepEqual(rewards,[[7,0,0],[8,0,0],[11,50,50],[24,200,200]]);
    // 済んだ操作と合成は、説明だけで先へ進む
    for(const [id,next] of [['e03-003','e03-005'],['e12-047',null]]){
      await page.evaluate(id=>{prologueV2Reader.stop();commitSaveMutation(()=>{const s=prologueV2State();s.ep=Number(id.slice(1,3));s.done=s.done.filter(n=>n<s.ep);s.line=id;s.ch={};});openPrologueV2();},id);
      await reach(page,id);
      const coins=await page.evaluate(()=>[save.coins,save.instances.length,JSON.stringify(save.skillCards)]);
      await page.locator('#prologueV2 #panel .gbtn').tap();
      await page.waitForFunction(id=>prologueV2Reader.current()?.row?.id!==id,id);
      if(next)assert.equal(await at(page),next);
      assert.deepEqual(await page.evaluate(()=>[save.coins,save.instances.length,JSON.stringify(save.skillCards)]),coins);
    }
    assert.deepEqual(errors,[]);await context.close();
  }
  // 2. はじめての人：名前を入れ、途中で離れても同じ行へ戻る。隠れているあいだは進まない
  {
    const {context,page,errors}=await open();
    await enterTitle(page,'tap');await page.locator('#prologueV2.active').waitFor();
    await page.evaluate(()=>show('dexHub'));await page.waitForTimeout(5200);
    assert.equal(await at(page),null,'別の画面を見ているあいだは始まらない');
    await page.evaluate(()=>{clearTutorialUi();prologueV2Show();});await reach(page,'e01-001');
    for(let i=0;i<6&&!(await page.locator('#prologueV2 #nm').isVisible());i++){await skip(page);const ch=page.locator('#prologueV2 #choices .ch');if(await ch.first().isVisible())await ch.first().tap();await page.waitForTimeout(350);}
    await page.locator('#prologueV2 #nm').fill('<b>名</b>');await page.locator('#prologueV2 #panel .gbtn').tap();
    await page.waitForFunction(()=>prologueV2Reader.current().row.id!=='e01-017');
    assert.equal(await page.evaluate(()=>document.getElementById('prologueV2Host').shadowRoot.querySelectorAll('#box b,#ov b b').length),0,'名前はそのままの文字で出す');
    await page.touchscreen.tap(200,300);await page.waitForTimeout(200);await page.touchscreen.tap(200,300);await page.waitForTimeout(200);
    const line=await at(page);
    await page.reload();await enterTitle(page,'tap');await reach(page,line);
    await page.locator('#prologueV2 #bMenu').tap();await page.locator('#prologueV2 #mLeave').tap();await page.locator('#storyMode.active').waitFor();
    await page.locator('#storyContinueCard button').tap();await reach(page,line);
    // 操作の練習を飛ばす：仲間3体とスライムを受け取り、物語はその場から続く
    await page.evaluate(()=>{prologueV2Reader.stop();commitSaveMutation(()=>{const s=prologueV2State();s.done=[1,2];s.ep=3;s.line='e03-003';});openPrologueV2();});
    await page.locator('.tutorial-target-active').waitFor();
    await page.locator('#homePartyEditButton').tap();await page.waitForFunction(()=>tutorialCurrentStepId()==='party_save');
    await page.evaluate(()=>{pauseTutorial();prologueV2Show();});
    await page.evaluate(()=>{void openPrologueV2();});await page.locator('.tutorial-target-active').waitFor();
    await page.evaluate(()=>{pauseTutorial();prologueV2Segment=null;show('prologueV2');prologueV2Reader.refresh();});
    await page.evaluate(()=>{void prologueV2SkipPractice(ok=>{globalThis.skipped=ok;if(ok)prologueV2Reader.showRow();});});
    await page.locator('#gameConfirmDialog button',{hasText:'飛ばす'}).last().tap();
    await page.waitForFunction(()=>globalThis.skipped===true);
    assert.deepEqual(await page.evaluate(()=>[save.progress.tutorial.status,['freigal','aquaron','galdra','slime','elna_beginner'].map(id=>save.instances.filter(i=>i.id===id).length)]),['skipped',[1,1,1,1,0]]);
    await page.locator('#prologueV2 #panel .gbtn').tap();await reach(page,'e03-005');
    assert.deepEqual(errors,[]);await context.close();
  }
  // 3. 読み返しは、選んでも終えてもセーブを変えない
  {
    const {context,page,errors}=await open();
    await page.evaluate(()=>{commitSaveMutation(()=>{save.progress.tutorial=tutorialSaveDefaults({legacy:true});for(const id of TUTORIAL_GUIDE_IDS)save.progress.tutorial.guides[id]=true;const s=prologueV2State();s.done=Array.from({length:15},(_,i)=>i+1);s.ep=16;});});
    await page.reload();await enterTitle(page,'tap');await openEpisodeList(page);
    const before=await page.evaluate(()=>JSON.stringify(save));
    await page.locator('[data-prologue-replay="15"]').tap();await reach(page,'e15-001');
    for(let i=0;i<12;i++){
      const s=await page.evaluate(()=>({mode:prologueV2Reader.current().mode,log:document.getElementById('prologueV2Host').shadowRoot.querySelector('#msg').textContent}));
      if(s.mode==='end')break;
      const ch=page.locator('#prologueV2 #choices .ch');if(await ch.first().isVisible())await ch.first().tap();else await skip(page);
      await page.waitForTimeout(350);
    }
    assert.equal(await page.evaluate(()=>prologueV2Reader.current().mode),'end');
    assert.equal(await page.evaluate(()=>JSON.stringify(save)),before);
    await page.locator('#prologueV2 #panel .gbtn',{hasText:'話一覧へ'}).tap();await page.locator('#storyMode.active').waitFor();
    assert.deepEqual(errors,[]);await context.close();
  }
  console.log('PASS 序章：前のセーブの引き継ぎ、報酬の重なり防止、中断と再開、練習を飛ばす、読み返し');
}finally{await browser.close();server.kill();}
