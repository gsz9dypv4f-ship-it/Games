"""Regent original Blender authoring; run blender -b -t 3 -P make-model.py."""
import bpy, math as M, struct, zlib
from pathlib import Path
from mathutils import Vector
D=Path(__file__).resolve().parent
S=bpy.context.scene
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
S.render.fps=30
T=2*M.pi
palette=['#ffca70','#fff3d4','#ab663e','#4d3575','#32234d','#b39ccb','#d0d3dc','#f3f1eb','#5ad1b6','#c1ffea','#fffddc','#debdf7','#8a57a3','#d69870','#855652','#2c6a73']
GOLD,CREAM,BRONZE,PLUM,INK,LILAC,TEAM,TEAMHI,JADE,MINT,WHITE,PALE,SILK,ROSE,SKIN,TEAL=range(len(palette))
specs={}
def bone(n,head,tail,parent):specs[n]=(head,tail,parent)
bone('root',(0,0,0),(0,0,.14),None)
bone('pelvis',(0,0,.37),(0,0,.50),'root')
bone('chest',(0,0,.50),(0,0,.72),'pelvis')
bone('head',(0,-.012,.73),(0,-.016,.94),'chest')
bone('mantle',(0,.17,.72),(0,.21,.25),'chest')
bone('cape.L',(.28,.16,.70),(.35,.21,.27),'mantle')
bone('cape.R',(-.28,.16,.70),(-.35,.21,.27),'mantle')
for s,k in ((1,'L'),(-1,'R')):
    bone('upper.'+k,(s*.258,.001,.701),(s*.36,-.024,.543),'chest')
    bone('fore.'+k,(s*.36,-.024,.543),(s*.434,-.12,.485),'upper.'+k)
    bone('hand.'+k,(s*.434,-.121,.485),(s*.48,-.169,.428),'fore.'+k)
    bone('thigh.'+k,(s*.115,.025,.40),(s*.147,.035,.244),'pelvis')
    bone('shin.'+k,(s*.147,.035,.244),(s*.175,.003,.082),'thigh.'+k)
    bone('foot.'+k,(s*.175,.003,.082),(s*.18,-.085,.035),'shin.'+k)
rigdata=bpy.data.armatures.new('Aurora Regent deform skeleton')
rig=bpy.data.objects.new('Aurora Regent rig',rigdata);S.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for b,(h,t,p) in specs.items():
    e=rigdata.edit_bones.new(b);e.head=h;e.tail=t
    if p:e.parent=rigdata.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
for b in rig.pose.bones:b.rotation_mode='XYZ'

# Single packed material atlas per LOD, paint is neutral on game-tinted armour.
# Per-component tile, with 4px filtered gutter, enamel lip and directional shade in alpha.
N=12
tiles=[]
def cell(p):
    i=len(tiles);assert i<N*N
    tiles.append(p);return i
