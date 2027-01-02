import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const server=spawn(process.execPath,['scripts/dev-server.mjs','--host','127.0.0.1','--port','0'],{stdio:['ignore','pipe','inherit']});
const evidence=process.env.ICE_UI_EVIDENCE;
if(evidence)fs.mkdirSync(evidence,{recursive:true});
let browser;
try{
  const url=await new Promise((resolve,reject)=>{
    server.stdout.once('data',data=>{
      const host=String(data).match(/127\.0\.0\.1:\d+/)?.[0];
      if(host)resolve('http://'+host+'/?legacy=1');else reject(new Error(String(data)));
    });
    server.once('error',reject);server.once('exit',code=>reject(new Error('Dev server exited: '+code)));
  });
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  for(const width of [320,360,412]){
    const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    await page.goto(url);
    await page.locator('#titleScreen').dblclick();
    await page.locator('#titleScreen').waitFor({state:'detached'});
    const uid=await page.evaluate(()=>{
      clearTutorialUi();save=initSave();save.progress.tutorial=tutorialSaveDefaults({legacy:true});
      for(const k of Object.keys(save.progress.tutorial.guides))save.progress.tutorial.guides[k]=true;
      const golem=addInstance('icegolem',10);save.party=[golem.uid];save.contractor.pendingRankUps=[];
      clearTimeout(contractorRankUpTimer);document.getElementById('contractorRankUpOverlay').classList.add('hidden');
      showTypeChart();return golem.uid;
    });
    assert.match(await page.locator('#typeBasicChart h2').innerText(),/基本6属性/);
    const rows=await page.locator('#typeBasicChart .tw-item').evaluateAll(items=>items.map(row=>[...row.querySelectorAll('.tw-type')].map(el=>el.textContent)));
    assert.deepEqual(rows,[['火','氷','水'],['氷','森','火'],['森','風','氷'],['風','雷','森'],['雷','水','風'],['水','火','雷']]);
    assert(await page.locator('#typeBasicChart').evaluate(el=>{
      const {left,right}=el.getBoundingClientRect();
      return document.documentElement.scrollWidth<=innerWidth&&left>=0&&right<=innerWidth&&
        [...el.querySelectorAll('.tw-item')].every((row,i,rows)=>{
          const bounds=row.getBoundingClientRect();
          return bounds.left>=left&&bounds.right<=right&&row.scrollWidth<=row.clientWidth+1&&
            (!i||rows[i-1].getBoundingClientRect().bottom<=bounds.top);
        });
    }),`${width}px six-row chart fits portrait width`);
    const note=page.locator('#typeNeutralNote');
    assert.equal(await note.textContent(),'表にない組み合わせは等倍（×1.0）。無属性は、攻撃でも防御でも有利・不利がありません。');
    if(width>=360){
      const lines=await note.evaluate(el=>{
        const range=document.createRange();range.selectNodeContents(el);
        const rects=[...range.getClientRects()];
        return rects.every(r=>r.left>=0&&r.right<=innerWidth&&r.bottom<=el.getBoundingClientRect().bottom+1)
          ? new Set(rects.map(r=>r.top)).size : Infinity;
      });
      assert(lines>0&&lines<=2,`${width}px neutral legend: ${lines} lines`);
    }
    const mismatches=await page.evaluate(()=>{
      const pairs=new Map([['dragon/dragon',1.2]]);
      for(const row of document.querySelectorAll('#typeChartList .tw-item')){
        const [attack,strong,weak]=[...row.querySelectorAll('.tw-type')].map(el=>el.classList[1]);
        pairs.set(attack+'/'+strong,1.5);pairs.set(attack+'/'+weak,0.7);
      }
      const types=['fire','ice','grass','wind','thunder','water','light','dark','star','dragon','normal'];
      return types.flatMap(a=>types.filter(b=>typeEff(a,[b])!==(pairs.get(a+'/'+b)??1)).map(b=>[a,b]));
    });
    assert.deepEqual(mismatches,[],'all 121 displayed or implicit matchups agree with combat');
    if(evidence)await page.screenshot({path:`${evidence}/chart-${width}.png`});
    await page.evaluate(()=>{show('dex');showDexDetail('icegolem');});
    assert.equal(await page.locator('#dexDetail .type-chip--ice').first().textContent(),'氷');
    await page.evaluate(uid=>{show('party');openMonsterStatus(uid);},uid);
    assert.equal(await page.locator('#monsterStatus .status-chips .type-chip--ice').textContent(),'氷');
    assert.match(await page.locator('#monsterStatus .status-skill:has(.status-dot.ice)').first().innerText(),/氷の拳/);
    await page.evaluate(uid=>{closeMonsterStatus(false);openSkillEdit(uid);},uid);
    assert.equal(await page.locator('#skillTypeFilter option[value=ice]').textContent(),'氷');
    await page.evaluate(()=>{show('skillDex');document.getElementById('skillDexType').value='ice';renderSkillDex();});
    assert.deepEqual(await page.locator('#skillDexList [data-skill-dex-id]').evaluateAll(cards=>cards.map(card=>card.dataset.skillDexId)),['s110_055','s110_057']);
    for(const [id,name] of [['s110_055','氷の拳'],['s110_057','氷塊拳']]){
      const card=page.locator(`#skillDexList [data-skill-dex-id=${id}]`);
      const label=await card.innerText();
      assert(label.includes(name));
      assert.equal(await card.locator('.type-chip--ice').textContent(),'氷');
      assert.equal(await card.locator('.tcg-card').evaluate(el=>el.style.getPropertyValue('--art-color')),'#bfefff');
    }
    assert.deepEqual(await page.evaluate(()=>[SKILL_ART_KANJI.ice,typeChip('ice'),battleSkillEffectProfile(skillToMove('s110_055')).elements,battleSkillEffectProfile(skillToMove('s110_057')).elements,SKILL_DEX_TYPE_ORDER[SKILL_DEX_TYPE_ORDER.indexOf('water')+1]]),['氷','<span class="type-chip type-chip--ice">氷</span>',['ice'],['ice'],'ice']);
    await page.evaluate(()=>{
      endPartyRecovery();prepareBattleParty();selectedMap=MAPS[0];enemy=by('grassbeat');
      activeHuntRequest=createHuntRequest(selectedMap,enemy,'normal',[],{allowOvertier:false});
      activeHuntRequest.battleMode='single';beginChosenBattle(selectedMap.id,enemy.id,'normal',activeHuntRequest);show('battle');
      pFreezeTurns=1;update();
    });
    assert.equal(await page.locator('#pInfo .type-chip--ice').textContent(),'氷');
    assert.match(await page.locator('#pBattleStatus .status-chip--freeze').textContent(),/^凍結 1$/);
    assert.match(await page.evaluate(()=>statusHtml(null,0,0,0,0,false,false,1)),/凍結 1/);
    if(width===360||width===412){
      await page.setViewportSize({width,height:width===360?640:780});
      await page.evaluate(()=>{
        clearTutorialUi();showTypeChart();
        prologueV2Segment={rowId:'e04-032',...PROLOGUE_V2_SEGMENTS['e04-032']};
        startTutorialFlow(TUTORIAL_MAIN_FLOW_ID,{stepId:'stella_type_basic',persist:true});
        tutorialPresentation.writer?.finish();
      });
      await page.waitForFunction(()=>{
        const el=document.querySelector('#typeBasicChart.tutorial-target-active');
        if(!el)return false;
        const r=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      },null,{timeout:4500});
    }
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`Ice UI ${width}px: six matchup rows, portrait fit, Ice Golem dex/status/battle, skill filters/card/effect and freeze badge passed.`);
  }
}finally{await browser?.close();server.kill();}
