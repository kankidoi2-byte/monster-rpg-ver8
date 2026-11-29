import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  const [ready]=await once(server.stdout,'data');
  const origin='http://'+String(ready).trim().split(' ').at(-1);
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
  for(const [width,height] of [[360,640],[412,915]]){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await context.newPage(),cdp=await context.newCDPSession(page);
    await page.goto(origin+'/?legacy=1');await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state:'detached'});
    await page.evaluate(()=>{
      clearTutorialUi();completeTutorial();
      for(const key of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[key]=true;
      save.coins=15000;ensureContractorState().pendingRankUps=[];clearTimeout(contractorRankUpTimer);
      if(!saveGame())throw Error('fixture save');
      show('gachaHub');
      window.rateOpens=0;
      const open=gachaOpenModal;
      gachaOpenModal=el=>{if(el.id==='gachaRatesSheet')window.rateOpens++;return open(el);};
    });
    const point=async selector=>{
      const r=await page.locator(selector).boundingBox();assert(r,selector);
      return {x:r.x+r.width/2,y:r.y+r.height/2};
    };
    const gesture=async(p,dx=0)=>{
      const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
      await send('touchStart',[p]);if(dx)await send('touchMove',[{x:p.x+dx,y:p.y}]);await send('touchEnd',[]);
    };
    const snapshot=()=>page.evaluate(()=>[save.coins,save.instances.length,JSON.stringify(save.items),JSON.stringify(save.skillCards),localStorage.getItem(MonsterProfiles.key(SAVE_KEY))]);
    const rates=page.locator('.gacha-rates-link'),sheet=page.locator('#gachaRatesSheet');
    const banner=await point('#gachaBanner'),link=await point('.gacha-rates-link');
    const expected=[/★4・★5/,/最強4技/,/1回100コイン/],tabs=['character','skill','item'];
    let count=0;
    for(const direction of [-1,1])for(let tab=0;tab<3;tab++)for(const delay of [0,120,350,600]){
      const start=tabs[(tab+direction+3)%3];
      await page.evaluate(start=>openGachaTab(start),start);
      const initial=await snapshot();
      await gesture(banner,direction*80);
      if(delay)await page.waitForTimeout(delay);
      await gesture(link);
      assert(await sheet.isVisible(),JSON.stringify({width,direction,tab,delay}));
      assert.match(await page.locator('#gachaRatesBody').innerText(),expected[tab]);
      assert.equal(await page.evaluate(()=>rateOpens),++count);
      await sheet.locator('[data-modal-close]').tap();assert(await sheet.isHidden());
      await page.evaluate(start=>openGachaTab(start),start);
      await gesture(banner,direction*80);if(delay)await page.waitForTimeout(delay);
      assert.equal(await page.evaluate(()=>gachaTab),tabs[tab]);
      assert(await sheet.isHidden());assert(await page.locator('#gachaResultOverlay').isHidden());
      assert.deepEqual(await snapshot(),initial);
    }
    const initial=await snapshot();await gesture(link,32);assert(await sheet.isHidden());
    for(const button of ['1','10']){
      const selector='[data-gacha-draw="'+button+'"]';
      assert(await page.locator(selector).isEnabled());
      await gesture(await point(selector),32);
      assert(await page.locator('#gachaResultOverlay').isHidden());assert.deepEqual(await snapshot(),initial);
    }
    await rates.click();assert(await sheet.isVisible());await sheet.locator('[data-modal-close]').click();
    await rates.focus();await page.keyboard.press('Enter');assert(await sheet.isVisible());await sheet.locator('[data-modal-close]').click();
    assert.equal(await page.evaluate(()=>rateOpens),count+2);
    await page.evaluate(()=>{save.coins=0;if(!saveGame())throw Error('balance fixture');refreshGachaBanner();});
    const poor=await snapshot();for(const n of [1,10]){
      const selector='[data-gacha-draw="'+n+'"]';assert(await page.locator(selector).isDisabled());await gesture(await point(selector));
    }
    assert.deepEqual(await snapshot(),poor);await context.close();
    console.log('PASS',width,'px: 24/24 first taps, 24 swipe-only controls and purchase isolation');
  }
}finally{await browser?.close();server.kill();}
