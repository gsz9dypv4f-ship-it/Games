"""Composite review sheets, preserving transparent source portrait and game frame."""
from pathlib import Path
from math import *
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import sys
D=Path(__file__).resolve().parent
frame=Image.open(sys.argv[1]).convert('RGBA')
studio=Image.open(D/'aurora-regent-portrait.png').convert('RGBA')
size=studio.size
assert size==(480,600)
a=studio.getchannel('A')
bbox=a.point(lambda v:255 if v>30 else 0).getbbox()
assert bbox[0]>13 and bbox[2]<467 and bbox[1]>16 and bbox[3]<584,bbox
def soft(x,y,cx,cy,rx,ry):return exp(-((x-cx)/rx)**2-((y-cy)/ry)**2)
def bg():
    b=Image.new('RGBA',size)
    dat=[]
    for y in range(size[1]):
        for x in range(size[0]):
            s=soft(x,y,137,151,247,325)
            m=soft(x,y,354,367,290,327)
            v=sin(x/93+y/69+.6*sin(y/96))*.5+.5
            dat.append((round(19+33*s+20*m*v),round(25+47*s+13*m),round(50+47*s+55*m)))
    b.putdata(dat)
    out=Image.new('RGBA',b.size)
    draw=ImageDraw.Draw(out)
    for i in range(7):
        wt=28-i*3
        coords=[(x,340-121*sin(x/200+.25)+i*11+21*sin(x/66+i*.2)) for x in range(-20,525,5)]
        draw.line(coords,fill=((99+i*13,217-i*8,193+i*7,74-i*6)),width=wt)
    out=out.filter(ImageFilter.GaussianBlur(8))
    b.alpha_composite(out)
    ds=ImageDraw.Draw(b)
    for x,y,r in [(119,115,3),(78,182,9),(408,103,6),(341,149,3),(55,315,3),(414,225,8),(370,472,3),(412,441,4),(103,440,6),(306,93,2)]:
        ds.polygon([(x,y-r),(x+r*.53,y),(x,y+r),(x-r*.53,y)],fill=(196,246,226,210))
    return b
proof=bg()
ghost=Image.new('RGBA',size,(13,14,43));ghost.putalpha(a.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2.5)).point(lambda x:round(x*.71)))
proof.alpha_composite(ghost)
proof.alpha_composite(studio)
proof.alpha_composite(frame)
mask=Image.new('L',size)
ImageDraw.Draw(mask).rounded_rectangle((5,5,474,594),33,fill=255)
proof.putalpha(ImageChops.multiply(proof.getchannel('A'),mask))
proof.save(D/'mythic-framed-proof.png',optimize=True)
# Finish sheet: filmic studio poses with label and low-resolution in-hand read.
W,H=1520,815
sheet=Image.new('RGB',(W,H),'#151a2c').convert('RGBA')
dd=ImageDraw.Draw(sheet)
def font(sz,bold=False):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold.ttf' if bold else '.ttf'),sz)
def tx(at,s,n,col='#FFF1D7',bold=False):dd.text(at,s,font=font(n,bold),fill=col)
def panel(x,y,w,h,fill='#222845'):dd.rounded_rectangle((x,y,x+w,y+h),18,fill=fill,outline='#434c67',width=2)
tx((36,27),'AURORA REGENT',47,bold=True);tx((39,97),'MYTHIC   /   GROUND RANGED SUPPORT   /   6 ELIXIR',19,'#C2AEE5',True)
dd.line((38,140,1477,140),fill='#505986',width=2)
for i,(fn,label) in enumerate((('front-proof.png','01  •  IVORY ENAMEL'),('rear-proof.png','02  •  SPLIT MANTLE'),('blue-proof.png','03  •  BLUE AT IDLE'),('red-proof.png','04  •  RED CAST'),('mythic-framed-proof.png','05  •  FRAME PROOF'))):
    x=33+i*293
    panel(x,168,278,458,'#232944')
    dd.ellipse((x+31,491,x+242,533),fill='#1a2037')
    fg=Image.open(D/fn).convert('RGBA');fg.thumbnail((266,390),Image.Resampling.LANCZOS)
    sheet.alpha_composite(fg,(x+(278-fg.width)//2,198))
    tx((x+14,590),label,16,'#ECEDFA',True)
panel(35,650,1450,112,'#20344A')
tx((56,671),'PRISM RELAY',25,'#C4FDED',True)
tx((56,712),'Pair of matching ground rings before a same-lane ally exchange.',21,'#DFEDEF')
proof.thumbnail((71,76),Image.Resampling.LANCZOS)
sheet.alpha_composite(proof,(1390,670))
tx((1196,687),'AT HAND SIZE',16,'#CAE8DF',True)
sheet.convert('RGB').save(D/'render-review.jpg',quality=92,optimize=True)
