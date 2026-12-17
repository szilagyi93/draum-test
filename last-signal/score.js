// After Current · Plasma City original soundtrack
function patch(kind,key,steps,rate=24000){
 const sec=steps*.125,n=Math.floor(rate*sec),out=new Float32Array(n)
 const hz=440*2**((key-69)/12),tau=2*Math.PI
 const wave=x=>x-Math.floor(x+.5)
 let seed=217,low=0,last=0,phase=0
 for(let i=0;i<n;i++){
  const t=i/rate,x=t/sec,f=t*hz,attack=Math.min(1,t*280),tail=Math.min(1,(sec-t)*65)
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const hiss=seed/2147483648-1,high=hiss-last;last=hiss
  let v=0
  if(kind==='kick'){
   v=Math.sin(tau*(49*t+2.7*(1-Math.exp(-t*54))))*Math.exp(-t*9)+.25*hiss*Math.exp(-t*280)
   v=Math.tanh(1.7*v)
  }else if(kind==='clap'){
   low+=.44*(hiss-low)
   v=(hiss-low)*(.6*Math.exp(-t*13)+.6*Math.exp(-(t%.012)*220)*(t<.034?1:0))
   v+=.45*Math.sin(tau*(176*t+.8*(1-Math.exp(-t*55))))*Math.exp(-t*27)
  }else if(kind==='hat'){
   v=(high*.48+.11*Math.sin(5591*t*tau))*Math.exp(-x*6)
  }else if(kind==='sub'){
   phase+=hz/rate*(1+.06*Math.exp(-t*85))
   const raw=wave(phase)*1.7+wave(phase*2.008)*.64
   low+=(raw-low)*(.045+.29*Math.exp(-t*26))
   v=Math.tanh(1.6*low+.8*Math.sin(phase*tau))*Math.exp(-x*.85)
  }else if(kind==='pad'){
   low+=.062*(wave(f*1.004)+wave(f*.996)-low)
   v=(low+.5*Math.sin(f*tau))*Math.min(1,t*4)*Math.min(1,(sec-t)*3)
  }else if(kind==='rise'){
   low+=(hiss-low)*(.008+.5*x*x*x)
   v=low*x*x
  }else if(kind==='arp'){
   v=Math.sin(f*tau+1.6*Math.exp(-t*19)*Math.sin(f*3*tau))*Math.exp(-t*12)
  }else{
   const wob=.015*Math.sin(t*32)*Math.min(1,t*6)
   low+=(wave(f+wob)+wave(f*1.008+wob)+wave(.5*f)-low)*(.13+.33*Math.exp(-t*9))
   v=Math.tanh(low*1.55+.33*Math.sin((f+wob)*tau))*Math.exp(-x*1.2)
  }
  out[i]=v*attack*tail
 }
 return out
}
function compose(bar,club,fight,play){
 const b=bar%48,k=b%8
 const base=[30,30,26,26,33,33,28,29][k]
 const chord=[[54,57,61,68],[54,57,61,64],[50,54,57,61],[50,54,57,64],[52,57,61,64],[52,57,61,68],[52,56,59,66],[53,56,61,65]][k]
 const breakDown=b>=24&&b<28&&!fight&&club<.3
 const drive=fight||b>=32&&b<44||club>.55
 const lift=b%8===7
 const riff=[
  [[0,73,3],[3,76,1],[6,78,4],[12,73,2],[15,69,1]],
  [[2,68,2],[5,69,2],[8,73,5]],
  [[0,66,2],[3,69,2],[7,73,4],[13,76,2]],
  [[0,74,5],[8,73,2],[11,69,3]],
  [[0,76,3],[3,73,2],[6,69,4],[12,68,2]],
  [[2,69,1],[4,73,3],[10,76,4]],
  [[0,71,3],[5,68,2],[8,66,3],[14,64,2]],
  [[0,65,4],[6,68,2],[9,73,3],[14,77,2]]
 ][k]
 for(let j=0;j<4;j++)play('pad',chord[j]-12,0,18,.064,j%2?.54:-.54)
 if(!breakDown){
  const kicks=club>.45?[0,4,8,12]:fight?[0,3,6,8,10,14]:k%2?[0,6,9,14]:[0,3,8,10]
  for(const i of kicks)play('kick',0,i,3,.43)
  for(const i of [4,12])play('clap',0,i,2,.29,.06)
  for(let i=0;i<16;i++){
   if(i%2===0||drive||lift&&i>=12)play('hat',0,i+(i%2?.09:0),i%4===2?2:1,i%4===2?.114:.048,i%3?.33:-.35)
  }
  for(const i of drive?[0,2,3,6,7,9,10,12,14,15]:[0,3,6,8,10,14]){
   const octave=i===7||i===14?12:0
   play('sub',base+octave,i,drive?1.18:1.88,kicks.includes(i)?.175:.266)
  }
 }
 if(lift)play('rise',0,0,16,.21)
 if(drive||b>=4&&b<24||b>=28){
  for(let j=0;j<8;j++){
   const pitch=chord[[0,2,1,3,2,1,3,1][j]]+(drive?12:0)
   play('arp',pitch,j*2+.1,2,.065+club*.035,j%2?.56:-.56)
  }
 }
 if(b<4||b>=8&&b<20||b>=28&&b<46||fight){
  for(const [i,pitch,len] of riff){
   const key=pitch-(b<4||b>=40?12:0)
   play('lead',key,i,len,.147,-.08)
   play('lead',key,i+3,len,.043,.66)
   play('lead',key,i+6,len,.021,-.62)
  }
 }else{
  for(const j of [0,3,10])play('arp',chord[j%4]+12,j,4,.13,j===3?.48:-.48)
 }
}
