"""Build an ORIGINAL Titan armour prototype over CC0 Blender Studio head anatomy.
Use Blender 4.3.2 with Human Base Meshes v1.4.1 loaded. Run from scratch workdir.
Obtain titan.high.glb from the game's registered Titan rig, not a third-party rip.
"""
import bpy,bmesh,json,math,struct
from mathutils import Matrix,Quaternion,Vector as V
from math import sin,cos,pi,exp
from pathlib import Path
old=Path("titan.high.glb").read_bytes()
rig=json.loads(old[20:20+struct.unpack_from('<I',old,12)[0]])
nodes=rig["nodes"]; idx={x["name"]:i for i,x in enumerate(nodes)}
parents={c:i for i,x in enumerate(nodes) for c in x.get("children",[])}
def mtx(i):
 x=nodes[i];q=x.get("rotation",(0,0,0,1));m=Matrix.LocRotScale(V(x.get("translation",(0,0,0))),Quaternion((q[3],*q[:3])),V(x.get("scale",(1,1,1))))
 return mtx(parents[i])@m if i in parents else m
M={k:mtx(i) for k,i in idx.items()}
def pt(k):return M[k].translation
def local(k,x,y,z):return M[k]@V((x,y,z))
head="GEO-head_sculpting_realistic"
donor=[bpy.data.objects[head+x] for x in ("",".sclera.L",".sclera.R",".iris.L",".iris.R")]
bpy.ops.scene.new(type="NEW");sc=bpy.context.scene
palette=[
 ["Purple skin","482957","a665a9",0],
 ["Forged bronze","69401e","efb958",0],
 ["Gold edge","a76324","ffdc95",0],
 ["Midnight cloth","18203a","465984",0],
 ["Team enamel","566372","f2f1ea",1],
 ["Underlayer","181b29","59616d",0],
 ["Ruby gem","7b2148","ff8fb0",0],
 ["Jade gem","146667","68ecc8",0],
 ["Amethyst gem","51236d","d4a0ff",0],
 ["Eye ivory","7e6879","e6c7b8",0],
 ["Amber iris","44251d","d88943",0],
]
def linear(h):
 x=[c/255 for c in bytes.fromhex(h)]
 return [c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in x]
mats=[]
for key,d,l,t in palette:
 a,b=linear(d),linear(l);m=bpy.data.materials.new(key);m.use_nodes=True;n=m.node_tree.nodes["Principled BSDF"]
 col=(*(x*.22+y*.78 for x,y in zip(a,b)),1)
 n.inputs["Base Color"].default_value=col
 n.inputs["Roughness"].default_value=.38 if key in ("Forged bronze","Gold edge") else .63
 n.inputs["Metallic"].default_value=.26 if key in ("Forged bronze","Gold edge") else .0
 if key.endswith(" gem"):n.inputs["Emission Color"].default_value=col;n.inputs["Emission Strength"].default_value=.45
 mats.append(m)
meshes=[]
def B(v):return (v[0],-v[2],v[1])
def G(v):return (v[0],v[2],-v[1])
def shape(name,verts,faces,mat,ws):
 data=bpy.data.meshes.new(name);data.from_pydata([B(v) for v in verts],[],faces);data.update()
 bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free()
 o=bpy.data.objects.new(name,data);sc.collection.objects.link(o);o.data.materials.append(mats[mat])
 for p in data.polygons:p.use_smooth=True
 if isinstance(ws,str):ws=[[(ws,1.)]]*len(verts)
 for group in sorted({k for w in ws for k,v in w}):
  g=o.vertex_groups.new(name=group)
  for i,w in enumerate(ws):
   for k,v in w:
    if k==group and v>0:g.add([i],v,"REPLACE")
 meshes.append((o,mat));return o
def lathe(name,rs,mat,bone,n=20,power=1.):
 verts=[];faces=[];weights=[]
 for j,(p,w,d,*mix) in enumerate(rs):
  axis=(V(rs[min(j+1,len(rs)-1)][0])-V(rs[max(j-1,0)][0])).normalized()
  x=axis.cross(V((0,0,1))).normalized();z=x.cross(axis).normalized()
  for i in range(n):
   a=2*pi*i/n
   verts.append(V(p)+x*w*math.copysign(abs(cos(a))**power,cos(a))+z*d*math.copysign(abs(sin(a))**power,sin(a)))
   weights.append(mix[0] if mix else [(bone,1)])
 for j in range(len(rs)-1):
  for i in range(n):
   a=j*n+i;b=j*n+(i+1)%n;faces.append((a,b,b+n,a+n))
 faces += [tuple(range(n-1,-1,-1)),tuple((len(rs)-1)*n+i for i in range(n))]
 return shape(name,verts,faces,mat,weights)
