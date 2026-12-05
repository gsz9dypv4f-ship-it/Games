"""Look-target posters: a finished-looking battle in each arena, from the game's real battle camera.

  python poster.py <arena> [--scale 0.5] [--samples 96]

The camera is the game's own camera (iPhone portrait 390 x 664: vertical FOV 22, tilted 50 degrees),
read from a running battle. The troops, towers, bridge, trees, rocks, lamps and banners are the
Tripo models exactly as they are. The ground, river, banks, castle and terrain are modelled here,
and there is one effect mid-explosion. Rendered with Cycles.

Blender coordinates: sim (x, y) -> (x - 14.5, y - 26, 0); red's end is +Y.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import field  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, 'models')
W, H = 29.0, 52.0
SUN = Vector((-9, -14, 26)).normalized()

# ------------------------------------------------------------------ helpers

sock = field.sock


def hexc(h, a=1.0):
    return field.lin(field.hexcol(h, a))


def mat(name, color, rough=0.6, metal=0.0, emit=None, emit_k=0.0, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hexc(color) if isinstance(color, str) else color
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Specular IOR Level'].default_value = spec
    if emit:
        b.inputs['Emission Color'].default_value = hexc(emit)
        b.inputs['Emission Strength'].default_value = emit_k
    return m


def obj_from_bm(name, bm, material, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(material)
    bpy.context.scene.collection.objects.link(o)
    return o


def b(x, y):
    """sim -> Blender ground position"""
    return (x - W / 2, y - H / 2)


def add(op, **kw):
    """run a primitive_*_add operator and return the object it made (active_object is not reliable
    when Blender runs without a window)"""
    before = set(bpy.data.objects)
    getattr(bpy.ops.mesh, op)(**kw)
    new = [o for o in bpy.data.objects if o not in before]
    return new[0]


_glb_cache = {}


def place_glb(name, loc, height, yaw=0.0, tint=None):
    """Import a Tripo model (1 tall in its own units) and stand it at `loc`, `height` tall.
    A second copy is a linked duplicate (shares the mesh)."""
    if name not in _glb_cache:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + '.glb'))
        new = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in new if o.type == 'MESH']
        # bake each mesh's world transform, then drop the importer's empties
        for o in meshes:
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
        pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
        mn = Vector([min(p[i] for p in pts) for i in range(3)])
        mx = Vector([max(p[i] for p in pts) for i in range(3)])
        for o in [o for o in new if o.type != 'MESH']:
            bpy.data.objects.remove(o)
        for o in meshes:
            o.hide_render = True
            o.hide_viewport = True
        _glb_cache[name] = (meshes, mn, mx)
    meshes, mn, mx = _glb_cache[name]
    s = height / (mx.z - mn.z)
    base = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
    out = []
    for src in meshes:
        o = src.copy()
        o.hide_render = False
        o.hide_viewport = False
        bpy.context.scene.collection.objects.link(o)
        m = (Matrix.Translation(Vector(loc)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(s, 4)
             @ Matrix.Translation(-base) @ src.matrix_world)
        o.matrix_world = m
        if tint:
            o.data = src.data.copy()
            for i, mt in enumerate(o.data.materials):
                o.data.materials[i] = tinted(mt, tint)
            if 'tower' in name:   # troops: no line pass (their dense scan meshes turn it into black scribble)
                outline(o)
        out.append(o)
    return out


_tint_cache = {}
RIM_K = 1.4
TROOP_GAMMA = 0.88


def tinted(m, team):
    """The game's scan look (render/scans.ts): light-grey armour takes the team colour (62%),
    glowing cyan parts glow in team colour, colours a little more saturated."""
    key = (m.name, team)
    if key in _tint_cache:
        return _tint_cache[key]
    t = m.copy()
    nt = t.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    link = next((l for l in nt.links if l.to_socket == bsdf.inputs['Base Color']), None)
    if not link:
        _tint_cache[key] = t
        return t
    src = link.from_socket
    N = nt.nodes.new
    def math_(op, a, b=None, clamp=False):
        n = N('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    def sstep(e0, e1, v):
        n = N('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'
        n.inputs['From Min'].default_value = e0; n.inputs['From Max'].default_value = e1
        nt.links.new(v, n.inputs['Value']); return n.outputs[0]
    sep = N('ShaderNodeSeparateColor'); nt.links.new(src, sep.inputs['Color'])
    r, g, b_ = sep.outputs[0], sep.outputs[1], sep.outputs[2]
    mx = math_('MAXIMUM', r, math_('MAXIMUM', g, b_)); mn = math_('MINIMUM', r, math_('MINIMUM', g, b_))
    sat = math_('SUBTRACT', mx, mn)
    lum = math_('ADD', math_('ADD', math_('MULTIPLY', r, 0.3), math_('MULTIPLY', g, 0.59)), math_('MULTIPLY', b_, 0.11))
    grey = math_('MULTIPLY', sstep(0.2, 0.07, sat), sstep(0.4, 0.62, lum))
    cyan = math_('MULTIPLY', math_('MULTIPLY', sstep(0.08, 0.22, math_('SUBTRACT', b_, r)), sstep(0.04, 0.16, math_('SUBTRACT', g, r))), sstep(0.42, 0.68, mx))
    tc = (0.2, 0.5, 1.0) if team == 'blue' else (1.0, 0.16, 0.16)
    tcol = N('ShaderNodeRGB'); tcol.outputs[0].default_value = (*tc, 1)
    # teamCol * (lum*1.1 + 0.08)
    k = math_('ADD', math_('MULTIPLY', lum, 1.1), 0.08)
    shaded = N('ShaderNodeMix'); shaded.data_type = 'RGBA'; shaded.blend_type = 'MULTIPLY'; sock(shaded.inputs, 'Factor').default_value = 1
    nt.links.new(tcol.outputs[0], sock(shaded.inputs, 'A')); nt.links.new(k, sock(shaded.inputs, 'B'))
    m1 = N('ShaderNodeMix'); m1.data_type = 'RGBA'
    nt.links.new(math_('MULTIPLY', grey, 0.62), sock(m1.inputs, 'Factor')); nt.links.new(src, sock(m1.inputs, 'A')); nt.links.new(sock(shaded.outputs, 'Result'), sock(m1.inputs, 'B'))
    m2 = N('ShaderNodeMix'); m2.data_type = 'RGBA'
    nt.links.new(math_('MULTIPLY', cyan, 0.85), sock(m2.inputs, 'Factor')); nt.links.new(sock(m1.outputs, 'Result'), sock(m2.inputs, 'A')); sock(m2.inputs, 'B').default_value = (*[c * 1.15 for c in tc], 1)
    hs = N('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = 1.2
    nt.links.new(sock(m2.outputs, 'Result'), hs.inputs['Color'])
    # the game lights troops with a strong sky fill (hemi 1.65) on top of the sun; a still render
    # needs the albedo lifted to read the same: gamma lift + a touch brighter, same hues
    gm = N('ShaderNodeGamma'); gm.inputs['Gamma'].default_value = TROOP_GAMMA
    nt.links.new(hs.outputs['Color'], gm.inputs['Color'])
    hs2 = N('ShaderNodeHueSaturation'); hs2.inputs['Saturation'].default_value = 1.15; hs2.inputs['Value'].default_value = 1.12
    nt.links.new(gm.outputs['Color'], hs2.inputs['Color'])
    nt.links.new(hs2.outputs['Color'], bsdf.inputs['Base Color'])
    # as in the game (render/scans.ts): no metal at all, roughness 0.62 (the scans' metal maps made them black)
    for nm in ('Metallic', 'Roughness', 'Specular IOR Level'):
        for l in [l for l in nt.links if l.to_socket == bsdf.inputs[nm]]:
            nt.links.remove(l)
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 0.62
    bsdf.inputs['Specular IOR Level'].default_value = 0.5
    # glowing parts + the game's team-colour rim light (edge^2.6, crisp cartoon edge)
    lw = N('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
    edge = math_('SUBTRACT', 1.0, math_('ABSOLUTE', math_('SUBTRACT', 1.0, lw.outputs['Facing'])))
    edge = lw.outputs['Facing']
    rim = math_('ADD', math_('MULTIPLY', math_('POWER', edge, 2.6), RIM_K), math_('MULTIPLY', sstep(0.62, 0.8, edge), RIM_K * 0.4))
    rimc = (0.45, 0.75, 1.0) if team == 'blue' else (1.0, 0.45, 0.4)
    bsdf.inputs['Emission Color'].default_value = (*rimc, 1)
    nt.links.new(math_('ADD', math_('MULTIPLY', cyan, 2.5), rim), bsdf.inputs['Emission Strength'])
    _tint_cache[key] = t
    return t


def outlined():
    """the collection whose objects get the cartoon outline (Freestyle, see render_setup)"""
    c = bpy.data.collections.get('outlined')
    if not c:
        c = bpy.data.collections.new('outlined')
        bpy.context.scene.collection.children.link(c)
    return c


def outline(o, width=None):
    outlined().objects.link(o)


def foot_height(glb, radius, bonus=1.0):
    """The game's scan size: footprint = max(0.62, 2 r 1.3) x 1.5, height = footprint / model footprint."""
    meshes, mn, mx = _glb_cache.get(glb) or (place_glb(glb, (0, 0, -500), 1.0) and _glb_cache[glb])
    fp = math.sqrt((mx.x - mn.x) * (mx.y - mn.y)) / (mx.z - mn.z)
    return max(0.62, 2 * radius * 1.3) * 1.5 * bonus / fp


