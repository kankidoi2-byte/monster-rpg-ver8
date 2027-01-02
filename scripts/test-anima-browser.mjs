import {enterTitle} from './prologue-e2e/evidence.mjs';
// Synthetic, disposable profiles only. Also accepts the local lab build URL.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';

const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  const port=String((await once(server.stdout,'data'))[0]).trim().split(':').at(-1);
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  for(const width of [360,390,412]){
    const page=await browser.newPage({viewport:{width,height:800},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
    await page.goto(`http://127.0.0.1:${port}/${process.env.TEST_LAB_DIST?'dist/':'?legacy=1'}`);
    await enterTitle(page,'tap');
    await page.evaluate(()=>{
      clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const k of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[k]=true;
      save.party=[addInstance('freigal',10).uid];addInstance('elna_beginner');addInstance('freigal');
      addInstance('character_vera_5');addInstance('aquaron');
      save.mapDex=['grassland'];save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);
      document.getElementById('contractorRankUpOverlay').classList.add('hidden');
      if(!saveGame())throw Error('fixture failed');
      show('home');show('dexHub');
    });
    const visibleText=()=>page.locator('.screen.active').innerText();
    const checkLayout=async root=>{
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert(await page.locator(root+' .anima-filters > *').evaluateAll(nodes=>nodes.length>=4&&nodes.every(n=>{
        const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.height>=44&&r.width>=44;
      })));
      assert.doesNotMatch(await visibleText(),/モンスター|キャラクター|entity:|element:/);
    };
    assert.equal(await page.locator('#dexHubGrid button').count(),4);
    await page.locator('#dexHubAnimaButton').tap();
    await checkLayout('#dex');
    assert.equal(await page.locator('#dexList button').count(),100);
    const select=(root,axis,value)=>page.locator(`${root} [data-axis="${axis}"]`).selectOption(value);
    await select('#dex','type','fire');await select('#dex','rarity','1');await select('#dex','tag','species:beast');
    assert.equal(await page.locator('#dexList button').count(),1);
    assert.equal(await page.locator('#dex [data-axis="type"]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(23, 28, 40)');
    await page.locator('#dexList button').tap();
    assert.match(await page.locator('#dexDetail').innerText(),/No\.051/);
    await page.locator('#dexDetail .dex-obtain-map').first().click();
    assert(await page.locator('#mapDex.active').isVisible());
    assert.match(await page.locator('#mapDexBackButton').innerText(),/アニマ図鑑へ戻る/);
    await page.locator('#mapDexBackButton').click();
    assert(await page.locator('#dex.active').isVisible());
    assert.equal(await page.locator('#dex [data-axis="type"]').inputValue(),'fire');
    assert.equal(await page.locator('#dexList button').count(),1);
    await page.locator('#dex [data-axis="uncaught"]').tap();
    assert.equal(await page.locator('#dexList button').count(),0);
    await page.locator('#animaFilters button').first().tap();
    assert.equal(await page.locator('#dexList button').count(),100);
    await page.evaluate(()=>{show('mapDex');showMapDexDetail('grassland');});
    await page.locator('.map-dex-enemies button').first().click();
    assert(await page.locator('#dex.active #dexDetail h2').isVisible());
    await page.evaluate(()=>{show('characterDex');showCharacterDexDetail('elna_beginner')});
    assert.match(await page.locator('#dexDetail').innerText(),/No\.001/);
    await page.locator('#dexDetail .skill-dex-open').first().click();
    await page.locator('#skillDexDetail details').last().locator('summary').click();
    await page.locator('#skillDexDetail .skill-dex-unit:visible').first().click();
    assert(await page.locator('#dex.active #dexDetail h2').isVisible());
    await page.evaluate(()=>show('party'));await checkLayout('#party');
    await page.locator('#rosterControls [aria-label="並び替え"]').selectOption('dex');
    assert.deepEqual(await page.locator('#partyList [data-monster-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.monsterId)),
      ['elna_beginner','character_vera_5','freigal','freigal','aquaron']);
    await select('#party','tag','species:beast');
    assert.equal(await page.locator('#party [data-axis="tag"]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(23, 28, 40)');
    await page.locator('#rosterControls button').last().tap();
    assert.equal(await page.locator('#partyList .roster-icon').count(),2);
    await page.evaluate(()=>show('partySet'));await checkLayout('#partySet');
    assert(await page.evaluate(()=>{
      const f=document.querySelector('#partyViewControls .anima-filters')?.getBoundingClientRect();
      const s=document.querySelector('#partyViewControls .roster-sort')?.getBoundingClientRect();
      return Boolean(f&&s&&f.right<=s.left+1&&s.right<=innerWidth+1);
    }),'partySet filters and sort do not overlap');
    await page.reload();await enterTitle(page,'tap');
    await page.evaluate(()=>{clearTutorialUi();show('party')});
    assert.equal(await page.locator('#partyList .roster-icon').count(),2);
    assert.equal(await page.locator('#party [data-axis=tag]').inputValue(),'species:beast');
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'hub, cross-links, compound filters, highlight, partySet, roster, save/reload');
    await page.close();
  }
}finally{await browser?.close();server.kill();}
