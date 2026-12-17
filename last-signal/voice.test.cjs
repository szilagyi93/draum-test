// Run with node voice.test.cjs. No microphone, network or model required.
const {transcribe}=require('./server.cjs')
const fs=require('node:fs'),path=require('node:path')
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
function check(ok,msg){if(!ok)throw Error(msg)}
async function test(){
 const decode=async()=>async(samples,opts)=>{
  check(samples.length===16000&&Math.abs(samples[0]-.88)<.001,'16 kHz PCM')
  return {text:opts.language}
 }
 async function send(size,lang='hu',origin='http://127.0.0.1:8799',silent=false){
  const req={headers:{origin,'content-type':'application/octet-stream','x-speech-language':lang},async *[Symbol.asyncIterator](){
   const bytes=Buffer.alloc(size)
   if(!silent)bytes.writeInt16LE(8192)
   yield bytes
  }}
  return transcribe(req,{},(status,data)=>({status,...data}),decode)
 }
 check((await send(32000)).text==='hungarian','HU')
 check((await send(32000,'en')).text==='english','EN')
 check((await send(32000,'hu','https://invalid.example')).status===403,'origin')
 check((await send(32000,'hu',undefined,true)).status===422,'silence')
 check((await send(390000)).status===413,'duration cap')
 check((await send(3200)).status===400,'short input')
 const mock="let stopped=0,requests=[],onkeydown,onkeyup,onmousemove,onmouseup,onblur,els={}\nconst navigator={mediaDevices:{async getUserMedia(){return {getTracks:()=>[{stop(){stopped++}}]}}}}\nconst AudioWorkletNode=class{port={};connect(){}disconnect(){}}\nconst window={AudioWorkletNode,addEventListener(){}}\nconst AudioContext=class{sampleRate=16000;audioWorklet={addModule:async()=>{}};resume(){} createMediaStreamSource(){return {connect(){}}} close(){return Promise.resolve()}}\nconst Blob=class{},URL={createObjectURL(){return 'mic'},revokeObjectURL(){}},AbortController=class{abort(){}},setTimeout=()=>1,clearTimeout=()=>{}\nfunction element(){return {style:{},width:320,height:180,children:[],getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){}}},append(x){this.children.push(x)}}}\nconst document={createElement:element,getElementById(id){return els[id]||(els[id]=element())}},requestAnimationFrame=()=>{},localStorage={getItem(){},setItem(){}}\nasync function fetch(url,opt){requests.push(url);return {ok:true,json:async()=>url==='/listen'?{text:'Gyere velem!'}:{speech:'I am with you!',action:'follow',attitude:'warm',memory:'We talked.'}}}\n"
 const run="return (async()=>{\ng=settle(createGame());g.p.z=6;g.holstered=true;shown='play'\nawait startMic()\nconst c=mic.c\nmic.node.port.onmessage({data:new Float32Array(16000).fill(.1)})\nupdateMic();g.update(1/60);townHud()\nawait finishMic(mic)\nif(c.order!==-1||!c.notes||stopped!==1||mic||requests.length!==2)throw Error('voice flow')\nawait startMic();cancelMic()\nif(stopped!==2||mic||requests.length!==2)throw Error('cancel')\nreturn [requests,c.history,c.notes,stopped]\n})()"
 const report=await new Function(mock+read('engine.js')+';'+read('score.js')+';'+read('play.js')+';'+run)()
 check(report[1].length===2,'two turns, no duplicate')
 const output="return (async()=>{\n let played=0\n audio={state:'running',decodeAudioData:async()=>({}),createGain:()=>({gain:{},connect(){}}),createBufferSource:()=>({connect(){},playbackRate:{},start(){played++},stop(){}})}\n fetch=async(url,opt)=>{if(url!=='/speak'||opt.body!=='Hello!')throw Error('wrong request');return {ok:true,arrayBuffer:async()=>new ArrayBuffer(16)}}\n await speak({id:3},'Hello!',true)\n if(played!==1||!voicePath.includes('WINDOWS'))throw Error('no audio')\n stopSpeech()\n g=settle(createGame());g.p.z=6;g.holstered=true;shown='play'\n await startMic(true)\n const m=mic\n m.node.port.onmessage({data:new Float32Array(48000).fill(.1)})\n if(m.size!==16000)throw Error('sample conversion')\n m.node.port.onmessage({data:new Float32Array(48000)})\n if(!m.waiting||stopped!==1)throw Error('automatic stop')\n cancelMic()\n return true\n})()"
 check(await new Function(mock.replace('sampleRate=16000','sampleRate=48000')+read('engine.js')+';'+read('score.js')+';'+read('play.js')+';'+output)(),'Windows output without browser speech')
 console.log('VOICE PASS')
}
test().catch(err=>{console.error(err);process.exitCode=1})