# ------------------------------------------------------------------ the pieces

def ground_ring(x, y, r, team, z=0.03):
    """the soft team-colour ring under a unit"""
    col = '#3a8dff' if team == 0 else '#ff4a5a'
    o = add('primitive_torus_add', major_radius=r, minor_radius=r * 0.09, location=(*b(x, y), z))
    o.scale.z = 0.25
    o.data.materials.append(mat(f'ring{team}', col, rough=0.4, emit=col, emit_k=1.2))
    return o


def contact_shadow(x, y, r):
    o = add('primitive_circle_add', vertices=24, radius=r, fill_type='TRIFAN', location=(*b(x, y), 0.02))
    m = bpy.data.materials.get('cshadow') or mat('cshadow', '#203018', rough=1)
    m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    o.data.materials.append(m)
    o.visible_shadow = False
    return o


def river(T):
    """water between the halves (y -1..1), stone banks, a darker bed, foam along the walls"""
    # bed
    bed = add('primitive_plane_add', size=1, location=(0, 0, -0.85)); bed.scale = (140, 2.4, 1)
    bed.data.materials.append(mat('bed', T['bed'], rough=0.9))
    bed.hide_render = True
    # water: clear-ish, with ripples
    wat = add('primitive_plane_add', size=1, location=(0, 0, -0.32)); wat.scale = (140, 2.2, 1)
    m = bpy.data.materials.new('water'); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = hexc(T['water'])
    bs.inputs['Roughness'].default_value = 0.06
    bs.inputs['Transmission Weight'].default_value = 0.0
    bs.inputs['IOR'].default_value = 1.33
    if T.get('water_glow'):
        bs.inputs['Emission Color'].default_value = hexc(T['water_glow']); bs.inputs['Emission Strength'].default_value = T.get('water_glow_k', 0.6)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.6, 3.0, 1)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 2.2; nz.inputs['Detail'].default_value = 4
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.35
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    wat.data.materials.append(m)
    # stone walls along both banks (inside the field width; the terrain does the rest)
    stone = mat('bankstone', T['bank'], rough=0.8)
    rnd = random.Random(5)
    bm = bmesh.new()
    for side in (-1, 1):
        x = -W / 2 - 0.3
        while x < W / 2 + 0.3:
            w = 0.7 + rnd.random() * 0.5
            for row, (zc, hh) in enumerate(((-0.55, 0.42), (-0.12, 0.46))):
                off = 0.35 if row else 0.0
                r = bmesh.ops.create_cube(bm, size=1)
                vs = r['verts']
                bmesh.ops.scale(bm, vec=(w - 0.06, 0.5, hh - 0.04), verts=vs)
                bmesh.ops.translate(bm, vec=(x + w / 2 + off, side * 1.12, zc + (rnd.random() - 0.5) * 0.03), verts=vs)
            x += w
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.06, segments=2, affect='EDGES')
    obj_from_bm('banks', bm, stone)
    # foam: little white blobs along the walls
    foam = mat('foam', '#ffffff', rough=0.3, emit='#ffffff', emit_k=0.15)
    bm = bmesh.new()
    for i in range(160):
        side = -1 if i % 2 else 1
        x = rnd.uniform(-W / 2 - 4, W / 2 + 4)
        r = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.08 + rnd.random() * 0.1)
        bmesh.ops.scale(bm, vec=(2.2, 1, 0.3), verts=r['verts'])
        bmesh.ops.translate(bm, vec=(x, side * (0.82 - rnd.random() * 0.12), -0.31), verts=r['verts'])
    obj_from_bm('foam', bm, foam, smooth=True)


