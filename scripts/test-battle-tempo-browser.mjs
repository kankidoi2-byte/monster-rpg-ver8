import {enterTitle} from './prologue-e2e/evidence.mjs';
// Exercise the real turn, Canvas and input lock. Only the match-up is fixed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

const evidence=process.env.BATTLE_TEMPO_EVIDENCE;
if(evidence)fs.mkdirSync(evidence,{recursive:true});
const server=spawn(process.execPath,['scripts/dev-server.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  const [ready]=await once(server.stdout,'data');
  const origin='http://'+String(ready).match(/127\.0\.0\.1:\d+/)[0];
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/?legacy=1');
  await enterTitle(page);
  const shot=async name=>{if(evidence)await page.screenshot({path:evidence+'/'+name+'.png'});};
  await page.evaluate(()=>{
    clearTutorialUi();save=initSave();completeTutorial();
    for(const k of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[k]=true;
    save.contractor.pendingRankUps=[];clearTimeout(contractorRankUpTimer);
    document.getElementById('contractorRankUpOverlay').classList.add('hidden');
    save.instances=[];save.party=[];
    for(const id of ['freigal','aquaron','volteck']){
      const ins=addInstance(id,12);save.party.push(ins.uid);save.equippedSkills[ins.uid]=['s110_001'];
    }
    saveGame();show('home');
    const motion=playBattleSkillMotion,engine=startBattleSkillEffect,execute=turn;
    const render=renderBattleInputState;
    renderBattleInputState=()=>{
      render();
      if(!busy&&window.startTime&&!window.unlockTime)window.unlockTime=performance.now();
    };
    playBattleSkillMotion=async(...args)=>{
      const animated=await motion(...args);
      window.hits.push([args[0],animated,Math.round(performance.now()-window.startTime)]);
      return animated;
    };
    startBattleSkillEffect=options=>{
      const fx=engine(options);
      fx.tail.then(()=>window.tails.push(options.source.id));
      return fx;
    };
    turn=async i=>{
      window.unlockTime=0;window.startTime=performance.now();
      await execute(i);
      window.elapsed=(window.unlockTime||performance.now())-window.startTime;
      autoClearTimer();
    };
    window.startFixture=({first=true,speed=1,ko=false,multi=false}={})=>{
      autoClearTimer();autoRun=null;
      endPartyRecovery();prepareBattleParty();selectedMap=MAPS[0];enemy=by('grassbeat');
      activeHuntRequest=createHuntRequest(selectedMap,enemy,'normal',[],{allowOvertier:false});
      activeHuntRequest.battleMode='single';activeHuntRequest.enemyLevel=12;activeHuntRequest.enemyHp=maxHp(enemy,12);
      beginChosenBattle(selectedMap.id,enemy.id,'normal',activeHuntRequest);
      if(multi){activeHuntRequest.secondEnemyId='aquaron';activeHuntRequest.battleMode='three_way';beginThreeWayBattle();}
      show('battle');
      enemy={...enemy,mapStoryFixedMoves:true,moves:[skillToMove('s110_001')]};
      enemyKokoroLinkSpeed=()=>first?1:99999;
      if(ko)eHp=1;
      if(speed===2){
        autoRun=autoNewRun(selectedMap.id,activeHuntRequest.difficultyId,1);
        Object.assign(autoRun,{phase:'fight',request:activeHuntRequest});
        autoRun.settings.speed=2;
      }
      window.hits=[];window.tails=[];window.elapsed=0;
      update();renderSkillButtons();renderBattleInputState();
    };
  });
  assert(!await page.evaluate(()=>getComputedStyle(document.querySelector('#home')).fontFamily.includes('Kaisei')));
  const start=options=>page.evaluate(o=>window.startFixture(o),options);
  const tapSkill=async()=>{
    await page.locator('#battleSkillButton').tap();
    await page.locator('#commands .skill-button').filter({hasText:'一撃'}).first().tap();
  };
  const run=async(first,speed,capture=false)=>{
    await start({first,speed});
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    if(speed===1)await tapSkill();
    else await page.evaluate(()=>{autoClearTimer();void turn(0);});
    if(capture){
      await page.waitForSelector('#renewalBanner.on.ally');
      assert(await page.locator('#renewalBanner').evaluate(el=>{
        const r=el.getBoundingClientRect(),a=el.parentElement.getBoundingClientRect();
        return Math.abs(r.width-a.width)<1&&el.querySelector('b').textContent==='一撃';
      }));
      await page.waitForTimeout(410);
      await shot('01-skill');
      await page.waitForFunction(()=>parseFloat(eHpTrail.style.width)>parseFloat(eHpBar.style.width)&&parseInt(eHpText.textContent)<enemyMaxHp()&&parseInt(eHpText.textContent)>eHp);
      assert.deepEqual(await page.evaluate(()=>[getComputedStyle(eHpTrail).backgroundColor,getComputedStyle(eHpTrail).transitionDuration]),['rgb(255, 218, 85)','0s']);
      assert(await page.locator('#renewalBanner.on.ally').isVisible());
      assert(!await page.locator('#renewalMessages').isVisible());
      await page.waitForTimeout(80);
      await shot('02-hp');
    }
    await page.waitForFunction(()=>window.elapsed>0);
    const result=await page.evaluate(()=>({ms:Math.round(window.elapsed),hits,tails,busy,canvases:document.querySelectorAll('#battle canvas:not(.battle-idle-video)').length,
      hp:parseInt(eHpText.textContent),eHp,trail:eHpTrail.style.width,bar:eHpBar.style.width}));
    console.log(page.viewportSize(),speed,result);
    assert.deepEqual(result.hits.map(r=>r.slice(0,2)),first?[['pVis',true],['eVis',true]]:[['eVis',true],['pVis',true]]);
    assert.deepEqual(result.tails,result.hits.map(r=>r[0]));
    assert.equal(result.canvases,0);assert.equal(result.busy,false);
    assert.equal(result.hp,result.eHp);assert.equal(result.trail,result.bar);
    return result.ms;
  };
  const singles=[];
  for(const [width,height] of [[360,780],[393,873],[430,932]]){
    await page.setViewportSize({width,height});
    for(const first of [true,false])singles.push(await run(first,1,width===360&&first));
  }
  await page.setViewportSize({width:360,height:780});
  const doubles=[await run(true,2),await run(false,2)];
  const mean=arr=>arr.reduce((a,b)=>a+b,0)/arr.length;
  console.log('single / double',singles,doubles);
  // Allow for scheduling jitter on shared runners.
  assert(mean(singles)>=4000&&mean(singles)<4700);
  assert(Math.abs(mean(doubles)/mean(singles)-.5)<.07);
  // Use exact boundaries, including 50% and 20%.
  const colors=await page.evaluate(()=>[51,50,21,20].map(hp=>{
    renderBattleHpAtImpact({...battleCombatants()[1],max:100},hp);
    return getComputedStyle(eHpBar).backgroundColor;
  }));
  assert.deepEqual(colors,['rgb(89, 213, 153)','rgb(234, 180, 47)','rgb(234, 180, 47)','rgb(255, 83, 83)']);
  await start({multi:true});
  await page.evaluate(()=>{
    for(const entry of multiBattle.enemies)entry.mon={...entry.mon,mapStoryFixedMoves:true,moves:[skillToMove('s110_001')]};
    combatRandom=()=>.3;
  });
  await tapSkill();
  await page.waitForFunction(()=>!busy&&battleTurnCount===1);
  const three=await page.evaluate(()=>({hits,tails,remaining:aliveMultiEnemies().length}));
  assert.deepEqual(three.hits.map(h=>h[1]),[true,true,true]);
  assert.deepEqual(three.tails.slice().sort(),['enemy_aVis','enemy_bVis','pVis']);
  assert.equal(three.remaining,2);
  console.log('PASS three-way',three);
  await start({first:false});
  await page.evaluate(()=>{pHp=partyBattle[0].hp=1;update();});
  await tapSkill();
  await page.waitForSelector('#pBattleSlot.br-falling');
  // Two reserves are alive, so the player picks who comes out next.
  await page.waitForFunction(()=>!!faintSwitchPending||(!busy&&activePartyIdx===1));
  await page.evaluate(()=>{if(faintSwitchPending)selectFaintSwitchTarget(1);});
  await page.waitForFunction(()=>!busy&&activePartyIdx===1);
  assert.equal(await page.locator('#pBattleSlot.br-ko,#renewalBanner.win.on').count(),0);
  assert.equal(await page.evaluate(()=>hits.length),1,'reserve does not inherit action');
  await page.evaluate(()=>{window.bossDone=false;playBossCaution(by('icegolem'),()=>window.bossDone=true);});
  await page.waitForSelector('#bossCautionOverlay.active');
  await page.waitForFunction(()=>window.bossDone&&!bossCautionPlaying);
  await page.emulateMedia({reducedMotion:'reduce'});
  await start();
  await page.evaluate(()=>{
    window.strips=[];
    const el=document.getElementById('renewalBanner');
    new MutationObserver(records=>{
      if(records.some(r=>r.type==='childList')&&el.classList.contains('on')){
        strips.push([el.querySelector('b').textContent,performance.now()]);
      }
    }).observe(el,{childList:true});
    // Resolve two linked conditions together. Their notices must play in order.
    applyKokoroLinkEnemyEffectComponents('single',[
      {category:'burn',label:'火傷',durationTurns:2,maxHpRatePerTurn:.05},
      {category:'poison',label:'毒',durationTurns:2,maxHpRatePerTurn:.05}
    ]);
    update();
  });
  await page.waitForSelector('#renewalBanner.on.status');
  assert(await page.locator('#eBattleStatus .status-chip--burn').isVisible());
  await page.waitForFunction(()=>strips.length===2&&!document.querySelector('#renewalBanner.on'));
  await page.evaluate(()=>{busy=true;startBattleTurn();void performAction(player,enemy,skillToMove('s110_055'),true).then(()=>finishTurnWithPoison());});
  await page.waitForSelector('#renewalBanner.on.ally');
  assert.equal(await page.locator('#battle canvas:not(.battle-idle-video)').count(),0);
  await page.waitForFunction(()=>!busy);
  const states=await page.evaluate(()=>({strips,number:parseInt(eHpText.textContent),hp:eHp}));
  console.log('PASS status sequence, turn damage and reduced motion',states);
  assert.deepEqual(states.strips.map(x=>x[0]),['やけどになった','毒になった','氷の拳','効果は抜群だ！','やけど・毒のダメージ']);
  assert.equal(states.number,states.hp);
  assert(states.strips.slice(1).every((x,i)=>x[1]-states.strips[i][1]>=630));
  await page.emulateMedia({reducedMotion:'no-preference'});
  await start({ko:true});
  await page.evaluate(()=>{
    window.koTimes={};
    const slot=document.getElementById('eBattleSlot');
    new MutationObserver(()=>{
      if(slot.classList.contains('br-falling'))koTimes.flash??=performance.now();
      if(slot.classList.contains('br-ko'))koTimes.down??=performance.now();
    }).observe(slot,{attributes:true,attributeFilter:['class']});
  });
  await tapSkill();
  await page.waitForSelector('#eBattleSlot.br-falling');
  assert(await page.locator('.br-sparks i').count()>0);
  await page.waitForSelector('#renewalBanner.on.win');
  assert.equal(await page.locator('#renewalBanner').innerText(),'勝負に勝った！');
  assert(await page.locator('#battleOutcome').isHidden());
  await page.waitForTimeout(250);await shot('03-victory');
  await page.waitForSelector('#battleOutcome:not(.hidden)');
  assert(!await page.locator('#renewalBanner').isVisible());
  assert.deepEqual(await page.evaluate(()=>strips.slice(-2).map(x=>x[0])),['一撃','勝負に勝った！']);
  assert(!(await page.locator('#battle').innerText()).includes('を倒した！'));
  assert(await page.locator('#battleOutcomeTitle').evaluate(el=>getComputedStyle(el).fontFamily.includes('Kaisei Opti')));
  const timing=await page.evaluate(()=>[koTimes.down-koTimes.flash,strips.at(-1)[1]-koTimes.down,performance.now()-strips.at(-1)[1]]);
  console.log('PASS victory sequence (flash + sink, pause, gold to outcome)',timing);
  assert(timing[0]>=950&&timing[1]>=230&&timing[2]>=1070);
  assert.deepEqual(errors,[]);
}finally{await browser?.close();server.kill();}
