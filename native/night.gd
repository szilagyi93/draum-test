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
var weapon = 0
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
 label.modulate = Color(col)*2.0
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
 Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
 say("KÖDPIAC   //   E • beszélgetés     Y • arénaharc     G • lift     P • súgó",6)
 print("CITY_READY")
 if "--smoke" in OS.get_cmdline_user_args(): check_city()
 if "--photo" in OS.get_cmdline_user_args(): photo()

func equip():
 for child in gun.get_children(): child.queue_free()
 var col = [CY,AU,PK][weapon]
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
  var d = player.position.distance_to(c.node.position)
  if d<best:
   best=d
   candidate=c
 return candidate

func lives(dt):
 greeting -= dt
 for c in crowd:
  var n = c.node
  var dist = n.position.distance_to(player.position)
  c.cool -= dt
  c.fear -= dt
  c.wave -= dt
  var stop = dist<4 and holster and c.fear<=0
  if dist<7 and not holster and -cam.global_basis.z.dot((n.position+Vector3.UP-cam.global_position).normalized())>0.94:
   if c.fear<=0 and greeting<0:
    say(c.name+"  /  Please, put that away!",3,true)
    greeting=4
   c.fear=4
   c.dir=1 if n.position.z>player.position.z else -1
  if stop:
   n.rotation.y = atan2(player.position.x-n.position.x,player.position.z-n.position.z)
   if greeting<=0 and c.cool<=0 and not waiting:
    c.wave=2
    greeting=11
    c.cool=40
    say(c.name+"  /  "+("Good to see you again! How did it go?" if c.trust>0 else ["Hey, you! What brings you here?","Hi! Are you looking for someone?","Ever been up on the roof?","Do you like the music here?"][c.id%4]),5,true)
  else:
   if abs(n.position.z)>38: c.dir=-signf(n.position.z)
   n.position.z+=dt*c.dir*(4.6 if c.fear>0 else 1.25)
   n.rotation.y=0 if c.dir>0 else PI
  if dist>29: continue
  for j in 4:
   var swing = sin(tick*(12 if c.fear>0 else 6)+c.id)*(1 if j in [0,3] else -1)
   c.limbs[j][0].rotation.x = 2.45 if j==1 and c.wave>0 else (0 if stop else swing*0.49)
   c.limbs[j][1].rotation.x = (sin(tick*11)*0.55 if j==1 and c.wave>0 else -0.42 if j%2 else maxf(0,swing)*0.55 if not stop else 0.0)

func say(line,seconds=3.0,voice=false):
 sub.text=line
 caption=seconds
 if voice and not muted and OS.get_name()=="Windows" and not voice_thread.is_alive():
  if voice_thread.is_started(): voice_thread.wait_to_finish()
  voice_thread.start(speak.bind(line.get_slice("  /  ",1)))

func speak(line):
 var data = Marshalls.utf8_to_base64(line.left(240))
 var cmd = "Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $v=$s.GetInstalledVoices()|Where-Object {$_.VoiceInfo.Culture.Name -like 'en-*'}|Select-Object -First 1; if($v){$s.SelectVoice($v.VoiceInfo.Name)}; $s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+data+"'))); $s.Dispose()"
 OS.execute("powershell.exe",["-NoProfile","-NonInteractive","-Command",cmd])

func _exit_tree():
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
 var messages = [{"role":"system","content":"You are "+who+", a curious resident of the neon market in Budapest. Speak very simple English, max 20 words. Respond to Hungarian too. Ask about the visitor. Trust: "+str(speaking.trust)+". If asked for combat help, end with [shield]."}]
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
   if "qwen" in str(item.id).to_lower():
    model=item.id
    break
  return
 if speaking==null or data.get("choices",[]).is_empty(): return
 var reply = str(data.choices[0].message.content).strip_edges()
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

func shoot():
 delay=[0.102,0.68,1.05][weapon]
 recoil=1
 tone([120,64,330][weapon],0.33,-6,0.47)
 var start=cam.global_position
 var col=[CY,AU,PK][weapon]
 for i in [1,10,1][weapon]:
  var spread=0.088 if weapon==1 else 0.0
  var dir=(cam.global_basis*Vector3(randf_range(-spread,spread),randf_range(-spread,spread),-1)).normalized()
  var end=start+dir*90
  var wall=clear_path(start,end)
  if wall: end=wall.position
  var hit=null
  for f in foes:
   var delta_pos=f.position-start
   var along=delta_pos.dot(dir)
   if along>0 and along<start.distance_to(end) and (delta_pos-dir*along).length()<0.86*f.scale.x:
    end=start+dir*along
    hit=f
  beam(gun.to_global(Vector3(0,0,-0.5)),end,col,0.085 if weapon==2 else 0.025)
  if hit or wall: burst(end,col,4)
  for f in foes.duplicate():
   if f==hit or (weapon==2 and f.position.distance_to(end)<5):
    f.set_meta("hp",f.get_meta("hp")-[29,17,110][weapon])
    ret.text="×"
    if f.get_meta("hp")<=0:
     burst(f.position,PK,24)
     foes.erase(f)
     f.queue_free()
     kills+=1
     hp=minf(100,hp+6)
     tone(55,0.6,-7,0.65)
     if foes.is_empty(): next_wave=4

