import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {webcrypto} from 'node:crypto';
const store=new Map(),requests=[],callbacks={};let tick,now=0;
const TestDate=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
const p={id:webcrypto.randomUUID(),token:'private-profile-token',name:'テスト',consent:false};
const ctx=vm.createContext({crypto:webcrypto,console,Date:TestDate,AbortController,setTimeout,clearTimeout,navigator:{userAgentData:{getHighEntropyValues:async keys=>{assert.deepEqual(Array.from(keys),['model']);return {model:'SCG30'};}}},MonsterProfiles:{current:()=>p},save:{party:['unit'],instances:[{uid:'unit',id:'freigal',level:5}],equippedSkills:{unit:['skill_test']},history:{wins:3},progress:{tutorial:{stepId:'first_step',completed:false}}},selectedMap:{id:'grassland'},activeHuntRequest:{difficultyId:'normal'},battleTurnCount:4,multiBattle:null,enemy:{id:'slime'},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},document:{visibilityState:'visible',getElementById:()=>null,addEventListener:(k,v)=>callbacks[k]=v},addEventListener:(k,v)=>callbacks[k]=v,setInterval:f=>{tick=f;return 1;},show:()=>{},showBattleOutcome:()=>{},fetch:async(url,options)=>{requests.push({url,options});return {ok:true};}});
vm.runInContext(fs.readFileSync(new URL('../js/analytics.js',import.meta.url),'utf8'),ctx);
ctx.MonsterAnalytics.start();await new Promise(r=>setImmediate(r));
assert.equal(requests.length,1,'startup reports even with legacy consent=false');
assert.equal(JSON.parse(requests[0].options.body).events[0].type,'session_start');
assert(!Object.hasOwn(JSON.parse(requests[0].options.body),'name'));
now=10000;ctx.show('home');ctx.showBattleOutcome({kind:'victory'});await new Promise(r=>setImmediate(r));
const batch=JSON.parse(requests.at(-1).options.body);
const battle=batch.events.find(e=>e.type==='battle_result');
assert.equal(battle.data.party[0].skills[0],'skill_test');assert.equal(battle.data.map,'grassland');assert.equal(batch.device.model,'SCG30');
assert(!('save' in batch));assert.equal(requests[0].options.credentials,'omit');
assert(!requests.some(r=>r.options.body.includes('RECORDS_READ_KEY')));
assert.equal(requests[0].url,'https://monster-battle-records.kanki-doi-2.chatgpt.site/api/events');
now=20000;ctx.fetch=async()=>{throw Error('offline');};ctx.show('party');tick();await new Promise(r=>setImmediate(r));
const pending=JSON.parse(store.get(`mb_analytics_queue_${p.id}`));assert(pending.some(e=>e.type==='screen'&&e.data.screen==='party'),'offline queue retains activity');
ctx.fetch=async(url,options)=>{requests.push({url,options});return {ok:true};};now+=30000;tick();await new Promise(r=>setImmediate(r));
assert.equal(JSON.parse(store.get(`mb_analytics_queue_${p.id}`)).length,0,'successful retry drains queue');
const countBeforeOff=requests.length;
ctx.show('party');ctx.MonsterAnalytics.setEnabled(false);
ctx.showBattleOutcome({kind:'victory'});ctx.show('home');now+=30000;tick();callbacks.pagehide();
await new Promise(r=>setImmediate(r));
assert.equal(requests.length,countBeforeOff);assert(!store.has(`mb_analytics_queue_${p.id}`));
ctx.MonsterAnalytics.setEnabled(true);await new Promise(r=>setImmediate(r));
assert.deepEqual(JSON.parse(requests.at(-1).options.body).events.map(e=>e.type),['session_start']);
const count=requests.length;ctx.MonsterProfiles.current=()=>null;tick();assert.equal(requests.length,count,'no upload without valid profile');
console.log('Automatic analytics: startup, legacy OFF, payload bounds, unnamed payload, offline queue and retry PASS');

