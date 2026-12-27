// Puppet idle motion: registry, unit files and engine. No browser, no picture decoding.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const registry=read('js/battle-idle-media.js'),boundary=registry.indexOf('// 5s');
assert(boundary>0,'data-only boundary of the registry');
const {units,sources}=vm.runInNewContext(`${registry.slice(0,boundary)};({units:IDLE_PUPPET_DATA,sources:{...BATTLE_IDLE_MEDIA,...BATTLE_STATIC_MEDIA}})`,{});
const engineSource=read('js/idle-puppet.js');
assert(!engineSource.includes('Math.random('),'presentation must not consume the battle random sequence');
const context=vm.createContext({performance,console});
vm.runInContext(`${engineSource};globalThis.IdlePuppet=IdlePuppet;globalThis.supported=idlePuppetSupported();`,context);
assert.equal(context.supported,false,'without WebGL the existing video or still stays in use');
// Only a real GPU switches to puppet motion. Drawing WebGL on the CPU would be slower than the video.
const supported=renderer=>vm.runInNewContext(`${engineSource};idlePuppetSupported()`,{performance,WebGLRenderingContext:class{},HTMLImageElement:class{decode(){}},
  document:{createElement:()=>({getContext:()=>renderer&&{getExtension:name=>name==='WEBGL_debug_renderer_info'?{UNMASKED_RENDERER_WEBGL:1}:{loseContext(){}},getParameter:()=>renderer}})}});
for(const gpu of ['ANGLE (Samsung Xclipse 940) on Vulkan 1.3.304','ANGLE (Qualcomm, Adreno (TM) 619, OpenGL ES 3.2)','Mali-G57 MC2','ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL 4.6)','Apple GPU'])assert.equal(supported(gpu),true,gpu);
for(const cpu of [null,'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)','llvmpipe (LLVM 20.1.2, 256 bits)','ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)'])assert.equal(supported(cpu),false,String(cpu));

// Width and height from a WebP header (VP8X, VP8L or VP8).
function webpSize(file){
  const b=fs.readFileSync(path.join(root,file));assert.equal(b.toString('latin1',0,4)+b.toString('latin1',8,12),'RIFFWEBP',file);
  const kind=b.toString('latin1',12,16);
  if(kind==='VP8X')return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
  if(kind==='VP8L'){const v=b.readUInt32LE(21);return [1+(v&0x3fff),1+(v>>>14&0x3fff)];}
  assert.equal(kind,'VP8 ',file);return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
}
const rows=[];
for(const [id,file] of Object.entries(units)){
  assert.match(file,new RegExp(`^images/monsters/puppet/${id}_v\\d+\\.json$`),`${id}: file name carries the unit id and a version`);
  const data=JSON.parse(read(file)),bounds=sources[id]?.sourceBounds,{atlas}=data;
  assert(bounds,`${id}: is also in the video or still registry`);
  assert.equal(data.id,id);assert.deepEqual(webpSize(file.replace('.json','.webp')),[atlas.w,atlas.h],`${id}: atlas size`);
  assert(atlas.w<=2048&&atlas.h<=2048,`${id}: atlas fits every WebGL device`);
  // data.art is where the still's canvas sits inside the drawn view. A different shape would shift the unit when motion starts.
  assert(Math.abs(data.art[2]/data.art[3]-bounds.width/bounds.height)<.002,`${id}: same canvas shape as the still`);
  for(const p of data.parts)assert(p.w>0&&p.h>0&&p.ax>=0&&p.ay>=0&&p.ax+p.w<=atlas.w&&p.ay+p.h<=atlas.h,`${id}/${p.id}: inside the atlas`);
  const make=seed=>new context.IdlePuppet(null,data,null,{seed}),a=make(7),b=make(7),c=make(8);
  assert(a.N<65536,`${id}: 16-bit indices`);
  let blinks=0,shut=0,drift=0,different=0;const low=Float32Array.from(a.rest),high=Float32Array.from(a.rest);
  for(let i=0;i<30*40;i++){
    for(const unit of [a,b,c]){unit.step(1/30);unit.shape();}
    if(shut<.5&&a.shut>=.5)blinks++;shut=a.shut;
    for(let j=0;j<a.pos.length;j++){
      const v=a.pos[j];assert(Number.isFinite(v),`${id}: finite positions`);
      if(v<low[j])low[j]=v;if(v>high[j])high[j]=v;drift=Math.max(drift,Math.abs(v-b.pos[j]));different=Math.max(different,Math.abs(v-c.pos[j]));
    }
  }
  assert.equal(drift,0,`${id}: the same seed repeats exactly`);assert(different>1,`${id}: two of the same unit do not move in step`);
  const travel=Math.max(...low.map((v,j)=>high[j]-v))/data.view[1];
  assert(travel>.01,`${id}: visibly moves`);assert(travel<.35,`${id}: stays in proportion`);
  if(data.motion.blink===0)assert.equal(blinks,0,`${id}: never blinks`);else assert(blinks>=4,`${id}: blinks`);
  rows.push({id,parts:data.parts.length,atlas:`${atlas.w}x${atlas.h}`,blinks,travel:+(travel*100).toFixed(1)});
}
if(units.kimeragna){
  const {motion}=JSON.parse(read(units.kimeragna));
  assert.equal(motion.blink,0,'キメラグナ is an alchemical being and does not blink');assert.equal(motion.glow,.5,'キメラグナ eye glow');
}
console.table(rows);console.log(`PASS puppet idle motion data and engine (${rows.length} units)`);
