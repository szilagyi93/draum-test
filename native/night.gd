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
var audio = AudioStreamPlayer.new()
var beat = 0.0
var step = 0
var sounds = {}
var music = true
var contrast = false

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
   m.emission_energy_multiplier = power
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
 env.glow_intensity = 1.1
 env.glow_bloom = 0.13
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

func _ready():
 city()
 put(self,cam,Vector3(0,2,18))
 print("CITY_READY")