def egg(name,c,r,mat,bone,n=20,h=9):
 c=V(c);v=[c-V((0,r[1],0))];faces=[]
 for j in range(1,h):
  a=j*pi/h
  for i in range(n):
   b=i*2*pi/n;v.append(c+V((r[0]*sin(a)*cos(b),-r[1]*cos(a),r[2]*sin(a)*sin(b))))
 v.append(c+V((0,r[1],0)));end=len(v)-1
 for i in range(n):
  faces+=[(0,1+(i+1)%n,1+i),(end,end-n+i,end-n+(i+1)%n)]
 for j in range(h-2):
  for i in range(n):
   a=1+j*n+i;b=1+j*n+(i+1)%n;faces.append((a,b,b+n,a+n))
 return shape(name,v,faces,mat,bone)
def shell(name,points,widths,mat,bone,owner,lift=.010):
 centers=[V((*p,0)) for p in points];verts=[];faces=[]
 for j,p in enumerate(centers):
  direction=(centers[min(j+1,len(centers)-1)]-centers[max(0,j-1)]).normalized()
  across=V((-direction.y,direction.x,0))
  for i in range(7):
   t=(i-3)/3;v=p+across*t*widths[j]
   yes,where,_,_=owner.ray_cast(V((v.x,-1,v.y)),V((0,1,0)))
   if not yes:yes,where,_,_=owner.ray_cast(V((p.x,-1,p.y)),V((0,1,0)))
   verts.append((v.x,v.y,(-where.y if yes else .09)+lift+.004*(1-t*t)))
 for j in range(len(centers)-1):
  for i in range(6):
   p=j*7+i;faces.append((p,p+7,p+8,p+1))
 return shape(name,verts,faces,mat,bone)
# Fitted jacket, one continuous shell across chest, spine and waist.
jacket=lathe("Tailored body",[
 ((0,.423,.05),.16,.104,[("hips",1)]),((0,.491,.06),.178,.12,[("hips",.84),("spine",.16)]),
 ((0,.565,.061),.174,.114,[("spine",1)]),((0,.648,.063),.21,.134,[("spine",.40),("chest",.60)]),
 ((0,.735,.057),.233,.134,[("chest",1)]),((0,.784,.044),.2,.101,[("chest",1)]),
 ((0,.817,.035),.077,.068,[("chest",1)])],3,"chest",32,.80)
lathe("Girdle and buckle",[((0,.468,.054),.173,.126),((0,.484,.054),.18,.132),((0,.508,.055),.177,.126)],1,"hips",28,.89)
egg("Inset buckle",(0,.489,.187),(.043,.025,.012),2,"hips",18,7)
egg("Buckle dark center",(0,.49,.201),(.020,.013,.007),5,"hips",14,6)
lathe("Fitted neck",[((0,.771,.035),.060,.055),((0,.814,.041),.061,.065),((0,.845,.042),.054,.055)],0,"neck",18)
# Real head anatomy, morphing jaw/temple plus smooth relief chin grooves.
def remap(v):
 x,y,z=v; zz=(z-.01815)/.40418;r=exp(-((zz-.36)/.17)**2)
 x*=.686+.29*r+.08*exp(-((zz-.76)/.2)**2);y=.041-y*(.68+.10*r)
 if y>.084:
  y-=sum(.0065*exp(-((x-c)/.0046)**2)*exp(-((zz-.419)/.117)**2) for c in (-.049,-.024,0,.024,.049))
 return (x,.753+zz*.245,y)
hm=donor[0].matrix_world.inverted()
for i,o in enumerate(donor):
 m=hm@o.matrix_world;vs=[V(remap(m@v.co))+V((0,0,.005 if i in (3,4) else 0)) for v in o.data.vertices]
 shape("Sculpted head" if i==0 else "Eye",vs,[tuple(f.vertices) for f in o.data.polygons],0 if i==0 else 9 if i<3 else 10,"head")
