import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {storySequences} from './story-script-inventory.mjs';

const ctx=vm.createContext({document:{addEventListener(){},getElementById(){return null;}},window:{addEventListener(){}}});
for(const name of ['story-characters','tutorial','story','prologue-part2-data','prologue-part2','map-story-data'])
  vm.runInContext(fs.readFileSync('js/'+name+'.js','utf8'),ctx,{filename:name});
const {characters,series}=JSON.parse(vm.runInContext('JSON.stringify({characters:STORY_CHARACTERS,series:('+storySequences.toString()+')()})',ctx));
// Reviewed shots, inclusive of the last visible line or the battle preparation card.
// Right, center, left. A dash leaves the slot free for the regular cast.
const ranges=`
elna_encounter:3 gnosis_starter_contracts:1 slime
starter_contracts_received:1 starter_contracts_received:1 aquaron freigal
elna_guest_join:1 elna_rescue_start:1 slime
pb_07_pre_10 pb_07_battle slime goblin
pb_07_mid_01 p2_07_b_start goblin
pb_09_pre_01 pb_09_pre_02 grassbeat sylphin
pb_09_pre_06 pb_09_pre_08 volteck spaquinn
pb_09_pre_09 pb_09_pre_09 sylphin
pb_09_pre_14 pb_09_battle grassbeat
pb_09_post_03 pb_09_post_06 volteck spaquinn
pb_10_pre_01 pb_10_pre_08 - grassbeat
pb_10_post_03 pb_10_post_04 grassbeat
pb_12_pre_05 pb_12_battle thornbeat nightmare
pb_13_pre_03 pb_13_post_02 morglum
pb_13_post_03 pb_13_post_03 morglum grassbeat slime
pb_13_post_04 pb_13_post_05 morglum
pb_13_post_06 pb_13_post_06 morglum grassbeat slime
pb_13_post_07 p2_13_b_start nightmare
pb_13_post_14 pb_13_post_14 morglum grassbeat slime
pb_14_pre_05 pb_14_battle nocle
pb_14_post_02 pb_14_post_03 noclaid
pb_15_pre_01 pb_15_battle noxvelg
pb_17_pre_01 pb_17_pre_02 volmoog voltax
pb_17_pre_03 pb_17_battle volmoog
pb_18_pre_01 pb_18_battle noclaid
pb_19_pre_03 pb_19_battle nemes nemesia
pb_19_post_01 p2_19_b_start nemesia
pb_19_post_05 pb_19_post_05 nemesia nemes
pb_19_post_08 pb_19_post_08 - astralepis
pb_20_pre_07 pb_20_battle - nemes
pb_20_post_01 pb_20_post_05 - nemes
pb_21_post_06 pb_21_post_06 - astralepis nemes
pb_22_pre_07 pb_22_pre_07 nemesion nemesia nemes
pb_22_post_01 pb_22_post_01 nemesion nemesia nemes
gl_01_pre_05 gl_01_pre_08 slime
gl_01_post_03 gl_01_post_07 - slime
gl_02_pre_01 gl_02_pre_03 - rikasheef
gl_02_pre_04 gl_02_pre_06 grassbeat
gl_02_post_03 gl_02_post_03 - rikasheef
gl_03_pre_01 gl_03_pre_06 goblin - rikasheef
gl_04_pre_01 gl_04_pre_08 sylphin
gl_05_pre_01 gl_05_pre_02 - rikasheef
gl_05_pre_03 gl_05_pre_05 volteck
gl_06_pre_01 gl_06_pre_02 - sylphin
gl_06_pre_06 gl_06_pre_07 zephyray
gl_07_pre_01 gl_07_pre_05 proto_icegolem
gl_07_post_03 gl_07_post_05 - slime_gold
gl_07_post_06 gl_07_post_07 proto_icegolem
gl_08_pre_03 gl_08_pre_05 spaquinn
gl_09_pre_01 gl_09_pre_01 spaquinn zephyray sylphin
gl_09_pre_02 gl_09_pre_08 spaquinn zephyray
gl_09_post_04 gl_09_post_06 rikasheef sylphin
gl_10_pre_01 gl_10_pre_04 seralphia rikasheef
gl_10_pre_05 gl_10_pre_07 seralphia
gl_10_post_01 gl_10_post_03 seralphia rikasheef
gl_11_pre_01 gl_11_pre_07 voltax
gl_11_post_09 gl_11_post_12 grassbeat slime
gl_11_post_13 gl_11_post_14 sylphin rikasheef
vc_01_pre_03 vc_01_pre_08 freigal
vc_01_post_04 vc_01_post_05 - freigal
vc_02_pre_01 vc_02_pre_08 goblin
vc_03_pre_02 vc_03_pre_08 goblin freigal
vc_04_pre_06 vc_04_pre_08 freiwolf
vc_05_pre_03 vc_05_pre_08 tsubaki
vc_05_post_05 vc_05_post_05 - tsubaki
vc_06_pre_02 vc_06_pre_08 ignaros
vc_07_pre_02 vc_07_pre_07 freiwolf tsubaki
vc_08_pre_01 vc_08_pre_08 ignaros
vc_09_pre_01 vc_09_pre_09 ashleia
vc_09_post_06 vc_09_post_08 freigal goblin
vc_09_post_09 vc_09_post_09 ignaros tsubaki freiwolf
vc_09_post_11 vc_09_post_11 - ashleia
`.trim().split('\n');
const tracked=new Set(ranges.flatMap(line=>line.split(' ').slice(2)).filter(id=>id!=='-'&&id!=='nemesion'));
assert.equal(tracked.size,28);
for(const id of tracked){
  const c=characters[id];
  assert.match(c.portrait,/^images\/monsters\/motion\/\w+_static\.webp$/);
  if(id!=='tsubaki')assert.equal(c.artException.reason,'モンスターの透過全身絵');
  assert(c.scale>=0.4&&c.scale<=1.1,id);
}
const expected=new Map();
for(const line of ranges){
  const [start,end,...actors]=line.split(' ');
  const {rows}=series.find(s=>s.group!=='reader'&&s.rows.some(r=>r.id===start));
  const first=rows.findIndex(r=>r.id===start),last=rows.findIndex(r=>r.id===end);
  assert(last>=first,line);
  for(const {id} of rows.slice(first,last+1)){
    assert(!expected.has(id),id);
    expected.set(id,actors);
  }
}
assert.equal(expected.size,275);
for(const s of series){
  let previous={};
  for(const row of s.rows){
    const id=s.group==='reader'&&row.sourceId&&!row.id.includes(':')?row.id+':1':row.id;
    const cast=expected.get(id)||[];
    for(const [i,slot] of ['right','center','left'].entries()){
      const actor=row.stage[slot];
      if(tracked.has(actor)||cast[i]&&cast[i]!=='-')assert.equal(actor,cast[i],id+' '+slot);
    }
    if(row.exit||row.move||row.enter){
      const next={...previous};
      for(const who of [...(row.exit||[]),...Object.keys(row.move||{})]){
        const slot=Object.keys(next).find(k=>next[k]===who);
        assert(slot,id+' absent '+who);
        delete next[slot];
      }
      for(const [slot,actor] of [...Object.entries(row.enter||{}),...Object.entries(row.move||{}).map(([who,to])=>[to,who])]){
        assert(!next[slot],id+' occupied '+slot);
        next[slot]=actor;
      }
      assert.deepEqual(next,row.stage,id+' direct seek must match sequential playback');
    }
    previous=row.stage;
    const scale=id.startsWith('vc_08_pre_')?{ignaros:1.08}:
      id.startsWith('pb_13_')&&cast.includes('grassbeat')?{grassbeat:0.5}:undefined;
    assert.deepEqual(row.portraitScales,scale,id);
  }
}
console.log('PASS story monsters: 72 shots, 275 live rows, replay, exits, scale overrides and battle boundaries');
