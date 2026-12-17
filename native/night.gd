extends Node3D
const CY = "28f8eb"
const PK = "ff2166"
const AU = "ffad39"
var player = CharacterBody3D.new()
var cam = Camera3D.new()
var gun = Node3D.new()
var ui = CanvasLayer.new()
var hud = Label.new()
var info = Label.new()
var sub = Label.new()
var ret = Label.new()
var bar = Label.new()
var veil = ColorRect.new()
var entry = LineEdit.new()
var http = HTTPRequest.new()
var model = ""
var speaking = null
var crowd = []
var foes = []
var fx = []
var lifts = []
var mats = {}
var boxes = {}
var tick = 0.0
var hp = 100.0
var shield = 0.0
var dash = 0.0
var jumps = 2
var recoil = 0.0
var delay = 0.0
var weapon = 1
var holster = true
var wave = 0
var kills = 0
var next_wave = 0.0
var greeting = 1.0
var caption = 0.0
var hurt = 0.0
var muted = false
var dead = false
var waiting = false
var history = {}
var voice_thread = Thread.new()
var beat = 0.0
var step = 0
var sounds = {}
var music = true

func put(parent, obj, pos):
 parent.add_child(obj)
 obj.position = pos
 return obj

func material(col, power):
 var key = str(col, "/", power)
 if not mats.has(key):
  var m = StandardMaterial3D.new()
  m.albedo_color = Color(col)
  m.roughness = 0.23 if power == 0 else 0.65
  m.metallic = 0.38 if power == 0 else 0.0
  if power > 0:
   m.emission_enabled = true
   m.emission = Color(col)
   m.emission_energy_multiplier = power*0.65
  mats[key] = m
 return mats[key]

func box(root,pos,size,col,power=0.0):
 var key = str(size,col,power)
 if not boxes.has(key):
  var mesh = BoxMesh.new()
  mesh.size = size
  mesh.material = material(col,power)
  boxes[key] = mesh
 var b = put(root,MeshInstance3D.new(),pos)
 b.mesh = boxes[key]
 b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 return b

func solid(pos,size,col="202039"):
 var body = put(self,StaticBody3D.new(),pos)
 var shape = put(body,CollisionShape3D.new(),Vector3.ZERO)
 shape.shape = BoxShape3D.new()
 shape.shape.size = size
 box(body,Vector3.ZERO,size,col)
 return body

func lamp(pos,col,radius=9.0,energy=5.0):
 var l = put(self,OmniLight3D.new(),pos)
 l.light_color = Color(col)
 l.omni_range = radius
 l.light_energy = energy

func sign3(pos,words,col,scale_px=0.012,angle=0.0):
 var label = put(self,Label3D.new(),pos)
 label.text = words
 label.font_size = 70
 label.pixel_size = scale_px
 label.modulate = Color(col)*1.5
 label.outline_size = 7
 label.rotation.y = angle
 return label

func batch(mesh,transforms):
 var b = MultiMeshInstance3D.new()
 var mm = MultiMesh.new()
 mm.transform_format = MultiMesh.TRANSFORM_3D
 mm.mesh = mesh
 mm.instance_count = transforms.size()
 for i in transforms.size():
  mm.set_instance_transform(i,transforms[i])
 b.multimesh = mm
 b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 add_child(b)

func city():
 var world = WorldEnvironment.new()
 var env = Environment.new()
 world.environment = env
 add_child(world)
 env.background_mode = Environment.BG_COLOR
 env.background_color = Color("25123f")
 env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
 env.ambient_light_color = Color("9394c9")
 env.ambient_light_energy = 0.75
 env.tonemap_mode = Environment.TONE_MAPPER_ACES
 env.glow_enabled = true
 env.glow_intensity = 0.75
 env.glow_bloom = 0.035
 env.fog_enabled = true
 env.fog_density = 0.012
 env.fog_light_color = Color("553672")
 env.ssr_enabled = true
 solid(Vector3(0,-0.25,0),Vector3(66,0.5,94),"181b31")
 var windows = [[],[],[]]
 for i in 74:
  var x = randf_range(-80,80)
  var z = randf_range(-86,86)
  if abs(z)<55: x = signf(x)*randf_range(42,80)
  var h = randf_range(22,96)
  box(self,Vector3(x,h/2,z),Vector3(10,h,10),"101426")
  box(self,Vector3(x,h,z),Vector3(10.2,0.24,10.2),[PK,CY,AU][i%3],3)
  for level in range(1,int(h/2)):
   for n in range(-3,4,2):
    if randf()<0.45: continue
    var back = abs(z)>54
    var p = Vector3(x+n,level*2,z-signf(z)*5.04) if back else Vector3(x-signf(x)*5.04,level*2,z+n)
    windows[i%3].append(Transform3D(Basis(Vector3.UP,0 if back else PI/2),p))
 for i in 3:
  var tile = BoxMesh.new()
  tile.size = Vector3(1.38,0.54,0.06)
  tile.material = material(["ff9c6a","51b4dc","b851c9"][i],1.6)
  batch(tile,windows[i])
 for side in [-1,1]:
  var col = CY if side==1 else PK
  for i in 7:
   var z = -39+i*13
   var h = randf_range(18,44)
   solid(Vector3(side*34,h/2,z),Vector3(8,h,12),"16172e")
   for k in range(2,int(h),3):
    box(self,Vector3(side*29.95,k,z),Vector3(0.13,0.12,11.8),col,2)
   solid(Vector3(side*25,1.8,z),Vector3(7,3.6,8))
   box(self,Vector3(side*24,3.7,z),Vector3(9,0.24,9),col,3)
   sign3(Vector3(side*21.4,2,z),["KÖDPIAC","SYNTH","NOVA","KLINIKA","KARMA","NEON","BÁR"][i],col,0.018,-side*PI/2)
   lamp(Vector3(side*19,3,z),col,11,7)
   for y in [0,6,12]:
    box(self,Vector3(side*8,y+0.03,z),Vector3(0.1,0.06,12),col,2)
    if i%2==0:
     solid(Vector3(side*12,y+0.78,z),Vector3(2.6,1.56,2.4),"303451")
     box(self,Vector3(side*12,y+1.5,z),Vector3(2.65,0.09,2.45),AU,2)
  for y in [6,12]:
   solid(Vector3(side*19,y-0.25,0),Vector3(22,0.5,92))
   box(self,Vector3(side*8,y-0.2,0),Vector3(0.13,0.2,92),col,4)
  solid(Vector3(0,7,side*46),Vector3(66,14,1))
  sign3(Vector3(0,9,side*45.4),"P L A S M A   //   09",PK,0.045,PI if side>0 else 0)
 for y in [6,12]:
  for z in [-28,0,28]:
   solid(Vector3(0,y-0.25,z),Vector3(16,0.5,6))
   for side in [-1,1]:
    box(self,Vector3(0,y-0.15,z+side*3),Vector3(16,0.17,0.12),PK if y==6 else CY,4)
   lamp(Vector3(0,y-1,z),CY if z else PK,10,6)
 for x in [-15,15]:
  for z in [-22,22]:
   lifts.append(Vector3(x,0,z))
   for y in [0,6,12]:
    box(self,Vector3(x,y+0.025,z),Vector3(3,0.05,3),"127e88",1.3)
    sign3(Vector3(x,y+1.7,z),"▲  LIFT  [G]",CY,0.007).billboard = BaseMaterial3D.BILLBOARD_ENABLED
    for side in [-1,1]:
     box(self,Vector3(x+side*1.6,y+2,z),Vector3(0.09,4,0.09),CY,3)
 for i in 14:
  box(self,Vector3(0,0.02,42-i*6),Vector3(0.18,0.03,2.2),AU,1)
 sign3(Vector3(0,4.2,3.1),"N I G H T F A L L",PK,0.026)
 var rain = put(self,GPUParticles3D.new(),Vector3(0,23,0))
 rain.amount = 9500
 rain.lifetime = 1.4
 rain.preprocess = 1.4
 rain.visibility_aabb = AABB(Vector3(-35,-36,-50),Vector3(70,50,100))
 var pm = ParticleProcessMaterial.new()
 pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
 pm.emission_box_extents = Vector3(33,2,47)
 pm.direction = Vector3(0.05,-1,0)
 pm.spread = 2
 pm.initial_velocity_min = 20
 pm.initial_velocity_max = 24
 rain.process_material = pm
 var drop = BoxMesh.new()
 drop.size = Vector3(0.009,0.24,0.009)
 drop.material = material("536190",0.6)
 rain.draw_pass_1 = drop

func words(label,pos,size,col):
 ui.add_child(label)
 label.position = pos
 label.add_theme_font_size_override("font_size",size)
 label.add_theme_color_override("font_color",Color(col))
 label.add_theme_constant_override("outline_size",6)
 label.add_theme_color_override("font_outline_color",Color("080b20"))

