import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

// Every context starts at loopback with its own deliberately seeded test save.
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try {
  const [ready]=await Promise.race([once(server.stdout,'data'),once(server,'exit').then(([code])=>{throw Error(`preview exited before startup (${code})`);})]);
  const port=Number(String(ready).match(/127\.0\.0\.1:(\d+)/)?.[1]);
  assert(port,'isolated preview started');
  const url=`http://127.0.0.1:${port}/?legacy=1`;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  for(const [width,height] of [[360,640],[390,844],[412,915],[1280,712]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:width<600,reducedMotion:'reduce',serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
    await page.goto(url);
    await page.evaluate(()=>{document.querySelector('#titleMonster').hidden=false;});
    const box=selector=>page.locator(selector).boundingBox();
    const logo=await box('.title-logo'), portrait=await box('.title-monster');
    assert(logo.y+logo.height<=portrait.y);
    assert(await page.locator('.title-instruction').isVisible());
    await page.tap('#titleScreen');
    assert.equal(await page.locator('#titleScreen').getAttribute('aria-label'),'ゲームを開始');
    await page.tap('#titleScreen');
    await page.waitForSelector('#titleScreen',{state:'detached'});
    await page.evaluate(()=>{
      clearTutorialUi();clearTimeout(contractorRankUpTimer);
      document.getElementById('contractorRankUpOverlay').classList.add('hidden');
      save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const k in save.progress.tutorial.guides)save.progress.tutorial.guides[k]=true;
      save.contractor.exp=CONTRACTOR_MAX_EXP;save.contractor.pendingRankUps=[];
      save.party=[];save.instances=[];
      for(let i=0;i<38;i++){
        const inst=addInstance(['aquaron','freigal','elna_beginner','grassbeat','slime'][i%5],5);
        if(i<2)save.party.push(inst.uid);
      }
      saveGame();show('home');selectHomeBanner(4);
    });
    await page.tap('[data-banner-id="faq"]:not([aria-hidden="true"])');
    assert.match(await page.innerText('#homeFaq[open]'),/G-BLESSとは？/);
    assert.match(await page.innerText('#homeFaq'),/コインが2倍、経験値が1\.5倍/);
    assert.equal(await page.evaluate(()=>contractorRankUpCanPresent()),false);
    await page.tap('#homeFaq button');
    await page.evaluate(()=>openGBless());
    assert(await page.isVisible('#gBlessDialog[open]'));
    assert.equal(await page.evaluate(()=>contractorRankUpCanPresent()),false);
    await page.evaluate(()=>closeGBless());
    for(const [screen,expected] of [['diagnosticsScreen','more'],['battleChoices','battle'],['expedition','battle'],['moreMenu','more'],['expedition','more'],['party','monsters']]){
      await page.evaluate(id=>show(id),screen);
      assert.equal(await page.locator('.app-bottom-nav .is-current').getAttribute('data-nav'),expected,screen);
    }
    assert.deepEqual(await page.evaluate(()=>[null,'d2'].map(id=>{
      worldMapSelectedDifficulty=id;worldMapDetailHTML(MAPS.find(m=>m.id==='grassland'));return worldMapSelectedDifficulty;
    })),['d1','d2']);
    const sort=await box('#rosterControls select');
    const pills=await page.locator('#rosterControls button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().right));
    assert.equal(pills.length,7);assert(Math.max(...pills)<sort.x);
    await page.evaluate(()=>{show('partySet');scrollTo(0,document.body.scrollHeight);});
    const list=await box('#partySelectList'),nav=await box('.app-battle-nav');
    assert(list.x>=0&&list.width<=480&&Math.abs(list.x*2+list.width-width)<2);
    assert(list.y+list.height<=nav.y);
    await page.evaluate(()=>{
      show('home');save=initSave();clearTutorialUi();save.contractor.exp=CONTRACTOR_MAX_EXP;
      save.contractor.pendingRankUps=[];startTutorialRescueBattle();openBattleSwitchPicker();
    });
    assert.match(await page.innerText('#renewalHeader'),/エルナ：ゲスト（共闘中）/);
    assert.equal(await page.innerText('.br-switch-card .br-guest'),'ゲスト（共闘中）');
    await page.evaluate(()=>{cancelBattleSwitchPicker();toggleKokoroLinkPanel();});
    assert.equal(await page.locator('#kokoroLinkPanel [data-battle-panel-back]').count(),0);
    const close=page.locator('.kokoro-link-panel-head button');
    assert.equal(await close.evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
    await page.evaluate(()=>{toggleKokoroLinkPanel();clearTutorialUi();});
    for(const selector of ['#singleEnemyBox','#singleEnemyBox .br-info','#eVis']){
      await page.evaluate(()=>{
        clearTutorialUi();startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:'battle_target',persist:false});
        tutorialPresentation.writer?.finish();
      });
      await page.tap(selector);
      await page.waitForFunction(()=>tutorialCurrentStepId()==='battle_attack_open');
      assert.equal(await page.locator('dialog[open]').count(),0);
    }
    assert.equal(await page.innerText('.br-wave'),'Wave 1/2');
    await page.evaluate(()=>{clearTutorialUi();continueTutorialRescueWave();});
    await page.waitForFunction(()=>document.querySelector('.br-wave')?.textContent==='Wave 2/2');
    const hp=await box('#pHpText'),hud=await box('#singlePlayerBox');
    assert(hp.x+hp.width<=hud.x+hud.width);
    await page.evaluate(()=>{tutorialBattleSession.active=false;enemy=structuredClone(by('grassbeat'));setupBattle();});
    assert.equal(await page.locator('#singleEnemyBox .br-info').getAttribute('aria-label'),'グラスビートの詳細');
    assert.equal(await page.locator('.br-wave,.br-guest:visible').count(),0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>showBattleOutcome({kind:'victory',title:'勝利！',coins:100,exp:12}));
    assert.equal(await page.locator('#battleOutcome').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(11, 21, 38)');
    assert.equal(await page.locator('#battleOutcome').evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.deepEqual(errors,[]);
    console.log('PASS device UI',width,height);
    await page.close();
  }
}finally{await browser?.close();server.kill();}