// Deterministic time, network and shared-storage regressions. No external requests.
const source=fs.readFileSync(new URL('../js/analytics.js',import.meta.url),'utf8');
const drain=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
function tab(shared=new Map(),locks){
  let now=0,next=0,interval;const timers=new Map(),listeners={},calls=[];
  const user={id:'shared-profile',token:'test-token',name:'test'};
  const c=vm.createContext({
    crypto:webcrypto,AbortController,console,navigator:{locks},
    Date:class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}},
    selectedMap:{id:'test-map'},MonsterProfiles:{current:()=>user},save:{instances:[],history:{},progress:{}},
    localStorage:{getItem:k=>shared.get(k)??null,setItem:(k,v)=>shared.set(k,v)},
    document:{visibilityState:'visible',addEventListener:(k,f)=>listeners[k]=f},
    addEventListener:(k,f)=>listeners[k]=f,
    setInterval:f=>{interval=f;return 1;},
    setTimeout:(f,ms)=>{timers.set(++next,{f,at:now+ms});return next;},
    clearTimeout:id=>timers.delete(id),show(){},showBattleOutcome(){},
    fetch:(url,options)=>{calls.push({url,options,at:now});return Promise.reject(Error('offline'));},
  });
  vm.runInContext(source,c);
  return {c,calls,shared,listeners,get queue(){return JSON.parse(shared.get('mb_analytics_queue_shared-profile')||'[]');},
    async start(){c.MonsterAnalytics.start();await drain();},
    async advance(ms){now+=ms;for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.f();}await drain();},
    async tick(){interval();await drain();},
    async screen(name){c.show(name);await drain();},
    async visibility(value){c.document.visibilityState=value;listeners.visibilitychange();await drain();},
    async input(type='pointerdown'){listeners[type]();await drain();},
    async battle(){c.showBattleOutcome({kind:'victory'});await drain();},
    async pagehide(){listeners.pagehide();await drain();},
    success(){c.fetch=(url,options)=>{calls.push({url,options,at:now});return Promise.resolve({ok:true});};},
  };
}
{
  const t=tab();t.c.fetch=(url,options)=>{t.calls.push({url,options});return new Promise(()=>{});};
  await t.start();assert.equal(t.calls.length,1);
  await t.advance(9999);assert.equal(t.calls[0].options.signal.aborted,false);
  await t.advance(1);assert.equal(t.calls[0].options.signal.aborted,true);
  assert(t.queue.length);t.success();await t.advance(30000);await t.tick();
  assert.equal(t.queue.length,0);assert.equal(t.calls.length,2);
  assert(t.calls.every(x=>x.options.keepalive));
}
{
  const t=tab();await t.start();
  for(const delay of [30000,60000,120000,240000,300000,300000]){
    const n=t.calls.length;await t.advance(delay-1);await t.tick();assert.equal(t.calls.length,n);
    await t.advance(1);await t.tick();assert.equal(t.calls.length,n+1);
  }
  t.success();await t.advance(300000);await t.tick();
  // Reset after successful transmission: a new failure waits only 30 seconds.
  t.c.fetch=(url,options)=>{t.calls.push({url,options});return Promise.reject(Error('offline'));};
  await t.advance(10000);await t.screen('after-success');await t.tick();const n=t.calls.length;
  await t.advance(30000);await t.tick();assert.equal(t.calls.length,n+1);
}
for(const withLocks of [false,true]){
  const shared=new Map();let work=Promise.resolve(),lockCalls=0;
  const locks=withLocks?{request:(_key,f)=>{lockCalls++;return work=work.then(f);}}:undefined;
  const a=tab(shared,locks),b=tab(shared,locks);
  await a.start();await b.start();await b.screen('B');await a.screen('A');
  assert(a.queue.some(e=>e.data.screen==='A'));assert(a.queue.some(e=>e.data.screen==='B'));
  // Snapshot A's sent batch, then append B's record before A receives success.
  let resolve;
  a.c.fetch=(url,options)=>{a.calls.push({url,options});return new Promise(r=>resolve=r);};
  await a.advance(30000);await a.tick();await b.screen('B-unsent');resolve({ok:true});await drain();
  assert(a.queue.some(e=>e.data.screen==='B-unsent'));
  const sent=new Set(JSON.parse(a.calls.at(-1).options.body).events.map(e=>e.id));
  assert(a.queue.every(e=>!sent.has(e.id)));
  for(let i=0;i<510;i++){await b.advance(1);await b.screen('item-'+i);}
  assert.equal(b.queue.length,500);assert.equal(b.queue[0].data.screen,'item-10');
  assert.equal(new Set(b.queue.map(x=>x.id)).size,500);
  if(withLocks)assert(lockCalls>0);
}
{
  const t=tab();await t.start();await t.advance(20000);await t.visibility('hidden');
  assert.equal(t.queue.filter(e=>e.type==='active_time').reduce((n,e)=>n+e.data.seconds,0),20);
  await t.advance(50000);await t.tick();
  assert.equal(t.queue.filter(e=>e.type==='active_time').reduce((n,e)=>n+e.data.seconds,0),20);
  await t.visibility('visible');await t.input();await t.advance(10000);await t.visibility('hidden');
  assert.equal(t.queue.filter(e=>e.type==='active_time').reduce((n,e)=>n+e.data.seconds,0),30);
}
{
  const t=tab();await t.start();await t.advance(90000);await t.visibility('hidden');
  // Each settlement is capped at 30 seconds, and idle time after 60 seconds is excluded.
  assert.deepEqual(t.queue.filter(e=>e.type==='active_time').map(e=>e.data.seconds),[30]);
}
{
  const t=tab();await t.start();
  for(let i=0;i<3;i++){await t.advance(30000);await t.tick();}
  assert.equal(t.queue.filter(e=>e.type==='active_time').reduce((n,e)=>n+e.data.seconds,0),60);
  await t.visibility('hidden');
  assert.equal(t.queue.filter(e=>e.type==='active_time').reduce((n,e)=>n+e.data.seconds,0),60);
}
{
  const t=tab();await t.start();
  for(let i=0;i<20;i++){await t.advance(1000);await t.input();}
  assert.equal(t.queue.filter(e=>e.type==='active_time').length,0,'input does not flood the queue');
  t.listeners.pagehide();await drain();
  assert.equal(t.queue.filter(e=>e.type==='active_time').at(-1).data.seconds,20);
  await t.advance(50000);t.listeners.pageshow();await t.input();
  await t.advance(10000);await t.visibility('hidden');
  assert.equal(t.queue.filter(e=>e.type==='active_time').reduce((n,e)=>n+e.data.seconds,0),30,'pagehide/BFCache excludes time away');
}
console.log('SEC-03 A/B, SEC-04 A/B/C (with and without Web Locks), SEC-05 A/B/C PASS');