def rgba(path,n,team=None,opaque=False):
    def chunk(name,b):return struct.pack('>I',len(b))+name+b+struct.pack('>I',zlib.crc32(name+b))
    cols=[tuple(int(h[i:i+2],16) for i in (1,3,5)) for h in palette]
    buf=bytearray();tn=n/N
    aid=[(int(j//tn),min(1,max(0,((j%tn)-4)/(tn-9)))) for j in range(n)]
    for y in range(n):
        buf.append(0)
        iy,v=aid[n-1-y]
        for ix,u in aid:
            j=iy*N+ix;p=tiles[j] if j<len(tiles) else 0
            c=cols[p]
            if p in (TEAM,TEAMHI) and team:
                c={'blue':(61,139,255),'red':(255,77,94)}[team]
                if p==TEAMHI:c=tuple(round(x*.78+56) for x in c)
            sheen=.80+.20*v+.11*M.exp(-((v-.86)/.10)**2)-.11*abs(u-.46)+.021*M.cos(8*u+6*v+.91*j)
            if p in (JADE,MINT,WHITE):sheen+=.035*M.sin(u*27+v*15)
            shade=255 if opaque else round(146+94*v+15*M.sin(u*M.pi))
            buf.extend((*[max(0,min(255,round(c0*sheen))) for c0 in c],min(255,shade)))
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',n,n,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(buf,6))+chunk(b'IEND',b''))
def mat(name,em=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    nd=m.node_tree.nodes
    t=nd.new('ShaderNodeTexImage');t.name='Enamel atlas'
    p=nd.get('Principled BSDF')
    p.inputs['Roughness'].default_value=.33
    m.node_tree.links.new(t.outputs['Color'],p.inputs['Base Color'])
    if em:
        m.node_tree.links.new(t.outputs['Color'],p.inputs['Emission Color'])
        p.inputs['Emission Strength'].default_value=em
    return m
mats=(mat('Painted gold, face and enamel'),mat('team_tint  •  cape and megapauldrons'),mat('Aurora emission',.28))
class Mesh:
    def __init__(self,low):
        self.low=low;self.V=[];self.F=[];self.U=[];self.P=[];self.W=[]
    def part(self,verts,faces,coord,p,b,smooth=True):
        a=len(self.V);self.V.extend(verts);self.W += [b]*len(verts)
        i=cell(p); x=i%N;y=i//N;t=512/N
        for f in faces:
            self.F.append(tuple(a+k for k in f))
            self.U.append([((x*t+4+coord[k][0]*(t-9))/512,(y*t+4+coord[k][1]*(t-9))/512) for k in f])
            self.P.append((1 if p in (TEAM,TEAMHI) else 2 if p in (MINT,JADE,WHITE) else 0,smooth))
    def loft(self,ring,p,b,n=20,phase=T/8):
        n=max(4,int(n*(.50 if self.low else .86)))
        ring=sorted(ring,key=lambda r:r[2])
        verts=[];uv=[];faces=[]
        for j,(cx,cy,z,rx,ry) in enumerate(ring):
            for i in range(n):
                k=T*i/n+phase
                verts.append((cx+rx*M.cos(k),cy+ry*M.sin(k),z))
                uv.append((i/(n-1),j/(len(ring)-1)))
        for j in range(len(ring)-1):
            for i in range(n):
                a=j*n+i;an=j*n+(i+1)%n
                faces.append((a,an,an+n,a+n))
        faces.extend((tuple(range(n-1,-1,-1)),tuple(range((len(ring)-1)*n,len(ring)*n))))
        self.part(verts,faces,uv,p,b)
    def gem(self,c,s,p,b,n=6):
        x,y,z=c;rx,ry,rz=s
        self.loft([(x,y,z-rz,rx*.09,ry*.09),(x,y,z-rz*.28,rx,ry),(x,y,z+rz*.20,rx*.91,ry*.91),(x,y,z+rz,rx*.08,ry*.08)],p,b,n,T/4)
    def oval(self,c,s,p,b,n=20):
        x,y,z=c;rx,ry,rz=s;steps=6 if self.low else 9
        self.loft([(x,y,z+rz*M.sin(a),rx*M.cos(a),ry*M.cos(a)) for a in [-1.53+(3.06*i/steps) for i in range(steps+1)]],p,b,n)
    def plate(self,pts,p,b,dep=.028):
        n=len(pts)
        winding=sum(pts[i][0]*pts[(i+1)%n][2]-pts[(i+1)%n][0]*pts[i][2] for i in range(n))
        if (winding<0)!=(dep<0):pts=list(reversed(pts))
        cx=sum(x for x,y,z in pts)/n;cz=sum(z for x,y,z in pts)/n
        verts=pts+[(x+(cx-x)*.10,y-dep,z+(cz-z)*.10) for x,y,z in pts]
        fs=[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]
        fs += [(i,(i+1)%n,(i+1)%n+n,n+i) for i in range(n)]
        xs=[x for x,y,z in pts];zs=[z for x,y,z in pts]
        self.part(verts,fs,[((x-min(xs))/(max(xs)-min(xs)),(z-min(zs))/(max(zs)-min(zs))) for x,y,z in verts],p,b,False)
    def tor(self,c,rx,ry,r,p,b,vertical=False,n=40):
        n=int(n*.55) if self.low else n;m=4 if self.low else 6;v=[];uv=[];fs=[]
        for j in range(n):
            a=T*j/n
            for i in range(m):
                k=T*i/m;x=(rx+r*M.cos(k))*M.cos(a);y=(ry+r*M.cos(k))*M.sin(a);z=r*M.sin(k)
                if vertical:y,z=z,y
                v.append((x+c[0],y+c[1],z+c[2]));uv.append((j/(n-1),i/(m-1)))
        for j in range(n):
            for i in range(m):fs.append((j*m+i,j*m+(i+1)%m,((j+1)%n)*m+(i+1)%m,((j+1)%n)*m+i))
        self.part(v,fs,uv,p,b)
    def finish(self,name):
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(self.V,[],self.F);mesh.update()
        ob=bpy.data.objects.new(name,mesh);S.collection.objects.link(ob)
        for m in mats:mesh.materials.append(m)
        uv=mesh.uv_layers.new(name='Paint atlas UV')
        for f,uu,ii in zip(mesh.polygons,self.U,self.P):
            f.material_index=ii[0];f.use_smooth=ii[1]
            for idx,v in zip(f.loop_indices,uu):uv.data[idx].uv=v
        groups={b:ob.vertex_groups.new(name=b) for b in specs}
        for b,g in groups.items():g.add([i for i,n in enumerate(self.W) if n==b],1,'REPLACE')
        ob.parent=rig;m=ob.modifiers.new('Aurora deform','ARMATURE');m.object=rig
        mesh.calc_loop_triangles()
        print(name,len(mesh.loop_triangles),flush=True)
        return ob

def design(low):
    del tiles[:]
    q=Mesh(low);o=q.oval;l=q.loft;g=q.gem;t=q.tor;p=q.plate
    # Two broad, deep concave celadon-enamel sails; a narrow middle opening makes a swallowtail cape.
    crown='head'
    p([(-.18,.174,.68),(-.17,.240,.30),(0,.267,.39),(.17,.240,.30),(.18,.174,.68)],PLUM,'mantle',.022)
    for s,k in ((1,'L'),(-1,'R')):
        b='cape.'+k
        # capped triangle fans read as one armorial shape behind the body.
        def cap(arr,mat,th=.025):p([(s*x,y,z) for x,y,z in arr],mat,b,th)
        cap([(.054,.19,.742),(.235,.193,.80),(.412,.207,.696),(.422,.240,.487),(.345,.274,.168),(.217,.26,.251),(.115,.243,.45)],GOLD)
        cap([(.082,.181,.723),(.235,.184,.764),(.382,.195,.675),(.393,.234,.487),(.334,.262,.209),(.237,.247,.278),(.137,.224,.453)],TEAM,.025)
        cap([(.082,.206,.723),(.235,.205,.764),(.382,.220,.675),(.393,.254,.487),(.334,.288,.209),(.237,.273,.278),(.137,.247,.453)],TEAM,-.016)
        cap([(.118,.142,.714),(.235,.152,.751),(.377,.177,.669),(.370,.180,.642),(.233,.148,.719),(.139,.145,.686)],TEAMHI,.008)
        cap([(.25,.237,.286),(.329,.254,.231),(.359,.225,.371),(.293,.21,.335)],CREAM,.014)
        cap([(.257,.264,.30),(.318,.282,.26),(.348,.266,.361),(.280,.246,.34)],CREAM,-.009)
    l([(0,.045,.30,.123,.131),(0,.025,.39,.177,.133),(0,.028,.477,.132,.121),(0,.01,.49,.109,.110)],PLUM,'pelvis')
    l([(0,.003,.418,.153,.142),(0,.005,.447,.168,.154),(0,.007,.486,.153,.132)],GOLD,'pelvis')
    g((0,-.152,.462),(.06,.023,.06),BRONZE,'pelvis')
    g((0,-.174,.462),(.032,.018,.034),MINT,'pelvis')
    l([(0,.014,.466,.148,.124),(0,.021,.555,.182,.147),(0,.005,.681,.261,.143),(0,-.015,.728,.195,.124),(0,-.021,.759,.124,.100)],CREAM,'chest',26)
    p([(-.224,-.071,.687),(-.177,-.132,.622),(0,-.16,.54),(.177,-.132,.622),(.224,-.071,.687),(.182,-.082,.714),(0,-.144,.624),(-.182,-.082,.714)],GOLD,'chest',.025)
    g((0,-.162,.618),(.082,.038,.078),BRONZE,'chest')
    g((0,-.189,.623),(.057,.030,.053),JADE,'chest')
    g((-.007,-.217,.637),(.025,.009,.027),MINT,'chest')
    # Dark inset between gold neck band and broad shoulders.
    o((0,-.014,.753),(.102,.082,.046),BRONZE,'chest')
    for s,k in ((1,'L'),(-1,'R')):
        th='thigh.'+k;sh='shin.'+k;ft='foot.'+k
        o((s*.127,.025,.333),(.104,.124,.115),PLUM,th)
        l([(s*.174,.008,.079,.083,.109),(s*.170,.009,.106,.111,.123),(s*.154,.022,.252,.084,.084),(s*.145,.033,.273,.072,.075)],TEAM,sh)
        g((s*.155,-.087,.236),(.075,.033,.056),GOLD,sh)
        l([(s*.174,-.078,0,.100,.14),(s*.174,-.078,.016,.108,.15),(s*.174,-.086,.032,.112,.158)],PLUM,ft)
        l([(s*.175,-.077,.022,.107,.146),(s*.175,-.084,.056,.111,.156),(s*.175,-.085,.088,.105,.148),(s*.175,-.069,.122,.091,.105)],CREAM,ft)
        g((s*.177,-.201,.093),(.070,.047,.032),GOLD,ft)
        ub='upper.'+k;fb='fore.'+k;hb='hand.'+k
        o((s*.302,-.002,.642),(.112,.107,.135),PLUM,ub)
        l([(s*.297,-.012,.640,.074,.10),(s*.297,-.005,.663,.12,.157),(s*.299,-.012,.691,.148,.176),(s*.300,-.014,.713,.144,.173)],GOLD,ub)
        l([(s*.30,-.014,.701,.146,.171),(s*.303,-.018,.736,.143,.161),(s*.303,-.024,.786,.114,.121),(s*.309,-.029,.811,.080,.087),(s*.314,-.030,.816,.024,.028)],TEAM,ub)
        g((s*.351,-.14,.736),(.059,.051,.047),CREAM,ub)
        o((s*.398,-.072,.523),(.096,.111,.099),GOLD,fb)
        p([(s*.338,-.148,.543),(s*.372,-.174,.577),(s*.448,-.159,.559),(s*.464,-.162,.495),(s*.418,-.184,.469),(s*.352,-.173,.492)],TEAMHI,fb,.018)
        o((s*.44,-.124,.470),(.072,.080,.081),PLUM,hb)
        o((s*.47,-.174,.445),(.079,.077,.060),CREAM,hb)
        o((s*.419,-.227,.47),(.036,.051,.037),GOLD,hb)
    # Ceremonial helmet with a readable two-point bow shape.
    o((0,-.019,.838),(.176,.129,.111),PLUM,crown)
    o((0,-.091,.835),(.142,.082,.075),ROSE,crown)
    o((0,-.142,.867),(.148,.048,.049),INK,crown)
    p([(-.148,-.106,.886),(-.174,-.096,.949),(-.132,-.106,.971),(-.081,-.124,.930),(0,-.133,.95),(.081,-.124,.930),(.132,-.106,.971),(.174,-.096,.949),(.148,-.106,.886),(.080,-.138,.909),(0,-.142,.895),(-.080,-.138,.909)],GOLD,crown,.032)
    for s in (-1,1):
        o((s*.079,-.181,.861),(.035,.011,.011),MINT,crown)
        o((s*.139,-.135,.825),(.037,.030,.044),GOLD,crown)
        p([(s*.130,-.062,.904),(s*.172,-.060,.995),(s*.203,-.054,.971),(s*.190,-.096,.902)],CREAM,crown,.027)
        o((s*.083,-.148,.815),(.022,.019,.013),ROSE,crown)
    o((0,-.173,.838),(.026,.018,.026),ROSE,crown)
    o((0,-.168,.803),(.045,.011,.008),SKIN,crown)
    g((0,-.173,.928),(.034,.019,.036),MINT,crown)
    # Large vertical tuning fork scepter + eye-level gemstone. No floating export geometry.
    b='hand.L';x=.517;y=-.184
    l([(x,y,.128,.027,.028),(x,y,.149,.03,.027),(x,y,.565,.024,.024),(x,y,.583,.046,.047),(x,y,.615,.043,.044)],BRONZE,b,12)
    l([(x,y,.175,.026,.027),(x,y,.194,.033,.031),(x,y,.569,.032,.032),(x,y,.583,.043,.038)],GOLD,b,14)
    g((x,y,.168),(.044,.039,.048),GOLD,b)
    t((x,y,.697),.102,.122,.018,GOLD,b,True,32)
    t((x,y-.013,.697),.079,.100,.008,CREAM,b,True,32)
    g((x,y-.004,.691),(.060,.041,.110),TEAL,b)
    g((x,y-.045,.705),(.045,.027,.085),JADE,b)
    g((x-.012,y-.067,.730),(.022,.010,.048),MINT,b)
    g((x,y,.814),(.032,.026,.045),CREAM,b)
    for sx in (-1,1):g((x+sx*.100,y,.702),(.026,.028,.038),JADE,b)
    # Set exact visible top to 1 via 5 mm summit crystal on crown.
    g((0,-.125,.956),(.029,.024,.037),GOLD,crown)
    l([(0,-.124,.978,.013,.012),(0,-.124,1,.004,.004)],GOLD,crown,8)
    return q.finish('Aurora Regent '+('LOW' if low else 'HIGH'))

hi=design(False);lo=design(True)
for label,n,team,alpha in [('high',1024,None,False),('low',512,None,False),('blue',512,'blue',True),('red',512,'red',True)]:
    rgba(D/f'aurora-regent-atlas-{label}.png',n,team,alpha)
def im(label):
    z=bpy.data.images.load(str(D/f'aurora-regent-atlas-{label}.png'));z.alpha_mode='CHANNEL_PACKED';z.pack();return z
imgs={a:im(a) for a in ('high','low','blue','red')}
for img in imgs.values():img.use_fake_user=True
for m in mats:m.node_tree.nodes['Enamel atlas'].image=imgs['high']
rig.animation_data_create()
I={'chest':(-2,0,0),'head':(1,3,0),'fore.L':(-2,0,0)}
def pose(base=None,**kwargs):
    return dict((base or I),**{k.replace('_','.'):v for k,v in kwargs.items()})
def kclip(n,poses):
    act=bpy.data.actions.new(n)
    rig.animation_data.action=act;act.use_fake_user=True
    for fr,P,up in poses:
        for b in rig.pose.bones:
            b.rotation_euler=tuple(M.radians(v) for v in P.get(b.name,(0,0,0)))
            if b.name=='pelvis':b.location=(0,up,0);b.keyframe_insert(data_path='location',frame=fr,group=b.name)
            elif b.name=='root':b.location=(0,0,0);b.keyframe_insert(data_path='location',frame=fr,group=b.name)
            b.keyframe_insert(data_path='rotation_euler',frame=fr,group=b.name)
    for fc in act.fcurves:
        for k in fc.keyframe_points:k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
    rig.animation_data.action=None
    tr=rig.animation_data.nla_tracks.new();tr.name=n;tr.strips.new(n,1,act).name=n;tr.mute=True
def gait(v,phase,b):
    return pose(thigh_L=(v*25,0,0),thigh_R=(-v*25,0,0),shin_L=(-max(0,v)*14-phase,0,0),shin_R=(-max(0,-v)*14-phase,0,0),
        foot_L=(-v*9,0,0),foot_R=(v*9,0,0),pelvis=(4,v*8,0),chest=(-2,-v*11,v*4),upper_L=(-v*14,0,-3),upper_R=(v*16,0,4),
        cape_L=(b,0,-3),cape_R=(-b,0,3),mantle=(6,0,0))
kclip('idle',[(1,I,0),(19,pose(chest=(-6,-3,-1),head=(-2,-4,2),mantle=(6,0,0),cape_L=(10,0,3),cape_R=(4,0,-3)),.011),(38,pose(chest=(-3,4,0),head=(2,5,-3),cape_L=(2,0,1),cape_R=(7,0,-6)),.004),(61,I,0)])
kclip('walk',[(1,gait(1,0,1),0),(7,gait(0,17,9),.009),(14,gait(-1,0,-1),0),(20,gait(0,17,-9),.009),(27,gait(1,0,1),0)])
wind=pose(chest=(-15,17,-4),head=(5,-8,0),upper_L=(27,-14,-6),fore_L=(13,-15,12),hand_L=(-18,3,-12),upper_R=(-12,0,4),mantle=(8,0,0))
hit=pose(chest=(15,-18,4),head=(-9,7,-5),upper_L=(-47,4,17),fore_L=(-27,13,0),hand_L=(12,-4,-8),upper_R=(17,0,-11),mantle=(-9,12,0),cape_R=(14,1,6),cape_L=(6,0,0),thigh_R=(8,0,0))
kclip('attack',[(1,I,0),(8,wind,-.017),(13,hit,.004),(16,hit,.005),(22,pose(chest=(6,-6,0),upper_L=(-22,5,6),fore_L=(-18,0,4),mantle=(10,0,0)),0),(34,I,0)])
stagger=pose(chest=(-19,-9,9),head=(-12,11,-9),upper_R=(21,0,9),upper_L=(17,9,-8),mantle=(18,7,0),cape_L=(-10,0,0),cape_R=(-13,0,0),thigh_L=(-14,0,0))
kclip('hit',[(1,I,0),(5,stagger,-.043),(11,pose(chest=(8,3,-3),head=(6,-3,2),mantle=(-5,0,0)),0),(17,I,0)])
fallen=pose(pelvis=(-79,-3,12),chest=(-9,4,14),head=(21,0,-8),upper_L=(15,-15,-27),fore_L=(-30,0,-8),upper_R=(-16,12,32),thigh_R=(13,0,0),shin_L=(-24,0,0),mantle=(7,-1,0))
kclip('death',[(1,I,0),(8,stagger,-.04),(18,pose(stagger,pelvis=(-54,3,12),chest=(-17,0,5),upper_L=(35,0,-3),upper_R=(30,0,29)),-.145),(28,fallen,-.30),(41,fallen,-.29),(50,fallen,-.291)])
land=pose(thigh_L=(23,0,0),thigh_R=(23,0,0),shin_L=(-40,0,0),shin_R=(-40,0,0),chest=(21,0,0),upper_R=(10,0,28),upper_L=(12,0,-23),mantle=(-10,0,0),cape_L=(19,0,7),cape_R=(20,0,-7))
kclip('deploy',[(1,pose(chest=(-8,0,0),upper_R=(-28,0,13),upper_L=(-45,0,-16),mantle=(20,0,0),cape_L=(16,0,7),cape_R=(16,0,-7)),.35),(11,land,-.10),(16,land,-.078),(23,pose(chest=(-7,0,0),mantle=(22,0,0)),.017),(33,I,0)])
gather=pose(chest=(-9,4,-5),head=(5,-10,0),upper_L=(-19,-7,-21),fore_L=(14,-6,14),hand_L=(-18,0,12),upper_R=(-30,8,13),fore_R=(-28,0,16),mantle=(13,0,0))
swap=pose(chest=(-10,-10,0),head=(-5,6,0),upper_L=(-52,-10,-15),fore_L=(-12,-4,15),hand_L=(28,3,2),upper_R=(-80,0,17),fore_R=(-18,0,10),mantle=(-10,0,0),cape_L=(18,-4,0),cape_R=(21,9,0))
kclip('ability',[(1,I,0),(7,gather,-.026),(13,gather,-.018),(17,swap,.055),(19,swap,.041),(27,pose(swap,chest=(1,-2,0),upper_L=(-23,-5,-7),fore_L=(6,0,4),upper_R=(-35,0,7),mantle=(16,0,0)),.005),(41,I,0)])
def reset():
    for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0)
    bpy.context.view_layer.update()
for name,o in [('high',hi),('low',lo)]:
    for m in mats:m.node_tree.nodes['Enamel atlas'].image=imgs[name]
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);rig.select_set(True)
    bpy.context.view_layer.objects.active=rig
    for tr in rig.animation_data.nla_tracks:tr.mute=False
    bpy.ops.export_scene.gltf(filepath=str(D/f'aurora-regent-{name}.glb'),use_selection=True,export_format='GLB',
        export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_skins=True,export_force_sampling=True)
    for tr in rig.animation_data.nla_tracks:tr.mute=True
    S.frame_set(1);reset()
lo.hide_render=True;lo.hide_set(True)
def point(o,t=(0,0,.5)):o.rotation_euler=(Vector(t)-o.location).to_track_quat('-Z','Y').to_euler()
def light(n,loc,power,color,sz):
    d=bpy.data.lights.new(n,'AREA');d.energy=power;d.size=sz;d.color=color
    o=bpy.data.objects.new(n,d);S.collection.objects.link(o);o.location=loc;point(o)
def camera(loc,tgt,scale):
    o.location=loc;point(o,tgt);o.data.ortho_scale=scale
S.world.use_nodes=True
S.world.node_tree.nodes.get('Background').inputs[0].default_value=(.20,.25,.37,1)
S.world.node_tree.nodes.get('Background').inputs[1].default_value=.32
light('warm studio sunrise',(1.8,-3,3.2),240,(1,.83,.66),2.0)
light('polar lavender fill',(-2.3,-2,1.2),115,(.77,.72,1),2.3)
light('mint enamel rim',(1.3,1.2,2.5),235,(.60,1,.89),1.75)
light('cloud rim',(-1.8,1.4,1.6),109,(.9,.89,1),1.3)
cam=bpy.data.cameras.new('Hero camera');cam.type='ORTHO'
o=bpy.data.objects.new('Hero camera',cam);S.collection.objects.link(o);S.camera=o
camera((1.45,-4.5,1.17),(.035,0,.52),1.19)
S.render.engine='CYCLES';S.cycles.samples=56;S.cycles.use_denoising=False;S.cycles.adaptive_threshold=.09
S.cycles.max_bounces=4
S.render.resolution_x=480;S.render.resolution_y=600;S.render.resolution_percentage=100
S.render.film_transparent=True;S.render.image_settings.file_format='PNG';S.render.image_settings.color_mode='RGBA'
S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast';S.view_settings.exposure=.30
rig['role']='Aurora Regent | original 6-elixir Mythic'
rig['locomotion']='Root translation and rotation fixed in all clips; arena drives movement.'
rig['contact_notes']='Attack hits at f13. Prism Relay swaps at f17, 30 fps.'
for m in mats:m.node_tree.nodes['Enamel atlas'].image=imgs['high']
for tr in rig.animation_data.nla_tracks:tr.mute=tr.name!='idle'
S.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(D/'aurora-regent.blend'),compress=True)
def render(name,clip='idle',frame=1,team='high',loc=(1.45,-4.5,1.17),tgt=(.035,0,.52),scale=1.19,sz=(480,600)):
    for tr in rig.animation_data.nla_tracks:tr.mute=tr.name!=clip
    for m in mats:m.node_tree.nodes['Enamel atlas'].image=imgs[team]
    S.frame_set(frame);camera(loc,tgt,scale)
    S.render.resolution_x,S.render.resolution_y=sz
    S.render.filepath=str(D/name)
    bpy.ops.render.render(write_still=True)
render('aurora-regent-portrait.png','idle',17,'high',loc=(1.42,-4.7,1.025),tgt=(-.022,0,.51),scale=1.6)
render('blue-proof.png','idle',1,'blue',loc=(.6,-4,1.65),scale=1.45,sz=(410,465))
render('red-proof.png','ability',14,'red',loc=(-1,-4,1.7),scale=1.45,sz=(410,465))
render('rear-proof.png','idle',1,'high',loc=(-1.5,3.5,1.65),scale=1.45,sz=(410,465))
render('front-proof.png','idle',1,'high',loc=(0,-4,1.42),scale=1.45,sz=(410,465))
