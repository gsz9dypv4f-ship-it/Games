#!/usr/bin/env python3
"""Build the 32 selected-card glyphs; each row is a hand-drawn enamel silhouette."""
from pathlib import Path
from xml.etree import ElementTree as ET
import json, re
root=Path(__file__).resolve().parents[2]
app=root/'apps/chaos-clash'
base=app/'public/chaos-upgrades/glyphs.svg'
manifest=app/'src/ui/chaosUpgradeAssetIds.json'
source=app/'art-astra/chaos-upgrades/expansion'
rows=[
("riftjawLeviathan",("#73fcff","#7f6cff","#eaffff"),[
("riftWidth","M13 50 23 36 25 25 37 30 45 17 53 30 64 25 66 44 74 50 57 58 53 69 44 61 32 69 27 57Z","M19 49 31 45 36 32 43 38 49 28 51 43 64 46"),
("riftAfter","M13 29 29 21 63 23 72 35 57 40 47 35 43 48 32 38 24 45 14 42Z M15 56 30 47 39 59 51 46 61 50 70 44 66 61 52 70 30 68Z","M22 28 30 25 44 26 M29 60 38 63 54 59"),
("riftShield","M40 12 64 25 62 52 51 64 40 73 26 66 17 53 16 26Z","M40 19 40 59 M24 30 37 40 52 30 M27 52 38 62"),
("riftFault","M16 61 31 40 23 31 39 23 44 12 48 28 41 35 49 46 42 56 41 70 34 62 25 68Z M51 63 57 48 53 38 68 28 64 43 70 47 61 64 60 71Z","M40 26 35 36 43 47 M65 34 59 46"),
]),
("pinballPunk",("#1af2f0","#fa4aa2","#fff49a"),[
("pinExtra","M14 45A13 13 0 1 0 40 45A13 13 0 1 0 14 45Z M45 31A13 13 0 1 0 71 31A13 13 0 1 0 45 31Z M48 61h18v8H48z","M21 41 27 38 M51 27 56 24 M57 56v16"),
("pinReach","M17 58 23 28 32 15h22l9 12 8 31-12 10H28Z","M31 24h21l6 15-3 18H32l-6-14Z M38 38h7 M16 56 24 56 M63 56h8"),
("pinDash","M15 60 43 24Q49 17 57 22Q63 27 55 36L32 62Q25 72 15 60Z M49 15h17l-7 9h-8Z M50 48h22l-8 8H44Z","M23 58 48 30 M52 52h10"),
("pinJackpot","M14 28 25 35 30 17 41 32 52 13 58 35 71 26 63 61 20 66Z","M21 47 62 44 M25 56 61 53 M37 32 40 39 M52 25 54 34"),
]),
("grudgeGorilla",("#ffb554","#e84c46","#fff3b2"),[
("grudgeWard","M13 45 18 25 29 23 33 15 43 22 52 18 63 26 69 41 64 57 51 69 32 67 18 56Z","M20 42 27 47 32 37 46 31 56 35 M38 55 50 52 56 46"),
("grudgeSplash","M11 53 25 42 35 43 44 23 51 18 61 23 62 31 51 42 64 42 73 54 50 58 46 68 35 59Z","M20 51 36 50 42 54 59 50 M48 30 55 25"),
("grudgeRefresh","M18 47Q14 25 33 20l-1-8 19 11-13 16-2-8Q23 33 29 43Z M65 33Q72 54 51 62l1 8-20-9 13-17 3 8Q60 48 55 39Z","M21 34 26 28 M57 56 63 47"),
("grudgePower","M23 60 26 39 38 34 40 20 54 15 63 24 60 34 47 40 39 64 32 71Z M12 45l6-17 9 13Z M61 51l10-6-1 14Z","M30 61 39 39 47 35 M48 25 55 22"),
]),
("wreckingDuchess",("#ff8cd7","#b453ed","#fff0a0"),[
("duchessRush","M22 58 33 32 48 27 52 16 66 30 64 52 55 61 34 65Z M11 36 26 33 23 42H11Z M9 47h14l-4 8H7Z","M35 41 48 36 55 42 50 51 40 53Z"),
("duchessSweep","M13 39Q25 17 51 19L59 13 69 30 53 42 51 34Q34 33 26 43q13 15 34 13l12 10Q33 74 13 52Z","M23 34 37 28 50 28 M26 49 33 55 47 60"),
("duchessStun","M14 26 27 31 30 16 41 28 52 14 58 30 70 26 64 49H21Z M39 46h13L41 58h9L33 71l3-15h-9z","M25 39h34 M38 47 45 47"),
("duchessEncore","M15 35 27 28 26 16 40 29l13-13 2 14 12 6-5 18-8 13H26L18 53Z M10 54l8 3 4 10-9 1Z M66 54l6-2-3 14-8 1Z","M25 41 39 35 53 40 M30 53h20"),
]),
("mimicMuncher",("#a4ff54","#7d50ff","#f4ffd7"),[
("mimicThreshold","M14 34q5-15 23-18l19 5 12 13-17 6 7 16-15 11-18-4-8-13Z","M20 35 34 41 46 34 M28 48 32 54 35 48 M44 46 47 51 49 43"),
("mimicHold","M13 30 30 20l18 5 14-1 8 17-6 19-23 7-24-8Z","M20 35 32 43 39 34 48 43 61 34 M27 51 35 59 42 51 M50 51 55 56 59 47"),
("mimicGuard","M39 14 59 22 65 38 58 57 40 71 20 59 15 41 20 24Z","M24 35 34 38 39 32 47 37 56 31 M26 45 38 58 53 45 M40 44v12"),
("mimicPower","M13 28 26 19 37 25 47 16 64 25 70 39 60 47 61 59 45 69 32 65 24 70 15 56 22 44Z","M21 34 29 36 34 31 M49 28 54 26 62 31 M28 48 39 56 51 44 57 49"),
]),
("boomerangBakery",("#ffaa4d","#c95c41","#fff59b"),[
("bakeryArc","M14 45 27 19 45 17 43 30Q36 27 32 41q18 4 31-9l8 9Q59 66 27 66Z","M25 47 41 51 53 47 M32 25 28 34"),
("bakeryTwin","M11 43 19 25 35 20l10 8-14 8 5 11 13 3-10 8-17-1Z M41 39l14-10 14 7 4 15-14 14-17-1 8-9 9-8-3-8Z","M20 38 24 32 M56 55 64 46"),
("bakeryStun","M12 57 20 29 36 20 53 25 47 36 38 34 32 46 54 48 66 41 71 51Q59 68 26 69Z M55 19l9-6-1 13 9 1-14 12 2-10-8-2Z","M23 51 41 52 52 55 M30 31 38 28"),
("bakeryGolden","M12 49 23 25 36 17 48 21 47 34 38 32 32 42l12 5 15-7 9-9 5 12-13 18-23 8-20-9Z","M23 50 42 56 62 47 M23 27 36 22 M48 15h8 M64 21v9"),
]),
("floorIsLava",("#ffe25a","#ff6037","#fff2ba"),[
("lavaWidth","M12 54 25 43 26 30 36 36 42 17 47 34 60 28 60 42 73 53 62 65 22 66Z","M19 54 31 53 39 61 51 52 65 54 M36 43 43 33 48 45"),
("lavaEmbers","M13 56 22 47 32 42 43 26 56 23 67 12 71 21 61 35 50 39 44 52 28 61 20 69Z","M22 56 34 50 44 37 54 32 M59 38 60 47 M37 25 40 19"),
("lavaDelay","M10 57 24 43 32 47 41 34 49 42 60 29 71 35 68 55 55 66 31 69Z M38 23l5-12 5 13 8 3-13 7-7-3Z","M16 57 27 51 32 55 M40 55 46 48 52 53 M57 48 62 41"),
("lavaMarks","M12 61 22 48 30 46 32 30 38 29 41 14 51 24 52 38 61 44 70 60 52 68 24 70Z","M21 60 58 59 M32 50 39 54 47 49 55 53 M41 29 44 38 39 45"),
]),
("uTurnSiren",("#7fffe0","#3f92f4","#fff29b"),[
("sirenWidth","M13 45 27 36 30 29 43 21 53 29 58 39 69 42 71 53 57 61H23Z","M20 43 24 33 M60 33 63 44 M30 47 34 34 44 29 51 39 53 47Z"),
("sirenStun","M12 50 30 44 34 26 41 18 57 22 62 38 56 46 66 48 70 62 51 63 47 58 33 59 19 66Z","M18 52 30 51 M37 46 39 31 47 27 53 33 51 45 M58 52 65 53"),
("sirenCount","M33 11h15v18l9-5 4 7 9 1v14H52l6 7-7 6-3-4v15H33V51l-6 6-6-7 6-5H12V31h19l-7-7 7-7 2 7Z","M40 25v27 M26 38h28"),
("sirenPileup","M10 55 17 44 24 42 25 31 36 28 43 37 49 33 52 19 64 18 70 30 62 41 72 50 70 64 55 69 44 59 37 64 23 64Z","M24 48 31 40 38 46 44 54 M52 40 59 29 M55 54 63 51 64 59"),
])]
def render(card, idx, palette, row):
 key,p,h=row; a,b,c=palette; uid=f'u-{card}--{key}'; grad=f'x-en-exp-{card}-{idx}'
 dark="#17203D"
 return f'<symbol id="{uid}" viewBox="0 0 80 80"><defs><linearGradient id="{grad}" x1="0" x2=".65" y2="1"><stop stop-color="{a}"/><stop offset=".55" stop-color="{b}"/><stop offset="1" stop-color="{b}"/></linearGradient></defs><path d="{p}" transform="translate(0 3)" fill="{dark}" opacity=".43"/><path d="{p}" fill="url(#{grad})" stroke="{dark}" stroke-width="4" stroke-linejoin="round"/><path d="{h}" fill="none" stroke="{dark}" stroke-opacity=".52" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="{h}" fill="none" stroke="{c}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></symbol>'
ids=[]; chunks=[]; proof=[]
for card,palette, items in rows:
 for idx,row in enumerate(items):
  key,*_=row
  uid=f'u-{card}--{key}'
  ids.append(card+'.'+key)
  chunks.append(render(card,idx,palette,row))
  proof.append({"upgradeId":ids[-1],"symbol":uid,"tier":["rare","epic","legendary","unstoppable"][idx]})
text=base.read_text()
text=re.sub(r'\n<!-- expansion-recovery -->.*?<!-- /expansion-recovery -->\n','\n',text,flags=re.S)
body='\n<!-- expansion-recovery -->\n'+'\n'.join(chunks)+'\n<!-- /expansion-recovery -->\n'
loc=text.rfind('</svg>')
text=text[:loc]+body+text[loc:]
ET.fromstring(text)
all_ids=re.findall(r'\bid="([^"]+)"',text)
assert len(all_ids)==len(set(all_ids))
base.write_text(text)
known=[i for i in json.loads(manifest.read_text()) if i not in ids]
manifest.write_text(json.dumps(sorted(known+ids),indent=2)+'\n')
source.mkdir(parents=True,exist_ok=True)
(source/'manifest.json').write_text(json.dumps(proof,indent=2)+'\n')
