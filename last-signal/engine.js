// Software 3D rasterizer. Camera-space clipping, reciprocal depth and wet pavement.
function renderer(W,H){
const N=W*H, pixels=new Uint32Array(N), depth=new Float32Array(N), out=new Uint8ClampedArray(N*4)
let X,Y,Z,C,S,F,hz,far=115, fog=0x663565,lights=[],clock
const rgb=(r,g,b)=>(Math.min(255,r)<<16)|(Math.min(255,g)<<8)|Math.min(255,b)
function mix(a,b,t){
 const s=1-t
 return (((a>>16)*s+(b>>16)*t)<<16)|((((a>>8)&255)*s+((b>>8)&255)*t)<<8)|((a&255)*s+(b&255)*t)
}
function tint(a,t){return rgb((a>>16)*t,((a>>8)&255)*t,(a&255)*t)}
function start(cam,time,sky){
 X=cam.x;Y=cam.y;Z=cam.z;C=Math.cos(cam.a);S=Math.sin(cam.a);F=W*cam.f;hz=H*.415+cam.pitch*F;clock=time;fog=sky;lights=[]
 depth.fill(0)
 for(let y=0;y<H;y++){
  let col=mix(0x080820,fog,Math.min(1,Math.max(0,1+(y-hz)/H*2)))
  pixels.fill(col,y*W,(y+1)*W)
 }
}
function view(x,y,z){return [(x-X)*C-(z-Z)*S,y-Y,(x-X)*S+(z-Z)*C]}
function project(x,y,z){const [u,v,d]=view(x,y,z);return [W/2+F*u/d,hz-F*v/d,d]}
function lamp(x,y,z,r,color,power=.6){
 const [u,v,d]=project(x,y,z)
 if(d>.6&&d<far) lights.push([u,v,Math.min(W*.32,r*F/d),color,power,d])
}
const L=new Float32Array(H),R=new Float32Array(H),A=new Float32Array(H),B=new Float32Array(H)
function face(points,color,lit=false){
 let p=[],prev=points[points.length-1],min=H,max=0,dist=0
 for(let v of points){
  if((prev[2]<.12)!=(v[2]<.12)){
   let t=(.12-prev[2])/(v[2]-prev[2])
   p.push([prev[0]+t*(v[0]-prev[0]),prev[1]+t*(v[1]-prev[1]),.12])
  }
  if(v[2]>=.12)p.push(v)
  prev=v
 }
 if(p.length<3)return
 for(let i=0;i<p.length;i++){
  const [x,y,z]=p[i],u=W*.5+x*F/z,v=hz-y*F/z
  p[i]=[u,v,1/z];min=Math.min(min,v);max=Math.max(max,v);dist+=z
 }
 min=Math.max(0,Math.ceil(min));max=Math.min(H,Math.ceil(max))
 if(min>=max)return
 const f=Math.min(.97,dist/p.length/far)
 color=mix(color,fog,f*(lit?.45:.96))
 prev=p[p.length-1]
 L.fill(W+1,min,max);R.fill(-1,min,max)
 for(let v of p){
  let a=v,b=prev;prev=v
  if(a[1]>b[1])[a,b]=[b,a]
  let lo=Math.max(min,Math.ceil(a[1])),hi=Math.min(max,Math.ceil(b[1]))
  for(let y=lo;y<hi;y++){
   let t=(y-a[1])/(b[1]-a[1]),x=a[0]+t*(b[0]-a[0]),q=a[2]+t*(b[2]-a[2])
   if(x<L[y]){L[y]=x;A[y]=q}
   if(x>R[y]){R[y]=x;B[y]=q}
  }
 }
 for(let y=min;y<max;y++){
  const x0=Math.max(0,Math.ceil(L[y])),x1=Math.min(W,Math.ceil(R[y]))
  const dq=(B[y]-A[y])/(R[y]-L[y]||1)
  let q=A[y]+(x0-L[y])*dq,i=y*W+x0
  for(let x=x0;x<x1;x++,i++,q+=dq)if(depth[i]<q){pixels[i]=color;depth[i]=q}
 }
}
function box(x,y,z,w,h,d,col,a=0,lit=false){
 const dx=x-X,dz=z-Z,cz=dx*S+dz*C,cx=dx*C-dz*S,r=(w+d)*.54
 if(cz+r<.12||cz-r>far||Math.abs(cx)>r+(cz+r)*W*.5/F)return
 let c=Math.cos(a),s=Math.sin(a),ux=c*w*.5,uz=-s*w*.5,vx=s*d*.5,vz=c*d*.5
 const low=y-h*.5,high=y+h*.5
 const v=(i,j,k)=>view(x+i*ux+k*vx,j,z+i*uz+k*vz)
 let b=[v(-1,low,-1),v(1,low,-1),v(1,low,1),v(-1,low,1)]
 let t=[v(-1,high,-1),v(1,high,-1),v(1,high,1),v(-1,high,1)]
 let u=dx*c-dz*s,l=dx*s+dz*c
 function side(i,j,shade){face([b[i],b[j],t[j],t[i]],lit?col:tint(col,shade),lit)}
 if(l>d*.5)side(0,1,1)
 if(l< -d*.5)side(2,3,.84)
 if(u>w*.5)side(0,3,.64)
 if(u< -w*.5)side(1,2,.77)
 if(Y>high)face(t,lit?col:tint(col,1.42),lit)
 if(Y<low)face(b,lit?col:tint(col,.45),lit)
}
function line3(x,y,z,x2,y2,z2,color,width=1){
 const a=project(x,y,z),b=project(x2,y2,z2)
 if(a[2]<.1||b[2]<.1)return
 const n=Math.min(1500,Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))))
 for(let i=0;i<=n;i++){
  const t=i/(n||1),u=Math.round(a[0]+(b[0]-a[0])*t),v=Math.round(a[1]+(b[1]-a[1])*t),q=(1-t)/a[2]+t/b[2]
  if(u>=0&&u<W&&v>=0&&v<H&&depth[v*W+u]<q+.001)pixels[v*W+u]=color
 }
}
function orb(x,y,z,r,color){
 const [u,v,d]=project(x,y,z)
 if(d<.3||d>75)return
 const size=Math.max(1.7,F*r/d),q=1/(d-r*.65)
 for(let j=Math.max(0,Math.floor(v-size));j<=Math.min(H-1,v+size);j++){
  for(let i=Math.max(0,Math.floor(u-size));i<=Math.min(W-1,u+size);i++){
   const a=(i-u)/size,b=(j-v)/size,k=i+j*W
   if(a*a+b*b<=1&&depth[k]<q){
    depth[k]=q
    pixels[k]=mix(color,0xffffff,Math.max(0,.92-1.6*((a+.25)**2+(b+.25)**2)))
   }
  }
 }
}
// Weapon pass in eye coordinates. The sight centre is y=0, barrel below it.
function weapon(g){
 const p=g.p,t=g.t,a=g.ads,hip=1-a,pistol=g.quiet
 const kick=Math.max(0,p.flash/.076)**2,load=sin(Math.PI*clamp(g.reload/1.45,0,1))
 const sway=hip*(p.walk?.009:.0018)
 const x0=hip*(pistol?.135:.173)+sin(t*6)*sway+.09*load
 const y0=hip*(pistol?-.113:-.094)+cos(t*12)*sway-.17*load-(p.grounded?0:.016*hip)
 const z0=-kick*.042-.04*load
 const metal=0x23263d,black=0x0b1020,edge=0x48536d,accent=g.pierce?pink:pistol?gold:ice
 const bore=pistol?-.046:-.102
 const b=(x,y,z,w,h,d,c,lit=false,ang=0)=>box(x0+x,y0+y+(z-.32)*(.05*kick-.14*load),z0+z,w,h,d,c,ang,lit)
 if(![1,2].includes(g.weapon)){
  const swing=sin(Math.PI*clamp(g.swing/.35,0,1))
  const part=(x,y,z,w,h,d,col,lit=false,a=0)=>box(x,y,z,w,h,d,col,a,lit)
  for(const side of [-1,1]){
   const punch=g.weapon===0&&side===g.hand?swing:0
   const x=side*(.16-.11*punch),y=-.103+.07*punch+.003*sin(t*5+side),z=.41+.28*punch
   part(x,y-.092,z-.04,.104,.125,.23,metal,false,side*.18)
   part(x,y-.055,z-.047,.113,.044,.104,0xb84124)
   part(x,y-.04,z-.052,.116,.008,.109,ice,true)
   part(x,y,z,.114,.11,.105,black)
   for(let j=0;j<4;j++)part(x+(j-1.5)*.025,y+.034,z-.045,.021,.051,.041,edge)
   part(x,y-.009,z-.057,.087,.032,.012,metal)
   for(let k=-1;k<=1;k++)part(x+.023*k,y-.005,z-.065,.012,.006,.007,ice,true)
   part(x-side*.05,y+.006,z-.03,.036,.067,.053,metal)
  }
  if(g.weapon===0)return
  const x=.163-.12*swing,y=-.077+.08*swing
  if(g.weapon>=6){
   const color=[0xff65eb,0x65ffe3,0x659aff][g.weapon-6]
   part(x,y-.05,.56,.14,.12,.38,black)
   for(let j=0;j<g.weapon-4;j++){
    const a=j*TAU/(g.weapon-4)+t*1.7
    part(x+.071*sin(a),y+.061*cos(a),.63,.036,.035,.28,edge)
    part(x+.071*sin(a),y+.061*cos(a),.51,.039,.037,.025,color,true)
   }
   orb(x,y,.51,g.charge?.018:.043,color)
  }else if(g.weapon===4){
   part(x,y,.435,.096,.126,.104,0x495747,false,.3)
   for(let j=-1;j<2;j++)part(x,y+j*.033,.435,.1,.012,.11,j?black:gold,true,.3)
   part(x,y+.075,.435,.045,.032,.05,metal)
   part(x+.018,y+.09,.44,.079,.012,.04,edge)
   orb(x-.02,y+.049,.37,.006,red)
  }else if(g.weapon===5){
   for(let j=0;j<11;j++){
    const h=j*.024
    part(x-h*.19,y+h*(1-swing),.47+h*(.32+swing),.045,.028,.05,j%3===0?ice:metal,j%3===0)
   }
  }else{
   part(.134,-.143,.54,.156,.132,.52,black)
   part(.12,-.091,.68,.1,.1,.39,metal)
   for(let i=0;i<8;i++)part(.12,-.086,.57+i*.04,.113,.112,.018,i%2?edge:0xff6934,true)
   for(let i=0;i<6;i++)part(.086+i*.018,-.073,.32,.014,.009,.038,g.heat*6>i?red:ice,true)
   part(.12,-.087,.89,.124,.12,.068,black)
   orb(.11,-.026,.93,.015,gold)
  }
  return
 }
 // Armoured gloves and cuffs
 b(.012,bore-.142,.355,.108,.174,.14,0x15162b)
 b(.046,bore-.196,.291,.125,.076,.155,0xcc4934)
 b(.04,bore-.17,.282,.112,.014,.145,0xff9451,true)
 b(-.092,bore-.171,.49,.108,.117,.37,metal,false,.29)
 b(-.088,bore-.154,.53,.127,.097,.092,0xc84836,false,.29)
 b(-.08,bore-.13,.568,.125,.024,.038,0xff8750,true,.29)
 const hand=pistol?.46:.675
 b(-.048,bore-.082,hand,.105,.115,.15,black)
 for(let j=0;j<4;j++){
  b(-.059,bore-.044,hand+.034*j-.055,.056,.06,.029,0x42435a)
  b(-.078,bore-.038,hand+.034*j-.055,.023,.042,.022,0x1d2036)
 }
 if(pistol){
  b(0,-.071,.47,.082,.084,.269,black)
  b(0,-.051,.479,.077,.055,.274,edge)
  b(0,-.046,.70,.046,.046,.18,black)
  b(0,-.046,.775,.048,.048,.01,accent,true)
  b(0,-.05,.337,.067,.041,.016,metal)
  b(0,-.05,.327,.036,.006,.003,accent,true)
  for(const s of [-1,1]){
   b(.021*s,-.013,.355,.024,.016,.031,black)
   b(.018*s,-.01,.338,.005,.005,.004,white,true)
   for(let j=0;j<5;j++)b(s*.039,-.049,.366+j*.015,.004,.046,.007,metal)
  }
  b(0,-.012,.602,.01,.024,.013,black)
  b(0,-.004,.594,.005,.008,.003,accent,true)
 }else{
  b(0,bore,.555,.108,.111,.52,black)
  b(0,bore,.865,.047,.046,.22,edge)
  b(0,bore,.95,.064,.061,.092,black)
  b(0,bore,.948,.065,.063,.017,accent,true)
  b(0,bore-.025,.318,.1,.111,.138,metal)
  b(0,bore-.027,.246,.086,.084,.011,black)
  b(0,bore-.001,.239,.064,.007,.004,accent,true)
  for(let i=0;i<7;i++)b((i-3)*.008,bore-.022,.239,.005,.017,.004,i<Math.ceil(g.ammo/4)?accent:edge,true)
  for(const s of [-1,1]){
   b(s*.052,bore,.54,.022,.091,.47,0x39435c)
   b(s*.063,bore+.017,.481,.005,.009,.31,accent,true)
   b(s*.055,bore+.029,.385,.026,.025,.13,0xe35a32)
   for(let j=0;j<7;j++)b(s*.061,bore,.57+j*.032,.014,.106,.017,metal)
  }
  for(let i=0;i<9;i++)b(0,-.046,.54+i*.029,.085,.009,.014,edge)
  // Open reflex sight. No glass over the target.
  b(0,-.048,.439,.144,.019,.106,black)
  b(0,-.036,.442,.119,.012,.075,edge)
  for(const s of [-1,1]){
   b(s*.056,.001,.45,.012,.086,.05,metal)
   b(s*.056,.004,.423,.011,.078,.004,black)
   b(s*.052,-.015,.42,.004,.017,.003,accent,true)
   b(s*.067,-.017,.443,.014,.027,.02,edge)
  }
  b(0,.044,.45,.122,.012,.05,metal)
  b(0,.044,.421,.122,.009,.007,black)
  b(0,.049,.43,.075,.002,.006,edge)
  b(0,-.036,.397,.044,.003,.004,accent,true)
  if(a>.9){
   orb(0,0,.46,.0038,0x510822)
   orb(0,0,.444,.0023,0xff2414)
  }
 }
 if(kick>.05&&!pistol){
  const z=1.04
  orb(x0,y0+bore+kick*.035,z,.04*kick,0xffda73)
 }
}
function finish(game){
 for(const [u,v,r,col,p,d] of lights){
  if(u<0||u>=W||v<0||v>=H||depth[(v|0)*W+(u|0)]>1/Math.max(.1,d-.65))continue
  for(let y=Math.max(0,v-r|0);y<Math.min(H,v+r);y++){
   let dy=(y-v)/r
   for(let x=Math.max(0,u-r|0);x<Math.min(W,u+r);x++){
    let dx=(x-u)/r,t=1-dx*dx-dy*dy
    if(t>0){
     let i=y*W+x,a=pixels[i],k=t*t*t*p
     pixels[i]=rgb((a>>16)+(col>>16)*k,(a>>8&255)+(col>>8&255)*k,(a&255)+(col&255)*k)
    }
   }
  }
 }
 // Mirror the light field about the foot of the nearest facade on each ray.
 for(let x=0;x<W;x++){
  let base=hz|0
  for(let y=H-1;y>=0&&y>hz;y--)if(depth[y*W+x]>(y-hz)/(F*Y)){base=y;break}
  for(let y=Math.max(0,Math.ceil(hz));y<H;y++){
   let i=y*W+x,q=(y-hz)/(F*Y)
   if(depth[i]>q)continue
   let d=1/q,lat=(x-W/2)*d/F,wx=X+S*d+C*lat,wz=Z+C*d-S*lat
   let gravel=((Math.imul(i,23173)^Math.imul(y,75839))&255)/255
   let road=Math.abs(wx),stripe=Math.abs(road-4.7)<.085||road<.055&&Math.abs(wz%6)<3
   let a=stripe?0xbc8567:road>5?0x302941:0x17172c
   if(road>5&&(Math.abs(wx%2)<.04||Math.abs(wz%2)<.04))a=0x100f22
   if(Math.abs(road-5)<.055)a=0x42c8cf
   let sy=Math.max(0,Math.min(H-1,Math.floor(2*base-y+gravel*7))),sx=Math.min(W-1,Math.max(0,x+Math.floor(gravel*5-2)))
   let b=pixels[sy*W+sx],k=.13+.33*gravel
   pixels[i]=mix(mix(a,b,k),fog,Math.min(1,d/100))
  }
 }
 if(game){
  const saved=[X,Y,Z,C,S,F,hz]
  depth.fill(0);X=Y=Z=S=0;C=1;F=.69*W;hz=H/2
  weapon(game)
  ;[X,Y,Z,C,S,F,hz]=saved
 }
 for(let i=0;i<N;i++){
  const c=pixels[i];out[4*i]=c>>16;out[4*i+1]=c>>8&255;out[4*i+2]=c&255;out[4*i+3]=255
 }
 return out
}
return {orb,start,box,lamp,line3,finish,project,depth,W,H}
}

