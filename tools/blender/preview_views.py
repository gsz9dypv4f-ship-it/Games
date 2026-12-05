"""Front, side and top orthographic views of a cleaned model (ortho 1.4: 300 px per model height at 420 px;
front/side centred on z = 0.5, top on the origin), to place custom bones.
Usage: python tools/blender/preview_views.py <name> <out.png>"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
from lib import add_camera, add_light, cleanup, import_source, render_setup, reset, world_color  # noqa: E402
from models import MODELS  # noqa: E402

name, out = sys.argv[-2], sys.argv[-1]
cfg = MODELS.get(name, {})
reset()
obj = import_source(name, cfg.get('yaw', 0))
cleanup(obj)
render_setup((420, 420), samples=8, transparent=False)
world_color((0.85, 0.85, 0.9), 1.0)
add_light('SUN', (1, -2, 3), 3)
views = [((0, -5, 0.5), (0, 0, 0.5)), ((5, 0, 0.5), (0, 0, 0.5)), ((0, 0, 5), (0, 0, 0))]
for i, (loc, tgt) in enumerate(views):
    cam = add_camera(loc, tgt, ortho=1.4)
    if i == 2:
        cam.rotation_euler = (0, 0, 0)
    bpy.context.scene.render.filepath = out.replace('.png', f'-{i}.png')
    bpy.ops.render.render(write_still=True)
