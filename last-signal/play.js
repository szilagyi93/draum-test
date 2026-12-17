const $=id=>document.getElementById(id)
const canvas=$('screen'),ctx=canvas.getContext('2d',{alpha:false})
let W=canvas.width,H=canvas.height,r=renderer(W,H),buffer=ctx.createImageData(W,H)
let g=createGame(),keys={},shown='',model='',pending=null,last=0,muted=false,audio,nextBeat=0,note=0,drag=null
g.mode='title'
const help='WASD · mozgás &nbsp; Shift · futás &nbsp; Szóköz · ugrás &nbsp; C · lopakodás / fedezék<br>Egér · nézet &nbsp; bal gomb · lövés &nbsp; jobb gomb nyomva · célzás &nbsp; V · FPS / TPS<br>E · használat &nbsp; Q · EMP &nbsp; F · csendes kiiktatás<br>Tab · térkép &nbsp; X · kitérés &nbsp; 0 · ököl &nbsp; 1 · puska &nbsp; 2 · pisztoly<br>3 · lángszóró &nbsp; 4 · gránát &nbsp; 5 · sokkolóbot<br>R · tár &nbsp; H · gyógyítás &nbsp; T · rádió &nbsp; P · szünet &nbsp; M · hang &nbsp; U · zene<br>J · hírek és frakciók &nbsp; G · futár segítése &nbsp; B · alku a bandával'
function sound(f,end,duration,amp,type='triangle'){
 if(!audio||muted)return
 const o=audio.createOscillator(),v=audio.createGain(),t=audio.currentTime
 o.type=type;o.frequency.value=f;o.frequency.exponentialRampToValueAtTime(end,t+duration)
 v.gain.value=amp;v.gain.exponentialRampToValueAtTime(.0001,t+duration)
 o.connect(v);v.connect(audio.destination);o.start();o.stop(t+duration)
}
function noise(id){
 const sounds={punch:[99,32,.11,.08],flame:[119,58,.135,.05,'sawtooth'],boom:[150,23,.65,.19,'sawtooth'],zap:[920,47,.23,.068,'square'],silent:[420,58,.09,.04,'triangle'],gun:[190,28,.15,.13,'sawtooth'],enemy:[120,50,.12,.045,'square'],hurt:[93,27,.34,.12,'square'],link:[440,1200,.42,.09],emp:[1600,28,.8,.09,'sawtooth'],tick:[730,970,.12,.06],reload:[230,560,.18,.036,'square'],kill:[450,86,.18,.07]}
 sound(...sounds[id])
}
g.noise=noise
// KÖDPIAC // AFTER CURRENT — original score. 120 BPM, F# minor, 48 bars.
// Synthesize one-shots once and schedule them against the audio clock.
let scoreBus,scoreLevel=-1,scoreOff=false,combatUntil=0
const samples=new Map()
function mixMusic(){
 if(!scoreBus)return
 const level=muted||scoreOff||mic||g.mode!=='play'?0:(speechJob||synth?.speaking||(g.town&&g.speaker())) ? .13 : .52
 if(level!==scoreLevel){scoreLevel=level;scoreBus.gain.setTargetAtTime(level,audio.currentTime,.045)}
}
function music(){
 if(!audio||audio.state!=='running')return
 if(!scoreBus){
  scoreBus=audio.createGain();scoreBus.gain.value=0;scoreBus.connect(audio.destination)
 }
 mixMusic()
 if(muted||scoreOff)return
 const now=audio.currentTime
 if(nextBeat<now)nextBeat=now+.04
 if(g.red>0||g.p.flash>0||g.hit>0||g.actors.some(o=>o.hp>0&&(o.drone||!o.npc&&o.alert&&dist(o,g.p)<14)))combatUntil=now+5
 if(nextBeat>now+.28)return
 const club=g.town&&g.town.time%288>=216&&g.town.time%288<264?clamp(1-dist(g.p,g.sites[[3,10,14][g.p.level]])/22,0,1):0
 compose(note++,club,now<combatUntil,(kind,key,step,len,amp,pan=0)=>{
  const id=kind+'-'+key+'-'+len
  if(!samples.has(id)){
   const data=patch(kind,key,len),buf=audio.createBuffer(1,data.length,24000)
   buf.copyToChannel(data,0);samples.set(id,buf)
  }
  const src=audio.createBufferSource(),gain=audio.createGain()
  src.buffer=samples.get(id);gain.gain.value=amp;src.connect(gain)
  if(pan){const stereo=audio.createStereoPanner();stereo.pan.value=pan;gain.connect(stereo);stereo.connect(scoreBus)}
  else gain.connect(scoreBus)
  src.start(nextBeat+step*.125)
 })
 nextBeat+=2
}
const saveKey='plasma.last-signal.world.v1'
let saved='',started=false,saveError=false,saveAt=0,planning=null
try{saved=localStorage.getItem(saveKey)||''}catch{saveError=true}
// Speak local English voices only. Do not send dialogue to remote voice services.
const synth=window.speechSynthesis
let voices=[],localVoices=[],voiceOn=true,nextStreetVoice=0,voiceFault=false
function refreshVoices(){
 localVoices=(synth?.getVoices()||[]).filter(v=>v.localService)
 voices=localVoices.filter(v=>/^en([-_]|$)/i.test(v.lang))
}
refreshVoices()
synth?.addEventListener?.('voiceschanged',refreshVoices)
let speechJob=null,voicePath='HANGPRÓBA · I'
function stopSpeech(){
 const old=speechJob;speechJob=null
 if(old){old.ctrl.abort();clearTimeout(old.timer);try{old.source?.stop()}catch{}}
 synth?.cancel()
}
async function speak(c,line,priority=false){
 if(mic||!voiceOn||muted||!line||c.dead||(!priority&&speechJob))return
 stopSpeech()
 const job=speechJob={ctrl:new AbortController()}
 const done=()=>{if(speechJob===job)speechJob=null;clearTimeout(job.timer)}
 const failed=()=>{if(speechJob!==job)return;voiceFault=true;voicePath='NINCS BESZÉDHANG · I';done()}
 try{
  if(!audio)throw Error('audio')
  if(audio.state==='suspended')await audio.resume()
  job.timer=setTimeout(()=>job.ctrl.abort(),8500)
  const r=await fetch('/speak',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:line.slice(0,350),signal:job.ctrl.signal})
  if(!r.ok||audio.state!=='running')throw Error('voice')
  const buf=await audio.decodeAudioData(await r.arrayBuffer())
  if(speechJob!==job||mic)return
  clearTimeout(job.timer)
  const src=job.source=audio.createBufferSource(),amp=audio.createGain()
  src.buffer=buf;src.playbackRate.value=.97+.018*(c.id%5)
  amp.gain.value=priority?1.28:1.02
  src.connect(amp);amp.connect(audio.destination);src.onended=done;src.start()
  voicePath='WINDOWS · EN';voiceFault=false
 }catch{
  clearTimeout(job.timer)
  if(speechJob!==job)return
  refreshVoices()
  const choices=voices.length?voices:localVoices
  if(!choices.length||typeof SpeechSynthesisUtterance==='undefined')return failed()
  const u=new SpeechSynthesisUtterance(line)
  u.voice=choices[c.id%choices.length];u.lang=u.voice.lang||'en-US'
  u.rate=.88;u.pitch=.92+.05*(c.id%4);u.volume=priority?1:.82
  u.onstart=()=>{clearTimeout(job.timer);voicePath='BÖNGÉSZŐ · '+u.voice.lang;voiceFault=false}
  u.onerror=failed;u.onend=done
  job.timer=setTimeout(failed,2500)
  try{synth.speak(u)}catch{failed()}
 }
}
function testVoice(){
 muted=false;voiceOn=true
 try{audio=audio||new AudioContext();audio.resume()}catch{}
 sound(650,900,.18,.12,'sine')
 voicePath='HANGPRÓBA…'
 speak({id:1},'Hello! This is the voice test. Can you hear me?',true)
}
function streetVoice(speaker){
 if(speaker){
  const addr=g.address
  if(addr.spoken!==addr.line){
   addr.spoken=addr.line;speak(speaker,addr.line,true)
  }
  return
 }
 if(g.t<nextStreetVoice)return
 const c=g.residents().find(o=>o.line&&o.since<=g.town.time&&g.town.time-o.since<.6&&dist(g.p,o)<6&&g.clear(g.p,o)&&!(o.hiddenUntil>g.town.time))
 if(c){speak(c,c.line);nextStreetVoice=g.t+2}
}
let mic=null,lang='hu'
const captureSource=`class Mic extends AudioWorkletProcessor{
 process(inputs){
  const samples=inputs[0]?.[0]
  if(samples)this.port.postMessage(samples.slice())
  return true
 }
}
registerProcessor('local-mic',Mic)`
function closeMic(m){
 clearTimeout(m.limit)
 m.stream?.getTracks().forEach(t=>t.stop())
 m.node?.disconnect()
 if(m.ctx&&m.ctx.state!=='closed')m.ctx.close().catch(()=>{})
 if(m.url)URL.revokeObjectURL(m.url)
 m.url=null;m.stream=null;m.node=null;m.ctx=null
}
function cancelMic(reason){
 const m=mic
 if(!m)return
 mic=null;m.ctrl.abort();clearTimeout(m.deadline);closeMic(m)
 m.c.lookUntil=0
 if(reason)g.say(reason,3)
}
function micValid({c}){
 return g.mode==='play'&&!c.dead&&!(c.panicUntil>g.town.time||c.hands>g.town.time||c.hiddenUntil>g.town.time)&&dist(g.p,c)<8&&g.clear(g.p,c)
}
async function startMic(auto=false){
 if(mic||pending)return
 const c=g.speaker()||g.neighbor()
 if(!c||!micValid({c}))return g.say('Menj közelebb egy nyugodt lakóhoz!',2)
 if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)return g.say('A mikrofon itt nem elérhető. E · írás',3)
 const m=mic={c,auto,silent:0,loud:0,ctrl:new AbortController(),phase:'Engedélyezd a mikrofont…',pcm:new Int16Array(192000),size:0,level:0}
 chatter?.abort();stopSpeech()
 if(g.speaker()===c){
  if(!g.address.logged)c.history.push({who:c.name,line:g.address.line});c.history=c.history.slice(-8)
 }
 g.address=null
 m.deadline=setTimeout(()=>{if(mic===m)cancelMic('Lejárt a várakozás.')},90000)
 try{
  const ctx=m.ctx=new AudioContext()
  m.url=URL.createObjectURL(new Blob([captureSource],{type:'text/javascript'}))
  await Promise.all([ctx.resume(),ctx.audioWorklet.addModule(m.url)])
  if(mic!==m)return
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}})
  if(mic!==m){stream.getTracks().forEach(t=>t.stop());return}
  m.stream=stream
  let clock=0,total=0,n=0
  const node=m.node=new AudioWorkletNode(ctx,'local-mic')
  node.port.onmessage=({data})=>{
   if(mic!==m||!m.listening)return
   for(const sample of data){
    if(m.size===m.pcm.length)break
    total+=sample;n++;clock+=16000
    if(clock<ctx.sampleRate)continue
    clock-=ctx.sampleRate
    const mono=total/n
    total=0;n=0
    m.level=Math.max(m.level*.9996,Math.abs(mono))
    m.pcm[m.size++]=Math.round(clamp(mono,-1,1)*32767)
    if(Math.abs(mono)>.013){m.loud++;m.silent=0}else m.silent++
   }
   if(m.auto&&m.loud>100&&m.silent>14400)finishMic(m)
  }
  ctx.createMediaStreamSource(stream).connect(node);node.connect(ctx.destination)
  m.listening=true;m.phase='Beszélj!';m.limit=setTimeout(()=>finishMic(m),12000)
 }catch(e){if(mic===m)cancelMic(e.name==='NotAllowedError'?'Nincs mikrofonengedély.':'Mikrofonhiba · E gombbal írhatsz.')}
}
function applyReply(c,v){
 if(v.memory){c.notes??=[];c.notes.unshift(v.memory);c.notes.length=Math.min(6,c.notes.length)}
 const day=Math.floor(g.town.time/288)
 let result=''
 if(v.action==='apology'||v.action==='peace')result=g.socialChoice(c,v.action)
 else if(v.attitude==='cold')c.trust=Math.max(-4,c.trust-1)
 else if(v.attitude==='warm'&&c.lastWarm!==day){c.trust=Math.min(8,c.trust+1);c.lastWarm=day}
 return {result,acted:g.invite(c,v.action)}
}
async function finishMic(m){
 if(!m||m!==mic||m.waiting)return
 if(!m.listening||m.size<4800)return cancelMic('Tartsd nyomva a T-t, amíg beszélsz!')
 m.listening=false;m.waiting=true;closeMic(m)
 m.phase='Whisper · felismerés…'
 const c=m.c
 try{
  const r=await fetch('/listen',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Speech-Language':lang},body:m.pcm.slice(0,m.size),signal:m.ctrl.signal})
  const answer=await r.json()
  if(mic!==m)return
  if(!r.ok||!answer.text)return cancelMic(({BUSY:'A felismerő foglalt.',SILENT:'Nem hallottam beszédet.'})[answer.error]||'A felismeréshez indítsd a MIC.cmd fájlt!')
  if(!micValid(m))return cancelMic('A beszélgetés megszakadt.')
  m.phase='Te · '+answer.text+'   /   Qwen…'
  const v=await requestTown(c,answer.text,m.ctrl)
  if(mic!==m)return
  if(!micValid(m))return cancelMic('A beszélgetés megszakadt.')
  const {result,acted}=applyReply(c,v)
  const line=result||v.speech
  c.history.push({who:'Te',line:answer.text},{who:c.name,line});c.history=c.history.slice(-8)
  clearTimeout(m.deadline);mic=null
  c.line=line;c.since=g.town.time;c.lookUntil=acted?0:g.town.time+4
  g.address={c,line,end:g.town.time+6,logged:true,asked:true,danger:false}
  checkpoint()
 }catch{if(mic===m)cancelMic(m.phase.startsWith('Te')?'A helyi Qwen 4 nem válaszolt.':'A felismeréshez indítsd a MIC.cmd fájlt!')}
}
function updateMic(){
 if(!mic)return
 if(!micValid(mic))return cancelMic('A beszélgetés megszakadt.')
 mic.c.lookUntil=g.town.time+.3;g.nextHello=g.t+3
}
const townKey='plasma.kodpiac.v2'
async function restartTown(){
 if(!confirm('Új várost indítasz? Minden lakó, kapcsolat, hír és építkezés törlődik.'))return
 pending?.abort();pending=null;chatter?.abort();cancelMic();stopSpeech()
 try{localStorage.removeItem(townKey)}catch{saveError=true}
 const fresh=settle(createGame());g=fresh;g.noise=noise;started=true
 resume();g.say('ÚJ KÖDPIAC · 48 lakó · 3 szint',4);checkpoint()
}
let chatter=null,nextChat=0,labels=null
const escapeHTML=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function enterTown(){
 try{
  const raw=localStorage.getItem(townKey)
  const next=settle(createGame(),raw)
  if(raw)next.advanceTown(clamp((Date.now()-(next.town.savedAt||Date.now()))/1000,0,288))
  g=next
 }catch{saveError=true;$('go').textContent='A VÁROSMENTÉS NEM OLVASHATÓ';return}
 g.noise=noise;resume();g.say('I · hangpróba    F · beszélj    TAB · térkép',5);speak({id:1},'Welcome to the city.',true)
}
function townContext(c,ambient=false){
 return {szint:g.levelNames[c.level],útiCél:g.sites[c.dest]?.name,név:c.name,életkor:c.age,foglalkozás:g.describe(c),helyzet:g.activity(c),életerő:Math.ceil(c.hp),gyászol:c.mournUntil>g.town.time?c.mourning:undefined,bizalom:c.trust,pénz:c.cash,
  beszélgetések:ambient?undefined:c.notes,jellem:c.trait,cél:c.age>=18?c.goal:undefined,megtakarítás:c.fund,vita:g.personById(c.dispute)?.name,
  titok:!ambient&&c.trust>=3&&c.age>=18?c.secret:undefined,emlékek:c.mem.slice(0,6).map(m=>[m.day,m.via||'saját élmény',m.line]),
  partner:g.personById(c.mate)?.name,szülők:c.parents.map(id=>g.personById(id)?.name),idő:g.clock(),hírek:g.town.log.slice(0,3)}
}
async function requestTown(c,text,ctrl,other,greeting=false){
 const res=await fetch('/talk',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,
  body:JSON.stringify({city:true,greeting,ambient:!!other,text,context:{én:townContext(c,!!other||greeting),szomszéd:other?townContext(other,true):undefined},history:other||greeting?[]:c.history.slice(-6)})})
 const v=await res.json()
 if(!res.ok||!v.speech)throw Error('offline')
 return v
}
async function initiate(){
 const addr=g.address,c=g.speaker()
 if(!c||!model||addr.danger||addr.asked||chatter||pending||g.t<nextChat||addr.end-g.town.time<3||!g.holstered)return
 addr.asked=true
 const ctrl=new AbortController(),world=g
 chatter=ctrl;nextChat=g.t+12
 const timer=setTimeout(()=>ctrl.abort(),3900)
 try{
  const v=await requestTown(c,'A járókelő éppen feléd fordult.',ctrl,null,true)
  if(world!==g||g.address!==addr||g.speaker()!==c||!g.holstered||g.mode!=='play'||ctrl.signal.aborted)return
  addr.line=c.line=v.speech.slice(0,125);addr.end=c.lookUntil=g.town.time+4;c.since=g.town.time
 }catch{}finally{clearTimeout(timer);chatter=null}
}
async function overhear(){
 if(mic)return
 if(g.speaker()){initiate();return}
 const pair=g.pair
 if(!model||!pair||chatter||pending||g.t<nextChat||g.town.time-pair.time>2)return
 const ctrl=new AbortController(),world=g
 chatter=ctrl;nextChat=g.t+12;g.pair=null
 const timer=setTimeout(()=>ctrl.abort(),6000)
 try{
  const v=await requestTown(pair.a,'Szólj a szomszédodhoz.',ctrl,pair.b)
  if(g===world&&g.mode==='play'&&!ctrl.signal.aborted)g.outing(pair,v.action,v.speech)
 }catch{}finally{clearTimeout(timer);chatter=null}
}
function townPanel(card){
 const w=g.town
 const exit=()=>{pending?.abort();pending=null;resume()}
 const button=(name,fn)=>{const b=document.createElement('button');b.textContent=name;b.onclick=fn;card.append(b)}
 const title=name=>'<small>KÖDPIAC   /   '+g.clock()+'   /   '+g.residents().length+' LAKÓ</small><h2>'+name+'</h2>'
 if(g.mode==='pause'){
  card.innerHTML=title('Szabad barangolás')+'<p>Q · visszhangszkenner · felderíti a közeli felnőtteket &nbsp; X · fáziskitörés<br>WASD · séta &nbsp; Shift · futás &nbsp; Szóköz · ugrás &nbsp; V · nézet<br>E · beszélgetés a közelben &nbsp; G · helyi program / lift<br>Tab · térkép &nbsp; J · lakók, hírek, időugrás<br>0 · ököl &nbsp; 1 · puska &nbsp; 2 · pisztoly &nbsp; 3 · lángszóró<br>4 · gránát &nbsp; 5 · sokkolóbot &nbsp; 6 · gravitációs lökés<br>7 · villámlánc &nbsp; 8 · időzár &nbsp; Y · drónpróba<br>L · fegyver elő / el &nbsp; Bal gomb · lövés &nbsp; Jobb gomb · célzás &nbsp; M · hang &nbsp; U · zene<br>I · hangpróba &nbsp; F · egy mondat &nbsp; T nyomva · mikrofon (12 mp) &nbsp; B · HU / EN bemenet<br>N · angol beszéd &nbsp; H · sérült ellátása &nbsp; K · véres effektek<br>A felnőttek megsérülhetnek és végleg meghalhatnak. A drónpróbán is figyelj a járókelőkre. A piac délután telik meg, a klub este hatkor nyit.</p>'
 }else if(g.mode==='atlas'){
  const dot=(o,r,col)=>'<circle cx="'+(o.x+32)+'" cy="'+(70-o.z)+'" r="'+r+'" fill="'+col+'"/>'
  let svg='<svg style="width:29cqw;background:#080e21" viewBox="-3 0 70 73">'
  for(const a of g.map.walls)if(a.z>=0&&a.z<=70)svg+='<rect x="'+(a.x+32-a.w/2)+'" y="'+(70-a.z-a.d/2)+'" width="'+a.w+'" height="'+a.d+'" fill="#263250"/>'
  for(const lift of g.lifts)svg+=dot(lift,1.35,'#40ffbc')
  for(const c of g.residents())if(c.level===g.p.level)svg+=dot(c,.54,'#ffb05f')
  for(const s of g.sites)if(s.level===g.p.level)svg+='<text x="'+(s.x+32)+'" y="'+(66-s.z)+'" text-anchor="middle" fill="#70ffeb" font-size="2.25">'+s.name+'</text>'
  card.innerHTML=title(g.levelNames[g.p.level])+svg+dot(g.p,1.3,'white')+'</svg><small>FEHÉR · TE &nbsp; NARANCS · LAKÓK &nbsp; ZÖLD · LIFT (G)</small>'
 }else if(g.mode==='gazette'){
  card.innerHTML=title('Környékbeli hírek')+'<small>PIAC · '+w.stock+' ADAG   /   '+g.price()+' ₡   /   TÁSKA · '+w.bag+'</small><div style="text-align:left;overflow:auto;max-height:24cqw"><p>'+w.log.map(escapeHTML).join('<br>')+'</p><small>LAKÓNYILVÁNTARTÁS</small><p>'+g.residents().map(c=>escapeHTML(c.name+' · '+c.age+' éves · '+g.levelNames[c.level]+' · '+g.describe(c)+' · '+g.activity(c)+' · '+c.cash+' ₡'+(c.mate!=null?' · párja '+g.personById(c.mate)?.name:'')+(c.parents.length?' · szülők '+c.parents.map(id=>g.personById(id)?.name).join(', '):''))).join('<br>')+'</p></div>'
  button('6 ÓRA MÚLVA',()=>{g.advanceTown(72);checkpoint();townPanel(card)})
 }else if(g.mode==='visit'){
  const c=g.guest
  if(g.speaker()===c){if(!g.address.logged)c.history.push({who:c.name,line:g.address.line});c.history=c.history.slice(-8);g.address=null;c.lookUntil=0}
  card.innerHTML=title(escapeHTML(c.name))+'<small>'+escapeHTML(c.age+' éves · '+g.describe(c)+' · '+Math.ceil(c.hp)+' HP · '+c.trait+' · '+g.activity(c))+'</small><small>'+escapeHTML(c.age>=18?c.goal+' · '+c.fund+'/30 ₡'+(c.dispute!=null?' · vita vele: '+g.personById(c.dispute)?.name:''):'')+'</small><div id="log"></div><input id="input" maxlength="320" placeholder="Beszélgess vele magyarul…"><button id="send">KÜLDÉS</button><div id="ai"></div>'
  const reply=line=>{addLine(c.name+' / '+line);speak(c,line,true)}
  const status=msg=>$('ai').textContent='Bizalom '+c.trust+'  ·  '+msg
  const tell=(who,line)=>{c.history.push({who,line});c.history=c.history.slice(-8);addLine(who+' / '+line)}
  for(const m of c.history)addLine(m.who+' / '+m.line)
  if(c.mem.length)addLine(g.socialChoice(c,'memory'),'you')
  else if(!c.history.length)reply('Hi! What is up?')
  status('Vacsora a táskádban: '+w.bag)
  const send=async()=>{
   const value=$('input').value.trim().slice(0,320)
   if(!value||pending)return
   const ctrl=new AbortController();pending=ctrl
   const timer=setTimeout(()=>ctrl.abort(),38000)
   $('input').value='';status('Qwen 4 válaszol…')
   const response=requestTown(c,value,ctrl)
   tell('Te',value)
   try{
    const v=await response
    if(pending!==ctrl)return
    tell(c.name,v.speech);speak(c,v.speech,true)
    const {acted,result}=applyReply(c,v)
    if(result)addLine(result,'you')
    status(acted?'Megbeszéltétek · '+({follow:'veled tart',club:'Fényklub',tea:'Teaház',arcade:'Játékterem',garden:'Üvegház',bar:'Neonbár',stay:'vissza a napirendhez'})[v.action]:'Qwen 4')
   }catch{if(pending===ctrl)status('A helyi Qwen 4 nem válaszolt. A gombok továbbra is működnek.')}
   finally{clearTimeout(timer);if(pending===ctrl){pending=null;checkpoint()}}
  }
  $('send').onclick=send;$('input').onkeydown=e=>{if(e.key==='Enter')send()};$('input').focus()
  button('VACSORÁT ADOK',()=>{if(!pending){reply(g.offer(c)?'Thanks! I was hungry.':'No, thanks.');status('Vacsora · '+w.bag)}})
  if(c.age>=18)for(const [name,choice] of [['TÁMOGATOM · 10 ₡','fund'],['TITOK','secret'],['BOCSÁNATOT KÉREK','apology'],['KIBÉKÍTEM ŐKET','peace']]){
   if(choice==='peace'&&c.dispute==null||choice==='apology'&&!c.mem.some(m=>m.delta<0))continue
   button(name,()=>{if(!pending){reply(g.socialChoice(c,choice));status('Egyenleg · '+w.credits+' ₡   /   Alap · '+c.fund+'/30 ₡');checkpoint()}})
  }
  if(c.age>=18)for(const [name,order] of [['GYERE VELEM','follow'],['TEAHÁZ','tea'],['TETŐKERT','garden'],['JÁTÉKTEREM','arcade'],['MENJ CSAK','stay']])button(name,()=>{if(!pending)reply(g.invite(c,order)?'Okay!':'I do not know you well enough.')})
 }
 if(g.mode==='pause')button('ÚJ VÁROS',restartTown)
 button('VISSZA',exit)
}
function townHud(){
 const w=g.town,p=g.p,speaker=g.speaker(),c=speaker||g.neighbor(),s=g.sites.find(o=>dist(o,p)<4)
 $('task').innerHTML='<em>'+g.levelNames[p.level].toUpperCase()+' &nbsp; / &nbsp; '+g.clock()+'</em><br><strong>'+(s?s.name:'Szabad barangolás')+'</strong><br>'+g.residents().filter(o=>o.level===p.level).length+' / '+g.residents().length+' lakó'+(w.events.find(e=>e.day===Math.floor(w.time/288)+1&&e.level===p.level)?' · '+w.events.find(e=>e.day===Math.floor(w.time/288)+1&&e.level===p.level).name:'')+' &nbsp; · &nbsp; '+w.credits+' ₡ &nbsp; · &nbsp; '+w.bag+' adag'
 if(!mic)streetVoice(speaker)
 $('hp').textContent=saveError?'MENTÉSI HIBA':'J · HÍREK   /   Q · SZKENNER   /   X · KITÖRÉS   /   N · '+(!voiceOn?'NÉMA':muted?'NÉMÍTVA · M':voicePath)
 $('kits').textContent='TAB · TÉRKÉP    P · IRÁNYÍTÁS'
 $('health').style.display='none';$('marker').style.display='none'
 $('gun').textContent=g.holstered?'0–8 · FEGYVEREK   /   Y · DRÓNPRÓBA':g.weaponName()+'   /   '+(g.reload?'TÖLTÉS':g.counter())
 $('ret').style.color=g.hit>0?'#ff5258':'white'
 $('ret').textContent=g.hit>0?'×':g.holstered||g.first()&&g.ads>.9?'':'+'
 $('hint').textContent=(c?(c.hands>w.time?'L · Fegyver elrakása':c.panicUntil>w.time?'Menekül':'E · '+c.name+'   F / T · MIKROFON '+lang.toUpperCase())+(c.hp<100&&dist(p,c)<3.5?'  H · Segítség ('+g.med+')':'')+'   ':'')+(s?'G · '+['Vacsora '+g.price()+' ₡','Munka +18 ₡','Kötszerek','Zene · 1 óra','Tea · 1 óra','Pihenés','Alvás · 6 óra','Alvás · 6 óra','Játék · 1 óra','Munka +15 ₡','Bár · 1 óra','Alvás · 6 óra','Munka +15 ₡','Kilátó · 1 óra','Koncert · 1 óra','Alvás · 6 óra'][s.i]:'')
 if(g.lift())$('hint').textContent='G · Lift → '+g.levelNames[(p.level+1)%3]+(g.holstered?'    R · Lift → '+g.levelNames[(p.level+2)%3]:'')
 $('info').textContent=mic?mic.c.name+' · '+mic.phase+(mic.listening?' '+Math.ceil(mic.size/16000)+'s '+ '▮'.repeat(Math.min(9,Math.ceil(mic.level*24))):''):speaker?speaker.name+'   /   '+g.address.line:g.msgTime>0?g.msg:''
 if(!labels){
  labels=document.createElement('div');labels.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden';$('hud').append(labels)
 }
 let html='',spoken=!!speaker
 const tag=(o,h,line,color)=>{
  const [x,y,z]=r.project(o.x,h,o.z)
  if(z<1||x<0||x>W||y<0||y>H||!g.clear(p,o,h))return false
  html+='<span style="position:absolute;left:'+clamp(x/W*100,12,88)+'%;top:'+y/H*100+'%;transform:translate(-50%,-100%);background:#070b1fdb;padding:.28cqw .55cqw;border-bottom:1px solid '+color+';color:'+color+';max-width:23cqw;text-align:center;font:700 1.05cqw Arial">'+escapeHTML(line)+'</span>'
  return true
 }
 for(const a of g.lifts)if(dist(a,p)<35)tag(a,4,a.name+' · G','#87ffae')
 for(const v of g.sites)if(dist(v,p)<28)tag(v,4.35,v.name,'#70ffe0')
 for(const o of g.residents().filter(o=>!(o.hiddenUntil>w.time)&&dist(p,o)<12).sort((a,b)=>dist(p,a)-dist(p,b))){
  if(!spoken&&o.since<=w.time&&w.time-o.since<2.8)spoken=tag(o,2.4,o.name+' · '+o.line,'#ffdc96')
 }
 if(g.focused&&g.focused.age>=18&&!g.focused.dead)tag(g.focused,2.16,g.focused.name+' · '+Math.ceil(g.focused.hp)+' HP',g.focused.hands>w.time?'#ff785a':'#ffe6c5')
 else if(c)tag(c,2.1,c.name+' · '+g.activity(c),'#ffffff')
 let radar=''
 for(const v of [...g.sites,...g.residents(),...g.lifts]){
  if(v.level!=null&&v.level!==p.level)continue
  const dx=v.x-p.x,dz=v.z-p.z
  if(v.hiddenUntil>w.time||dx*dx+dz*dz>31*31)continue
  radar+='<i style="left:'+(50+1.4*(dx*cos(p.a)-dz*sin(p.a)))+'%;top:'+(50-1.4*(dz*cos(p.a)+dx*sin(p.a)))+'%;color:'+(v.level==null?'#87ffae':v.i!=null?'#65ffe5':'#ffd084')+'">'+(v.level==null?'▲':v.i!=null?'◆':'•')+'</i>'
 }
 $('map').innerHTML=radar
 labels.innerHTML=html
 overhear()
}
function checkpoint(){
 if(!started||g.mode==='end')return
 try{
  if(g.town){g.town.savedAt=Date.now();localStorage.setItem(townKey,g.save());saveError=false;return}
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
  if($('ai')&&!pending)$('ai').textContent=model?'KAPCSOLÓDVA  /  '+model:'QWEN 4 OFFLINE · a város működik'
 }).catch(()=>{model='';if($('ai'))$('ai').textContent='QWEN 4 OFFLINE · a város működik'})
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
 if(g.mode!=='play')cancelMic()
 mixMusic();shown=g.mode;keys={};drag=null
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
 if(g.town){chatter?.abort();if(g.mode!=='visit')stopSpeech();townPanel(card);return}
 if(g.mode==='title'){
  card.innerHTML='<small>07  /  BUDAPEST  •  2091</small><h1>PLASMA<span>CITY</span></h1><small>KÖDPIAC &nbsp; // &nbsp; SZABAD ÉLET</small><p>Lent a piac, felette a Neonárkád, a felhők alatt a Tetőkert. A déli liftet balra találod. Menj a fénykörbe, és nyomd meg a G-t!</p><button id="go">BELÉPEK A NEGYEDBE ▶</button><button id="campaign">KAMPÁNY</button><button id="guide">KAMPÁNY SÚGÓ</button><div id="ai">QWEN 4 · ellenőrzés…</div>'
  $('go').onclick=enterTown
  if(saved){
   $('campaign').textContent='KAMPÁNY FOLYTATÁSA ▶'
   $('campaign').onclick=restoreWorld
   const fresh=document.createElement('button');fresh.textContent='ÚJ KAMPÁNY';fresh.onclick=startFresh;card.append(fresh)
  }else $('campaign').onclick=resume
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
 if(g.town){townHud();return}
 const p=g.p,o=g.goal(),d=dist(p,o),a=Math.atan2(o.x-p.x,o.z-p.z)-p.a
 const active=g.phase===2&&[1,3].includes(g.stage)
 $('task').innerHTML='<em>0'+(g.stage+1)+' / 05 &nbsp; '+districts[g.stage]+'</em><br><strong>'+g.task()+'</strong>'+(g.diversion>0?'<br>Elterelés · '+Math.ceil(g.diversion)+' mp · Ne lőj!':g.person.order==='follow'?'<br>'+missions[g.stage][0]+' · kísér · '+Math.round(dist(g.npc,p))+' m':g.alarm?'<br>RIADÓ':'')+(active?'<br>7 m sugarú zóna · '+Math.floor(g.hold)+' / 40 mp':'')
 $('hp').textContent='PÁNCÉL  '+Math.max(0,Math.ceil(p.hp))+'   /   H  +'+g.med
 $('fill').style.width=Math.max(0,p.hp)+'%'
 $('kits').textContent='Q  EMP  '+(g.emp?Math.ceil(g.emp)+' mp':'KÉSZ')+'  ·  TAB TÉRKÉP · X '+(g.dash>0?Math.ceil(g.dash)+'s':'KÉSZ')+(g.phase?'  ·  T RÁDIÓ':'')
 $('gun').innerHTML='<em>'+g.weaponName()+'  /  '+(g.aim?'CÉLZÁS':p.low?'LOPAKODÁS':'PLAZMA')+'</em><br><strong>'+(g.reload?'TÖLTÉS':g.counter())+'</strong>' + ([1,2].includes(g.weapon)?'  R':'')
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
 if(g.town&&['visit','atlas','gazette'].includes(g.mode)){
  if(e.repeat&&g.mode!=='visit'){e.preventDefault();return}
  if(e.code==='Escape'||g.mode==='atlas'&&e.code==='Tab'||g.mode==='gazette'&&e.code==='KeyJ'){
   e.preventDefault();pending?.abort();pending=null;resume()
  }
  return
 }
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
 if(g.town&&g.mode==='play'){
  if(e.code==='KeyI'){testVoice();return}
  if(e.code==='KeyF'){e.preventDefault();if(mic)finishMic(mic);else startMic(true);return}
  if(e.code==='KeyT'){e.preventDefault();startMic();return}
  if(e.code==='KeyB'&&!mic){lang=lang==='hu'?'en':'hu';g.say(lang==='hu'?'Magyar mikrofon':'Angol mikrofon');return}
  if(mic&&e.code==='Escape'){cancelMic('Megszakítva');return}
 }
 if(g.town&&e.code==='KeyN'){
  voiceOn=!voiceOn;refreshVoices();voiceFault=false;stopSpeech()
  if(voiceOn)testVoice()
  g.say(!voiceOn?'Beszéd ki':'Angol beszéd')
  return
 }
 if(e.code==='KeyU'&&g.mode==='play'){scoreOff=!scoreOff;mixMusic();g.say(scoreOff?'Zene ki':'AFTER CURRENT · 120 BPM');return}
 if(e.code==='KeyM'){muted=!muted;mixMusic();if(muted)stopSpeech();g.say(muted?'Hang ki':'Hang be');return}
 if(e.code==='KeyP'||e.code==='Escape'){
  if(g.mode==='pause')resume();else pause()
  return
 }
 if(g.mode!=='play'){if(e.code==='Enter'&&$('go'))$('go').click();return}
 e.preventDefault();keys[e.code]=true;g.action(e.code);show()
}
onkeyup=e=>{keys[e.code]=false;if(e.code==='KeyT'&&!mic?.auto)finishMic(mic)}
onblur=()=>{cancelMic();keys={};pause()}
window.addEventListener('pagehide',()=>cancelMic())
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
  updateMic();music()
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