# Saved fitted plates, not boxes attached off the body.
for s,t in ((-1,"R"),(1,"L")):
 c=[(.015,.722),(.044,.740),(.076,.764),(.111,.787),(.142,.791),(.165,.787),(.185,.768)]
 shell("Contoured collar",[(s*x,y) for x,y in c],[.014,.018,.019,.020,.015,.012,.008],1,"chest",jacket)
 shell("Collar polished lip",[(s*x,y+.013) for x,y in c],[.002,.005,.006,.005,.004,.004,.002],2,"chest",jacket,.016)
 c=[(.022,.603),(.047,.616),(.082,.635),(.120,.654),(.15,.678),(.176,.700),(.197,.730)]
 shell("Lower embossed breastplate",[(s*x,y) for x,y in c],[.009,.013,.017,.023,.024,.018,.009],1,"chest",jacket)
 shell("Team inlay",[(s*x,y) for x,y in c],[.003,.004,.007,.011,.011,.007,.003],4,"chest",jacket,.016)
 a,b,d=[pt(k+"."+t) for k in ("upper_arm","forearm","hand")]
 up,fo,ha=["%s.%s"%(k,t) for k in ("upper_arm","forearm","hand")]
 center=a.lerp(b,.11)+V((0,.028,-.008))
 egg("Forged shoulder cap",center,(.096,.067,.097),1,up,21,8)
 egg("Integrated team crest",center+V((s*.01,-.018,.084)),(.070,.032,.019),4,up,18,8)
 lathe("Muscular skin sleeve",[(a,.065,.068,[(up,1)]),(a.lerp(b,.36),.078,.073,[(up,1)]),
  (a.lerp(b,.70),.067,.067,[(up,.98),(fo,.02)]),(b,.052,.054,[(up,.45),(fo,.55)]),
  (b.lerp(d,.29),.061,.058,[(fo,1)]),(b.lerp(d,.63),.058,.052,[(fo,1)]),(d,.038,.042,[(fo,.80),(ha,.20)])],0,up,22)
 if t=="R":
  egg("Clenched hand",local(ha,0,.050,0),(.059,.061,.048),0,ha,20,9)
  lathe("Opposite cuff",[(b.lerp(d,.77),.054,.047),(b.lerp(d,.82),.055,.05),(b.lerp(d,.95),.049,.046)],1,fo,20)
 else:
  lathe("Sculpted relic gauntlet cuff",[(b.lerp(d,.15),.067,.061),(b.lerp(d,.23),.077,.069),
   (b.lerp(d,.35),.071,.064),(b.lerp(d,.60),.061,.057),(b.lerp(d,.88),.054,.052),(d,.047,.047)],1,fo,24,.93)
  lathe("Gauntlet gilt rim",[(b.lerp(d,.22),.078,.069),(b.lerp(d,.25),.079,.071),(b.lerp(d,.33),.074,.068)],2,fo,24)
  egg("Cupped relic palm",local(ha,0,.056,0),(.058,.067,.047),1,ha,22,9)
  for j in (-1,0,1):
   egg("Gem bezel",local(ha,j*.026,.076,.038),(.018,.019,.014),2,ha,15,7)
   egg("Relic gem",local(ha,j*.026,.076,.047),(.011,.015,.011),7+j,ha,10,6)
  for k,l in (("middle.L",.044),("thumb.L",.036)):
   lathe(k,[(local(k,0,-.018,0),.018,.016),(local(k,0,.019,0),.015,.014),(local(k,0,l,-.004),.011,.011)],1,k,12)
  for x in (-.035,.024,.043):
   lathe("Jointed finger",[(local(ha,x,.093,0),.014,.013),(local(ha,x,.133,0),.014,.013),(local(ha,x*.91,.152,-.008),.011,.011)],1,ha,12)
 th,sh,ft=["%s.%s"%(k,t) for k in ("thigh","shin","foot")];a,b,d=map(pt,(th,sh,ft))
 lathe("Sculpted trousers",[(a+V((0,.045,0)),.101,.099,[(th,1)]),(a.lerp(b,.25),.093,.099,[(th,1)]),
  (a.lerp(b,.75),.070,.071,[(th,.88),(sh,.12)]),(b,.064,.068,[(th,.40),(sh,.60)]),
  (b.lerp(d,.40),.071,.071,[(sh,1)]),(b.lerp(d,.75),.056,.057,[(sh,1)]),(d,.048,.051,[(sh,.8),(ft,.2)])],3,th,20)
 c=a.lerp(b,.25)+V((s*.023,.006,.092))
 for i in range(3):egg("Overlapped fauld lame",c+V((s*i*.004,-i*.026,-i*.005)),(.064-i*.005,.023,.019),1,th,17,7)
 c=b.lerp(d,.43)+V((0,0,.057))
 egg("Greave",c,(.066,.106,.038),1,sh,23,11)
 egg("Enamel greave detail",c+V((0,0,.037)),(.015,.070,.007),4,sh,13,7)
 egg("Knee protection",b+V((0,.005,.064)),(.061,.044,.027),1,sh,20,9)
 c=d+V((0,-.036,.03))
 lathe("Anatomical boot",[(c+V((0,-.051,0)),.062,.103),(c+V((0,-.035,0)),.069,.110),
  (c+V((0,-.004,0)),.071,.107),(c+V((0,.023,-.018)),.063,.084),(c+V((0,.052,-.021)),.058,.052)],5,ft,22,.81)
 for i in range(3):egg("Toe armour",c+V((0,-.011+i*.017,.107-i*.020)),(.064-i*.003,.018,.022),1,ft,16,7)
