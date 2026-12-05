"""Front + side preview of a cleaned model with its skeleton joints marked (to check joint placement).
Usage: python tools/blender/preview_joints.py <name> <out.png>"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
from lib import add_camera, add_light, cleanup, import_source, joint_depth, render_setup, reset, verts_np, world_color  # noqa: E402
from models import MODELS  # noqa: E402

name, out = sys.argv[-2], sys.argv[-1]
cfg = MODELS[name]
reset()
obj = import_source(name, cfg.get('yaw', 0))
cleanup(obj)
co = verts_np(obj)
J = cfg['joints']
pts = []
for side in (1, -1):
    for k in ('hip', 'knee', 'ankle', 'shoulder', 'elbow', 'wrist', 'hand'):
        x, z = J[k][0] * side, J[k][1]
        pts.append((x, joint_depth(co, x, z), z))
for k in ('pelvis', 'spine', 'chest', 'neck'):
    pts.append((0, joint_depth(co, 0, J[k]), J[k]))
mat = bpy.data.materials.new('j'); mat.diffuse_color = (1, 0, 0, 1)
mat.use_nodes = True; mat.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1, 0, 0, 1)
mat.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 5
for p in pts:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.014, location=p)
    bpy.context.object.data.materials.append(mat); bpy.context.object.show_in_front = True
render_setup((400, 400), samples=8, transparent=False)
world_color((0.85, 0.85, 0.9), 1.0)
add_light('SUN', (1, -2, 3), 3)
# joints drawn see-through: a semi-transparent body
for m in obj.data.materials:
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf: bsdf.inputs['Alpha'].default_value = 0.55
imgs = []
for i, (loc, tgt) in enumerate([((0, -5, 0.5), (0, 0, 0.5)), ((5, 0, 0.5), (0, 0, 0.5))]):
    add_camera(loc, tgt, ortho=1.1)
    p = out.replace('.png', f'-{i}.png'); bpy.context.scene.render.filepath = p
    bpy.ops.render.render(write_still=True); imgs.append(p)
print('joints', [tuple(round(c, 3) for c in p) for p in pts])