func _ready():
 seed(2091)
 city()
 market()
 put(self,player,Vector3(0,0.12,18))
 var collider = put(player,CollisionShape3D.new(),Vector3(0,0.9,0))
 collider.shape = CapsuleShape3D.new()
 collider.shape.radius = 0.36
 collider.shape.height = 1.8
 put(player,cam,Vector3(0,1.62,0))
 cam.near = 0.025
 cam.fov = 80
 put(cam,gun,Vector3(0.27,-0.23,-0.48))
 equip()
 add_child(ui)
 ui.add_child(veil)
 veil.size = Vector2(2200,1400)
 veil.color = Color(0.9,0,0.18,0)
 words(hud,Vector2(45,34),24,CY)
 words(info,Vector2(45,792),24,"ffffff")
 words(bar,Vector2(45,832),19,AU)
 words(sub,Vector2(130,666),26,"ffffff")
 sub.size = Vector2(1340,110)
 sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
 sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
 words(ret,Vector2(778,425),30,"ffffff")
 ret.size = Vector2(44,50)
 ret.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
 ret.text = "+"
 ui.add_child(entry)
 entry.position = Vector2(300,764)
 entry.size = Vector2(1000,54)
 entry.placeholder_text = "Magyarul is írhatsz   /   Enter • küldés    Esc • mégse"
 entry.hide()
 entry.text_submitted.connect(ask)
 add_child(http)
 http.timeout = 20
 http.request_completed.connect(answer)
 probe()
 for i in 36:
  resident(i)
 is_check="--smoke" in OS.get_cmdline_user_args() or "--photo" in OS.get_cmdline_user_args()
 districts()
 build_hero()
 setup_ui()
 if not is_check: restore_city()
 scene_ready=true
 Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
 say("KÖDPIAC   //   TAB • térkép     Y • arénaharc     G • lift     P • súgó",6)
 print("CITY_READY")
 if "--smoke" in OS.get_cmdline_user_args(): check_city()
 if "--photo" in OS.get_cmdline_user_args(): photo()

func equip():
 for child in gun.get_children(): child.queue_free()
 var col = [AU,CY,AU,PK,"ff6317",AU,"ad5aff",CY,"7699ff"][weapon]
 box(gun,Vector3.ZERO,Vector3(0.15,0.16,0.53),"24253b")
 box(gun,Vector3(0,-0.11,0.12),Vector3(0.115,0.2,0.14),"121326")
 for side in [-1,1]:
  box(gun,Vector3(side*0.075,0.03,0),Vector3(0.012,0.024,0.43),col,3)
  box(gun,Vector3(side*0.052,0.108,0.14),Vector3(0.013,0.065,0.02),col,2)
  box(gun,Vector3(side*0.059,-0.005,-0.34),Vector3(0.075,0.1,0.29),"353854")
  box(gun,Vector3(side*0.059,-0.005,-0.47),Vector3(0.083,0.11,0.025),col,4)
 for i in 5: box(gun,Vector3(0,0.084,-i*0.05),Vector3(0.13,0.012,0.023),"596177")
 box(gun,Vector3(0,0.095,-0.24),Vector3(0.01,0.03,0.013),col,3)
 box(gun,Vector3(-0.15,-0.14,-0.1),Vector3(0.14,0.16,0.45),"272337").rotation.y = -0.5
 gun.visible = not holster
 if weapon==0:
  for child in gun.get_children(): child.queue_free()
  for side in [-1,1]:
   box(gun,Vector3(-0.27+side*0.25,0,0),Vector3(0.18,0.22,0.35),"27375a")
   box(gun,Vector3(-0.27+side*0.25,0.06,-0.18),Vector3(0.19,0.1,0.05),AU,2)
 elif weapon>=3:
  var ring=hoop(gun,Vector3(0,0,-0.33),0.14,col,true,10)
  ring.scale=Vector3.ONE*0.86
 elif weapon==2:
  box(gun,Vector3(0,-0.05,-0.26),Vector3(0.24,0.13,0.36),"784830")

func resident(i):
 var root = Node3D.new()
 var y = (i%3)*6
 var x = (1 if i%2 else -1)*(randf_range(15,19) if y else randf_range(2,4.7))
 put(self,root,Vector3(x,y,randf_range(-35,35)))
 if i==0: root.position = Vector3(-1.6,0,14.65)
 var col = [CY,PK,AU,"a46bff","7afe81"][i%5]
 box(root,Vector3(0,1.11,0),Vector3(0.54,0.7,0.34),["33516c","703457","22534c","383353"][i%4])
 box(root,Vector3(0,1.68,0),Vector3(0.37,0.41,0.36),"292948")
 box(root,Vector3(0,1.69,0.19),Vector3(0.38,0.08,0.04),col,2)
 box(root,Vector3(0,1.4,0),Vector3(0.58,0.08,0.39),col,1)
 var limbs = []
 for side in [-1,1]:
  for arm in [false,true]:
   var pivot = put(root,Node3D.new(),Vector3(side*(0.36 if arm else 0.15),1.36 if arm else 0.83,0))
   box(pivot,Vector3(0,-0.19,0),Vector3(0.17,0.4,0.21),"303355")
   var joint = put(pivot,Node3D.new(),Vector3(0,-0.38,0))
   box(joint,Vector3(0,-0.19,0),Vector3(0.17,0.4,0.2),"19192c")
   box(joint,Vector3(0,-0.08,0),Vector3(0.18,0.045,0.21),col,1)
   limbs.append([pivot,joint])
 var names = ["Nara","Zita","Ivo","Sil","Vera","Juno","Lex","Mira","Kai","Nova","Hana","Ada"]
 crowd.append({"node":root,"limbs":limbs,"name":names[i%12]+str(i/12+1),"dir":1,"fear":0.0,"trust":0,"wave":0.0,"cool":0.0,"id":i})

func nearest():
 var candidate = null
 var best = 5.5
 for c in crowd:
  if c.hp<=0 or c.age<18 or player.position.distance_to(c.node.position)>best or not clear_path(player.position+Vector3.UP,c.node.position+Vector3.UP).is_empty(): continue
  var d = player.position.distance_to(c.node.position)
  if d<best:
   best=d
   candidate=c
 return candidate


