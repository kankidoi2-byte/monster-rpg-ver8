import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';

const root=new URL('../',import.meta.url), context=vm.createContext({});
for(const file of ['map-story-data','story-characters','map-story']){
  vm.runInContext(fs.readFileSync(new URL('js/'+file+'.js',root),'utf8'),context);
}
const {stories,characters,text}=JSON.parse(vm.runInContext(`JSON.stringify({
  stories:MAP_STORIES,characters:STORY_CHARACTERS,
  text:MAP_STORIES.flatMap(story=>story.episodes.flatMap(ep=>
    [...ep.preNodes,...ep.postNodes].map(mapStoryNodeText)))
})`,context));
assert.equal(text.length,311);
assert(text.every(line=>typeof line==='string'&&line.trim()));
// Fingerprints from before the staging migration, including the eleven player-facing
// versions of stage directions. Stage metadata is never part of persistent game data.
function digest(value){
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
assert.equal(digest(text),'cb55e5235c438a716b13534cddb8579c0dd77a041e9313b917a52a3cc868772f');
const manuscript=JSON.parse(JSON.stringify(stories));
for(const story of manuscript)for(const ep of story.episodes){
  for(const node of [...ep.preNodes,...ep.postNodes]){
    for(const key of ['stage','enter','exit','move','portraitScales'])delete node[key];
  }
}
assert.equal(digest(manuscript),'a2a7868ca4c4b82629d4e99ed286dc195db7ca798abc53bb186bf4044a1f6d31');

const offstage=new Set(['narrator','system','contractor']);
for(const story of stories)for(const ep of story.episodes){
  for(const phase of [ep.preNodes,ep.postNodes]){
    const slots=new Map();
    for(const node of phase){
      assert(node.stage,node.id);
      const actors=Object.values(node.stage);
      assert.equal(new Set(actors).size,actors.length,node.id);
      if(node.speaker&&!offstage.has(node.speaker))assert(actors.includes(node.speaker),node.id);
      for(const [slot,id] of Object.entries(node.stage)){
        assert(['left','center','right'].includes(slot),node.id);
        assert(characters[id]&&fs.existsSync(new URL(characters[id].portrait,root)),id);
        if(slots.has(id)&&slot!==slots.get(id))
          assert(node.move?.[id]===slot||node.enter?.[slot]===id,node.id);
        slots.set(id,slot);
      }
    }
  }
}
const byId=new Map(stories.flatMap(story=>story.episodes.flatMap(ep=>
  [...ep.preNodes,...ep.postNodes].map(node=>[node.id,node.stage]))));
assert.deepEqual(byId.get('gl_11_post_08'),{});
assert.equal(byId.get('vc_05_pre_06a').right,'tsubaki');
assert.equal(byId.get('vc_05_post_01').right,'galdra');
assert.equal(byId.get('vc_07_pre_05').center,'tsubaki');
assert.deepEqual(byId.get('vc_09_post_09'),{left:'freiwolf',center:'tsubaki',right:'ignaros'});
console.log('PASS grassland and volcano staging: 311 complete compositions, stable slots, original manuscript, displayed text, battle and reward data.');
