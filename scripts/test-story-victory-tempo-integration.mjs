// Integration with the shipped action loop. No accelerated clock or replacement
// outcome renderer. T12–14 and T23 require two distributions (check:story-victory-pwa).
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import {chromium} from 'playwright';
import {enterTitle} from './prologue-e2e/evidence.mjs';

const out=process.env.STORY_TEMPO_EVIDENCE;
if(out)fs.mkdirSync(out,{recursive:true});
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser,page;
const errors=[],measurements=[];
try{
  const [ready]=await once(server.stdout,'data');
  const origin='http://'+String(ready).match(/127\.0\.0\.1:\d+/)[0];
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const context=await browser.newContext({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const shot=async id=>{if(out)await page.screenshot({path:out+'/'+id+'.png'});};
  const advance=()=>page.locator('#battleOutcome').getByRole('button',{name:'物語へ進む',exact:true});
  const disk=()=>page.evaluate(()=>JSON.parse(safeStorageGet(SAVE_KEY)));
  const attack=async()=>{
    await page.locator('#battleSkillButton').tap();
    await page.locator('#commands .skill-button').filter({hasText:'一撃'}).first().tap();
  };
  async function boot(reload=false){
    if(reload)await page.reload();
    else{
      page=await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror',e=>errors.push(e.message));
      page.on('dialog',d=>d.accept());
      const rank=page.locator('#contractorRankUpOverlay:not(.hidden)');
      await page.addLocatorHandler(rank,async()=>rank.locator('button').first().click());
      await page.route('**/js/prologue-v2*',r=>r.fulfill({contentType:'text/javascript',body:''})); // 前の序章の戦闘だけを確かめる（新しい序章はprologue-e2eで通す）
      await page.goto(origin+'/?legacy=1');
    }
    await enterTitle(page);
    await page.evaluate(()=>{
      const mark=name=>{(window.trace[name]??=[]).push(Math.round(performance.now()));};
      window.trace={};
      const audio=GameAudio,result=showBattleOutcome,storage=Storage.prototype.setItem,motion=playBattleSkillMotion;
      window.GameAudio={...audio,endBattle(kind){mark('audio-'+kind);if(kind==='victory')mark('sound');return audio.endBattle(kind);}};
      showBattleOutcome=opts=>{
        if(opts.kind==='victory')mark('result');
        return result(opts);
      };
      playBattleSkillMotion=async(...args)=>{
        mark('skill');const animated=await motion(...args);
        if(animated)mark('animated');
        return animated;
      };
      Storage.prototype.setItem=function(k,v){
        if(k===MonsterProfiles.key(SAVE_KEY)&&window.blockSave)throw Error('simulated quota');
        const answer=storage.call(this,k,v);
        if(k===MonsterProfiles.key(SAVE_KEY))mark('write');
        return answer;
      };
      const el=id=>document.getElementById(id);
      new MutationObserver(()=>{
        const b=el('renewalBanner');
        if(b.classList.contains('on'))mark(b.classList.contains('win')?'gold':'strip');
      }).observe(el('renewalBanner'),{childList:true});
      new MutationObserver(()=>{
        if(!trace.skill)return;
        const hp=parseInt(el('eHpText').textContent);
        if(hp===0&&!trace.zero)mark('zero');
        const trail=document.querySelector('#singleEnemyBox .hp-trail');
        if(hp===0&&trail&&parseFloat(trail.style.width)===0&&!trace.drained)mark('drained');
      }).observe(el('eHpText'),{childList:true,subtree:true});
      new MutationObserver(()=>{
        const slot=el('eBattleSlot');if(!slot)return;
        if(slot.classList.contains('br-falling')&&!trace.falling)mark('falling');
        if(slot.classList.contains('br-ko')){if(!trace.down)mark('down');}
        else if(trace.down&&activeScreenId()==='battle'&&eHp<=0)mark('reappeared');
      }).observe(el('battle'),{subtree:true,attributes:true,attributeFilter:['class']});
      const hit=battleHpResult;
      battleHpResult=(id,before,after,options)=>{
        if(id==='eVis'&&before>after)mark('hit');
        return hit(id,before,after,options);
      };
      // Deterministic initiative, actual damage, effects, drops and save code.
      enemyKokoroLinkSpeed=()=>1;
      window.newTestBattle=(mode,repeat=false)=>{
        clearTutorialUi();autoClearTimer();autoRun=null;closeProloguePart2Battle();endPartyRecovery();
        activeHuntRequest=null;busy=false;prologuePart2Ui=null;mapStoryUi=null;
        save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
        for(const key of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[key]=true;
        save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);
        el('contractorRankUpOverlay').classList.add('hidden');
        save.instances=[];save.coins=500;save.items.contract_scroll=2;
        const team=mode==='traits'?[addInstance('nemes',10),addInstance('slime_gold',MAX_LEVEL-1,needExp(MAX_LEVEL-1)-2),addInstance('slime',MAX_LEVEL)]:[addInstance('freigal',12)];
        if(mode==='p2_14_a'&&repeat)team.push(addInstance('aquaron',12),addInstance('grassbeat',12));
        save.party=team.map(x=>x.uid);
        for(const uid of save.party)save.equippedSkills[uid]=['s110_001'];
        if(!saveGame())throw Error('seed');
        show('home');
        if(mode==='map'||mode==='traits'){
          openMapStory('grassland_whose');
          if(repeat)mapStoryState().episodes.gl_01={completed:true,firstVictory:true,firstRewardClaimed:true,victoryCount:1};
          if(!startMapStoryEpisode('gl_01',repeat)||!launchMapStoryBattle('gl_01'))throw Error('map');
        }else if(mode.startsWith('p2_')){
          const episodes=prologuePart2Episodes(),ep=episodes.find(e=>e.steps.some(s=>s.battleId===mode));
          for(const e of episodes){
            if(e===ep)break;
            save.prologuePart2.episodes[e.id]={...prologuePart2DefaultEpisode(),completed:true,rewardClaimed:true};
          }
          const i=ep.steps.findIndex(s=>s.battleId===mode);
          save.prologuePart2.episodes[ep.id]={...prologuePart2DefaultEpisode(),cursor:ep.steps[i].id,
            wonBattleIds:ep.steps.slice(0,i).filter(s=>s.kind==='battle').map(s=>s.battleId)};
          if(!saveGame()||!openProloguePart2(ep.id)||!prologuePart2StartBattle())throw Error(mode);
        }else if(mode==='rescue'||mode==='stella'){
          save=initSave();setTutorialPlayerName('旅人');ensureTutorialStarterContracts();
          if(mode==='stella')commitTutorialElnaContract();
          startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:mode==='rescue'?'elna_rescue_start':'stella_mock_battle',persist:true});
          tutorialPresentation.writer?.finish();tutorialNext(true);
          if(!tutorialBattleSession.active)throw Error(mode);
        }else if(mode==='quest'){
          save.prologuePart2.completed=true;
          materialQuestDepart('d1');
          if(activeHuntRequest.source!=='material_quest')throw Error(mode);
        }else{
          show('partySet');startBattleFromParty();
          if(activeScreenId()!=='battleChoices')throw Error('hunt choice');
          const req=createHuntRequest(MAPS[0],by('slime'),'normal',[],{allowOvertier:false});
          req.battleMode='single';beginChosenBattle(MAPS[0].id,'slime','normal',req);
        }
        if(multiBattle?.active)multiBattle.enemies.forEach(e=>e.hp=1);
        eHp=1;update();renderSkillButtons();renderBattleInputState();window.trace={};
      };
    });
  }
  const start=(mode,repeat=false)=>page.evaluate(([mode,again])=>newTestBattle(mode,again),[mode,repeat]);
  const trace=()=>page.evaluate(()=>window.trace);
  function onceEach(events,...names){
    for(const name of names)assert.equal(events[name]?.length,1,name+' '+JSON.stringify(events));
  }
  async function noVictory(){
    const events=await trace();
    for(const key of ['sound','result','gold'])assert(!events[key],JSON.stringify(events));
    assert.equal(await advance().count(),0);
  }
  await boot();
  for(const [width,height,reduce] of [[360,780,false],[393,873,true],[412,915,false],[430,932,true],[1280,800,false]]){
    await page.setViewportSize({width,height});
    await page.emulateMedia({reducedMotion:reduce?'reduce':'no-preference'});
    for(const mode of ['normal','map']){
      const normal=mode==='normal',rotate=width===412&&!normal;
      await start(mode);
      const before=await disk();
      await attack();
      if(rotate){
        await page.waitForSelector('#renewalBanner.ally.on');
        await page.setViewportSize({width:height,height:width});
        await page.waitForFunction(()=>!!trace.hit);
        await page.setViewportSize({width,height});
      }
      if(width===360&&normal){await page.waitForSelector('#renewalBanner.win.on');await shot('gold');}
      if(width===360&&!normal){await page.waitForSelector('#eBattleSlot.br-falling');await shot('fall');}
      await page.locator('#battleOutcome.is-victory').waitFor();
      const t=await trace(),after=await disk();
      onceEach(t,'skill','hit','zero','drained','down','write','result','sound');
      if(!reduce)onceEach(t,'animated','falling');
      assert(!t.reappeared,JSON.stringify(t));
      const sequence=['skill','hit','zero','drained',...(reduce?[]:['falling']),'down',...(normal?['gold']:[]),'write','result','sound'];
      for(let i=1;i<sequence.length;i++)assert(t[sequence[i-1]][0]<=t[sequence[i]][0],JSON.stringify(t));
      assert.equal(after.coins-before.coins,Number(await page.locator('#battleRewardCoins strong').textContent()));
      const pause=t.result[0]-(normal?t.gold[0]:t.write[0]);
      assert(pause>=(normal?1070:880)&&pause<(normal?1800:1600),JSON.stringify(t));
      assert(t.write[0]-t.down[0]<(normal?2050:950),JSON.stringify(t));
      assert.equal(await page.locator('#eBattleSlot').evaluate(e=>getComputedStyle(e).opacity),'0');
      if(normal){
        onceEach(t,'gold');
        assert.equal(after.history.wins,before.history.wins+1);
        assert(await page.locator('#battleOutcomeActions .br-contract').isVisible());
        assert.equal(await advance().count(),0);
      }else{
        assert(!t.gold);
        const state=after.mapStories.grassland_whose;
        assert.equal(state.resume.phase,'post');assert.equal(state.episodes.gl_01.victoryCount,1);
        assert.deepEqual(await page.locator('#battleOutcome button:visible').allTextContents(),['物語へ進む']);
      }
      const row={mode,width,height,reduce,pause,fromZero:t.result[0]-t.zero[0],fromDrain:t.result[0]-t.drained[0],fromSkill:t.result[0]-t.skill[0],trace:t};
      measurements.push(row);console.log('PASS',normal?'T01':'T02',JSON.stringify(row));
      if(out)fs.writeFileSync(out+'/timings.json',JSON.stringify(measurements,null,2));
      if(width===360||width===1280)await shot(mode+'-'+width);
      if(!normal){
        await page.evaluate(()=>{
          const fn=startMapStoryEpisode;window.resumes=0;
          startMapStoryEpisode=(...args)=>{window.resumes++;return fn(...args);};
          const button=document.querySelector('#battleOutcomeActions button');button.click();button.click();button.click();
          startMapStoryEpisode=fn;
        });
        assert.deepEqual(await page.evaluate(()=>[resumes,activeScreenId(),mapStoryState().resume.phase]),[1,'mapStory','post']);
      }
    }
  }
  console.log('PASS T20 T24');
  await page.setViewportSize({width:393,height:873});
  await page.emulateMedia({reducedMotion:'reduce'});
  // Play through both waves. Bypass only the tutorial spotlight on the command pad.
  await start('rescue');
  await page.evaluate(async()=>{clearTutorialUi();await turn(0);});
  await noVictory();
  assert(await page.evaluate(()=>tutorialBattleSession.active&&eHp>0&&!battleRewardGranted));
  await page.evaluate(async()=>{eHp=1;update();trace={};await turn(0);});
  await advance().waitFor();
  onceEach(await trace(),'write','sound','result');
  assert(!(await trace()).gold);
  assert.equal((await disk()).progress.tutorial.stepId,'elna_rescue_complete');
  await shot('rescue');await advance().tap();
  await page.waitForFunction(()=>tutorialCurrentStepId()==='elna_rescue_complete');
  console.log('PASS T03 rescue transition, one final save and sound');

  const multiHit=id=>page.evaluate(async id=>{
    busy=true;startBattleTurn();
    await runMultiActions([{kind:'player',targetId:id,move:skillToMove('s110_001')}],0);
  },id);
  await start('p2_14_a');
  await attack();
  await page.waitForFunction(()=>prologuePart2Raid&&aliveMultiEnemies().length===1);
  await noVictory();await shot('invasion');
  while(await page.locator('#prologuePart2Raid button').isVisible())await page.locator('#prologuePart2Raid button').tap();
  assert(await page.evaluate(()=>!battleRewardGranted&&multiBattle.active));
  await page.evaluate(()=>{multiEnemy('enemy_b').hp=1;updateMultiBattleView();trace={};});
  await multiHit('enemy_b');await advance().waitFor();
  onceEach(await trace(),'write','sound','result');assert(!(await trace()).gold);
  assert.deepEqual((await disk()).prologuePart2.episodes.pb_14.wonBattleIds,['p2_14_a']);
  await advance().tap();
  console.log('PASS T04 early KO, invasion, final hit');

  // The first enemy and lead can fall together before the scripted invasion.
  // The reserve decision must precede the raid, with no saved win until the last KO.
  await start('p2_14_a',true);
  await page.evaluate(()=>{busy=true;startBattleTurn();eHp=pHp=partyBattle[0].hp=0;win();});
  const reserve=page.locator('#battleSwitchLayer.is-faint [data-switch-index="2"]');
  await reserve.waitFor();
  await noVictory();
  assert(await page.evaluate(()=>!prologuePart2Raid&&!battleRewardGranted&&activeHuntRequest.battleMode==='invasion_pending'));
  assert.deepEqual((await disk()).prologuePart2.episodes.pb_14.wonBattleIds,[]);
  await reserve.tap();
  await page.waitForFunction(()=>activePartyIdx===2&&prologuePart2Raid&&aliveMultiEnemies().length===1);
  await noVictory();
  while(await page.locator('#prologuePart2Raid button').isVisible())await page.locator('#prologuePart2Raid button').tap();
  await page.evaluate(()=>{multiEnemy('enemy_b').hp=1;updateMultiBattleView();trace={};});
  await multiHit('enemy_b');await advance().waitFor();
  onceEach(await trace(),'write','sound','result');
  assert.deepEqual((await disk()).prologuePart2.episodes.pb_14.wonBattleIds,['p2_14_a']);
  await advance().tap();
  console.log('PASS faint selection before invasion, one final result');

  await start('p2_12_a');
  await multiHit('enemy_a');await noVictory();
  assert(await page.evaluate(()=>!busy&&!battleRewardGranted&&aliveMultiEnemies().length===1));
  await multiHit('enemy_b');await advance().waitFor();
  onceEach(await trace(),'sound','result');assert(!(await trace()).gold);
  await advance().tap();console.log('PASS T05 two independent three-way KOs');

  const failSave=()=>page.evaluate(()=>{window.blockSave=true;eHp=0;win();win();});
  const checkStoryRetry=async id=>{
    const panel=page.locator('#'+id+' .panel').filter({has:page.locator('[role=alert]')});
    await panel.waitFor();
    assert(await panel.getByRole('button',{name:'保存を再試行'}).isVisible());
    assert(await panel.evaluate(el=>getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)'));
    assert.equal(await page.locator('#uiNotice.is-visible').count(),0);
  };
  const retry=async()=>{
    await page.evaluate(()=>{window.blockSave=false;});
    const button=page.getByRole('button',{name:'保存を再試行',exact:true});
    await button.evaluate(b=>{b.click();b.click();b.click();});
  };
  await start('normal');
  const before=await disk();
  await failSave();
  await noVictory();
  assert(await page.locator('#battleOutcome.is-save-pending').isVisible());
  assert.equal(await page.locator('#battleOutcomeRewards').textContent(),'');
  assert.deepEqual(await disk(),before);
  const candidate=await page.evaluate(()=>JSON.parse(normalVictoryReceipt.candidate.after));
  await retry();
  await page.evaluate(()=>{retryNormalVictorySave();win();});
  const saved=await disk();
  assert.equal(saved.coins,candidate.coins);assert.deepEqual(saved.items,candidate.items);
  assert.equal(saved.history.wins,before.history.wins+1);
  onceEach(await trace(),'sound','result','write');
  console.log('PASS T06 T07 fixed receipt, no uncommitted rewards, repeated retry');

  const progress=async()=>{
    const data=await disk(),s=data.mapStories.grassland_whose;
    return [s.resume.phase,s.resume.nodeId,s.episodes.gl_01.victoryCount,data.coins,data.instances.map(i=>[i.uid,i.level,i.exp])];
  };
  for(const reload of [true,false]){
    await start('map');
    if(reload){await failSave();await noVictory();await checkStoryRetry('mapStoryContent');assert.equal((await disk()).mapStories.grassland_whose.resume.phase,'battle');await retry();}
    else await page.evaluate(()=>{eHp=0;win();});
    if(reload)assert(await advance().count()===0&&await page.evaluate(()=>storyVictoryTimer!==null));
    else await advance().waitFor();
    const snapshot=await progress();
    assert.equal(snapshot[0],'post');assert.equal(snapshot[2],1);
    if(!reload)await page.close();
    await boot(reload);
    await page.evaluate(()=>{clearTutorialUi();openMapStory('grassland_whose');startMapStoryEpisode('gl_01');});
    assert.deepEqual(await progress(),snapshot);
    assert(await page.evaluate(()=>activeScreenId()==='mapStory'&&mapStoryUi.phase==='post'));
    await noVictory();console.log('PASS',reload?'T08 reload during saved pause':'T09 close after result');
  }

  await start('p2_07_a');
  const initial=(await disk()).items.contract_scroll;
  await failSave();await noVictory();
  await checkStoryRetry('prologuePart2Content');
  assert.equal((await disk()).items.contract_scroll,initial);
  await retry();await advance().waitFor();
  assert.equal(await page.locator('#battleOutcomeRewards span').count(),1);
  assert.match(await page.locator('#battleRewardItems').innerText(),/契約書 ×1/);
  onceEach(await trace(),'sound','result','write');
  await shot('scroll');await boot(true);
  await page.evaluate(()=>{clearTutorialUi();openProloguePart2('pb_07');});
  const chapter=await disk();
  assert.equal(chapter.items.contract_scroll,initial+1);
  assert.deepEqual(chapter.prologuePart2.episodes.pb_07.wonBattleIds,['p2_07_a']);
  assert.equal(chapter.prologuePart2.episodes.pb_07.cursor,'pb_07_contract');
  await page.getByRole('button',{name:'契約を確認',exact:true}).tap();
  assert.equal((await disk()).items.contract_scroll,initial+1);
  await noVictory();
  await page.getByRole('button',{name:'契約を見送る'}).tap();
  console.log('PASS T10 one scroll after rollback, retry and restart');

  await start('stella');
  const baseline=await disk();await failSave();await noVictory();
  assert(await page.locator('#battleOutcome.is-save-pending').isVisible());
  assert.deepEqual(await disk(),baseline);
  await retry();await advance().waitFor();
  const mock=await disk();
  assert.equal(mock.progress.tutorial.stepId,'stella_mock_victory');
  for(const key of ['history','items','coins','instances'])assert.deepEqual(mock[key],baseline[key]);
  onceEach(await trace(),'write','sound','result');
  assert.equal(await page.locator('#battleOutcomeRewards span').count(),0);
  await advance().tap();await page.waitForFunction(()=>tutorialCurrentStepId()==='stella_mock_victory');
  console.log('PASS T11 Stella retry, no hunt rewards');

  for(const effect of ['poison','burn','recoil']){
    await start('map');
    await page.evaluate(async effect=>{
      busy=true;startBattleTurn();
      if(effect==='recoil'){
        pHp=1;partyBattle[0].hp=1;
        await performAction(player,enemy,['反動技',1000,'normal','recoil'],true);
        if(eHp<=0)win();
      }else{
        if(effect==='burn')applyKokoroLinkEnemyEffectComponents('single',[{category:'burn',label:'火傷',durationTurns:2,maxHpRatePerTurn:.05}]);
        else{eStatus='poison';ePoisonTurns=1;}
        await finishTurnWithPoison();
      }
    },effect);
    await advance().waitFor();onceEach(await trace(),'write','sound','result');
    assert(!(await trace()).gold);
    assert.equal((await progress())[2],1);
    if(effect==='recoil')assert(await page.evaluate(()=>pHp===0&&eHp===0));
    await advance().tap();
  }
  // The prologue, unlike normal hunts, requires a survivor.
  await start('p2_07_a');
  await page.evaluate(async()=>{
    pHp=1;partyBattle[0].hp=1;pStatus=eStatus='poison';pPoisonTurns=ePoisonTurns=1;
    busy=true;startBattleTurn();await finishTurnWithPoison();
  });
  await noVictory();
  assert.equal((await disk()).prologuePart2.episodes.pb_07.wonBattleIds.length,0);
  assert(await page.getByRole('button',{name:'再挑戦'}).isVisible());
  console.log('PASS T15 T16 poison, burn, recoil and simultaneous KO priorities');

  for(const [speed,credit] of [[1,0],[2,0],[2,10000]]){
    await start('normal');
    await page.evaluate(([speed,credit])=>{
      autoRun=autoNewRun(selectedMap.id,activeHuntRequest.difficultyId,1);
      Object.assign(autoRun,{phase:'fight',request:activeHuntRequest,credit});
      Object.assign(autoRun.settings,{speed,contract:'skip',stopOnNewDex:false});
      autoAct();
    },[speed,credit]);
    await page.waitForFunction(()=>trace.sound?.length);
    const events=await trace();onceEach(events,'result','sound');
    assert.equal((await disk()).history.wins,1);
    if(credit)assert(!events.gold);
    else{
      onceEach(events,'gold');
      const delay=events.result[0]-events.gold[0];
      assert(delay>=1070/speed&&delay<1600/speed,JSON.stringify(events));
    }
    console.log('PASS T17',speed,credit,JSON.stringify(events));
  }
  for(const mode of ['retreat','defeat']){
    await start('map');
    await page.evaluate(mode=>{if(mode==='retreat')runAway();else losePartyBattle();},mode);
    await page.locator('#battleOutcome.is-'+mode).waitFor();
    await noVictory();
    const events=await trace();
    onceEach(events,'audio-'+mode);
    assert.deepEqual(Object.keys(events).filter(k=>k.startsWith('audio-')),['audio-'+mode]);
    assert.equal((await disk()).mapStories.grassland_whose.resume.phase,'pre');
  }
  console.log('PASS T18 retreat and defeat');

  for(const mode of ['screen','new','identity']){
    await start('map');
    await page.evaluate(mode=>{
      eHp=0;win();
      if(mode==='screen'){show('home');show('battle');}
      if(mode==='new')newTestBattle('normal');
      if(mode==='identity'){
        const fn=MonsterProfiles.current;
        window.restoreProfile=()=>{MonsterProfiles.current=fn;};
        MonsterProfiles.current=()=>({...fn(),id:'other-test-profile'});
      }
    },mode);
    await page.waitForTimeout(1050);
    if(mode==='identity')await page.evaluate(()=>restoreProfile());
    await noVictory();
  }
  await start('map');
  await page.evaluate(()=>{eHp=0;win();});
  assert.equal(await page.evaluate(()=>MonsterProfiles.switchTo(2)),false);
  await advance().waitFor();
  await Promise.all([page.waitForEvent('load'),page.evaluate(()=>MonsterProfiles.switchTo(2))]);
  assert.equal(await page.evaluate(()=>MonsterProfiles.slot()),2);
  assert(await page.locator('#battleOutcome').isHidden());
  await Promise.all([page.waitForEvent('load'),page.evaluate(()=>MonsterProfiles.switchTo(1))]);
  await boot(true);
  console.log('PASS T19 leave/re-enter, new match, identity guard and actual profile switch');

  for(const repeat of [false,true]){
    await start('traits',repeat);
    const reward=await page.evaluate(repeat=>{
      const e=mapStoryEpisode('gl_01');return repeat?e.repeatReward:e.firstReward;
    },repeat);
    const before=await disk();
    await page.evaluate(()=>{eHp=0;win();win();});
    await advance().waitFor();
    const after=await disk();
    const gain=after.instances[0].exp-before.instances[0].exp;
    assert(gain>reward.exp);assert(after.coins-before.coins>reward.coins);
    assert.equal(after.instances[1].level,before.instances[2].level);
    assert.equal(after.instances[1].exp,0);
    assert.deepEqual(after.instances[2],before.instances[2]);
    assert.equal(Number(await page.locator('#battleRewardCoins strong').textContent()),after.coins-before.coins);
    const detail=await page.locator('#battleOutcomeNote').innerText();
    assert.deepEqual([...detail.matchAll(/EXP \+(\d+)/g)].map(m=>Number(m[1])),[gain,2]);
    assert.equal((await progress())[2],repeat?2:1);
    console.log('PASS T21',repeat?'repeat':'first',detail,after.coins-before.coins);
    await advance().tap();
  }
  await start('quest');await attack();
  await page.locator('[data-mq-result=corridor]').waitFor();
  assert.match(await page.locator('#battleOutcomeEyebrow').innerText(),/QUEST CLEAR/);
  assert.equal(await page.locator('.br-contract').count(),0);assert.equal(await advance().count(),0);
  onceEach(await trace(),'result','sound','gold');
  console.log('PASS T22 ordinary contract and quest result UI');

  await start('map');
  await page.evaluate(()=>{
    const original=showBattleOutcome;
    showBattleOutcome=()=>{showBattleOutcome=original;throw Error('injected result fault');};
    eHp=0;win();
  });
  await advance().waitFor();
  const committed=await progress();
  await page.evaluate(()=>{win();retryNormalVictorySave();});
  await advance().tap();assert.deepEqual(await progress(),committed);
  console.log('PASS post-commit display failure cannot replay the reward');
  assert.deepEqual(errors,[]);
}finally{
  if(out&&page&&!page.isClosed())await page.screenshot({path:out+'/last.png'}).catch(()=>{});
  await browser?.close();server.kill();
}
