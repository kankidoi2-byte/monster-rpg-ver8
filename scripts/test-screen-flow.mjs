import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(...names) {
  const context=vm.createContext({
    window:{addEventListener(){}},
    document:{addEventListener(){},getElementById(){return null;}}
  });
  for(const name of names){
    const url=new URL('../js/'+name+'.js',import.meta.url);
    vm.runInContext(fs.readFileSync(url,'utf8'),context,{filename:name});
  }
  return context;
}

function navigate(from,requested,{to=requested,replay=false,practice=false,cinema=false}={}){
  const ui=load('ui','gacha-ui');
  const events=[];
  let active=from;
  const screen={
    id:to,
    classList:{
      remove(){active=null;},
      add(){active=to;events.push('enter '+to);}
    }
  };
  Object.assign(ui.document,{
    body:{dataset:{storyPractice:practice?'1':''}},
    querySelector:()=>({id:active}),
    querySelectorAll:()=>[screen],
    getElementById:id=>id===to?screen:null
  });
  Object.assign(ui,{
    events,
    closeGameConfirmForNavigation(){events.push('close');},
    cancelPendingCharacterGacha(){events.push('cancel');},
    dismissUiNotice(){events.push('dismiss');},
    MonsterFeedback:{screenChanged:(id,previous)=>events.push(previous+'->'+id)},
    replayUiMotion(){},updateAppNavigation(){},
    updateAppResourceBar(){events.push('resources');},
    updateContractorRankHeader(){events.push('rank');},
    renderHome(){events.push('home');},renderStoryMode(){events.push('story');},
    handleTutorialScreenChange:id=>events.push('guide '+id),
    scheduleContractorRankUpPresentation(){events.push('reward');},
    clearTimeout(){events.push('clear');},
    closeGachaRates(){}
  });
  vm.runInContext(`
    gachaTab='skill';
    openGachaTab=tab=>{gachaTab=tab;events.push('tab '+tab);};
    dismissGachaResult=()=>{events.push('result');gachaResultSession=null;};
    if(${cinema}){
      gachaResultSession={};
      gachaCinema={finish(){events.push('finish');gachaResultSession={};}};
    }
  `,ui);
  ui.show(requested,{readOnlyStoryReplay:replay});
  assert.equal(active,to);
  return events;
}

assert.deepEqual(navigate('battle','home'),[
  'close','cancel','enter home','battle->home','resources','rank','home','guide home','reward'
]);
assert.deepEqual(navigate('home','battle').slice(2,5),['dismiss','enter battle','home->battle']);
assert.deepEqual(navigate('home','skillGacha',{to:'gachaHub',cinema:true}),[
  'close','result','finish','cancel','result','enter gachaHub','home->gachaHub',
  'resources','rank','tab skill','guide skillGacha','reward'
]);
assert.deepEqual(navigate('home','characterGacha',{to:'gachaHub'}),[
  'close','enter gachaHub','home->gachaHub','resources','rank','tab character','guide gachaHub','reward'
]);
assert.equal(navigate('home','gachaHub').at(-3),'tab character');
assert.equal(navigate('gachaHub','gachaHub').at(-3),'tab skill');
for(const flags of [{replay:true},{practice:true}]){
  assert.deepEqual(navigate('prologuePart2','storyMode',flags),[
    'close','cancel','enter storyMode','prologuePart2->storyMode','story','clear'
  ]);
}

// The highlighted card can be replaced during equipment changes or rotation.
function guide(width,height){
  const ui=load('tutorial');
  const box=(left,top,w,h)=>({left,top,width:w,height:h,right:left+w,bottom:top+h});
  const classes=new Set();
  const card={
    classList:{add:name=>classes.add(name)},
    getBoundingClientRect:()=>box(30,height/2-40,82,80)
  };
  const detached={isConnected:false,classList:{remove:name=>classes.delete(name)}};
  const bubble={style:{},getBoundingClientRect:()=>box(0,0,290,230),querySelector:()=>null};
  const tools={style:{},getBoundingClientRect:()=>box(width-115,8,100,36)};
  const overlay={classList:{contains:name=>name==='is-ui-guide-step'},querySelector:()=>tools};
  const arrow={style:{},classList:{toggle(name,on){this[name]=on;}}};
  const elements={tutorialBubble:bubble,tutorialOverlay:overlay,tutorialArrow:arrow};
  const summary={getBoundingClientRect:()=>box(0,0,width,72)};
  ui.document.getElementById=id=>elements[id];
  ui.document.querySelector=s=>s==='#card'?card:s==='#skillEdit.active #skillEditTarget'?summary:null;
  Object.assign(ui.window,{innerWidth:width,innerHeight:height});
  const state=vm.runInContext('tutorialUiState',ui);
  Object.assign(state,{active:true,target:detached,steps:[{id:'edit',target:'#card',advanceOnTarget:true}]});
  ui.positionTutorialUi();
  assert.equal(state.target,card);
  assert(classes.has('tutorial-target-active'));
  assert.equal(bubble.style.visibility,'visible');
  const left=parseFloat(bubble.style.left),top=parseFloat(bubble.style.top);
  const bottom=top+Math.min(230,parseFloat(bubble.style.maxHeight));
  assert(top>=tools.getBoundingClientRect().bottom && bottom<=height);
  assert(left>71 || top>height/2 || bottom<height/2,'the card center must remain tappable');
  return {left,top,arrowHidden:arrow.classList['is-empty']};
}
const portrait=guide(360,780);
assert.equal(portrait.arrowHidden,false);
const landscape=guide(780,360);
assert(landscape.left>112 && landscape.arrowHidden,'side placement must hide the vertical arrow');
console.log('PASS screen flow: battle return, gacha cleanup and routing, replay, practice, replacement cards and rotation');