// Healthy network and pending screen events: input must not flush the queue.
for(const type of ['pointerdown','keydown']){
  const t=tab();t.success();await t.start();
  for(let i=0;i<20;i++){
    await t.advance(1000);await t.screen('tap-'+i);await t.input(type);
  }
  await t.advance(9999);
  assert.equal(t.calls.length,1,`${type}: only startup sends in the first 30 seconds`);
  assert.equal(t.queue.filter(e=>e.type==='screen').length,20);
  await t.advance(1);await t.tick();
  assert.equal(t.calls.length,2,'30-second tick sends queued input activity once');
  assert.equal(t.calls.filter(c=>c.at>0&&c.at<=30000).length,1);
}
{
  const t=tab();t.success();await t.start();
  await t.advance(9999);await t.battle();await t.tick();
  assert.equal(t.calls.length,1,'ordinary sends blocked before 10 seconds');
  await t.advance(1);await t.battle();
  assert.equal(t.calls.length,2,'battle result sends exactly at 10 seconds');
  await t.advance(9999);await t.tick();assert.equal(t.calls.length,2);
  await t.advance(1);await t.tick();assert.equal(t.calls.length,3);
}
for(const lifecycle of ['hidden','pagehide']){
  const t=tab();t.success();await t.start();await t.advance(1000);await t.screen('pending');
  if(lifecycle==='hidden')await t.visibility('hidden');else await t.pagehide();
  assert.equal(t.calls.length,2,`${lifecycle} bypasses the 10-second minimum`);
  await t.screen('after-exit');await t.visibility('visible');
  t.listeners.pageshow();await drain();assert.equal(t.calls.length,3,'resume flushes pending records');
  await t.advance(9999);await t.battle();assert.equal(t.calls.length,3,'resume send also updates send start');
  await t.advance(1);await t.battle();assert.equal(t.calls.length,4);
  const offline=tab();await offline.start();await offline.advance(1000);
  if(lifecycle==='hidden')await offline.visibility('hidden');else await offline.pagehide();
  assert.equal(offline.calls.length,2,`${lifecycle} attempts delivery despite retry backoff`);
}
{
  const t=tab();let complete;
  t.c.fetch=(url,options)=>{t.calls.push({url,options});return new Promise(r=>complete=r);};
  await t.start();await t.advance(9000);await t.visibility('hidden');await t.pagehide();
  assert.equal(t.calls.length,1,'lifecycle exits never overlap an in-flight send');
  complete({ok:true});await drain();t.success();
  await t.advance(1000);await t.battle();assert.equal(t.calls.length,2,'minimum measured from start, not completion');
}
console.log('Input pacing, 10-second start interval, lifecycle exceptions and resume regressions PASS');

