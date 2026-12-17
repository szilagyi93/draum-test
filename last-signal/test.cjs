const {createGame,renderer,draw,dist}=require('./engine.js')
const {parse,messages,edited}=require('./server.cjs')
function runDemo(seed=7,support=true,fps=true){
 const g=createGame(seed),p=g.p,stats=[];g.fps=fps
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
     p.a=Math.atan2(e.x-p.x,e.z-p.z)-(fps?0:Math.asin(Math.min(.97,.93/distance)))
     g.pitch=fps?-.09/distance+9.81*(distance-14)/(2*38*38):.048/.96-.29/(distance+2.95)
     if(distance<1.1){p.a=Math.atan2(e.x-p.x,e.z-p.z);tick({KeyS:true});continue}
     // A shoulder can peek out while the barrel is obstructed. Sidestep after a blocked volley.
     const blocked=g.paint.some(m=>m.col===0x40faff&&m.life>4.65&&dist(m,p)<distance+1)
     tick({aim:true,fire:true,KeyA:blocked&&frame%150<75,KeyD:blocked&&frame%150>=75})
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
assert(a.actors[1].stun<=0,'no instant stun')
for(let i=0;i<24;i++)a.update(1/60)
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
const cityTest=createGame(),q=cityTest.p
for(let n=0;n<5;n++){
 cityTest.load(n)
 const z=n*72
 for(const sign of [-1,1]){
  for(const cross of [12,36,60]){
   q.x=0;q.z=z+cross
   for(let i=0;i<116;i++)cityTest.move(q,sign*.25,0)
   assert(Math.abs(q.x-sign*29)<.01,'crossing '+[n,sign,cross,q.x])
  }
  for(let i=0;i<192;i++)cityTest.move(q,0,-.25)
  assert(q.z===z+12,'outside route '+[n,sign,q.z])
 }
 cityTest.phase=1
 for(const item of cityTest.items){
  q.x=item.x;q.z=item.z
  assert(!cityTest.floor(q.x,q.z),'interactable inside wall')
  cityTest.interact()
  assert(item.used,'item consumed')
 }
 assert(cityTest.phase===2&&cityTest.med===(n>=2?4:3)&&cityTest.evidence.length===n+1,'bonus')
}
cityTest.load(0)
cityTest.action('Space')
for(let i=0;i<24;i++)cityTest.update(1/60,{Space:true})
assert(q.y>1.6&&cityTest.ammo===28,'jump without fire')
cityTest.action('Space')
for(let i=0;i<42;i++)cityTest.update(1/60)
assert(q.grounded&&q.y===0,'no double jump')
q.x=-4;q.z=12
cityTest.action('Space')
for(let i=0;i<45;i++)cityTest.update(1/60,{KeyW:i<28})
assert(q.grounded&&q.y===1.4,'land on cover')
cityTest.load(0)
cityTest.update(1/60,{tap:true})
assert(cityTest.ammo===27,'short click')
cityTest.action('Digit2')
for(let i=0;i<14;i++)cityTest.update(1/60,{fire:true})
assert(cityTest.silenced===9&&cityTest.ammo===27,'pistol')
cityTest.action('KeyX')
for(let i=0;i<12;i++)cityTest.update(1/60,{KeyD:true})
assert(q.x>3&&cityTest.dash>2,'dash')
cityTest.action('Tab')
assert(cityTest.mode==='map','district map')
assert(messages({stage:0,phase:0,history:[],text:'Ki Lili?',allies:[]})[0].content.includes('Nara Lili nővére'),'story')

const arena=createGame(),guard=arena.actors[1]
guard.x=0;guard.z=13
const tickShot=()=>arena.update(1/60)
arena.update(1/60,{tap:true})
assert(guard.hp===70&&arena.shots.length===1,'no instant damage')
assert(arena.crowd.some(c=>c.panic>0),'gunshot scares crowd')
const round=arena.shots[0],vy=round.vy
tickShot()
assert(round.vy<vy&&round.z>3,'gravity')
for(let i=0;i<18;i++)tickShot()
assert(guard.hp===47&&arena.shots.length===0&&arena.sparks.length,'damage on impact once')
arena.update(1/60,{tap:true})
guard.x=6
for(let i=0;i<22;i++)tickShot()
assert(guard.hp===47,'moving out of line dodges ball')
const cover=createGame()
cover.p.x=-4;cover.p.z=11
const incoming={x:-4,y:1,z:16,vx:0,vy:0,vz:-120,damage:20,enemy:true,col:0xff2222,life:2}
cover.shots.push(incoming)
cover.update(.08)
assert(cover.p.hp===100&&cover.paint.length===1&&cover.sparks.length>0&&cover.shots.length===0,'swept cover')
cover.shots.push({...incoming,x:-4,z:12,y:1,life:2})
cover.update(.02)
assert(cover.p.hp===80,'incoming damage')
const storeGame=createGame()
storeGame.p.x=storeGame.vendor.x;storeGame.p.z=storeGame.vendor.z
storeGame.interact()
assert(storeGame.mode==='shop'&&storeGame.trade('ammo')&&storeGame.pierce===12,'buy boost')
assert(storeGame.credits===20&&!storeGame.trade('kit'),'insufficient credit')
storeGame.shop.price=20
assert(storeGame.trade('kit')&&storeGame.credits===0,'negotiated price')
assert(messages({stage:0,merchant:true,price:30,text:'Alku?',history:[],allies:[]})[0].content.includes('Bori'),'trader prompt')

const district=createGame()
function advance(city,seconds){for(let i=0;i<60*seconds;i++)city.update(1/60)}
for(let i=0;i<5;i++){
 district.load(i);advance(district,6)
 const e=district.incident
 assert(e.state==='blocked','meet in '+i+' '+JSON.stringify(e))
 district.p.x=e.rider.x;district.p.z=e.rider.z
 assert(district.canIntervene(),'reach courier')
 district.action('KeyG')
 assert(district.rep[0]>0&&district.rep[3]<0&&district.shop.price<40,'faction help')
 assert(!district.tactic(e,'flee'),'late AI response')
 const wallet=district.credits
 district.action('KeyG')
 assert(district.credits===wallet,'one settlement only')
}
district.person.log.push({role:'user',content:'Emlékszel?'})
district.shop.history.push({role:'user',content:'Olcsóbban?'})
const restored=createGame()
assert(restored.restore(district.save()),'restore checkpoint')
assert(restored.stage===4&&restored.shop.price===20&&restored.history[0].content==='Emlékszel?'&&restored.shop.history.length===1,'restore history')
assert(restored.incident.state==='done'&&restored.credits===district.credits,'no duplicate rewards')
assert(!restored.restore('broken')&&!restored.restore('{"version":42}'),'bad save')
for(const plan of ['patrol','flee','stall','offline','deal']){
 const w=createGame();advance(w,6)
 const e=w.incident
 assert(!w.tactic(e,'arbitrary'),'reject unknown tactic')
 if(plan==='deal'){
  w.p.x=e.rider.x;w.p.z=e.rider.z;w.action('KeyB')
  assert(w.diversion>0&&w.rep[3]===2&&w.person.trust<0,'gang deal')
 }else if(plan!=='offline')assert(w.tactic(e,plan),'tactic')
 advance(w,32)
 assert(e.state==='done'&&e.outcome===({stall:'lost',offline:'lost'}[plan]||plan),'street outcome '+plan+' '+JSON.stringify(e))
}
assert(messages({street:true,stage:0,allies:[],text:'',history:[]})[0].content.includes('patrol'),'world prompt')

assert(runDemo(7,true,false).length===5,'TPS campaign')
for(const gun of ['Digit1','Digit2']){
 const fp=createGame(),view=renderer(320,180)
 assert(fp.first()&&fp.camera().x===fp.p.x,'eye position')
 fp.action(gun)
 const hold=n=>{for(let i=0;i<n;i++)fp.update(1/60,{aim:true})}
 hold(5)
 assert(fp.ads>0&&fp.ads<1,'raise gradually')
 hold(10)
 assert(fp.ads===1,'sights up')
 fp.pitch=.05
 const cam=fp.camera()
 draw(view,fp)
 const [u,v]=view.project(cam.x,cam.y+14*fp.pitch,cam.z+14)
 assert(Math.abs(u-160)<.01&&Math.abs(v-90)<.01,'sight alignment')
 fp.update(1/60,{aim:true,fire:true})
 const shot=fp.shots[0],dt=(cam.z+14-shot.z)/shot.vz
 assert(Math.abs(shot.x+dt*shot.vx-cam.x)<.001&&Math.abs(shot.y+dt*shot.vy-4.905*dt*dt-cam.y-14*fp.pitch)<.001,'14 m zero')
 fp.action('KeyR');hold(12)
 assert(fp.reload&&fp.ads===0,'lower on reload')
 hold(100)
 assert(fp.ads===1,'raise after reload')
 for(let i=0;i<12;i++)fp.update(1/60)
 assert(fp.ads===0,'release')
 fp.action('KeyV');assert(!fp.first(),'shoulder view')
 fp.action('KeyV');assert(fp.first(),'eye view')
}
// Free district: exercise the simulation without a browser or model server.
{
 const {settle}=require('./engine.js')
 const game=settle(createGame()),w=game.town
 assert(game.residents().length===48&&!game.actors.length,'no mission enemies')
 game.update(1/60,{fire:true,aim:true})
 assert(game.holstered&&!game.aim&&game.ammo===28,'peaceful entry')
 game.action('KeyL');assert(!game.holstered,'draw weapon')
 game.action('KeyL')
 game.p.z=8
 const cost=game.price(),stock=w.stock
 game.action('KeyG')
 assert(w.bag===1&&w.credits===60-cost&&w.stock===stock-1,'market purchase')
 game.action('KeyE')
 const friend=game.guest
 assert(game.mode==='visit'&&game.offer(friend)&&game.invite(friend,'tea'),'share and invite')
 game.mode='play'
 game.advanceTown(22)
 assert(friend.dest===4&&friend.here,'guest gets to tea across the district')
 assert(w.folk.some(c=>c.bought===1)&&w.log.some(l=>l.includes('vacsorát vett')),'resident trade')
 game.advanceTown(41)
 assert(game.residents().some(c=>c.dance),'club at night')
 const back=settle(createGame(),game.save())
 assert(back.personById(friend.id).trust===1&&back.town.credits===w.credits,'city save')
 game.advanceTown(36)
 assert(w.folk.some(c=>c.parents.includes(1)&&c.parents.includes(2)),'new household member')
 game.advanceTown(120)
 assert(w.folk.some(c=>c.paid===2),'work income')
 game.advanceTown(288*2)
 assert(!game.residents().some(c=>c.id===22),'aging and death')
 assert(game.residents().some(c=>c.id>2&&c.mate!=null),'new relationships')
 const sim=settle(createGame())
 sim.advanceTown(12)
 const {a,b}=sim.pair
 a.friends[b.id]=2
 assert(sim.outing(sim.pair,'tea','Jössz teázni?')&&b.order===4&&a.order===4,'ambient outing')
 assert(messages({city:true,text:'Szia!',history:[]})[0].content.includes('Ködpiac'),'resident prompt')
 assert(parse('{"speech":"Mehetünk.","action":"tea"}',true).action==='tea','city decision')
 assert(parse('{"speech":"Mehetünk.","action":"tea"}').action==='talk','campaign separation')
}
{
 const {settle}=require('./engine.js')
 for(let slot=0;slot<=5;slot++){
  const g=settle(createGame())
  g.action('KeyY');g.action('Digit'+slot)
  const target=g.actors[0]
  target.z=[2.5,8,8,5,9,3][slot]
  for(let j=0;j<90;j++)g.update(1/60,{fire:true})
  assert(target.hp<=0,'drone hit by '+slot)
  if(slot===4)assert(g.bombs===2&&g.burst,'one grenade per press')
  draw(renderer(320,180),g)
 }
 const g=settle(createGame())
 g.action('Digit2');g.update(.016,{fire:true})
 const nara=g.personById(0),bori=g.personById(1)
 assert(nara.mem.length===1&&!bori.mem.length,'local witness only')
 assert(g.gossip(nara,bori)&&!g.gossip(nara,bori),'gossip once')
 const back=settle(createGame(),g.save())
 assert(back.personById(1).mem[0].via==='Nara','remember source')
 assert(!back.gossip(back.personById(0),back.personById(1)),'no duplicate after restore')
 g.socialChoice(nara,'apology');assert(nara.trust===0,'apology')
 g.socialChoice(nara,'fund');g.socialChoice(nara,'fund')
 assert(nara.fund===10&&g.town.credits===50,'once per day')
 assert(g.socialChoice(nara,'secret')!==nara.secret,'confidence gate')
 nara.trust=3
 assert(g.socialChoice(nara,'secret')===nara.secret,'trusted friend')
 nara.dispute=1;bori.dispute=0;g.socialChoice(nara,'peace')
 assert(bori.dispute===null&&nara.dispute===null,'peace')
 assert(parse('{"speech":"Ok","memory":"Találkozót ígért."}',true).memory,'dialog memory')
 const legacy=JSON.parse(g.save())
 for(const c of legacy.folk){delete c.mem;delete c.trait}
 assert(settle(createGame(),JSON.stringify(legacy)).personById(0).mem.length===0,'older saves')
}
{
 const {settle}=require('./engine.js')
 const setup=()=>{
  const g=settle(createGame()),c=g.personById(0)
  Object.assign(c,{x:0,z:5,a:Math.PI,step:null,lookUntil:g.town.time+8})
  return {g,c}
 }
 const {g,c}=setup()
 for(let n=0;n<45;n++)g.update(1/60)
 assert(g.speaker()===c&&g.address.line.includes('Dinner'),'spontaneous greeting')
 g.action('Digit2')
 for(let n=0;n<16;n++)g.update(1/60,{aim:true})
 assert(c.hands>g.town.time&&c.trust<0&&c.hp===100,'aim alone raises hands')
 g.action('KeyL');g.update(1/60)
 assert(!c.hands&&g.address.line.includes('talk'),'lower weapon')
 const test=setup()
 test.c.a=0;test.g.action('Digit1')
 for(let n=0;n<20;n++)test.g.observe(1/60)
 assert(!test.c.hands,'no sight behind')
 test.g.p.x=-6;test.g.p.z=24;test.g.p.a=-Math.PI/2
 Object.assign(test.c,{x:-22,z:24,a:Math.PI/2})
 assert(!test.g.clear(test.c,test.g.p),'wall fixture')
 for(let n=0;n<20;n++)test.g.observe(1/60)
 assert(!test.c.hands,'no sight through wall')
 g.action('Digit2')
 for(let n=0;n<10;n++)g.update(1/60,{aim:true,fire:true})
 assert(c.hp<100&&g.stains.length,'ballistic injury')
 g.p.z=c.z-1
 const hp=c.hp
 g.action('KeyH')
 assert(c.hp>hp&&g.med===1,'first aid')
 g.injure(c,25,{x:c.x+.36,y:1.2,z:c.z},2)
 assert(c.armL||c.armR,'arm injury')
 const b=g.personById(1),mate=g.personById(2)
 g.injure(b,130,b,4)
 assert(b.dead&&mate.mate===null&&mate.mourning===b.name,'bereavement')
 const back=settle(createGame(),g.save())
 assert(back.personById(1).dead&&back.med===1,'persistent consequences')
 const child=back.personById(3);child.age=8
 back.injure(child,200,child,4)
 assert(child.hp===100&&!child.dead,'children take shelter')
 back.action('KeyK');assert(!back.blood,'effects toggle')
 assert(messages({city:true,greeting:true,text:'Hello',history:[]})[0].content.includes('simple English'),'English speech')
}
{
 const {settle}=require('./engine.js')
 for(const slot of [6,7,8]){
  const game=settle(createGame())
  game.town.folk=[]
  game.action('KeyY')
  const [a,b]=game.actors
  a.z=6;b.x=2;b.z=7
  game.action('Digit'+slot);game.update(.016,{fire:true})
  assert(game.charge>0,'special charge')
  if(slot===6)assert(a.z>8,'gravity push')
  if(slot===7)assert(b.hp<70&&game.pulse.links.length>=2,'chain hits another drone')
  if(slot===8)assert(a.stun>3&&b.stun>3&&a.hp===70,'time lock')
  draw(renderer(320,180),game)
 }
 const city=settle(createGame()),c=city.personById(0)
 const before=dist(c,city.p)
 city.frighten(c)
 city.advanceTown(2)
 assert(dist(c,city.p)>before,'escape from threat')
 city.injure(c,50,c,1)
 const helper=city.residents().find(o=>o.helping===c.id)
 assert(helper&&helper.age>=18,'adult responder')
 city.advanceTown(50)
 assert(c.hp>50&&city.town.log.some(l=>l.includes('elsősegélyt')),'care completed')
}
{
 const {settle}=require('./engine.js')
 const game=settle(createGame()),p=game.p
 const old=JSON.parse(game.save())
 old.folk=old.folk.slice(0,24);old.serial=24;delete old.expanded
 old.folk[0].trust=5
 const migrated=settle(createGame(),JSON.stringify(old))
 assert(migrated.residents().length===48&&migrated.personById(0).trust===5,'preserve old residents')
 assert(settle(createGame(),migrated.save()).residents().length===48,'migrate once')
 p.x=-4;p.z=5
 for(const level of [1,2,0]){
  game.action('KeyG')
  assert(p.level===level&&game.floor(p.x,p.z)===0,'clear lift landing')
  assert(settle(createGame(),game.save()).p.level===level,'save floor')
  draw(renderer(320,180),game)
 }
 const friend=game.personById(0)
 friend.trust=4
 assert(game.invite(friend,'garden'),'invite to garden')
 game.advanceTown(25)
 assert(friend.level===2&&friend.here&&friend.dest===12,'NPC uses lift')
 game.witness(p,100,'test',-1)
 assert(!friend.mem.some(m=>m.line==='test'),'no witnesses across levels')
 assert(parse('{"speech":"Sure","action":"arcade"}',true).action==='arcade','voice destination')
}
console.log('PASS')