def bridges(T):
    """the Tripo bridge at the game's size: spanning the river onto both banks, kept low and flat"""
    span, width = 2 + 1.8, 2.0 + 0.55
    place_glb('bridge', (0, 0, -500), 1.0)
    meshes, mn, mx = _glb_cache['bridge']
    sx, sy = width / (mx.x - mn.x), span / (mx.y - mn.y)
    sz = min(sx, sy) * 0.55
    base = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
    for bx in (5.8, 23.2):
        for src in meshes:
            o = src.copy(); o.hide_render = False; o.hide_viewport = False
            bpy.context.scene.collection.objects.link(o)
            o.matrix_world = (Matrix.Translation((bx - W / 2, 0, -0.18)) @ Matrix.Diagonal((sx, sy, sz, 1))
                              @ Matrix.Translation(-base) @ src.matrix_world)


def towers():
    spots = [(0, 'main', 14.5, 4.75), (0, 'side', 5.8, 10.2), (0, 'side', 23.2, 10.2),
             (1, 'main', 14.5, 47.25), (1, 'side', 5.8, 41.8), (1, 'side', 23.2, 41.8)]
    for team, kind, x, y in spots:
        h = 6.0 if kind == 'main' else 4.0
        place_glb('main-tower' if kind == 'main' else 'side-tower', (*b(x, y), 0), h,
                  yaw=0.0 if team == 0 else math.pi, tint='red' if team else 'blue')
        ground_ring(x, y, 1.6 * 1.25 if kind == 'main' else 1.2 * 1.3, team, z=0.025)


def troops(cast):
    """cast: (glb, sim radius, team, x, y, hover, yaw offset, bonus)"""
    for glb, r, team, x, y, hover, dyaw, bonus in cast:
        h = foot_height(glb, r, bonus)
        yaw = (math.pi if team == 0 else 0.0) + dyaw   # blue walks away from the camera, red toward it
        place_glb(glb, (*b(x, y), hover), h, yaw=yaw, tint='red' if team else 'blue')
        ground_ring(x, y, max(0.62, 2 * r * 1.3) * 1.25 * 0.5, team)


def explosion(x, y, z=1.2, scale=1.0):
    """an effect mid-explosion: white-hot core, fire, rolling smoke, sparks, debris, a ground shock ring"""
    cx, cy = b(x, y)
    rnd = random.Random(11)
    core = mat('fx_core', '#fff4c0', emit='#fff1b0', emit_k=40)
    fire = mat('fx_fire', '#ff8a1a', rough=0.5, emit='#ff7a10', emit_k=14)
    fire2 = mat('fx_fire2', '#ffc23a', rough=0.5, emit='#ffb21a', emit_k=20)
    smoke = mat('fx_smoke', '#5a5560', rough=0.95)
    smoke_l = mat('fx_smoke_l', '#9a948e', rough=0.95)
    spark = mat('fx_spark', '#ffe080', emit='#ffd060', emit_k=60)
    s = scale
    def ball(loc, r, m, squash=1.0):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r)
        for v in bm.verts:  # lumpy
            n = v.co.normalized()
            v.co += n * r * 0.12 * math.sin(v.co.x * 9 + v.co.y * 7) * math.cos(v.co.z * 8)
        bmesh.ops.scale(bm, vec=(1, 1, squash), verts=bm.verts)
        bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
        return obj_from_bm('fx', bm, m, smooth=True)
    ball((cx, cy, z), 0.55 * s, core)
    for i in range(9):
        a = i / 9 * math.tau + rnd.random() * 0.4
        d = (0.55 + rnd.random() * 0.35) * s
        ball((cx + math.cos(a) * d, cy + math.sin(a) * d, z + (rnd.random() - 0.3) * 0.6 * s), (0.45 + rnd.random() * 0.25) * s, fire if i % 2 else fire2)
    for i in range(11):   # smoke rolling up and out, behind and above the fire
        a = i / 11 * math.tau + rnd.random() * 0.5
        d = (1.0 + rnd.random() * 0.5) * s
        ball((cx + math.cos(a) * d, cy + math.sin(a) * d + 0.3, z + 0.6 * s + rnd.random() * 1.0 * s), (0.5 + rnd.random() * 0.35) * s,
             smoke if rnd.random() < 0.5 else smoke_l)
    bm = bmesh.new()   # sparks: thin streaks flying out
    for i in range(36):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.2, 1))).normalized()
        start = Vector((cx, cy, z)) + d * (1.0 + rnd.random() * 1.4) * s
        rr = bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(0.035, 0.035, 0.35 + rnd.random() * 0.4), verts=rr['verts'])
        rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation(start) @ rot, verts=rr['verts'])
    obj_from_bm('sparks', bm, spark)
    bm = bmesh.new()   # debris chunks
    for i in range(14):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.1, 1))).normalized()
        p = Vector((cx, cy, z)) + d * (1.5 + rnd.random() * 1.2) * s
        rr = bmesh.ops.create_cube(bm, size=0.14 + rnd.random() * 0.12)
        bmesh.ops.rotate(bm, verts=rr['verts'], cent=(0, 0, 0), matrix=Matrix.Rotation(rnd.random() * 3, 3, Vector((rnd.random(), rnd.random(), 1)).normalized()))
        bmesh.ops.translate(bm, vec=p, verts=rr['verts'])
    obj_from_bm('debris', bm, mat('fx_debris', '#4a3a30', rough=0.9))
    # shock ring on the ground and a scorch mark
    o = add('primitive_torus_add', major_radius=2.3 * s, minor_radius=0.08 * s, location=(cx, cy, 0.08)); o.scale.z = 0.4; o.data.materials.append(mat('fx_ring', '#ffd27a', emit='#ffb040', emit_k=10))
    _o = add('primitive_circle_add', vertices=32, radius=1.5 * s, fill_type='TRIFAN', location=(cx, cy, 0.03))
    _o.data.materials.append(mat('fx_scorch', '#2a2420', rough=1))
    # the light it throws on everything around
    L = bpy.data.lights.new('fx_light', 'POINT'); L.energy = 2600 * s; L.color = (1.0, 0.62, 0.25); L.shadow_soft_size = 0.6
    lo = bpy.data.objects.new('fx_light', L); lo.location = (cx, cy, z + 0.2); bpy.context.scene.collection.objects.link(lo)


