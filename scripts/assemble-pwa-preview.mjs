// Reproduce the public staging order without modifying the source tree. Device
// mode uses only loopback test endpoints. Never feed that fixture to deployment.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../',import.meta.url));
const [deployment,destination,mode]=process.argv.slice(2);
if(!destination||!deployment||mode&&!['--device-fixture'].includes(mode))throw Error('usage: node scripts/assemble-pwa-preview.mjs DEPLOYMENT_CHECKOUT NEW_DIRECTORY [--device-fixture]');
const site=path.resolve(destination),prep=fs.mkdtempSync(path.join(os.tmpdir(),'monster-pwa-'));
fs.mkdirSync(site); // Never replace an existing directory.
const run=(file,...args)=>execFileSync(process.execPath,[file,...args],{stdio:'inherit'});
try{
  for(const p of ['js','css','audio','images','english','life-quest','index.html','url-transfer.html','sound-manifest.json'])fs.cpSync(path.join(source,p),path.join(site,p),{recursive:true});
  for(const p of ['js','scripts'])fs.mkdirSync(path.join(prep,p));
  for(const p of ['index.html','js/notices-data.js'])fs.copyFileSync(path.join(source,p),path.join(prep,p));
  run(path.resolve(deployment,'scripts/prepare.mjs'),prep);
  for(const p of ['js','index.html','url-transfer.html'])fs.cpSync(path.join(prep,p),path.join(site,p),{recursive:true});
  run(path.resolve(deployment,'scripts/prune-unreferenced-motion.mjs'),site,source);
  if(mode==='--device-fixture')for(const name of ['feedback','personal-gifts','analytics']){
    const f=path.join(site,'js',name+'.js'),s=fs.readFileSync(f,'utf8');
    if(!s.includes('https://monster-battle-records.kanki-doi-2.chatgpt.site'))throw Error('receiver URL has changed');
    fs.writeFileSync(f,s.replace('https://monster-battle-records.kanki-doi-2.chatgpt.site',''));
  }
  if(mode==='--device-fixture')fs.copyFileSync(path.join(source,'scripts/pwa-device-media.html'),path.join(site,'js/pwa-device-media.html'));
  run(path.join(source,'scripts/build-pwa.mjs'),site);
}finally{fs.rmSync(prep,{recursive:true,force:true});}
