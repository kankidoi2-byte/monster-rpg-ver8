// Run on the assembled distribution AFTER URL migration overlays and media pruning.
import {copyPwaFonts} from './pwa-fonts.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../',import.meta.url));
if(!process.argv[2])throw Error('Pass the assembled runtime directory');
const out=path.resolve(process.argv[2]), hash=x=>createHash('sha256').update(x).digest('hex');
for(const file of ['sw.js','manifest.webmanifest'])if(path.resolve(source,file)!==path.join(out,file))fs.copyFileSync(path.join(source,file),path.join(out,file));
const index=path.join(out,'index.html'),html=fs.readFileSync(index,'utf8');
if(!html.includes('name="mb-offline-build"'))fs.writeFileSync(index,html.replace('</head>','<meta name="mb-offline-build" content="1">\n</head>'));
// The deployment overlay supplies its own transfer page. Sync its tab title before hashing.
const transfer=path.join(out,'url-transfer.html'),transferHtml=fs.readFileSync(transfer,'utf8');
const gameName=JSON.parse(fs.readFileSync(path.join(out,'manifest.webmanifest'),'utf8')).name;
const branded=transferHtml.replace(/<title>[^<]* お引っ越し<\/title>/,()=>`<title>${gameName} お引っ越し</title>`);
if(branded!==transferHtml)fs.writeFileSync(transfer,branded);
copyPwaFonts(out);
const rows=[];
function add(p){
  const f=path.join(out,p),s=fs.statSync(f);
  if(s.isDirectory()){for(const name of fs.readdirSync(f).sort())add(p+'/'+name);return;}
  if(!/\.(?:html|js|css|json|webmanifest|webp|png|jpg|jpeg|gif|svg|ico|avif|woff2?|ttf|mp3|m4a|ogg|wav|webm|mp4)$/i.test(p)||p.startsWith('images/drift/'))return;
  // Installing the worker precedes user input. Keep sound files and their
  // manifest available for on-demand caching and explicit offline downloads.
  // 序章の立ち絵と背景は枚数が多いので、読むときに取り込む。
  const lazy=p==='sound-manifest.json'||p.startsWith('audio/')||p.startsWith('images/story/prologue-v2/')||/\.(webm|mp4)$/i.test(p);
  rows.push({p,n:s.size,h:hash(fs.readFileSync(f)),lazy});
}
for(const p of ['index.html','url-transfer.html','sound-manifest.json','manifest.webmanifest','js','css','images','english','life-quest','audio'])add(p);
const version=hash(JSON.stringify(rows)+hash(fs.readFileSync(path.join(out,'sw.js')))).slice(0,24);
const bytes=xs=>xs.reduce((a,x)=>a+x.n,0),spec={version,initial:bytes(rows.filter(r=>!r.lazy)),total:bytes(rows),rows};
fs.writeFileSync(path.join(out,'pwa-assets.js'),'self.PWA_ASSETS='+JSON.stringify(spec)+';\n');
console.log(JSON.stringify({version,initial:spec.initial,total:spec.total,files:rows.length}));