# ------------------------------------------------------------------ surroundings (Sunny Park)

def terrain(T, rnd):
    """ground outside the field: lawn that rolls up into low hills, with the river channel cut through"""
    bm = bmesh.new()
    xs = [x * 1.0 for x in range(-70, 71)]
    ys = [y * 1.0 for y in range(-90, 91)]
    def hgt(x, y):
        dx = max(0.0, abs(x) - (W / 2 + 0.6)); dy = max(0.0, abs(y) - (H / 2 + 0.6))
        d = math.hypot(dx, dy)
        h = 0.0 if d < 1.0 else (d - 1.0) ** 1.4 * 0.11
        h += (math.sin(x * 0.21) * math.cos(y * 0.17) + math.sin(x * 0.07 + y * 0.11)) * min(1.0, d / 8) * 1.3
        if abs(y) < 1.25:   # the river channel, through the arena and on out of it
            h = min(h, -0.9)
        return h - 0.02
    grid = {}
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            grid[i, j] = bm.verts.new((x, y, hgt(x, y)))
    col = bm.loops.layers.color.new('Col')
    g0, g1, dirt = hexc(T['meadow'][0]), hexc(T['meadow'][1]), hexc(T['bank'])
    for j in range(len(ys) - 1):
        for i in range(len(xs) - 1):
            cx, cy = xs[i] + 0.5, ys[j] + 0.5
            if abs(cx) < W / 2 and abs(cy) < H / 2 and abs(cy) > 1.25:
                continue  # the field covers it
            f = bm.faces.new((grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]))
            low = f.calc_center_median().z < -0.4
            t = 0.5 + 0.5 * math.sin(cx * 0.3 + math.cos(cy * 0.23) * 2)
            c = dirt if low else [g0[k] * (1 - t) + g1[k] * t for k in range(4)]
            for l in f.loops:
                l[col] = c
    m = bpy.data.materials.new('terrain'); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = 0.95
    at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'Col'
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.4
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 0.85; mr.inputs['To Max'].default_value = 1.12
    nt.links.new(nz.outputs['Fac'], mr.inputs['Value'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; sock(mx.inputs, 'Factor').default_value = 1
    nt.links.new(at.outputs['Color'], sock(mx.inputs, 'A')); nt.links.new(sock(mr.outputs, 'Result'), sock(mx.inputs, 'B'))
    nt.links.new(sock(mx.outputs, 'Result'), bs.inputs['Base Color'])
    o = obj_from_bm('terrain', bm, m, smooth=True)
    return hgt


def castle_wall(T, rnd, y0):
    """a crenellated stone wall across the far end with two round towers and a gate"""
    stone = mat('wallstone', T['wall'], rough=0.85)
    stone2 = mat('wallstone2', T['wall2'], rough=0.85)
    roof = mat('roof', T['roof'], rough=0.55)
    bm = bmesh.new(); bm2 = bmesh.new()
    x = -24.0
    while x < 24:
        for row in range(5):
            w = 0.9 + rnd.random() * 0.5
            r = bmesh.ops.create_cube(bm if (row + int(x * 3)) % 3 else bm2, size=1)
            vv = r['verts']
            bmesh.ops.scale(bm if (row + int(x * 3)) % 3 else bm2, vec=(w - 0.05, 1.4, 0.58), verts=vv)
            bmesh.ops.translate(bm if (row + int(x * 3)) % 3 else bm2, vec=(x + w / 2 + (0.4 if row % 2 else 0), y0, 0.3 + row * 0.62), verts=vv)
        x += 1.2
    for i in range(-20, 21, 2):
        r = bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(1.0, 1.5, 0.8), verts=r['verts'])
        bmesh.ops.translate(bm, vec=(i * 1.2, y0, 3.5), verts=r['verts'])
    for b_ in (bm, bm2):
        bmesh.ops.bevel(b_, geom=list(b_.edges), offset=0.05, segments=2, affect='EDGES')
    obj_from_bm('wall', bm, stone); obj_from_bm('wall2', bm2, stone2)
    for tx in (-19.5, 19.5):
        _o = add('primitive_cylinder_add', vertices=28, radius=2.3, depth=6.5, location=(tx, y0 + 0.4, 3.25))
        _o.data.materials.append(stone)
        _o = add('primitive_cone_add', vertices=28, radius1=2.8, radius2=0.0, depth=3.6, location=(tx, y0 + 0.4, 8.3))
        _o.data.materials.append(roof)
        bpy.ops.object.shade_smooth()
    # gate: dark arch and two red-and-gold banners on the wall
    g = add('primitive_cube_add', size=1, location=(0, y0 - 0.72, 1.3))
    g.scale = (3.0, 0.1, 2.6); g.data.materials.append(mat('gate', '#3a2a20', rough=0.9))
    for bxp in (-7, 7, -13, 13):
        p = add('primitive_plane_add', size=1, location=(bxp, y0 - 0.75, 2.2), rotation=(math.pi / 2, 0, 0))
        p.scale = (1.0, 2.4, 1); p.data.materials.append(mat('wbanner', '#d8303a', rough=0.7))


def curb(T, rnd):
    """chunky bevelled stone blocks all round the field (open where the river runs through)"""
    st = [mat('curb0', T['curb'][0], rough=0.8), mat('curb1', T['curb'][1], rough=0.8)]
    bms = [bmesh.new(), bmesh.new()]
    def block(cx, cy, sx, sy, h):
        k = rnd.randrange(2); bm = bms[k]
        r = bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(sx, sy, h), verts=r['verts'])
        bmesh.ops.translate(bm, vec=(cx, cy, h / 2 - 0.05), verts=r['verts'])
    t = 0.75
    for side in (-1, 1):
        for y0, y1 in ((-H / 2 - t, -1.15), (1.15, H / 2 + t)):
            y = y0
            while y < y1 - 0.2:
                l = min(1.1 + rnd.random() * 0.5, y1 - y)
                block(side * (W / 2 + t / 2), y + l / 2, t - 0.05, l - 0.06, 0.42 + rnd.random() * 0.06)
                y += l
    for side in (-1, 1):
        x = -W / 2
        while x < W / 2 - 0.2:
            l = min(1.1 + rnd.random() * 0.5, W / 2 - x)
            block(x + l / 2, side * (H / 2 + t / 2), l - 0.06, t - 0.05, 0.42 + rnd.random() * 0.06)
            x += l
    for k, bm in enumerate(bms):
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.08, segments=3, affect='EDGES')
        obj_from_bm(f'curb{k}', bm, st[k])


