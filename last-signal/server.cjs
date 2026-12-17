// Local game + Qwen 4 bridge. No external dependencies.
const http=require('node:http'), fs=require('node:fs'),path=require('node:path')
const {spawn}=require('node:child_process')
const aiPort=Number(process.env.BASALT_PORT||8080)
if (!Number.isInteger(aiPort)||aiPort<1||aiPort>65535) throw Error('Invalid BASALT_PORT')
const base='http://127.0.0.1:'+aiPort+'/v1'
let root='http://127.0.0.1:8799'
const {missions}=require('./engine.js')
async function modelId(){
 const r=await fetch(base+'/models',{signal:AbortSignal.timeout(4500),redirect:'error'})
 if(!r.ok)throw Error('Basalt unavailable')
 const models=(await r.json()).data
 const id=models.find(m=>/qwen[-_. ]?4/i.test(m.id))?.id
 if(!id)throw Error('Qwen4 not listed')
 return id
}
function messages(body){
 const {stage,allies,text,history,phase}=body
 if(!Number.isInteger(stage)||!missions[stage]||typeof text!=='string'||text.length>480||!Array.isArray(history)||!Array.isArray(allies))throw Error('Bad request')
 const [name,role,story,power]=missions[stage]
 const contacts=missions.filter((m,i)=>allies.includes(i)).map(m=>m[0]).join(', ')
 const sys='Magyarul válaszolj. Te '+name+' vagy, egy '+role+' a 2091-es Budapest cyberpunk negyedében. '+story+
 ' A játékos eddigi szövetségesei: '+(contacts||'senki')+'. Küldetésfázis: '+Number(phase)+'. A te lehetőséged: '+power+
 ' Saját döntésed, hogy bízol-e benne. Ha embereket akar menteni, segíthetsz. Ha fenyeget, tagadd meg vagy kérj biztosítékot. Ne lépj ki a szerepből. Legfeljebb két rövid, személyes mondat. Csak JSON legyen a válasz, így: {"speech":"...","help":true}. A help logikai értéke csak akkor igaz, ha tényleg segítesz.'
 return [{role:'system',content:sys},...history.slice(-8).filter(v=>['assistant','user'].includes(v.role)&&typeof v.content==='string').map(v=>({role:v.role,content:v.role==='assistant'?JSON.stringify({speech:v.content.slice(0,600),help:v.help===true}):v.content.slice(0,600)})),{role:'user',content:text}]
}
function parse(raw){
 const s=typeof raw==='string'?raw.replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/^```(?:json)?\s*|\s*```$/gi,'').trim():''
 if(!s||/<\/?think>/i.test(s))throw Error('EMPTY_REPLY')
 if(!/[{}]/.test(s)&&!/^(?:\[|"?(?:speech|help)"?\s*:)/i.test(s))
  return {speech:s.slice(0,650),help:false,plain:true}
 let v
 try{v=JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1))}catch{throw Error('INVALID_REPLY')}
 if(typeof v?.speech!=='string'||!v.speech.trim())throw Error('INVALID_REPLY')
 return {speech:v.speech.trim().slice(0,650),help:v.help===true}
}
const assets={'/':'index.html','/engine.js':'engine.js','/play.js':'play.js'}
async function handle(req,res){
 const send=(code,v)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(v))}
 if('http://'+req.headers.host!==root||req.headers.origin&&req.headers.origin!==root)return send(403,{})
 try{
  if(req.method==='GET'&&Object.hasOwn(assets,req.url)){
   const content=fs.readFileSync(path.join(__dirname,assets[req.url]))
   res.writeHead(200,{'Content-Type':(req.url==='/'?'text/html':'text/javascript')+'; charset=utf-8','Cache-Control':'no-store'})
   return res.end(content)
  }
  if(req.method==='GET'&&req.url==='/health')return send(200,{model:await modelId()})
  if(req.method!=='POST'||req.url!=='/talk'||req.headers.origin!==root||!req.headers['content-type']?.startsWith('application/json'))return send(404,{})
  let data='';req.setEncoding('utf8')
  for await(const part of req){data+=part;if(data.length>16000)return send(413,{})}
  const conversation=messages(JSON.parse(data)),model=await modelId()
  const abort=new AbortController()
  res.on('close',()=>abort.abort())
  const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(38000)])
  for(let attempt=0;attempt<2;attempt++){
   const r=await fetch(base+'/chat/completions',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
   signal,
   body:JSON.stringify({model,messages:conversation,stream:false,max_tokens:300,temperature:attempt?.15:.55,chat_template_kwargs:{enable_thinking:false}})})
  if(!r.ok)throw Error('Basalt HTTP '+r.status)
  const reply=(await r.json()).choices?.[0]?.message?.content
  try{return send(200,{model,...parse(reply)})}
  catch(err){
   if(attempt||signal.aborted)throw err
   conversation[0].content+=' A válasz kizárólag érvényes JSON objektum legyen, speech és help mezővel.'
  }
  }
 }catch(err){
  const code=err.name==='TimeoutError'?'TIMEOUT':err instanceof SyntaxError?'BAD_JSON':err.message
  console.warn(req.url,code)
  if(!res.destroyed)send(code==='TIMEOUT'?504:['EMPTY_REPLY','INVALID_REPLY','BAD_JSON'].includes(code)?502:503,{error:code})
 }
}
function start(port=8799){
 const server=http.createServer(handle)
 server.on('error',e=>{
  if(port && ['EADDRINUSE','EACCES'].includes(e.code)) {
   console.log('Port '+port+' unavailable. Selecting a free port.')
   start(0)
   return
  }
  console.error(e.message)
  process.exitCode=1
 })
 server.listen(port,'127.0.0.1',()=>{
  root='http://127.0.0.1:'+server.address().port
  console.log('PLASMA CITY  '+root+'  /  Ctrl+C to stop')
  console.log('Qwen 4: '+base+'   Check: '+root+'/health')
  if(process.platform==='win32'||process.env.WSL_DISTRO_NAME)
   spawn('rundll32.exe',['url.dll,FileProtocolHandler',root],{windowsHide:true}).on('error',()=>console.log(root))
 })
}
if(require.main===module)start()
module.exports={parse,messages,handle}