func lives(dt):
 greeting-=dt
 clock+=dt
 if clock>=288:
  clock-=288
  day_num+=1
  for c in crowd:
   if c.hp>0: c.cash+=10
  if crowd.size()<54 and crowd.any(func(c): return c.hp>0 and c.partner>=0):
   resident(crowd.size())
   character(crowd.back())
   crowd.back().age=1
   crowd.back().node.scale=Vector3.ONE*0.56
   event_log("Új lakó született: "+crowd.back().name)
 var hour=int(clock/12)
 if old_hour!=hour:
  old_hour=hour
  for c in crowd:
   var idx=(c.id+floori(hour/3.0))%6
   if hour>=18 and hour<22 and c.id%3==0: idx=[2,5,0][day_num%3]
   c.to=c.home if hour<7 else places[idx]+Vector3(sin(c.id*2.7),0,cos(c.id*2.7))*(1+c.id%4*0.55)
   c.next=tick+0.03*c.id
  if hour==18: event_log(events[day_num%3])
  if hour==12: credits+=10
 sun.light_energy=0.32+0.48*maxf(0,sin((hour-6)*PI/12))
 for i in cars.size(): cars[i].position.x=fposmod(tick*(8+i*2)+i*25,130)-70
 for i in parks.size(): parks[i].scale.y=0.5+0.42*sin(tick*6+i)
 for i in spinning.size(): spinning[i].rotate_y(dt*(0.6+i*0.2))
 for c in crowd:
  if c.hp<=0: continue
  var n=c.node
  var dist=n.position.distance_to(player.position)
  var ally=c.id in squad
  c.cool-=dt
  c.fear-=dt
  c.wave-=dt
  c.ice-=dt
  c.last-=dt
  if c.burn>0:
   c.burn-=dt
   if Engine.get_physics_frames()%7==0:
    burst(n.position+Vector3.UP,AU,3)
    wound(c,2,4)
    if c.hp<=0: continue
  var looks=dist<6 and -cam.global_basis.z.dot((n.position+Vector3.UP-cam.global_position).normalized())>0.925 and clear_path(cam.global_position,n.position+Vector3.UP).is_empty()
  if looks and not holster and not ally and c.fear<=0:
   if greeting<=0 and c.age>=18:
    say(c.name+"  /  Please, put that away!",3,true)
    greeting=4
   c.fear=6
   c.next=0
  var stop=dist<4 and holster and c.fear<=0 and (looks or dist<2.6)
  c.badge.visible=dist<30 and (ally or looks or scan>12)
  if c.badge.visible: c.badge.text=("◆ " if ally else "")+c.name+" • "+(["ŐR","ORVOS","TECH"][c.role] if c.age>=18 else "LAKÓ")+" "+str(ceili(c.hp))
  if c.ice>0: continue
  var goal=c.to
  if ally:
   goal=player.position+player.basis*Vector3(-1.5 if squad.find(c.id)==0 else 1.5,0,1.3)
   if dist<3: stop=true
   if c.last<=0:
    if c.role==1 and hp<85 and dist<6:
     hp+=15
     c.last=5
     say(c.name+"  /  You're patched up.",2,true)
    elif c.role==2 and shield<=0 and not foes.is_empty() and dist<8:
     shield=4
     c.last=15
    else:
     for f in foes:
      if f.position.distance_to(n.position)<18 and clear_path(n.position+Vector3.UP,f.position).is_empty():
       beam(n.position+Vector3.UP*1.38,f.position,MINT)
       damage_bot(f,32 if c.role==0 else 16)
       c.last=0.82
       break
  elif c.fear>0:
   goal=Vector3(-16 if n.position.x<0 else 16,n.position.y,-35 if player.position.z>n.position.z else 35)
  elif c.hp<50: goal=places[1]
  if n.position.distance_to(goal)<1.25:
   stop=true
   if c.hp<50 and n.position.distance_to(places[1])<2: c.hp=95
   if c.last<=0 and not ally and c.age>=18 and c.fear<=0:
    c.last=15
    for other in crowd:
     if other.id!=c.id and other.age>=18 and other.hp>0 and other.node.position.distance_to(n.position)<3.5:
      if c.cash>=3:
       c.cash-=3
       other.cash+=3
      if c.partner==-1 and other.partner==-1 and randf()<0.25:
       c.partner=other.id
       other.partner=c.id
       event_log(c.name+" és "+other.name+" összejöttek.")
      c.wave=1
      if dist<7 and greeting<=0:
       say(c.name+"  /  "+other.name+", see you at the club?",3,true)
       greeting=5
      break
  if stop:
   n.rotation.y=lerp_angle(n.rotation.y,atan2(player.position.x-n.position.x,player.position.z-n.position.z),dt*8)
   if dist<4 and greeting<=0 and c.cool<=0 and not waiting and holster and c.age>=18:
    c.wave=2
    greeting=10
    c.cool=40
    say(c.name+"  /  "+("You're back! Need a hand?" if c.trust>0 else ["Hey, you! What brings you here?","Hi! Are you looking for someone?","Ever been up on the roof?","Do you like the music here?","Who taught you to move like that?","Hey! Want to join our crew?"][c.id%6]),5,true)
  else: travel(c,goal,6.8 if ally else 5.2 if c.fear>0 else 1.7,dt)
  if dist>32: continue
  var dancing=stop and n.position.distance_to(places[2])<5
  c.face.rotation.x=sin(tick*3+c.id)*0.12
  for j in 4:
   var swing=sin(tick*(12 if c.fear>0 or ally else 6)+c.id)*(1 if j in [0,3] else -1)
   c.limbs[j][0].rotation.x=2.45 if (j==1 and c.wave>0) or (dancing and j%2) else (0 if stop else swing*0.49)
   c.limbs[j][1].rotation.x=sin(tick*11)*0.55 if j==1 and c.wave>0 or dancing else -0.42 if j%2 else maxf(0,swing)*0.55 if not stop else 0.0

func recruit(c):
 if c==null or c.age<18 or c.hp<=0: return
 if c.id in squad:
  squad.erase(c.id)
  c.next=0
  say(c.name+"  /  Catch you later.",3,true)
 elif squad.size()<2 and c.trust>=0:
  squad.append(c.id)
  c.fear=0
  c.next=0
  say(c.name+"  /  Let's go. I've got your back.",3,true)
 else: say("Legfeljebb két társad lehet. A bizalom is számít.")

func wound(c,amount,kind):
 if c.age<18 or c.hp<=0: return
 c.hp=maxf(c.hp-amount,0)
 c.trust=-3
 squad.erase(c.id)
 c.fear=10
 c.next=0
 heat=minf(100,heat+amount*0.42)
 var n=c.node
 if kind==4: c.burn=2.5 if amount>2 else c.burn
 if blood:
  burst(n.position+Vector3.UP,"a40524",8 if c.hp else 26)
  var mark=box(self,n.position+Vector3.UP*0.06,Vector3(0.73,0.015,0.52),"760c23")
  mark.rotation.y=randf()*TAU
  stains.append(mark)
  if stains.size()>56: stains.pop_front().queue_free()
  if amount>=35:
   var idx=randi()%4
   if c.limbs[idx][0].visible:
    c.limbs[idx][0].hide()
    var piece=box(self,n.position+Vector3.UP,Vector3(0.18,0.2,0.56),"99213b")
    var tw=create_tween()
    tw.tween_property(piece,"position",n.position+Vector3(randf_range(-2,2),0.11,randf_range(-2,2)),0.5)
    tw.parallel().tween_property(piece,"rotation",Vector3(PI,5,0),0.5)
    tw.tween_interval(8)
    tw.tween_callback(piece.queue_free)
 if c.hp<=0:
  if c.partner>=0: crowd[c.partner].partner=-1
  event_log(c.name+" meghalt. A környék riadót fújt.")
  c.badge.hide()
  var fall=create_tween()
  fall.tween_property(n,"rotation:x",-PI/2,0.38)
  fall.parallel().tween_property(n,"position:y",n.position.y+0.22,0.38)
  fall.tween_interval(16)
  fall.tween_callback(n.hide)
  heat=maxf(heat,60)
  for b in crowd:
   if b.node.position.distance_to(n.position)<12 and not b.id in squad:
    b.fear=11
    b.next=0
 elif greeting<=0:
  say(c.name+"  /  Help! Please!",2,true)
  greeting=3
func say(line,seconds=3.0,voice=false):
 sub.text=line
 caption=seconds
 if voice and not listening and not muted and OS.get_name()=="Windows" and not voice_thread.is_alive():
  if voice_thread.is_started(): voice_thread.wait_to_finish()
  voice_thread.start(speak.bind(line.get_slice("  /  ",1)))

func speak(line):
 var data = Marshalls.utf8_to_base64(line.left(240))
 var cmd = "Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $v=$s.GetInstalledVoices()|Where-Object {$_.VoiceInfo.Culture.Name -like 'en-*'}|Select-Object -First 1; if($v){$s.SelectVoice($v.VoiceInfo.Name)}; $s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+data+"'))); $s.Dispose()"
 OS.execute("powershell.exe",["-NoProfile","-NonInteractive","-Command",cmd])

func _exit_tree():
 if mic_thread.is_started(): mic_thread.wait_to_finish()
 if scene_ready and not is_check and not dead: save_city()
 if voice_thread.is_started(): voice_thread.wait_to_finish()

func probe():
 waiting=true
 if http.request("http://127.0.0.1:8080/v1/models")!=OK: waiting=false

func ask(line):
 if line.strip_edges().is_empty(): return
 entry.hide()
 Input.mouse_mode=Input.MOUSE_MODE_CAPTURED
 var who = speaking.name
 if not history.has(who): history[who]=[]
 var messages = [{"role":"system","content":"You are "+who+", a curious resident of the neon market in Budapest. Speak very simple English, max 20 words. Respond to Hungarian too. Ask about the visitor. Trust: "+str(speaking.trust)+". Your district: "+names_area[clampi(roundi(speaking.node.position.y/6)*2,0,5)]+". If asked to come along, end with [follow]. If asked for combat help, end with [shield]."}]
 messages.append_array(history[who])
 messages.append({"role":"user","content":line})
 history[who].append(messages.back())
 var payload = {"model":model,"messages":messages,"max_tokens":100,"chat_template_kwargs":{"enable_thinking":false}}
 waiting=true
 say(who+"  /  …",20)
 if http.request("http://127.0.0.1:8080/v1/chat/completions",["Content-Type: application/json"],HTTPClient.METHOD_POST,JSON.stringify(payload))!=OK:
  waiting=false
  say("Basalt nem elérhető")

func answer(_result,code,_headers,body):
 waiting=false
 var parsed = JSON.new()
 if code!=200 or parsed.parse(body.get_string_from_utf8())!=OK or not parsed.data is Dictionary:
  if speaking!=null: say("Qwen offline • E újracsatlakozás")
  return
 var data = parsed.data
 if data.has("data"):
  for item in data.data:
   if "qwen4" in str(item.id).to_lower().replace("-","").replace(" ","") or str(item.id)=="local-model":
    model=item.id
    break
  return
 if speaking==null or data.get("choices",[]).is_empty(): return
 var reply = str(data.choices[0].message.content).strip_edges()
 if "[follow]" in reply:
  if not speaking.id in squad: recruit(speaking)
  reply=reply.replace("[follow]","")
 if "[shield]" in reply:
  shield=15
  reply=reply.replace("[shield]","")
 speaking.trust+=1
 var mem = history[speaking.name]
 mem.append({"role":"assistant","content":reply})
 while mem.size()>8: mem.pop_front()
 say(speaking.name+"  /  "+reply,7,true)