const TAU=Math.PI*2, sin=Math.sin,cos=Math.cos, clamp=(a,b,c)=>Math.min(c,Math.max(b,a))
function rng(n){return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296)}
const ice=0x40faff,pink=0xff268d,gold=0xffc346,red=0xff3649,white=0xeaffff
const hues=[pink,ice,gold,0x68ff9e,0xab7aff]
const districts=['KÖDPIAC','ÜVEGKERT','ROZSDATELEP','ARCHÍVUM','ÉGI KIKÖTŐ']
const glyphs={A:'010101111101101',B:'110101110101110',C:'111100100100111',D:'110101101101110',E:'111100110100111',F:'111100110100100',G:'111100101101111',H:'101101111101101',I:'111010010010111',J:'001001001101111',K:'101101110101101',L:'100100100100111',M:'101111111101101',N:'101111111111101',O:'111101101101111',P:'111101111100100',Q:'111101101111001',R:'110101110101101',S:'111100111001111',T:'111010010010010',U:'101101101101111',V:'101101101101010',W:'101101111111101',X:'101101010101101',Y:'101101010010010',Z:'111001010100111','7':'111001010010010','0':'111101101101111'}
function city(){
 let rnd=rng(411),groups=[],walls=[],cur
 function group(x,z){cur={x,z,boxes:[],lights:[],lines:[]};groups.push(cur)}
 function b(...args){cur.boxes.push(args)}
 function l(...args){cur.lights.push(args)}
 function wall(x,z,w,d,h,col){walls.push({x,z,w,d,h});b(x,h/2,z,w,h,d,col)}
 function sign(x,y,z,word,s,col){
  b(x,y,z,(word.length*4+1)*s,7*s,.24,0x100c27)
  b(x,y-3.6*s,z,(word.length*4+1)*s,.065,.25,col,0,true)
  for(let j=0;j<word.length;j++){
   const data=glyphs[word[j]]
   for(let i=0;i<15;i++)if(data[i]==='1')b(x+(j*4+i%3-word.length*2+1.5)*s,y+(2-(i/3|0))*s,z-.15,s*.91,s*.91,.08,col,0,true)
  }
  l(x,y,z-.3,s*12,col,.48)
 }
 for(let i=-2;i<33;i++){
  const z=i*12, sector=clamp(Math.floor(z/72),0,4)
  for(const s of [-1,1]){
   const x=s*(10+rnd()*3),h=10+rnd()*24,accent=hues[(sector+(s===1?1:0))%5]
   // Three cross streets connect both outer districts with the original avenue.
   if(i>=0&&i<30&&i%2===1){
    group(s*14,z)
    b(s*15,9,z,13,2.4,6,0x211c39)
    for(let k=-2;k<=2;k++)b(s*15,7.77,z+k,12,.07,.09,accent,0,true)
    l(s*13,7.5,z,4,accent)
    continue
   }
   group(x,z)
   const base=[0x201935,0x161b34,0x261731,0x111831][i+2&3]
   wall(x+s*4,z,8,11.8,h,base)
   b(x-s*.25,2.1,z,.45,4.2,11.9,0x101329)
   for(let j=0;j<5;j++){
    const zz=z+j*2.2-4.4
    b(x-s*.53,2,zz,.12,3,1.92,j%3===0?0x285065:0x492649)
    b(x-s*.6,2.85,zz,.12,.08,1.92,accent,0,true)
    for(let k=0;k<4;k++)b(x-s*.61,.65+k*.28,zz,.1,.06,2,0x12162b)
   }
   b(x-s*1.1,4.22,z,2.3,.32,11.8,0x13182d)
   b(x-s*2.28,4.2,z,.06,.12,11.8,accent,0,true)
   l(x-s*2.35,4.2,z,4,accent,.54)
   for(let k=5;k<h-1;k+=2.3){
    b(x-s*.06,k,z,.24,.14,11.9,0x50516a)
    for(let j=-4;j<=4;j+=2){
     const c=rnd()>.72?(rnd()>.5?0xffbe7b:0x4abbd8):0x303252
     b(x-s*.08,k+1,z+j,.19,1.25,1.42,c)
    }
   }
   b(x-s*.22,h*.51,z+5.4,.48,h,.35,0x38344c)
   b(x-s*.5,h*.51,z+5.4,.08,h,.09,accent,0,true)
   if(i%2===(s===1?0:1)||i===0){
    sign(x-s*2.4,6.1,z+3,['NOVA','KAI','ECHO','RAMEN','ION','VOID','ZEN','NEON'][(i+8+(s===1?2:0))%8],.31,accent)
   }else{
    b(x-s*.8,8.5,z,1.8,7,1.65,0x120e29)
    for(let j=0;j<5;j++)b(x-s*1.75,6+j*1.3,z,.18,.89,1.2,accent,0,true)
   }
   // Service deck and high-rise silhouettes
   const high=35+rnd()*46
   b(s*40,high/2,z,11,high,10,0x171731)
   b(s*34.4,high*.5,z,.2,high,.32,accent,0,true)
   if(i%2===0){
    b(s*6.2,3.8,z+4,.14,7.6,.14,0x302937)
    b(s*5,7.6,z+4,2.6,.15,.22,0x464263)
    b(s*4.3,7.49,z+4,1.25,.09,.24,white,0,true)
    l(s*4.3,7.4,z+4,2,ice,.7)
   }
  }
  group(0,z)
  if(i%3===1){
   for(let k=0;k<4;k++)for(let j=0;j<12;j++){
    const y=n=>9+k*.31-2.2*sin(n*Math.PI/12)
    cur.lines.push([-12+j*2,y(j),z+k*.5,-10+j*2,y(j+1),z+k*.5,0x090d1e])
   }
   sign(0,8.8,z+2,['DISTRICT','NIGHT','KAI','ORBIT','EDEN'][sector],.36,hues[sector])
  }
  if(i%3===2){
   b(0,12,z,26,3,5,0x1b1933)
   for(let j=-10;j<=10;j+=2)b(j,12,z-2.55,1.6,1.4,.15,0x48839c)
   b(0,10.45,z-2.55,25,.13,.15,pink,0,true)
  }
 }
 for(let d=0;d<5;d++){
  const a=d*72
  for(let [x,z,w,h] of [[-4,14,3,1.4],[2,21,3.7,1.1],[6,33,2,2.5],[-2,39,4,1.35],[-6,51,2,2.4],[3,56,4,1.5],[0,63,2.8,1.1]]){
   group(x,z+a)
   wall(x,z+a,w,1.7,h,0x34304a)
   for(const s of [-1,1]){
    b(x+s*(w/2-.14),h*.5,z+a,.19,h+.06,1.82,0x111729)
    b(x,h*.75,z+a+s*.87,w-.65,.085,.035,gold,0,true)
   }
   b(x,h+.04,z+a,w,.08,1.75,0x54516b)
   for(let j=0;j<5;j++)b(x-.5+j*.23,h*.4,z+a-.87,.13,.32,.045,0x16182b)
  }
  // District landmarks. Keep a wide route along the centerline.
  for(let side of [-1,1])for(let n=0;n<4;n++){
   const x=side*8.15,z=a+9+n*16
   group(x,z)
   if(d===0){
    wall(x,z,2.4,4,1.12,0x542a48)
    b(x,2.75,z,3.8,.22,4.6,0xb62353)
    for(let i=-2;i<=2;i++){
     b(x-side*1.89,2.49,z+i*.88,.12,.48,.8,i%2?0xf93d5c:0xffdd9b)
     b(x-side*1.65,2.08,z+i*.88,.29,.45,.29,gold,0,true)
     b(x-side*.8,1.24,z+i*.66,.5,.28,.51,i%2?0x5ca78a:0xeb7245)
    }
    for(let s of [-1,1])b(x,1.7,z+s*1.9,.12,2.3,.12,0x303047)
    l(x-side*1.95,2,z,2.5,gold)
   }else if(d===1){
    wall(x,z,2.1,2.1,.78,0x19434f)
    b(x,2,z,.33,3,.33,0x202236)
    for(let k=0;k<32;k++){
     const j=rnd()*6.28,rad=rnd()*2.5
     b(x+cos(j)*rad,4.6-rad*.42+rnd(),z+sin(j)*rad,1.23,.7,.98,[0x008878,0x39e7a5,0xaafaaf,0x0e665e][k%4],j)
    }
    l(x,3.2,z,4,0x52ffa3)
   }else if(d===2){
    wall(x,z,3,5,4,0x873936)
    for(let j=0;j<11;j++)b(x-side*1.57,2,z-2.4+j*.48,.18,4,.14,0xbf603f)
    for(let j=0;j<3;j++)b(x,6+j*.67,z,1.2,.51,16,0x804353)
    b(x,3.8,z-2.56,2.7,.1,.2,gold,0,true)
   }else if(d===3){
    wall(x,z,2,4,9,0x17142e)
    for(let j=0;j<25;j++)b(x-side*1.04,.4+j*.34,z,.15,.06,3.8,j%4?0x514b93:ice,0,true)
    l(x-side*1.3,3,z,3,ice)
   }else{
    wall(x,z,2.5,2.5,1.8,0x373453)
    b(x,5,z,.45,10,.45,0x19152d)
    b(x,10,z,1,1,1,red,0,true)
    l(x,10,z,3,red)
   }
  }
  for(const s of [-1,1]){
   const accent=hues[(d+(s>0?1:3))%5]
   for(let j=0;j<6;j++){
    const x=s*34,z=a+6+j*12
    group(x,z)
    const h=14+rnd()*17
    wall(x,z,3.8,12,h,0x1e1b36)
    for(let k=1;k<h;k+=3){
     b(s*32,k,z,.2,.09,11.7,k===4?accent:0x544574,0,true)
     for(let q=-4;q<=4;q+=2)b(s*32,k+1.3,z+q,.22,1.55,1.55,rnd()<.42?0x956781:0x384869)
    }
    b(s*31.7,3.3,z,.7,.25,12,0x34304a)
    l(s*31.4,3.1,z,2.4,accent,.18)
   }
   for(const z of [a-2,a+70]){
    group(s*21,z);wall(s*21,z,24,1,7,0x211931)
    b(s*21,4,z,24,.12,1.2,accent,0,true)
   }
   for(let k=0;k<2;k++){
    const z=a+24+24*k,x=s*(25+((d+k)%3-1)*1.5)
    group(x,z)
    if((s===1)!==!!k){
     wall(x,z,4,7,4.6,0x333047)
     b(x,4.6,z,5,.3,8,accent,0,true)
     sign(x,3,z-3.68,s>0?'LAB':'BAR',.24,accent)
     for(let j=-2;j<3;j++)b(x-s*2.08,1.8,z+j,.16,2,.48,accent,0,true)
    }else{
     // Low stepped overlook. Jump from tier to tier.
     for(let i=0;i<3;i++){
      wall(x,z-3+3*i,4,3,1.1*(i+1),0x433451)
      b(x,1.1*(i+1)-.12,z-3+3*i,4.06,.12,3.06,accent,0,true)
     }
    }
    l(x,4.9,z,4,accent)
   }
   for(let j=0;j<3;j++){
    const z=a+12+24*j
    group(s*22,z)
    for(let k=0;k<8;k++)b(s*(12+k*2.5),.016,z,1.2,.024,.18,accent,0,true)
    for(let k of [-1,1]){
     wall(s*21,z+k*3,2.8,1,1.23,0x3a3455)
     b(s*21,1.2,z+k*3,2.86,.09,1.04,accent,0,true)
    }
   }
  }
  group(0,a+70)
  for(let s of [-1,1]){
   wall(s*8,a+70,2,2,8,0x232136)
   b(s*6.92,4,a+70,.12,8,2,red,0,true)
  }
  b(0,8,a+70,19,1,2,0x303849)
  sign(0,8,a+68.8,'GATE',.24,white)
 }
 return {groups,walls}
}
function human(r,o,t,hero=false){
 const a=o.a,s=sin(a),c=cos(a),stride=o.grounded===false?.19:o.walk?sin(t*11)*.32:0
 const y=o.low?-.38:0,q=o.scale||1,skin=[0xd59b7b,0xa46e61,0xe7b794,0x77524d][(o.id||0)%4],armStep=o.walk?sin(t*11+Math.PI)*.11:0,coat=o.coat|| (o.uniform?0x232c42:o.vendor?0x805424:o.civil?(o.x<0?0x546184:0x5d4166):hero?0x252339:o.npc?0x2d6877:0x471f38),neon=o.uniform?o.uniform:o.vendor?0x7dff5e:o.civil?0xa9a2c2:hero?ice:o.npc?gold:red
 const b=(x,h,z,w,v,d,col,lit=false,ang=0)=>r.box(o.x+(x*c+z*s)*q,(h+y)*q+(o.y||0),o.z+(-x*s+z*c)*q,w*q,v*q,d*q,col,a+ang,lit)
 const orb=(x,h,z,rad,col)=>r.orb(o.x+(x*c+z*s)*q,(h+y)*q+(o.y||0),o.z+(-x*s+z*c)*q,rad*q,col)
 for(const i of [-1,1]){
  if(o.injury&&o[i<0?'legL':'legR'])continue
  b(i*.146,.37-y*.5,i*stride,.225,.70+y,.27,0x101325)
  b(i*.146,.57-y*.5,i*stride,.25,.14,.29,coat)
  orb(i*.146,.49,i*stride,.115,skin)
  b(i*.146,.14-y,i*stride+.04,.25,.25,.39,0x20243a)
  b(i*.146,.045-y,i*stride+.14,.29,.12,.43,0x111526)
  b(i*.146,.43-y*.5,i*stride,.235,.08,.28,0x464864)
 }
 b(0,.91,0,.54,.42,.4,coat)
 b(0,1.24,0,.61,.58,.4,coat)
 b(0,1.02,0,.63,.11,.44,0x0d1020)
 b(0,1.49,0,.2,.22,.21,skin)
 b(0,1.68,0,.39,.42,.39,0x17182a)
 b(0,1.24,.214,.42,.12,.045,0x121628)
 b(0,1.13,.242,.48,.045,.04,neon,true)
 for(const side of [-1,1]){b(side*.29,1.43,.04,.16,.17,.18,0x77718a);orb(side*.29,1.42,.04,.09,skin)}
 b(0,1.78,-.03,.44,.28,.44,hero?0x43304a:0x28223a)
 b(0,1.68,.207,.4,.092,.04,neon,true)
 b(0,1.46,0,.69,.19,.52,hero?0xff7034:coat)
 for(const i of [-1,1]){
  if(o.injury&&o[i<0?'armL':'armR'])continue
  if(o.raised){b(i*.42,1.55,0,.18,.49,.21,coat);orb(i*.44,1.88,0,.09,skin);b(i*.44,1.88,0,.15,.25,.16,neon,true);continue}
  if(o.wave&&i===1){const salute=sin(t*13)*.2;b(i*.37,1.48+salute*.18,.06,.21,.4,.32,coat);orb(i*.39,1.76+salute,.07,.095,skin);b(i*.39,1.76+salute,.07,.2,.24,.25,neon,true);continue}
  const swing=armStep*(i<0?-1:1)
  b(i*.37,1.31+swing,.06,.23,.34,.31,coat)
  orb(i*.37,1.14+swing,.07,.105,skin)
  b(i*.37,1.13+swing,.07,.20,.21,.27,hero?0xff8a35:0x55516a)
  orb(i*.37,1.01+swing,.12,.078,skin)
  b(i*.37,1.28+swing,-.109,.19,.045,.02,neon,true)
  for(let f=0;f<3;f++)b(i*.37+(f-1)*.045,.96+swing,.205,.035,.075,.05,skin)
 }
 if(hero){
  b(0,1.2,-.25,.48,.54,.17,0x101426)
  b(0,1.19,-.344,.36,.38,.03,0x263552)
  for(let j=-1;j<2;j++)b(j*.082,1.21,-.37,.043,.19-.045*Math.abs(j),.02,ice,true)
  for(let k=0;k<3;k++){
   b(.31,1.13+k*.065,-.216,.1,.028,.05,0xc0ad9d)
   b(-.08+k*.08,1.84,-.26,.04,.034,.02,0xff8844)
   b(.04,.81+k*.064,-.237,.22,.025,.04,0x646079)
  }
  for(const i of [-1,1]){
   b(i*.216,1.695,0,.07,.19,.23,0x0a1220)
   b(i*.205,1.67,-.116,.056,.073,.05,0x77bcc4)
   b(i*.26,.95,-.23,.16,.17,.13,0x121123)
   b(i*.36,1.395,-.17,.145,.028,.042,0xffce73)
   b(i*.14,.25-y,i*stride-.142,.17,.032,.02,0xf07742)
  }
  b(.19,1.87,-.13,.027,.29,.035,0x38354f)
  b(.19,2.02,-.13,.027,.036,.035,red,true)
  b(0,1.72,-.26,.31,.045,.025,ice,true)
  b(-.25,1.06,-.34,.105,.76,.045,0xff5929)
  b(-.25,.55,-.4,.105,.29,.045,gold)
  for(let i of [-1,1])b(i*.23,.78,-.15,.22,.59,.22,coat)
 }
 if(o.npc){for(let i of [-1,1])if(!o.raised&&!(o.injury&&o[i<0?'armL':'armR']))b(i*.38,1.02,0,.175,.44,.23,coat);return}
 b(.36,1.25,.39,.17,.19,.56,0x27273a)
 b(-.09,1.24,.39,.55,.18,.2,0x191c30,false,-.49)
 if(o.quiet){
  b(.35,1.41,.58,.135,.17,.37,0x263552)
  b(.35,1.42,.84,.09,.09,.21,gold,true)
 }else{
 b(.35,1.41,.57,.17,.21,.89,0x0c1020)
 b(.35,1.54,.48,.11,.08,.35,0x45495b)
 b(.35,1.43,.93,.18,.066,.32,neon,true)
 }
 if(o.flash>0&&!o.quiet){b(.35,1.43,1.16,.22,.22,.38,white,true);r.lamp(o.x+.35*c+1.3*s,1.43+y+(o.y||0),o.z-.35*s+1.3*c,1.7,gold,1)}
}

