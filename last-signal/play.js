const $=id=>document.getElementById(id)
const canvas=$('screen'),ctx=canvas.getContext('2d',{alpha:false})
let W=canvas.width,H=canvas.height,r=renderer(W,H),buffer=ctx.createImageData(W,H)
let g=createGame(),keys={},shown='',model='',pending=null,last=0,muted=false,audio,nextBeat=0,note=0,drag=null
g.mode='title'
const help='WASD · mozgás &nbsp; Shift · futás &nbsp; Szóköz · ugrás &nbsp; C · lopakodás / fedezék<br>Egér · nézet &nbsp; bal gomb · lövés &nbsp; jobb gomb nyomva · célzás &nbsp; V · FPS / TPS<br>E · használat &nbsp; Q · EMP &nbsp; F · csendes kiiktatás<br>Tab · térkép &nbsp; X · kitérés &nbsp; 1 / 2 · puska / hangtompítós pisztoly<br>R · tár &nbsp; H · gyógyítás &nbsp; T · rádió &nbsp; P · szünet &nbsp; M · hang<br>J · hírek és frakciók &nbsp; G · futár segítése &nbsp; B · alku a bandával'
function sound(f,end,duration,amp,type='triangle'){
 if(!audio||muted)return
 const o=audio.createOscillator(),v=audio.createGain(),t=audio.currentTime
 o.type=type;o.frequency.value=f;o.frequency.exponentialRampToValueAtTime(end,t+duration)
 v.gain.value=amp;v.gain.exponentialRampToValueAtTime(.0001,t+duration)
 o.connect(v);v.connect(audio.destination);o.start();o.stop(t+duration)
}
function noise(id){
 const sounds={silent:[420,58,.09,.04,'triangle'],gun:[190,28,.15,.13,'sawtooth'],enemy:[120,50,.12,.045,'square'],hurt:[93,27,.34,.12,'square'],link:[440,1200,.42,.09],emp:[1600,28,.8,.09,'sawtooth'],tick:[730,970,.12,.06],reload:[230,560,.18,.036,'square'],kill:[450,86,.18,.07]}
 sound(...sounds[id])
}
g.noise=noise
function music(){
 if(!audio||muted||audio.currentTime<nextBeat)return
 nextBeat=audio.currentTime+.196
 const f=[55,55,65,49,41,41,49,55][(note>>2)%8]
 if(note%2===0)sound(f,f,.32,.052)
 if(note%4===0)sound(133,29,.19,.085,'sine')
 if(note%4===2)sound(1500,100,.045,.009,'square')
 if(note%3===0)sound(f*[4,6,8,12][note%4],f*4,.5,.019)
 note++
}
const saveKey='plasma.last-signal.world.v1'
let saved='',started=false,saveError=false,saveAt=0,planning=null
try{saved=localStorage.getItem(saveKey)||''}catch{saveError=true}
function checkpoint(){
 if(!started||g.mode==='end')return
 try{
  const next=g.save()
  if(next!==saved){localStorage.setItem(saveKey,next);saved=next}
  saveError=false
 }catch{saveError=true}
}
window.addEventListener('pagehide',checkpoint)
function startFresh(){
 if(saved&&!confirm('Új játékot kezdesz? Ezzel felülírod a korábbi körzetmentést és az NPC-k emlékeit.'))return
 g=createGame();g.noise=noise;started=true;resume();checkpoint()
}
function restoreWorld(){
 const next=createGame()
 if(!next.restore(saved)){$('go').textContent='HIBÁS MENTÉS';return}
 g=next;g.noise=noise;started=true;resume();g.say('Visszatértél · '+districts[g.stage])
}
function book(){
 const bars=g.factions.map((f,i)=>{
  const v=g.rep[i]
  return '<div style="padding:.45cqw .8cqw;background:#131c31;text-align:left;border-left:3px solid '+(v<0?'#ff4875':'#63ffde')+'">'+f+'<b style="float:right">'+(v>0?'+':'')+v+'</b></div>'
 }).join('')
 $('card').innerHTML='<small>J / KAPCSOLATOK · '+(saveError?'MENTÉS NEM ELÉRHETŐ':'HELYI KÖRZETMENTÉS')+'</small><h2>Városi hírek</h2><div style="display:grid;grid-template-columns:1fr 1.2fr;gap:1.6cqw;font-size:1.18cqw"><div>'+bars+'<p>Az Ellenállás gyógyszert ad, a Piac enged az árból. A Városőrség fedezhet, a Varrat zavarhatja a Helix őreit. Ha a Helix köröz, messzebbről kiszúrnak.</p></div><div style="text-align:left"><small id="source"></small><div id="events" style="line-height:1.5;max-height:17cqw;overflow:auto"></div></div></div><button id="backJournal">VISSZA</button>'
 const e=g.incident
 $('source').textContent=e.rider.name+' · '+(e.source||'Futár')+' · '+({delivery:'Úton',blocked:'Feltartóztatták',done:'Lezárva'})[e.state]
 for(const line of [...g.journal].reverse()){
  const entry=document.createElement('p');entry.textContent=line;$('events').append(entry)
 }
 if(!g.journal.length)$('events').textContent='Keresd a futárt az első keresztutcában! A Tab térképen a türkiz F jelöli.'
 $('backJournal').onclick=resume
}
// At most one background request per encounter. Player conversations take priority.
async function planStreet(){
 const owner=g,e=g.incident
 if(e.state!=='blocked'||e.plan||e.sent||pending||planning||g.mode!=='play')return
 e.sent=true
 const ctrl=new AbortController();planning=ctrl
 const timer=setTimeout(()=>ctrl.abort(),5500)
 try{
  const response=await fetch('/talk',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,
   body:JSON.stringify({street:true,stage:g.stage,phase:g.phase,text:'',history:[],allies:g.allies,social:g.social()})})
  if(response.ok){
   const v=await response.json()
   if(owner===g&&!ctrl.signal.aborted)g.tactic(e,v.plan)
  }
 }catch{}finally{clearTimeout(timer);if(planning===ctrl)planning=null}
}