func tone(freq,duration,volume,noise=0.0):
 var key = str(freq,duration,noise)
 if not sounds.has(key):
  var wav = AudioStreamWAV.new()
  wav.mix_rate=22050
  wav.format=AudioStreamWAV.FORMAT_16_BITS
  var bytes = PackedByteArray()
  var count = int(duration*22050)
  bytes.resize(count*2)
  for i in count:
   var u = float(i)/count
   var sample = sin(TAU*freq*i/22050.0*(1.4-0.4*u))*(1-noise)+randf_range(-noise,noise)
   bytes.encode_s16(i*2,int(sample*30000*pow(1-u,3)))
  wav.data=bytes
  sounds[key]=wav
 var src = AudioStreamPlayer.new()
 add_child(src)
 src.stream=sounds[key]
 src.volume_db=volume
 src.finished.connect(src.queue_free)
 src.play()

func beam(a,b,col,thickness=0.04):
 var d=a.distance_to(b)
 if d<0.01: return
 var streak=box(self,(a+b)*0.5,Vector3(thickness,thickness,1),col,5)
 streak.scale.z=d
 streak.look_at(b,Vector3.RIGHT if absf(a.y-b.y)>0.99*d else Vector3.UP)
 var tween=create_tween()
 tween.tween_property(streak,"scale:x",0.001,0.12)
 tween.tween_callback(streak.queue_free)

func burst(pos,col,count):
 for i in count:
  var shard=box(self,pos,Vector3(0.055,0.055,0.16),col if i%2 else AU,4)
  var dir=Vector3(randf_range(-1,1),randf_range(-0.2,1.3),randf_range(-1,1))
  shard.rotation=dir*3
  var tw=create_tween()
  tw.tween_property(shard,"position",pos+dir*1.6,0.22).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
  tw.parallel().tween_property(shard,"scale",Vector3.ZERO,0.28)
  tw.tween_callback(shard.queue_free)

func clear_path(a,b):
 var q=PhysicsRayQueryParameters3D.create(a,b)
 q.exclude=[player.get_rid()]
 return get_world_3d().direct_space_state.intersect_ray(q)


func damage_bot(f,amount):
 if not f in foes: return
 f.set_meta("hp",f.get_meta("hp")-amount)
 ret.text="×"
 if f.get_meta("hp")>0: return
 burst(f.position,PK,24)
 var ring=hoop(self,f.position,0.65,AU,false,12)
 var tw=create_tween()
 tw.tween_property(ring,"scale",Vector3(4,1,4),0.23)
 tw.tween_callback(ring.queue_free)
 foes.erase(f)
 f.queue_free()
 kills+=1
 kills_total+=1
 combo=combo+1 if tick<combo_end else 1
 combo_end=tick+3
 credits+=4+combo
 hp=minf(100,hp+6)
 tone(55,0.6,-7,0.65)
 if foes.is_empty(): next_wave=4

func explode(p,radius,damage):
 burst(p,AU,38)
 tone(50,0.8,-4,0.6)
 for f in foes.duplicate():
  if f.position.distance_to(p)<radius and clear_path(p,f.position).is_empty(): damage_bot(f,damage)
 for c in crowd:
  if c.node.position.distance_to(p)<radius and clear_path(p,c.node.position+Vector3.UP).is_empty(): wound(c,damage,5)
 for s in shards.duplicate():
  if s.position.distance_to(p)<radius: smash(s)

func smash(s):
 if not s in shards: return
 burst(s.position,CY,19)
 shards.erase(s)
 s.queue_free()
 credits+=5
 ammo[3]+=1

func shoot():
 if weapon!=0 and ammo[weapon]<=0:
  delay=0.4
  say("Üres tár • R újratöltés 10 ₡")
  return
 if weapon: ammo[weapon]-=1
 delay=[0.35,0.102,0.68,1.05,0.12,0.9,0.85,0.55,1.35][weapon]
 recoil=1
 tone([86,120,64,330,75,210,90,750,450][weapon],0.33,-6,0.47)
 var start=cam.global_position
 var col=[AU,CY,AU,PK,"ff6317",AU,"ad5aff",CY,"7699ff"][weapon]
 if weapon==5:
  var ball=sphere(self,start,0.15,AU,2)
  grenades.append({"node":ball,"vel":-cam.global_basis.z*16+Vector3.UP*3,"life":1.3})
  return
 for i in (10 if weapon==2 else 1):
  var spread=0.09 if weapon==2 or weapon==4 else 0.0
  var dir=(cam.global_basis*Vector3(randf_range(-spread,spread),randf_range(-spread,spread),-1)).normalized()
  var end=start+dir*[2,90,40,90,7,10,12,30,22][weapon]
  var wall=clear_path(start,end)
  if wall: end=wall.position
  var hit=null
  var victim=null
  for f in foes:
   var offset=f.position-start
   var along=offset.dot(dir)
   if along>0 and along<start.distance_to(end) and (offset-dir*along).length()<0.86*f.scale.x:
    end=start+dir*along
    hit=f
  for c in crowd:
   if c.hp<=0 or c.age<18 or c.id in squad: continue
   var offset=c.node.position+Vector3.UP-start
   var along=offset.dot(dir)
   var diff=offset-dir*along
   if along>0 and along<start.distance_to(end) and absf(diff.y)<0.92 and Vector2(diff.x,diff.z).length()<0.41:
    end=start+dir*along
    hit=null
    victim=c
  if weapon:
   beam(rifle.to_global(Vector3(0,0,-0.44)) if body_model.visible else gun.to_global(Vector3(0,0,-0.5)),end,col,0.085 if weapon in [3,4,6] else 0.025)
  if weapon==4: burst(end,AU,9)
  if weapon==3:
   explode(end-dir*0.15,4.6,110)
   continue
  if wall and not hit and not victim and wall.collider in shards: smash(wall.collider)
  if hit or wall or victim: burst(end,col,4)
  var damage=[38,29,17,110,10,120,25,48,0][weapon]
  if victim:
   if weapon==8: victim.ice=5
   else: wound(victim,damage,weapon)
  if weapon in [6,7,8]:
   var links=0
   for f in foes.duplicate():
    if f.position.distance_to(end)>6 or links>=4: continue
    links+=1
    beam(end,f.position,col,0.065)
    if weapon==8: f.set_meta("ice",tick+5)
    if weapon==6: f.position+=dir*5
    damage_bot(f,damage)
  elif hit: damage_bot(hit,damage)

func shells(dt):
 for b in grenades.duplicate():
  b.life-=dt
  b.vel.y-=dt*18
  var dest=b.node.position+b.vel*dt
  var wall=clear_path(b.node.position,dest)
  if wall: b.vel=b.vel.bounce(wall.normal)*0.55
  else: b.node.position=dest
  if b.life<0:
   explode(b.node.position,6,150)
   b.node.queue_free()
   grenades.erase(b)
func spawn_wave(patrol=false):
 if not patrol: wave+=1
 if not patrol: say("HULLÁM  0"+str(wave)+" / 05   •   "+("ŐRSZEM" if wave==5 else "LÉGIRIADÓ"))
 for i in range(wave+3):
  var f=Node3D.new()
  var boss=wave==5 and i==0
  var pos=player.position+player.global_basis*Vector3((i-wave*0.5-1)*3,2.4,-12-abs(i-3))
  pos.x=clampf(pos.x,-18,18)
  pos.z=clampf(pos.z,-41,41)
  put(self,f,pos)
  f.set_meta("hp",650 if boss else 85)
  f.set_meta("cool",1.3+i*0.23)
  f.set_meta("type",3 if boss else i%3)
  f.set_meta("ice",0.0)
  if boss:
   f.scale=Vector3.ONE*2.1
   hoop(f,Vector3.ZERO,1.4,PK,true,14)
  elif i%3==1:
   box(f,Vector3(0,0.48,0),Vector3(0.49,0.5,0.41),"88532d")
   box(f,Vector3(0,0.5,0.23),Vector3(0.32,0.12,0.1),AU,4)
  elif i%3==2:
   hoop(f,Vector3.ZERO,0.84,CY,false,10)
  box(f,Vector3.ZERO,Vector3(1,0.64,0.74),"3c2239")
  box(f,Vector3(0,0,0.4),Vector3(0.76,0.18,0.11),PK,6)
  for side in [-1,1]:
   box(f,Vector3(side*0.78,0,0),Vector3(0.44,0.18,0.88),"5d456a").rotation.z=side*0.4
   box(f,Vector3(side*0.8,-0.16,0),Vector3(0.24,0.13,0.59),AU,3)
  foes.append(f)