def hedges(T, rnd):
    """a dense, darker hedge of round bushes just outside the curb: frames the bright field"""
    cols = [mat(f'hedge{i}', c, rough=0.85 if not T.get('hedge_glow') else 0.3, emit=(c if T.get('hedge_glow') else None), emit_k=T.get('hedge_glow', 0)) for i, c in enumerate(T['hedge'])]
    bms = [bmesh.new() for _ in cols]
    flower = mat('hflower', '#ffffff', rough=0.6); bmf = bmesh.new()
    fl_cols = T.get('flowers', [])
    shape = T.get('border', 'bush')
    def bush(x, y, r):
        k = rnd.randrange(len(bms)); bm = bms[k]
        if shape == 'crystal':   # clusters of tall glowing crystals
            for i in range(3):
                h = r * (1.6 + rnd.random() * 1.8)
                res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r * 0.32, radius2=0.0, depth=h)
                tilt = Matrix.Rotation((rnd.random() - 0.5) * 0.7, 4, 'X') @ Matrix.Rotation((rnd.random() - 0.5) * 0.7, 4, 'Y')
                bmesh.ops.transform(bm, matrix=Matrix.Translation((x + (rnd.random() - 0.5) * r, y + (rnd.random() - 0.5) * r, h * 0.42)) @ tilt, verts=res['verts'])
            return
        if shape == 'crate':     # stacked crates, barrels and tyres
            for i in range(2):
                s_ = r * (1.1 + rnd.random() * 0.5)
                res = bmesh.ops.create_cube(bm, size=s_)
                m_ = Matrix.Translation((x + (rnd.random() - 0.5) * r, y + (rnd.random() - 0.5) * r, s_ / 2 + i * s_ * 0.9)) @ Matrix.Rotation(rnd.random() * 0.8, 4, 'Z')
                bmesh.ops.transform(bm, matrix=m_, verts=res['verts'])
                if rnd.random() < 0.5:
                    break
            return
        if shape == 'block':     # low glowing barrier blocks (rooftop parapet)
            res = bmesh.ops.create_cube(bm, size=1)
            bmesh.ops.scale(bm, vec=(r * 1.5, r * 1.5, r * 1.4), verts=res['verts'])
            bmesh.ops.translate(bm, vec=(x, y, r * 0.7), verts=res['verts'])
            return
        for i in range(3):
            rr = r * (0.75 + rnd.random() * 0.35)
            res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rr)
            bmesh.ops.scale(bm, vec=(1, 1, 0.8), verts=res['verts'])
            bmesh.ops.translate(bm, vec=(x + (rnd.random() - 0.5) * r, y + (rnd.random() - 0.5) * r, rr * 0.55), verts=res['verts'])
        if fl_cols and rnd.random() < 0.45:
            for _ in range(5):
                a = rnd.random() * math.tau
                res = bmesh.ops.create_icosphere(bmf, subdivisions=1, radius=0.09)
                bmesh.ops.translate(bmf, vec=(x + math.cos(a) * r * 0.7, y + math.sin(a) * r * 0.7, r * 1.0), verts=res['verts'])
    d = W / 2 + 1.35
    for side in (-1, 1):
        y = -H / 2 - 1
        while y < H / 2 + 1:
            if abs(y) > 2.2:
                bush(side * (d + rnd.random() * 0.3), y, 0.55 + rnd.random() * 0.25)
            y += 0.7 + rnd.random() * 0.3
    for side in (-1, 1):
        x = -W / 2 - 1
        while x < W / 2 + 1:
            bush(x, side * (H / 2 + 1.35 + rnd.random() * 0.3), 0.55 + rnd.random() * 0.25)
            x += 0.7 + rnd.random() * 0.3
    for k, bm in enumerate(bms):
        if shape in ('crate', 'block'):
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.07, segments=2, affect='EDGES')
        obj_from_bm(f'hedge{k}', bm, cols[k], smooth=shape == 'bush')
    if fl_cols:
        obj_from_bm('hflowers', bmf, flower, smooth=True)