function resume(){
 started=true
 try{audio=audio||new AudioContext();audio.resume()}catch{}
 if(g.mode==='title'){g.p.a=0;g.t=0}keys={};g.mode='play'
 try{canvas.requestPointerLock()?.catch(()=>{})}catch{}
 show()
}
function pause(){
 if(g.mode==='play'){g.mode='pause';show()}
}
function previewAI(){
 fetch('/health',{signal:AbortSignal.timeout(6000)}).then(v=>v.json()).then(v=>{
  model=v.model||''
  if($('ai')&&!pending)$('ai').textContent=model?'KAPCSOLÓDVA  /  '+model:'QWEN 4 OFFLINE · a küldetés játszható'
 }).catch(()=>{model='';if($('ai'))$('ai').textContent='QWEN 4 OFFLINE · a küldetés játszható'})
}
function addLine(text,cls=''){
 if(!$('log'))return
 const p=document.createElement('p');p.className=cls;p.textContent=text;$('log').append(p);$('log').scrollTop=$('log').scrollHeight
}
async function chat(text){
 if(pending||!text.trim())return
 const ctrl=new AbortController();pending=ctrl
 const n=g.stage,m=missions[n]
 addLine('Te   /   '+text,'you');$('input').value='';$('ai').textContent='QWEN 4   /   válaszra vár…'
 const timer=setTimeout(()=>ctrl.abort(),45000)
 try{
  const result=await fetch('/talk',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,body:JSON.stringify({stage:n,history:g.history.slice(-8),text,allies:g.allies,phase:g.phase,social:g.social()})})
  const v=await result.json()
  if(pending!==ctrl)return
  if(!result.ok||!v.speech)throw Error(v.error||'HTTP '+result.status)
  model=v.model;g.history.push({role:'user',content:text},{role:'assistant',content:v.speech,help:v.help===true,action:v.action,attitude:v.attitude})
  addLine(m[0]+'   /   '+v.speech)
  if(v.plain)addLine('Csak szöveges válasz érkezett. A társ nem kapott új feladatot.','you')
  const before=g.help
  const notes=g.decide(v)
  if(!before&&g.help){addLine('✓ '+benefits[n],'you');noise('link')}
  if(notes.length)addLine(notes.join(' · '),'you')
  relation()
  $('escort').textContent=g.person.order==='follow'?'VÁRJ ITT':'KÍSÉRJ EL'
  $('ai').textContent=model+' · '+(g.alarm?'RIADÓ':g.help?'SZÖVETSÉGES':'TÁRGYALÁS')
 }catch(e){
  if(pending===ctrl){
   const code=ctrl.signal.aborted?'TIMEOUT':e.message
   const reasons={INVALID_REPLY:'A modell válaszának formátuma hibás.',EMPTY_REPLY:'A modell nem küldött megjeleníthető szöveget.',TIMEOUT:'Lejárt a válaszidő.',BAD_JSON:'A szerver hibás JSON-t küldött.','Qwen4 not listed':'A Basalt modelllistájában nincs Qwen 4.','fetch failed':'A Basalt nem érhető el.','Failed to fetch':'A játékszerver nem érhető el.'}
   $('ai').textContent='QWEN 4 · HIBA'
   addLine((reasons[code]||code)+' Az üzenetet újraküldheted.','error')
   if(!$('input').value)$('input').value=text
  }
 }finally{clearTimeout(timer);if(pending===ctrl)pending=null}
}
const benefits=['A második terminál nyitva.','Az erősítés 6 másodpercig bénult.','Az EMP 7 másodperc alatt tölt.','A járőrök 32 másodpercre megvakulnak.','Az Őr páncélja meggyengült.']
function circuit(){
 const board=$('board')
 board.replaceChildren()
 for(let i=0;i<9;i++){
  const b=document.createElement('button'),on=g.bits>>i&1
  b.style.cssText='font:bold 1.65cqw monospace;width:5.5cqw;height:5.5cqw;margin:.24cqw;background:'+(on?'#63ffde;color:#0b1c21':'#301e3b;color:#ff6397')+(g.hintIndex===i?';outline:3px solid #ffbd38':'')
  b.textContent=on?'◆':'◇'
  b.onclick=()=>{g.hintIndex=-1;g.switchCell(i);if(g.mode==='play')resume();else circuit()}
  board.append(b)
 }
}
function relation(){
 const a=g.person
 $('relation').textContent='Bizalom '+(a.trust>0?'+':'')+a.trust+'  /  '+(a.alarm?'RIADÓ':a.order==='follow'?'KÍSÉR':'HELYBEN')+(a.diverted?'  /  Jel felhasználva':'')
}
function districtMap(){
 const base=g.stage*72,side=g.items[0].x>0?'keleti':'nyugati'
 const point=(x,z)=>[x+34,70-(z-base)]
 let svg='<svg viewBox="0 0 68 72" style="width:29cqw;background:#060d1b;border:1px solid #335866">'
 for(const w of g.map.walls){
  if(w.z<base-3||w.z>base+71)continue
  const [x,y]=point(w.x,w.z)
  svg+='<rect x="'+(x-w.w/2)+'" y="'+(y-w.d/2)+'" width="'+w.w+'" height="'+w.d+'" fill="'+(w.h<1.8?'#766282':'#314063')+'"/>'
 }
 for(const o of g.actors)if(o.hp>0){
  const [x,y]=point(o.x,o.z)
  svg+='<circle cx="'+x+'" cy="'+y+'" r=".85" fill="'+(o.npc?'#53ffe2':'#ff396e')+'"/>'
 }
 const icon=(o,txt,c)=>{
  const [x,y]=point(o.x,o.z)
  svg+='<text x="'+x+'" y="'+(y+1.3)+'" font-size="4" text-anchor="middle" fill="'+c+'">'+txt+'</text>'
 }
 for(const i of g.available())icon(i,{kit:'+',file:'◆',relay:'S'}[i.kind],{kit:'#68ff8a',file:'#ffcf55',relay:'#43ffff'}[i.kind])
 icon(g.vendor,'$','#71ff86')
 if(g.incident.state!=='done')icon(g.incident.rider,'F','#63ffde')
 icon(g.goal(),'◎','#fff')
 const [x,y]=point(g.p.x,g.p.z)
 svg+='<path d="M0 -2.2 L1.6 1.7 L0 1 L-1.6 1.7Z" fill="#fff" transform="translate('+x+' '+y+') rotate('+(g.p.a*180/Math.PI)+')"/></svg>'
 $('card').innerHTML='<div style="display:flex;align-items:center;gap:2cqw;text-align:left">'+svg+'<div style="flex:1"><small>0'+(g.stage+1)+' / 05 · ÉSZAK ↑</small><h2>'+districts[g.stage]+'</h2><p>◎ '+g.task()+'</p><p><em>S</em> · Szervizkapu a '+side+' oldalon. Az első terminált helyettesíti.<br><em>+</em> · Orvosi láda<br>◆ · Bizonyíték ('+g.evidence.length+'/5)<br>🔴 Őrök · <em>● Összekötő</em></p><p>'+(g.evidence.includes(g.stage)?g.intel[g.stage]:'Három bizonyítékkal az áldozatok titkainak felfedése nélkül is leleplezheted a Helixet.')+'</p><button id="closeMap">TAB · VISSZA</button></div></div>'
 $('closeMap').onclick=resume
}
function merchant(){
 const shop=g.shop
 $('card').innerHTML='<small>PIAC / '+districts[g.stage]+'</small><h2>'+shop.name+'</h2><p id="quote"></p><div id="log"></div><form><input id="input" placeholder="Alkudj magyarul…" maxlength="400" autocomplete="off"><button>KÜLDÉS</button></form><button id="kit">ELSŐSEGÉLY</button><button id="ammo">12 ERŐSÍTETT GOLYÓ</button><button id="leave">TOVÁBB</button>'
 function refresh(){
  $('quote').textContent=g.credits+' kredit · Egységár '+shop.price+' · Erősített lövés '+g.pierce+'/12'
 }
 refresh()
 addLine('Az erősített golyó +18 sebzést ad. Van egy jobb ajánlatod?')
 for(const v of shop.history)addLine(v.content,v.role==='user'?'you':'')
 for(const id of ['kit','ammo'])$(id).onclick=()=>{
  if(pending)return
  addLine(g.trade(id)?(id==='kit'?'Elsősegélycsomag eltéve.':'Erősítő betöltve.'):(g.credits<shop.price?'Nincs elég kredited.':'Előbb használd el a töltetet.'),'you');refresh()
 }
 $('leave').onclick=()=>{pending?.abort();pending=null;resume()}
 document.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  const text=$('input').value.trim()
  if(pending||!text)return
  const ctrl=new AbortController();pending=ctrl
  $('input').value='';addLine(text,'you');$('quote').textContent='Alku folyamatban…'
  const timer=setTimeout(()=>ctrl.abort(),45000)
  try{
   const res=await fetch('/talk',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,body:JSON.stringify({merchant:true,price:shop.price,text,history:shop.history,stage:g.stage,allies:g.allies})})
   const v=await res.json()
   if(ctrl!==pending)return
   if(!res.ok||!v.speech)throw Error()
   if(Number.isInteger(v.price)&&v.price>=20&&v.price<=shop.price)shop.price=v.price
   addLine(v.speech);shop.history.push({role:'user',content:text},{role:'assistant',content:v.speech})
   shop.history=shop.history.slice(-8)
  }catch{if(ctrl===pending)addLine('Az alku most nem sikerült. A kiírt áron vásárolhatsz.','error')}
  finally{clearTimeout(timer);if(ctrl===pending){pending=null;refresh()}}
 }
 $('input').focus()
}
function show(){
 if(shown===g.mode)return
 shown=g.mode;keys={};drag=null
 if(g.mode==='talk'||g.mode==='shop')planning?.abort()
 checkpoint()
 const live=g.mode==='play',card=$('card')
 $('hud').style.display=live?'block':'none';$('panel').style.display=live?'none':'flex'
 if(live)return
 if(document.pointerLockElement)document.exitPointerLock()
 $('panel').className=g.mode==='title'?'':'center'
 const html=(tag,title,body,button,action)=>{
  card.innerHTML='<small>'+tag+'</small><h2>'+title+'</h2><p>'+body+'</p><button id="go">'+button+'</button>'
  $('go').onclick=action
 }
 if(g.mode==='title'){
  card.innerHTML='<small>07  /  BUDAPEST  •  2091</small><h1>PLASMA<span>CITY</span></h1><small>UTOLSÓ ADÁS &nbsp; // &nbsp; FPS</small><p>A Helix lemásolta 214 ember emlékeit, majd kitörölte őket az áldozatok fejéből. Lili azóta a nővérét, Narát sem ismeri fel. Szerezd vissza a másolatokat, mielőtt éjfélkor eltűnnek!</p><button id="go">BEVETÉS INDÍTÁSA &nbsp; ▶</button><button id="guide">IRÁNYÍTÁS</button><div id="ai">QWEN 4 · ellenőrzés…</div>'
  if(saved){
   $('go').textContent='FOLYTATÁS ▶'
   $('go').onclick=restoreWorld
   const fresh=document.createElement('button');fresh.textContent='ÚJ JÁTÉK';fresh.onclick=startFresh;card.append(fresh)
  }else $('go').onclick=resume
  $('guide').onclick=()=>{g.mode='guide';show()};previewAI()
 }
 if(g.mode==='map')districtMap()
 if(g.mode==='journal')book()
 if(g.mode==='shop')merchant()
 if(g.mode==='guide'||g.mode==='pause'){
  html('PLASMA CITY  /  '+districts[g.stage],'Irányítás',help+'<br><br>A fedezék mögött guggolj le. Az EMP után közelről F-fel iktathatod ki az őröket. A pisztoly egy lövéssel kiiktathat egy gyanútlan őrt. Egérzár nélkül a nyilakkal is fordulhatsz.','JÁTÉK ▶',resume)
  if(g.mode==='guide'&&saved){$('go').textContent='FOLYTATÁS';$('go').onclick=restoreWorld;return}
  const b=document.createElement('button');b.textContent='KÖRZET ÚJRA';b.onclick=()=>{g.load(g.stage);resume()};card.append(b)
 }
 if(g.mode==='dead')html('JELVESZTÉS  /  '+districts[g.stage],'A kapcsolat megszakadt.','A körzet elejéről folytathatod. A megszerzett szövetségeseid veled maradnak.','ÚJRAPRÓBÁLOM',()=>{g.load(g.stage);resume()})
 if(g.mode==='talk'){
  const m=missions[g.stage]
  card.innerHTML='<small>'+districts[g.stage]+'  /  '+m[1]+'</small><h2>'+m[0]+'</h2><small id="relation"></small><div id="log"></div><form><input id="input" placeholder="Beszélj vele magyarul…" maxlength="480" autocomplete="off"><button>KÜLDÉS</button></form><div id="ai">QWEN 4</div><button id="ask">SEGÍTSÉGET KÉREK</button><button id="escort"></button><button id="divert">ELTERELÉS</button><button id="leave">TOVÁBB  ▶</button>'
  relation()
  $('escort').textContent=g.person.order==='follow'?'VÁRJ ITT':'KÍSÉRJ EL'
  $('escort').onclick=()=>chat(g.person.order==='follow'?'Maradj itt és várj rám.':'Kísérj el és fedezz, együtt biztonságosabb.')
  $('divert').onclick=()=>chat('Elterelnéd az őrök figyelmét egy hamis rádiójellel?')
  addLine(m[2]);for(let v of g.history)addLine(v.content,v.role==='user'?'you':'')
  if(g.help)addLine(benefits[g.stage],'you')
  document.querySelector('form').onsubmit=e=>{e.preventDefault();chat($('input').value)}
  $('ask').onclick=()=>chat('Segíts, hogy visszajuttassuk a lakók emlékeit. Mit tudsz tenni értem?')
  $('leave').onclick=()=>{pending?.abort();pending=null;g.leave();resume()}
  $('input').focus();previewAI()
 }
 if(g.mode==='hack'){
  card.innerHTML='<small>ICE  /  BIZTONSÁGI RENDSZER</small><h2>Jelszinkron</h2><p>Üsd le a nyilakat balról jobbra. Hiba esetén a sor újraindul, és 2 másodpercet veszítesz.</p><div id="seq"></div><small id="timer"></small>'
  for(let i=0;i<4;i++){let b=document.createElement('button');b.textContent='←↑↓→'[i];b.onclick=()=>hackKey(i);card.append(b)}
 }
 if(g.mode==='circuit'){
  card.innerHTML='<small>HÁLÓZATI ZÁR  /  '+districts[g.stage]+'</small><h2>Fázisváltás</h2><p>Kapcsold türkizre mind a kilenc cellát. A kiválasztott cella és a közvetlen vízszintes, függőleges szomszédai állapotot váltanak.</p><div id="board" style="display:grid;grid-template-columns:repeat(3,auto);width:max-content;margin:auto"></div><button id="giveHint">MUTASS EGY LÉPÉST</button>'
  $('giveHint').onclick=()=>{g.hintIndex=g.hint();circuit()};circuit()
 }
 if(g.mode==='upgrade'){
  card.innerHTML='<small>KÖRZET TELJESÍTVE / '+districts[g.stage]+'</small><h2>Válassz implantátumot</h2><p>A fejlesztés az adás végéig veled marad. Következő körzet · '+districts[g.stage+1]+'</p>'
  ;['LÖVEDÉK  +5 SEBZÉS','MEDIKUS  +1 CSOMAG','EMP  −2 MP'].forEach((v,i)=>{
   let b=document.createElement('button');b.textContent=v;b.onclick=()=>{g.upgrade(i);resume()};card.append(b)
  })
 }
 if(g.mode==='choice'){
  html('ADA  /  UTOLSÓ ADÁS','Kié a múlt?','A nyílt adás leleplezi a céget, de minden titkot nyilvánossá tesz. A titkosított út csak a tulajdonosoknak küld másolatot. Három szövetséges kell hozzá.','NYÍLT ADÁS',()=>finish(0))
  const b=document.createElement('button');b.textContent='TITKOSÍTOTT  '+g.allies.length+'/3';b.disabled=g.allies.length<3;b.style.opacity=b.disabled?.45:1;b.onclick=()=>finish(1);card.append(b)
  const a=document.createElement('button');a.textContent='AZ ARCHÍVUM TÖRLÉSE';a.onclick=()=>finish(2);card.append(a)
  const proof=document.createElement('button')
  proof.textContent='BIZONYÍTÉKOK ÁTADÁSA · '+g.evidence.length+'/3'
  proof.disabled=g.evidence.length<3;proof.style.opacity=proof.disabled?.45:1
  proof.onclick=()=>finish(3);card.append(proof)
 }
 if(g.mode==='end')html('ADÁS VÉGE  /  05 • 05',['Az egész város hallotta.','Mindenki hazatalált.','Csend lett.','A Helix lebukott.'][g.ending],['Az igazgatók menekülnek. Lili emlékei most már minden képernyőn ott vannak.','A hálózat öt perc múlva elsötétül. Addigra a lakók már visszakapták a múltjukat.','A vállalat elvesztette az adatokat. A családok többé nem tudják meg, mit vettek el tőlük.','Az újságírók megkapják a Helix belső iratait. A 214 másolat csak a gazdájához jut el. Lili a peronon vár. „Nara, de rég láttalak!”'][g.ending]+'<br><br>'+g.kills+' kiiktatás · '+g.deaths+' halál · '+g.allies.length+' szövetséges · '+Math.floor(g.elapsed/60)+' perc mozgásban','ÚJ JÁTÉK',startFresh)
}
function finish(n){g.ending=n;g.mode='end';noise('link');show()}
function hackKey(i){g.key(i);if(g.mode==='play')resume()}
function hud(){
 const p=g.p,o=g.goal(),d=dist(p,o),a=Math.atan2(o.x-p.x,o.z-p.z)-p.a
 const active=g.phase===2&&[1,3].includes(g.stage)
 $('task').innerHTML='<em>0'+(g.stage+1)+' / 05 &nbsp; '+districts[g.stage]+'</em><br><strong>'+g.task()+'</strong>'+(g.diversion>0?'<br>Elterelés · '+Math.ceil(g.diversion)+' mp · Ne lőj!':g.person.order==='follow'?'<br>'+missions[g.stage][0]+' · kísér · '+Math.round(dist(g.npc,p))+' m':g.alarm?'<br>RIADÓ':'')+(active?'<br>7 m sugarú zóna · '+Math.floor(g.hold)+' / 40 mp':'')
 $('hp').textContent='PÁNCÉL  '+Math.max(0,Math.ceil(p.hp))+'   /   H  +'+g.med
 $('fill').style.width=Math.max(0,p.hp)+'%'
 $('kits').textContent='Q  EMP  '+(g.emp?Math.ceil(g.emp)+' mp':'KÉSZ')+'  ·  TAB TÉRKÉP · X '+(g.dash>0?Math.ceil(g.dash)+'s':'KÉSZ')+(g.phase?'  ·  T RÁDIÓ':'')
 $('gun').innerHTML='<em>'+(g.quiet?'S–10':'VX–7')+'  /  '+(g.aim?'CÉLZÁS':p.low?'LOPAKODÁS':'PLAZMA')+'</em><br><strong>'+(g.reload?'TÖLTÉS':g.quiet?g.silenced+' / 10':g.ammo+' / 28')+'</strong>  R'
 $('info').textContent=g.race>0?'ROBBANÁS · '+g.race.toFixed(1)+' mp':g.msgTime>0?g.msg:g.boss&&g.phase===2?'ŐR  /  '+g.boss.hp+' HP':''
 $('ret').style.color=g.hit>0?'#ff3e50':!g.first()&&g.target()?'#ffbf5b':'white'
 $('ret').textContent=g.hit>0?'×':g.first()&&g.ads>.9?'':'+'
 const near=dist(g.npc,p)<3&&(!g.phase||d>2.65)
 $('hint').textContent=near?'[E]  '+missions[g.stage][0]+'  /  Beszélgetés':active?(d>7?'Lépj be a türkiz körbe!':'Tartsd a zónát!'):g.phase===2&&g.stage===4?'':d<2.65?'[E]  '+g.task():!g.phase?'WASD · Mozgás    Egér · Nézet    P · Irányítás':''
 if(g.atShop())$('hint').textContent='[E] '+g.shop.name+' · Kereskedés / alku'
 if(g.nearItem())$('hint').textContent='[E] '+g.nearItem().label
 const event=g.incident
 if(event.state==='blocked'){
  const metres=Math.round(dist(p,event.rider))
  $('task').innerHTML+='<br><span style="color:#ffcb6b">Futár veszélyben · '+metres+' m · Tab / F</span>'
  if(g.canIntervene())$('hint').textContent='[G] Védd meg a futárt   /   [B] Fogadd el a banda pénzét'
 }
 if(event.notice>0&&g.race<=0&&g.msgTime<=0)$('info').textContent=event.line
 $('task').innerHTML+='<br><em>J · HÍREK &nbsp; V · '+(g.fps?'FPS':'TPS')+(saveError?' · MENTÉSI HIBA':'')+'</em>'
 const [x,y,z]=r.project(o.x,2.7,o.z),mark=$('marker')
 mark.style.left=(z<=0?(sin(a)>0?94:6):clamp(x/W*100,6,94))+'%'
 mark.style.top=(z<=0?52:clamp(y/H*100,25,76))+'%'
 mark.innerHTML=(z<=0?(sin(a)>0?'▶':'◀'):'◇')+' '+Math.round(d)+' m'
 let map='<i style="left:50%;top:50%;color:white">▲</i>'
 for(let e of [...g.actors,...g.locals,g.vendor,...g.available(),o]){
  if(e.hp<=0||dist(e,p)>35)continue
  let dx=e.x-p.x,dz=e.z-p.z
  const mx=50+(dx*cos(p.a)-dz*sin(p.a))*1.28,my=50-(dz*cos(p.a)+dx*sin(p.a))*1.28
  map+='<i style="left:'+mx+'%;top:'+my+'%;color:'+(e.uniform?'#'+e.uniform.toString(16).padStart(6,'0'):e.kind?'#'+e.color.toString(16).padStart(6,'0'):e===o?'#ffd554':e.npc||e.stun>0?'#44ffda':'#ff385c')+'">'+(e.vendor?'$':e.kind?{file:'◆',kit:'+',relay:'S'}[e.kind]:e===o?'◆':'●')+'</i>'
 }
 $('map').innerHTML=map
}

