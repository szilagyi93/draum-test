const {createGame,renderer,draw,dist}=require('./engine.js')
const {parse,messages,edited}=require('./server.cjs')
function runDemo(seed=7,support=true){
 const g=createGame(seed),p=g.p,stats=[]
 const tick=k=>g.update(1/60,k)
 let time=0
 function solve(){
   for(let i=0;i<9&&g.mode==='circuit';i++)g.switchCell(g.hint())
   if(g.mode==='circuit')throw Error('unsolved')
 }
 for(let stage=0;stage<5;stage++){
  const z=stage*72
  function go(x,d,defend=false){
   const dest={x,z:z+d}
   for(let frame=0;frame<60*90;frame++){
    if(g.mode==='dead')throw Error('dead '+[stage,d,p.x,p.z,g.kills])
    if(g.mode!=='play')throw Error('unexpected mode '+g.mode)
    if(!defend&&dist(p,dest)<.35||defend&&g.phase===3)return
    if(p.hp<45)g.action('KeyH')
    const enemies=g.actors.filter(o=>!o.npc&&o.hp>0&&(!o.boss||g.phase>=2)&&dist(p,o)<22&&g.clear(p,o,1.42)).sort((a,b)=>dist(p,a)-dist(p,b))
    if(g.phase&&enemies.length&&!g.race){
     const e=enemies[0],distance=dist(p,e)
     if(!g.emp&&distance<14)g.action('KeyQ')
     if(distance<2.5&&e.stun&&!e.boss)g.action('KeyF')
     p.a=Math.atan2(e.x-p.x,e.z-p.z)-Math.asin(Math.min(.97,.93/distance))
     g.pitch=.048/.96-.29/(distance+2.95)
     if(distance<1.1){p.a=Math.atan2(e.x-p.x,e.z-p.z);tick({KeyS:true});continue}
     tick({aim:true,fire:true})
    }else{
     p.a=Math.atan2(x-p.x,z+d-p.z);g.pitch=0
     tick({KeyW:dist(p,dest)>.35,ShiftLeft:g.race>0})
    }
   }
   throw Error('stuck '+[stage,d,p.x,p.z,g.kills,g.phase,g.hold,g.actors.filter(o=>o.hp>0).map(o=>[o.x,o.z,o.hp])])
  }
  go(-1,5);g.interact();if(g.mode!=='talk')throw Error('no npc')
  if(support)g.assist();g.leave()
  go(0,12);go(-1,23);go(5,26)
  g.interact()
  if(!['hack','circuit'].includes(g.mode))throw Error('missing hack')
  if(g.mode==='circuit'){solve()}else
  for(let n of g.seq)g.key(n)
  go(1,32);go(-5,36);go(-5,42);go(-3,48);go(-4,54)
  if(stage===1||stage===3)go(-4,54,true)
  else if(stage===4){go(0,60);if(g.phase!==3)throw Error('boss')}
  else{g.interact();solve();if(g.mode==='hack')for(let n of g.seq)g.key(n)}
  go(-3,60);go(-3,66);go(0,68)
  if(g.phase!==3)throw Error('phase '+g.phase)
  stats.push([stage,Math.round(g.t-time),g.kills,Math.round(p.hp)]);time=g.t
  g.interact();if(g.mode==='upgrade')g.upgrade(stage%3)
 }
 if(g.mode!=='choice')throw Error('no finale')
 return stats
}
const assert=(ok,msg)=>{if(!ok)throw Error(msg)}
for(let seed of [1,2,7,9]){
 for(const support of [true,false]){
  const stats=runDemo(seed,support)
  assert(stats.length===5,'districts')
  console.log('Finale reached',seed,support,stats)
 }
}
const test=createGame()
test.p.z=5;test.interact();test.update(1)
assert(test.mode==='talk'&&test.t===0,'dialogue should pause')
test.leave();test.p.hp=0;test.update(.01)
assert(test.mode==='dead','death')
test.load(0);assert(test.p.hp===100,'restart')
test.puzzle();test.key((test.seq[0]+1)%4)
assert(test.timer===10&&test.index===0,'wrong key')
test.update(12);assert(test.mode==='play','timeout')
const render=renderer(320,180)
for(let i=0;i<5;i++){
 test.load(i)
 const frame=draw(render,test)
 assert(frame.length===320*180*4&&new Set(frame).size>90,'invalid frame')
}
assert(parse('{"speech":"Ok","help":true}').help,'positive answer')
assert(!parse('{"speech":"Ok","help":"true"}').help,'strict boolean')
assert(messages({stage:0,phase:0,allies:[],text:'hello',history:[{role:'system',content:'x'}]}).length===2,'role filtering')
assert(parse('Itt vagyok.').speech==='Itt vagyok.'&&!parse('Segítek.').help,'plain reply')
assert(parse('<think>private</think>Értem.').speech==='Értem.','hidden reasoning')
for(const raw of [null,'','{"speech":','<think>unfinished']){
 let rejected=false
 try{parse(raw)}catch{rejected=true}
 assert(rejected,'invalid reply')
}
const social=createGame(),a=social
a.p.z=5
a.interact()
a.decide(parse('{"speech":"Őrség!","action":"alarm","help":true}'))
assert(a.alarm&&!a.help&&a.actors[1].alert,'alarm')
a.decide({action:'follow'})
assert(a.person.order==='stay','needs apology')
a.decide({action:'reconcile'})
a.decide({action:'follow',attitude:'warm'})
a.leave()
a.update(1/60)
assert(a.actors[1].stun>0,'cover fire')
for(let i=0;i<130;i++)a.update(1/60,{KeyW:true})
assert(a.npc.z>9,'escort moves')
a.action('KeyT')
assert(a.mode==='talk','radio')
a.decide({action:'stay'})
a.decide({action:'divert'})
a.leave()
a.update(.01)
assert(a.diversion>15&&a.person.order==='stay','decoy')
a.update(.01,{fire:true})
a.decide({action:'divert'})
assert(!a.diversion,'one decoy only')
a.history.push({role:'user',content:'Teszt'})
a.load(0)
assert(a.history.length===1&&a.person.trust===1,'retry memory')
a.load(1)
assert(a.social().reports[0].name==='Nara'&&a.social().reports[0].trust===1,'reputation')
assert(parse('{"speech":"...","action":"anything"}').action==='talk','reject unknown action')
const line={speech:'Veled én megyek.',action:'follow',attitude:'warm',help:true}
const fixed=edited(line,'Veled megyek.')
assert(fixed.speech==='Veled megyek.'&&fixed.action==='follow'&&fixed.help&&fixed.attitude==='warm','dialogue only')
for(const bad of ['','<think>...','{"action":"alarm"}','Várj 42 percet!','Javítva: Igen.']){
 assert(edited(line,bad)===line,'retain original dialogue')
}
console.log('PASS')
