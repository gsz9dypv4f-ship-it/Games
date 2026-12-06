from pathlib import Path
from PIL import Image
from io import BytesIO
import json,struct
D=Path(__file__).resolve().parent
result={}
for lod,cap,n in (('high',16000,1024),('low',6000,512)):
    b=(D/f'aurora-regent-{lod}.glb').read_bytes()
    assert (b[:4],struct.unpack_from('<I',b,4)[0])==(b'glTF',2)
    length,kind=struct.unpack_from('<I4s',b,12);assert kind==b'JSON'
    j=json.loads(b[20:20+length]);body=b[28+length:]
    def view(i):
        v=j['bufferViews'][i];off=v.get('byteOffset',0);return body[off:off+v['byteLength']]
    def acc(i):
        v=j['accessors'][i];k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[v['type']]
        q=struct.unpack_from('<'+'f'*v['count']*k,view(v['bufferView']),v.get('byteOffset',0));return [q[i:i+k] for i in range(0,len(q),k)]
    assert len(j['meshes'])==len(j['skins'])==len(j['images'])==1
    m=j['materials']; assert len(m)==3 and all(x.get('alphaMode','OPAQUE')=='OPAQUE' for x in m)
    assert sum(x['name'].startswith('team_tint') for x in m)==1
    assert sum('emission' in x['name'] for x in m)==1
    pos=[j['accessors'][x['attributes']['POSITION']] for x in j['meshes'][0]['primitives']]
    bounds=[min(p['min'][1] for p in pos),max(p['max'][1] for p in pos)]
    assert bounds==[0,1]
    tris=sum(j['accessors'][p['indices']]['count']//3 for p in j['meshes'][0]['primitives'])
    assert tris<cap
    joints=len(j['skins'][0]['joints']);assert joints<=24
    tex=Image.open(BytesIO(view(j['images'][0]['bufferView'])))
    assert tex.size==(n,n) and tex.mode=='RGBA' and tex.getchannel('A').getextrema()==(146,255)
    root=next(i for i,p in enumerate(j['nodes']) if p['name']=='root')
    animations={}
    for a in j['animations']:
        animations[a['name']]={'channels':len(a['channels']), 'seconds':round(max(j['accessors'][s['input']]['max'][0] for s in a['samplers']),4)}
        for c in a['channels']:
            if c['target'].get('node')!=root:continue
            d=acc(a['samplers'][c['sampler']]['output'])
            assert max(abs(r-v) for t in d for r,v in zip(t,d[0]))<1e-5,(lod,a['name'],c)
    assert set(animations)=={'idle','walk','attack','hit','death','deploy','ability'}
    result[lod]={'triangles':tris,'unitsY':bounds,'joints':joints,'atlas':list(tex.size),'atlasShadeAlpha':list(tex.getchannel('A').getextrema()),'animations':animations,'materials':[x['name'] for x in m]}
for n,size in [('aurora-regent-portrait.png',(480,600)),('mythic-framed-proof.png',(480,600)),('prism-relay-atlas.png',(768,768)),('aurora-aura.png',(192,192))]:
    im=Image.open(D/n)
    assert im.mode=='RGBA' and im.size==size and im.getchannel('A').getextrema()[0]==0,(n,im.size)
    result[n]={'size':list(size),'alphaBounds':list(im.getchannel('A').getbbox())}
(D/'validation.json').write_text(json.dumps(result,indent=2)+'\n')
print('Aurora Regent assets validated',result['high']['triangles'],result['low']['triangles'])
