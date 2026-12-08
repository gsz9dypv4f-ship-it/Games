"""Sunny Park: bake Astra's approved look-target scene into game assets.

Run:  /opt/blender-venv/bin/python tools/blender/sunny_bake.py <01-sunny-park.blend> <out dir> [px per unit] [samples]

The .blend (Astra's look target, PR #83) is built at the game's exact scale: the field is
29 x 52, sim (x, y) = Blender (x + 14.5, y + 26), and the towers and bridges sit at the
gameplay positions. This script keeps every static piece of it and bakes Cycles lighting
(sun, fill, rim, sky, bounce light and soft shadows) so the game can draw it unlit on every
quality level:

  ground-inner.png / ground-outer.png   top-down renders of everything flat (grass, lanes,
                                        river, promenades, terraces, fountains) with the
                                        shadows of all the 3D props in them; Astra's AgX
                                        colour transform is applied like in her render
  ground.glb                            the ground's real shape (raised field, sunken river,
                                        terraces); the game projects the two textures on it
  props.glb                             hedges, topiaries, copses, woodland, flowers, walls,
                                        fountain pedestals, bank stones: one mesh with the
                                        lighting baked into its vertex colours (same AgX
                                        transform, stored linear)
  layout.json                           where the Tripo trees, lamps, rocks and bridges go
                                        (the game draws its own optimised copies of the same
                                        models), the sun direction and the texture regions

Units, towers, impact effects and the unit rings are removed: the game draws those.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
SRC, OUT = argv[0], argv[1]
PPU = float(argv[2]) if len(argv) > 2 else 40.0
SAMPLES = int(argv[3]) if len(argv) > 3 else 64
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=SRC)
S = bpy.context.scene
# fountain pools (the game draws moving ripples over their baked water): game x / z centre,
# water height, radius; read before anything is joined
FOUNTAIN_WATER = ('fountain turquoise pool', 'visible fountain water')
fountains = []
for o in S.objects:
    if o.type == 'MESH' and any(k in o.name.lower() for k in FOUNTAIN_WATER):
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        xs, ys, zs = [v.x for v in bb], [v.y for v in bb], [v.z for v in bb]
        fountains.append({'x': round((min(xs) + max(xs)) / 2, 3), 'y': round(max(zs), 3), 'z': round(-(min(ys) + max(ys)) / 2, 3),
                          'r': round(min(max(xs) - min(xs), max(ys) - min(ys)) / 2, 3)})


def key(o):
    return o.name.rstrip('0123456789').rstrip('.')


# ---------------------------------------------------------------- what goes where
DROP = {'Alien Swarm', 'Goo Monster', 'Laser Drone', 'Raptor Rider', 'Scrap Bot', 'Street Brawler',
        'Main Tower', 'Side Tower', 'Unit outline for team readability', 'Unit readable team footprint'}
TRIPO = {'Tree': 'tree', 'Lamp Post': 'lamp-post', 'Rock Cluster': 'rock-cluster', 'Bridge': 'bridge'}
# the ground's real shape (boxes: raised field, banks, sunken river, terraces, plazas)
GROUND = {'Arena half | field', 'Arena slab | untreated bank', 'Outer arena edge', 'Baseline trim',
          'Park | anchored lawn', 'World stage below arena', 'Park | long promenade', 'Park | garden terrace',
          'Park | fountain plinth', 'Park | fountain turquoise pool', 'River runs through the surroundings',
          'Park 02 | garden plaza cobble bed', 'Park 02 | stone fountain base'}
# low things that still read as 3D from the battle camera
ALSO3D = {'Bank | cut masonry ledge', 'Bridge | threshold', 'Bridge | threshold accent'}

for o in list(bpy.data.objects):
    k = key(o)
    if (o.hide_render or k in DROP or k.startswith('Impact') or k.startswith('Alliance /') or k.startswith('Rival /')) and o.type != 'CAMERA':
        bpy.data.objects.remove(o, do_unlink=True)


def top(o):
    return max((o.matrix_world @ Vector(c)).z for c in o.bound_box)


def bottom(o):
    return min((o.matrix_world @ Vector(c)).z for c in o.bound_box)


tripo = [o for o in bpy.data.objects if key(o) in TRIPO and o.type == 'MESH']
ground = [o for o in bpy.data.objects if key(o) in GROUND and o.type == 'MESH']
props3d = [o for o in bpy.data.objects if o.type in ('MESH', 'CURVE') and o not in tripo and key(o) not in GROUND
           and (top(o) > 0.25 or top(o) - bottom(o) > 0.3 or key(o) in ALSO3D)]
# curves (branches, the arch, flower stems, fountain jets) become meshes so they can be baked
for i, o in enumerate(props3d):
    if o.type == 'CURVE':
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        m = bpy.data.objects.new(o.name + ' mesh', me)
        m.matrix_world = o.matrix_world.copy()
        for c in o.users_collection:
            c.objects.link(m)
        bpy.data.objects.remove(o, do_unlink=True)
        props3d[i] = m
props3d = [o for o in props3d if len(o.data.polygons)]
print('props3d', len(props3d), 'tripo', len(tripo), 'ground', len(ground))
for o in bpy.data.objects:
    if o.type in ('MESH', 'CURVE') and o not in props3d and o not in tripo and o not in ground:
        pass  # flat details (lanes, pavers, markings, foam): only in the ground textures

S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.cycles.use_adaptive_sampling = True
S.cycles.use_denoising = True
S.render.film_transparent = False

# Blender (X, Y, Z) -> game (X, Z, -Y)   (glTF does the same conversion)
B2G = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))

# texture regions in Blender XY: the field and what a phone sees around it in detail,
# and a wide, coarser one for what a wide (Chromebook) screen sees beyond that
INNER = (-20.0, -46.0, 20.0, 44.0)
OUTER = (-72.0, -64.0, 72.0, 104.0)


# ---------------------------------------------------------------- 1. ground textures
def ortho_render(region, ppu, path):
    x0, y0, x1, y1 = region
    w, h = x1 - x0, y1 - y0
    cam_data = bpy.data.cameras.new('bake-top')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max(w, h)
    cam_data.clip_start, cam_data.clip_end = 1, 200
    cam = bpy.data.objects.new('bake-top', cam_data)
    S.collection.objects.link(cam)
    cam.location = ((x0 + x1) / 2, (y0 + y1) / 2, 80)
    cam.rotation_euler = (0, 0, 0)
    S.camera = cam
    S.render.resolution_x, S.render.resolution_y = int(round(w * ppu)), int(round(h * ppu))
    S.render.resolution_percentage = 100
    S.render.image_settings.file_format = 'PNG'
    S.render.image_settings.color_mode = 'RGB'
    S.render.image_settings.color_depth = '8'
    S.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


# the 3D props are drawn by the game, so the ground render only keeps their shadows
for o in props3d + tripo:
    o.visible_camera = False
S.cycles.samples = SAMPLES
ortho_render(INNER, PPU, os.path.join(OUT, 'ground-inner.png'))
ortho_render(OUTER, max(6.0, PPU / 5), os.path.join(OUT, 'ground-outer.png'))
for o in props3d + tripo:
    o.visible_camera = True


# ---------------------------------------------------------------- 2. AgX lookup table
# Cycles bakes linear light; Astra's render shows it through AgX (Medium High Contrast,
# exposure 0.16). Render a grid of known emission values through the same view transform
# and use it as a 3D lookup table for the baked vertex colours.
N = 33
GRID = np.array([0.0] + [2.0 ** (-9 + 13 * i / (N - 2)) for i in range(N - 1)], dtype=np.float64)


def agx_lut():
    lw, lh = N * N, N
    img = bpy.data.images.new('lut-in', lw, lh, float_buffer=True)
    img.colorspace_settings.name = 'Linear Rec.709'
    px = np.zeros((lh, lw, 4), dtype=np.float32)
    for b in range(N):
        for g in range(N):
            for r in range(N):
                px[b, r + N * g] = (GRID[r], GRID[g], GRID[b], 1)
    img.pixels.foreach_set(px.ravel())
    sc = bpy.data.scenes.new('lut')
    for attr in ('view_transform', 'look', 'exposure', 'gamma'):
        setattr(sc.view_settings, attr, getattr(S.view_settings, attr))
    sc.display_settings.display_device = S.display_settings.display_device
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 1
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.filter_width = 0.01
    sc.cycles.film_exposure = S.cycles.film_exposure
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = lw, lh, 100
    me = bpy.data.meshes.new('lut-plane')
    me.from_pydata([(0, 0, 0), (lw, 0, 0), (lw, lh, 0), (0, lh, 0)], [], [(0, 1, 2, 3)])
    uvl = me.uv_layers.new()
    for i, uv in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uvl.data[i].uv = uv
    mat = bpy.data.materials.new('lut-mat')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image, t.interpolation = img, 'Closest'
    e = nt.nodes.new('ShaderNodeEmission')
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(t.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    me.materials.append(mat)
    plane = bpy.data.objects.new('lut-plane', me)
    sc.collection.objects.link(plane)
    cd = bpy.data.cameras.new('lut-cam')
    cd.type, cd.ortho_scale = 'ORTHO', lw
    cam = bpy.data.objects.new('lut-cam', cd)
    sc.collection.objects.link(cam)
    cam.location = (lw / 2, lh / 2, 10)
    sc.camera = cam
    sc.world = None
    path = os.path.join(OUT, '_lut.png')
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '16'
    sc.render.filepath = path
    with bpy.context.temp_override(scene=sc):
        bpy.ops.render.render(write_still=True, scene=sc.name)
    out = bpy.data.images.load(path)
    out.colorspace_settings.name = 'Non-Color'
    a = np.array(out.pixels[:], dtype=np.float64).reshape(lh, lw, 4)[:, :, :3]
    lut = np.zeros((N, N, N, 3))
    for b in range(N):
        for g in range(N):
            lut[:, g, b] = a[b, N * g:N * g + N]
    os.remove(path)
    bpy.data.scenes.remove(sc)
    return lut  # display-encoded sRGB 0..1, indexed [r, g, b]


LUT = agx_lut()
print('lut: mid grey 0.18 ->', LUT[np.searchsorted(GRID, 0.18)][np.searchsorted(GRID, 0.18)][np.searchsorted(GRID, 0.18)])


def to_display(rgb):
    """linear scene light (n x 3) -> AgX display sRGB (n x 3), trilinear in the lookup table"""
    idx = np.empty_like(rgb)
    for c in range(3):
        idx[:, c] = np.interp(np.clip(rgb[:, c], 0, GRID[-1]), GRID, np.arange(N))
    i0 = np.clip(np.floor(idx).astype(int), 0, N - 2)
    f = idx - i0
    out = np.zeros_like(rgb)
    for dr in (0, 1):
        for dg in (0, 1):
            for db in (0, 1):
                w = (f[:, 0] if dr else 1 - f[:, 0]) * (f[:, 1] if dg else 1 - f[:, 1]) * (f[:, 2] if db else 1 - f[:, 2])
                out += w[:, None] * LUT[i0[:, 0] + dr, i0[:, 1] + dg, i0[:, 2] + db]
    return out


def srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# ---------------------------------------------------------------- 3. vertex-colour bake
S.render.bake.target = 'VERTEX_COLORS'
S.render.bake.use_pass_direct = True
S.render.bake.use_pass_indirect = True
S.render.bake.use_pass_diffuse = True
S.render.bake.use_pass_glossy = False
S.render.bake.use_pass_transmission = True
S.render.bake.use_pass_emit = True
S.cycles.samples = max(32, SAMPLES)
bpy.ops.object.select_all(action='DESELECT')
for o in props3d:
    o.data = o.data.copy()  # (shared meshes get their own colours)
    ca = o.data.color_attributes.new('bake', 'FLOAT_COLOR', 'CORNER')
    o.data.color_attributes.active_color = ca
    o.select_set(True)
bpy.context.view_layer.objects.active = props3d[0]
bpy.ops.object.bake(type='COMBINED')
for o in props3d:
    ca = o.data.color_attributes['bake']
    n = len(ca.data)
    a = np.zeros(n * 4, dtype=np.float32)
    ca.data.foreach_get('color', a)
    a = a.reshape(n, 4).astype(np.float64)
    disp = to_display(a[:, :3])
    a[:, :3] = srgb_to_linear(np.clip(disp, 0, 1))
    a[:, 3] = 1
    ca.data.foreach_set('color', a.astype(np.float32).ravel())


# ---------------------------------------------------------------- 4. export meshes
def export(objs, path, colours):
    bpy.ops.object.select_all(action='DESELECT')
    dup = []
    for o in objs:
        if o.type != 'MESH':
            continue
        c = o.copy()
        c.data = o.data.copy()
        c.parent = None
        c.matrix_world = o.matrix_world.copy()
        S.collection.objects.link(c)
        c.data.materials.clear()
        dup.append(c)
    for c in dup:
        c.select_set(True)
    bpy.context.view_layer.objects.active = dup[0]
    bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if not colours:
        for a in list(j.data.color_attributes):
            j.data.color_attributes.remove(a)
    for uv in list(j.data.uv_layers):
        j.data.uv_layers.remove(uv)
    bpy.ops.object.select_all(action='DESELECT')
    j.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_materials='NONE',
                              export_vertex_color='ACTIVE' if colours else 'NONE', export_normals=True,
                              export_texcoords=False, export_apply=True, export_yup=True)
    print('exported', path, len(j.data.polygons), 'faces')
    bpy.data.objects.remove(j, do_unlink=True)


export(props3d, os.path.join(OUT, 'props.glb'), True)
export(ground, os.path.join(OUT, 'ground.glb'), False)

# ---------------------------------------------------------------- 5. layout
# Astra's Tripo meshes are normalised like the game's (base on the ground, centred) but with
# the model's width along local Y; the game's copies have height 1 and their width along X.
# local Blender (bx, by, bz) = h * (gz, gx, gy) for game-normalised (gx, gy, gz).
place = {}
for o in tripo:
    me = o.data
    zs = [v.co.z for v in me.vertices]
    h = max(zs) - min(zs)
    P = Matrix(((0, 0, h, 0), (h, 0, 0, 0), (0, h, 0, 0), (0, 0, 0, 1)))
    m = B2G @ o.matrix_world @ P
    place.setdefault(TRIPO[key(o)], []).append([round(v, 5) for col in m.transposed() for v in col])  # column-major
key_light = next(o for o in bpy.data.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
sun_dir_b = (key_light.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()  # light travels this way
sun_to = B2G.to_3x3() @ (-sun_dir_b)  # game: direction from the ground to the sun
layout = {
    'source': os.path.basename(SRC),
    'inner': {'x0': INNER[0], 'x1': INNER[2], 'z0': -INNER[3], 'z1': -INNER[1]},
    'outer': {'x0': OUTER[0], 'x1': OUTER[2], 'z0': -OUTER[3], 'z1': -OUTER[1]},
    'sun': {'dir': [round(v, 4) for v in sun_to], 'color': [round(c, 4) for c in key_light.data.color]},
    'world': [round(c, 4) for c in S.world.node_tree.nodes['Background'].inputs[0].default_value[:3]],
    'tripo': place,
    'fountains': fountains,
}
with open(os.path.join(OUT, 'layout.json'), 'w') as f:
    json.dump(layout, f, indent=1)
print('done')