def scatter_props(T, rnd, hgt):
    """Tripo trees, rocks, lamp posts and team banners around the field, never on it"""
    def clear(x, y, pad):
        return abs(x) > W / 2 + pad or abs(y) > H / 2 + pad
    placed = []
    for name, n, pad, spread, hmin, hmax in T.get('scatter', (('tree', 110, 3.4, 26, 3.2, 5.0), ('rock-cluster', 30, 3.0, 22, 0.8, 1.6))):
        k = 0
        while k < n:
            x, y = rnd.uniform(-W / 2 - spread, W / 2 + spread), rnd.uniform(-H / 2 - spread, H / 2 + spread)
            if not clear(x, y, pad) or abs(y) < 2.6 or any((x - a) ** 2 + (y - c) ** 2 < 5 for a, c in placed):
                continue
            if y > H / 2 + 5.5 and y < H / 2 + 8.5:
                continue  # leave the wall clear
            placed.append((x, y))
            if name in PROC:
                PROC[name](T, rnd, x, y, hgt(x, y) - 0.05, rnd.uniform(hmin, hmax))
            else:
                place_glb(name, (x, y, hgt(x, y) - 0.05), rnd.uniform(hmin, hmax), yaw=rnd.random() * math.tau)
            k += 1
    for i in range(10):   # lamp posts along both long sides
        side = -1 if i % 2 else 1
        if True: continue
        y = -H / 2 + 4 + (i // 2 + 0.5) / 5 * (H - 8)
        if abs(y) < 3:
            continue
        place_glb('lamp-post', (side * (W / 2 + 2.3), y, 0), 2.6, yaw=(-math.pi / 2 if side > 0 else math.pi / 2))
    for team in (0, 1):    # team banners on each half
        for i in range(6):
            side = -1 if i % 2 else 1
            if True: continue
            t = (i // 2 + 0.5) / 3
            y = (-1 if team == 0 else 1) * (H / 2 - 1.5 - t * (H / 2 - 5))
            place_glb('team-banner', (side * (W / 2 + 1.55), y, 0), 2.2, yaw=(-math.pi / 2 if side > 0 else math.pi / 2))



# ------------------------------------------------------------------ themed surroundings (procedural)

_mc = {}
def cmat(name, color, **kw):
    if name not in _mc:
        _mc[name] = mat(name, color, **kw)
    return _mc[name]


def _box(bm, c, sz, rz=0.0, rx=0.0):
    r = bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Diagonal((*sz, 1)), verts=r['verts'])


def _emit(name, parts, m, bevel=0.0, smooth=False):
    bm = bmesh.new()
    for f in parts:
        f(bm)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES')
    return obj_from_bm(name, bm, m, smooth=smooth)


def p_building(T, rnd, x, y, z, h):
    """rooftop city block: a dark tower with glowing window strips and a neon sign on top"""
    w, d = rnd.uniform(2.2, 4.0), rnd.uniform(2.2, 4.0); hh = h * rnd.uniform(1.6, 2.6); rz = rnd.choice((0, 0.12, -0.1))
    _emit('bld', [lambda bm: _box(bm, (x, y, z + hh / 2 - 1), (w, d, hh), rz)], cmat('bld' + str(rnd.randrange(2)), rnd.choice(T['bld']), rough=0.7), bevel=0.08)
    glow = rnd.choice(T['glows'])
    def strips(bm):
        k = z - 0.4
        while k < z + hh - 1.6:
            _box(bm, (x - math.sin(rz) * (d / 2 + 0.03), y - math.cos(rz) * (d / 2 + 0.03), k), (w * 0.8, 0.06, 0.16), rz)
            k += rnd.uniform(0.7, 1.2)
    _emit('win', [strips], cmat('win' + glow, glow, rough=0.3, emit=glow, emit_k=4.0))
    if rnd.random() < 0.6:
        g2 = rnd.choice(T['glows'])
        _emit('sign', [lambda bm: _box(bm, (x, y, z + hh - 0.4), (w * 0.7, 0.2, 0.7), rz)], cmat('sign' + g2, g2, rough=0.3, emit=g2, emit_k=6.0), bevel=0.06)


def p_scrap(T, rnd, x, y, z, h):
    """a heap of rusty plates, crates and a tyre"""
    def heap(bm):
        for i in range(rnd.randint(5, 9)):
            a = rnd.random() * math.tau; rr = rnd.random() * h * 0.5
            s_ = rnd.uniform(0.5, 1.3) * h * 0.45
            _box(bm, (x + math.cos(a) * rr, y + math.sin(a) * rr, z + s_ * 0.3 + rnd.random() * h * 0.3),
                 (s_ * rnd.uniform(0.8, 2.0), s_ * rnd.uniform(0.6, 1.4), s_ * rnd.uniform(0.15, 0.9)), rnd.random() * 3, (rnd.random() - 0.5) * 0.8)
    _emit('scrap', [heap], cmat('scrap' + str(rnd.randrange(3)), rnd.choice(T['scrapcol']), rough=0.75, metal=0.3), bevel=0.05)
    if rnd.random() < 0.6:
        t = add('primitive_torus_add', major_radius=h * 0.28, minor_radius=h * 0.11, location=(x + h * 0.6, y - h * 0.3, z + h * 0.11))
        t.data.materials.append(cmat('tyre', '#26221f', rough=0.9)); bpy.ops.object.shade_smooth()


def p_crystal(T, rnd, x, y, z, h):
    """alien crystal spires, or a glowing mushroom"""
    g = rnd.choice(T['glows'])
    if rnd.random() < 0.6:
        def spires(bm):
            for i in range(rnd.randint(3, 6)):
                hh = h * rnd.uniform(0.6, 1.4)
                res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=h * 0.16, radius2=0.0, depth=hh)
                tilt = Matrix.Rotation((rnd.random() - 0.5) * 0.9, 4, 'X') @ Matrix.Rotation((rnd.random() - 0.5) * 0.9, 4, 'Y')
                bmesh.ops.transform(bm, matrix=Matrix.Translation((x + (rnd.random() - 0.5) * h * 0.5, y + (rnd.random() - 0.5) * h * 0.5, z + hh * 0.4)) @ tilt, verts=res['verts'])
        _emit('crys', [spires], cmat('crys' + g, g, rough=0.15, emit=g, emit_k=1.6))
    else:
        st = add('primitive_cylinder_add', vertices=12, radius=h * 0.09, depth=h * 0.9, location=(x, y, z + h * 0.45))
        st.data.materials.append(cmat('stem', T['stem'], rough=0.7))
        cap = add('primitive_uv_sphere_add', segments=24, ring_count=12, radius=h * 0.42, location=(x, y, z + h * 0.92))
        cap.scale = (1, 1, 0.45); cap.data.materials.append(cmat('cap' + g, T['cap'], rough=0.4, emit=g, emit_k=0.5)); bpy.ops.object.shade_smooth()


