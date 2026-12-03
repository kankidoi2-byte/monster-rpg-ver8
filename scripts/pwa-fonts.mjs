import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../',import.meta.url));
export function copyPwaFonts(out){
  const fonts=path.join(out,'life-quest/fonts');
  fs.mkdirSync(fonts,{recursive:true});
  const css=[];
  for(const [family,subsets,styles] of [['Chakra Petch',['latin'],['500-normal','600-normal','700-normal','700-italic']],['Zen Kaku Gothic New',['japanese','latin'],['400-normal','500-normal','700-normal','900-normal']]]){
    const slug=family.toLowerCase().replaceAll(' ','-'),dir=path.join(source,'node_modules/@fontsource',slug);
    fs.copyFileSync(path.join(dir,'LICENSE'),path.join(fonts,slug+'-LICENSE.txt'));
    for(const style of styles)for(const subset of subsets){
      const [weight,slant]=style.split('-'),name=slug+'-'+subset+'-'+style+'.woff2';
      fs.copyFileSync(path.join(dir,'files',name),path.join(fonts,name));
      css.push(`@font-face{font-family:"${family}";font-style:${slant};font-weight:${weight};font-display:swap;src:url("${name}") format("woff2");${subset==='latin'?'unicode-range:U+0000-00FF,U+2000-206F;':''}}`);
    }
  }
  fs.writeFileSync(path.join(fonts,'fonts.css'),css.join('\n'));
}
