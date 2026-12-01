import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {runtime} from '../tools/balance-audit/runtime.mjs';

const r=runtime(), plain=x=>JSON.parse(JSON.stringify(x)), run=s=>r.run(s);
const directions=['player','enemy','multi-player','multi-enemy','multi-rival'];
// Exercise the real single/multi entry points, card->move mapping, defense,
// hit distribution, secondary effects and logger. Isolate damage coefficients
// (not the skill resolver) so quantitative expectations can be checked exactly.
run(`
async function namedCast({id,unit='slime',direction='player',hp=1000,actorHp=1000,guard=false,barrier=0,miss=false}){
  save=initSave();const multi=direction.startsWith('multi'),p=direction.endsWith('player'),rival=direction==='multi-rival';
  const wielder=by(unit),victim=by('slime');
  player=p?wielder:victim;enemy=p?victim:wielder;
  activeInstance={uid:'test',id:player.id,level:10};activeHuntRequest={enemyLevel:10};activePartyIdx=0;
  pHp=p||rival?1000:hp;eHp=p?hp:1000;partyBattle=[{hp:pHp}];
  playerMaxHp=enemyMaxHp=()=>1000;pAtk=eAtk=1;pGuard=eGuard=pAquaShield=eAquaShield=pFlareCharge=eFlareCharge=false;
  pStatus=eStatus=null;pPoisonTurns=ePoisonTurns=pParalysisTurns=eParalysisTurns=pConfusionTurns=eConfusionTurns=pSleepTurns=eSleepTurns=0;
  const entry=(id,mon,hp)=>({id,kind:'enemy',mon,hp,maxHp:1000,level:10,attack:1,guard:false,aquaShield:false,flareCharge:false,
    poisonTurns:0,paralysisTurns:0,confusionTurns:0,sleepTurns:0,freezeTurns:0,alive:true});
  const a=entry('a',enemy,eHp),b=entry('b',victim,hp);multiBattle={active:multi,enemies:[a,b]};
  const actor=tacticalCombatant(p,multi&&!p?a:null);
  const target=tacticalCombatant(!p&&!rival,multi&&(p||rival)?(rival?b:a):null);
  actor.hp=actorHp;target.guard=guard;
  const link=barrier?{barrierRemaining:barrier}:null;
  let random=0;Math.random=()=>{random++;return .25;};
  typeEff=battleStatDamageMultiplier=playerAttackInstanceMultiplier=enemyDifficultyAttackMultiplier=huntMapAttackMultiplier=enemyKokoroLinkAttackMultiplier=()=>1;
  kokoroLinkMovePowerMultiplierFor=()=>({multiplier:1});consumeKokoroLinkPenetration=()=>({rate:0});enemyKokoroLinkMisses=()=>miss;
  playerKokoroLinkChance=x=>({chance:x});applyPlayerKokoroLinkLifeSteal=()=>'';kokoroLinkEffectForInstance=()=>link;
  const events=[];globalThis.battleHpResult=(id,before,after,detail)=>events.push({id,before,after,detail});
  const move=skillToMove(id),before=JSON.stringify(move),snapshot=JSON.stringify(SKILL_BY_ID[id]);
  document.getElementById('log').innerHTML='';
  if(multi)await performMultiAttack(p?{kind:'player'}:a,p?a:rival?b:{kind:'player'},move);
  else await doAttack(p?player:enemy,p?enemy:player,move,p);
  if(before!==JSON.stringify(move)||snapshot!==JSON.stringify(SKILL_BY_ID[id]))throw Error('mutated card: '+id);
  const state=c=>[c.hp,c.attack,c.guard,c.shield,c.charge,c.status,c.poison,c.paralysis,c.confusion,c.sleep,c.freeze];
  return {actor:state(actor),target:state(target),events,random,log:document.getElementById('log').innerHTML};
}
`);
const cast=async(id,unit,direction,hp,options={})=>plain(await run('namedCast('+JSON.stringify({id,unit,direction,hp,...options})+')'));
const ids=plain(run('SKILL110_CATALOG.map(s=>s.id)'));assert.equal(ids.length,110);
// Golden digest recorded against unmodified 4ac338d: all 110 skills, five
// directions; includes per-hit UI events, RNG calls, HTML log and battle state.
const baseline=createHash('sha256');
for(const id of ids)for(const d of directions)baseline.update(JSON.stringify(await cast(id,'slime',d,500))+'\n');
assert.equal(baseline.digest('hex'),'b6f1e85e9cf238557aa3ae4b273d58067815c9dc625da93883223e2379d079c9','nonmatching actors must produce the pre-change results');

