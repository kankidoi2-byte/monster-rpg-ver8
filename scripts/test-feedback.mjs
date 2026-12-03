import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
// Small DOM implements actual form construction and events without a remote service.
class Node{
 constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.className='';this.textContent='';this.value='';this.classList={contains:c=>this.className.split(' ').includes(c),toggle:(c,on)=>{this.className=this.className.split(' ').filter(x=>x!==c).concat(on?[c]:[]).join(' ');}};}
 append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}setAttribute(k,v){this.attrs[k]=v;}querySelector(sel){const match=n=>sel.startsWith('#')?n.id===sel.slice(1):sel.startsWith('.')?n.className.split(' ').includes(sel.slice(1)):n.tag===sel;for(const c of this.children){if(match(c))return c;const found=c.querySelector(sel);if(found)return found;}return null;}
}
const code=fs.readFileSync('js/feedback.js','utf8');
function setup(storage=new Map(),which=0,build='8.0.6'){
 const profiles=[0,1].map(n=>({id:'profile-'+n,name:'枠'+n,token:'token-'+n}));let selected=which,mode=200,calls=[];const host=new Node();host.id='feedbackBox';host.className='active';const newTag=new Node(),menu=new Node(),events={};
 const document={createElement:t=>new Node(t),getElementById:id=>id==='feedbackBox'?host:id==='feedbackNew'?newTag:id==='feedbackMenuButton'?menu:null};
 const context=vm.createContext({document,crypto:{randomUUID},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},navigator:{userAgent:'Android',locks:{request:async(_k,fn)=>fn()}},MonsterProfiles:{current:()=>profiles[selected],available:()=>true},MonsterAnalytics:{feedbackDevice:()=>({model:'SCG30'})},save:{progress:{tutorial:{stepId:'step42'}}},setTimeout,clearTimeout,Date,AbortController,show:()=>{},addEventListener:(k,fn)=>{events[k]=fn;},fetch:async(_url,opts)=>{calls.push(JSON.parse(opts.body));if(mode==='offline')throw Error('offline');return Response.json(mode===429?{retryAt:new Date(Date.now()+86400000).toISOString()}:{accepted:1},{status:mode});}});
 if(build!==null)vm.runInContext(`const UpdateReleases = ${JSON.stringify({current:build})};`,context);
 vm.runInContext(code,context);const api=context.MonsterFeedback;const open=(from='battleChoices')=>api.screenChanged('feedbackBox',from);
 const find=sel=>host.querySelector(sel);const submit=async(text='テスト',kind='bug')=>{find('.kinds').children[['bug','idea','praise'].indexOf(kind)].onclick();find('#fb-body').value=text;find('#fb-body').oninput();find('form').onsubmit({preventDefault(){}});await new Promise(r=>setImmediate(r));};
 return {api,context,storage,host,find,open,submit,calls,events,newTag,setMode:m=>{mode=m;},select:n=>{selected=n;},read:()=>JSON.parse(storage.get('mb_feedback_v1_'+profiles[selected].id)||'null')};
}
const wireKeys=['body','createdAt','device','id','kind','profileId','profileName','progress','screen','token','version'];
const assertLegacyWire=payload=>{
 assert.deepEqual(Object.keys(payload).sort(),payload.version==='Ver8.0-pwa-feedback-1'?[...wireKeys,'localThanks'].sort():wireKeys);
 assert(['Ver8.0-feedback-thanks-20261113','Ver8.0-pwa-feedback-1'].includes(payload.version));
};
const app=setup();app.open();
const visibleText=node=>[node.textContent,...node.children.map(visibleText)].join(' ');
const attachmentCopy=visibleText(app.find('.attach'));
assert.doesNotMatch(attachmentCopy,/バージョン|Ver8|8\.0\.6|build/i);
assert.match(attachmentCopy,/端末.*Android.*直前の画面.*進み具合.*プロフィール名/);
assert.equal(app.find('#fb-send').disabled,true);assert.equal(app.find('#fb-screen').value,'battleChoices');assert.equal(app.newTag.hidden,true);
app.find('#fb-body').value='x';app.find('#fb-body').oninput();app.find('.kinds').children[0].onclick();assert.equal(app.find('#fb-send').disabled,true);
app.find('#fb-body').value='x'.repeat(1001);app.find('#fb-body').oninput();assert.equal(app.find('#fb-send').disabled,true);assert(app.find('#fb-count').classList.contains('over'));
await app.submit('<script>globalThis.pwned=1</script>');assert.equal(app.calls.length,1);assertLegacyWire(app.calls[0]);assert.equal(app.calls[0].screen,'battleChoices');assert.equal(app.calls[0].device.model,'SCG30');assert.equal(app.calls[0].progress,'序章 step42');assert.equal(app.read().history[0].state,'sent');assert.equal(app.read().queue.length,0);assert(!JSON.stringify(app.read()).includes('token-'));assert.equal(app.context.pwned,undefined);assert.equal(app.find('.hist-item').querySelector('p').textContent,'<script>globalThis.pwned=1</script>');
for(let i=0;i<4;i++){app.open();await app.submit('追加'+i);}app.open();assert.equal(app.find('#fb-send').disabled,true);assert.equal(app.find('.quota').textContent,'今日あと0件送れます');await app.submit('六件目');assert.equal(app.calls.length,5);
const offline=setup();offline.setMode('offline');offline.open();await offline.submit('送信を予約');assert.equal(offline.read().queue.length,1);assert.equal(offline.read().history[0].state,'wait');const id=offline.calls[0].id;assert.equal(offline.find('h2').textContent,'届きました');
const staged=offline.read().queue[0].payload;
assert.equal(Object.hasOwn(staged,'build'),false);assert.equal(Object.hasOwn(offline.read().history[0],'build'),false);
const reloaded=setup(offline.storage,0,'8.0.7');reloaded.api.start();await new Promise(r=>setImmediate(r));assert.equal(reloaded.calls[0].id,id);assertLegacyWire(reloaded.calls[0]);assert.deepEqual(reloaded.calls[0],{...staged,token:'token-0'});assert.equal(reloaded.read().queue.length,0);assert.equal(reloaded.read().history[0].state,'sent');await reloaded.api.flush();assert.equal(reloaded.calls.length,1);
reloaded.select(1);reloaded.open();assert.equal(reloaded.read(),null);await reloaded.submit('別枠');assert.equal(reloaded.calls.at(-1).profileId,'profile-1');assertLegacyWire(reloaded.calls.at(-1));assert.equal(reloaded.read().history.length,1);
const preBuild=setup(new Map(),0,null);preBuild.setMode('offline');preBuild.open();await preBuild.submit('旧版で予約');
assert.equal(Object.hasOwn(preBuild.read().queue[0].payload,'build'),false);
const preview=preBuild.read();const previewBody=preview.queue[0].payload;
delete previewBody.localThanks;previewBody.version='Ver8.0-feedback-thanks-20261113';
preview.queue[0].payload={...previewBody,build:'8.0.6'}; // Simulate an outbox from the unreleased preview.
preBuild.storage.set('mb_feedback_v1_profile-0',JSON.stringify(preview));
const previewRetry=setup(preBuild.storage,0,'8.0.7');await previewRetry.api.flush();
assertLegacyWire(previewRetry.calls[0]);
assert.deepEqual(previewRetry.calls[0],{...previewBody,token:'token-0'});
assert.equal(previewRetry.read().queue.length,0);
assert.equal(previewRetry.read().history[0].state,'sent');
const limited=setup();limited.open();limited.setMode(429);await limited.submit('上限');assert.equal(limited.read().queue.length,1);assert.equal(limited.read().history.length,1);const calls=limited.calls.length;await limited.api.flush();assert.equal(limited.calls.length,calls);limited.open();assert.equal(limited.find('.quota').textContent,'今日あと0件送れます');
const rejected=setup();rejected.open();rejected.setMode(401);await rejected.submit('認証拒否');assert.equal(rejected.read().queue.length,1);assert.equal(rejected.read().history[0].state,'auth');
const broken=setup();broken.context.localStorage.setItem=()=>{throw Error('満杯');};broken.open();await broken.submit('保存失敗');assert.equal(broken.calls.length,0,'never transmit without durable outbox');

