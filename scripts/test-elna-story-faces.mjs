import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const tutorialRows = [
  ['elna_encounter',3,'panic'],['elna_guest_join',1,'surprise'],
  ['elna_rescue_complete',1,'wry'],['elna_rescue_complete',2,'smile'],
  ['elna_contract_consent',1,'surprise'],['elna_contract_execute',1,'smile'],
  ['elna_contract_departure',1,'wry'],['elna_contract_departure',3,'smile']
];
const lateRows = [
  ['pb_09_pre_03','normal'],['pb_09_pre_05','surprise'],['pb_09_post_02','normal'],
  ['pb_09_post_10','normal'],['pb_10_pre_08','fullbody'],['pb_10_post_10','fullbody'],['pb_16_pre_05','smile']
];
const server = spawn(process.execPath,['scripts/dev-server.mjs','--port','4583'],{stdio:['ignore','pipe','inherit']});
let browser;
try {
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const page = await browser.newPage({viewport:{width:412,height:915},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await page.route('**/js/prologue-v2*',r=>r.fulfill({contentType:'text/javascript',body:''})); // 借りている側の手順（tutorial.js・prologue-part2.js）だけを確かめる
  await page.goto('http://127.0.0.1:4583/?legacy=1');
  const enter = async()=>{await page.locator('#titleScreen').dblclick();await page.locator('#titleScreen').waitFor({state:'detached'});};
  await enter();
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/faces/elna/'))),false);
  const start = async(id,persist=false)=>{
    await page.evaluate(([id,persist])=>startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:id,persist}),[id,persist]);
    if(id==='elna_encounter')await page.locator('#tutorialEpisodeCaption button').tap();
  };
  const turn = ()=>page.evaluate(()=>{tutorialPresentationFinishTyping();tutorialDialogueState.lockedUntil=0;tutorialNext();});
  const check = async(stage,face,speaking=true)=>{
    const img=page.locator(stage+' img[alt="エルナ"]');
    await img.waitFor({state:'visible'});
    const state=await img.evaluate(async i=>{
      await i.storyFaceReady;await i.decode();
      return [i.currentSrc.split('/').pop(),i.classList.contains('is-speaking'),i.naturalWidth,i.naturalHeight];
    });
    assert.deepEqual(state,['erna_'+face+'.webp',speaking,634,900]);
    return state[0];
  };
  for(const [id,n,face] of tutorialRows){
    await start(id);
    for(let i=1;i<n;i++)await turn();
    console.log(id,n,face,await check('#tutorialCast',face));
  }
  await turn();
  assert.equal(await page.locator('#tutorialCast img[alt="エルナ"]').count(),0,'Elna has left');
  await start('elna_contract_departure');await turn();
  await check('#tutorialCast','wry',false);
  await page.evaluate(()=>tutorialPresentationLog());
  await check('#tutorialCast','wry',false);
  await page.evaluate(()=>tutorialPresentationLog());
  await start('elna_encounter');
  await turn();await turn();
  await page.evaluate(()=>{tutorialDialogueState.lockedUntil=0;tutorialPrevious();});
  assert.equal(await page.locator('#tutorialCast img[alt="エルナ"]').count(),0);
  await page.evaluate(()=>{tutorialPresentationAuto();tutorialPresentationFinishTyping();});
  await page.waitForFunction(()=>tutorialDialogueState.page===2);
  await check('#tutorialCast','panic');
  await start('elna_contract_consent');
  assert(await page.evaluate(()=>skipTutorialDialogue()));
  await check('#tutorialCast','smile');
  await start('elna_rescue_complete',true);
  await turn();await check('#tutorialCast','smile');
  await page.reload();await enter();
  await page.evaluate(()=>{if(!tutorialUiState.active)openTutorialFromMenu();});
  await check('#tutorialCast','smile');
  assert.equal(await page.evaluate(()=>tutorialDialogueState.page),1);

  await page.evaluate(()=>{
    clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    show('prologuePart2');
  });
  for(const [id,face] of lateRows){
    await page.evaluate(id=>{
      const ep=prologuePart2Episodes().find(e=>e.steps.some(s=>s.id===id));
      prologuePart2Ui={id:ep.id,replay:true,index:ep.steps.findIndex(s=>s.id===id),identity:saveTransactionIdentity(),seen:[],captionShown:true};
      renderProloguePart2();
    },id);
    if(face==='fullbody'){
      const img=page.locator('#prologuePart2Content img.is-speaking');
      await img.evaluate(i=>i.decode());
      assert.match(await img.getAttribute('src'),/elna_beginner_fullbody_20261104.webp$/);
    }else console.log(id,face,await check('#prologuePart2Content',face));
  }
  const unused = ['laugh','shy','angry','pout','sleepy'];
  assert(await page.evaluate(faces=>faces.every(f=>!performance.getEntriesByType('resource').some(e=>e.name.endsWith('erna_'+f+'.webp'))),unused));
  // The D4 fixture covers expressions intentionally absent from the current script.
  for(const reduced of [false,true]){
    await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
    const results=await page.evaluate(async()=>{
      const root=document.createElement('div');
      root.style.cssText='position:relative;height:400px;width:360px';document.body.append(root);
      const faces=['normal','smile','laugh','shy','wry','surprise','surprise','panic','angry','pout','sleepy','missing'];
      const rows=[];let previous;
      for(const face of faces){
        renderStoryStage(root,{kind:'dialogue',speaker:'エルナ',stage:{right:'elna'},faceArt:'elna',face},
          STORY_CHARACTERS,new Map([['エルナ',previous]]));
        const img=root.querySelector('img');
        await img.storyFaceReady;await img.decode();
        const effects=img.getAnimations().map(a=>a.effect).filter(e=>e.getKeyframes().some(k=>k.translate));
        rows.push({face,src:img.getAttribute('src'),motion:effects.map(e=>e.getTiming().duration),height:img.offsetHeight,bottom:getComputedStyle(img).bottom});
        previous=img;
      }
      root.remove();return rows;
    });
    const motion=[0,0,500,0,0,380,0,320,320,0,1100,0];
    for(const [i,row] of results.entries()){
      assert.deepEqual(row.motion,!reduced&&motion[i]?[motion[i]]:[],row.face);
      assert(row.src.endsWith(row.face==='missing'?'elna_beginner.compact.png':'erna_'+row.face+'.webp'),row.face);
      assert.equal(row.height,results[0].height);assert.equal(row.bottom,results[0].bottom);
    }
  }
  console.log('PASS face assets, scene-only loading, layout, motions, reduced motion, log/back/auto/skip and checkpoint reload.');
} finally {await browser?.close();server.kill();}