// Executed moves are separate from loadouts. No save or name, no events while disabled.
{
  const t=tab(),g=t.c;
  g.UpdateReleases={current:'20261221.2'};
  g.doAttack=()=>1;g.performMultiAttack=()=>2;g.beginChosenBattle=()=>3;
  g.prologuePart2CurrentEpisode=()=>({id:'pb_22'});
  const move=id=>Object.assign([],{8:id});
  await t.start();
  g.doAttack(null,null,move('abandoned'),true);
  assert.equal(g.beginChosenBattle(),3);
  g.doAttack(null,null,move('enemy'),false);
  g.doAttack(null,null,move('s110_014'),true);
  g.doAttack(null,null,move('s110_014'),true);
  assert.equal(g.performMultiAttack({kind:'player'},null,move('s110_019')),2);
  await t.battle();await t.tick();
  assert.deepEqual(t.queue.find(e=>e.type==='battle_result').data.usedSkills,['s110_014','s110_019']);
  assert.equal(t.queue.find(e=>e.type==='progress').data.prologue,'pb_22');
  g.save.prologuePart2={completed:true};
  g.MonsterAnalytics.storyProgress();await drain();
  assert.equal(t.queue.filter(e=>e.type==='progress').at(-1).data.prologue,'cleared');
  assert(t.queue.every(e=>e.data.build==='20261221.2'));
  await t.battle();
  assert.deepEqual(t.queue.filter(e=>e.type==='battle_result').at(-1).data.usedSkills,[]);
  g.localStorage.removeItem=k=>t.shared.delete(k);g.MonsterAnalytics.setEnabled(false);
  g.doAttack(null,null,move('off'),true);g.MonsterAnalytics.recordBattle('victory',5);
  await drain();assert.equal(t.queue.length,0);
  g.MonsterAnalytics.setEnabled(true);await drain();await t.battle();
  assert.deepEqual(t.queue.find(e=>e.type==='battle_result').data.usedSkills,[]);
}
console.log('Build, second half, epilogue, executed skills, reset and opt-out PASS');