const deferred=setup();deferred.open();deferred.setMode('offline');await deferred.submit('昨日からの予約');deferred.setMode(429);await deferred.api.flush();assert.equal(deferred.read().queue.length,1);assert(deferred.read().queue[0].notBefore);deferred.setMode(401);const retained=deferred.read();retained.queue[0].notBefore=null;deferred.storage.set('mb_feedback_v1_profile-0',JSON.stringify(retained));await deferred.api.flush();assert.equal(deferred.read().queue.length,1,'do not discard previously queued body on auth error');
// Retain a rejected opinion without blocking independent messages.
for(const status of [400,413]){
 const send=setup();send.setMode('offline');send.open();
 await send.submit('拒否される控え');send.open();await send.submit('次の意見');
 const [first,second]=send.read().queue.map(q=>q.payload.id),attempts=[];
 send.context.fetch=async(_url,opts)=>{
  const {id}=JSON.parse(opts.body);attempts.push(id);
  return Response.json({accepted:1},{status:id===first?status:200});
 };
 await send.api.flush();await send.api.flush();
 assert.deepEqual(attempts,[first,second]);assert.equal(send.read().queue.length,1);assert.equal(send.read().queue[0].payload.id,first);
 const failed=send.read().history.find(h=>h.id===first);
 assert.equal(failed.state,'wait');assert.equal(failed.body,'拒否される控え');assert(send.read().queue[0].notBefore);
 assert.equal(send.read().history.find(h=>h.id===second).state,'sent');assert.equal(send.read().quota.count,2);
}
for(const status of [401,403]){
 const auth=setup();auth.open();auth.setMode('offline');
 await auth.submit('認証後に送る');auth.open();await auth.submit('後続');
 const ids=auth.read().queue.map(q=>q.payload.id);auth.calls.length=0;
 auth.setMode(status);await auth.api.flush();
 assert.deepEqual(auth.calls.map(c=>c.id),[ids[0]]);assert.equal(auth.read().queue.length,2);
 assert.equal(auth.read().history.find(h=>h.id===ids[0]).state,'auth');
 auth.setMode(200);await auth.api.flush();assert.deepEqual(auth.calls.slice(1).map(c=>c.id),ids);
 assert(auth.read().history.every(h=>h.state==='sent'&&!h.reason));
}
const backoff=setup();backoff.open();backoff.setMode('offline');await backoff.submit('予約1');backoff.open();await backoff.submit('予約2');
backoff.setMode(429);backoff.calls.length=0;await backoff.api.flush();await backoff.api.flush();
assert.equal(backoff.calls.length,1,'retryAt applies to all queued items in the profile');
assert.equal(backoff.read().queue.length,2);
const afterAck=setup();afterAck.open();const set=afterAck.context.localStorage.setItem;let writes=0;afterAck.context.localStorage.setItem=(k,v)=>{if(k.startsWith('mb_feedback_v1_')&&++writes>1)throw Error('post-ack failure');set(k,v);};await afterAck.submit('応答後に保存できない');assert.equal(afterAck.read().queue.length,1);assert.equal(afterAck.read().history[0].state,'wait');assert(afterAck.find('.done'));

