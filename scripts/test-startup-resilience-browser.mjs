import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

// A failing optional service (feedback/analytics/gifts), an old browser without
// crypto.randomUUID, or a broken init must not leave the player on the title,
// without the prologue or without the save-hold banner.
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
const throwingService=(name,message)=>`(()=>{let value;Object.defineProperty(window,${JSON.stringify(name)},{configurable:true,get(){return value;},
  set(v){value=v&&Object.assign(Object.create(Object.getPrototypeOf(v)),v,{start(){throw new Error(${JSON.stringify(message)});}});}});})();`;
try{
  const [banner]=await once(server.stdout,'data');
  const origin='http://127.0.0.1:'+String(banner).match(/:(\d+)/)[1];
  const url=origin+'/?legacy=1';
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const open=async(setup=()=>{})=>{
    const size={width:360,height:740};
    const context=await browser.newContext({viewport:size,screen:size,isMobile:true,hasTouch:true,locale:'ja-JP'});
    // Never reach the real records, feedback or gift servers.
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.fulfill({json:{gifts:[]}}));
    await setup(context);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const rank=page.locator('body:not(:has(dialog:modal)) #contractorRankUpOverlay:not(.hidden)');
    await page.addLocatorHandler(rank,()=>rank.getByRole('button',{name:'冒険を続ける',exact:true}).tap());
    return {context,page};
  };
  const passTitle=async page=>{const title=page.locator('#titleScreen');await title.tap();await title.tap();await title.waitFor({state:'detached'});};
  const prologueStarted=page=>page.waitForFunction(()=>document.getElementById('tutorialOverlay')?.getAttribute('aria-hidden')==='false');

  // 1. Feedback start throws for a new player: the prologue still starts and the error is recorded.
  {
    const {context,page}=await open(c=>c.addInitScript(throwingService('MonsterFeedback','feedback start boom')));
    await page.goto(url);
    assert.equal(await page.evaluate(()=>globalThis.__mbTitleReady),true);
    await passTitle(page);
    await prologueStarted(page);
    assert(await page.evaluate(()=>GameDiagnostics.getErrors().some(e=>/feedback start boom/.test(e.message))),'startup error is recorded in diagnostics');
    await context.close();
    console.log('PASS feedback start failure: title, prologue and diagnostics record');
  }

  // 2. Save hold at startup and analytics start throws: the hold banner is still shown.
  {
    const {context,page}=await open();
    await page.goto(url);await passTitle(page);
    const raw=await page.evaluate(()=>{saveGame();return localStorage.getItem('mb_v95c');});
    await page.evaluate(raw=>{localStorage.setItem('mb_v95c_lastKnownGood',raw);localStorage.setItem('mb_v95c','{broken');},raw);
    await context.addInitScript(throwingService('MonsterAnalytics','analytics start boom'));
    page.on('dialog',dialog=>dialog.dismiss());
    await page.reload();
    await page.locator('#saveHoldBanner').waitFor({state:'visible'});
    await passTitle(page);
    assert(await page.locator('#saveHoldBanner').isVisible(),'hold banner stays after the title');
    assert.equal(await page.evaluate(()=>document.getElementById('tutorialOverlay')?.getAttribute('aria-hidden')==='false'),false,'no story while saving is held');
    await context.close();
    console.log('PASS save hold with analytics start failure: banner before and after the title');
  }

  // 3. No crypto.randomUUID (older browsers): profiles are created and saving works.
  {
    const {context,page}=await open(c=>c.addInitScript(()=>{delete Crypto.prototype.randomUUID;}));
    await page.goto(url);
    const profiles=await page.evaluate(()=>({available:MonsterProfiles.available(),meta:JSON.parse(localStorage.getItem('mb_profiles_v1')||'null')}));
    assert.equal(profiles.available,true);
    assert.equal(profiles.meta?.profiles?.length,2);
    for(const p of profiles.meta.profiles)assert.match(p.id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    await passTitle(page);
    await prologueStarted(page);
    assert.equal(await page.evaluate(()=>saveGame()),true,'saving works without randomUUID');
    await context.close();
    console.log('PASS no randomUUID: two profiles, prologue and save');
  }

  // 4. Errors from other sites (extensions) or after the title is ready leave the title alone.
  {
    const {context,page}=await open();
    await page.goto(url);
    await page.evaluate(()=>{
      dispatchEvent(new ErrorEvent('error',{message:'extension',filename:'chrome-extension://abcdefgh/content.js'}));
      dispatchEvent(new ErrorEvent('error',{message:'late',filename:location.href}));
    });
    await page.waitForTimeout(800);
    assert.equal(await page.locator('#titleScreen').count(),1,'title stays until the player taps');
    await context.close();
    console.log('PASS guard ignores extension errors and errors after the title is ready');
  }

  // 5. init.js throws before the title is ready: the guard opens the game instead of a dead title.
  {
    const {context,page}=await open(async c=>{
      await c.route(/\/js\/init\.js(\?|$)/,async r=>{
        const response=await r.fetch();const body=await response.text();
        assert(body.includes('\ninitStarters();'));
        await r.fulfill({response,body:body.replace('\ninitStarters();','\nthrow new Error("init boom");\ninitStarters();')});
      });
    });
    await page.goto(url);
    await page.locator('#titleScreen').waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>document.body.classList.contains('title-mode')),false);
    assert.equal(await page.evaluate(()=>document.querySelector('.screen.active')?.id),'home','home is shown');
    await context.close();
    console.log('PASS guard enters the game when init.js stops before the title is ready');
  }
}finally{
  await browser?.close();
  server.kill();
}
