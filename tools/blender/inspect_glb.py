"""Print what a GLB holds (meshes, triangles, bounds, materials, textures, armatures, actions).
Usage: python tools/blender/inspect_glb.py file.glb"""
import sys
import bpy
from mathutils import Vector

path = sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
for o in bpy.context.scene.objects:
    line = f"{o.type:9} {o.name!r} loc={tuple(round(v, 3) for v in o.location)} rot={tuple(round(v, 3) for v in o.rotation_euler)} scale={tuple(round(v, 3) for v in o.scale)}"
    if o.type == 'MESH':
        me = o.data
        me.calc_loop_triangles()
        ws = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo = [min(v[i] for v in ws) for i in range(3)]; hi = [max(v[i] for v in ws) for i in range(3)]
        line += f"\n    verts={len(me.vertices)} tris={len(me.loop_triangles)} uv={[u.name for u in me.uv_layers]} bounds={[round(x, 3) for x in lo]}..{[round(x, 3) for x in hi]}"
        for m in me.materials:
            imgs = [n.image.name + f" {n.image.size[:]}" for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image] if m and m.use_nodes else []
            line += f"\n    material {m.name if m else None}: {imgs}"
        line += f"\n    vertex groups={[g.name for g in o.vertex_groups][:20]}"
    print(line)
for a in bpy.data.actions:
    print("action", a.name, a.frame_range[:])