// Japanese-day rollover and bounded receipts across five actual send days.
const bounded=setup();let instant=Date.now();bounded.context.Date=class extends Date{static now(){return instant;}};
for(let d=0;d<5;d++){for(let i=0;i<5;i++){bounded.open();await bounded.submit('日ごとの控え'+d+'-'+i);}instant+=86400000;}
assert.equal(bounded.read().history.length,20);assert.equal(bounded.read().queue.length,0);bounded.open();assert.equal(bounded.find('.quota').textContent,'今日あと5件送れます');
const saturated=setup(),full={history:[],queue:Array.from({length:20},(_,i)=>({payload:{id:'queued-'+i},reservedAt:Date.now()})),quota:{day:'2000-01-01',count:0},blockedUntil:null};saturated.storage.set('mb_feedback_v1_profile-0',JSON.stringify(full));saturated.setMode('offline');saturated.open();await saturated.submit('キューが満杯');assert.equal(saturated.read().queue.length,21);assert.equal(saturated.read().queue.at(-1).payload.body,'キューが満杯');
// Old reservations delivered today also update today's authoritative quota.
const ack=setup();ack.open();ack.context.fetch=async()=>Response.json({accepted:1,day:new Date(Date.now()+9*3600000).toISOString().slice(0,10),remaining:0});await ack.submit('最後の受付');ack.open();assert.equal(ack.find('.quota').textContent,'今日あと0件送れます');
const html=fs.readFileSync('index.html','utf8');assert(html.indexOf('id="feedbackMenuButton"')>html.indexOf('onclick="showNotices()"',html.indexOf('id="moreMenu"')));assert(!code.includes('innerHTML'));assert(!code.includes('saveGame('));assert(!code.includes('mb_v95c'));
console.log('Game feedback: validation/quota/queue/reload/stable UUID/profiles/XSS/storage failure/auth errors PASS');

// Reward response is imported only for its authenticated profile; short body remains valid.
const thanks=setup();let imported=[];thanks.context.PersonalGifts={accept:(gift,id)=>{imported.push({gift,id});return gift.profileId===id;}};
thanks.open();assert.equal(thanks.find('#fb-thanks-min').hidden,false);
thanks.find('#fb-body').value='あ'.repeat(10);thanks.find('#fb-body').oninput();assert.equal(thanks.find('#fb-thanks-min').hidden,true);
thanks.context.fetch=async()=>Response.json({accepted:1,gift:{id:'pg-gift',profileId:'profile-0'}});
await thanks.submit('あ'.repeat(10));assert(imported.length>0);assert.equal(thanks.find('h2').textContent,'届きました。お礼をプレゼントBOXに届けました。');
assert(thanks.find('.done-actions').children.some(b=>b.textContent==='プレゼントBOXへ'));
const short=setup();short.open();await short.submit('短文');assert.equal(short.find('h2').textContent,'届きました');
console.log('PASS feedback thanks: threshold hint, reward completion and BOX link, short feedback still accepted.');