const dist=(a,b)=>a.level!=null&&b.level!=null&&a.level!==b.level?Infinity:Math.hypot(a.x-b.x,a.z-b.z)
const missions=[
 ['Nara','piaci futár','A Helix kitörölte a húgom, Lili emlékeit. Már engem sem ismer fel. A másolatokat egy konvoj viszi. Derítsd ki a terminálokból, merre tart!','A második terminál kulcsát adhatod át.','Azonosítsd a szállítmányt','Törd fel a vámkaput'],
 ['Ivo','kertész','A kert alatt hűtik a lopott emlékeket. Nyisd ki a csapot, aztán védd a szivattyút!','Lassítsd a felmentő osztagot.','Nyisd ki a hűtőkört','Védd a szivattyút'],
 ['Roza','szökött technikus','Két robbanótöltet kell az acélajtóhoz. Ha mindkettő éles, fuss a kijárathoz!','Adj EMP-támogatást.','Élesítsd az első töltetet','Élesítsd a második töltetet'],
 ['Sil','archivista','Megtaláltam Lili és a többi áldozat emlékeit. Mentsd át a fájlokat a hordozódra!','Kapcsold ki a járőrök érzékelőit.','Keresd ki a foglyokat','Tartsd a kapcsolatot'],
 ['Ada','diszpécser','A Kikötő Őre blokkolja az adást. Kapcsold le a pajzsot, aztán állítsd meg!','Gyengítsd meg az Őr páncélját.','Kapcsold le a pajzsgenerátort','Győzd le a Kikötő Őrét']
]
function createGame(seed=7){
 const rnd=rng(seed),map=city(),p={x:0,z:0,a:0,hp:100,flash:0,walk:false,low:false}
 const g={p,map,fps:true,ads:0,raise:0,t:0,stage:0,actors:[],shots:[],sparks:[],paint:[],kills:0,deaths:0,upgrades:[0,0,0],allies:[],people:missions.map(()=>({trust:0,log:[],events:[],order:"stay",alarm:false,diverted:false})),history:[],phase:0,mode:'play',aim:false,pitch:0,msg:'',msgTime:0,noise:()=>{},shake:0,hit:0,red:0,elapsed:0}
 let walls=map.walls
 g.swapWalls=next=>{walls=next}
 g.evidence=[]
 g.credits=60
 g.vendors=missions.map((_,i)=>({name:['Bori','Ákos','Kira','Márk','Noémi'][i],price:40,history:[]}))
 // District relationships and persistent consequences. The model may only choose a tactic.
 g.factions=['Ellenállás','Piac','Városőrség','Varrat','Helix']
 g.rep=[0,0,0,0,0]
 g.journal=[]
 g.flags={}
 g.supply=()=>2+g.upgrades[1]+(g.rep[0]>=2?1:0)
 g.record=(key,line,delta=[0,0,0,0,0])=>{
  const id=g.stage+'-'+key
  if(g.flags[id])return false
  g.flags[id]=true
  g.rep=g.rep.map((n,i)=>clamp(n+delta[i],-5,5))
  g.journal.push(districts[g.stage]+' · '+line)
  g.journal=g.journal.slice(-14)
  if(g.rep[1]>0)g.shop.price=Math.min(g.shop.price,Math.max(20,40-5*g.rep[1]))
  return true
 }
 function local(x,z,team,name,uniform){
  return {x,z:g.stage*72+z,a:0,npc:true,hp:100,team,name,uniform,walk:false}
 }
 function setupStreet(){
  const side=g.stage%2?-1:1
  const rider=local(side*6,7,0,['Dani','Éva','Leó','Mira','Ben'][g.stage],0x25ffcf)
  const thief=local(side*17,12,3,'Varrat',0xff46b6)
  const cop=local(-side*24,12,2,'Járőr',0x448cff)
  const done=!!g.flags[g.stage+'-parcel']
  g.incident={side,rider,thief,cop,state:done?'done':'delivery',timer:0,plan:'',source:'',line:'',notice:0}
  g.locals=[rider,thief,cop]
  if(done){rider.x=side*28;thief.x=side*30}
  if(g.rep[1]>0)g.shop.price=Math.min(g.shop.price,Math.max(20,40-5*g.rep[1]))
 }
 function walk(o,x,z,dt,speed){
  const d=Math.hypot(x-o.x,z-o.z)
  o.walk=d>.09
  if(!o.walk)return true
  o.a=Math.atan2(x-o.x,z-o.z)
  const step=Math.min(d,speed*dt)
  g.move(o,sin(o.a)*step,cos(o.a)*step)
  return false
 }
 function news(msg){
  g.incident.line=msg;g.incident.notice=5
 }
 function finishStreet(outcome){
  const e=g.incident
  if(e.state==='done')return
  const result={
   aid:['A futárt fedezted. A piac kedvezményt ad.',[2,1,1,-2,-1],25],
   deal:['A Varrat megkapta a csomagot. Cserébe zavarják az őröket.',[-1,-1,-1,2,-1],45],
   patrol:['A járőr visszaszerezte a gyógyszert.',[0,0,1,-1,0],0],
   flee:['A futár kereket oldott a gyógyszerrel.',[0,0,0,0,0],0],
   lost:['A Varrat elvitte a gyógyszert.',[0,0,0,0,0],0]
  }[outcome]
  e.state='done';e.outcome=outcome
  if(g.record('parcel',result[0],result[1])){
   g.credits+=result[2]
   if(outcome==='deal')g.diversion=Math.max(g.diversion,12)
   if(outcome==='aid')g.person.trust=Math.min(3,g.person.trust+1)
   if(outcome==='deal')g.person.trust=Math.max(-3,g.person.trust-1)
   news(result[0]+(result[2]?' +'+result[2]+' kr':''))
  }
 }
 g.canIntervene=()=>g.incident.state==='blocked'&&dist(p,g.incident.rider)<4.5&&clear(p,g.incident.rider)
 g.tactic=(incident,plan,source='Qwen 4')=>{
  if(incident!==g.incident||incident.state!=='blocked'||incident.plan||!['patrol','flee','stall'].includes(plan))return false
  incident.plan=plan;incident.source=source
  news(incident.rider.name+' · '+({patrol:'Hívom a járőrt!',flee:'Keresek egy rést, aztán futok.',stall:'Megpróbálom szóval tartani.'})[plan])
  return true
 }
 function districtTick(dt){
  const e=g.incident,{rider:r,thief:b,cop:c,side:s}=e,z=g.stage*72+12
  e.notice-=dt
  for(const o of g.locals)o.walk=false
  if(e.state==='delivery'){
   if(r.z<z-.1)walk(r,s*6,z,dt,1.9)
   else walk(r,s*10,z,dt,1.9)
   walk(b,s*11.2,z+1.35,dt,1.5)
   if(dist(b,r)<2){
    e.state='blocked';r.a=Math.atan2(b.x-r.x,b.z-r.z);b.a=r.a+Math.PI
    news(r.name+' · A Varrat el akarja venni a gyógyszert!')
   }
  }else if(e.state==='blocked'){
   e.timer+=dt
   if(!e.plan&&e.timer>7)g.tactic(e,g.rep[2]>0?'patrol':g.rep[3]>0?'flee':'stall','Helyi')
   if(e.plan==='patrol'&&e.timer>7&&walk(c,r.x-1.6*s,z,dt,4.7))finishStreet('patrol')
   if(e.plan==='flee'&&e.timer>=14)finishStreet('flee')
   if(e.plan==='stall'&&e.timer>=26)finishStreet('lost')
   if(e.timer>30)finishStreet('lost')
  }else{
   walk(r,s*(e.outcome==='flee'||e.outcome==='lost'||e.outcome==='deal'?3:28),z,dt,3.8)
   walk(b,s*30,z,dt,4.3)
   if(Math.abs(c.z-z)>.15&&Math.abs(c.x+s*29)>1)walk(c,-s*29,c.z,dt,2.4)
   else if(Math.abs(c.x+s*29)>.1)walk(c,-s*29,z,dt,2.4)
   else walk(c,-s*29,z+11+10*sin(g.t*.14),dt,1.9)
  }
  // The officer can interrupt a nearby Helix attack if the player has earned trust.
  if(g.rep[2]>=1&&g.phase&&e.state==='done'&&!e.backup){
   const guard=g.actors.find(o=>!o.npc&&!o.boss&&o.hp>0&&o.alert&&dist(o,c)<18&&clear(c,o))
   if(guard){
    c.a=Math.atan2(guard.x-c.x,guard.z-c.z);launch(c,{x:guard.x,y:1.55,z:guard.z},32,0,c.uniform,true)
    e.backup=true;news('A városőrség fedez.')
   }
  }
 }
 // Checkpoint at district entry. Never restore executable objects or raw model output as HTML.
 g.save=()=>JSON.stringify({version:1,stage:g.stage,stock:{extra:Math.max(0,g.med-g.supply()),rounds:g.pierce,kit:g.items[2].used},people:g.people.map(a=>({...a,log:a.log.slice(-8)})),vendors:g.vendors.map(a=>({...a,history:a.history.slice(-6)})),rep:g.rep,journal:g.journal,flags:g.flags,credits:g.credits,allies:g.allies,evidence:g.evidence,upgrades:g.upgrades,kills:g.kills,deaths:g.deaths,elapsed:g.elapsed})
 g.restore=raw=>{
  try{
   const v=JSON.parse(raw),num=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max
   const list=(a,n)=>Array.isArray(a)&&a.length===n
   const history=a=>Array.isArray(a)&&a.every(m=>typeof m.content==='string'&&['user','assistant'].includes(m.role))
   if(v.version!==1||!num(v.stage,4)||!list(v.people,5)||!list(v.vendors,5)||!list(v.rep,5)||!list(v.upgrades,3)||
    !v.rep.every(n=>num(n+5,10))||!v.upgrades.every(n=>num(n,4))||!num(v.credits,1e7)||!num(v.kills,1e7)||!num(v.deaths,1e7)||!Number.isFinite(v.elapsed)||
    !Array.isArray(v.journal)||!v.journal.every(l=>typeof l==='string')||!v.flags||typeof v.flags!=='object'||
    ![v.allies,v.evidence].every(a=>Array.isArray(a)&&a.every(n=>num(n,4)))||
    !v.people.every(a=>num(a.trust+3,6)&&['stay','follow'].includes(a.order)&&Array.isArray(a.events)&&history(a.log))||
    !v.vendors.every(a=>num(a.price,40)&&a.price>=20&&history(a.history)))return false
   for(const k of ['people','rep','journal','flags','credits','allies','evidence','upgrades','kills','deaths','elapsed'])g[k]=v[k]
   g.vendors.forEach((vnd,i)=>{vnd.price=v.vendors[i].price;vnd.history=v.vendors[i].history})
   g.load(v.stage)
   if(num(v.stock?.extra,1000)&&num(v.stock?.rounds,12)){
    g.med+=v.stock.extra;g.pierce=v.stock.rounds;g.items[2].used=v.stock.kit===true
   }
   return true
  }catch{return false}
 }

 g.atShop=()=>dist(p,g.vendor)<2.5
 g.trade=kind=>{
  if(g.mode!=='shop'||!g.atShop())return false
  const cost=g.shop.price
  if(g.credits<cost||!['kit','ammo'].includes(kind))return false
  if(kind==='kit')g.med++
  else if(g.pierce<=0)g.pierce=12
  else return false
  g.credits-=cost;g.record('buyer','Vásároltál a helyi piacon.',[0,1,0,0,0]);g.noise('link');return true
 }
 function scare(x,z,r){
  if(g.town)for(const c of g.town.folk)if(!c.dead&&c.level===p.level&&dist(c,{x,z})<r&&clear({x,z},c))g.frighten(c,{x,z})
  for(const c of g.crowd)if(Math.hypot(c.x-x,c.z-z)<r){
   c.panic=5;c.direction=c.z>z?1:-1
  }
 }
 function street(dt){
  for(const c of g.crowd){
   c.panic=Math.max(0,c.panic-dt)
   const end=c.direction>0?c.max:c.min
   if(Math.abs(c.z-end)<.05){
    if(c.panic){c.low=true;c.walk=false;continue}
    c.direction*=-1
   }
   c.low=false;c.walk=true;c.a=c.direction>0?0:Math.PI
   c.z=clamp(c.z+dt*c.direction*(c.panic?5:1.28),c.min,c.max)
  }
 }

 g.intel=[
  'Lili felvétele · „Nara, a Helix orvosa azt mondta, csak egy vizsgálat.”',
  'Kórlap · A Helix 214 ember emlékeit törölte a másolás után.',
  'Fuvarlevél · A konvoj a Helix titkos archívumába tartott.',
  'Kulcslista · A másolatokat az eredeti tulajdonoshoz lehet kötni.',
  'Hangfelvétel · A Helix igazgatója rendelte el a törléseket.'
 ]
 g.floor=(x,z)=>{let h=0;for(const w of walls)if(Math.abs(z-w.z)<w.d/2+.33&&Math.abs(x-w.x)<w.w/2+.33)h=Math.max(h,w.h);return h}
 function clear(a,b,y=1.38){
  if(a.level!=null&&b.level!=null&&a.level!==b.level)return false
  let dx=b.x-a.x,dz=b.z-a.z
  for(let w of walls){
   if(w.h<y||Math.abs(w.z-a.z)>Math.abs(dz)+w.d)continue
   let x1=(w.x-a.x-w.w/2)/(dx||1e-8),x2=(w.x-a.x+w.w/2)/(dx||1e-8)
   let z1=(w.z-a.z-w.d/2)/(dz||1e-8),z2=(w.z-a.z+w.d/2)/(dz||1e-8)
   if(Math.max(0,Math.min(x1,x2),Math.min(z1,z2))<Math.min(1,Math.max(x1,x2),Math.max(z1,z2)))return false
  }
  return true
 }
 g.clear=clear
 function solid(x,z,r=.33,high=0){
  return walls.some(w=>w.h>high&&Math.abs(z-w.z)<w.d*.5+r&&Math.abs(x-w.x)<w.w*.5+r)
 }
 g.move=(o,dx,dz)=>{
  let x=clamp(o.x+dx,-31.6,31.6),z=clamp(o.z+dz,g.stage*72-1,g.stage*72+68.7)
  const height=(o.y||0)+.001
  if(!solid(x,o.z,.33,height))o.x=x
  if(!solid(o.x,z,.33,height))o.z=z
 }
 g.first=()=>g.fps&&g.mode!=='title'
 g.camera=()=>{
  if(g.first()){
   const f=.64+.29*g.ads
   const bob=p.walk?.017*sin(g.t*11)*(1-g.ads):0
   return {x:p.x,z:p.z,y:p.y+1.66-(p.low?.46:0)+bob,a:p.a,f,pitch:g.pitch+.085*.5625/f}
  }
  const a=p.a,s=sin(a),c=cos(a),back=g.aim?2.95:4.55,side=g.mode==='title'?-1.28:g.aim?.93:1.04
  let x=p.x,z=p.z,y=p.y+(g.aim?1.64:1.93)-(p.low?.4:0)
  for(let i=1;i<=16;i++){
   let xx=p.x+(c*side-s*back)*i/16,zz=p.z-(s*side+c*back)*i/16
   if(solid(xx,zz,.12,y-.05))break
   x=xx;z=zz
  }
  return {x,z,y:y+sin(g.t*74)*g.shake+(p.walk?.026*sin(g.t*11):0),a:a+sin(g.t*53)*g.shake*.2,f:g.aim?.96:.7,pitch:g.pitch}
 }
 g.say=(m,t=2)=>{g.msg=m;g.msgTime=t}
 function enemy(x,z,boss=false){
  const max=boss?(g.help?420:680):70+g.stage*9
  const o={x,z,a:Math.PI,hp:max,max,boss,alert:false,flash:0,cool:1+rnd(),walk:false,home:x,offset:rnd()*6,stun:0}
  g.actors.push(o);return o
 }
 g.load=n=>{
  Object.assign(g,{pulse:null,charge:0,weapon:1,hand:1,swing:0,heat:0,cooling:false,bombs:3,resupply:25,thrown:[],flames:[],burst:null})
  g.ads=g.raise=g.pitch=0;g.aim=false
  g.stage=n
  walls=map.walls.filter(w=>Math.abs(w.z-(n*72+35))<43+w.d/2)
  g.person=g.people[n]
  const z=72*n
  Object.assign(p,{y:0,vy:0,grounded:true,quiet:false,x:0,z:z+1,a:0,hp:100,low:false,flash:0})
  g.pierce=0
  g.shop=g.vendors[n]
  g.vendor={x:4.2,z:z+6.6,a:-2.2,npc:true,vendor:true,hp:100}
  g.crowd=[-1,1,-1,1].map((side,i)=>({
   x:side*(i<2?6.05:29.9),z:z+10+i*5,min:z+5,max:z+(i<2?29:61),
   npc:true,civil:true,panic:0,direction:side,hp:100,a:0
  }))
  const npc={x:-1.6,z:z+6,a:2.86,hp:100,npc:true,flash:0}
  Object.assign(g,{npc,phase:0,actors:[npc],shots:[],sparks:[],paint:[],mode:'play',ammo:28,reload:0,rate:0,emp:0,med:2+g.upgrades[1],origin:null,blast:null,blastDelay:2,help:g.allies.includes(n),hack:0,red:0,hit:0,lastHit:0,shake:0,pitch:0,hold:0,wave:0,alarm:g.person.alarm,history:g.person.log,path:[],nextPath:0,zap:0,diversion:0,race:0,aim:false})
  Object.assign(g,{dash:0,boost:0,quiet:false,silenced:10,fireTap:false})
  const side=n%2===0?1:-1
  g.items=[
   {x:side*29,z:z+14,label:'Szervizkapu · első terminál megkerülése',kind:'relay',color:ice},
   {x:-side*29,z:z+35,label:'Helix-bizonyíték',kind:'file',color:gold,used:g.evidence.includes(n)},
   {x:side*28,z:z+58,label:'Orvosi láda · +1 csomag',kind:'kit',color:0x47ff82}
  ]
  setupStreet()
  g.med=g.supply()
  if(g.rep[3]>=2)g.diversion=12
  g.points=[npc,{x:5,z:z+26},{x:-4,z:z+54},{x:0,z:z+68}]
  for(let [x,k] of [[-1,18],[4,30],[-5,35],[1,46],[-1,59],[5,62]])enemy(x,z+k)
  for(const side of [-1,1])enemy(side*29,z+45)
  if(n>1)enemy(-5,z+24)
  if(n===4)g.boss=enemy(-2,z+52,true)
  else g.boss=null
  if(g.alarm)for(const e of g.actors)if(!e.npc&&dist(e,npc)<28)e.alert=true
  if(g.help){g.allies=g.allies.filter(i=>i!==n);g.help=false;g.assist()}
  g.say(districts[n]+'    /    0'+(n+1),3)
 }
 g.load(0)
 g.goal=()=>g.points[g.phase]
 g.task=()=>[missions[g.stage][0]+' · Beszélj az összekötővel',missions[g.stage][4],missions[g.stage][5],g.stage===4?'Dönts az emlékek sorsáról':'Juss el a kapuhoz'][g.phase]
 g.assist=()=>{
  if(g.help)return
  g.help=true;g.allies.push(g.stage)
  g.record('ally',missions[g.stage][0]+' melléd állt.',[1,0,0,0,0])
  if(g.stage===4)g.boss.hp=Math.min(g.boss.hp,420)
  if(g.stage===3)for(let o of g.actors)if(!o.npc)o.stun=32
  g.say('Szövetséges · '+missions[g.stage][0])
 }
 g.social=()=>{
  const a=g.person
  return {factions:Object.fromEntries(g.factions.map((f,i)=>[f,g.rep[i]])),news:g.journal.slice(-3),evidence:g.evidence.map(n=>g.intel[n]),relay:g.phase===1?(g.items[0].x>0?'kelet':'nyugat'):'inaktív',trust:a.trust,order:a.order,alarm:a.alarm,diverted:a.diverted,
   memories:a.events.slice(-6),reports:g.people.slice(0,g.stage).map((v,i)=>({name:missions[i][0],trust:v.trust,alarm:v.alarm,order:v.order})),
   hp:Math.ceil(p.hp),guards:g.actors.filter(e=>!e.npc&&e.hp>0&&dist(e,p)<18).length}
 }
 g.decide=v=>{
  const a=g.person, notes=[]
  const act=v.action||'talk'
  const shift=v.attitude==='warm'?1:v.attitude==='cold'?-1:0
  a.trust=clamp(a.trust+(act==='alarm'?-2:shift),-3,3)
  if(act==='alarm'){
   g.record('threat','Az összekötő riasztotta az őrséget.',[-1,0,-1,0,0])
   a.order='stay';a.alarm=g.alarm=true;g.diversion=0
   for(const e of g.actors)if(!e.npc&&e.hp>0&&dist(e,p)<32){e.alert=true;e.cool=Math.max(e.cool,1.8)}
   notes.push('Riadó · az őrök keresnek')
  }else if(act==='reconcile'){
   a.trust=Math.max(0,a.trust);a.alarm=g.alarm=false
   notes.push('Békülés · az őrök még figyelnek')
  }else if(act==='stay'){
   a.order='stay';notes.push('Itt vár rád')
  }else if(act==='follow'||act==='divert'||act==='assist'||v.help===true){
   if(a.alarm||a.trust<0)notes.push('Előbb rendezzétek a konfliktust')
   else{
    if(!g.help&&(act==='assist'||v.help===true)){g.assist();notes.push('Szövetség megkötve')}
    if(act==='follow'){a.order='follow';g.nextPath=0;notes.push('Kíséret · 6 mp-enként bénító lövés')}
    if(act==='divert'){
     if(!a.diverted){a.diverted=true;g.diversion=16;notes.push('Hamis rádiójel · 16 mp')}
     else notes.push('A hamis rádiójelet már felhasználtad')
    }
   }
  }
  if(shift<0&&a.trust<0&&a.order==='follow'){a.order='stay';notes.push('Megszakította a kíséretet')}
  if(!notes.length&&shift)notes.push(shift>0?'Nőtt a bizalom':'Csökkent a bizalom')
  a.events.push(...notes);a.events=a.events.slice(-12)
  return notes
 }
 // Half-metre navigation cells. Replan only when cover blocks the direct path.
 function route(n){
  const base=g.stage*72-1
  const key=(x,z)=>Math.round(z-base)*65+Math.round(x)+32
  const point=i=>({x:i%65-32,z:base+Math.floor(i/65)})
  const start=key(n.x,n.z),queue=[start],prev=new Map([[start,-1]])
  for(let i=0;i<queue.length;i++){
   const k=queue[i],pos=point(k)
   if(dist(pos,p)<1.9){
    const path=[]
    for(let j=k;j!==start;j=prev.get(j))path.push(point(j))
    return path.reverse()
   }
   for(let j of [k+1,k-1,k+65,k-65]){
    if(j<0||j>=65*71||prev.has(j))continue
    let at=point(j)
    if(Math.abs(at.x-pos.x)>1||solid(at.x,at.z,.36))continue
    prev.set(j,k);queue.push(j)
   }
  }
  return []
 }
 function companion(dt){
  const n=g.npc
  n.walk=false
  if(!g.phase||g.person.order!=='follow')return
  const d=dist(n,p)
  if(d>2.25){
   if(g.t>=g.nextPath){
    g.nextPath=g.t+.65
    g.path=clear(n,p,0)?[]:route(n)
   }
   while(g.path.length&&dist(n,g.path[0])<.14)g.path.shift()
   const dest=g.path[0]||p
   n.a=Math.atan2(dest.x-n.x,dest.z-n.z)
   const step=Math.min(dist(n,dest),dt*(d>5?7.5:4.7))
   g.move(n,sin(n.a)*step,cos(n.a)*step);n.walk=true
   if(dist(n,dest)>.35&&!g.path.length&&d>3&&solid(n.x+sin(n.a)*.42,n.z+cos(n.a)*.42))g.path=route(n)
  }
  g.zap-=dt
  if(g.zap>0||g.diversion>0)return
  const e=g.actors.filter(e=>!e.npc&&e.alert&&e.hp>0&&e.stun<=0&&dist(n,e)<16&&clear(n,e)).sort((a,b)=>dist(n,a)-dist(n,b))[0]
  if(e){
   n.a=Math.atan2(e.x-n.x,e.z-n.z);g.zap=6
   launch(n,{x:e.x,y:1.3,z:e.z},34,0,0x6fff93,true)
   g.noise('tick');g.say(missions[g.stage][0]+' · őr bénítva',1)
  }
 }
 g.leave=()=>{g.mode='play';if(!g.phase)g.phase=1;g.say(g.alarm?'RIADÓ':g.person.order==='follow'?'Kíséret aktív':g.help?'Támogatás aktív':'Kapcsolat bontva')}
 g.upgrade=i=>{
  if(g.mode!=='upgrade'||![0,1,2].includes(i))return
  g.upgrades[i]++;g.load(g.stage+1)
 }
 g.toggle=(i,bits)=>{
  const x=i%3,y=Math.floor(i/3)
  for(let j=0;j<9;j++)if(Math.abs(j%3-x)+Math.abs(Math.floor(j/3)-y)<=1)bits^=1<<j
  return bits
 }
 g.switchCell=i=>{
  if(g.mode!=='circuit')return
  g.bits=g.toggle(i,g.bits);g.noise('tick')
  if(g.bits===511)complete()
 }
 g.hint=()=>{
  for(let n=1;n<512;n++){
   let b=g.bits
   for(let j=0;j<9;j++)if(n>>j&1)b=g.toggle(j,b)
   if(b===511)return Math.log2(n&-n)
  }
 }
 g.puzzle=()=>{
  if([1,3,4].includes(g.stage)||g.stage===2&&g.phase===2){
   g.mode='circuit';g.bits=511;g.hintIndex=-1
   const order=[0,1,2,3,4,5,6,7,8]
   for(let i=0;i<g.stage+2;i++)g.bits=g.toggle(order.splice(rnd()*order.length|0,1)[0],g.bits)
   return
  }
  g.mode='hack';g.seq=Array.from({length:5+g.stage},()=>Math.floor(rnd()*4));g.index=0;g.timer=12;g.noise('link')
 }
 function complete(){
  g.phase++;g.hold=0;g.mode='play';g.noise('link');g.say('Hozzáférés megadva')
  if(g.phase===3&&g.stage===2){g.race=15;g.say('Robbanás 15 mp múlva! Irány a kapu!',4)}
 }
 g.key=i=>{
  if(g.mode!=='hack')return
  if(i===g.seq[g.index]){
   g.index++;g.noise('tick')
   if(g.index===g.seq.length)complete()
  }else{g.timer=Math.max(0,g.timer-2);g.index=0;g.noise('hurt')}
 }
 g.available=()=>g.items.filter(i=>!i.used&&(i.kind!=='relay'||g.phase===1))
 g.nearItem=()=>g.available().find(i=>dist(p,i)<2.2)
 g.interact=()=>{
  if(g.mode!=='play')return
  if(g.atShop()){g.mode='shop';return}
  const item=g.nearItem()
  if(item){
   item.used=true;g.noise('link')
   if(item.kind==='file'){g.evidence.push(g.stage);g.record('proof','Helix-iratot szereztél.',[1,0,0,0,-1]);g.credits+=35;g.say(g.intel[g.stage],6)}
   if(item.kind==='kit'){g.med++;g.say('Orvosi csomag +1')}
   if(item.kind==='relay'){complete();g.say('Szervizkapu · feltörés megkerülve')}
   return
  }
  if(dist(p,g.npc)<3&&(!g.phase||dist(p,g.goal())>2.65)){g.mode='talk';return}
  if(dist(p,g.goal())>2.65)return
  if(g.phase===3){
   if(g.stage===4)g.mode='choice'
   else {g.race=0;g.mode='upgrade'}
  }else if(g.phase===1 || g.phase===2&&[0,2].includes(g.stage)){
   if(g.phase===2&&g.stage===0&&g.help)complete()
   else g.puzzle()
  }
 }
 g.action=k=>{
  if(g.mode!=='play')return
  if(g.town&&g.townAction(k))return
  if(g.canIntervene()&&(k==='KeyG'||k==='KeyB')){finishStreet(k==='KeyG'?'aid':'deal');return}
  if(k==='KeyJ')g.mode='journal'
  if(k==='KeyV'){g.fps=!g.fps;if(!g.fps)g.pitch=clamp(g.pitch,-.3,.32);g.say(g.fps?'FPS · Belső nézet':'TPS · Külső nézet',1)}
  if(k==='Space'&&p.grounded){p.vy=8.6;p.grounded=false;g.noise('tick')}
  if(k==='KeyE')g.interact()
  if(k==='KeyX'&&g.dash<=0){g.dash=3;g.boost=.18;g.noise('emp')}
  if(/^Digit[0-8]$/.test(k)){
   g.weapon=Number(k.at(-1));g.quiet=g.weapon===2;g.holstered=false;g.reload=g.swing=0;g.noise('reload')
   g.say(g.weaponName(),1)
  }
  if(k==='Tab')g.mode='map'
  if(k==='KeyT'&&g.phase)g.mode='talk'
  if(k==='KeyF'){
   let victim=g.actors.find(o=>!o.npc&&!o.boss&&o.hp>0&&dist(o,p)<2.6&&clear(p,o)&&(!o.alert||o.stun>0))
   if(victim){victim.hp=0;kill(victim);g.say('Csendes kiiktatás')}
  }
  if(k==='KeyR'&&[1,2].includes(g.weapon)&&(g.quiet?g.silenced<10:g.ammo<28)&&!g.reload){g.reload=1.45;g.noise('reload')}
  if(k==='KeyH'&&g.med&&p.hp<100){p.hp=Math.min(100,p.hp+55);g.med--;g.noise('link')}
  if(k==='KeyQ'&&!g.emp){
   g.emp=Math.max(4,(g.stage===2&&g.help?7:16)-g.upgrades[2]*2);g.noise('emp')
   g.origin={x:p.x,z:p.z,time:g.t}
   for(let o of g.actors)if(!o.npc&&dist(o,p)<15)o.stun=o.boss?2.2:5
   g.say('EMP · 15 m',1)
  }
 }
 g.weaponName=()=>['ÖKÖL','VX–7','S–10','LÁNGSZÓRÓ','GRÁNÁT','SOKKOLÓBOT','GRAVITON','VILLÁMLÁNC','IDŐZÁR'][g.weapon]
 g.counter=()=>g.weapon>=6?(g.charge?g.charge.toFixed(1)+' s':'KÉSZ'):[g.hand===1?'BAL':'JOBB',g.ammo+' / 28',g.silenced+' / 10',(g.cooling?'HŰTÉS ':'')+Math.round(g.heat*100)+'%',g.bombs+' / 3'+(g.bombs<3?' · +1 '+Math.ceil(g.resupply)+'s':''),'ÍVKISÜLÉS'][g.weapon]
 g.target=()=>{
  const cam=g.camera()
  let best=null,err=1e5
  for(let o of g.actors){
   if(o.hp<=0||o.npc)continue
   let dx=o.x-cam.x,dz=o.z-cam.z,d=dx*sin(cam.a)+dz*cos(cam.a)
   if(d<.4||d>54)continue
   let side=Math.abs(dx*cos(cam.a)-dz*sin(cam.a)),y=cam.y+(.085*.5625/cam.f-cam.pitch)*-d
   let tol=.52+d*(g.aim?.014:.023)
   if(side<tol&&y>-.5-d*.045&&y<2.2+d*.045&&side+d*.015<err&&clear(p,o,(p.low?.95:1.42)+p.y*.5)){
    best=o;err=side+d*.015
   }
  }
  return best
 }
 // Swept volume against the nearest obstacle. A shot never remembers its target.
 const gravity=9.81, radius=.085, fx=rng(seed+907)
 function slab(x,y,z,dx,dy,dz,cx,cy,cz,w,h,d){
  const u=cx-x,v=cy-y,l=cz-z
  w+=radius;h+=radius;d+=radius
  if(Math.abs(l)>d+Math.abs(dz)||Math.abs(u)>w+Math.abs(dx)||Math.abs(v)>h+Math.abs(dy))return Infinity
  const a=(u-w)/(dx||1e-10),b=(u+w)/(dx||1e-10)
  const c=(v-h)/(dy||1e-10),e=(v+h)/(dy||1e-10)
  const f=(l-d)/(dz||1e-10),j=(l+d)/(dz||1e-10)
  const enter=Math.max(0,Math.min(a,b),Math.min(c,e),Math.min(f,j))
  return enter<=Math.min(1,Math.max(a,b),Math.max(c,e),Math.max(f,j))?enter:Infinity
 }
 function targets(){
  return g.town?[...g.actors,...g.town.folk.filter(c=>!c.dead&&c.level===p.level&&c.age>=18&&!(c.hiddenUntil>g.town.time))]:g.actors
 }
 function contact(b,dx,dy,dz){
  let best=b.y+dy<=radius&&dy<0?Math.max(0,(radius-b.y)/dy):Infinity,body=null
  for(const w of walls){
   if(Math.abs(w.z-b.z)>w.d*.5+radius+Math.abs(dz))continue
   const t=slab(b.x,b.y,b.z,dx,dy,dz,w.x,w.h/2,w.z,w.w/2,w.h/2,w.d/2)
   if(t<best)best=t
  }
  for(const o of b.enemy?[p]:targets()){
   if(o.npc||o.hp<=0)continue
   const h=o.low?.75:.95,r=o.boss?.74:.39
   const t=slab(b.x,b.y,b.z,dx,dy,dz,o.x,(o.y||0)+h,o.z,r,h,r)
   if(t<best){best=t;body=o}
  }
  if(best>1)return false
  b.x+=dx*best;b.y+=dy*best;b.z+=dz*best
  sparks(b,b.col);scare(b.x,b.z,9)
  if(body===p){
   p.hp-=b.damage;g.red=.32;g.shake=.04;g.lastHit=0;g.noise('hurt')
  }else if(body?.civil){
   g.injure(body,b.damage,b,b.silent?2:1)
  }else if(body){
   const unaware=!body.alert
   body.alert=true
   if(b.stun)body.stun=Math.max(body.stun,body.boss?1:3.5)
   else if(body.boss&&g.phase<2)g.say('Pajzs aktív · generátor!',1)
   else{
    body.hp-=b.damage+(b.silent&&unaware&&!body.boss?81:0);g.hit=.14
    if(body.hp<=0)kill(body)
   }
  }else{
   if(g.paint.length>=48)g.paint.shift()
   g.paint.push({x:b.x,y:b.y,z:b.z,col:b.col,life:5})
  }
  return true
 }
 function launch(o,point,speed,damage,col,stun=false){
  scare(o.x,o.z,o.quiet?5:16)
  const s=sin(o.a),c=cos(o.a),reach=o.quiet?.96:1.15
  const b={x:o.x,z:o.z,y:(o.y||0)+(o.low?1.05:1.43),enemy:o!==p&&!o.npc,silent:o===p&&g.quiet,damage,col,stun,life:2.6}
  const fp=o===p&&g.first()
  const lateral=fp?(g.quiet?.135:.173)*(1-g.ads):.35
  const forward=fp?(g.quiet?.79:1):reach
  const dx=lateral*c+forward*s,dz=-lateral*s+forward*c
  const dy=fp?g.pitch*forward:0
  if(fp)b.y=g.camera().y-(g.quiet?.046:.102)-(g.quiet?.113:.094)*(1-g.ads)
  // Check the gun barrel as well, so placing it through a wall never bypasses cover.
  if(contact(b,dx,dy,dz))return
  b.x+=dx;b.z+=dz;b.y+=dy
  const duration=Math.max(.025,dist(b,point)/speed)
  b.vx=(point.x-b.x)/duration;b.vz=(point.z-b.z)/duration
  b.vy=(point.y-b.y)/duration+gravity*duration*.5
  g.shots.push(b)
 }
 function fly(b,dt){
  while(dt>1e-8){
   const h=Math.min(dt,1/60),dx=b.vx*h,dy=b.vy*h-.5*gravity*h*h,dz=b.vz*h
   if(contact(b,dx,dy,dz))return false
   b.x+=dx;b.y+=dy;b.z+=dz;b.vy-=gravity*h
   dt-=h;b.life-=h
  }
  return b.life>0
 }
 g.emitSparks=sparks
 function sparks(o,color){
  for(let i=0;i<15;i++){
   const a=fx()*TAU,r=2+fx()*4
   g.sparks.push({x:o.x,z:o.z,y:o.y??1.35,dx:cos(a)*r,dz:sin(a)*r,dy:fx()*7-2,life:.13+fx()*.23,c:i%3===0?white:i%3===1?gold:color})
  }
  if(g.sparks.length>180)g.sparks.splice(0,g.sparks.length-180)
 }
 function kill(o){
  if(o.drone){
   sparks(o,ice);g.noise('kill')
   const left=g.actors.filter(e=>e.hp>0).length
   g.say(left?'Drón kiiktatva · még '+left:'Sikeres drónpróba!')
   return
  }
  g.record('fight','Kiiktattál egy Helix-őrt.',[0,0,0,0,-1])
  g.kills++;g.credits+=5;g.noise('kill');sparks(o,gold);g.say(o.boss?'Őr leállítva':'Őr semlegesítve',.9)
 }
 // All attacks share the level collision volumes. Civilian reactions are social.
 function harm(o,amount,stun=0,kind=g.weapon){
  if(o.civil){g.injure(o,amount,{x:o.x,y:1.1,z:o.z},kind);return}
  if(o.hp<=0||o.npc)return
  o.alert=true
  if(o.boss&&g.phase<2){g.say('Pajzs aktív!',1);return}
  o.hp-=amount;o.stun=Math.max(o.stun||0,stun);g.hit=.14
  sparks(o,stun?ice:gold)
  if(o.hp<=0)kill(o)
 }
 function wallHit(a,x,y,z){
  return walls.some(w=>slab(a.x,a.y,a.z,x-a.x,y-a.y,z-a.z,w.x,w.h/2,w.z,w.w/2,w.h/2,w.d/2)<=1)
 }
 function special(id,start,s,c){
  if(g.charge>0)return
  const list=targets().filter(o=>!o.npc&&o.hp>0)
  const point=o=>({x:o.x,y:o.y!=null?o.y+1.22:1.22,z:o.z})
  const reach=id===6?8:18
  const aimed=list.filter(o=>{
   const dx=o.x-p.x,dz=o.z-p.z,forward=dx*s+dz*c,d=dist(p,o)
   return d<=reach&&forward>d*(id===6?.58:.965)&&Math.abs(start.y+forward*g.pitch-1.25)<1.55&&!wallHit(start,o.x,1.22,o.z)
  }).sort((a,b)=>dist(p,a)-dist(p,b))
  const col=[0xff65eb,0x65ffe3,0x659aff][id-6]
  g.charge=[2.5,4,7][id-6];g.rate=.35;g.swing=.33;g.noise('zap')
  const center=aimed[0]?point(aimed[0]):{x:p.x+6*s,z:p.z+6*c,y:1.25}
  if(!aimed.length&&wallHit(start,center.x,center.y,center.z))return
  const effect=g.pulse={id,col,start,center,time:g.t,links:[]}
  const link=(from,o)=>effect.links.push([from,point(o)])
  g.witness?.(p,12,'kísérleti fegyvert használt',-1)
  if(id===6){
   for(const o of aimed){
    link(start,o)
    const a=Math.atan2(o.x-p.x,o.z-p.z)
    for(let n=0;n<16;n++)g.move(o,.25*sin(a),.25*cos(a))
    o.step=null
    if(o.civil){g.frighten(o,p);o.stopped=g.town.time+.9}
    else harm(o,28,1.4)
   }
  }else if(id===7){
   const used=new Set()
   let from=start,o=aimed[0]
   while(o&&used.size<4){
    used.add(o);link(from,o);from=point(o)
    if(o.civil){g.frighten(o,p);o.stopped=g.town.time+3}
    else harm(o,46,2)
    o=list.filter(b=>!used.has(b)&&dist(b,from)<5&&!wallHit(from,b.x,1.22,b.z)).sort((a,b)=>dist(from,a)-dist(from,b))[0]
   }
  }else{
   for(const o of list)if(dist(center,o)<=4.5&&!wallHit(center,o.x,1.22,o.z)){
    if(o.civil)o.frozen=g.town.time+4
    else o.stun=Math.max(o.stun||0,4)
   }
  }
 }
 function attack(){
  if(g.rate||g.reload)return
  const id=g.weapon,s=sin(p.a),c=cos(p.a),start={x:p.x,y:p.y+(p.low?1.13:1.55),z:p.z}
  if(id>=6)return special(id,start,s,c)
  if(id===1||id===2){
   const count=g.ammo+g.silenced
   shot()
   if(g.ammo+g.silenced<count)g.witness?.(p,id===2?6:15,'lövöldözött',-1)
   return
  }
  if(id===4){
   if(!g.bombs){g.say('Nincs gránát · új készlet hamarosan',1);return}
   g.bombs--;g.rate=.8;g.swing=.35;g.noise('tick')
   g.thrown.push({...start,vx:s*7,vz:c*7,vy:3.3+7*g.pitch,fuse:1.15})
   return
  }
  const fire=id===3,baton=id===5
  if(fire&&g.heat>=1){g.cooling=true;g.say('Túlhevült · hűtés',1)}
  if(fire&&g.cooling)return
  g.rate=fire?.09:baton?.62:.35;g.swing=.32;g.hand=-g.hand
  g.noise(fire?'flame':baton?'zap':'punch')
  if(fire){
   g.heat=Math.min(1,g.heat+.065)
   for(let j=0;j<5;j++){
    const a=p.a+(fx()-.5)*.19-.028
    g.flames.push({...start,age:0,side:g.first()?.15:0,forward:g.first()?1:0,s,c,vx:sin(a)*14,vz:cos(a)*14,vy:14*g.pitch-1.6+fx()*3,life:.48})
   }
  }
  const radius=fire?7:baton?2.45:1.85
  let struck=false
  for(const o of targets().filter(o=>!o.npc&&o.hp>0).sort((a,b)=>dist(a,p)-dist(b,p))){
   const d=dist(o,p),along=(o.x-p.x)*s+(o.z-p.z)*c
   const y=start.y+g.pitch*along
   if(d>radius||along<d*(fire?.955:.55)||y<-.18||y>2.2||wallHit(start,o.x,clamp(y,.2,1.7),o.z))continue
   harm(o,fire?9:baton?44:27,baton?1.8:0);struck=true
   if(!fire)break
  }
  if(fire)for(const person of g.residents?.()||[]){
   const d=dist(person,p),along=(person.x-p.x)*s+(person.z-p.z)*c,y=start.y+g.pitch*along
   if(person.age<18||person.dead||person.burning>g.town.time||d>6.8||along<d*.9||y<0||y>2.3||wallHit(start,person.x,clamp(y,.2,1.7),person.z))continue
   g.injure(person,6,{x:person.x,y:clamp(y,.2,1.7),z:person.z},3)
  }
  if(fire||struck||g.residents?.().some(o=>dist(o,p)<2&&(o.x-p.x)*s+(o.z-p.z)*c>0))
   g.witness?.(p,fire?12:5,fire?'lángszórót használt':baton?'sokkolóval támadt':'verekedést kezdett',fire?-2:-1)
 }
 function ordnance(dt){
  g.charge=Math.max(0,g.charge-dt)
  g.swing=Math.max(0,g.swing-dt)
  if(g.cooling||g.rate<=0||g.weapon!==3)g.heat=Math.max(0,g.heat-dt*.42)
  if(g.heat<.1)g.cooling=false
  if(g.bombs<3&&(g.resupply-=dt)<=0){g.bombs++;g.resupply=25}
  g.flames=g.flames.filter(f=>{
   f.life-=dt;f.age+=dt
   const x=f.x+dt*f.vx,y=f.y+dt*f.vy,z=f.z+dt*f.vz
   if(y<=0||f.life<=0||wallHit(f,x,y,z))return false
   f.x=x;f.y=y;f.z=z;f.vy+=dt*3;return true
  })
  g.thrown=g.thrown.filter(b=>{
   b.vy-=gravity*dt
   const x=b.x+b.vx*dt,y=b.y+b.vy*dt,z=b.z+b.vz*dt
   if(wallHit(b,x,b.y,z)){b.vx*=-.42;b.vz*=-.42}else{b.x=x;b.z=z}
   if(y<=.13||wallHit(b,b.x,y,b.z)){b.vy*=-.36;b.vx*=.68;b.vz*=.68}else b.y=y
   if((b.fuse-=dt)>0)return true
   sparks(b,red);sparks(b,gold);g.noise('boom');g.shake=.07
   g.burst={...b,time:g.t}
   g.witness?.(b,16,'gránátot robbantott',-2);scare(b.x,b.z,16)
   for(const o of targets()){
    const d=dist(o,b)
    if(d<5.8&&!wallHit(b,o.x,1.1,o.z))harm(o,Math.ceil(126-17*d),.65,4)
   }
   return false
  })
 }
 function shot(){
  if(g.reload||g.rate)return
  if(!(g.quiet?g.silenced:g.ammo)){g.action('KeyR');return}
  if(g.quiet)g.silenced--;else g.ammo--
  g.rate=g.quiet?.38:.124;g.noise(g.quiet?'silent':'gun');p.flash=.076;g.shake=.034
  let o=g.first()?null:g.target()
  for(let e of g.actors)if(!e.npc&&dist(e,p)<(g.quiet?5:32))e.alert=true
  const cam=g.camera(),range=g.first()?14:17
  const point=o?{x:o.x,y:1.57,z:o.z}:{
   x:cam.x+range*sin(cam.a),z:cam.z+range*cos(cam.a),
   y:cam.y+(cam.pitch-.085*.5625/cam.f)*range}
  const boost=g.pierce>0
  if(boost)g.pierce--
  const damage=(boost?18:0)+(g.quiet?39:g.aim?32:23)+g.upgrades[0]*5
  launch(p,point,g.quiet?31:38,damage,boost?pink:g.quiet?gold:ice)
  if(!(g.quiet?g.silenced:g.ammo))g.action('KeyR')
 }
 g.update=(dt,k={})=>{
  if(g.mode==='hack'){
   g.timer-=dt
   if(g.timer<=0){g.mode='play';g.say('Hibás kulcs · próbáld újra');g.noise('hurt')}
   return
  }
  if(g.mode!=='play')return
  g.elapsed+=dt;g.t+=dt;g.msgTime-=dt;g.rate=Math.max(0,g.rate-dt);g.emp=Math.max(0,g.emp-dt)
  g.shake=Math.max(0,g.shake-dt*.3);g.hit-=dt;g.red-=dt;p.flash-=dt;g.lastHit+=dt
  if(g.reload>0){g.reload=Math.max(0,g.reload-dt);if(!g.reload){if(g.quiet)g.silenced=10;else g.ammo=28}}
  if(g.lastHit>6&&p.hp<70)p.hp=Math.min(70,p.hp+dt*6)
  g.aim=[1,2].includes(g.weapon)&&!g.holstered&&!!k.aim&&!g.reload
  g.raise=clamp(g.raise+dt*(g.aim?4.8:-6.2),0,1)
  g.ads=g.raise*g.raise*(3-2*g.raise)
  p.low=!!(k.KeyC||k.ControlLeft)
  p.a+=((k.ArrowRight?1:0)-(k.ArrowLeft?1:0))*dt*1.95
  let u=(k.KeyD?1:0)-(k.KeyA?1:0),v=(k.KeyW?1:0)-(k.KeyS?1:0)
  let m=dt*(p.low?2:g.aim?2.7:k.ShiftLeft?7:4.4)/Math.max(1,Math.hypot(u,v))
  g.dash=Math.max(0,g.dash-dt)
  if(g.boost>0){if(!v&&!u)v=1;m=17*Math.min(dt,g.boost)/Math.hypot(u,v);g.boost-=dt}
  p.vy-=20*dt
  p.y+=p.vy*dt
  const floor=g.floor(p.x,p.z)
  p.grounded=p.y<=floor
  if(p.grounded){p.y=floor;p.vy=0}
  p.walk=!!(u||v);p.quiet=g.quiet
  g.move(p,(u*cos(p.a)+v*sin(p.a))*m,(v*cos(p.a)-u*sin(p.a))*m)
  if(g.phase)g.diversion=Math.max(0,g.diversion-dt)
  if(!g.holstered&&(k.fire||k.tap)&&(g.weapon!==4||!g.trigger||k.tap)){g.diversion=0;attack()}
  g.trigger=!!k.fire
  k.tap=false
  ordnance(dt)
  if(g.town){g.observe(dt);g.advanceTown(dt);g.tickEffects(dt)}
  else{street(dt);districtTick(dt);companion(dt)}
  for(let o of g.actors){
   if(o.hp<=0||o.npc)continue
   o.cool-=dt;o.flash-=dt;o.stun-=dt;o.walk=false
   if(o.drone){g.droneTick(o,dt);continue}
   if(o.stun>0||!g.phase)continue
   if(g.diversion>0&&!o.boss){
    o.a=Math.atan2(7-o.x,g.stage*72+38-o.z)
    g.move(o,sin(o.a)*dt*1.6,cos(o.a)*dt*1.6);o.walk=true;continue
   }
   const d=dist(o,p),visible=d<32&&clear(o,p,(p.low?.94:1.39)+p.y*.5)
   if(visible&&d<(p.low?(p.z>o.z?1:6):19+Math.max(0,-g.rep[4])))o.alert=true
   if(!o.alert){
    let delta=o.home+sin(g.t*.9+o.offset)*2-o.x
    g.move(o,clamp(delta,-1,1)*dt,0);o.walk=true;continue
   }
   o.a=Math.atan2(p.x-o.x,p.z-o.z)
   if(!visible||d>12){
    const x=o.x,z=o.z,step=dt*(o.boss?1.2:1.9)
    g.move(o,sin(o.a)*step,cos(o.a)*step)
    if(Math.hypot(o.x-x,o.z-z)<step*.26)g.move(o,cos(o.a)*step,sin(o.a)*step)
    o.walk=true
   }
   if(visible&&o.cool<=0){
    o.cool=(o.boss?1.06:2.1)+rnd()*.85;o.flash=.13
    const spread=.08+d*(o.boss?.025:.046)
    launch(o,{x:p.x+(rnd()*2-1)*spread,z:p.z+(rnd()*2-1)*spread,y:p.y+(p.low?.86:1.22)+(rnd()-.5)*spread},o.boss?30:24,o.boss?18:11,red)
    g.noise('enemy')
   }
  }
  if(g.stage===4&&g.phase===2&&g.boss.hp>0&&g.boss.stun<=0&&dist(p,g.boss)<24){
   g.blastDelay-=dt
   if(!g.blast&&g.blastDelay<=0){
    g.blast={x:p.x,z:p.z,left:2};g.say('CSAPÁS · ki a vörös körből!',2);g.noise('enemy')
   }
   if(g.blast&&(g.blast.left-=dt)<=0){
    if(dist(p,g.blast)<3.6){p.hp-=34;g.red=.6;g.lastHit=0}
    sparks(g.blast,red);g.blast=null;g.blastDelay=3.5;g.noise('emp')
   }
  }else if(g.blast){g.blast=null;g.blastDelay=3}
  for(const s of g.sparks){s.x+=s.dx*dt;s.y+=s.dy*dt;s.z+=s.dz*dt;s.dy-=10*dt;s.life-=dt}
  g.sparks=g.sparks.filter(s=>s.life>0);g.shots=g.shots.filter(b=>fly(b,dt));g.paint=g.paint.filter(s=>(s.life-=dt)>0)
  if(g.phase===2&&[1,3].includes(g.stage)){
   const near=dist(p,g.goal())<7
   if(near){
    g.hold+=dt
    if(g.hold>g.wave*10&&g.wave<4){
     g.wave++
     for(let s of [-1,1]){
      const e=enemy(s*3,72*g.stage+(s===1?66:34))
      e.alert=true;if(g.stage===1&&g.help)e.stun=6
     }
     g.say('Erősítés · '+g.wave+'/4')
    }
    if(g.hold>=40)complete()
   }
  }
  if(g.phase===2&&g.stage===4&&g.boss.hp<=0)complete()
  if(g.race>0){g.race-=dt;if(g.race<=0)p.hp=0}
  if(p.hp<=0){g.mode='dead';g.deaths++;g.noise('hurt')}
 }
 return g
}


