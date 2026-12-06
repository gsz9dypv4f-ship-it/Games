from PIL import Image,ImageDraw,ImageFilter
from math import sin,cos,pi
from pathlib import Path
import random,json
P=Path(__file__).resolve().parent
def route(travel):
 a=Image.new('RGBA',(256,512));d=ImageDraw.Draw(a)
 for side in [-1,1]:
  points=[(128+side*(58+(i%3)*9+12*sin(i*1.8)),11+i*49) for i in range(11)]
  d.line(points,fill=(23,14,52,206),width=15)
  d.line(points,fill=(131,78,252,241) if travel else (118,239,219,244),width=8)
  for i,(x,y) in enumerate(points[1:-1]): 
   d.polygon([(x+side*4,y-18),(x-side*31,y+4),(x,y+11)],fill=(255,154,86,226) if travel and i%2 else (172,255,230,233))
  if not travel:
   d.polygon([(128+side*34,15),(128+side*71,5),(128+side*91,35)],fill=(255,214,148,245))
 a.save(P/('worldsplitter-trail.png' if travel else 'worldsplitter-mark.png'))
route(False);route(True)
def ring(n):
 a=Image.new('RGBA',(n,n));d=ImageDraw.Draw(a);m=n/2;R=n*.45
 for i in range(8):
  st=i*45+4;c=(254,173,93,238) if i%2 else (164,255,223,241);d.arc((m-R,m-R,m+R,m+R),st,st+33,fill=(31,14,57,250),width=round(n*.047));d.arc((m-R,m-R,m+R,m+R),st,st+33,fill=c,width=round(n*.024))
  pt=lambda k,r:(m+cos(k*pi/180)*r,m+sin(k*pi/180)*r)
  d.polygon([pt(st+18,R),pt(st+25,R),pt(st+21,R*.80)],fill=c)
 return a
ring(256).save(P/'worldsplitter-target.png');ring(192).save(P/'worldsplitter-settled.png')
N=256;sheet=Image.new('RGBA',(1024,768))
for f in range(12):
 rng=random.Random(723);a=Image.new('RGBA',(N,N));d=ImageDraw.Draw(a);g=Image.new('RGBA',(N,N));gd=ImageDraw.Draw(g)
 t=f/11; p=min(1,(f+1)/4);dec=1-max(0,(f-3)/9);a0=int(245*dec); R=51+67*p+13*t;cx=cy=128
 pt=lambda k,r:(cx+cos(k*pi/180)*r,cy+sin(k*pi/180)*r*.88)
 for i in range(8):
  st=i*45+4;ed=st+30;c=(255,143,80,a0) if i%2 else (160,255,223,a0)
  box=(cx-R,cy-R*.88,cx+R,cy+R*.88)
  gd.arc(box,st,ed,fill=c,width=7);d.arc(box,st,ed,fill=c,width=3)
 for side in [-1,1]:
  edge=[(128+side*(24+p*57),30+(1-p)*60),(128+side*(43+p*52),74),(128+side*(27+p*48),113),(128+side*(42+p*51),162),(128+side*(20+p*64),219)]
  gd.line(edge,fill=(155,73,255,a0),width=22);d.line(edge,fill=(137,77,249,a0),width=9)
  for i,(x,y) in enumerate(edge):
   span=(21+17*p)*(1 if i%2==0 else .83);c=(255,181,111,a0) if i%2 else (170,255,221,a0)
   d.polygon([(x+side*5,y-13),(x-side*span,y+3),(x+side*7,y+14)], fill=c)
   d.polygon([(x+side*3,y-10),(x-side*span,y+3),(x-side*7,y+6)], fill=(255,240,200,int(.8*a0)))
 for j in range(24):
  k=rng.random()*360;r=(81+rng.random()*41)*(p*.47+.63)+t*16;x,y=pt(k,r);s=rng.randint(2,6)*dec
  d.polygon([(x+s,y),(x,y+s*1.5),(x-s,y),(x,y-s*1.7)],fill=[(255,194,98,a0),(183,144,255,a0),(158,252,224,a0)][j%3])
 g=g.filter(ImageFilter.GaussianBlur(6));g.alpha_composite(a);sheet.paste(g,((f%4)*256,(f//4)*256))
sheet.save(P/'worldsplitter-eruption.webp',quality=88,method=6);sheet.resize((512,384),Image.Resampling.LANCZOS).save(P/'worldsplitter-eruption-low.webp',quality=84,method=6)
proof=Image.new('RGB',(1160,330),(22,29,55));d=ImageDraw.Draw(proof)
d.text((20,15),'WORLDSPLITTER / AUTHORED EDGE-ONLY FX, 12 CELL BURST',fill=(235,253,238))
clips=[Image.open(P/('worldsplitter-'+x+'.png')) for x in ['mark','trail','target']]+[sheet.crop((j*256,0,(j+1)*256,256)) for j in [1,3]]
for k,(n,m) in enumerate(zip(['WINDUP ROUTE','BURROW','VALIDATED LANDING','ERUPTION / CONTACT','ERUPTION / PEAK'],clips)):
 m.thumbnail((204,246));q=(k*225+(225-m.width)//2,44);proof.paste(m,q,m);d.text((k*225+20,299),n,fill=(204,252,233))
proof.save(P/'worldsplitter-art-proof.jpg',quality=93)