def p_lab(T, rnd, x, y, z, h):
    """lab kit: a glass tank of glowing liquid on a steel base, or a console with a lit screen"""
    g = rnd.choice(T['glows'])
    steel = cmat('steel', '#9aa4b4', rough=0.35, metal=0.7)
    if rnd.random() < 0.55:
        base = add('primitive_cylinder_add', vertices=24, radius=h * 0.36, depth=h * 0.25, location=(x, y, z + h * 0.12)); base.data.materials.append(steel)
        liq = add('primitive_cylinder_add', vertices=24, radius=h * 0.3, depth=h * 0.8, location=(x, y, z + h * 0.65)); liq.data.materials.append(cmat('liq' + g, g, rough=0.1, emit=g, emit_k=2.5))
        top = add('primitive_cylinder_add', vertices=24, radius=h * 0.36, depth=h * 0.15, location=(x, y, z + h * 1.1)); top.data.materials.append(steel)
        bpy.ops.object.shade_smooth()
    else:
        _emit('console', [lambda bm: _box(bm, (x, y, z + h * 0.35), (h * 1.1, h * 0.6, h * 0.7), 0, 0)], cmat('consolebody', T['bld'][0], rough=0.5, metal=0.3), bevel=0.05)
        _emit('screen', [lambda bm: _box(bm, (x, y - h * 0.18, z + h * 0.62), (h * 0.9, h * 0.05, h * 0.4), 0, -0.6)], cmat('scr' + g, g, rough=0.2, emit=g, emit_k=3.0))


PROC = {'building': p_building, 'scrap': p_scrap, 'crystal': p_crystal, 'labkit': p_lab}

# ------------------------------------------------------------------ light, camera, render

def world_and_sun(T):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('sky'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    sky = nt.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'NISHITA'
        sky.sun_elevation = math.radians(56); sky.sun_rotation = math.radians(212)
        sky.air_density = 1.0; sky.dust_density = 0.6; sky.sun_disc = False
    except Exception:
        pass
    if T.get('sky_col'):
        bg.inputs['Color'].default_value = hexc(T['sky_col'])
    else:
        nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = T.get('sky_k', 0.35)
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = T.get('sun_k', 4.2); sun.angle = math.radians(2.5)
    sun.color = tuple(hexc(T['sun'])[:3])
    so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
    so.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler()
    # a soft shadowless fill from the camera side, so troop faces never go black
    fl = bpy.data.lights.new('fill', 'SUN'); fl.energy = T.get('fill_k', 1.0); fl.angle = math.radians(20)
    fl.color = tuple(hexc(T.get('fill', '#ffffff'))[:3])
    try:
        fl.use_shadow = False
    except Exception:
        pass
    fo = bpy.data.objects.new('fill', fl); sc.collection.objects.link(fo)
    fo.rotation_euler = Vector((0.15, -1.0, 0.3)).normalized().to_track_quat('Z', 'Y').to_euler()


def camera(scale):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('cam'); cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(22)
    cam.clip_start = 0.5; cam.clip_end = 400
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co)
    co.location = (0, -97.6438, 106.1794)          # the game's camera (three -> Blender axes)
    co.rotation_euler = (math.radians(40), 0, 0)    # 50 degrees down
    sc.camera = co
    sc.render.resolution_x = int(1170 * scale); sc.render.resolution_y = int(1992 * scale)


T_EXPO = -0.2

