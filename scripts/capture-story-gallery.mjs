import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {chromium} from 'playwright';
import {storySequences} from './story-script-inventory.mjs';

const out='artifacts/story-gallery', groups={early:'序章前半・初回',reader:'序章前半・読み返し',late:'序章後半',optional:'任意会話',interrupt:'戦闘割り込み',map:'マップストーリー',chapter:'第1章・見本'};
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
const lines=createInterface({input:server.stdout});
let browser;
try{
  const [ready]=await once(lines,'line');
  const origin='http://'+ready.match(/127\.0\.0\.1:\d+/)[0];
  await fs.mkdir(out+'/images',{recursive:true});
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[],photos=[],omitted=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin+'/?legacy=1');await page.locator('#titleScreen').dblclick();
  await page.locator('#titleScreen').waitFor({state:'detached'});
  await page.evaluate(()=>{
    clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
    save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);closeContractorRankUp();show('home');
    for(const episode of prologuePart2Episodes())prologuePart2WritableEpisode(episode.id).completed=true;
    for(const story of MAP_STORIES)for(const episode of story.episodes)
      save.mapStories[story.id].episodes[episode.id]={completed:true,firstVictory:true,firstRewardClaimed:true,victoryCount:1};
    startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{persist:false});
  });
  const sequences=await page.evaluate(storySequences);
  async function capture(selector,sequence,row,variant=''){
    const info=await page.locator(selector).evaluate(async(host)=>{
      const imgs=[...host.querySelectorAll('.story-authored-stage img:not([data-face-underlay])')];
      for(const img of imgs){await img.storyFaceReady;await img.decode();}
      const bg=host.querySelector('.map-story-bg');if(bg)await bg.decode();
      await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(resolve));
      const panel=host.querySelector('.story-scene-panel');
      const bottom=panel?.checkVisibility()?panel.getBoundingClientRect().top:innerHeight;
      for(const img of imgs){
        const rect=img.getBoundingClientRect();
        const outside=rect.left< -1||rect.right>innerWidth+1||rect.top< -1||rect.bottom>bottom+1;
        if(!rect.width||!rect.height||outside){
          const card=host.querySelector('[data-card]')?.dataset.card||host.dataset.card||host.id;
          throw Error('Portrait outside the visible stage: '+img.alt+' '+card+' '+JSON.stringify(rect.toJSON()));
        }
      }
      return {actors:Object.fromEntries(imgs.map(img=>[img.dataset.slot,img.dataset.actor])),
        text:host.querySelector('.story-scene-text')?.textContent||'',panel:panel?.checkVisibility(),
        card:host.querySelector('[data-card]')?.dataset.card||host.dataset.card};
    });
    assert.deepEqual(info.actors,row.stage,row.id);
    if(info.card)assert.equal(info.card,row.id);
    if(row.presentation==='picture')assert.equal(info.panel,false,row.id);
    if(['narration','dialogue','system','stage'].includes(row.kind)||row.presentation==='narration')
      assert(info.panel&&info.text.trim(),row.id+' empty dialogue');
    const key=[sequence.group,sequence.id,sequence.phase,row.id,variant].filter(Boolean).join('-').replace(/[^a-zA-Z0-9_-]/g,'_');
    const file='images/'+key+'.jpg';
    await page.screenshot({path:out+'/'+file,type:'jpeg',quality:78,animations:'disabled'});
    photos.push({group:sequence.group,episode:sequence.id,title:sequence.title,id:row.id,variant,file});
  }
  for(const group of ['early','reader','late','optional','interrupt','map']){
    if(group==='reader')await page.evaluate(()=>{clearTutorialUi();openStoryMode();});
    for(const seq of sequences.filter(s=>s.group===group)){
      const opened=await page.evaluate(s=>{
        if(s.group==='reader')return openPrologueReplay(s.id);
        if(s.group==='late'){show('prologuePart2');prologuePart2Ui={id:s.id,identity:saveTransactionIdentity(),seen:[],captionShown:true};}
        if(s.group==='optional'){if(s.id==='unlisted')return false;show('home');return prologuePart2OpenOptional(s.id);}
        if(s.group==='interrupt'){show('battle');prologuePart2Raid={cards:prologuePart2Data().battles[s.id].interruptCards,index:0,resume(){}};}
        if(s.group==='map'){openMapStory(s.map);return readMapStoryEpisode(s.id);}
        return true;
      },{id:seq.id,map:seq.map,group});
      if(!opened){
        if(group!=='optional')throw Error('entry: '+seq.id);
        omitted.push(...seq.rows.map(r=>({id:r.id,reason:'任意会話の入口なし'})));continue;
      }
      // The third episode consists of guided actions. Include its live entry and
      // the screen reached by pressing the highlighted button in the actual game.
      if(group==='early'&&!seq.rows.length){
        const beforeGuidance=await page.evaluate(stepId=>{
          const snapshot=JSON.stringify(save);
          if(!ensureTutorialStarterContracts()||!commitTutorialElnaContract()?.instance||save.party.length!==3)
            throw Error('The third episode must start with its three contracted companions');
          startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId,persist:false});
          return snapshot;
        },seq.startStepId);
        for(let i=0;i<2;i++){
          const target=page.locator('.tutorial-target-active:visible');
          await target.waitFor();
          const id=await page.evaluate(()=>{tutorialPresentationFinishTyping();return tutorialUiState.steps[tutorialUiState.index].id;});
          const file='images/early-'+seq.id+'-'+id+'.jpg';
          await page.screenshot({path:out+'/'+file,type:'jpeg',quality:78,animations:'disabled'});
          photos.push({group,episode:seq.id,title:seq.title,id,variant:'',file});
          if(i===0){await target.click();await page.waitForFunction(first=>tutorialUiState.steps[tutorialUiState.index].id!==first,id);}
        }
        await page.evaluate(snapshot=>{
          clearTutorialUi();save=JSON.parse(snapshot);
          if(!saveGame())throw Error('Could not restore the isolated gallery fixture');
          startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{persist:false});
        },beforeGuidance);
      }
      const rows=seq.rows.slice();
      if(group==='map')rows.push({id:seq.id+'_'+seq.phase+'_end',kind:'boundary',stage:{}});
      for(const [index,row] of rows.entries()){
        if(row.presentation==='skip'||(group==='late'&&row.kind==='event'&&['grant','evidence'].includes(row.action))){
          omitted.push({id:row.id,reason:'内部処理'});continue;
        }
        for(const variant of row.variants?Object.keys(row.variants):['']){
          const selector=await page.evaluate(({group,id,phase,index,row,variant})=>{
            if(group==='early'){
              const step=tutorialUiState.steps.find(s=>s.id===row.sourceId);
              tutorialUiState.index=tutorialUiState.steps.indexOf(step);tutorialDialogueState.step=step;tutorialDialogueState.page=row.page;
              const view=tutorialDialogueView(step);renderTutorialStoryStep(view);
              document.getElementById('tutorialNextButton').hidden=false;
              renderTutorialDialogueChoices(step);tutorialPresentationRender(step,view);tutorialPresentationFinishTyping();tutorialPresentationPosition();
              return '#tutorialOverlay';
            }
            if(group==='reader'||group==='late'){
              if(group==='reader')prologuePart2Ui.index=index;
              else{
                const state=prologuePart2WritableEpisode(id);Object.assign(state,row.when,{cursor:row.id});
                if(variant)state.shopPurchased=variant==='purchased';
              }
              renderProloguePart2();prologuePart2Typewriter?.finish();return '#prologuePart2Content';
            }
            if(group==='optional'){prologuePart2Optional.index=index;renderProloguePart2Optional();return '#prologuePart2Optional';}
            if(group==='interrupt'){prologuePart2Raid.index=index;renderProloguePart2Raid();return '#prologuePart2Raid';}
            mapStoryUi.phase=phase;mapStoryUi.cursor=index;renderMapStory();mapStoryTypewriter.finish();return '#mapStoryContent';
          },{group,id:seq.id,phase:seq.phase,index,row,variant});
          // These events now replace the dialogue stage with a dedicated practice screen.
          if(group==='late'&&row.kind==='event'&&['synthesis','equipment','freeCharacterGacha'].includes(row.action)){
            assert.equal(await page.evaluate(()=>document.body.dataset.storyPractice),row.action);
            const file='images/late-'+seq.id+'-'+row.id+'.jpg';
            await page.screenshot({path:out+'/'+file,type:'jpeg',quality:78,animations:'disabled'});
            photos.push({group,episode:seq.id,title:seq.title,id:row.id,variant,file});
            await page.evaluate(()=>show('prologuePart2'));
          }else await capture(selector,seq,row,variant);
        }
      }
      if(group==='optional')await page.evaluate(()=>prologuePart2CloseOptional(false));
      if(group==='interrupt')await page.evaluate(()=>{prologuePart2RaidNext();});
    }
    console.log(group,photos.length);
  }
  await page.goto(origin+'/tools/story-preview/');
  const chapter=await page.evaluate(()=>[...STORY_SCENES.values()][0]);
  for(const [index,row] of chapter.steps.entries()){
    if(index)await page.getByRole('button',{name:'次へ'}).click();
    await capture('.story-authored-scene',{group:'chapter',id:chapter.id,title:chapter.title},row);
  }
  await page.getByRole('button',{name:'前へ'}).click();
  assert.equal(await page.locator('.story-scene-text').textContent(),chapter.steps.at(-2).text);
  assert.deepEqual(errors,[]);
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const sections=Object.entries(groups).map(([id,name])=>{
    const records=photos.filter(p=>p.group===id),episodes=Map.groupBy(records,p=>p.episode);
    const body=[...episodes.values()].map(entries=>`<details><summary>${escape(entries[0].title)} · ${entries.length}枚</summary><div>${entries.map(p=>`<figure><a href="${p.file}"><img src="${p.file}" width="360" height="780" loading="lazy" alt="${escape(p.id)}"></a><figcaption>${escape(p.id)} ${escape(p.variant)}</figcaption></figure>`).join('')}</div></details>`).join('');
    return '<section><h2>'+name+'</h2>'+body+'</section>';
  }).join('');
  await fs.writeFile(out+'/index.html',`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>フールズコード 会話画面写真</title><style>body{max-width:1120px;margin:24px auto;padding:0 12px;font:16px system-ui;color:#183844}summary{padding:10px;cursor:pointer}details div{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px,100%),1fr));gap:12px}figure{margin:0}img{display:block;width:100%;height:auto}figcaption{font-size:12px;overflow-wrap:anywhere}</style><h1>フールズコード 会話画面写真</h1><p>360 × 780　全${photos.length}枚</p>${sections}</html>`);
  await fs.writeFile(out+'/manifest.json',JSON.stringify({viewport:[360,780],photos,omitted},null,2));
  console.log(out+'/index.html',photos.length,'photos;',omitted.length,'non-display rows');
}finally{lines.close();await browser?.close();server.kill();}