func combat(dt):
 if wave and foes.is_empty():
  next_wave-=dt
  if wave==5:
   say("ÉGBOLT TISZTA   //   30 drón megsemmisítve   •   Y újra",6)
   wave=0
  elif next_wave<=0: spawn_wave()
 for f in foes:
  if f.get_meta("ice")>tick: continue
  var kind=f.get_meta("type")
  var target=player.position+Vector3.UP*1.52
  var dir=f.position.direction_to(target)
  var d=f.position.distance_to(target)
  if d>0.01 and absf(dir.y)<0.999: f.look_at(target,Vector3.UP,true)
  var goal=dir*clampf(d-[6,2,12,8][kind],-3,5)+Vector3(sin(tick+f.get_index()),0,cos(tick*1.4+f.get_index()))
  goal.y=target.y+0.65+0.45*sin(tick*3+f.get_index())-f.position.y
  f.position+=goal*dt
  var cooldown=f.get_meta("cool")-dt
  if cooldown<=0 and d<23 and clear_path(f.position,target).is_empty():
   var bolt=box(self,f.position,Vector3(0.16,0.16,0.42),PK,5)
   if absf(dir.y)<0.999: bolt.look_at(target)
   bolt.set_meta("velocity",dir*[14,10,23,17][kind])
   bolt.set_meta("ttl",2.0)
   fx.append(bolt)
   cooldown=[2.3,1.4,3.8,0.48][kind]
  f.set_meta("cool",cooldown)
 for bolt in fx.duplicate():
  var dest=bolt.position+bolt.get_meta("velocity")*dt
  var life=bolt.get_meta("ttl")-dt
  var impact=dest.distance_to(player.position+Vector3.UP*1.52)<0.69
  if impact and shield<=0 and dash<2.6:
   hp-=5
   hurt=0.26
   tone(86,0.17,-12,0.3)
  if life<=0 or impact or not clear_path(bolt.position,dest).is_empty():
   if life>0: burst(dest,PK,5)
   bolt.queue_free()
   fx.erase(bolt)
  else:
   bolt.position=dest
   bolt.set_meta("ttl",life)
 if hp<=0:
  dead=true
  sub.text="JELVESZTÉS    //    R • újrakezdés"
  Input.mouse_mode=Input.MOUSE_MODE_VISIBLE

func _input(e):
 if entry.visible:
  if e.is_action_pressed("ui_cancel"):
   entry.hide()
   Input.mouse_mode=Input.MOUSE_MODE_CAPTURED
  return
 if dead:
  if e is InputEventKey and e.pressed and e.keycode==KEY_R: get_tree().reload_current_scene()
  return
 if e is InputEventMouseMotion and Input.mouse_mode==Input.MOUSE_MODE_CAPTURED:
  var sens=0.0013 if cam.fov<65 else 0.0024
  player.rotate_y(-e.relative.x*sens)
  cam.rotation.x=clampf(cam.rotation.x-e.relative.y*sens,-1.45,1.45)
 if e is InputEventMouseButton and e.pressed and Input.mouse_mode!=Input.MOUSE_MODE_CAPTURED:
  Input.mouse_mode=Input.MOUSE_MODE_CAPTURED
  return
 if not e is InputEventKey or not e.pressed or e.echo: return
 match e.physical_keycode:
  KEY_ESCAPE,KEY_P:
   Input.mouse_mode=Input.MOUSE_MODE_VISIBLE if Input.mouse_mode==Input.MOUSE_MODE_CAPTURED else Input.MOUSE_MODE_CAPTURED
   caption=0
   sub.text="SZÜNET   /   Kattints a folytatáshoz    F10 • kilépés\nWASD • mozgás    Shift • futás    Space ×2 • dupla ugrás    X • kitérés\nV • nézet   T • mikrofon   E • chat   F • társ   N • beszéd   U • zene   Y • harc   L • fegyver   Q • szkenner\nR • lőszer    H • gyógyítás    J • hírek    K • vér    F9 ×2 • új város"
  KEY_F10: get_tree().quit()
  KEY_SPACE:
   if jumps>0:
    player.velocity.y=8.6
    jumps-=1
    tone(280,0.16,-16)
  KEY_X:
   if dash<=0:
    dash=2.9 if energy==4 else 3
    tone(148,0.35,-10)
  KEY_V: first_person=not first_person
  KEY_T: microphone()
  KEY_F:
   if holster: recruit(nearest())
   else: say("L • tedd el a fegyvert")
  KEY_H:
   var friend=nearest()
   if medic>0:
    if friend and friend.hp<100 and holster:
     friend.hp=100
     friend.burn=0
     friend.trust=1
     friend.fear=0
     medic-=1
     say(friend.name+"  /  Thank you for helping.",3,true)
    elif hp<100:
     hp=100
     medic-=1
  KEY_R:
   if credits>=10 and weapon:
    credits-=10
    ammo[weapon]+=[0,80,20,8,50,4,15,8,5][weapon]
    tone(370,0.28,-10)
  KEY_Q:
   if scan_cd<=0:
    scan=20
    scan_cd=18
    tone(510,0.48,-12)
    var ring=hoop(self,player.position+Vector3.UP*0.16,0.5,CY)
    var tw=create_tween()
    tw.tween_property(ring,"scale",Vector3(42,1,42),0.75)
    tw.tween_callback(ring.queue_free)
  KEY_TAB:
   map_open=not map_open
   minimap.queue_redraw()
  KEY_J:
   say("HÍREK   /   "+events[day_num%3]+"\n"+" • ".join(news),7)
  KEY_K:
   blood=not blood
   for mark in stains: mark.visible=blood
   say("Véres effektek "+("be" if blood else "ki"))
  KEY_F9:
   if reset_until>tick:
    scene_ready=false
    if FileAccess.file_exists("user://district2.json"): DirAccess.remove_absolute(ProjectSettings.globalize_path("user://district2.json"))
    get_tree().reload_current_scene()
   else:
    reset_until=tick+4
    say("F9 még egyszer • minden mentett lakó és kapcsolat törlődik!",4)
  KEY_Y:
   if wave==0:
    kills=0
    holster=false
    equip()
    spawn_wave()
   else:
    for f in foes: f.queue_free()
    foes.clear()
    for bolt in fx: bolt.queue_free()
    fx.clear()
    wave=0
    hp=100
    say("Drónpróba leállítva")
  KEY_0,KEY_1,KEY_2,KEY_3,KEY_4,KEY_5,KEY_6,KEY_7,KEY_8:
   weapon=e.physical_keycode-KEY_0
   holster=false
   equip()
  KEY_L:
   holster=not holster
   equip()
  KEY_N:
   muted=not muted
   say("Nara  /  Can you hear me?" if not muted else "Beszéd ki",3,true)
  KEY_U: music=not music
  KEY_G:
   if interact(): return
   for l in lifts:
    if Vector2(l.x,l.z).distance_to(Vector2(player.position.x,player.position.z))<2.5:
     player.position.y=(roundi(player.position.y/6)+1)%3*6+0.1
     player.velocity=Vector3.ZERO
     tone(620,0.48,-9)
     return
  KEY_E:
   if waiting: return
   if model.is_empty():
    probe()
    say("Basalt • 127.0.0.1:8080   /   Qwen keresése…")
    return
   speaking=nearest()
   if speaking and holster:
    entry.clear()
    entry.show()
    entry.grab_focus()
    Input.mouse_mode=Input.MOUSE_MODE_VISIBLE
    say(speaking.name+"  /  I'm listening.",4,true)
   else: say("Tedd el a fegyvert [L], és lépj közelebb!")

func _physics_process(dt):
 if dead or entry.visible or Input.mouse_mode!=Input.MOUSE_MODE_CAPTURED: return
 tick+=dt
 dash-=dt
 delay-=dt
 caption-=dt
 shield-=dt
 hurt=maxf(0,hurt-dt)
 veil.color=Color(1,0.03,0.14,hurt)
 if caption<=0: sub.text=""
 var dir=Vector3(int(Input.is_physical_key_pressed(KEY_D))-int(Input.is_physical_key_pressed(KEY_A)),0,int(Input.is_physical_key_pressed(KEY_S))-int(Input.is_physical_key_pressed(KEY_W)))
 if dash>2.8 and dir==Vector3.ZERO: dir=Vector3.FORWARD
 var move=player.basis*dir.normalized()*(24 if dash>2.8 else 9 if Input.is_physical_key_pressed(KEY_SHIFT) else 5.7)
 player.velocity.x=move.x
 player.velocity.z=move.z
 player.velocity.y-=dt*21
 player.move_and_slide()
 if player.is_on_floor(): jumps=2
 player.position.x=clampf(player.position.x,-29,29)
 player.position.z=clampf(player.position.z,-44,44)
 var aiming=Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT) and not holster
 follow_camera(aiming,dir!=Vector3.ZERO)
 cam.fov=lerpf(cam.fov,53 if aiming else 80,dt*14)
 recoil=maxf(0,recoil-dt*7)
 if recoil==0: ret.text="+"
 var bob=0.012*sin(tick*13) if dir!=Vector3.ZERO and not aiming else 0
 gun.position=gun.position.lerp(Vector3(0,-0.113,-0.36) if aiming else Vector3(0.27,-0.23+bob,-0.48),dt*16)
 gun.rotation.x=recoil*0.09
 if not holster and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) and delay<=0: shoot()
 lives(dt)
 combat(dt)
 district_tick(dt)
 if music:
  beat-=dt
  if beat<=0:
   beat+=0.125
   if step%4==0: tone(61,0.31,-14)
   if step%4==2: tone(3300,0.08,-25,0.9)
   if step%2==1: tone([110,110,165,130,98,147,98,82][step/2],0.22,-17)
   step=(step+1)%16
 var floor_id=clampi(int((player.position.y+0.2)/6),0,2)
 hud.text="09   /   "+["KÖDPIAC","NEONÁRKÁD","TETŐKERT"][floor_id]+"     •     "+("QWEN 4" if model else "OFFLINE")+"\n"+("HULLÁM "+str(wave)+"   /   "+str(kills)+" KIÜTÉS" if wave else "SZABAD BARANGOLÁS")
 info.text="HP   "+str(int(hp))+"     /     "+("PAJZS "+str(ceili(shield)) if shield>0 else "X  "+("KÉSZ" if dash<=0 else str(ceili(dash))))+"     //     "+("L • ELŐVÉTEL" if holster else modes[weapon]+"  "+str(ammo[weapon]))
 bar.text="0–8  FEGYVER     L  ELRAK     E  BESZÉD     G  LIFT     Y  ARÉNA     P  SÚGÓ     F10  KILÉPÉS"