// Ködpiac. A fixed clock drives schedules, households and the local economy.
// The route fields are cached by destination and never written to saves.
// Upper concourse and garden use independent navigation and collision grids.
function highCity(level){
 const roof=level===2,groups=[],walls=[],rnd=rng(731+level)
 const accent=roof?0x58ffbc:0xff4a95,second=roof?0xffbc56:0x45deff
 let group
 function at(x,z){group={x,z,boxes:[],lines:[],lights:[]};groups.push(group)}
 const box=(...args)=>group.boxes.push(args)
 const glow=(...args)=>group.lights.push(args)
 function block(x,z,w,d,h,col){
  walls.push({x,z,w,d,h});box(x,h/2,z,w,h,d,col)
 }
 for(let side of [-1,1]){
  for(let n=0;n<10;n++){
   const x=side*31.7,z=n*8
   at(x,z)
   box(x,.65,z,.24,1.3,8,0x151f36);box(x,1.33,z,.28,.08,8,accent,0,true)
   const far=x+side*(8+rnd()*23),h=(roof?5:14)+rnd()*30
   box(far,h/2-3,z,9,h+6,7.8,0x101326)
   for(let j=1;j<h;j+=2){
    box(far-side*4.55,j,z,.12,.17,6.6,rnd()<.48?second:0x36557a,0,true)
    for(let i=0;i<3;i++)box(far-side*4.6,j+.52,z+i*2-2,.1,.54,1.28,rnd()<.24?0xffc777:0x222948)
   }
  }
  for(const z of [0,70]){
   at(side*16,z)
   box(side*16,.65,z+(z?0:-1.3),32,1.3,.28,0x17233f)
   box(side*16,1.36,z+(z?0:-1.3),32,.08,.28,second,0,true)
  }
  for(let j=0;j<5;j++){
   const x=side*(roof?13:10),z=9+j*13
   at(x,z)
   if(roof){
    block(x,z,4,4,.86,0x243b51)
    box(x,.91,z,4.1,.07,4.1,accent,0,true)
    block(x,z,.65,.65,4.3,0x412841)
    for(let k=0;k<8;k++){
     const a=k*TAU/8
     box(x+sin(a)*1.24,3.8+rnd(),z+cos(a)*1.24,2.1,1.2,2,k%3===0?0xcf4977:0x316455,a)
    }
    for(let k=0;k<7;k++)box(x+(k%3-1),2+rnd()*1.7,z-1.6,.1,.45,.1,second,0,true)
    glow(x,3,z,4,accent)
   }else{
    block(x,z,5,7,5.9,0x1e1b41)
    box(x,5.84,z,5.4,.15,7.4,accent,0,true)
    for(let n=0;n<5;n++){
     const zz=z+n*1.25-2.5
     box(x-side*2.52,2.5,zz,.12,3,1.09,n%2?0x2a5590:0x73335a)
     box(x-side*2.63,3.96,zz,.14,.12,1,second,0,true)
    }
    box(x,3,z-3.54,4,.55,.09,j%2?second:accent,0,true)
    for(let k=0;k<4;k++)box(x-1.65+k*1.1,1.25,z-3.6,.72,1.6,.13,0x463867)
    glow(x-side*3,3,z,4,j%2?second:accent)
   }
  }
 }
 for(let i=0;i<9;i++){
  const z=4+i*8;at(0,z)
  for(const side of [-1,1]){
   box(side*6,.036,z,.1,.04,7.9,second,0,true)
   if(!roof){
    box(side*6.8,4,z,.18,8,.25,0x37204d)
    box(side*6.74,5,z,.16,5.8,.29,accent,0,true)
   }
  }
  if(!roof){
   box(0,8,z,14,.32,.5,0x1c2446)
   box(0,7.8,z,13.8,.07,.29,i%2?second:accent,0,true)
   glow(0,7.5,z,4,accent,.45)
  }
 }
 for(let j=-4;j<=4;j++){
  const x=j*10,z=86+rnd()*12,h=8+rnd()*24
  at(x,z);box(x,h/2,z,9,h,9,0x182043)
  for(let k=1;k<h;k+=1.75)box(x,k,z-4.6,8,.13,.14,k%3>1?second:0x3c4773,0,true)
 }
 return {groups,walls}
}
function settle(g,raw){
 const p=g.p,sites=[
 ['Piac',0,10],['Műhely',-26,35],['Klinika',26,35],['Fényklub',0,47],
 ['Teaház',25,12],['Liget',-25,59],['Nyugati udvar',-26,12],['Keleti udvar',26,60],
 ['Játékterem',-23,14],['Rádióstúdió',22,18],['Neonbár',0,35],['Kapszulaház',21,56],
 ['Üvegház',-23,14],['Kilátó',23,30],['Tetőszínpad',0,46],['Napudvar',-22,56]
 ].map(([name,x,z],i)=>({name,x,z,i,level:i<8?0:i<12?1:2}))
 const names='Nara Bori Soma Léna Misi Zita Jenő Hanga Vera Áron Dénes Mira Olivér Janka Noel Ada Bence Sára Ottó Alma Nóra Róza Imre Vanda'.split(' ')
 const jobs=['árus','szerelő','ápoló','zenész','pultos','kertész']
 const fresh={version:2,time:16*12,serial:0,folk:[],log:[],stock:22,bag:0,seed:327,credits:60}
 const w=raw?JSON.parse(raw):fresh
 if(w.version!==2||!Array.isArray(w.folk)||!Number.isFinite(w.time))throw Error('Érvénytelen városmentés')
 const random=()=>((w.seed=Math.imul(w.seed,1664525)+1013904223>>>0)/4294967296)
 const person=id=>w.folk.find(c=>c.id===id)
 const living=()=>w.folk.filter(c=>!c.dead)
 const day=()=>Math.floor(w.time/288)+1
 const hour=()=>Math.floor(w.time/12)%24
 const pad=n=>String(n).padStart(2,'0')
 const clock=()=>day()+'. nap · '+pad(hour())+':'+pad(Math.floor(w.time*5)%60)
 const log=line=>{w.log.unshift(clock()+'  '+line);w.log.length=Math.min(48,w.log.length)}
 // Residents keep private evidence, separate from the public news feed.
 w.sequence??=0
 w.events??=[]
 w.eventDay??=0
 const traits=['óvatos','kíváncsi','szókimondó','segítőkész','bizalmatlan','társaságkedvelő','lobbanékony']
 const wishes=['saját standot nyitna','újraindítaná a régi villamost','ingyenes rendelőt szeretne','zenekart alapítana','teaházat nyitna','fákat ültetne']
 const secrets=['I have the key to the old market.','I fixed the power in the west yard.','I work at the clinic at night. No one knows.','I wrote the first song for the club.','I sleep in the back of the tea shop.','I grow fruit on the roof.']
 function identity(c){
  c.level??=c.parents.length?(sites[c.home]?.level||0):0;c.hp??=100;c.exposure=0
  c.trait??=traits[c.id%traits.length];c.mem??=[];c.goal??=wishes[c.job]
  c.secret=secrets[c.job];c.fund??=0;c.dispute??=null
 }
 w.folk.forEach(identity)
 function remember(c,m){
  c.seen??=[]
  if(c.seen.includes(m.id)||c.mem.some(v=>v.id===m.id))return false
  c.seen.unshift(m.id);c.seen.length=Math.min(96,c.seen.length)
  c.mem.unshift(m);c.mem.length=Math.min(14,c.mem.length)
  c.trust=clamp(c.trust+m.delta,-4,8)
  return true
 }
 const story=(line,delta)=>({id:++w.sequence,line,delta,day:day(),hop:0})
 // Sight, first contact, escalation and rescue use the same neighbourhood clock.
 g.med=w.bandages??2
 g.blood=w.blood!==false
 g.debris=[];g.stains=[]
 const nearby=(c,d)=>dist(c,p)<d&&g.clear(p,c,1.43)
 const facing=(c,o)=>((o.x-c.x)*sin(c.a)+(o.z-c.z)*cos(c.a))/Math.max(.001,dist(c,o))
 function call(c,line,seconds,danger=false){
  c.line=line;c.since=w.time;c.lookUntil=w.time+seconds
  g.address={c,line,end:c.lookUntil,danger}
  c.a=Math.atan2(p.x-c.x,p.z-c.z)
 }
 g.speaker=()=>g.address&&g.address.end>w.time&&!g.address.c.dead&&nearby(g.address.c,10)?g.address.c:null
 // Rank reachable escape routes by distance gained, cover and initial direction.
 function escapeRoute(c,source){
  const open=grids[c.level],threat=dist(c,source)
  let best=-Infinity,goal=sites[c.home]
  for(let i=0;i<12;i++){
   const a=i*TAU/12+c.id*.39,d=i%2?9:14
   const x=Math.round(c.x+sin(a)*d),z=Math.round(c.z+cos(a)*d)
   if(x< -30||x>30||z<0||z>68||!open[key(x,z)])continue
   const point={x,z},gain=dist(source,point)-threat
   if(gain<1)continue
   const score=gain+(g.clear(source,point,1.1)?0:8)-d*.2
   if(score>best){best=score;goal=point}
  }
  return goal
 }
 function alarm(c,source=p){
  if(c.age<18){shelter(c);return}
  if(!(c.replan>w.time)){
   c.escape=escapeRoute(c,source);c.replan=w.time+2.5;c.step=null
  }
  c.until=0;c.helping=null;c.care=0
  c.panicUntil=w.time+(c.trait==='óvatos'?22:12)
 }
 g.frighten=alarm
 function dispatch(c){
  if(c.hp>=80||c.dead||c.age<18||living().some(o=>o.helping===c.id))return
  const helpers=living().filter(o=>o!==c&&o.age>=18&&o.age<68&&o.hp>=80&&o.helping==null&&
   (o.job===2||o.trait==='segítőkész'||o.mate===c.id)&&!(o.panicUntil>w.time||o.hands>w.time||o.stopped>w.time))
  const h=helpers.sort((a,b)=>dist(c,a)-dist(c,b))[0]
  if(!h)return
  h.helping=c.id;h.care=0;h.step=null;h.until=h.lookUntil=0
  h.line='I am coming! Stay with me!';h.since=w.time
  log(h.name+' segítséget indult nyújtani. Sérült: '+c.name+'.')
 }
 function aid(h,dt){
  if(h.helping==null)return null
  const c=person(h.helping)
  if(!c||c.dead||c.hp>=80||h.hp<65){h.helping=null;h.care=0;return null}
  if(dist(c,h)>1.65||!g.clear(h,c)){h.care=0;return c}
  h.care+=dt;h.a=Math.atan2(c.x-h.x,c.z-h.z)
  h.walk=h.dance=h.here=false;c.stopped=w.time+.35
  if(h.care>=2.4){
   c.hp=Math.min(100,c.hp+55);c.panicUntil=0;c.stopped=0
   c.friends[h.id]=h.friends[c.id]=(c.friends[h.id]||0)+3
   h.helping=null;h.care=0;h.line='You are safe now.';h.since=w.time
   log(h.name+' elsősegélyt nyújtott. '+c.name+' jobban van.')
  }
  return h
 }
 function shelter(c){
  c.hiddenUntil=w.time+24;c.here=false;c.until=0
  c.level=sites[c.home].level;c.x=sites[c.home].x;c.z=sites[c.home].z;c.step=null
 }
 g.observe=dt=>{
  const armed=!g.holstered&&g.weapon!==0
  const visible=living().filter(c=>c.level===p.level&&nearby(c,18))
  const cam=g.camera()
  let target=null,nearest=Infinity
  if(armed)for(const c of visible){
   const dx=c.x-cam.x,dz=c.z-cam.z,d=dx*sin(cam.a)+dz*cos(cam.a)
   const across=Math.abs(dx*cos(cam.a)-dz*sin(cam.a)),y=cam.y+(cam.pitch-.085*.5625/cam.f)*d
   if(d<.1||d>=nearest||across>.45+.012*d||y<.12||y>2.04||!g.clear(cam,c,1.43))continue
   nearest=d;target=c
  }
  g.focused=target
  for(const c of visible){
   const sees=facing(c,p)>.15||dist(c,p)<1.65
   if(c===target&&sees){
    if(c.age<18){shelter(c);continue}
    if(!c.exposure)c.lookUntil=w.time+.26
    c.exposure=(c.exposure||0)+dt
    if(c.exposure>.19&&!(c.warned>w.time)){
     c.warned=w.time+15;c.until=0;c.dance=false;c.walk=false;c.step=null
     const line=c.trust>=2?'Hey, it is me! Put it down!':c.trait==='lobbanékony'?'Get that weapon away from me!':'Please, do not shoot!'
     c.hands=w.time+1.9
     call(c,line,2.4,true)
     remember(c,story('fegyvert fogott rám',-2))
     for(const b of visible)if(b!==c&&dist(b,c)<6&&facing(b,c)>0&&g.clear(b,c)){
      if(b.age<18)shelter(b)
      else{alarm(b);b.line='Watch out! A weapon!';b.since=w.time}
     }
    }
   }else c.exposure=0
   if(c.hands&&(!armed||w.time>=c.hands)){
    c.hands=0
    if(armed)alarm(c)
    else call(c,'Okay. We can talk now.',2)
   }
  }
  if(g.town.folk.some(c=>!c.dead&&c.age>=18&&c.panicUntil>w.time&&nearby(c,9))&&!g.speaker()&&g.t>=(g.nextCry||0)){
   const b=visible.find(c=>c.age>=18&&c.panicUntil>w.time&&dist(c,p)<9)
   if(b){call(b,['Please, let me go!','I have a family! Please!','Do not hurt me!','Somebody help me!'][b.id%4],2.7,true);g.nextCry=g.t+5}
  }
  if(armed||g.speaker()||g.t<(g.nextHello||0)||g.t<.65)return
  const c=visible.filter(c=>c.age>=18&&c.helping==null&&dist(c,p)<5.5&&facing(p,c)>.36&&facing(c,p)>-.1&&!(c.panicUntil>w.time||c.greeted>w.time||c.stopped>w.time)).sort((a,b)=>dist(p,a)-dist(p,b))[0]
  if(!c)return
  const event=w.events.find(e=>e.day===day()&&e.level===p.level)
  const line=c.hp<65?'Help me! I am hurt.':
   c.mournUntil>w.time?'I miss '+c.mourning+'.':
   c.trust<0?'I heard about you. Stay back!':
   c.trust>1?'Good to see you! Want some tea?':
   c.dispute!=null?'Can you help me? I had a fight.':
   c.trait==='kíváncsi'?['What brings you to our district?','Which floor do you like best?','I have not seen you before. Who are you?'][c.id%3]:
   event&&hour()>=event.start&&hour()<event.end?'Are you going to '+event.name+'?':
   c.job===0?'Hi! Dinner is '+price()+' credits. Want some?':'Hey! Can we talk?'
  call(c,line,5);c.waveUntil=w.time+2.6;c.greeted=w.time+38;g.nextHello=g.t+7.5
 }
 function death(c){
  c.dead=day();c.fell=w.time;c.hands=0;c.walk=false;c.dance=false
  if(g.blood){
   for(let i=0;i<34;i++)g.debris.push({x:c.x,y:.9+random()*.8,z:c.z,vx:random()*7-3.5,vy:1+random()*5,vz:random()*7-3.5,life:2.5,limb:false})
   g.stains.unshift({x:c.x,z:c.z,size:1.7,life:60});if(g.stains.length>90)g.stains.pop()
   g.emitSparks({x:c.x,z:c.z,y:1.1},0x9b192c)
  }
  if(c.dispute!=null&&person(c.dispute))person(c.dispute).dispute=null
  const loss=story('megölte őt: '+c.name,-3)
  for(const b of living()){
   if(b.age<18){if(dist(c,b)<12)shelter(b);continue}
   if(dist(b,c)<14&&g.clear(c,b)&&facing(b,c)>-.15){remember(b,loss);alarm(b)}
   if(b.mate===c.id||b.parents.includes(c.id)||c.parents.includes(b.id)){
    b.mourning=c.name;b.mournUntil=w.time+288
    if(b.mate===c.id){b.mate=null;b.due=null}
   }
  }
  c.mate=null;c.due=null
  log(c.name+' meghalt a támadásban. A környék gyászol.')
  g.say(c.name+' meghalt',2)
 }
 g.injure=(c,amount,at,kind)=>{
  if(c.dead||c.age<18)return
  const side=(at.x-c.x)*cos(c.a)-(at.z-c.z)*sin(c.a)
  const part=at.y<.8?(side<0?'legL':'legR'):at.y<1.6&&Math.abs(side)>.28?(side<0?'armL':'armR'):'body'
  const shock=kind===5
  c.hp=Math.max(0,c.hp-amount);g.hit=.14;c.hands=0;c.lookUntil=0;c.exposure=0
  alarm(c);c.stopped=w.time+(shock?1.8:.22)
  if(kind===3){c.burning=Math.max(c.burning||0,w.time+5);c.burnNext=w.time}
  if(!(c.hurtUntil>w.time)){
   remember(c,story('megtámadott',-3));c.hurtUntil=w.time+12
   call(c,kind===3?'I am on fire! Please help me!':'Help! I am hit!',1.6,true)
  }
  if(g.blood&&!shock){
   const drop=(limb,y,part='')=>g.debris.push({x:at.x,y,z:at.z,vx:random()*5-2.5,vy:2+random()*4,vz:random()*5-2.5,life:limb?16:2.2,limb,part,angle:random()*6.28,spin:random()*15-7.5})
   for(let i=0;i<30;i++)drop(false,at.y)
   c.bleed=w.time+4;c.trail=w.time
   const limb=kind===4&&amount>=65?(side<0?'armL':'armR'):part
   if(limb!=='body'&&[1,2,4].includes(kind)&&!c[limb]){
    c[limb]=true;drop(true,at.y,limb)
   }
   if(g.debris.length>125)g.debris.splice(0,g.debris.length-125)
   g.stains.push({x:c.x,z:c.z,size:c.hp?.46:1.24,life:40})
   if(g.stains.length>90)g.stains.shift()
  }
  if(!c.hp)death(c);else dispatch(c)
 }
 g.mend=c=>{
  if(!c||c.dead||c.age<18||c.hp>=100||!nearby(c,3.5)||!g.med)return false
  g.med--;c.hp=Math.min(100,c.hp+45);c.stopped=0;c.panicUntil=0
  remember(c,story('ellátta a sebeimet',1));call(c,'Thanks for helping me.',2);return true
 }
 g.tickEffects=dt=>{
   for(const c of living())if(c.age>=18&&c.burning>w.time&&c.burnNext<=w.time){
    c.burnNext=w.time+.72;c.hp=Math.max(0,c.hp-5);alarm(c)
    if(!(c.hurtUntil>w.time)){c.hurtUntil=w.time+2;call(c,'I am on fire! Please help me!',2.4,true)}
    if(!c.hp)death(c)
   }
  if(g.blood)for(const c of living())if(c.level===p.level&&c.age>=18&&c.bleed>w.time&&c.walk&&c.trail<=w.time){
   c.trail=w.time+.23;g.stains.push({x:c.x,z:c.z,size:.13+random()*.13,life:16})
   if(g.stains.length>80)g.stains.shift()
  }
  g.debris=g.debris.filter(o=>{
   o.vy-=dt*10;o.x+=o.vx*dt;o.z+=o.vz*dt;o.y+=o.vy*dt;o.angle=(o.angle||0)+(o.spin||0)*dt
   if(o.y<.055){o.y=.055;o.vx=o.vz=o.vy=0;if(!o.limb)o.life=Math.min(o.life,.14)}
   return (o.life-=dt)>0
  })
  g.stains=g.stains.filter(o=>(o.life-=dt)>0)
 }
 g.witness=(where,radius,line,delta)=>{
  if(delta<0&&w.time<(w.nextAlarm||0))return
  for(const c of living())if(c.age<18&&c.level===p.level&&dist(c,where)<radius)shelter(c)
  for(const s of sites)if(s.level===p.level&&dist(s,where)<radius+6)s.danger=w.time+42
  const nearby=living().filter(c=>c.level===p.level&&c.age>=18&&dist(c,where)<radius&&g.clear(where,c))
  if(!nearby.length)return
  const event=story(line,delta)
  for(const c of nearby){
   remember(c,event)
   if(delta<0){c.hands=0;c.lookUntil=0;alarm(c,where);c.line=['Run!','Please! Leave us alone!','Get down!','Help! Someone help!'][c.id%4];c.since=w.time}
  }
  if(delta<0){w.nextAlarm=w.time+9;g.say('Szemtanúk · '+nearby.length+'  /  '+nearby[0].name,2)}
 }
 g.gossip=(a,b)=>{
  const m=a.mem.find(e=>e.hop<2&&e.day>=day()-3&&!e.private&&!b.seen?.includes(e.id)&&!b.mem.some(v=>v.id===e.id))
  if(!m||a.dispute===b.id)return false
  const delta=m.delta<0?(b.trait==='kíváncsi'?0:-1):1
  const line=m.line==='vacsorát adott nekem'?'megosztotta a vacsoráját vele: '+a.name:m.line==='támogatta a tervemet'?'segített neki: '+a.name:m.line
  remember(b,{...m,line,via:a.name,hop:m.hop+1,delta})
  const news=m.line.includes('fegyvert')?'pointed a gun at someone':m.line.includes('megölte')?'killed someone':m.line.includes('vacsor')?'shared some food':m.delta<0?'hurt someone':'helped a friend'
  a.line=(m.hop?'I heard the stranger ':'I saw it. The stranger ')+news+'.'
  b.line=delta===0?'I will ask.':delta<0?'I will stay away.':'Good. We need friends.'
  return true
 }
 g.socialChoice=(c,choice)=>{
  if(c.age<18)return 'I am busy.'
  if(choice==='apology'){
   if(!c.mem.some(m=>m.delta<0)||c.apology===day())return 'Let it go.'
   c.apology=day();c.panicUntil=0
   remember(c,{...story('bocsánatot kért',1),private:true})
   return c.trust<0?'I need time.':'Okay. Let us start again.'
  }
  if(choice==='fund'){
   if(c.fund>=30)return 'I have enough now!'
   if(w.credits<10)return 'I need ten credits.'
   if(c.donation===day())return 'You helped me today. Thanks!'
   c.donation=day();w.credits-=10;c.fund+=10
   remember(c,story('támogatta a tervemet',1))
   if(c.fund===30){
    log(c.name+' összegyűjtötte az indulótőkét. Terv: '+c.goal+'.')
    w.stock=Math.min(48,w.stock+6)
    return 'I have enough! I gave six meals to the market.'
   }
   return 'Thanks! I have '+c.fund+' credits. I need thirty.'
  }
  if(choice==='peace'){
   const other=person(c.dispute)
   if(!other||other.dead)return 'We are fine.'
   if(c.trust<2)return 'I do not know you well enough.'
   c.dispute=other.dispute=null;c.friends[other.id]=other.friends[c.id]=3
   const event=story('kibékített két szomszédot',1)
   remember(c,event);remember(other,event);log(c.name+' és '+other.name+' kibékültek.')
   return 'We talked. We are friends again.'
  }
  if(choice==='secret'){
   if(c.trust<3)return 'I only tell my friends.'
   c.confided=true;return c.secret
  }
  return c.mem.slice(0,3).map(m=>m.day+'. nap · '+(m.via?m.via+' mesélte':'Saját emlék')+' · '+m.line).join('\n')||'Még nem hallottam rólad.'
 }
 function born(name,age,parents=[]){
  const id=w.serial++,job=id%6,home=parents.length?person(parents[0]).home:6+id%2
  const site=parents.length?sites[home]:sites[id<6?0:job]
  const c={id,name,age,parents,home,job,limit:72+Math.floor(random()*20),cash:25+id%7,trust:0,until:0,history:[],friends:{},mate:null,
   x:site.x+id%3*1.3-1.3,z:site.z+(id%5-2),a:Math.PI,civil:true,flash:0,uniform:[gold,ice,0x68ff93,pink,0xff8844,0xa69bff][job]}
  identity(c);w.folk.push(c);return c
 }
 if(!raw){
  names.forEach((name,i)=>born(name,i===22?79:22+(i*7)%41))
  person(22).limit=80
  person(0).x=1;person(0).z=6
  person(1).mate=2;person(2).mate=1;person(2).home=person(1).home
  person(1).due=2
  log('Bori és Soma gyereket várnak. Este a Fényklubban ünnepelnek.')
 }
 g.holstered=true;g.dash=0;g.scanUntil=0;g.scan=null;g.pulseScan=[];g.town=w;g.sites=sites;g.clock=clock;g.residents=living;g.personById=person
 g.actors=[];g.crowd=[];g.locals=[];g.items=[];g.incident={state:'done'}
 if(w.pos){p.x=w.pos.x;p.z=w.pos.z;p.a=w.pos.a;g.fps=w.pos.fps}
 const newcomers='Kende Zoé Tamás Ilka Raul Csenge Luca Máté Nelli Ábel Fanni Zalán Zoja Leó Lujza Emese Zsolt Dalma Vili Karina Milán Szofi Erik Dóra'.split(' ')
 if(!w.expanded){
  newcomers.forEach((name,i)=>{
   const c=born(name,20+(i*11)%42),floor=i<12?1:2
   const site=sites[(floor===1?8:12)+i%4]
   Object.assign(c,{level:floor,base:floor,home:floor===1?11:15,work:(floor===1?8:12)+i%3,
    x:site.x+(i%3-1)*1.4,z:site.z+(Math.floor(i/4)%3-1)*1.55})
  })
  w.expanded=true
  log('Megnyílt a Neonárkád és a Tetőkert. A két lift mindhárom szinten megáll.')
 }
 const maps=[g.map,highCity(1),highCity(2)]
 g.levelNames=['Ködpiac','Neonárkád','Tetőkert']
 g.lifts=[{x:-4,z:5,name:'Déli lift'},{x:5,z:60,name:'Északi lift'}]
 g.lift=()=>g.lifts.find(a=>dist(a,p)<2.8)
 g.enterLevel=level=>{
  p.level=level;g.map=maps[level];g.swapWalls(g.map.walls.filter(o=>o.z<78))
  g.address=g.pair=null;g.actors=[];g.debris=[];g.stains=[];g.thrown=[];g.flames=[]
  g.pulse=null;g.paint=[];g.shots=[];g.sparks=[];g.focused=null
  p.y=p.vy=0;p.grounded=true
 }
 g.enterLevel(w.pos?.level===1||w.pos?.level===2?w.pos.level:0)
 const key=(x,z)=>Math.round(x)+31+63*Math.round(z)
 const fields=new Map()
 const grids=maps.map(m=>{
  const grid=new Uint8Array(63*69)
  const walls=m.walls.filter(o=>o.z<78)
  for(let z=0;z<69;z++)for(let x=-30;x<=30;x++)grid[key(x,z)]=!walls.some(a=>Math.abs(a.x-x)<a.w/2+.33&&Math.abs(a.z-z)<a.d/2+.33)
  return grid
 })
 function field(goal,level=0){
  const open=grids[level]
  let k=key(clamp(goal.x,-30,30),clamp(goal.z,0,68))
  if(!open[k])k=[1,-1,63,-63,2,-2,126,-126].map(n=>n+k).find(n=>open[n])
  if(k==null)return null
  const hash=k+level*open.length
  if(fields.has(hash))return fields.get(hash)
  const next=new Int16Array(open.length),q=[k];next.fill(-1);next[k]=k
  for(let i=0;i<q.length;i++){
   const j=q[i]
   for(const n of [j+1,j-1,j+63,j-63])if(open[n]&&next[n]<0){next[n]=j;q.push(n)}
  }
  if(fields.size>=220)fields.delete(fields.keys().next().value)
  fields.set(hash,next);return next
 }
 // People weigh friends, rivals, interests, bustle and recent danger.
 function leisure(c,h){
  const slot=day()*10+(h<18?0:1)
  if(c.outSlot===slot)return c.outVenue
  const candidates=c.base===1?[8,9,10,3,4,12]:c.base===2?[12,13,14,5,9]:[3,4,5,8,10,12,13]
  let pick=candidates[0],best=-Infinity
  for(const i of candidates){
   let score=2*sin((slot+4)*(c.id+1)+i*1.37)
   if(sites[i].level===c.level)score+=1.5
   if(c.job===3&&[3,10,14].includes(i)||c.job===5&&[5,12].includes(i))score+=2
   if(c.trust>2&&dist(sites[i],p)<12)score+=3
   if(c.trust<0&&dist(sites[i],p)<14)score-=6
   if(sites[i].danger>w.time)score-=12
   if(sites[i].eventDay===day())score+=7
   for(const other of w.folk)if(other!==c&&!other.dead&&other.dest===i){
    score+=other.id===c.dispute?-8:other.id===c.mate?6:c.friends[other.id]>=3?1.2:c.trait==='társaságkedvelő'?.25:-.3
   }
   if(score>best){best=score;pick=i}
  }
  c.outSlot=slot;c.outVenue=pick
  return pick
 }
 function destination(c){
  const h=Math.floor((w.time+288-(c.id%6)*1.45)/12)%24
  const event=w.events.find(e=>e.day===day()&&e.level===c.level)
  if(event&&h>=event.start&&h<event.end&&c.age>=6&&c.age<68)return event.site
  if(c.panicUntil>w.time)return c.home
  if(c.hp<65)return 2
  if(c.until>w.time)return c.order
  if(h<6||h>=23)return c.home
  if(c.age<6)return c.home
  if(c.age<18)return h<18?5:c.home
  if(c.base&&h<8)return c.base===1?10:12
  if(h<8)return 4
  if(c.work!=null&&h<15&&c.age<68)return c.work
  if(h<22&&(c.base||h>=18&&c.id%3===0))return leisure(c,h)
  if(c.age>=68&&h<15)return 5
  if(h<15&&c.age<68)return c.job
  if(h<18&&c.trait==='társaságkedvelő'&&c.job!==0)return 4
  if(h<18)return c.job!==0&&c.id%4===3?4:0
  if(h<22&&c.dispute!=null&&c.id>c.dispute)return 4
  if(h<22)return c.age>=68?5:c.mate!=null?3:(c.id+day())%3===0?5:3
  return 4
 }
 function walk(c,dt){
  if(c.frozen>w.time){c.walk=c.dance=c.here=false;return}
  if(c.hiddenUntil>w.time||c.hands>w.time||c.stopped>w.time||(c.lookUntil>w.time&&!(c.panicUntil>w.time))){
   c.walk=c.dance=c.here=false;c.a=Math.atan2(p.x-c.x,p.z-c.z);return
  }
  if(c.hands&&c.hands<=w.time){c.hands=0;alarm(c)}
  const patient=aid(c,dt)
  if(patient===c)return
  const fleeing=c.panicUntil>w.time&&c.escape
  const dest=patient||fleeing?-2:destination(c),site=dest===-1?p:sites[dest]
  let goal=patient||fleeing||(dest===-1?p:{x:site.x+(c.id%5-2),z:site.z+(Math.floor(c.id/5)%5-2)})
  const targetLevel=patient?patient.level:fleeing?c.level:site.level
  const crossing=targetLevel!==c.level
  if(crossing){
   const [a,b]=g.lifts
   goal=dist(c,a)+dist(a,goal)<=dist(c,b)+dist(b,goal)?a:b
   if(dist(c,goal)<.8){
    c.level=targetLevel;c.step=null;c.walk=c.here=c.dance=false;c.stopped=w.time+.65
    return
   }
  }
  c.dest=dest
  const k=key(c.x,c.z),j=field(goal,c.level)?.[k]
  c.walk=j!=null&&j>=0&&j!==k&&(dest!==-1||dist(c,p)>1.9)
  c.here=dest>=0&&dist(c,site)<3.35
  if(c.here&&dest===2&&c.hp<100)c.hp=Math.min(100,c.hp+dt*4)
  c.dance=c.here&&[3,10,14].includes(dest)&&hour()>=18
  if(c.walk){
   // Finish the current grid edge before turning at a corner.
   if(!c.step||dist(c,c.step)<.01)c.step={x:j%63-31,z:Math.floor(j/63)}
   const a=Math.atan2(c.step.x-c.x,c.step.z-c.z),m=Math.min(dist(c,c.step),dt*((c.legL||c.legR)?.55:1)*(patient?4.8:c.panicUntil>w.time?5.4:dest===-1?4:2.55))
   c.a=a;c.x+=sin(a)*m;c.z+=cos(a)*m
  }else{
   c.step=null
   if(dist(c,p)<3)c.a=Math.atan2(p.x-c.x,p.z-c.z)
   else if(c.dance)c.a=sin(w.time*3+c.id)
  }
 }
 const price=()=>clamp(12-Math.floor(w.stock/3),4,12)
 g.price=price
 function morning(){
  for(const c of living()){
   if(day()%4===0)c.age++
   if(c.age>=c.limit){
    if(c.dispute!=null&&person(c.dispute))person(c.dispute).dispute=null
    c.dead=day();log(c.name+' '+c.age+' éves korában elhunyt.')
    if(c.mate!=null){const other=person(c.mate);other.mate=null;other.due=null}
    continue
   }
   if(c.due&&day()>=c.due&&c.mate!=null){
    const partner=person(c.mate),id=w.serial
    const baby=born(['Luca','Zénó','Eszter','Marci','Hédi','Erik','Lili','Dani'][id%8]+(id>=32?' '+id:''),0,[c.id,c.mate])
    log(c.name+' és '+partner.name+' gyermeke megszületett. A neve '+baby.name+'.')
    c.due=null;c.children=(c.children||0)+1
   }
  }
  w.folk=w.folk.filter(c=>!c.dead||day()-c.dead<12||w.folk.some(o=>!o.dead&&o.parents.includes(c.id)))
  w.stock=Math.min(48,w.stock+3)
 }
 function meet(a,b){
  a.a=Math.atan2(b.x-a.x,b.z-a.z);b.a=a.a+Math.PI
  const n=(a.friends[b.id]||0)+1
  a.friends[b.id]=b.friends[a.id]=n
  const exchange=[
   ['Do you have any food?',w.stock?'Yes. It costs '+price()+' credits.':'Sorry, we sold it all.'],
   ['Did you work late?','Yes. The roof still leaks.'],
   ['How is your friend?','Better. He can go home soon.'],
   ['One more song?','Only if you dance with me!'],
   ['More tea?','Yes. Let me pay this time.'],
   ['Are the flowers growing?','Yes, even the purple ones!']
  ][a.dest]||['See you tomorrow?','Sure. Meet me at the tea shop.']
  if(a.age>=18&&b.age>=18&&dist(a,p)<11&&a.until<=w.time&&b.until<=w.time)g.pair={a,b,time:w.time}
  const lines=n%3===0?['Any plans tonight?','There is music at the club.']:n%3===2?['How are you, '+b.name+'?',b.mate!=null?'Good! '+person(b.mate)?.name+' says hi.':b.cash<10?'I only have '+b.cash+' credits left.':'I slept well for once.']:exchange
  a.line=lines[0];b.line=lines[1];a.since=w.time;b.since=w.time+2.4
  if(a.dispute===b.id){
   a.line='You still owe me money!';b.line='You said you would pay!'
   g.pair=null;return
  }
  if(n===4&&a.age>=18&&b.age>=18&&a.mate!==b.id&&a.dispute==null&&b.dispute==null&&[a,b].some(c=>c.trait==='lobbanékony')){
   a.dispute=b.id;b.dispute=a.id;log(a.name+' és '+b.name+' összevesztek egy műszak miatt.')
   a.line='I did your work!';b.line='I paid you!';g.pair=null;return
  }
  if(g.gossip(a,b))g.pair=null
  else if(g.gossip(b,a)){b.since=w.time;a.since=w.time+2.4;g.pair=null}
  if(n===3)log(a.name+' és '+b.name+' összebarátkoztak.')
  const eligible=c=>c.age>=20&&c.age<54&&c.mate==null
  const family=c=>[c.id,...c.parents,...c.parents.flatMap(id=>person(id)?.parents||[])]
  if(n>=6&&eligible(a)&&eligible(b)&&!family(a).some(id=>family(b).includes(id))&&random()<.24){
   a.mate=b.id;b.mate=a.id;b.home=a.home;log(a.name+' és '+b.name+' összeköltöztek.')
  }else if(a.mate===b.id&&a.age<46&&b.age<46&&!a.due&&!b.due&&!a.children&&!b.children&&living().length<62&&random()<.18){
   a.due=day()+3;log(a.name+' és '+b.name+' gyereket várnak.')
  }
 }
 function social(){
  const all=living(),arrived=all.filter(c=>c.here&&c.dest>=0)
  for(const c of arrived){
   if(c.age>=18&&c.age<68&&(c.work??c.job)===c.dest&&hour()>=8&&hour()<15&&c.paid!==day()){
    c.paid=day();c.cash+=15
    if(!c.job||c.job===5)w.stock=Math.min(48,w.stock+3)
   }
   if(c.age>=18&&c.dest===0&&c.job!==0&&c.bought!==day()&&c.cash>=price()&&w.stock){
    const seller=arrived.find(s=>!s.job&&s.age>=18)
    if(seller){
     const cost=price();c.cash-=cost;seller.cash+=cost;w.stock--;c.bought=day()
     c.line='Thanks! Here are '+cost+' credits.';c.since=w.time
     if(!w.lastSale||w.time-w.lastSale>12){log(c.name+' vacsorát vett. Eladó: '+seller.name+' · '+cost+' ₡');w.lastSale=w.time}
    }
   }
   if(c.age<6||c.since>w.time-9||[6,7,11,15].includes(c.dest))continue
   const b=arrived.find(o=>o.age>=6&&o!==c&&o.dest===c.dest&&dist(c,o)<3.1&&!(o.since>w.time-9))
   if(b)meet(c,b)
  }
 }
 g.advanceTown=seconds=>{
  while(seconds>1e-8){
   const dt=Math.min(.25,seconds),old=day(),slot=Math.floor(w.time/3)
   w.time+=dt;seconds-=dt
   if(day()!==old){
    morning()
    w.events=[]
    const levels=[0,1,2],level=levels[(day()+w.serial)%3],eventSites=[3,10,14],site=eventSites[level]
    const kinds=['Éjszakai piaci koncert','Neonárkád utcafesztivál','Tetőkerti csillagest']
    w.events.push({day:day(),level,site,start:18,end:22,name:kinds[level]})
    sites[site].eventDay=day();log('Ma este · '+kinds[level]+'. Helyszín: '+sites[site].name+'.')
   }
   for(const c of w.folk)if(!c.dead)walk(c,dt)
   if(Math.floor(w.time/3)!==slot){social();for(const c of living())if(c.hp<65)dispatch(c)}
  }
 }
 g.describe=c=>c.age<18?'gyerek':c.age>=68?'nyugdíjas':jobs[c.job]
 g.activity=c=>c.frozen>w.time?'időzár':c.helping!=null?c.care?'ellátást ad':'segíteni siet':c.dest===-2&&!(c.panicUntil>w.time)?'pihen':c.hands>w.time?'feltartotta a kezét':c.mournUntil>w.time?'gyászol':c.panicUntil>w.time?'menekül':c.dest===-1?'veled tart':!c.here?'úton · '+sites[c.dest].name:c.dance?'táncol':[6,7,11,15].includes(c.dest)?'otthon':c.paid===day()&&c.dest===(c.work??c.job)&&hour()<15?'dolgozik':c.dest>=8?sites[c.dest].name:['vásárol','szerel','vizsgálaton van','próbál','teázik','sétál'][c.dest]
 const focus=c=>dist(p,c)-2*cos(Math.atan2(c.x-p.x,c.z-p.z)-p.a)
 g.neighbor=()=>living().filter(c=>c.age>=6&&!(c.hiddenUntil>w.time)&&dist(c,p)<3.4&&g.clear(p,c)).sort((a,b)=>focus(a)-focus(b))[0]
 g.drill=()=>{
  if(g.actors.some(o=>o.hp>0)){g.actors=[];g.say('Drónpróba vége');return}
  g.actors=[]
  for(const offset of [0,-.55,.55]){
   for(let d=9;d>=3;d--){
    const a=p.a+offset,x=p.x+sin(a)*d,z=p.z+cos(a)*d
    if(Math.abs(x)>31||z<0||z>68||g.floor(x,z)||!g.clear(p,{x,z}))continue
    g.actors.push({x,z,y:0,a:a+Math.PI,drone:true,hp:70,stun:0,cool:1,flash:0,alert:true});break
   }
  }
  g.say(g.actors.length?'Drónpróba · hárítsd el őket!  Y · leállítás':'Fordulj egy nyílt tér felé!',3)
 }
 g.droneTick=(o,dt)=>{
  if(o.stun>0)return
  o.a=Math.atan2(p.x-o.x,p.z-o.z)
  const d=dist(o,p)
  if(d>1.3)g.move(o,sin(o.a)*dt*1.65,cos(o.a)*dt*1.65)
  else if(o.cool<=0&&g.clear(p,o)&&p.y<1.6){
   g.red=.23;g.noise('hurt');o.cool=1.5;g.strikes++
   if(g.strikes>=3){g.actors=[];g.say('Három találat · a próba véget ért')}
   else g.say('Dróntalálat · '+g.strikes+' / 3')
  }
 }
 g.townAction=k=>{
  if(k==='KeyQ'){
   if(g.scanUntil>w.time){g.say('A visszhangszkenner töltődik · '+Math.ceil(g.scanUntil-w.time)+' mp');return true}
   g.scanUntil=w.time+18;g.scan={x:p.x,z:p.z,level:p.level,time:g.t};g.pulseScan=[]
   for(const c of living())if(c.level===p.level&&c.age>=18&&dist(c,p)<23&&!c.hiddenUntil){
    c.scanUntil=w.time+7;g.pulseScan.push({id:c.id,x:c.x,z:c.z,level:c.level})
   }
   const curious=g.pulseScan.map(x=>person(x.id)).filter(c=>c.trait==='kíváncsi'||c.trust>1).length
   g.say('VISSZHANG · '+g.pulseScan.length+' lakó · '+curious+' kíváncsi · Q tölti',4)
   return true
  }
  if(k==='KeyX'){
   if(g.dash>0){g.say('Lökéshullám töltődik · '+Math.ceil(g.dash)+' mp');return true}
   const a=p.a,old={x:p.x,z:p.z},stepDistance=2.8
   for(let i=1;i<=8;i++)g.move(p,sin(a)*stepDistance/8,cos(a)*stepDistance/8)
   g.dash=7;g.noise('emp');g.scan={x:old.x,z:old.z,level:p.level,time:g.t}
   g.say('FÁZISKITÖRÉS · '+Math.round(Math.hypot(p.x-old.x,p.z-old.z))+' m',2)
   for(const c of living())if(c.level===p.level&&dist(c,p)<4&&c.age>=18&&!g.clear(old,c))g.frighten(c,old)
   return true
  }
  if(k==='KeyR'&&g.lift()&&g.holstered){
   g.enterLevel((p.level+2)%3);g.say(g.levelNames[p.level]);return true
  }
  if(k==='KeyG'&&g.lift()){
   g.enterLevel((p.level+1)%3);g.say(g.levelNames[p.level]);return true
  }
  if(k==='KeyK'){
   g.blood=w.blood=!g.blood;g.debris=[];g.stains=[]
   g.say(g.blood?'Véres effektek bekapcsolva':'Véres effektek kikapcsolva');return true
  }
  if(k==='KeyH'){
   const c=g.neighbor()
   if(!g.mend(c))g.say(g.med?'Menj közelebb egy sérülthöz!':'Elfogyott a kötszer.')
   return true
  }
  if(k==='KeyY'){g.strikes=0;g.drill();return true}
  if(k==='KeyL'){g.holstered=!g.holstered;g.say(g.holstered?'Fegyver eltéve':'Fegyver kézben');return true}
  if(k==='Digit1'||k==='Digit2')g.holstered=false
  if(k==='KeyJ'||k==='Tab'){g.mode=k==='Tab'?'atlas':'gazette';return true}
  if(k==='KeyE'){
   const c=g.speaker()||g.neighbor()
   if(c&&(c.hands>w.time||c.panicUntil>w.time)){g.say('Előbb tedd el a fegyvert, és várj egy kicsit!');return true}
   if(c){g.guest=c;g.mode='visit'}else g.say('Menj közelebb egy lakóhoz!')
   return true
  }
  if(k==='KeyG'){
   const site=sites.find(s=>dist(s,p)<4)
   if(!site)g.say('A térképen keresd a helyszíneket!')
   else if(site.i>=8){
    if(site.i===9||site.i===12){w.credits+=15;g.advanceTown(24);g.say('Kétórás műszak · +15 ₡')}
    else if([11,15].includes(site.i)){g.advanceTown(72);g.say('Hat órát aludtál.')}
    else{
     const group=living().filter(c=>c.here&&c.dest===site.i&&c.age>=18&&c.partyDay!==day())
     if(!group.length)g.say('Most nincs új társaság a közelben.')
     else{for(const c of group){c.trust=Math.min(8,c.trust+1);c.partyDay=day()}g.say('Közös program · '+group.length+' új beszélgetés');log(site.name+' · együtt töltöttél egy órát a helyiekkel.');g.advanceTown(12)}
    }
   }
   else if(!site.i){
    const seller=living().find(c=>!c.job&&c.age>=18&&c.dest===0&&c.here)
    if(!seller||!w.stock||w.credits<price())g.say(!seller?'Az árus távol van.':!w.stock?'Elfogyott a vacsora.':'Kevés a kredited.')
    else{const cost=price();seller.cash+=cost;w.credits-=cost;w.stock--;w.bag++;g.say(seller.name+' · Vacsora a táskádban · E: megkínálás')}
   }else if(site.i===1){
    g.advanceTown(36);w.credits+=18;log('Besegítettél a műhelyben. +18 ₡');g.say('Három óra munka · +18 ₡')
   }else if(site.i===2){g.med=2;g.say('A klinikán feltöltötted a kötszerkészleted.')}
   else{g.advanceTown(site.i>=6?72:12);g.say(site.i>=6?'Hat órát pihentél.':'Eltelt egy óra.')}
   return true
  }
  return ['KeyF','KeyT','KeyB'].includes(k)
 }
 g.invite=(c,order)=>{
  if(c.dead||c.age<18||!['follow','club','tea','stay','garden','arcade','bar'].includes(order))return false
  if(order==='stay'){c.until=0;return true}
  if(c.trust<1||c.panicUntil>w.time)return false
  c.order={follow:-1,club:3,tea:4,garden:12,arcade:8,bar:10}[order];c.until=w.time+48;c.step=null
  log(c.name+(order==='follow'?' veled tart.':' úti célja · '+sites[c.order].name));return true
 }
 g.outing=(pair,action,speech)=>{
  const {a,b,time}=pair
  if(a.dead||b.dead||a.lookUntil>w.time||b.lookUntil>w.time||a.panicUntil>w.time||b.panicUntil>w.time||w.time-time>7||a.until>w.time||b.until>w.time||dist(a,b)>4)return false
  a.line=speech.slice(0,115);a.since=w.time;b.since=w.time+3
  const place={tea:4,club:3,garden:12,arcade:8,bar:10}[action]
  if(place&&a.dest!==place&&a.friends[b.id]>=2&&hour()>=15&&hour()<22){
   for(const c of [a,b]){c.order=place;c.until=w.time+36;c.step=null}
   b.line='Sure! Let us go!'
   log(a.name+' és '+b.name+' közös programja · '+sites[place].name)
  }else b.line=place?'I want to stay here.':'Tell me more!'
  return true
 }
 g.offer=c=>{
  if(c.age<2||!w.bag||c.gift===day())return false
  w.bag--;c.gift=day();remember(c,story("vacsorát adott nekem",1));log('Megosztottad a vacsorádat vele: '+c.name+'.');return true
 }
 g.save=()=>JSON.stringify({...w,bandages:g.med,pos:{level:p.level,x:p.x,z:p.z,a:p.a,fps:g.fps}})
 g.advanceTown(.01)
 return g
}
function drawTown(r,g){
  for(const c of g.town.folk)if(!c.dead&&c.age>=18&&c.level===g.p.level&&c.burning>g.town.time){
   for(let j=0;j<7;j++){
    const phase=(g.t*2.7+j*.19+c.id*.07)%1
    const sway=sin(g.t*9+j*2+c.id)*(.11+phase*.14)
    r.orb(c.x+sway,.48+phase*1.55,c.z+cos(g.t*7+j+c.id)*.09,.075*(1-phase*.58),j%3===0?0xffef79:j%3===1?0xff7a22:0xf83c21)
   }
   r.orb(c.x,1.03,c.z,.29,0x632626)
  }
 if(g.blood){
  for(const s of g.stains){
   r.box(s.x,.042,s.z,s.size,.012,s.size*.76,0x8c0924,s.x)
   for(let j=1;j<=4;j++)r.box(s.x+sin(j*3.71)*s.size*.57,.045,s.z+cos(j*3.71)*s.size*.57,s.size*.27,.013,s.size*.22,0xab0a24,j)
  }
  for(const o of g.debris){
   if(o.limb)r.box(o.x,o.y+.05,o.z,.19,.18,.62,0x852435,o.life*3)
   else r.orb(o.x,o.y,o.z,.032,0xbc0520)
  }
 }
 const w=g.town
 for(const a of g.lifts){
  const color=[ice,pink,gold][g.p.level]
  for(let i=0;i<16;i++)r.box(a.x+1.6*sin(i*TAU/16),.06,a.z+1.6*cos(i*TAU/16),.58,.08,.14,color,i*TAU/16,true)
  for(const d of [-1,1])r.box(a.x+1.55*d,1.8,a.z,.12,3.6,.12,color,0,true)
  r.box(a.x,3.6,a.z,3.3,.16,.4,0x283051)
  for(let i=0;i<=g.p.level;i++)r.box(a.x+(i-g.p.level/2)*.5,3.61,a.z,.28,.21,.45,color,0,true)
  r.lamp(a.x,2,a.z,2,color,.4)
 }
 for(const s of g.sites){
  if(s.level!==g.p.level)continue
  const color=[gold,ice,0x83ffae,pink,0xff8844,0x76ec9c,0x9284ff,0x9284ff,ice,gold,pink,0x9999ff,0x8aff91,0x46caff,0xff8060,gold][s.i]
  for(let i=0;i<16;i++){
   const a=i*TAU/16
   r.box(s.x+3.65*sin(a),.024,s.z+3.65*cos(a),1.12,.035,.075,color,a,true)
  }
  if(s.i===5||s.i===12){
   for(const side of [-1,1]){
    const x=s.x+side*3.7
    r.box(x,1.35,s.z,.3,2.7,.3,0x442844)
    for(let n=0;n<3;n++)r.box(x,2.6+n*.68,s.z,3-n,.94,3-n,0x23595c,n)
    r.lamp(x,2.1,s.z,2,color)
   }
  }else{
   for(let j=-1;j<=1;j+=2){
    r.box(s.x+j*3.6,2,s.z+3.6,.15,4,.15,0x27223e)
    r.box(s.x+j*3.6,2,s.z+3.5,.075,3.8,.07,color,0,true)
   }
   r.box(s.x,4,s.z+3.6,7.5,.28,.7,0x28213d)
   r.box(s.x,3.85,s.z+3.2,7.5,.08,.08,color,0,true)
   r.lamp(s.x,3.7,s.z+3,4,color)
   if(s.i===0||s.i===4){
    for(let j=-5;j<=5;j++)r.box(s.x+j*.63,3.68,s.z+2,.63,.14,3,j%2?0x982e43:0xd08b4d)
    for(let j=-2;j<=2;j++)r.orb(s.x+j*1.25,3.31,s.z+.55,.18,gold)
   }
   if([3,10,14].includes(s.i))for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)
    r.box(s.x+j*1.18,.025,s.z+k*1.18,1.1,.03,1.1,(j+k+Math.floor(w.time*2))%4?0x312041:pink,0,true)
  }
 }
 for(const c of w.folk){
  if(c.hiddenUntil>w.time||dist(c,g.p)>46)continue
  if(c.dead){
   if(w.time-c.fell<25){
    r.box(c.x,.2,c.z,.56,.37,1.52,0x38283b,c.a)
    r.box(c.x+.88*sin(c.a),.2,c.z+.88*cos(c.a),.39,.38,.38,0x19152b,c.a)
   }
   continue
  }
  if(c.helping!=null){r.box(c.x,2.18,c.z,.45,.095,.1,ice,0,true);r.box(c.x,2.18,c.z,.095,.45,.1,ice,0,true)}
  if(c.frozen>w.time)r.box(c.x,2.12,c.z,.58,.06,.12,0x88ccff,g.t,true)
  const scale=c.age<18?.42+.027*c.age:1
  const bob=c.dance?.12*Math.abs(sin(w.time*6+c.id)):0
  human(r,{...c,low:!!c.care||!!(c.panicUntil>w.time&&!c.walk),injury:g.blood&&c.age>=18,raised:c.hands>w.time,wave:c.waveUntil>w.time&&c.age>=18,npc:true,scale,y:bob,coat:c.burning>w.time?0x753323:[0x873953,0x26416b,0x27635f,0x553177,0x8c4a31,0x364459][c.job]},g.t+c.id)
 }
}
function draw(r,g){
 const p=g.p,t=g.t,cam=g.camera(), {W,H}=r
 r.start(cam,t,g.town&&p.level===2?0xa35074:g.town&&p.level===1?0x473888:g.town?[0x28204a,0x963c67,0x337894,0x485e91,0x9b555d,0x582464][Math.floor(g.town.time/48)%6]:[0x914273,0x276d86,0xb45649,0x484494,0x9a476e][g.stage])
 for(let group of g.map.groups){
  const d=(group.x-cam.x)*sin(cam.a)+(group.z-cam.z)*cos(cam.a)
  if(d< -21||d>116||Math.abs((group.x-cam.x)*cos(cam.a)-(group.z-cam.z)*sin(cam.a))>Math.max(0,d)*.75+25)continue
  for(let b of group.boxes)r.box(...b)
  for(let l of group.lights)r.lamp(...l)
  for(let l of group.lines)r.line3(...l)
 }
 const base=g.stage*72
 for(const item of g.available()){
  const {x,z,color}=item
  r.box(x,.46,z,1.1,.92,1.1,0x212640)
  r.box(x,.83,z,1.15,.095,1.15,color,0,true)
  r.box(x,1.52+.14*sin(t*3),z,.46,.46,.46,color,t,true)
  r.lamp(x,1.6,z,2,color,.65)
 }
 if(g.town)drawTown(r,g)
 else{
 for(let j=1;j<=3;j++){
  const o=g.points[j],c=j===g.phase?gold:j<g.phase?ice:0x675377
  if(j<3){
   r.box(o.x,.84,o.z,.82,1.68,.64,0x151930)
   for(let s of [-1,1]){
    r.box(o.x,1.25,o.z+s*.34,.66,.54,.06,c,0,true)
    for(let n=0;n<3;n++)r.box(o.x-.05,1.1+n*.14,o.z+s*.38,.44,.05,.024,0x13263e)
   }
   r.box(o.x,.23,o.z,.89,.09,.72,c,0,true)
   r.lamp(o.x,1.8,o.z,1.35,c)
  }else if(g.phase!==3){
   for(let k=0;k<6;k++)r.box(0,.35+k*.6,base+69,14,.034,.05,red,0,true)
  }
  if(j===g.phase){
   for(let n=0;n<4;n++)r.box(o.x,2.4+n*.13+sin(t*3)*.1,o.z,.1+n*.1,.075,.1+n*.1,c,t,true)
   if(j===2&&[1,3].includes(g.stage))for(let n=0;n<48;n++)r.box(o.x+7*sin(n*TAU/48),.06,o.z+7*cos(n*TAU/48),.52,.07,.07,ice,n*TAU/48,true)
  }
 }
 for(const c of g.crowd)human(r,c,t)
 for(const o of g.locals){
  human(r,o,t)
  r.box(o.x,2.1,o.z,.38,.07,.22,o.uniform,0,true)
 }
 if(g.incident.state==='blocked'){
  const o=g.incident.rider
  r.orb(o.x,2.55+.12*sin(4*t),o.z,.145,gold)
 }
 human(r,g.vendor,t)
 const v=g.vendor
 r.box(v.x,2.4,v.z,.52,.11,.11,0x71ff86,0,true)
 r.box(v.x,2.4,v.z,.11,.52,.11,0x71ff86,0,true)
 r.lamp(v.x,2.4,v.z,.8,0x71ff86)
 }
 for(const o of g.actors)if(o.hp>0){
  if(o.drone){
   const y=1.27+.11*sin(t*5+o.x)
   r.box(o.x,y,o.z,.82,.59,.78,0x29334d,o.a)
   r.box(o.x,y,o.z,.86,.12,.82,o.stun>0?ice:red,o.a,true)
   for(let i=0;i<4;i++){
    const a=i*TAU/4+t*6
    r.box(o.x+.52*sin(a),y+.25,o.z+.52*cos(a),.38,.05,.22,gold,a,true)
   }
   r.box(o.x,2,o.z,.8*o.hp/70,.05,.06,red,0,true)
   continue
  }
  human(r,o,t)
  if(o.npc)r.box(o.x,2.36+sin(t*3)*.13,o.z,.24,.24,.24,gold,t,true)
  if(o.boss){
   for(let s of [-1,1]){
    r.box(o.x+s*.59,1.48,o.z,.49,.82,.6,0x782045)
    r.box(o.x+s*.59,1.6,o.z,.51,.14,.64,red,0,true)
   }
   for(let k=0;k<16;k++)r.box(o.x+.87*sin(k*TAU/16),1.8+.87*cos(k*TAU/16),o.z+.3,.16,.17,.1,g.phase<2?ice:red,0,true)
  }
  if(o.stun>0)r.box(o.x,2.2,o.z,.84,.06,.12,ice,t*4,true)
 }
 if(g.blast)for(let k=0;k<48;k++){
  const a=k*TAU/48
  r.box(g.blast.x+3.6*sin(a),.12,g.blast.z+3.6*cos(a),.48,.2,.12,red,a,true)
 }
 if(g.pulse){
  const {id,start,center,col,links,time}=g.pulse,u=t-time
  if(u<(id===8?4:.46)){
   const v=id===6?start:center,rad=id===6?u*17:id===8?4.5:.6
   if(id!==7)for(let i=0;i<48;i++){
    const a=i*TAU/48
    r.orb(v.x+sin(a)*rad,.18+.18*sin(4*a+t*7),v.z+cos(a)*rad,.09,col)
   }
   if(u<.35)for(const [a,b] of links){
    let x=a.x,y=a.y,z=a.z
    for(let j=1;j<=9;j++){
     const l=j/9,xx=a.x+(b.x-a.x)*l,zz=a.z+(b.z-a.z)*l,yy=a.y+(b.y-a.y)*l+.17*sin(j*18+t*56)
     r.line3(x,y,z,xx,yy,zz,col,2);x=xx;y=yy;z=zz
    }
    r.lamp(b.x,b.y,b.z,1.9,col)
   }
  }
 }
 for(const b of g.thrown){
  r.box(b.x,b.y,b.z,.24,.25,.24,0x36472a,t*9)
  r.orb(b.x,b.y+.14,b.z,.068,red);r.lamp(b.x,b.y,b.z,.78,red)
 }
 for(const f of g.flames){
  if(f.age*14<f.forward)continue
  const x=f.x+f.side*f.c,z=f.z-f.side*f.s
  for(let n=0;n<5;n++){
   const h=n*.011
   if((f.age-h)*14<f.forward)break
   const size=(.018+f.age*.25)*(1+.23*sin(47*f.age+n))
   r.orb(x-f.vx*h,f.y-f.vy*h,z-f.vz*h,size,f.life>.34?0xffc434:f.life>.18?0xff6112:0xc9250e)
  }
  r.lamp(x,f.y,z,.46,0xff4c08,.17)
 }
 if(g.burst&&t-g.burst.time<.38){
  const b=g.burst,u=(t-b.time)/.38
  r.lamp(b.x,b.y+.6,b.z,7,0xff7c18,2*(1-u))
  for(let i=0;i<36;i++)r.orb(b.x+sin(i*2.4)*u*5,b.y+u*(i%7)*.4,b.z+cos(i*2.4)*u*5,.38*(1-u),i%2?gold:red)
 }
 for(const b of g.shots){
  r.line3(b.x,b.y,b.z,b.x-b.vx*.019,b.y-b.vy*.019,b.z-b.vz*.019,b.col)
  r.orb(b.x,b.y,b.z,.105,b.col)
  r.lamp(b.x,b.y,b.z,.47,b.col,.58)
 }
 for(const s of g.paint)r.orb(s.x,s.y,s.z,.105*Math.min(1,s.life),s.col)
 for(const s of g.sparks)if(s.y>0){
  r.line3(s.x,s.y,s.z,s.x-s.dx*.035,s.y-s.dy*.035,s.z-s.dz*.035,s.c)
 }
 if(g.origin&&t>=g.origin.time&&t-g.origin.time<.6){
  const rad=(t-g.origin.time)*25
  for(let k=0;k<56;k++)r.box(g.origin.x+rad*sin(k*TAU/56),.3,g.origin.z+rad*cos(k*TAU/56),rad*.11,.08,.08,ice,k*TAU/56,true)
 }
 if(g.scan&&g.scan.level===p.level&&t-g.scan.time<1.6){
  const radius=(t-g.scan.time)*22
  for(let n=0;n<40;n++){const a=n*TAU/40;r.box(g.scan.x+sin(a)*radius,.16,g.scan.z+cos(a)*radius,.42,.12,.07,0x68ffe2,a,true)}
 }
 for(const c of g.town?.folk||[])if(!c.dead&&c.level===p.level&&c.scanUntil>g.town.time&&dist(c,p)<23){
  const bob=2.45+.06*sin(t*5+c.id)
  r.orb(c.x,bob,c.z,.085,c.trait==='kíváncsi'?gold:ice)
 }
 if(dist(cam,p)>1.45){
  human(r,g.holstered||![1,2].includes(g.weapon)?{...p,npc:true}:p,t,true)
  if(!g.holstered&&![1,2].includes(g.weapon)){
   const swing=sin(Math.PI*clamp(g.swing/.35,0,1))
   const hand=(x,y,z,w,h,d,col,lit=false)=>r.box(p.x+x*cos(p.a)+z*sin(p.a),p.y+y-(p.low?.38:0),p.z+z*cos(p.a)-x*sin(p.a),w,h,d,col,p.a,lit)
   for(const side of [-1,1])hand(side*.36,1.27,.33+(g.hand===side?.27*swing:0),.2,.23,.46+.35*swing,0x263552)
   if(g.weapon>=6)hand(.36,1.35,.72,.24,.24,.56,[pink,ice,0x659aff][g.weapon-6],true)
   if(g.weapon===4)hand(.36,1.4,.58,.21,.23,.21,gold,true)
   if(g.weapon===5)hand(.36,1.52,.62+swing*.3,.1,.79,.1,ice,true)
   if(g.weapon===3){hand(.36,1.32,.81,.31,.32,.82,0x322d44);hand(.36,1.32,1.19,.33,.33,.07,0xff6827,true)}
  }
 }
 const data=r.finish(g.first()&&!g.holstered?g:null)
 // Rain and lens vignette, applied to the same buffer as the geometry.
 const rnd=rng(981)
 for(let j=0;j<W*.65;j++){
  const x=rnd()*W|0,y=(rnd()*H+t*(160+rnd()*390))%H|0,n=2+rnd()*11
  for(let k=0;k<n&&y+k<H;k++){
   let i=((y+k)*W+x-(k>>2))*4
   data[i]+=14;data[i+1]+=21;data[i+2]+=29
  }
 }
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const v=((x/W-.5)**2+(y/H-.5)**2),i=(y*W+x)*4,f=1-v*v*1.95
  data[i]=data[i]*f+Math.max(0,g.red)*v*960;data[i+1]*=f;data[i+2]*=f
 }
 return data
}
if(typeof module!=="undefined")module.exports={settle,createGame,renderer,draw,missions,dist}
