"""Contact sheet of a rigged model's clips (a few frames each, 3/4 view).
Usage: python tools/blender/preview_anims.py <name> <out_dir>"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
from anim import STYLES  # noqa: E402
from lib import add_camera, add_light, cleanup, import_source, render_setup, reset, world_color  # noqa: E402
from models import MODELS  # noqa: E402
from rig import build_custom, build_humanoid, skin  # noqa: E402

name, out = sys.argv[-2], sys.argv[-1]
os.makedirs(out, exist_ok=True)
cfg = MODELS[name]
reset()
obj = import_source(name, cfg.get('yaw', 0))
cleanup(obj)
arm, P = build_humanoid(obj, cfg['joints']) if cfg['rig'] == 'humanoid' else build_custom(obj, cfg['bones'])
skin(obj, arm, radius=cfg.get('boneRadius'))
acts = STYLES[cfg['style']](arm, cfg['stride'])
render_setup((300, 300), samples=8, transparent=False)
world_color((0.8, 0.82, 0.88), 0.9)
add_light('SUN', (2, -3, 4), 3.5)
add_camera((1.0, -1.55, 0.75), (0, 0, 0.45), lens=40)
frames = {'deploy': [0, 5, 10], 'idle': [0, 15, 30, 45], 'walk': [0, 4, 8, 12, 16, 20, 24, 28], 'attack': [0, 6, 9, 13, 21, 30], 'attackL': [9], 'hit': [0, 3, 7], 'death': [4, 13, 22, 29, 33, 40]}
for clip, fs in frames.items():
    act = acts.get(clip)
    if act is None:
        continue
    arm.animation_data.action = act
    if getattr(arm.animation_data, 'action_slot', None) is None and getattr(act, 'slots', None):
        arm.animation_data.action_slot = act.slots[0]
    for f in fs:
        bpy.context.scene.frame_set(f)
        bpy.context.scene.render.filepath = os.path.join(out, f'{clip}-{f:02d}.png')
        bpy.ops.render.render(write_still=True)
print('done')