func check_city():
 muted=true
 await get_tree().physics_frame
 player.position=Vector3(15,0,22)
 for floor_num in [1,2,0]:
  var event=InputEventKey.new()
  event.physical_keycode=KEY_G
  event.pressed=true
  _input(event)
  assert(abs(player.position.y-floor_num*6)<0.2)
 player.position=Vector3(0,0.1,18)
 holster=false
 spawn_wave()
 shield=20
 for idx in 3:
  weapon=idx+1
  equip()
  delay=0
  if not foes.is_empty(): cam.look_at(foes[0].position)
  shoot()
  lives(0.016)
  combat(0.016)
  await get_tree().physics_frame
 if kills<1:
  push_error("Combat did not register a kill")
  return
 for idx in [0,4,5,6,7,8]:
  weapon=idx
  equip()
  shoot()
  shells(0.02)
 var friend=crowd[1]
 friend.trust=2
 recruit(friend)
 var old_cash=credits
 for r in relays:
  player.position=r[0].position
  interact()
 if energy!=4 or credits<=old_cash or not friend.id in squad:
  push_error("Squad or relay error")
  return
 var test_c=crowd[2]
 wound(test_c,120,1)
 if test_c.hp!=0:
  push_error("Hit resolution error")
  return
 for trial in 14:
  lives(0.1)
  district_tick(0.1)
  await get_tree().physics_frame
 print("CITY_COMBAT_OK ",kills," RELAYS ",energy-1," SQUAD ",squad.size())

func photo():
 muted=true
 holster=false
 equip()
 await RenderingServer.frame_post_draw
 await RenderingServer.frame_post_draw
 var image=get_viewport().get_texture().get_image()
 image.resize(720,405)
 var b64=Marshalls.raw_to_base64(image.save_jpg_to_buffer(0.82))
 for k in range(0,b64.length(),3000): print("VIEW_",b64.substr(k,3000))
 get_tree().quit()

func market():
 var labels=["SUSHI","MODS","RAMEN","KÖD","DATA","TEA"]
 for side in [-1,1]:
  var col=CY if side>0 else PK
  for i in 6:
   var z=11-i*9
   var x=side*6.9
   var tint=AU if i%2==0 else col
   solid(Vector3(x,0.48,z),Vector3(2.6,0.96,3.8),"44324b")
   box(self,Vector3(x,1,z),Vector3(2.85,0.1,4),"13142a")
   box(self,Vector3(x,0.8,z+1.93),Vector3(2.55,0.06,0.1),tint,1.8)
   for a in [-1,1]:
    box(self,Vector3(x+a*1.22,1.87,z+1.78),Vector3(0.095,2,0.095),"713752")
    box(self,Vector3(x+a*1.22,1.87,z-1.78),Vector3(0.095,2,0.095),"713752")
   for k in 9:
    box(self,Vector3(x-1.44+k*0.36,2.95,z),Vector3(0.36,0.18,4.7),"c63550" if k%2 else "ffc485",0.48).rotation.x=0.11
    box(self,Vector3(x-1.44+k*0.36,2.55,z+2.32),Vector3(0.36,0.33,0.08),"c63550" if k%2 else "ffc485",0.5)
    box(self,Vector3(x-1+k*0.25,1.21,z+1.43),Vector3(0.18,0.3+(k%3)*0.13,0.23),[AU,"a4fdae",PK][k%3],0.7)
   for k in 3:
    var px=x-0.8+k*0.8
    box(self,Vector3(px,2.16,z+2),Vector3(0.31,0.48,0.31),tint,1.5)
    for h in [1.91,2.41]:
     box(self,Vector3(px,h,z+2),Vector3(0.33,0.05,0.33),"35213c")
   lamp(Vector3(x,1.9,z+2.45),tint,5.5,4)
   box(self,Vector3(x,3.43,z+1),Vector3(3.1,0.91,0.18),"120f29")
   sign3(Vector3(x,3.43,z+1.12),labels[(i+int(side+1))%6],col,0.011)
   box(self,Vector3(side*7.9,3,z-3),Vector3(0.38,6,0.46),"37374e")
   box(self,Vector3(side*7.66,3,z-3),Vector3(0.06,5.6,0.12),col,1.2)
  for k in 15:
   box(self,Vector3(side*4.85,0.017,36-k*5),Vector3(0.08,0.025,4.6),"7d7a96",0.24)
 for i in 17:
  var h = 4.65+0.013*(i-8)*(i-8)
  box(self,Vector3((i-8)*0.88,h,8),Vector3(0.91,0.04,0.04),"272339")
  if i%2==0:
   box(self,Vector3((i-8)*0.88,h-0.25,8),Vector3(0.23,0.41,0.23),AU if i%4 else PK,1.7)
 lamp(Vector3(0,4,13),"ff9776",10,3.6)
 lamp(Vector3(-3,3,18),CY,9,3)

const MINT="76ff97"
var grids=[]
var parks=[]
var cars=[]
var spinning=[]
var relays=[]
var shards=[]
var ammo=[0,180,48,20,90,6,40,16,10]
var modes=["KÖZELHARC","PULSE","SCATTER","NOVA","LÁNGSZÓRÓ","GRÁNÁT","GRAVITON","ARC","STASIS"]
var credits=80
var clock=192.0
var heat=0.0
var scan=0.0
var scan_cd=0.0
var medic=3
var squad=[]
var blood=true
var stains=[]
var map_open=false
var minimap=Control.new()
var objective=Label.new()
var news=[]
var old_hour=-1
var reset_until=0.0
var kills_total=0
var combo=0
var combo_end=0.0
var energy=1
var grenades=[]
var day_num=1
var action_cd=0.0
var first_person=true
var body_model=Node3D.new()
var is_check=false
var save_timer=8.0
var sun=DirectionalLight3D.new()
var scene_ready=false
var events=["Ködpiaci éjszaka","Neonárkád • gépek bálja","Tetőkert • fényfesztivál"]
var places=[Vector3(-3,0,10),Vector3(3,0,-13),Vector3(-17,6,-6),Vector3(17,6,9),Vector3(-17,12,8),Vector3(18,12,-10)]
var names_area=["Piac","Klinika","Neonklub","Műhely","Szilvaliget","Helix tér"]

func hoop(root,p,radius,col,vertical=false,n=26):
 var ring=put(root,Node3D.new(),p)
 if vertical: ring.rotation.x=PI/2
 for i in n:
  var a=TAU*i/n
  box(ring,Vector3(sin(a)*radius,0,cos(a)*radius),Vector3(TAU*radius/n*0.98,0.075,0.082),col,1.9).rotation.y=a
 return ring

func sphere(root,p,size,col,power):
 var orb=put(root,MeshInstance3D.new(),p)
 var mesh=SphereMesh.new()
 mesh.radius=size
 mesh.height=size*2
 mesh.radial_segments=16
 mesh.rings=8
 mesh.material=material(col,power)
 orb.mesh=mesh
 return orb