const scopes={
 s110_092:['orcana','orca_stream','orca_abyss'],s110_096:['false_dragon_alfa'],
 s110_099:['nemesion','doom_nemesion'],s110_103:['elixion'],
 s110_104:['alchemion','kimeragna','kimeragna_apex','galdra','elixion'],
 s110_105:['nemesion','doom_nemesion'],s110_106:['character_vera_3','character_vera_4','character_vera_5']
};
assert.deepEqual(plain(run('Object.keys(SKILL_NAMED_BONUSES)')).sort(),Object.keys(scopes).sort());
for(const [id,units] of Object.entries(scopes)){
  assert.deepEqual(plain(run(`M.filter(m=>matchesNamedSkillScope('${id}',m)).map(m=>m.id)`)).sort(),units.slice().sort(),id);
}
assert.equal(run("matchesNamedSkillScope('s110_106',{entityKind:'character',name:'星冠のヴェーラ'})"),true);
assert.equal(run("matchesNamedSkillScope('s110_106',{entityKind:'monster',name:'星冠のヴェーラ'})"),false);
assert.equal(run("matchesNamedSkillScope('s110_103',{entityKind:'character',name:'エリクシオン'})"),false);

for(const d of directions){
  for(const [id,units] of Object.entries(scopes))for(const unit of units){
    const ref=await cast(id,'slime',d,1000),out=await cast(id,unit,d,1000);
    const name=run(`by('${unit}').name`);
    const applied=name+'の名が、技の力を引き出した！';
    assert.equal(out.log.split(applied).length-1,1,id+' '+unit+' '+d);
    assert.equal(out.random,ref.random,id+' extra RNG');
    if(id==='s110_092'){
      for(const hp of [1000,17,1]){
        const out=await cast(id,unit,d,hp,{actorHp:700});
        const lost=hp-out.target[0],healed=Math.floor(lost*.3);
        assert.equal(out.actor[0],700+healed);
        assert.deepEqual(out.events.filter(e=>e.detail.label==='吸収').map(e=>e.after-e.before),[healed]);
        assert.equal((await cast(id,'slime',d,hp,{actorHp:700})).actor[0],700);
      }
    }else if(id==='s110_104'||id==='s110_105'){
      const recoil=id==='s110_104'?75:0,base=id==='s110_104'?150:100;
      const assertRecoil=(result,amount)=>{
        assert.equal(result.actor[0],1000-amount);
        assert.deepEqual(result.events.filter(e=>e.detail.label==='反動').map(e=>e.before-e.after),amount?[amount]:[]);
        assert.equal(result.log.includes('反動'),amount>0);
      };
      assertRecoil(out,recoil);assertRecoil(ref,base);
      if(!d.endsWith('player')){
        const missed=await cast(id,unit,d,1000,{miss:true});
        assertRecoil(missed,recoil);assert.equal(missed.target[0],1000);
        assert.equal(missed.log.split(applied).length-1,1);
      }
    }else if(id==='s110_096'){
      const defended={guard:true,barrier:40};
      const piercing=await cast(id,unit,d,1000,defended);
      const ordinary=await cast(id,'slime',d,1000,defended);
      assert.equal(piercing.target[0],out.target[0]);assert(ordinary.target[0]>piercing.target[0]);
      assert.equal(piercing.events.find(e=>e.detail.impact).detail.barrier,0);
      if(d==='enemy'||d==='multi-enemy')assert.equal(ordinary.events.find(e=>e.detail.impact).detail.barrier,40);
    }else if(id==='s110_106'){
      assert.deepEqual(out.events.filter(e=>e.detail.impact).map(e=>e.detail.damage),[74,73,73]);
      assert.deepEqual(out.events.filter(e=>e.detail.label==='反動').map(e=>e.before-e.after),[80]);
      const ko=await cast(id,unit,d,75);
      assert.equal(ko.events.filter(e=>e.detail.impact).length,2);assert.equal(ko.target[0],0);assert.equal(ko.actor[0],920);
    }else{
      for(const hp of [1000,500,1]){
        const result=await cast(id,unit,d,hp),expected=id==='s110_103'?(135+2.25)*1.3:(108+2.25)*(1+.3*hp/1000);
        assert.deepEqual(result.events.filter(e=>e.detail.impact).map(e=>e.detail.damage),[Math.floor(expected)],id+' hp='+hp);
        assert.equal(result.actor[0],1000);assert.equal(result.actor[1],1);
      }
    }
  }
  for(const [id,unit] of [['s110_099','nemes'],['s110_099','nemesia'],['s110_106','character_regus_4'],['s110_096','ashleia'],['s110_096','morglum'],['s110_105','nemes'],['s110_105','nemesia'],['s110_092','aquaron'],['s110_104','doom_nemesion']]){
    const out=await cast(id,unit,d,500),ref=await cast(id,'slime',d,500);
    assert.deepEqual(out.events,ref.events);assert.deepEqual(out.actor,ref.actor);assert.deepEqual(out.target,ref.target);
    assert(!out.log.includes('技の力を引き出した'));assert.equal(out.random,ref.random);
  }
}
console.log('PASS named wielders: seven exact rosters, future names/kinds, all seven effects in five directions; 550 unchanged pre-feature outcomes (state, hit events, RNG and logs).');
