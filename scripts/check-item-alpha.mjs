import assert from 'node:assert/strict';
import fs from 'node:fs';

// MB-15-04/05. The two pending comparisons are pinned to their original
// files so they cannot silently become permanent opaque exceptions.
const opaqueAllowed = ['kilo_data','mega_data','doom_fragment'];
const pendingComparison = {
  fire_orb:'images/items/fire_orb.webp',
  fine_unstable_alchemy_matter:'images/items/fine_unstable_alchemy_matter_art_v1.webp'
};
const cutouts = ['contract_scroll','gold_contract_scroll','rainbow_contract_scroll','metal_ore','fine_metal_ore','fine_monster_bone'];

export async function checkItemAlpha(page){
  const registry=await page.evaluate(()=>({...ITEM_IMG}));
  for(const [id,src] of Object.entries(pendingComparison))assert.equal(registry[id],src,id);
  for(const id of cutouts){
    assert.equal(registry[id],`images/items/${id}_art_v2.webp`);
    const original=fs.statSync(`images/items/${id}_art_v1.webp`).size;
    const size=fs.statSync(registry[id]).size;
    assert(size<=Math.min(300*1024,original*1.5),id+' replacement size');
  }
  const results=await page.evaluate(async registry=>{
    const results={};
    for(const [id,src] of Object.entries(registry)){
      const img=new Image();img.src=src;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
      const rgba=ctx.getImageData(0,0,img.width,img.height).data;
      let min=255;for(let i=3;i<rgba.length;i+=4)min=Math.min(min,rgba[i]);
      results[id]=min;
    }
    return results;
  },registry);
  assert.deepEqual(Object.keys(results).filter(id=>results[id]===255).sort(),
    [...opaqueAllowed,...Object.keys(pendingComparison)].sort(),'不透明を許す道具3件と比較待ちの原画2件');
  await page.evaluate(ids=>{
    for(const id of ids){save.items[id]=2;registerItemDex(id);}
    show('itemDex');renderItemDex();
  },cutouts);
  async function checkComposites(locator,id){
    assert.equal(await locator.count(),1,id);
    const samples=await locator.evaluate(async img=>{
      await img.decode();
      const w=img.naturalWidth,h=img.naturalHeight;
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d',{willReadFrequently:true});
      const corners=[[0,0],[w-1,0],[0,h-1],[w-1,h-1]];
      const pixel=([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data);
      ctx.drawImage(img,0,0);
      const alpha=corners.map(p=>pixel(p)[3]),center=pixel([w>>1,h>>1]);
      const composites=['#fff','#000'].map(color=>{
        ctx.fillStyle=color;ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0);
        return {corners:corners.map(pixel),center:pixel([w>>1,h>>1])};
      });
      return {alpha,center,composites};
    });
    assert.deepEqual(samples.alpha,[0,0,0,0],id);
    assert.equal(samples.center[3],255,id+' opaque center');
    for(const [i,composite] of samples.composites.entries()){
      const v=i===0?255:0;
      for(const corner of composite.corners)assert.deepEqual(corner,[v,v,v,255],id);
      assert.deepEqual(composite.center,samples.center,id);
    }
  }
  for(const id of cutouts){
    await checkComposites(page.locator(`#itemDexList img[src="${registry[id]}"]`),id);
    await page.evaluate(id=>showItemDexDetail(id),id);
    await checkComposites(page.locator('#itemDexDetail .item-dex-detail-image img'),id);
  }
  await page.evaluate(ids=>{
    show('itemGacha');
    showGachaResult('item',{},ids.map(id=>({item:ITEM_DEX_BY_ID[id]})));
  },cutouts);
  for(const id of cutouts)await checkComposites(page.locator(`#gachaResultCards img[src="${registry[id]}"]`),id);
  await page.evaluate(()=>dismissGachaResult(false));
  console.log('MB-15-04/05 PASS: six cutouts over white and black on inventory list, dex detail and result cards; three permitted opaque designs and two pending originals.');
}