onkeydown=e=>{
 if(g.mode==='journal'){if(!e.repeat&&['Escape','KeyJ'].includes(e.code))resume();return}
 if(g.mode==='shop'){if(e.code==='Escape')$('leave').click();return}
 if(g.mode==='map'){e.preventDefault();if(!e.repeat&&['Tab','Escape'].includes(e.code))resume();return}
 if(e.code==='Tab'&&g.mode==='play')e.preventDefault()
 if(g.mode==='talk'){
  if(e.code==='Escape')$('leave').click()
  return
 }
 if(e.repeat)return
 if(g.mode==='hack'){
  const i=['ArrowLeft','ArrowUp','ArrowDown','ArrowRight'].indexOf(e.code)
  if(i>=0){e.preventDefault();hackKey(i)}
  return
 }
 if(e.code==='KeyM'){muted=!muted;g.say(muted?'Hang ki':'Hang be');return}
 if(e.code==='KeyP'||e.code==='Escape'){
  if(g.mode==='pause')resume();else pause()
  return
 }
 if(g.mode!=='play'){if(e.code==='Enter'&&$('go'))$('go').click();return}
 e.preventDefault();keys[e.code]=true;g.action(e.code);show()
}
onkeyup=e=>keys[e.code]=false
onblur=()=>{keys={};pause()}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onmousedown=e=>{
 if(g.mode!=='play')return
 if(e.button===0){keys.fire=true;keys.tap=true}
 if(e.button===2)keys.aim=true
 drag=[e.clientX,e.clientY]
}
onmouseup=e=>{if(e.button===0)keys.fire=false;if(e.button===2)keys.aim=false;if(!keys.aim&&!keys.fire)drag=null}
onmousemove=e=>{
 if(g.mode!=='play')return
 const lock=document.pointerLockElement===canvas
 if(!lock&&!drag)return
 const dx=lock?e.movementX:e.clientX-drag[0],dy=lock?e.movementY:e.clientY-drag[1]
 if(!lock)drag=[e.clientX,e.clientY]
 const sensitivity=1-.41*g.ads
 g.p.a+=dx*.0034*sensitivity
 g.pitch=clamp(g.pitch-dy*.00135*sensitivity,g.first()?-.55:-.3,g.first()?.48:.32)
}
let painted=false,lastHud=0
function frame(ms){
 const dt=Math.min(.09,(ms-last)/1000);last=ms
 if(ms>=saveAt){checkpoint();saveAt=ms+3000}
 if(g.mode==='play'&&g.incident.state==='blocked')planStreet()
 if(g.mode==='play'||g.mode==='hack'){
  music()
  const ticks=Math.max(1,Math.ceil(dt*60))
  for(let i=0;i<ticks;i++)g.update(dt/ticks,keys)
  if(shown==='hack'&&g.mode==='play')resume()
 }
 show()
 if(g.mode==='hack'){
  $('seq').innerHTML=g.seq.map((n,i)=>i<g.index?'<em>✓</em>':i===g.index?'<span>'+'←↑↓→'[n]+'</span>':'←↑↓→'[n]).join('')
  $('timer').textContent=g.timer.toFixed(1)+' s'
 }
 if(!painted||g.mode==='play'||g.mode==='title'&&ms-lastHud>60){
  if(g.mode==='title'){g.t=ms*.001;g.p.a=-.22+.055*sin(ms*.00025);lastHud=ms}
  buffer.data.set(draw(r,g));ctx.putImageData(buffer,0,0);painted=true
  if(g.mode==='play')hud()
 }
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