func districts():
 sun.rotation_degrees=Vector3(-35,-25,0)
 sun.light_color=Color("acdfff")
 sun.light_energy=0.55
 add_child(sun)
 sphere(self,Vector3(-23,39,-67),13,"ffa59b",2)
 for k in 4:
  var train=put(self,Node3D.new(),Vector3(0,16+k*3,-38+23*k))
  cars.append(train)
  for j in 3:
   box(train,Vector3(j*7,0,0),Vector3(6.7,1.85,2.1),"45315a")
   box(train,Vector3(j*7,0,0),Vector3(6.71,0.66,2.18),CY if k%2 else PK,1.5)
   for b in 6: box(train,Vector3(j*7-3+b*1.1,0,0),Vector3(0.13,0.86,2.2),"16132b")
  box(self,Vector3(0,14.9+k*3,-38+23*k),Vector3(85,0.18,1.1),"28223d")
 for side in [-1,1]:
  for z in [-39,-20,17,36]:
   var x=side*25
   box(self,Vector3(x,8.35,z),Vector3(7,4.7,8),"362348")
   for k in 7:
    box(self,Vector3(x-side*3.55,6.6+k*0.61,z),Vector3(0.15,0.12,7.8),CY if k%2 else PK,1.5)
   box(self,Vector3(x,10.7,z),Vector3(8,0.21,8.5),"9a75ff",1.3)
   sign3(Vector3(x-side*3.83,8.3,z),"H O T E L" if z>0 else "A R C A D E","ffffdc",0.018,-side*PI/2)
  for z in range(-39,40,6):
   var x=side*10
   box(self,Vector3(x,13.1,z),Vector3(0.23,2.2,0.23),"522443")
   for j in 6:
    var a=j*TAU/6
    var b=Vector3(x,13.9,z)+Vector3(sin(a),0,cos(a))*0.84
    box(self,b,Vector3(0.17,0.2,2), "6a4250").rotation=Vector3(0.45,a,0)
    sphere(self,b+Vector3(0,0.64,0),0.79,"ce386e" if j%2 else "ef779e",0.52)
  for z in [-14,12]:
   for i in range(-2,3):
    box(self,Vector3(side*19,12.05,z+i*0.7),Vector3(6,0.09,0.055),MINT,1.5)
  for y in [6,12]:
   for z in [-28,0,28]:
    for j in [-1,1]:
     box(self,Vector3(side*5,y+0.52,z+j*2.9),Vector3(0.1,1.04,0.1),"444164")
     box(self,Vector3(0,y+1,z+j*2.9),Vector3(10,0.055,0.055),CY,1.4)
 for i in places.size():
  var p=places[i]
  var col=[AU,MINT,PK,CY,MINT,AU][i]
  hoop(self,p+Vector3.UP*0.07,2.35,col)
  var label=sign3(p+Vector3.UP*2.8,names_area[i].to_upper(),col,0.008)
  label.billboard=BaseMaterial3D.BILLBOARD_ENABLED
  lamp(p+Vector3.UP*3.3,col,7,3)
 for i in 12:
  var b=box(self,Vector3(-21,7.4,-10+i*0.7),Vector3(0.24,2.8,0.45),PK if i%2 else CY,2)
  parks.append(b)
 for i in 3:
  var ring=hoop(self,Vector3(21,15,-10),2.5+i*0.6,[AU,CY,PK][i],true)
  spinning.append(ring)
 sphere(self,Vector3(21,15,-10),1,CY,3)
 for p in [Vector3(1,0,-27),Vector3(-16,6,-17),Vector3(16,12,6)]:
  var root=put(self,Node3D.new(),p)
  box(root,Vector3.UP*0.6,Vector3(0.7,1.2,0.7),"475172")
  hoop(root,Vector3.UP*1.8,0.64,AU,true,14)
  sphere(root,Vector3.UP*1.8,0.32,AU,4)
  var s=sign3(p+Vector3.UP*3,"[G]  RELÉ  0"+str(relays.size()+1),AU,0.008)
  s.billboard=BaseMaterial3D.BILLBOARD_ENABLED
  relays.append([root,s])
 for i in 3:
  var grid=AStarGrid2D.new()
  grid.region=Rect2i(-29,-44,59,89)
  grid.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
  grid.update()
  for x in range(-29,30):
   for z in range(-44,45):
    var blocked=abs(x)>=21 or (i>0 and abs(x)<9 and abs(z-roundi(z/28.0)*28)>2)
    if abs(abs(x)-12)<=2 and abs(z-roundi(z/26.0)*26)<=2: blocked=true
    if i==0 and abs(abs(x)-7)<=2 and z>=-37 and z<=14: blocked=true
    if i==2 and abs(x)==10: blocked=true
    grid.set_point_solid(Vector2i(x,z),blocked)
  grids.append(grid)
 for c in crowd: character(c)

func character(c):
 c.hp=100
 c.role=c.id%3
 c.route=[]
 c.to=places[c.id%6]
 c.home=c.node.position
 c.next=0.0
 c.burn=0.0
 c.ice=0.0
 c.age=20+(c.id*7)%41
 c.partner=-1
 c.rescue=-1
 c.cash=25
 c.last=0.0
 c.node.name="Citizen"+str(c.id)
 var badge=Label3D.new()
 put(c.node,badge,Vector3.UP*2.18)
 badge.pixel_size=0.005
 badge.font_size=42
 badge.billboard=BaseMaterial3D.BILLBOARD_ENABLED
 badge.modulate=Color(CY)
 badge.visible=false
 c.badge=badge
 box(c.node,Vector3(0,1.46,0),Vector3(0.24,0.16,0.23),"413044")
 box(c.node,Vector3(0,1.81,-0.01),Vector3(0.41,0.22,0.4),["852557","333958","663541"][c.role])
 for j in 4:
  var limb=c.limbs[j][1]
  box(limb,Vector3(0,-0.39,0.04),Vector3(0.18,0.14,0.26),"472e48")
  sphere(c.limbs[j][0],Vector3.ZERO,0.118,"394360",0)
 c.face=c.node.get_child(1)

func event_log(line):
 news.push_front(line)
 if news.size()>5: news.pop_back()

func grid_point(grid,p):
 var cell=Vector2i(roundi(p.x),roundi(p.z))
 for r in 8:
  for x in range(-r,r+1):
   for z in range(-r,r+1):
    var test=cell+Vector2i(x,z)
    if grid.is_in_boundsv(test) and not grid.is_point_solid(test): return test
 return Vector2i(15,22)

func travel(c,goal,speed,dt):
 var n=c.node
 var floor_id=roundi(n.position.y/6)
 var level=clampi(roundi(goal.y/6),0,2)
 var target=goal
 if level!=floor_id:
  target=Vector3(15 if n.position.x>=0 else -15,n.position.y,22 if n.position.z>=0 else -22)
  if n.position.distance_to(target)<1.5:
   n.position.y=level*6
   c.route=[]
   c.next=0
   return
 if c.next<=tick:
  c.next=tick+1.6+c.id*0.018
  var grid=grids[floor_id]
  var path=grid.get_id_path(grid_point(grid,n.position),grid_point(grid,target))
  c.route=[]
  for key in path: c.route.append(Vector3(key.x,n.position.y,key.y))
 while not c.route.is_empty() and n.position.distance_to(c.route[0])<0.18: c.route.pop_front()
 if c.route.is_empty(): return
 var delta_pos=c.route[0]-n.position
 n.rotation.y=lerp_angle(n.rotation.y,atan2(delta_pos.x,delta_pos.z),dt*10)
 n.position=n.position.move_toward(c.route[0],speed*dt)

func setup_ui():
 words(objective,Vector2(45,113),19,AU)
 ui.add_child(minimap)
 minimap.mouse_filter=Control.MOUSE_FILTER_IGNORE
 minimap.draw.connect(draw_map)
 for p in [Vector3(-3,0.62,1),Vector3(4,0.62,-8),Vector3(-18,6.62,16),Vector3(17,12.62,-4),Vector3(4,0.62,31)]:
  var s=solid(p,Vector3(1.05,1.24,1.05),"204f61")
  box(s,Vector3(0,0.3,0),Vector3(1.1,0.09,1.1),CY,2)
  shards.append(s)

func draw_map():
 var p=player.position
 var center=Vector2(803,413) if map_open else Vector2(1460,132)
 var scale_map=7 if map_open else 2
 var origin=Vector2.ZERO if map_open else Vector2(p.x,p.z)
 var rect=Vector2(230,325) if map_open else Vector2(106,106)
 minimap.draw_rect(Rect2(center-rect,rect*2),Color(0.02,0.03,0.1,0.87))
 minimap.draw_rect(Rect2(center-rect,rect*2),Color(CY),false,1)
 var level=clampi(roundi(p.y/6),0,2)
 var dots=[]
 for l in lifts: dots.append([l,CY,5,"LIFT"])
 for i in places.size():
  if i/2==level: dots.append([places[i],AU,7,names_area[i]])
 for r in relays:
  if r[0].visible and r[0].position.y==6*level: dots.append([r[0].position,PK,6,"RELÉ"])
 for c in crowd:
  if c.hp>0 and abs(c.node.position.y-6*level)<2: dots.append([c.node.position,MINT if c.id in squad else "aaaac8",3,""])
 for f in foes: dots.append([f.position,"ff2741",5,""])
 dots.append([p,"ffffff",5,"TE"])
 for point in dots:
  var xy=center+(Vector2(point[0].x,point[0].z)-origin)*scale_map
  if abs(xy.x-center.x)>rect.x-5 or abs(xy.y-center.y)>rect.y-5: continue
  minimap.draw_circle(xy,point[2],Color(point[1]))
  if map_open and point[3]!="": minimap.draw_string(ThemeDB.fallback_font,xy+Vector2(7,-6),point[3],HORIZONTAL_ALIGNMENT_LEFT,-1,16,Color(point[1]))
 var at=center+(Vector2(p.x,p.z)-origin)*scale_map
 minimap.draw_line(at,at+Vector2(-player.basis.z.x,-player.basis.z.z)*17,Color.WHITE,3)