# Decimate each region under the mobile budgets while preserving deformations and sockets.
jn=[nodes[i]["name"] for i in rig["skins"][0]["joints"]]
def mesh(level,budget):
 out=dict(positions=[],normals=[],indices=[],mats=[],weights=[],uvs=[])
 for o,mat in meshes:
  d=o.modifiers.new("Device triangle budget","DECIMATE")
  d.ratio=(.70 if o.name.startswith("Sculpted head") else .21 if mat in (9,10) else .77) if level=="high" else (.28 if o.name.startswith("Sculpted head") else .10 if mat in (9,10) else .286)
  deps=bpy.context.evaluated_depsgraph_get();bpy.context.view_layer.update();e=o.evaluated_get(deps)
  m=e.to_mesh();m.calc_loop_triangles();base=len(out["positions"])//3
  for v in m.vertices:
   p=G(v.co);n=G(v.normal);out["positions"]+=list(map(lambda x:round(x,6),p));out["normals"]+=list(map(lambda x:round(x,5),n));out["mats"].append(mat)
   w=sorted(((jn.index(o.vertex_groups[g.group].name),g.weight) for g in v.groups if g.weight>0),key=lambda p:-p[1])[:4]
   assert w,o.name
   z=sum(x for _,x in w);out["weights"].append([(k,round(v/z,7)) for k,v in w])
   shade=.65+.22*n[1]+.10*n[2]+.06*n[0]+.021*sin(p[1]*83+p[0]*62)
   out["uvs"] += [.16+.68*min(1,max(0,shade)),(mat+.46+.08*sin(p[0]*81+p[1]*54))/len(palette)]
  for t in m.loop_triangles:out["indices"] += [base+i for i in t.vertices]
  e.to_mesh_clear();o.modifiers.remove(d)
 n=len(out["indices"])//3;print(level,n);assert n<=budget,n
 Path(level+"-mesh.json").write_text(json.dumps(out,separators=(",",":")))
Path("palette.json").write_text(json.dumps(palette))
mesh("high",16000);mesh("low",6000)
sc.world=bpy.data.worlds.new("Soft studio");sc.world.use_nodes=True
sc.world.node_tree.nodes["Background"].inputs[0].default_value=(.055,.06,.08,1);sc.world.node_tree.nodes["Background"].inputs[1].default_value=.45
for name,power,pos,c in (("Key",140,(1.6,-1.7,2.1),(1,.82,.66)),("Fill",70,(-1.3,-.8,1.2),(.65,.78,1)),("Rim",105,(.4,1.4,1.7),(.96,.75,.49))):
 l=bpy.data.lights.new(name,"AREA");l.energy=power;l.color=c;l.shape='DISK';l.size=1.25
 o=bpy.data.objects.new(name,l);sc.collection.objects.link(o);o.location=pos;o.rotation_euler=(V((0,0,.53))-o.location).to_track_quat("-Z","Y").to_euler()
c=bpy.data.objects.new("Art optics",bpy.data.cameras.new("Art optics"));sc.collection.objects.link(c);sc.camera=c
c.data.type="ORTHO";c.data.ortho_scale=1.19;c.location=(1.45,-3.6,1.29);c.rotation_euler=(V((0,-.03,.513))-c.location).to_track_quat("-Z","Y").to_euler()
sc.render.engine="BLENDER_EEVEE_NEXT";sc.eevee.taa_render_samples=24;sc.render.resolution_x=640;sc.render.resolution_y=800;sc.render.resolution_percentage=100
sc.render.film_transparent=True;sc.render.image_settings.file_format="PNG";sc.view_settings.view_transform="AgX";sc.render.filepath=str(Path("titan-sculpt-review.png").resolve())
bpy.ops.render.render(write_still=True)
