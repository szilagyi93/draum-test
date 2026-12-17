// Node 20+. Local Plasma City SSE bridge for an OpenAI-compatible Qwen4 server.
import { createServer } from 'node:http';
const base='http://127.0.0.1:8080/v1';
const port=8731;
async function discover() {
  const response=await fetch(base+'/models',{signal:AbortSignal.timeout(4000)});
  if (!response.ok) throw Error('Model list HTTP '+response.status);
  const {data}=await response.json();
  const model=data.find(m=>/qwen[-_. ]?4/i.test(m.id));
  if (!model) throw Error('Qwen4 not found on port 8080. Check the model alias.');
  return model.id;
}

createServer(async(req,res)=>{
  const origin=req.headers.origin;
  if (!/^(localhost|127\.0\.0\.1):8731$/.test(req.headers.host||'') ||
      (origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
    res.writeHead(403).end(); return;
  }
  if (origin) res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  if (req.method==='OPTIONS') return res.writeHead(204).end();
  const controller=new AbortController();
  res.on('close',()=>controller.abort());
  const emit=obj=>res.write('data: '+JSON.stringify(obj)+'\n\n');
  try {
    if (req.url==='/health' && req.method==='GET') {
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify({ok:true,model:await discover()}));
    }
    if(req.url!=='/chat'||req.method!=='POST') return res.writeHead(404).end();
    if (!req.headers['content-type']?.startsWith('application/json')) return res.writeHead(415).end();
    const chunks=[];
    let size=0;
    for await(const part of req) {
      size+=part.length;
      if(size>12*1024*1024) return res.writeHead(413).end();
      chunks.push(part);
    }
    const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!Array.isArray(input.messages)) return res.writeHead(400).end();
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
    const response=await fetch(base+'/chat/completions',{
      method:'POST',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]),
      body:JSON.stringify({model:await discover(),messages:input.messages,stream:true,
        temperature:input.temperature??.7,max_tokens:Math.min(2048,Number(input.maxTokens)||500),
        chat_template_kwargs:{enable_thinking:input.chat_template_kwargs?.enable_thinking!==false}})
    });
    if(!response.ok) throw Error('Qwen4 HTTP '+response.status);
    let buffer='',finishReason=null,timings=null;
    for await(const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      const lines=(buffer+chunk).split('\n');
      buffer=lines.pop();
      for(const line of lines) {
        if(!line.startsWith('data:')) continue;
        const payload=line.slice(5).trim();
        if(payload==='[DONE]') return res.end('data: '+JSON.stringify({type:'done',finishReason,timings})+'\n\n');
        if(!payload) continue;
        const event=JSON.parse(payload);
        if(event.error) throw Error('Inference failed');
        const choice=event.choices?.[0];
        if(choice?.delta?.content) emit({type:'token',text:choice.delta.content});
        finishReason=choice?.finish_reason||finishReason;
        timings=event.timings||timings;
      }
    }
    if(!finishReason) throw Error('Stream closed early');
    emit({type:'done',finishReason,timings});
    res.end();
  } catch(e) {
    if(res.destroyed) return;
    if(res.headersSent) {emit({type:'error',error:e.message,message:e.message});res.end()}
    else res.writeHead(503,{'Content-Type':'application/json'}).end(JSON.stringify({ok:false,error:e.message}));
  }
}).on('error', async error => {
  if (error.code === 'EADDRINUSE') {
    try {
      const response = await fetch('http://127.0.0.1:8731/health', {
        signal: AbortSignal.timeout(6000), redirect: 'error'
      });
      const health = await response.json();
      if (response.ok && health.ok && /qwen[-_. ]?4/i.test(health.model)) {
        console.log('A Qwen 4 proxy már fut (' + health.model + '). Indítás: make dev');
        return;
      }
    } catch { /* The listener did not return a usable health response. */ }
    console.error('A 8731-es port foglalt, a Qwen 4 kapcsolat nem igazolt. Ellenőrzés: make health');
  } else {
    console.error('A proxy indítása sikertelen:', error.message);
  }
  process.exitCode = 1;
}).listen(port,'127.0.0.1',()=>console.log('Plasma City / Qwen4 bridge on 127.0.0.1:8731'));
