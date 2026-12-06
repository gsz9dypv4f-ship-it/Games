"""Compose the official Enamel frames around the eight selected character paintings."""
from PIL import Image, ImageOps, ImageDraw
from pathlib import Path
from math import hypot
import json
root=Path(__file__).resolve().parents[2]
c=root/'apps/chaos-clash'
a=c/'art-astra/cards'; o=c/'public/cards'
rows={'riftjawLeviathan':'mythic','pinballPunk':'rare','grudgeGorilla':'epic','wreckingDuchess':'legendary','mimicMuncher':'epic','boomerangBakery':'epic','floorIsLava':'rare','uTurnSiren':'common'}
source=a/'expansion-source'
doc=root/'docs/art-integration/expansion-eight'
res=Image.Resampling.LANCZOS
sheet=Image.new('RGB',(820,420),'#18243a');d=ImageDraw.Draw(sheet);d.text((22,15),'BRIGHT TOY ENAMEL   /   SELECTED CARDS 72 PX AND 58 PX',fill='#fff3d7')
for i,(name,rarity) in enumerate(rows.items()):
  raw=Image.open(source/f'{name}.png').convert('RGBA')
  hero=source/f'{name}-hero.png'
  mask=Image.open(hero).convert('RGBA') if hero.exists() else raw
  mask.save(a/'hero'/f'{name}.png')
  mask.resize((288,360),res).save(o/'hero'/f'{name}.webp',quality=84,method=6)
  if name=='riftjawLeviathan':
   # Keep the fracture light behind the silhouette: two saturated hues and a clean perimeter.
   base=Image.new('RGBA',(480,600),'#161347')
   pix=base.load()
   for y in range(600):
    for x in range(480):
     aura=max(0,1-hypot((x-245)/302,(y-270)/322))**1.6
     pix[x,y]=(round(22+69*aura),round(17+55*aura),round(54+119*aura),255)
   base.alpha_composite(raw)
  else: base=raw.copy()
  base.alpha_composite(Image.open(a/'frames'/f'{rarity}.png').convert('RGBA'))
  base.save(a/'portraits'/f'{name}.png')
  base.resize((384,480),res).save(o/f'{name}.webp',quality=84,method=6)
  x=25+(i%4)*200; y=52+(i//4)*183
  for w,xx in [(72,x),(58,x+80)]:
   icon=base.resize((w,round(w*1.25)),res)
   sheet.paste(icon,(xx,y),icon.getchannel('A'))
  d.text((x,y+100),name,fill='#fff0ca');d.text((x,y+117),rarity.upper(),fill='#9bbdeb')
sheet.save(doc/'portrait-framed-72-58.jpg',quality=94)
