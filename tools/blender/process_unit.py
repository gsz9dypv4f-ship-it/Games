"""Chaos Clash Blender art pipeline for one scanned (Tripo) unit.

Usage:  python tools/blender/process_unit.py <name> [--no-art] [--no-bake]
        (Blender's Python module: `pip install bpy`; see tools/blender/README.md)

Steps (the source in apps/chaos-clash/assets-src/models/<name>.glb is never changed):
  1. import + normalise (facing glTF +Z, feet at 0, height 1)
  2. clean-up: weld split vertices, remove floating bits, outward normals, smooth shading
     that keeps hard edges
  3. skeleton + skin weights (bone heat, gaps filled, smoothed, max 4 bones per vertex)
  4. keyframed clips (idle, walk, attack, attackL, hit, death, deploy) per the model's style
  5. bake soft lighting + ambient occlusion into a grey "shade" map (same UVs as the colour
     texture: the colours and team-colour areas are untouched; the game multiplies it in)
  6. card picture: hero pose, dramatic three-point light, low heroic angle, transparent PNG
  7. high + low LOD (decimated to the triangle budgets), each exported as a skinned GLB with
     every clip
Writes tools/blender/out/<name>/: high.glb, low.glb, shade.png, card.png, meta.json.
`node scripts/pack-blender-models.mjs <name>` then turns these into the game's files.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from anim import FPS, STYLES  # noqa: E402
from lib import OUT_DIR, add_camera, add_light, cleanup, import_source, log, render_setup, reset, select_only, verts_np, world_color  # noqa: E402
from models import MODELS  # noqa: E402
from rig import build_custom, build_humanoid, material_bones, skin  # noqa: E402

args = [a for a in sys.argv[1:] if not a.endswith('.py')]
name = [a for a in args if not a.startswith('--')][0]
flags = {a for a in args if a.startswith('--')}
cfg = MODELS[name]
out = os.path.join(OUT_DIR, name)
os.makedirs(out, exist_ok=True)
t0 = time.time()

reset()
obj = import_source(name, cfg.get('yaw', 0), center=cfg.get('center', True))
clean = cleanup(obj, min_island_faces=cfg.get('minIsland', 60))
arm, P = build_humanoid(obj, cfg['joints']) if cfg['rig'] == 'humanoid' else build_custom(obj, cfg['bones'])
filled = skin(obj, arm, radius=cfg.get('boneRadius'), heat_materials=cfg.get('heatMaterials'))
if cfg.get('materialBones'):
    material_bones(obj, cfg['materialBones'])
acts = STYLES[cfg['style']](arm, cfg['stride'])


def use(act):
    arm.animation_data.action = act
    if getattr(arm.animation_data, 'action_slot', None) is None and getattr(act, 'slots', None):
        arm.animation_data.action_slot = act.slots[0]


def bone_world(bone, frame, act, tail=False):
    use(act)
    bpy.context.scene.frame_set(frame)
    pb = arm.pose.bones[bone]
    return arm.matrix_world @ (pb.tail if tail else pb.head)


# ---- walk stride actually keyed: how far a planted foot travels per step (no foot sliding in game)
walk = acts['walk']
if cfg.get('strideFixed'):  # the clip keys its own planted feet (IK): the stride it was built for
    stride = cfg['stride']
elif 'foot.L' in arm.pose.bones:
    yl8, yl24 = bone_world('foot.L', 8, walk).y, bone_world('foot.L', 24, walk).y
    stride = abs(yl8 - yl24)
else:  # no feet (blobs, flyers, hover): the walk clip is not locked to the ground; the given stride paces it
    stride = cfg['stride']
log(f'walk stride per step {stride:.3f} (target {cfg["stride"]})')

clips = {}
for k, a in acts.items():
    f0, f1 = a.frame_range
    clips[k] = {'frames': int(round(f1 - f0)) + 1, 'loop': k in ('idle', 'walk')}


# ---- 5. bake shade (soft sky light + AO) into a grey map on the model's own UVs
def bake_shade(size=1024, samples=96):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = samples
    # sky dome: bright from above, a little from the front, dark from below
    w = world_color((1, 1, 1), 1.0)
    nt = w.node_tree
    bg = nt.nodes['Background']
    geo = nt.nodes.new('ShaderNodeNewGeometry')  # noqa: F841 (world uses the view vector via texture coords)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.18, 0.18, 0.2, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1)
    mp = nt.nodes.new('ShaderNodeMapRange')
    mp.inputs['From Min'].default_value = -1; mp.inputs['From Max'].default_value = 1
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mp.inputs['Value'])
    nt.links.new(mp.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    sun = add_light('SUN', (-1.2, -2.0, 3.0), 1.4, size=3.0)
    # bake target: a white diffuse material on a copy of the mesh at rest pose
    img = bpy.data.images.new('shade', size, size, alpha=False, float_buffer=True)
    me = obj.data
    saved = list(me.materials)
    m = bpy.data.materials.new('bakewhite')
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.8, 0.8, 0.8, 1)
    bsdf.inputs['Roughness'].default_value = 1.0
    tex = m.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = img
    m.node_tree.nodes.active = tex
    me.materials.clear(); me.materials.append(m)
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
    select_only(obj)
    s.render.bake.margin = 12
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)[:, :, 0]
    me.materials.clear()
    for mm in saved:
        me.materials.append(mm)
    bpy.data.objects.remove(sun)
    # normalise: well-lit, open surfaces = 1; only the darkest crevices go below ~0.45
    used = px[px > 1e-4]
    ref = float(np.percentile(used, 92)) if used.size else 1.0
    shade = np.clip(px / max(ref, 1e-4), 0, 1) ** 0.85
    shade = 0.32 + 0.68 * shade
    out_img = bpy.data.images.new('shade_out', size, size, alpha=False)
    rgba = np.dstack([shade, shade, shade, np.ones_like(shade)]).astype(np.float32)
    out_img.pixels = rgba.ravel()
    out_img.filepath_raw = os.path.join(out, 'shade.png')
    out_img.file_format = 'PNG'
    out_img.save()
    log(f'shade baked {size}px, ref {ref:.3f}, mean {shade[px > 1e-4].mean():.3f}')


if '--no-bake' not in flags:
    bake_shade()


# ---- 6. card picture
def card_glow(g):
    """the card picture only: the texture's saturated blue parts (glowing plate edges, seams, eyes)
    emit light, `g` = {'strength': emission strength, 'color': (r, g, b)} (the game's own glow is
    added in its shader)"""
    undo = []
    for m in obj.data.materials:
        nt = m.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
        if not bsdf or not tex:
            continue
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tex.outputs['Color'], sep.inputs[0])
        blue = nt.nodes.new('ShaderNodeMath'); blue.operation = 'SUBTRACT'
        nt.links.new(sep.outputs[2], blue.inputs[0]); nt.links.new(sep.outputs[0], blue.inputs[1])
        k = nt.nodes.new('ShaderNodeMapRange')
        k.inputs['From Min'].default_value, k.inputs['From Max'].default_value = 0.08, 0.45
        nt.links.new(blue.outputs[0], k.inputs['Value'])
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        nt.links.new(tex.outputs['Color'], mix.inputs[6])
        nt.links.new(k.outputs['Result'], mix.inputs[7])
        link = nt.links.new(mix.outputs[2], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = g.get('strength', 6.0)
        undo.append((nt, link, bsdf))
    return undo


def card_art():
    s = render_setup((480, 600), samples=96, transparent=True)
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.view_settings.exposure = cfg.get('cardExposure', -0.15)
    w = world_color((0.55, 0.6, 0.75), 0.55)  # noqa: F841
    glow = cfg.get('cardGlow')
    undo = card_glow(glow) if glow else []
    pose = cfg.get('heroPose', ['attack', 11])
    use(acts[pose[0]])
    s.frame_set(pose[1])
    # bounds of the posed model
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    co = np.array([ev.matrix_world @ v.co for v in ev.data.vertices])
    if cfg.get('cardMaxY') is not None:
        # frame the body: a long tail trailing behind would pull the picture's centre off it
        co = co[co[:, 1] < cfg['cardMaxY']]
    lo, hi = co.min(0), co.max(0)
    c = (lo + hi) / 2
    h = hi[2] - lo[2]
    # 3/4 view from the character's front-left, a little below the chest (heroic)
    yaw = math.radians(cfg.get('cardYaw', 32))
    dist = 3.1 * max(h, (hi[0] - lo[0]) * 0.8)
    cam = add_camera((c[0] + math.sin(yaw) * dist, c[1] - math.cos(yaw) * dist, lo[2] + h * 0.38), (c[0], c[1], lo[2] + h * 0.52), lens=60)
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.sensor_height = 24
    # frame: model fills ~88% of the height
    cam.data.lens = 24 / (max(h * 1.08, (hi[0] - lo[0]) * cfg.get('cardWidth', 1.25) * 600 / 480) * cfg.get('cardFill', 1.0) / dist)
    kk, rk = cfg.get('cardKey', 1.0), cfg.get('cardRimPower', 1.0)   # key / rim strength (dramatic: less key, more rim)
    log(f'card: bounds {lo.round(3)} .. {hi.round(3)}, dist {dist:.2f}, lens {cam.data.lens:.1f}, fov_y {math.degrees(cam.data.angle_y):.1f}, cam {tuple(round(x, 2) for x in cam.location)}, obj scale {tuple(obj.matrix_world.to_scale())}, res {s.render.resolution_x}x{s.render.resolution_y} {s.render.resolution_percentage}%')
    add_light('AREA', (c[0] + 1.6, c[1] - 2.2, hi[2] + 1.2), 260 * kk, (1.0, 0.93, 0.82), size=1.6, target=tuple(c))      # warm key
    add_light('AREA', (c[0] - 2.4, c[1] - 0.6, c[2] + 0.2), 50 * kk, (0.7, 0.8, 1.0), size=2.5, target=tuple(c))         # cool fill
    rim = tuple(cfg.get('cardRim', (1.0, 1.0, 1.0)))
    add_light('AREA', (c[0] - 1.2, c[1] + 2.0, hi[2] + 0.6), 420 * rk, rim, size=0.8, target=tuple(c))       # rim (left back)
    add_light('AREA', (c[0] + 1.6, c[1] + 1.8, hi[2] + 0.2), 320 * rk, rim, size=0.8, target=tuple(c))       # rim (right back)
    s.render.filepath = os.path.join(out, 'card.png')
    bpy.ops.render.render(write_still=True)
    for nt, link, bsdf in undo:  # the exported models carry no emission (the game adds its own glow)
        nt.links.remove(link)
        bsdf.inputs['Emission Strength'].default_value = 0.0
    for o in list(bpy.context.scene.objects):
        if o.type in ('LIGHT', 'CAMERA'):
            bpy.data.objects.remove(o)
    log('card art rendered')


if '--no-art' not in flags:
    card_art()

# ---- 7. LODs + export
for o in list(bpy.context.scene.objects):
    if o.type in ('LIGHT', 'CAMERA'):
        bpy.data.objects.remove(o)
src_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
meta = {'name': name, 'kind': cfg['kind'], 'fps': FPS, 'clips': clips, 'stride': round(stride, 4),
        'impact': cfg.get('impact', 9 / FPS), 'cleanup': clean, 'filledWeights': filled, 'srcTris': src_tris,
        'bones': {k: [round(v, 4) for v in (P[f'hip.L'].x, P['hip.L'].z, -P['hip.L'].y)] for k in []}}
# the game's bone pivots (glTF space: x, y up, z forward) for sizing / stride code
g = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]  # noqa: E731
meta['rig'] = ({'legL': g(P['hip.L']), 'legR': g(P['hip.R']), 'armL': g(P['shoulder.L']), 'armR': g(P['shoulder.R']), 'head': g(P['neck'])}
               if cfg['rig'] == 'humanoid' else {k: g(P[b]) for k, b in (cfg.get('pivots') if isinstance(cfg.get('pivots'), dict) else {b: b for b in cfg.get('pivots', [])}).items()})
meta['levels'] = {}
for level, budget in zip(('high', 'low'), cfg['budget']):
    select_only(obj)
    bpy.ops.object.duplicate()
    lod = bpy.context.object
    lod.name = f'{name}_{level}'
    tris = sum(len(p.vertices) - 2 for p in lod.data.polygons)
    keep = cfg.get('lodKeep')
    kept = None
    if tris > budget and keep:
        # small hard-surface parts (the plates, the eyes) keep every triangle: only the rest is decimated
        km = {i for i, m in enumerate(lod.data.materials) if m and any(m.name.startswith(k) for k in keep)}
        if not km:
            raise RuntimeError(f'lodKeep {keep}: no such materials in {[m.name for m in lod.data.materials]}')
        import bmesh
        kept = lod.copy()
        kept.data = lod.data.copy()
        bpy.context.collection.objects.link(kept)
        for ob, drop in ((kept, lambda f: f.material_index not in km), (lod, lambda f: f.material_index in km)):
            bm = bmesh.new()
            bm.from_mesh(ob.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if drop(f)], context='FACES')
            bm.to_mesh(ob.data)
            bm.free()
            ob.data.update()
        select_only(lod)
        kt = sum(len(p.vertices) - 2 for p in kept.data.polygons)
        budget -= kt
        tris = sum(len(p.vertices) - 2 for p in lod.data.polygons)
    if tris > budget:
        dm = lod.modifiers.new('lod', 'DECIMATE')
        dm.ratio = budget / tris
        dm.use_collapse_triangulate = True
        # decimate before the armature deform
        while lod.modifiers[0].name != 'lod':
            bpy.ops.object.modifier_move_up(modifier='lod')
        bpy.ops.object.modifier_apply(modifier='lod')
    if kept:
        select_only(lod)
        kept.select_set(True)
        bpy.ops.object.join()
    lod.data.calc_loop_triangles()
    n = len(lod.data.loop_triangles)
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    lod.select_set(True)
    arm.select_set(True)
    path = os.path.join(out, f'{level}.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_animations=True,
                              export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_step=1,
                              export_skins=True, export_all_influences=False, export_def_bones=True,
                              export_yup=True, export_apply=False, export_image_format='JPEG', export_jpeg_quality=92,
                              export_texcoords=True, export_normals=True, export_morph=False, export_extras=False)
    meta['levels'][level] = {'tris': n}
    log(f'{level}: {n} tris -> {path}')
    bpy.data.objects.remove(lod)

with open(os.path.join(out, 'meta.json'), 'w') as f:
    json.dump(meta, f, indent=1)
log(f'done in {time.time() - t0:.0f}s')
