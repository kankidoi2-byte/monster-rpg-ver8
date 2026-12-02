import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {storySequences} from './story-script-inventory.mjs';

const root=new URL('../',import.meta.url),context=vm.createContext({
  document:{addEventListener(){},getElementById(){return null;}},window:{addEventListener(){}}
});
function load(file){vm.runInContext(fs.readFileSync(new URL(file,root),'utf8'),context,{filename:file});}
for(const file of ['story-characters','story-scene-script','tutorial','story','prologue-part2-data','prologue-part2','map-story-data'])load('js/'+file+'.js');
const publishedScenes=new URL('js/story-scenes/',root);
const directories=['tools/story-preview/scenes/'];
if(fs.existsSync(publishedScenes))directories.push('js/story-scenes/');
for(const directory of directories){
  for(const file of fs.readdirSync(new URL(directory,root)).filter(file=>file.endsWith('.js')))load(directory+file);
}
const {characters,voices,scenes}=JSON.parse(vm.runInContext('JSON.stringify({characters:STORY_CHARACTERS,voices:STORY_OFFSTAGE_NAMES,scenes:[...STORY_SCENES.values()]})',context));
const series=JSON.parse(vm.runInContext('JSON.stringify(('+storySequences.toString()+')())',context));
for(const scene of scenes)series.push({group:'chapter',id:scene.id,rows:scene.steps});
const slots=['left','center','right'];
const offstage=new Set([...Object.values(voices),'地の文']);
const byName=new Map(Object.entries(characters).map(([id,c])=>[c.name,id]));
const fileExists=file=>typeof file==='string'&&file.startsWith('images/')&&fs.existsSync(new URL(file,root))&&fs.statSync(new URL(file,root)).isFile();
const check=(condition,where,why)=>{if(!condition)throw new Error(where+' — '+why);};

function checkArt(id,person){
  check(fileExists(person.portrait),id,'立ち絵が存在しません: '+person.portrait);
  const approved=person.artException;
  check(/_fullbody_[^/]+\.webp$/.test(person.portrait)||(approved?.file===person.portrait&&approved.reason?.trim()),id,'全身絵の例外指定がありません');
  if(person.facePortrait||person.faces){
    check(fileExists(person.facePortrait)&&person.faceNote&&person.faces?.includes('normal'),id,'表情用の構図・基本画像・normal が必要です');
    for(const face of person.faces)check(fileExists(person.facePrefix+face+'.webp'),id,'差分画像が存在しません: '+face);
  }
}
function checkSequence(sequence){
  const seen=new Set(),lastSlot=new Map();let scene;
  for(const row of sequence.rows){
    const tag=sequence.group+'/'+sequence.id+'/'+row.id;
    check(row.id&&!seen.has(row.id),tag,'行IDが重複または未指定');seen.add(row.id);
    if(row.scene!==scene){scene=row.scene;lastSlot.clear();}
    check(row.stage&&typeof row.stage==='object'&&!Array.isArray(row.stage),tag,'stage がありません');
    const actors=Object.values(row.stage);
    check(new Set(actors).size===actors.length,tag,'同じ人物が複数の位置にいます');
    for(const [slot,actor] of Object.entries(row.stage)){
      check(slots.includes(slot)&&Object.hasOwn(characters,actor),tag,'未登録の位置またはキャラ: '+slot+' / '+actor);
      check(!lastSlot.has(actor)||lastSlot.get(actor)===slot||row.move?.[actor]===slot||row.enter?.[slot]===actor,tag,'移動指定なしで位置が変わりました: '+actor);
      lastSlot.set(actor,slot);
    }
    if(row.speakerId)check(Object.hasOwn(characters,row.speakerId)||Object.hasOwn(voices,row.speakerId),tag,'未登録の話者: '+row.speakerId);
    if(row.kind==='dialogue'){
      check(row.speaker,tag,'話者がありません');
      const named=byName.get(row.speaker);
      const expected=named?[named,...(row.speakers||[])]:offstage.has(row.speaker)?[]:row.speakers;
      check(expected&&(expected.length||offstage.has(row.speaker)),tag,'未登録の話者: '+row.speaker);
      for(const actor of expected)check(Object.hasOwn(characters,actor)&&actors.includes(actor),tag,'話者が stage にいません: '+row.speaker);
    }
    if(row.faceArt||row.face||row.listenerFace){
      const actor=row.faceArt,person=characters[actor];
      check(person?.faces&&actors.includes(actor),tag,'表情の対象が舞台にいません');
      for(const face of [row.face,row.listenerFace].filter(Boolean))
        check(person.faces.includes(face)&&fileExists(person.facePrefix+face+'.webp'),tag,'未登録または存在しない表情: '+face);
    }
    if(row.background)check(fileExists(row.background),tag,'背景が存在しません');
    if(row.kind==='production')check(['picture','skip','narration'].includes(row.presentation),tag,'演出方法が未指定');
  }
}
for(const [id,person] of Object.entries(characters))checkArt(id,person);
for(const sequence of series)checkSequence(sequence);
// Mutations verify that all five authoring errors actually fail this check.
const page={kind:'dialogue',speaker:'グノーシス',stage:{left:'gnosis'},id:'line1'},next={...page,id:'line2'};
const rows=(...rows)=>checkSequence({id:'fixture',group:'test',rows});
assert.throws(()=>rows({...page,stage:{}}),/話者が stage/);
assert.throws(()=>rows({...page,stage:{left:'unknown'}}),/未登録/);
assert.throws(()=>checkArt('test',{portrait:'images/missing_fullbody_1.webp'}),/存在しません/);
assert.throws(()=>rows(page,{...next,stage:{center:'gnosis'}}),/移動指定なし/);
assert.throws(()=>rows({...page,stage:{left:'gnosis',right:'elna'},faceArt:'elna',face:'missing'}),/存在しない表情/);
assert.throws(()=>checkArt('test',{...characters.gnosis,portrait:characters.elna.facePortrait}),/全身絵/);
rows(page,{...next,stage:{right:'gnosis'},move:{gnosis:'right'}});
rows({...page,speakerId:'mob',speaker:voices.mob,nameplate:'村人',stage:{}});
// Direct seek and sequential playback must share the same independent snapshots.
const compiled=vm.runInContext(`compileStoryScene({id:'fixture',background:'images/maps/world_between.webp',
  stage:{left:'gnosis'},lines:[
    {id:'one',kind:'narration',text:'1'},
    {id:'two',kind:'production',presentation:'skip',enter:{right:'galdra'}},
    {id:'three',kind:'production',presentation:'picture',exit:['gnosis'],move:{galdra:'center'}},
    {id:'four',kind:'dialogue',speakerId:'galdra',text:'4'}
  ]}).steps`,context);
assert.deepEqual(JSON.parse(JSON.stringify(compiled.map(c=>c.stage))),[
  {left:'gnosis'},{left:'gnosis',right:'galdra'},{center:'galdra'},{center:'galdra'}
]);
checkSequence({group:'test',id:'compiled',rows:compiled});
const counts={};
for(const {group,rows} of series)counts[group]=(counts[group]||0)+rows.length;
console.log('PASS story scripts',counts,'portraits',Object.keys(characters).length);
