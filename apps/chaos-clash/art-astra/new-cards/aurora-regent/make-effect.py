"""Draw premultiplied-ready procedural split-prism cells with a contact frame at index eight."""
from pathlib import Path
from math import *
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import json
D=Path(__file__).resolve().parent
N=192
SS=3
SW=N*SS

def initial():
    return Image.new('RGBA',(SW,SW))
def flower(draw,x,y,rx,ry,fill,skew=0):
    draw.polygon([(x+skew,y-ry),(x+rx,y),(x-skew,y+ry),(x-rx,y)],fill)
def sprite(i):
    t=i/15
    charge=min(1,t/.53)
    after=max(0,(t-.5333)/.4667)
    e=sin(pi*(.12+.88*t))**.66
    cx=96*SS;cy=103*SS
    # Corkscrew doubled chevrons; stationary reference uses fixed ground ellipse.
    stroke=[(112,248,222),(255,196,233),(230,255,244)]
    glass=initial();d=ImageDraw.Draw(glass)
    sun=initial();s=ImageDraw.Draw(sun)
    shine=initial();h=ImageDraw.Draw(shine)
    for n in range(4):
        col=stroke[(n+1)%3]
        direction=n*pi*.50+t*.95
        points=[];grow=SS*(42+17*charge+18*after)
        for k in range(21):
            a=direction+k*(1.22/20)
            r=(grow+SS*(9*sin(pi*k/20)))
            points.append((cx+r*cos(a),cy+r*.53*sin(a)))
        width=SS*(3+3*sin(pi*charge/2)-2.9*after)
        d.line(points,fill=(*col,round(235*e)),width=round(width),joint='curve')
        h.line(points[3:-3],fill=(240,255,247,round(220*e)),width=max(2,round(width*.35)),joint='curve')
        x,y=points[-1];flower(d,x,y,SS*8,SS*4,(*col,round(234*e)),SS*4)
    for n in range(2):
        side=1 if n==0 else -1
        col=stroke[n]
        coords=[(cx,cy-SS*(49+14*charge+4*after)),(cx+side*SS*(12+22*charge),cy-SS*(29+12*charge)),
                (cx+side*SS*(11+21*charge),cy-SS*(12+after*4)),(cx,cy+SS*(16+12*charge)),
                (cx+side*SS*(7+16*charge),cy-SS*(13+after*4)),(cx+side*SS*(6+13*charge),cy-SS*(24+10*charge))]
        d.polygon(coords,fill=(*col,round(180*e)))
        h.line(coords[0:4],fill=(234,255,242,round(235*e)),width=SS)
    for n in range(12):
        a=n*2*pi/12+(.8*t if n%2 else -t)
        r=SS*(26+33*charge+22*after+8*cos(n*4))
        x=cx+r*cos(a);y=cy+r*sin(a)*.73-SS*(4+n%3*8)
        g=(1+n%4)*(1-.55*after)*SS
        flower(d,x,y,g*.60,g*1.55,(*stroke[n%3],round((102+n%3*45)*e)),g*.25)
    shock=exp(-((i-8)/1.35)**2)
    if shock>.025:
        for j in range(0,5):
            rx=SS*(40+j*7+after*60);ry=.49*rx
            a=round(90*shock*(1-j*.14))
            s.ellipse((cx-rx,cy-ry,cx+rx,cy+ry),outline=(185,255,237,a),width=SS*3)
        flower(s,cx,cy-SS*9,SS*(18+8*shock),SS*58,(214,255,240,round(145*shock)))
        flower(h,cx,cy-SS*9,SS*(8+5*shock),SS*47,(255,255,242,round(240*shock)))
        flower(h,cx,cy-SS*12,SS*(39+9*shock),SS*9,(239,255,243,round(200*shock)))
    out=initial()
    out.alpha_composite(glass.filter(ImageFilter.GaussianBlur(11)))
    out.alpha_composite(sun.filter(ImageFilter.GaussianBlur(8)))
    out.alpha_composite(sun)
    out.alpha_composite(glass)
    out.alpha_composite(shine)
    return out.resize((N,N),Image.Resampling.LANCZOS)
frames=[sprite(i) for i in range(16)]
atlas=Image.new('RGBA',(N*4,N*4))
for i,im in enumerate(frames):atlas.paste(im,(i%4*N,i//4*N))
atlas.save(D/'prism-relay-atlas.png',optimize=True)
aura=initial()
d=ImageDraw.Draw(aura)
for i,(rx,ry) in enumerate(((69,29),(61,25))):
    for a,b,c in ((5,134,(136,242,216,153)),(166,291,(238,172,244,148)),(298,362,(255,238,154,112))):
        d.arc(((96-rx)*SS,(96-ry)*SS,(96+rx)*SS,(96+ry)*SS),a,b,fill=c,width=(3-i)*SS)
for n in range(8):
    a=n*pi/4;x=(96+69*cos(a))*SS;y=(96+29*sin(a))*SS
    flower(d,x,y,SS*3,SS*5,(221,255,235,151))
out=initial();out.alpha_composite(aura.filter(ImageFilter.GaussianBlur(9)));out.alpha_composite(aura)
out.resize((N,N),Image.Resampling.LANCZOS).save(D/'aurora-aura.png')
keys={'cellWidth':192,'cellHeight':192,'frames':16,'columns':4,'fps':15,'durationSeconds':16/15,'contactIndexZeroBased':8,
      'usage':'Draw mirrored at both endpoints. Ground ring on field plane. When playing in camera space, render alpha with an additive-looking highlight on frame 8; aura stays separate and under 50% opacity. Do not obscure health bars.',
      'states':{'0':'faint telegraph','4':'charge','8':'swap','11':'release','15':'transparent hold'}}
(D/'prism-relay.json').write_text(json.dumps(keys,indent=2)+'\n')
# Wide filmstrip and section below for readable cast beat labels and idle aura.
preview=Image.new('RGB',(971,318),'#202640').convert('RGBA')
draw=ImageDraw.Draw(preview)
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
draw.text((27,18),'PRISM RELAY  /  AURORA REGENT',font=ImageFont.truetype(font,26),fill='#fff4dd')
for x,im,label in zip(range(6,966,192),[Image.open(D/'aurora-aura.png'),frames[0],frames[4],frames[8],frames[11]],
      ['IDLE AURA','00  TELEGRAPH','04  GATHER','08  SWAP','11  RELEASE']):
    draw.rounded_rectangle((x+6,61,x+183,258),radius=15,fill='#302d51',outline='#535478',width=2)
    preview.alpha_composite(im,(x,65))
    draw.text((x+17,278),label,font=ImageFont.truetype(font,15),fill='#caebdf')
preview.convert('RGB').save(D/'prism-relay-review.jpg',quality=92)