def render_setup(samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6; sc.cycles.transparent_max_bounces = 8
    sc.view_settings.view_transform = 'Standard'
    for look in ('Medium High Contrast', 'Standard - Medium High Contrast'):
        try:
            sc.view_settings.look = look; break
        except TypeError:
            continue
    sc.view_settings.exposure = T_EXPO
    sc.render.image_settings.file_format = 'PNG'
    # the cartoon outline on troops and towers: silhouettes and borders, dark, ~1.2 px at full size
    sc.render.use_freestyle = not os.environ.get('NOFS')
    sc.render.line_thickness_mode = 'RELATIVE'
    vl = sc.view_layers[0]
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    for ls in list(fs.linesets):
        fs.linesets.remove(ls)
    ls = fs.linesets.new('outline')
    ls.select_by_collection = True; ls.collection = outlined()
    ls.select_by_visibility = True; ls.visibility = 'VISIBLE'
    ls.select_silhouette = True; ls.select_border = False; ls.select_crease = False
    st = ls.linestyle
    st.color = (0.06, 0.05, 0.08); st.thickness = 1.3; st.alpha = 0.85


THEMES = {
    'sunny': dict(field='sunny', meadow=['#3f8f34', '#57a63f'], curb=['#d8cdb6', '#c6b99e'], hedge=['#2f7a2c', '#3a8c32', '#286a28'],
                  flowers=['#ffffff', '#ffd23d', '#ff7aa8'], bank='#9a9384', bed='#1d5a7a', water='#2cc3f0',
                  wall='#d9d0bf', wall2='#c4b9a4', roof='#d8303a', sun='#fff0d6', sun_k=4.4, sky_k=0.42),
    'neon': dict(field='neon', meadow=['#3a3360', '#463c72'], curb=['#4a4f66', '#3e4358'], hedge=['#ff4fd8', '#41e6ff'], hedge_glow=1.8, border='block',
                 bank='#4f566e', bed='#2a1450', water='#e85ad8', water_glow='#ff2fd0', water_glow_k=0.5,
                 wall='#3a3f58', wall2='#30344a', roof='#ff4fd8', sun='#ffd0f0', sun_k=2.6, sky_k=1.0, sky_col='#2a1f5c', fill='#d8c8ff', fill_k=1.4,
                 bld=['#2b2846', '#363252'], glows=['#ff4fd8', '#41e6ff', '#ffe14a'],
                 scatter=(('building', 90, 4.0, 22, 2.5, 4.0),)),
    'junkyard': dict(field='junkyard', meadow=['#b8935e', '#c9a46a'], curb=['#6a5440', '#5a4a3a'], hedge=['#8a5a3a', '#6e7478', '#a0683c'], border='crate',
                     bank='#7a6a5a', bed='#2a4a44', water='#4a8a74', water_glow='#14302a', water_glow_k=0.3,
                     wall='#8d8f94', wall2='#7c7e84', roof='#d8742a', sun='#ffd9a0', sun_k=3.4, sky_k=0.5, fill='#ffe9c8',
                     scrapcol=['#8a4e2e', '#6e7478', '#a0683c', '#5a5e64'],
                     scatter=(('scrap', 90, 3.4, 22, 1.8, 3.2), ('rock-cluster', 20, 3.0, 22, 0.8, 1.6))),
    'alien': dict(field='alien', meadow=['#5a3a90', '#6a46a6'], curb=['#3e2a6a', '#4a3280'], hedge=['#2fd0b0', '#78ffc8', '#b45aff'], hedge_glow=1.2, border='crystal',
                  bank='#5a3a90', bed='#123a14', water='#8af03a', water_glow='#46c010', water_glow_k=0.6,
                  wall='#4a3a7a', wall2='#3e2f68', roof='#2fd0b0', sun='#e8ffd8', sun_k=3.0, sky_k=1.0, sky_col='#1f5a6a', fill='#c8fff0', fill_k=1.4,
                  glows=['#2fd0b0', '#78ffc8', '#ff6ad8'], stem='#e8e0f0', cap='#b45aff',
                  scatter=(('crystal', 100, 3.2, 22, 2.0, 4.0), ('rock-cluster', 20, 3.0, 22, 0.8, 1.6))),
    'lab': dict(field='lab', meadow=['#3a4460', '#465070'], curb=['#ffd84a', '#2a2a30'], hedge=['#5a6478', '#6a7488'], border='block',
                bank='#6a7488', bed='#0a2a4a', water='#5af0ff', water_glow='#1a7ac0', water_glow_k=0.8,
                wall='#6a7488', wall2='#5a6478', roof='#3df0ff', sun='#fff4e8', sun_k=3.0, sky_k=1.0, sky_col='#1c2440', fill='#eef6ff', fill_k=1.4,
                bld=['#4a5470'], glows=['#3df0ff', '#7aff6a', '#ffd84a'],
                scatter=(('labkit', 130, 3.2, 20, 1.4, 2.6), ('rock-cluster', 15, 3.0, 22, 0.8, 1.4))),
}


def main():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    arena = a[0] if a else 'sunny'
    scale = float(a[a.index('--scale') + 1]) if '--scale' in a else 0.5
    samples = int(a[a.index('--samples') + 1]) if '--samples' in a else 64
    T = THEMES[arena]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rnd = random.Random(arena)
    field.RIM = False
    for team in (0, 1):
        field.build(T['field'], team, random.Random(f'{arena}-{team}'))
    curb(T, rnd)
    hedges(T, rnd)
    hgt = terrain(T, rnd)
    river(T)
    bridges(T)
    towers()
    castle_wall(T, rnd, H / 2 + 7.0)
    scatter_props(T, rnd, hgt)
    # a fight at the left bridge and in the middle: blue pushing up, red coming down
    troops([
        ('mech-titan', 0.9, 0, 6.6, 20.5, 0, 0.7, 1),
        ('street-brawler', 0.5, 0, 9.2, 22.6, 0, -0.8, 1),
        ('raptor-rider', 0.6, 0, 21.6, 21.0, 0, 0.9, 1),
        ('laser-drone', 0.45, 0, 12.6, 18.0, 1.6, 0.4, 1),
        ('scrap-bot', 0.4, 0, 16.4, 15.5, 0, -0.9, 1),
        ('alien-swarm', 0.25, 1, 4.6, 31.4, 0, 0.3, 1), ('alien-swarm', 0.25, 1, 5.6, 32.4, 0, -0.2, 1),
        ('alien-swarm', 0.25, 1, 6.8, 31.2, 0, 0.1, 1), ('alien-swarm', 0.25, 1, 7.4, 32.6, 0, -0.4, 1),
        ('goo-monster', 0.75, 1, 22.6, 30.2, 0, -0.2, 1),
        ('hacker', 0.45, 1, 19.8, 33.0, 0, 0.3, 1),
        ('raven-queen', 0.7, 1, 13.8, 34.0, 2.2, 0.2, 1),
    ])
    explosion(6.4, 27.6, z=1.0, scale=1.0)   # a bomb going off on the far bank, by the left bridge
    world_and_sun(T)
    camera(scale)
    render_setup(samples)
    out = os.path.join(HERE, f'poster-{arena}.png')
    bpy.context.scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print('[poster] wrote', out, flush=True)


if __name__ == '__main__':
    main()