func spawn_wave():
 wave+=1
 say("HULLÁM  0"+str(wave)+" / 05   •   "+("ŐRSZEM" if wave==5 else "LÉGIRIADÓ"))
 for i in range(wave+3):
  var f=Node3D.new()
  var boss=wave==5 and i==0
  var pos=player.position+player.global_basis*Vector3((i-wave*0.5-1)*3,2.4,-12-abs(i-3))
  pos.x=clampf(pos.x,-18,18)
  pos.z=clampf(pos.z,-41,41)
  put(self,f,pos)
  f.set_meta("hp",650 if boss else 85)
  f.set_meta("cool",1.3+i*0.23)
  if boss: f.scale=Vector3.ONE*2.1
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
  var target=cam.global_position
  var dir=f.position.direction_to(target)
  var d=f.position.distance_to(target)
  if d>0.01 and absf(dir.y)<0.999: f.look_at(target,Vector3.UP,true)
  var goal=dir*clampf(d-6,-3,3)+Vector3(sin(tick+f.get_index()),0,cos(tick*1.4+f.get_index()))
  goal.y=target.y+0.65+0.45*sin(tick*3+f.get_index())-f.position.y
  f.position+=goal*dt
  var cooldown=f.get_meta("cool")-dt
  if cooldown<=0 and d<23 and clear_path(f.position,target).is_empty():
   var bolt=box(self,f.position,Vector3(0.16,0.16,0.42),PK,5)
   if absf(dir.y)<0.999: bolt.look_at(target)
   bolt.set_meta("velocity",dir*14)
   bolt.set_meta("ttl",2.0)
   fx.append(bolt)
   cooldown=2.3
  f.set_meta("cool",cooldown)
 for bolt in fx.duplicate():
  var dest=bolt.position+bolt.get_meta("velocity")*dt
  var life=bolt.get_meta("ttl")-dt
  var impact=dest.distance_to(cam.global_position)<0.69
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
   sub.text="SZÜNET   /   Kattints a folytatáshoz    F10 • kilépés\nWASD • mozgás    Shift • futás    Space ×2 • dupla ugrás    X • kitérés\nE • beszélgetés    N • beszéd    U • zene    Y • drónharc    L • fegyver"
  KEY_F10: get_tree().quit()
  KEY_SPACE:
   if jumps>0:
    player.velocity.y=8.6
    jumps-=1
    tone(280,0.16,-16)
  KEY_X:
   if dash<=0:
    dash=3
    tone(148,0.35,-10)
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
  KEY_1,KEY_2,KEY_3:
   weapon=e.physical_keycode-KEY_1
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
 cam.fov=lerpf(cam.fov,53 if aiming else 80,dt*14)
 recoil=maxf(0,recoil-dt*7)
 if recoil==0: ret.text="+"
 var bob=0.012*sin(tick*13) if dir!=Vector3.ZERO and not aiming else 0
 gun.position=gun.position.lerp(Vector3(0,-0.113,-0.36) if aiming else Vector3(0.27,-0.23+bob,-0.48),dt*16)
 gun.rotation.x=recoil*0.09
 if not holster and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) and delay<=0: shoot()
 lives(dt)
 combat(dt)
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
 info.text="HP   "+str(int(hp))+"     /     "+("PAJZS "+str(ceili(shield)) if shield>0 else "X  "+("KÉSZ" if dash<=0 else str(ceili(dash))))+"     //     "+("L • ELŐVÉTEL" if holster else ["01   PULSE","02   SCATTER","03   NOVA"][weapon])
 bar.text="1–3  FEGYVER     L  ELRAK     E  BESZÉD     G  LIFT     Y  ARÉNA     P  SÚGÓ     F10  KILÉPÉS"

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
  weapon=idx
  equip()
  delay=0
  if not foes.is_empty(): cam.look_at(foes[0].position)
  shoot()
  lives(0.016)
  combat(0.016)
  await get_tree().physics_frame
 assert(kills>0)
 print("CITY_COMBAT_OK ",kills)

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
