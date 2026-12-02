import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const preview='tools/story-preview';
const scenes=path.join(root,preview,'scenes');
const patterns=new Set();
const filenames=new Set();
let lineCount=0;
for(const file of fs.readdirSync(scenes).filter(file=>file.endsWith('.js'))){
  filenames.add(file);
  vm.runInNewContext(fs.readFileSync(path.join(scenes,file),'utf8'),{
    registerStoryScene(scene){
      patterns.add(scene.id);
      for(const row of scene.lines){
        if(row.id)patterns.add(row.id);
        if(row.text){patterns.add(row.text);lineCount++;}
      }
    }
  },{filename:file});
}
assert(lineCount>0,'No preview dialogue to compare');
patterns.add(preview+'/');
const needles=[...patterns].map(text=>Buffer.from(text,'utf8'));
const site=process.argv[2]?path.resolve(process.argv[2]):root;
let files=0;
function scan(relative){
  const absolute=path.join(site,relative);
  const stat=fs.lstatSync(absolute);
  assert(!stat.isSymbolicLink(),'Unexpected symlink in distribution: '+relative);
  if(stat.isDirectory()){
    for(const name of fs.readdirSync(absolute))scan(path.join(relative,name));
    return;
  }
  assert(stat.isFile(),'Unexpected entry in distribution: '+relative);
  assert(!filenames.has(path.basename(relative))&&!relative.startsWith(preview+'/'),'Preview path shipped: '+relative);
  const bytes=fs.readFileSync(absolute);
  assert(!needles.some(needle=>bytes.includes(needle)),'Preview text, ID or link shipped: '+relative);
  files++;
}
if(process.argv[2]){
  assert(fs.statSync(path.join(site,'index.html')).isFile(),'Expected assembled game');
  for(const name of fs.readdirSync(site))scan(name);
}else{
  for(const name of ['index.html','url-transfer.html','sound-manifest.json','js','css','images','english','audio','life-quest'])scan(name);
}
console.log('PASS preview distribution:',lineCount,'private preview lines,',files,'files, 0 matches');
