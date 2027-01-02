// 新しい序章（全36話）の台本・画像・戦闘・セーブの形を確かめる。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const c=vm.createContext({console,structuredClone,addEventListener(){},document:{getElementById:()=>null}});
vm.runInContext(read('js/data.js')+read('js/core.js')+read('js/prologue-v2-data.js')+read('js/prologue-v2.js')+';globalThis.D=PROLOGUE_V2_DATA;globalThis.B=PROLOGUE_V2_BATTLES;globalThis.S=PROLOGUE_V2_SEGMENTS;globalThis.R=PROLOGUE_V2_REWARDS;globalThis.G=PROLOGUE_V2_GUESTS;globalThis.T=PROLOGUE_V2_GUIDE_TEXT;globalThis.K=SKILL_BY_ID;globalThis.MM=M;globalThis.MP=MAPS;',c);
const {D,B,S,R,G,T,K,MM,MP}=c;
const meta=D.meta,rows=D.episodes.flatMap(e=>e.lines.map(r=>({...r,ep:e.n})));
assert.deepEqual(Array.from(D.episodes,e=>e.n),Array.from({length:36},(_,i)=>i+1));
assert.equal(new Set(rows.map(r=>r.id)).size,rows.length,'行のidは重ならない');
for(const r of rows){
  assert.match(r.id,/^e\d\d-\d{3}$/);assert.equal(Number(r.id.slice(1,3)),r.ep);
  const d=r.d||{};
  for(const id of [d.as,...(r.who2||[]),...(d.enter||[])])if(id)assert(meta.person[id]||meta.mon[id]||r.t==='say'||d.enter,'人物 '+id+' '+r.id);
  for(const m of d.mon||[])assert(meta.mon[m.id],'モンスター '+m.id);
  if(d.bg)assert(d.bg[0]==='black'||d.bg[0]==='white'||meta.bg[d.bg[0]],'背景 '+d.bg[0]+' '+r.id);
  if(d.cg)assert(meta.cg[d.cg]);
  for(const text of [r.text,r.name,...(r.opts||[]),...(r.items||[]).map(g=>g.text)].filter(Boolean)){
    assert(!text.includes('回想'),r.id);
    if(r.kind!=='memory')assert(!/主人公|プレイヤーの?名/.test(text)||r.t==='op',r.id+' '+text);
  }
}
const files=[];(function walk(o){if(typeof o==='string'){if(/^images\//.test(o))files.push(o);}else if(o&&typeof o==='object')Object.values(o).forEach(walk);})(meta);
for(const f of new Set(files)){
  const size=fs.statSync(new URL('../'+f,import.meta.url)).size;
  if(f.startsWith('images/story/prologue-v2/')){assert.match(f,/^[a-z0-9_\/.-]+\.webp$/);assert(size<=350*1024,f+' '+size);}
}
const onDisk=fs.readdirSync(new URL('../images/story/prologue-v2/',import.meta.url),{recursive:true}).filter(f=>/\.webp$/.test(f)).map(f=>'images/story/prologue-v2/'+f.replaceAll('\\','/'));
assert.deepEqual(onDisk.filter(f=>!files.includes(f)),[],'使わない画像を残さない');
// 戦闘：台本の戦闘とちょうど同じだけあり、相手と技が実在する
assert.deepEqual([...Object.keys(B)].sort(),[...rows.filter(r=>r.t==='battle').map(r=>r.id)].sort());
for(const [id,b] of Object.entries(B)){
  assert(MP.some(m=>m.id===b.map),id);if(b.guest)assert(MM.some(m=>m.id===G[b.guest]));
  for(const wave of b.waves){
    assert.equal(wave.length,b.mode?2:1,id);
    for(const foe of wave){assert(MM.some(m=>m.id===foe.speciesId),foe.speciesId);assert(foe.moveIds.length&&foe.moveIds.every(m=>K[m]),id+' '+foe.moveIds);assert(foe.attackMultiplier>0&&foe.hpMultiplier>0);}
  }
}
assert(B['e19-013'].waves[0][0].speciesId==='character_remnes_2');
// 第6話までの操作は、案内か戦闘の行とつながる
const tutorial=read('js/tutorial.js');
for(const [id,s] of Object.entries(S)){
  const row=rows.find(r=>r.id===id);assert(row&&['guides','battle'].includes(row.t)&&row.ep<=6,id);
  for(const step of [s.begin,...s.end,...(s.retry||[])])assert(tutorial.includes(`id:'${step}'`),step);
}
assert.equal(rows.filter(r=>r.t==='guides'&&r.ep<=6&&!r.inb&&!r.def&&!S[r.id]).length,0);
for(const step of Object.keys(T))assert(tutorial.includes(`id:'${step}'`),step);
// 報酬：前の序章の話を2回数えない
const old=Object.values(R).map(r=>r[2]).filter(Boolean);assert.equal(new Set(old).size,old.length);assert.equal(old.length,17);
// セーブ：古いデータ・壊れた値・いまの値
const save=read('js/save.js');
const source=save.slice(save.indexOf('function normalizePrologueV2('),save.indexOf('// Preserve existing chapter records'));
vm.runInContext('const isSaveObject=v=>Boolean(v)&&typeof v==="object"&&!Array.isArray(v);'+source+';globalThis.N=normalizePrologueV2;',c);
const plain=x=>JSON.parse(JSON.stringify(x)),empty={v:1,ep:1,line:null,ch:{},done:[],won:[],grants:{slime:false},completed:false};
for(const bad of [undefined,null,3,'x',[],{ep:99,line:'<b>',done:'1',won:[5],ch:{a:1},grants:7,completed:'yes'}])assert.deepEqual(plain(c.N(bad)),empty);
const good={v:1,ep:9,line:'e09-017',ch:{'e08-014':'一口だけでも'},done:[1,2,3],won:['e07-030'],grants:{slime:true},completed:false,later:1};
assert.deepEqual(plain(c.N(good)),good,'知らない項目も落とさない');assert.deepEqual(plain(c.N(c.N(good))),good);
console.log(`PASS 序章36話：${rows.length}行、画像${new Set(files).size}枚、戦闘${Object.keys(B).length}件、操作${Object.keys(S).length}件`);