func interact():
 if action_cd>0: return true
 for r in relays:
  if r[0].visible and player.position.distance_to(r[0].position)<3:
   r[0].hide()
   r[1].hide()
   energy+=1
   credits+=25
   shield=10
   tone(700,0.55,-10)
   if energy==4:
    credits+=150
    event_log("Él a hálózat. A torony újra sugároz.")
    say("HÁLÓZAT ONLINE   •   150 ₡    /    rövidebb kitérés-töltés",5)
   else: say("RELÉ AKTÍV   /   "+str(energy-1)+" / 3    +25 ₡")
   return true
 for i in places.size():
  if player.position.distance_to(places[i])>3: continue
  action_cd=2
  match i:
   0:
    if credits>=5:
     credits-=5
     hp=minf(100,hp+25)
     say("Ramen  •  +25 HP")
    else: say("5 ₡ kell a ramenhez")
   1:
    hp=100
    medic=3
    say("Klinika   /   ellátás és kötszerpótlás")
   2:
    music=true
    clock+=24
    say("Klub • két óra eltelt")
   3:
    credits+=35
    clock+=36
    say("Műszak  •  +35 ₡")
   4:
    clock+=72
    heat=0
    say("Liget • hat óra pihenés")
   5:
    shield=15
    say("Helix • 15 másodperc pajzs")
  return true
 return false

func district_tick(dt):
 shells(dt)
 action_cd-=dt
 heat=maxf(0,heat-dt*1.25)
 if heat>=55 and foes.is_empty() and not wave:
  spawn_wave(true)
  heat=32
  say("RIADÓ   /   a városőrség megérkezett")
 scan-=dt
 scan_cd-=dt
 save_timer-=dt
 if save_timer<=0 and not is_check and not dead:
  save_city()
  save_timer=8
 if Engine.get_physics_frames()%5==0: minimap.queue_redraw()
 var focus=nearest()
 var prompt=""
 if focus and holster: prompt="   /   E • beszéd    F • "+("elengedés" if focus.id in squad else "toborzás")+"   "+focus.name
 for i in places.size():
  if player.position.distance_to(places[i])<3: prompt="   G • "+["Ramen 5 ₡","Gyógyulás","Tánc","Munka +35 ₡","Pihenés","Pajzs"][i]
 for r in relays:
  if r[0].visible and player.position.distance_to(r[0].position)<3: prompt="   G • RELÉ BEKAPCSOLÁSA"
 objective.text="NAP %02d    %02d:%02d    /    %d ₡    •    RELÉ %d/3    •    CSAPAT %d/2    •    H +%d"%[day_num,int(clock/12)%24,int(clock*5)%60,credits,energy-1,squad.size(),medic]+prompt
 if tick<combo_end and combo>1: objective.text+="\n×"+str(combo)+"  SOROZAT"
 if heat>0: objective.text+="   /   RIADÓ "+str(ceili(heat))

func save_city():
 var people=[]
 for c in crowd:
  people.append([c.hp,c.trust,c.age,c.partner,c.cash,c.node.position.x,c.node.position.y,c.node.position.z])
 var flags=[]
 for r in relays: flags.append(r[0].visible)
 var file=FileAccess.open("user://district2.tmp",FileAccess.WRITE)
 if file==null: return
 file.store_string(JSON.stringify([day_num,clock,credits,people,squad,history,flags,news,kills_total]))
 file.close()
 DirAccess.rename_absolute(ProjectSettings.globalize_path("user://district2.tmp"),ProjectSettings.globalize_path("user://district2.json"))

func restore_city():
 if not FileAccess.file_exists("user://district2.json"): return
 var state=JSON.parse_string(FileAccess.get_file_as_string("user://district2.json"))
 if not state is Array or state.size()!=9: return
 day_num=int(state[0])
 clock=state[1]
 credits=int(state[2])
 for i in mini(state[3].size(),54):
  if i>=crowd.size():
   resident(i)
   character(crowd[i])
  var c=crowd[i]
  var a=state[3][i]
  c.hp=a[0]
  c.trust=int(a[1])
  c.age=int(a[2])
  c.partner=int(a[3])
  c.cash=int(a[4])
  c.node.position=Vector3(a[5],a[6],a[7])
  if c.hp<=0: c.node.hide()
  if c.age<18: c.node.scale=Vector3.ONE*0.56
 for idx in state[4]: squad.append(int(idx))
 history=state[5]
 for i in 3:
  if not state[6][i]:
   relays[i][0].hide()
   relays[i][1].hide()
   energy+=1
 news=state[7]
 kills_total=int(state[8])

var legs=[]
var rifle=Node3D.new()
var mic_thread=Thread.new()
var listening=false
var mic_id=-1

func build_hero():
 put(player,body_model,Vector3.ZERO)
 box(body_model,Vector3(0,1.1,0),Vector3(0.58,0.75,0.41),"253149")
 box(body_model,Vector3(0,1.65,0),Vector3(0.41,0.42,0.42),"241c32")
 box(body_model,Vector3(0,1.67,0.02),Vector3(0.43,0.09,0.43),CY,1.4)
 box(body_model,Vector3(0,1.39,0.04),Vector3(0.64,0.17,0.5),"ff5827",0.85)
 box(body_model,Vector3(0,1.14,0.25),Vector3(0.43,0.52,0.15),"10132a")
 for j in 3: box(body_model,Vector3((j-1)*0.07,1.15,0.329),Vector3(0.032,0.28-j*0.04,0.02),CY,2)
 for side in [-1,1]:
  var knee=put(body_model,Node3D.new(),Vector3(side*0.16,0.8,0))
  legs.append(knee)
  box(knee,Vector3(0,-0.38,0),Vector3(0.24,0.76,0.28),"212445")
  box(knee,Vector3(0,-0.69,0),Vector3(0.26,0.16,0.32),"131426")
  box(body_model,Vector3(side*0.37,1.25,-0.18),Vector3(0.21,0.23,0.63),"302d47")
  box(body_model,Vector3(side*0.37,1.27,0.05),Vector3(0.24,0.23,0.24),"da4526")
 put(body_model,rifle,Vector3(0.36,1.33,-0.61))
 box(rifle,Vector3.ZERO,Vector3(0.2,0.22,0.89),"192233")
 box(rifle,Vector3(0,0.12,0),Vector3(0.07,0.022,0.75),CY,2)
 body_model.hide()

func follow_camera(aiming,walking):
 var origin=player.position+Vector3.UP*1.62
 var third=not first_person and not aiming
 var dest=origin+cam.global_basis*Vector3(0.78,0.43,3.3) if third else origin
 if third:
  var block=clear_path(origin,dest)
  if block: dest=block.position+block.normal*0.15
 cam.global_position=dest
 body_model.visible=third and dest.distance_to(origin)>1.25
 rifle.visible=not holster
 gun.visible=not body_model.visible and not holster
 for j in legs.size():
  legs[j].rotation.x=sin(tick*11+j*PI)*0.52 if walking else 0.0

func capture():
 var lines=[]
 var cmd="Add-Type -AssemblyName System.Speech; $r=New-Object System.Speech.Recognition.SpeechRecognitionEngine; $r.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar)); $r.SetInputToDefaultAudioDevice(); $r.InitialSilenceTimeout=[TimeSpan]::FromSeconds(5); $r.BabbleTimeout=[TimeSpan]::FromSeconds(6); $a=$r.Recognize([TimeSpan]::FromSeconds(6)); if($a){[Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($a.Text)))}; $r.Dispose()"
 var result=OS.execute("powershell.exe",["-NoProfile","-NonInteractive","-Command",cmd],lines)
 var encoded="".join(lines).strip_edges()
 return Marshalls.base64_to_utf8(encoded) if result==0 and not encoded.is_empty() else ""

func microphone():
 if OS.get_name()!="Windows" or listening or waiting or model.is_empty() or voice_thread.is_alive():
  say("Várd meg a mondat végét és a Qwen kapcsolatot!",3)
  return
 var c=nearest()
 if not c or not holster:
  say("L • tedd el a fegyvert, lépj közelebb!")
  return
 mic_id=c.id
 listening=true
 say("MIKROFON   /   "+c.name+" • mondj egy rövid mondatot",9)
 mic_thread.start(capture)

func _process(_dt):
 if listening and not mic_thread.is_alive():
  var result=mic_thread.wait_to_finish()
  listening=false
  if dead or entry.visible or waiting or not holster or crowd[mic_id].hp<=0 or player.position.distance_to(crowd[mic_id].node.position)>8: return
  if result.is_empty():
   say("Nincs felismert beszéd • E billentyűvel írhatsz.")
  elif Input.mouse_mode==Input.MOUSE_MODE_CAPTURED:
   speaking=crowd[mic_id]
   ask(result)
