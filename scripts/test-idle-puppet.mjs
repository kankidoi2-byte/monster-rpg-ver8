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
  for(const p of data.parts)assert(p.w>0&&p.h>0&&p.ax>=0&&p.ay>=0&&p.ax+(p.aw??p.w)<=atlas.w&&p.ay+(p.ah??p.h)<=atlas.h,`${id}/${p.id}: inside the atlas`);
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
  if(data.motion.blink!==0){
    // Every unit on screen starts at the same moment. The first blink must not come at a fixed time, or all of them blink together.
    const first=Array.from({length:24},(_,seed)=>{const unit=make(seed*7919+1);let t=0;while(unit.shut<.5&&t<20){unit.step(1/60);t+=1/60;}return t;});
    assert(Math.min(...first)>.4&&Math.max(...first)<5,`${id}: first blink within a few seconds`);assert(Math.max(...first)-Math.min(...first)>2,`${id}: first blinks are spread out`);
  }
  rows.push({id,parts:data.parts.length,atlas:`${atlas.w}x${atlas.h}`,blinks,travel:+(travel*100).toFixed(1)});
}
if(units.kimeragna){
  const {motion}=JSON.parse(read(units.kimeragna));
  assert.equal(motion.blink,0,'キメラグナ is an alchemical being and does not blink');assert.equal(motion.glow,.5,'キメラグナ eye glow');
}
if(units.doom_nemesion){
  // 滅亡の星ネメシオン stands heavily: the wings turn as flat boards and the skull keeps its shape.
  const data=JSON.parse(read(units.doom_nemesion)),unit=new context.IdlePuppet(null,data,null,{seed:3}),part=id=>unit.parts.find(p=>p.d.id===id);
  assert.equal(data.motion.blink,0,'滅亡の星ネメシオン does not blink');
  const skull=[],body=part('body');for(let i=body.a;i<body.b;i++)if(body.d.maps.j2[body.cell[i-body.a]]===255)skull.push(i);assert(skull.length>20,'skull points');
  const all=p=>Array.from({length:p.b-p.a},(_,i)=>p.a+i),groups={wingL:all(part('wingL')),wingR:all(part('wingR')),skull};
  const spread=(points,from)=>{let most=0;const [a,b]=[points[0],points[points.length-1]];for(const i of points)for(const j of [a,b])most=Math.max(most,Math.abs(Math.hypot(unit.pos[i*2]-unit.pos[j*2],unit.pos[i*2+1]-unit.pos[j*2+1])-Math.hypot(from[i*2]-from[j*2],from[i*2+1]-from[j*2+1])));return most;};
  let low=1e9,high=-1e9;const chest=all(body).reduce((best,i)=>Math.hypot(unit.rest[i*2]-446,unit.rest[i*2+1]-336)<Math.hypot(unit.rest[best*2]-446,unit.rest[best*2+1]-336)?i:best,body.a);
  for(let i=0;i<30*40;i++){unit.step(1/30);unit.shape();for(const [name,points] of Object.entries(groups))assert(spread(points,unit.rest)<2,`滅亡の星ネメシオン ${name}: turns without bending`);low=Math.min(low,unit.pos[chest*2+1]);high=Math.max(high,unit.pos[chest*2+1]);}
  assert(high-low<8,`滅亡の星ネメシオン: the chest hardly rises (${(high-low).toFixed(1)}px)`);
}
if(units.false_dragon_alfa){
  // 偽竜 code:alfa is a machine: rigid wings, both elbows on one cue, and a chest that rises, holds, falls and then rests.
  const data=JSON.parse(read(units.false_dragon_alfa)),unit=new context.IdlePuppet(null,data,null,{seed:3}),part=id=>unit.parts.find(p=>p.d.id===id);
  assert.equal(data.motion.blink,0,'偽竜 code:alfa does not blink');assert.equal(data.motion.glow,2,'偽竜 code:alfa glow');
  const rigid=['warmL','warmR','fanL','fanR'].map(id=>part(id)),length=(p,from)=>Math.hypot(from[p.a*2]-from[(p.b-1)*2],from[p.a*2+1]-from[(p.b-1)*2+1]);
  const turn=p=>{const a=p.a,b=p.b-1;return Math.atan2(unit.pos[b*2+1]-unit.pos[a*2+1],unit.pos[b*2]-unit.pos[a*2]);};
  let rest=0,moved=0;const fan=[];
  for(let i=0;i<30*40;i++){
    unit.step(1/30);unit.shape();for(const p of rigid)assert(Math.abs(length(p,unit.pos)-length(p,unit.rest))<.5,`偽竜 code:alfa ${p.d.id}: turns without bending`);
    if(unit.breath===0)rest++;fan.push(turn(part('fanR')));
  }
  moved=(Math.max(...fan)-Math.min(...fan))*180/Math.PI;
  assert(rest>30*8,'偽竜 code:alfa rests between breaths');assert(moved>8&&moved<25,`偽竜 code:alfa wings move (${moved.toFixed(1)} degrees)`);
  const cue=id=>data.parts.find(p=>p.id===id).swing.map(s=>s.g).join();assert.equal(cue('armL'),cue('armR'),'偽竜 code:alfa: both arms move together');
}
console.table(rows);console.log(`PASS puppet idle motion data and engine (${rows.length} units)`);
