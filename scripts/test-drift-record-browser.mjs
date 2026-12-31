import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium,devices} from 'playwright';

const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','4358'],{stdio:['ignore','pipe','inherit']});
const origin='http://127.0.0.1:4358';
const evidence=process.env.DRIFT_EVIDENCE;
// The isolated UI suite can exercise decoding and a real ended event before or
// independently of checking the full clip on a physical phone.
const fixture=process.env.DRIFT_TEST_VIDEO||'images/monsters/motion/galdra_v1_720_alpha.webm';
const real=process.env.DRIFT_REAL_VIDEO==='1';
const file='images/drift/drift_record_001_gnosis_galdra.mp4';
let browser;
try {
  await new Promise((ok,fail)=>{server.stdout.once('data',ok);server.once('error',fail);});
  browser=await chromium.launch();
  const context=await browser.newContext({...devices['Pixel 7'],viewport:{width:360,height:740},deviceScaleFactor:1,timezoneId:'Asia/Tokyo'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  let requests=0, failMedia=false;
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname!=='/'+file)return route.continue();
    requests++;
    if(failMedia)return route.abort();
    if(real)return route.continue();
    return route.fulfill({path:fixture,contentType:fixture.endsWith('.mp4')?'video/mp4':'video/webm'});
  });
  const shot=async name=>{
    if(evidence){fs.mkdirSync(evidence,{recursive:true});await page.screenshot({path:evidence+'/'+name+'.png'});}
  };
  const home=page.locator('#homeDriftButton'), sheet=page.locator('.drift-sheet'), watch=page.locator('.drift-watch');
  const finish=page.locator('.drift-finish'), claim=page.locator('.drift-card button');
  const state=()=>page.evaluate(()=>({used:save.driftRecord.used,coins:save.coins,items:{...save.items}}));
  async function boot(){
    await page.goto(origin+'/?legacy=1');
    const title=page.locator('#titleScreen');
    await title.tap();if(await title.count())await title.tap();
    await title.waitFor({state:'detached'});
  }
  await page.clock.setFixedTime(new Date('2026-12-02T03:59:59+09:00'));
  await boot();
  await page.evaluate(()=>{
    clearTutorialUi();
    save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    const companion=addInstance('freigal',12);
    save.party=[companion.uid];save.homeFavoriteId='freigal';
    clearTimeout(contractorRankUpTimer);save.contractor.pendingRankUps=[];
    document.getElementById('contractorRankUpOverlay').classList.add('hidden');
    if(!saveGame())throw Error('fixture save');show('home');
  });
  assert.equal(await home.count(),0,'tutorial completion alone must not unlock');
  await page.evaluate(()=>{
    const old=structuredClone(save);delete old.driftRecord;
    const loaded=parseAndPrepareSave(JSON.stringify(old));
    if(loaded.driftRecord.used!==0||loaded.driftRecord.day!=='2026-12-01'||loaded.party[0]!==old.party[0]||loaded.coins!==old.coins)throw Error('legacy save');
    for(const episode of prologuePart2Episodes())save.prologuePart2.episodes[episode.id]={completed:true};
    save.prologuePart2.completed=true;
    if(!saveGame())throw Error('unlock');show('home');
  });
  for(const size of [{width:740,height:360},{width:360,height:640},{width:360,height:740}]){
    await page.setViewportSize(size);
    assert(await home.evaluate(el=>{
      const buttons=[...el.parentElement.children,document.querySelector('#homeAdventureButton'),document.querySelector('.home-battle-button')];
      return el.previousElementSibling.id==='homeGiftButton'&&buttons.every(b=>{
        const r=b.getBoundingClientRect();
        return r.x>=0&&r.right<=innerWidth&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      });
    }),'home controls clickable at '+JSON.stringify(size));
  }
  await shot('01-home');
  await home.tap();await sheet.waitFor();await page.waitForTimeout(350);
  assert.equal(await sheet.locator('.drift-pip').allTextContents().then(s=>s.join('')),'1234★');
  assert.equal(requests,0,'no media traffic on home or sheet');
  await shot('02-sheet');
  await page.touchscreen.tap(5,10);await sheet.waitFor({state:'hidden'});
  await home.tap();const before=await state();
  failMedia=true;await watch.tap();await page.locator('#driftDialog').waitFor({state:'hidden'});
  assert.match(await page.locator('#uiNotice').innerText(),/今は記録が届いていない/);
  assert.deepEqual(await state(),before);
  failMedia=false;await home.tap();await watch.tap();
  const playing=()=>page.waitForFunction(()=>document.querySelector('#driftDialog video')?.currentTime>0.12);
  await playing();assert(await finish.isHidden());
  assert.equal(await page.evaluate(()=>GameAudio.debugState().desiredTrack),null);
  await shot('03-player');
  await page.goBack();await sheet.waitFor();assert.deepEqual(await state(),before);
  await watch.tap();await playing();
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await sheet.waitFor();assert.deepEqual(await state(),before);
  assert.equal(await page.evaluate(()=>GameAudio.debugState().desiredTrack),'home');
  await page.waitForFunction(()=>!history.state?.driftPlaying);
  // Verify every weighted interval and the fixed fifth pick independently of media duration.
  assert.deepEqual(await page.evaluate(()=>{
    const counts={};
    for(let i=0;i<100;i++){
      const id=DRIFT_RECORD_DATA.pick(0,()=>(i+.5)/100).id;
      counts[id]=(counts[id]||0)+1;
      if(DRIFT_RECORD_DATA.pick(4,()=>i/100).id!=='gold_contract_scroll')throw Error('fifth pick');
    }
    return counts;
  }),{coins:30,magic_crystal:20,potion:20,upper_potion:15,fine_magic_crystal:10,silver_contract_scroll:5});
  // Reproduce the audible autoplay denial a mobile browser can return.
  await page.evaluate(()=>{
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){
      if(this.closest('#driftDialog')&&!this.muted)return Promise.reject(new DOMException('user gesture required','NotAllowedError'));
      return play.call(this);
    };
  });
  const rolls=[0,.30,.50,.95,.99],ids=['coins','magic_crystal','potion','silver_contract_scroll','gold_contract_scroll'];
  for(let i=0;i<5;i++){
    if(i)await home.tap();
    await page.evaluate(roll=>{Math.random=()=>roll;},rolls[i]);
    if(i===1)await page.emulateMedia({reducedMotion:'reduce'});
    const prior=await state();
    await watch.tap();
    await finish.waitFor({timeout:60000});
    assert(await page.locator('#driftDialog video').evaluate(v=>v.ended&&v.muted),'full playback with muted fallback');
    await finish.tap();
    if(!i)assert(await page.locator('.drift-bottle').isVisible());
    await claim.waitFor();
    assert.deepEqual(await state(),prior,'card alone spends nothing');
    if(i===4){
      assert.match(await page.locator('.drift-card').innerText(),/特別な記録 5 \/ 5/);
      assert.equal(await page.locator('.drift-card').evaluate(el=>getComputedStyle(el).animationName),'none');
      await shot('04-reward');
    }
    if(!i){
      await page.evaluate(()=>{window.driftOriginalSave=saveGame;saveGame=()=>false;});
      await claim.tap();assert.deepEqual(await state(),prior);
      await page.evaluate(()=>{saveGame=window.driftOriginalSave;delete window.driftOriginalSave;});
    }
    await claim.tap();
    assert.equal((await state()).used,i+1);
    const after=await state();
    if(!i)assert.equal(after.coins-prior.coins,300);
    else assert.equal(after.items[ids[i]]-(prior.items[ids[i]]||0),[0,2,3,1,1][i]);
  }
  // Completing the prologue in this fixture can also queue a rank dialog on reload.
  const rank=page.locator('#contractorRankUpOverlay:not(.hidden)');
  await page.addLocatorHandler(rank,()=>rank.getByRole('button',{name:'冒険を続ける',exact:true}).tap());
  await boot();await home.waitFor();
  assert.equal((await state()).used,5);
  assert.equal(await home.getAttribute('data-spent'),'true');assert(await home.locator('b').isHidden());
  await home.tap();await page.waitForTimeout(350);assert.match(await sheet.innerText(),/また明日/);assert.equal(await watch.count(),0);
  await shot('05-spent');
  await sheet.locator('.drift-close').tap();
  await shot('06-spent-home');
  await home.tap();
  await page.clock.setFixedTime(new Date('2026-12-02T04:00:00+09:00'));
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  assert.match(await sheet.innerText(),/今日の残り 5/);
  assert.deepEqual(errors,[]);
  console.log('Drift record PASS: unlock, legacy save, portrait/landscape, lazy load, error, back, background, BGM, ended, atomic retry, 5 claims, reload, reduced motion, 04:00. Media: '+(real?'bundled MP4':fixture));
} finally {
  await browser?.close();
  server.kill();
}
