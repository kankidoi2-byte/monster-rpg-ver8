import assert from 'node:assert/strict';

// Run against the same development server as the skill dex smoke tests.
export async function testMobileSynthesis(browser,origin,out){
  for(const [width,height] of [[360,740],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.dismiss());
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/?legacy=1');
    await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state:'detached'});
    await page.evaluate(()=>{
      clearTutorialUi();
      save=initSave();
      save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const key of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[key]=true;
      save.party=[addInstance('freigal',20).uid];
      migrateSkillSystem();
      save.skillCards=Object.fromEntries(skillSynthesisPool('low').map(card=>[card.id,2]));
      Object.assign(save.skillCards,{s110_013:5,s110_014:5,s110_016:5,s110_022:3,s110_019:3,s110_079:3,s110_107:2,s110_108:2});
      save.equippedSkills={[save.party[0]]:['s110_013']};
      save.coins=12500;
      saveGame();
      show('growthHub');
    });
    const hand=page.locator('.synthesis-hand'),slots=page.locator('.synthesis-slot');
    const auto=page.locator('#synthesisAuto'),submit=page.locator('#skillSynthesisSubmit');
    const keep=page.locator('#synthesisKeepOne');
    const tier=name=>page.locator(`[data-synthesis-id="synth_tier_${name}_v1"]`).tap();
    const snapshot=()=>page.evaluate(()=>JSON.stringify(save));
    const capture=async name=>{
      const size=await page.evaluate(()=>[document.documentElement.scrollHeight,document.documentElement.scrollWidth,scrollY]);
      assert.deepEqual(size,[height,width,0],name);
      await page.screenshot({path:`${out}/synthesis-mobile-${width}-${name}.png`,animations:'disabled',fullPage:true});
      console.log(`synthesis ${width}x${height} ${name} scrollHeight=${size[0]}`);
    };
    await page.locator('#growthSkillSynthesisButton').tap();
    await page.evaluate(()=>document.fonts.ready);
    assert(await keep.isChecked());
    assert.equal(await submit.textContent(),'あと3枚');
    assert(await submit.isDisabled());
    assert.equal(await hand.locator('button').count(),60);
    assert.deepEqual(await page.evaluate(()=>['.synthesis-tier-picker button','.synthesis-slot','#synthesisAuto','#skillSynthesisSubmit','.synthesis-tile']
      .map(selector=>document.querySelector(selector).offsetHeight)),[40,58,48,48,52]);
    assert.deepEqual(await hand.locator('button').evaluateAll(tiles=>tiles.slice(0,3).map(el=>el.dataset.synthesisMaterial)),
      ['s110_016','s110_014','s110_013']);
    assert(await hand.evaluate(el=>{
      const rect=el.getBoundingClientRect();
      return getComputedStyle(el).overscrollBehaviorY==='contain'&&el.scrollHeight>el.clientHeight&&
        Math.abs(document.querySelector('.app-bottom-nav').getBoundingClientRect().top-rect.bottom-10)<1;
    }));
    await capture('before');
    const before=await snapshot();
    await hand.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    const atBottom=await hand.evaluate(el=>el.scrollTop);
    assert(atBottom>0);
    await hand.locator('button').last().tap();
    assert.equal(await hand.evaluate(el=>el.scrollTop),atBottom,'picking keeps the list position');
    assert.equal(await submit.textContent(),'あと2枚');
    await slots.first().tap();
    assert.equal(await slots.locator('b').count(),0);
    await hand.evaluate(el=>{el.scrollTop=0;});
    await auto.tap();
    assert.deepEqual(await slots.locator('b').allTextContents(),['水流弾','火花の舞','火炎弾']);
    assert(await auto.isDisabled());
    assert.equal(await hand.locator('button:enabled').count(),0);
    assert.equal(await hand.locator('#synthesis-add-s110_013 .synthesis-owned').textContent(),'×4');
    assert.equal(await hand.locator('#synthesis-add-s110_013 .synthesis-equipped').textContent(),'装備1');
    assert.equal(await submit.textContent(),'合成する');
    assert.equal(await snapshot(),before);
    await capture('after');
    await submit.tap();
    assert.equal(await page.locator('#gameConfirmBody').textContent(),'水流弾 ×1 ＋ 火花の舞 ×1 ＋ 火炎弾 ×1');
    await page.locator('#gameConfirmDialog [data-game-confirm-action="ok"]').tap();
    const result=page.locator('.synthesis-result-dialog #skillSynthesisResult');
    await result.waitFor();
    assert.match(await result.textContent(),/1枚獲得しました/);
    assert.equal(await result.locator('.skill-card-title').evaluate(el=>getComputedStyle(el).color),'rgb(25, 40, 60)');
    assert.equal(await page.locator('#skillSynthesisList #skillSynthesisResult,.ui-notice.is-visible').count(),0);
    await capture('result');
    const saved=await snapshot();
    await page.getByRole('button',{name:'続けておまかせ'}).tap();
    assert.equal(await slots.locator('b').count(),3);
    assert.equal(await snapshot(),saved,'repeat only picks cards');
    await tier('ultimate');
    assert.equal(await slots.count(),2);
    await auto.tap();
    assert.equal(await slots.locator('b').count(),2);
    await capture('ultimate');
    // Start a fresh inventory so the random draw cannot change the shortage fixture.
    await page.evaluate(()=>{save.skillCards={s110_079:3,s110_061:1};save.equippedSkills={[save.party[0]]:['s110_079']};});
    await tier('high');
    await auto.tap();
    assert.equal(await slots.locator('b').count(),2);
    assert.equal(await page.locator('.synthesis-note').textContent(),'おまかせで選べるカードが足りません');
    await capture('shortage');
    for(const el of [hand.locator('button').first(),slots.first()]){
      assert.deepEqual(await el.locator('.type-chip').allTextContents(),['闇','竜']);
      assert(await el.evaluate(node=>{
        const band=getComputedStyle(node,'::before').backgroundImage;
        const chip=el=>getComputedStyle(el).getPropertyValue('--chip-bg');
        const probe=document.createElement('span');
        probe.style.backgroundImage='linear-gradient(90deg,color-mix(in srgb,var(--chip-bg) 85%,#3a3a3a) 0 6px,color-mix(in srgb,var(--chip-bg) 26%,#fff) 6px)';
        node.append(probe);
        const expected=getComputedStyle(probe).backgroundImage;
        probe.remove();
        return chip(node)===chip(node.querySelector('.type-chip'))&&chip(node)!==''&&band!=='none'&&band===expected;
      }));
    }
    await keep.uncheck();
    await auto.tap();
    assert.equal(await slots.locator('b').count(),3);
    assert.equal(await page.locator('.synthesis-note').textContent(),'');
    assert.equal(await hand.locator('#synthesis-add-s110_061 .synthesis-owned').textContent(),'×0');
    // Replacing the last automatic pick by hand can consume the equipped copy.
    await slots.last().tap();
    await hand.locator('#synthesis-add-s110_079').tap();
    await submit.tap();
    const warning=await page.locator('#gameConfirmBody').textContent();
    assert.match(warning,/^ノクスエクリプス ×3\n\n素材の消費により次の装備が外れます。\nフレイガル（.+）: ノクスエクリプス・枠1$/);
    await page.locator('#gameConfirmDialog [data-game-confirm-action="ok"]').tap();
    await result.waitFor();
    assert(await page.getByRole('button',{name:'続けておまかせ'}).isDisabled(),'one or two spare cards cannot fill three slots');
    assert.deepEqual(await page.evaluate(()=>save.equippedSkills[save.party[0]]),[]);
    await page.getByRole('button',{name:'閉じる',exact:true}).tap();
    await page.locator('#skillSynthesis .ui-back-link').tap();
    await page.locator('#growthSkillSynthesisButton').tap();
    assert(await keep.isChecked());
    assert.equal(await slots.locator('b').count(),0);
    await page.evaluate(()=>{save.skillCards={};});
    await tier('super');
    assert.equal(await hand.innerText(),'この級の技カードを持っていません');
    assert.deepEqual(errors,[]);
    await page.close();
  }
}
