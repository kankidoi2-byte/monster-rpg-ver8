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
  for(const [width,height] of [[360,640],[390,844],[412,915]]){
    const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await context.newPage();
    await page.route('**/js/prologue-v2*',r=>r.fulfill({contentType:'text/javascript',body:''})); // 借りている側の手順（tutorial.js・prologue-part2.js）だけを確かめる
    await page.goto(origin+'/?legacy=1');
    await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
    await page.evaluate(()=>{
      setTutorialPlayerName('テスト');ensureTutorialStarterContracts();commitTutorialElnaContract();
      save.coins=6;
      for(const {itemId} of tutorialSupplyRewardMaterialEntries())save.items[itemId]=0;
      startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:'request_reward_claim',persist:true});
      tutorialPresentation.writer?.finish();
    });
    const claim=page.locator('#tutorialRequestClaimButton');
    const inventory=()=>page.evaluate(()=>[save.coins,...['monster_bone','magic_crystal','unstable_alchemy_matter','raptor_feather'].map(id=>save.items[id])]);
    assert.deepEqual(await inventory(),[6,0,0,0,0]);
    await page.waitForFunction(()=>document.querySelector('#tutorialText').textContent==='内容を確かめたら、このボタンで受け取ろう！');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const failures=await page.evaluate(()=>{
      const errors=[],el=s=>document.querySelector(s),rect=e=>e.getBoundingClientRect();
      const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
      const contains=(outer,inner)=>outer.left<=inner.left+.5&&outer.top<=inner.top+.5&&outer.right>=inner.right-.5&&outer.bottom>=inner.bottom-.5;
      const items=[...el('#tutorialRequestRewardList').children],button=el('#tutorialRequestClaimButton');
      if(items.length!==5)errors.push('five reward cards required');
      const hole=rect(el('#tutorialSpotlight')),view={top:0,left:0,right:innerWidth,bottom:innerHeight};
      for(const node of [...items,button]){
        const box=rect(node);
        for(const selector of ['#tutorialBubble','#tutorialTitle','#tutorialGuidePortrait','.tutorial-tools','.app-topbar','.app-bottom-nav','.tutorial-shade']){
          for(const obstacle of document.querySelectorAll(selector)){
            const other=rect(obstacle);
            if(other.width&&other.height&&overlaps(box,other))errors.push([node.textContent,selector,box.toJSON(),other.toJSON()]);
          }
        }
        if(!contains(view,box)||!contains(hole,box))errors.push([node.textContent,'viewport or spotlight',box.toJSON(),hole.toJSON()]);
        for(const label of node.children)if(label.scrollWidth>label.clientWidth)errors.push([label.textContent,'clipped']);
      }
      const b=rect(button),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
      if(!button.contains(hit))errors.push(['blocked button',hit?.id]);
      const text=el('#tutorialText');
      if(text.scrollHeight>text.clientHeight+1||!contains(rect(el('#tutorialBubble')),rect(text)))errors.push('guide text clipped');
      return errors;
    });
    assert.deepEqual(failures,[],width+'x'+height+' '+JSON.stringify(failures));
    await claim.tap();await page.waitForFunction(()=>tutorialCurrentStepId()==='request_reward_received');
    assert.deepEqual(await inventory(),[256,1,1,1,1]);assert.equal(await claim.textContent(),'受取済みを確認');
    assert.equal(await page.evaluate(()=>claimTutorialAlchemySupplyReward()),false);
    await page.reload();await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});
    assert.deepEqual(await inventory(),[256,1,1,1,1]);
    assert.equal(await page.evaluate(()=>currentTutorialState().stepId),'stella_intro');
    assert.equal(await page.evaluate(()=>storyPrologueReplayEpisode('preparations').steps.some(s=>s.sourceId==='request_reward_claim')),false);
    // The rank earned during rescue may appear after the reward checkpoint.
    const rank=page.locator('#contractorRankUpOverlay:not(.hidden)');
    await page.addLocatorHandler(rank,()=>rank.getByRole('button',{name:'冒険を続ける',exact:true}).tap());
    await page.evaluate(()=>{clearTutorialUi();openStoryMode();});
    await page.locator('[data-prologue-replay="preparations"]').click();
    await page.locator("#prologuePart2Content .story-episode-title button").tap();
    for(let i=0;i<3;i++){
      await page.evaluate(()=>prologuePart2Typewriter?.finish());
      await page.locator('#prologuePart2Content [aria-label="次へ"]').click();
    }
    await page.getByRole('button',{name:'読み返しを終える',exact:true}).click();
    assert.deepEqual(await inventory(),[256,1,1,1,1]);
    await context.close();console.log('PASS rescue report geometry, claim and reload',width,height);
  }
}finally{await browser?.close();server.kill();}
