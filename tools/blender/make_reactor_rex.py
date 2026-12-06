"""Reactor Rex: procedural source model (our own original kaiju; not based on any film monster).

Usage:  /opt/blender-venv/bin/python tools/blender/make_reactor_rex.py [--preview]
Writes  apps/chaos-clash/assets-src/models/reactor-rex.glb  (the pipeline's source: process_unit.py rigs,
        animates, bakes and LODs it like a scan).

The design: a colossal, forward-hunched atomic reptile. A blunt, armoured wedge of a head set low between
massive shoulders under a heavy brow ridge; a barrel chest with cracked blue glow seams; thick forearms
with three hooked claws; pillar legs; a long, heavy tail. Down the back run three offset rows of angular
crystal shards with glowing electric-blue edges.

How it is built (Blender space: Z up, facing -Y, x = the creature's left, feet at 0, height 1):
  1. body: metaballs (smooth, sculpted unions of ellipsoids, capsules and rounded boxes; negative
     elements carve the mouth and eye sockets) -> voxel remesh
  2. high-res detail: scales (Voronoi cells with grooves), skin folds and osteoderms on the back,
     displaced along the normals (~300k triangles, used only for baking)
  3. game mesh: the body decimated to ~12k triangles + the crystal plates (convex-hull shards) + claws,
     teeth and eyes, one UV atlas
  4. texture (2048 px): the body's colour, scale relief (pointiness / cavity / AO from the high-res
     sculpt) and the chest seams baked from the high-res mesh; plates painted per facet (dark crystal,
     bright blue edges); claws / teeth / eyes from their own shaders
  5. a second UV map 'plate' = (height along the back: 0 at the tail base, 1 at the neck, 1 = plate;
     the eyes get (0, 0.5))
     so the game can light the plates up bottom-to-top
"""
import math
import os
import random
import sys

import bpy  # noqa: I001 (bpy first: it makes bmesh / mathutils importable)
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(__file__))
from lib import SRC_MODELS, add_camera, add_light, log, render_setup, select_only, world_color  # noqa: E402

PREVIEW = '--preview' in sys.argv
OUT = os.path.join(SRC_MODELS, 'reactor-rex.glb')
TEX = 2048
rng = random.Random(7)
K = 0.574  # metaball surface radius per unit of element radius (threshold 0.6, stiffness 2)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ------------------------------------------------------------------ 1. body (metaballs)

def body_metaballs(res=0.006):
    mb = bpy.data.metaballs.new('rex')
    mb.resolution = mb.render_resolution = res
    mb.threshold = 0.6
    ob = bpy.data.objects.new('rexBody', mb)
    bpy.context.scene.collection.objects.link(ob)

    def rot_to(d):
        return Vector((1, 0, 0)).rotation_difference(Vector(d).normalized())

    def ell(c, r, rot=(0, 0, 0), neg=False, stiff=2.0):
        R = max(r) / K
        e = mb.elements.new()
        e.type = 'ELLIPSOID'
        e.co = c
        e.radius = R
        e.size_x, e.size_y, e.size_z = (r[0] / (K * R), r[1] / (K * R), r[2] / (K * R))
        e.rotation = Quaternion(Vector((1, 0, 0)), math.radians(rot[0])) @ Quaternion(Vector((0, 1, 0)), math.radians(rot[1])) @ Quaternion(Vector((0, 0, 1)), math.radians(rot[2]))
        e.use_negative = neg
        e.stiffness = stiff
        return e

    def cap(a, b, r, neg=False, stiff=2.0):
        a, b = Vector(a), Vector(b)
        e = mb.elements.new()
        e.type = 'CAPSULE'
        e.co = (a + b) / 2
        e.radius = r / K
        e.size_x = (b - a).length / 2
        e.rotation = rot_to(b - a)
        e.use_negative = neg
        e.stiffness = stiff
        return e

    def box(c, half, r, rot=(0, 0, 0), neg=False, stiff=2.0):
        e = mb.elements.new()
        e.type = 'CUBE'
        e.co = c
        e.radius = r / K
        e.size_x, e.size_y, e.size_z = half
        e.rotation = Quaternion(Vector((1, 0, 0)), math.radians(rot[0])) @ Quaternion(Vector((0, 1, 0)), math.radians(rot[1])) @ Quaternion(Vector((0, 0, 1)), math.radians(rot[2]))
        e.use_negative = neg
        e.stiffness = stiff
        return e

    # ---- torso: hunched forward, barrel chest tapering to the waist, a huge shoulder mass
    ell((0, 0.07, 0.43), (0.145, 0.14, 0.12))                       # pelvis
    ell((0, -0.03, 0.52), (0.155, 0.15, 0.13), (-20, 0, 0))         # belly
    ell((0, -0.09, 0.625), (0.2, 0.165, 0.14), (-30, 0, 0))         # chest barrel
    ell((0, -0.16, 0.615), (0.15, 0.06, 0.105), (-22, 0, 0))        # sternum / pecs front
    for s in (1, -1):
        ell((s * 0.14, -0.06, 0.725), (0.125, 0.13, 0.1), (0, s * 22, 0))      # shoulder humps
        ell((s * 0.11, -0.15, 0.66), (0.08, 0.055, 0.075), (-10, 0, s * 10))   # pectorals
        ell((s * 0.15, 0.0, 0.58), (0.06, 0.1, 0.11), (-15, 0, s * 8))         # lats / flanks
    ell((0, -0.01, 0.765), (0.15, 0.12, 0.1), (-30, 0, 0))          # upper back hump
    # ---- neck: short, thick, thrust forward and down
    cap((0, -0.08, 0.75), (0, -0.2, 0.775), 0.098)
    ell((0, -0.18, 0.725), (0.085, 0.07, 0.055))                    # throat / dewlap
    for s in (1, -1):
        ell((s * 0.075, -0.22, 0.765), (0.04, 0.06, 0.045))          # jaw muscles
    # (the head and lower jaw are angular hulls: see skull_and_jaw)
    # ---- arms: short upper arms, very thick forearms held forward, heavy hands
    for s in (1, -1):
        cap((s * 0.2, -0.09, 0.71), (s * 0.255, -0.12, 0.58), 0.064)                 # upper arm
        ell((s * 0.27, -0.07, 0.7), (0.06, 0.07, 0.065))                             # deltoid
        ell((s * 0.262, -0.2, 0.575), (0.078, 0.105, 0.07), (8, 0, 0))               # forearm bulk
        cap((s * 0.255, -0.12, 0.585), (s * 0.262, -0.3, 0.55), 0.068)               # forearm
        ell((s * 0.265, -0.35, 0.54), (0.06, 0.056, 0.046), (12, 0, 0))             # hand
        for k in (-1, 0, 1):                                                        # fingers
            cap((s * (0.265 + k * 0.03), -0.37, 0.535), (s * (0.265 + k * 0.036), -0.41, 0.505), 0.02)
    # ---- legs: drumstick thighs, pillar shins, broad three-toed feet
    for s in (1, -1):
        ell((s * 0.145, 0.0, 0.34), (0.1, 0.14, 0.155), (-18, 0, s * -4))          # thigh
        cap((s * 0.158, -0.05, 0.23), (s * 0.168, 0.015, 0.08), 0.078)             # shin
        ell((s * 0.168, 0.0, 0.07), (0.075, 0.075, 0.055))                         # ankle
        ell((s * 0.168, -0.065, 0.034), (0.08, 0.12, 0.036))                       # foot
        for k in (-1, 0, 1):                                                        # toes
            cap((s * (0.168 + k * 0.036), -0.1, 0.032), (s * (0.168 + k * 0.052), -0.165, 0.024), 0.024)
        ell((s * 0.168, 0.06, 0.032), (0.045, 0.035, 0.032))                       # heel
    # ---- tail: long and heavy, from the pelvis down to the ground
    pts = [(0, 0.1, 0.44), (0, 0.27, 0.37), (0, 0.44, 0.29), (0, 0.6, 0.21), (0, 0.75, 0.14), (0, 0.88, 0.09), (0, 0.99, 0.055), (0, 1.07, 0.04)]
    rad = [0.13, 0.115, 0.095, 0.075, 0.056, 0.04, 0.026, 0.014]
    for i in range(len(pts) - 1):
        cap(pts[i], pts[i + 1], (rad[i] + rad[i + 1]) / 2)
    return ob


def hull_obj(name, pts):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in pts]
    res = bmesh.ops.convex_hull(bm, input=vs)
    drop = list({v for v in res['geom_interior'] + res['geom_unused'] if isinstance(v, bmesh.types.BMVert) and not v.link_faces})
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='VERTS')
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


HEAD_PIVOT, HEAD_SCALE = Vector((0, -0.2, 0.77)), 1.18


def hx(p):
    """head-space point -> model (the head is drawn a little bigger than first laid out)"""
    return tuple(HEAD_PIVOT + (Vector(p) - HEAD_PIVOT) * HEAD_SCALE)


def mirror(pts):
    """points given for the left side (x >= 0): add their mirror images"""
    out = []
    for p in pts:
        out.append(p)
        if p[0] > 1e-6:
            out.append((-p[0], p[1], p[2]))
    return out


def skull_and_jaw():
    """the head: an angular armoured wedge (flat crown, a heavy V-shaped brow that overhangs the eyes,
    swept-back cheek flanges, a blunt square muzzle) and a heavy lower jaw, separated by the mouth"""
    skull = mirror([
        (0.075, -0.19, 0.815), (0.065, -0.19, 0.765),        # back of the skull (into the neck)
        (0.055, -0.25, 0.842), (0.0, -0.25, 0.847),          # flat crown
        (0.07, -0.3, 0.8), (0.068, -0.3, 0.762),             # temples (the eyes sit in front, under the brow)
        (0.05, -0.43, 0.805), (0.034, -0.47, 0.796),         # muzzle top, blunt nose
        (0.038, -0.475, 0.766), (0.055, -0.43, 0.758),       # muzzle front / underside
        (0.0, -0.4, 0.818), (0.0, -0.33, 0.836),
        (0.07, -0.31, 0.758),                                # upper jaw line
    ])
    brow = [(0.006, -0.358, 0.832), (0.012, -0.35, 0.845), (0.104, -0.3, 0.852), (0.11, -0.31, 0.834),
            (0.064, -0.364, 0.824), (0.03, -0.3, 0.84), (0.095, -0.272, 0.842), (0.072, -0.332, 0.852)]
    cheek = [(0.068, -0.215, 0.805), (0.118, -0.215, 0.792), (0.108, -0.27, 0.778), (0.07, -0.285, 0.76),
             (0.112, -0.19, 0.765), (0.07, -0.2, 0.76)]
    parts = [hull_obj('skull', [hx(p) for p in skull])]
    for sx in (1, -1):
        parts.append(hull_obj('brow', [hx((sx * p[0], p[1], p[2])) for p in brow]))
        parts.append(hull_obj('cheek', [hx((sx * p[0], p[1], p[2])) for p in cheek]))
    jaw = mirror([
        (0.07, -0.2, 0.75), (0.06, -0.2, 0.705),              # hinge (into the neck)
        (0.085, -0.26, 0.745), (0.08, -0.27, 0.708),
        (0.058, -0.42, 0.744), (0.05, -0.42, 0.71),
        (0.038, -0.465, 0.742), (0.034, -0.47, 0.716),       # square chin
        (0.0, -0.3, 0.697),
    ])
    parts.append(hull_obj('jaw', [hx(p) for p in jaw]))
    return parts


def to_mesh(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    o = bpy.data.objects.new(ob.name + 'Mesh', me)
    bpy.context.scene.collection.objects.link(o)
    bpy.data.objects.remove(ob)
    bpy.context.view_layer.update()
    return o


def voxel(o, size):
    select_only(o)
    o.data.remesh_voxel_size = size
    o.data.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()


def smooth(o, factor=0.5, repeat=4):
    select_only(o)
    m = o.modifiers.new('s', 'CORRECTIVE_SMOOTH')
    m.factor = factor
    m.iterations = repeat
    m.smooth_type = 'LENGTH_WEIGHTED'
    m.use_only_smooth = True
    m.rest_source = 'ORCO'
    bpy.ops.object.modifier_apply(modifier=m.name)


def arr(me, attr='co', n=3, src=None):
    src = src if src is not None else me.vertices
    a = np.empty(len(src) * n, dtype=np.float64)
    src.foreach_get(attr, a)
    return a.reshape(-1, n)


# ------------------------------------------------------------------ 2. sculpted detail (displacement)

def dorsal(co):
    """0 on the belly / inner limbs, 1 on the armoured back, shoulders and the top of the tail"""
    return np.clip((co[:, 1] + 0.05) * 3 + (co[:, 2] - 0.5) * 2.2 + 0.25, 0, 1)


def detail(o, fine=True):
    me = o.data
    me.update()
    co = arr(me)
    nrm = arr(me, 'normal')
    d = np.zeros(len(co))
    dors = dorsal(co)
    belly = np.clip((-co[:, 1] - 0.08) * 8, 0, 1) * np.clip(1 - np.abs(co[:, 0]) * 9, 0, 1) * ((co[:, 2] > 0.42) & (co[:, 2] < 0.7))
    for i, p in enumerate(co):
        v = Vector(p)
        # big skin folds and creases
        f = noise.noise(v * 9.0) * 0.006 + noise.noise(v * 23.0) * 0.0025
        # osteoderms: big armoured bumps on the back / shoulders / tail top
        dist = noise.voronoi(v * 26.0, distance_metric='DISTANCE')[0]
        f += dors[i] * 0.006 * max(0.0, 1 - (dist[0] / 0.55) ** 2)
        if fine:
            # scales: rounded cells with grooves between them (smaller on the belly, larger on the back)
            sc = 70.0 - 15 * dors[i]
            dd = noise.voronoi(v * sc, distance_metric='DISTANCE')[0]
            edge = dd[1] - dd[0]
            groove = 1 - min(1.0, edge / 0.22)
            f += 0.0022 * (1 - groove ** 2) - 0.0018 * groove ** 3 + 0.0008 * (dd[0] < 0.3)
            # the belly: horizontal ridged plates
            if belly[i] > 0:
                ridge = abs(math.sin(p[2] * 140 + noise.noise(v * 30) * 0.8))
                f += belly[i] * (0.0025 * ridge - 0.0012)
        d[i] = f
    co2 = co + nrm * d[:, None]
    me.vertices.foreach_set('co', co2.ravel())
    me.update()


# ------------------------------------------------------------------ 3. plates, claws, teeth, eyes

# the spine, tail base (t = 0) to the neck (t = 1): plates are placed along it
SPINE = [Vector(p) for p in [(0, 0.11, 0.45), (0, 0.04, 0.53), (0, -0.02, 0.6), (0, -0.06, 0.67), (0, -0.09, 0.73), (0, -0.13, 0.78)]]
TAIL = [Vector(p) for p in [(0, 0.11, 0.45), (0, 0.27, 0.37), (0, 0.44, 0.29), (0, 0.6, 0.21), (0, 0.75, 0.14)]]


def along(path, t):
    seg = [(path[i + 1] - path[i]).length for i in range(len(path) - 1)]
    L = sum(seg)
    x = t * L
    for i, s in enumerate(seg):
        if x <= s or i == len(seg) - 1:
            k = min(1.0, x / s)
            p = path[i].lerp(path[i + 1], k)
            return p, (path[i + 1] - path[i]).normalized(), L
        x -= s


def shard(bm, base, fwd, up, side, length, height, width, lean, jag, layer_h, layer_plate, hval, uvw_len):
    """one angular crystal plate: a jagged convex hull, raked back, with its height value"""
    pts = []
    # base footprint (sunk into the skin)
    for k in range(7):
        a = k / 7 * 2 * math.pi
        u = math.cos(a) * length * 0.5 * (1 + rng.uniform(-0.12, 0.12))
        v = math.sin(a) * width * 0.5 * (1 + rng.uniform(-0.15, 0.15))
        pts.append(base + fwd * u + side * v - up * 0.012)
    # a jagged mid ring
    for k in range(4):
        a = k / 4 * 2 * math.pi + 0.4
        u = math.cos(a) * length * 0.3 + rng.uniform(-0.1, 0.1) * length - lean * 0.4 * length
        v = math.sin(a) * width * 0.28
        pts.append(base + fwd * u + side * v + up * height * rng.uniform(0.42, 0.62))
    # main tip, raked back towards the tail, and a secondary jag on the leading edge
    pts.append(base - fwd * lean * length + up * height + side * rng.uniform(-0.15, 0.15) * width)
    pts.append(base + fwd * (0.18 - lean * 0.5) * length + up * height * jag + side * rng.uniform(-0.1, 0.1) * width)
    vs = [bm.verts.new(p) for p in pts]
    res = bmesh.ops.convex_hull(bm, input=vs)
    drop = list({v for v in res['geom_interior'] + res['geom_unused'] if isinstance(v, bmesh.types.BMVert) and not v.link_faces})
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='VERTS')
    faces = [g for g in res['geom'] if isinstance(g, bmesh.types.BMFace) and g.is_valid]
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(4), verts=list({v for f in faces for v in f.verts}), edges=list({e for f in faces for e in f.edges}))
    return hval


def plates_mesh(body):
    """three offset rows of crystal shards down the back, a centre row continuing down the tail"""
    me = body.data
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    bm = bmesh.new()
    hv = []  # (face count before, h) to tag faces afterwards

    def surface(p0, out):
        hit = bvh.ray_cast(p0 + out * 0.5, -out)
        return hit[0], hit[1]

    def place(t, path, lateral, h, length, height, tilt, hval):
        p, tang, L = along(path, t)
        upv = Vector((0, 0, 1))
        dors = (upv - tang * tang.dot(upv)).normalized()   # out of the back, perpendicular to the spine
        sidev = tang.cross(dors).normalized()               # the creature's left (x+)
        if sidev.x < 0:
            sidev = -sidev
        out = (dors + sidev * lateral * 9).normalized() if lateral else dors
        loc, nrm = surface(p + sidev * lateral, out)
        if loc is None:
            return
        up = (nrm * 0.5 + out * 0.5).normalized()
        if lateral:
            up = (up + sidev * (0.5 if lateral > 0 else -0.5)).normalized()
        fwd = (-tang - up * (-tang).dot(up)).normalized()   # towards the head
        side = fwd.cross(up).normalized()
        n0 = len(bm.faces)
        shard(bm, loc, fwd, up, side, length, height, length * 0.5, 0.3, rng.uniform(0.55, 0.72), None, None, hval, L)
        bm.faces.ensure_lookup_table()
        hv.append((n0, len(bm.faces), hval))

    # centre row: biggest over the shoulders
    n = 9
    for i in range(n):
        t = 0.03 + i / (n - 1) * 0.95
        s = 0.62 + 0.38 * math.sin(min(1.0, t * 1.12) * math.pi * 0.82)
        place(t, SPINE, 0.0, t, 0.1 * (0.75 + 0.35 * s), 0.13 * s + 0.02, 0, t)
    # side rows (offset half a step, shorter, splayed outwards)
    for side in (1, -1):
        m = 8
        for i in range(m):
            t = 0.06 + (i + 0.5) / m * 0.9
            s = 0.5 + 0.5 * math.sin(min(1.0, t * 1.1) * math.pi * 0.82)
            place(t, SPINE, side * 0.062, t, 0.075 * (0.75 + 0.35 * s), 0.08 * s + 0.014, 0, t)
    # the tail: a single row of smaller shards (lit first: height 0)
    m = 9
    for i in range(m):
        t = 0.06 + i / (m - 1) * 0.9
        s = 1 - t * 0.75
        place(t, TAIL, 0.0, 0.0, 0.05 * s + 0.012, 0.06 * s + 0.01, 0, 0.0)
    pm = bpy.data.meshes.new('plates')
    bm.to_mesh(pm)
    bm.free()
    o = bpy.data.objects.new('plates', pm)
    bpy.context.scene.collection.objects.link(o)
    # per-face plate height (attribute, kept through joins)
    hattr = pm.attributes.new('plate_h', 'FLOAT', 'FACE')
    vals = np.zeros(len(pm.polygons))
    for a, b, h in hv:
        vals[a:b] = h
    hattr.data.foreach_set('value', vals)
    for p in pm.polygons:
        p.use_smooth = False
    return o


def horn(bm, path, r0, sides=6):
    """a curved, tapering claw / tooth along `path` (list of points), r0 = base radius"""
    rings = []
    n = len(path)
    for i, p in enumerate(path):
        t = i / (n - 1)
        d = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        a = d.orthogonal().normalized()
        b = d.cross(a)
        r = r0 * (1 - t) ** 0.9
        if i == n - 1:
            rings.append([bm.verts.new(p)])
            continue
        rings.append([bm.verts.new(p + (a * math.cos(k / sides * 2 * math.pi) + b * math.sin(k / sides * 2 * math.pi)) * r) for k in range(sides)])
    out = []
    for i in range(n - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(sides):
            if len(B) == 1:
                out.append(bm.faces.new((A[k], A[(k + 1) % sides], B[0])))
            else:
                out.append(bm.faces.new((A[k], A[(k + 1) % sides], B[(k + 1) % sides], B[k])))
    out.append(bm.faces.new(list(reversed(rings[0]))))
    return rings


def arc(a, b, bend, n=4):
    """points from a to b, bowed by `bend` (a vector) at the middle"""
    a, b, bend = Vector(a), Vector(b), Vector(bend)
    return [a.lerp(b, i / (n - 1)) + bend * math.sin(math.pi * i / (n - 1)) for i in range(n)]


def claws_teeth_mesh():
    bm = bmesh.new()
    tip = bm.verts.layers.float.new('tip')
    rec = []

    def add(path, r, sides=6, mi=0):
        n0 = len(bm.faces)
        rings = horn(bm, path, r, sides)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[n0:]:
            f.material_index = mi
        n = len(rings)
        for i, ring in enumerate(rings):
            for v in ring:
                v[tip] = i / (n - 1)

    for s in (1, -1):
        # hand claws: hooked down and forward
        for k in (-1, 0, 1):
            x = s * (0.265 + k * 0.036)
            add(arc((x, -0.4, 0.51), (x + s * k * 0.01, -0.465, 0.45), (0, -0.016, 0.012)), 0.017)
        # foot claws: short, heavy, forward
        for k in (-1, 0, 1):
            x = s * (0.168 + k * 0.052)
            add(arc((x, -0.16, 0.03), (x + s * k * 0.014, -0.215, 0.006), (0, -0.008, 0.012)), 0.016)
        # teeth: upper row under the muzzle, lower row on the jaw (blunt, uneven)
        for k in range(6):
            y = -0.452 + k * 0.026
            x = s * (0.03 + k * 0.0075)
            zt, zb = 0.758, 0.744
            L = 0.016 + 0.006 * (k == 1) + rng.uniform(-0.003, 0.003)
            add([Vector(hx((x, y, zt + 0.006))), Vector(hx((x, y - 0.002, zt - L * 0.5))), Vector(hx((x, y - 0.003, zt - L)))], 0.0062, 4, 1)
            add([Vector(hx((x * 0.95, y + 0.006, zb - 0.006))), Vector(hx((x * 0.95, y + 0.004, zb + L * 0.45))), Vector(hx((x * 0.95, y + 0.003, zb + L * 0.8)))], 0.0056, 4, 2)
    me = bpy.data.meshes.new('horn')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('horn', me)
    bpy.context.scene.collection.objects.link(o)
    return o


def eyes_mesh():
    bm = bmesh.new()
    for s in (1, -1):
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.0125, matrix=Matrix.Translation(hx((s * 0.07, -0.333, 0.812))) @ Matrix.Diagonal((0.8, 1.0, 0.7, 1)))
    me = bpy.data.meshes.new('eyes')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('eyes', me)
    bpy.context.scene.collection.objects.link(o)
    return o


# ------------------------------------------------------------------ materials (bake shaders)

def mat(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    col = build(nt)
    nt.links.new(col, em.inputs['Color'])
    return m


def body_shader(nt):
    N = nt.nodes.new
    L = nt.links.new

    def math_(op, a, b=None, clamp=False):
        n = N('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L(v, n.inputs[i])
        return n.outputs[0]

    def mixc(fac, a, b):
        n = N('ShaderNodeMix'); n.data_type = 'RGBA'
        if isinstance(fac, (int, float)):
            n.inputs['Factor'].default_value = fac
        else:
            L(fac, n.inputs['Factor'])
        for sock, v in ((6, a), (7, b)):
            if isinstance(v, tuple):
                n.inputs[sock].default_value = (*v, 1)
            else:
                L(v, n.inputs[sock])
        return n.outputs[2]

    tc = N('ShaderNodeTexCoord')
    sep = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sep.inputs[0])
    geo = N('ShaderNodeNewGeometry')
    # skin tone: charcoal with soot-grey and faint brown-green blotches
    nz = N('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 7; nz.inputs['Detail'].default_value = 6
    L(tc.outputs['Object'], nz.inputs['Vector'])
    base = mixc(nz.outputs['Fac'], (0.008, 0.009, 0.011), (0.034, 0.034, 0.037))
    nz2 = N('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 3; L(tc.outputs['Object'], nz2.inputs['Vector'])
    blot = math_('MULTIPLY', math_('SUBTRACT', nz2.outputs['Fac'], 0.52, clamp=True), 4.0, clamp=True)
    base = mixc(blot, base, (0.032, 0.03, 0.026))
    # the belly and throat: a little lighter, warmer slate
    bel = math_('MULTIPLY', math_('SUBTRACT', math_('MULTIPLY', sep.outputs['Y'], -1.0), 0.09), 9.0, clamp=True)
    bel = math_('MULTIPLY', bel, math_('SUBTRACT', 1.0, math_('MULTIPLY', math_('ABSOLUTE', sep.outputs['X']), 7.0), clamp=True))
    base = mixc(math_('MULTIPLY', bel, 0.6), base, (0.055, 0.052, 0.05))
    # scale relief: grooves dark, scale crowns catching light (pointiness of the high-res sculpt)
    pt = math_('MULTIPLY', math_('SUBTRACT', geo.outputs['Pointiness'], 0.47), 9.0)
    relief = math_('ADD', math_('MULTIPLY', math_('MINIMUM', math_('MAXIMUM', pt, -1.0), 1.0), 0.55), 1.0)
    ao = N('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.03; ao.samples = 8
    aof = math_('ADD', math_('MULTIPLY', ao.outputs['AO'], 0.6), 0.4)
    shade = math_('MULTIPLY', relief, aof)
    col = N('ShaderNodeMix'); col.data_type = 'RGBA'; col.blend_type = 'MULTIPLY'; col.inputs['Factor'].default_value = 1.0
    L(base, col.inputs[6]); sh = N('ShaderNodeCombineColor'); L(shade, sh.inputs[0]); L(shade, sh.inputs[1]); L(shade, sh.inputs[2]); L(sh.outputs[0], col.inputs[7])
    col = col.outputs[2]
    # a cold sheen on the dorsal armour (the plates' glow reflected)
    dors = math_('MULTIPLY', math_('ADD', math_('ADD', math_('MULTIPLY', sep.outputs['Y'], 3.0), math_('MULTIPLY', sep.outputs['Z'], 2.2)), -0.95), 1.0, clamp=True)
    col = mixc(math_('MULTIPLY', math_('MULTIPLY', dors, math_('MAXIMUM', pt, 0.0)), 0.25), col, (0.12, 0.16, 0.2))
    # cracked blue glow seams on the chest and belly: Voronoi edges, distorted, masked to the front
    dist = N('ShaderNodeTexNoise'); dist.inputs['Scale'].default_value = 14; L(tc.outputs['Object'], dist.inputs['Vector'])
    warp = N('ShaderNodeVectorMath'); warp.operation = 'SCALE'; warp.inputs['Scale'].default_value = 0.04; L(dist.outputs['Color'], warp.inputs[0])
    wp = N('ShaderNodeVectorMath'); wp.operation = 'ADD'; L(tc.outputs['Object'], wp.inputs[0]); L(warp.outputs[0], wp.inputs[1])
    vor = N('ShaderNodeTexVoronoi'); vor.feature = 'DISTANCE_TO_EDGE'; vor.inputs['Scale'].default_value = 16; L(wp.outputs[0], vor.inputs['Vector'])
    crack = math_('SUBTRACT', 1.0, math_('MULTIPLY', vor.outputs['Distance'], 22.0), clamp=True)
    halo = math_('SUBTRACT', 1.0, math_('MULTIPLY', vor.outputs['Distance'], 6.0), clamp=True)
    front = math_('MULTIPLY', math_('SUBTRACT', math_('MULTIPLY', sep.outputs['Y'], -1.0), 0.05), 14.0, clamp=True)
    band = math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', sep.outputs['Z'], 0.47), 14.0, clamp=True), math_('MULTIPLY', math_('SUBTRACT', 0.72, sep.outputs['Z']), 12.0, clamp=True))
    narrow = math_('SUBTRACT', 1.0, math_('MULTIPLY', math_('ABSOLUTE', sep.outputs['X']), 6.5), clamp=True)
    # fewer cracks towards the edges (a noise breaks the network up)
    nz3 = N('ShaderNodeTexNoise'); nz3.inputs['Scale'].default_value = 5; L(tc.outputs['Object'], nz3.inputs['Vector'])
    breakup = math_('MULTIPLY', math_('SUBTRACT', nz3.outputs['Fac'], 0.38), 5.0, clamp=True)
    mask = math_('MULTIPLY', math_('MULTIPLY', math_('MULTIPLY', front, band), narrow), breakup)
    col = mixc(math_('MULTIPLY', math_('MULTIPLY', halo, halo), math_('MULTIPLY', mask, 0.55)), col, (0.03, 0.17, 0.32))
    col = mixc(math_('MULTIPLY', crack, mask), col, (0.36, 0.8, 1.0))
    return col


def horn_shader(nt):
    N = nt.nodes.new
    at = N('ShaderNodeAttribute'); at.attribute_name = 'tip'
    ramp = N('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.17, 0.16, 0.145, 1)
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[1].color = (0.03, 0.03, 0.035, 1)
    ramp.color_ramp.elements[1].position = 0.85
    nt.links.new(at.outputs['Fac'], ramp.inputs[0])
    return ramp.outputs[0]


def flat_shader(c):
    def b(nt):
        n = nt.nodes.new('ShaderNodeRGB')
        n.outputs[0].default_value = (*c, 1)
        return n.outputs[0]
    return b


# ------------------------------------------------------------------ texture painting (plates)

def paint_plates(img_px, me, plate_mat_index):
    """per facet: dark smoky crystal inside, bright electric-blue edges (world-space width), brighter
    towards the tips"""
    uv = me.uv_layers['UVMap'].data
    co = arr(me)
    tri_count = 0
    S = TEX
    for poly in me.polygons:
        if poly.material_index != plate_mat_index:
            continue
        idx = list(poly.loop_indices)
        vids = [me.loops[i].vertex_index for i in idx]
        P = co[vids]
        U = np.array([uv[i].uv[:] for i in idx]) * S
        n = len(vids)
        edges = [(P[k], P[(k + 1) % n]) for k in range(n)]
        for k in range(1, n - 1):
            tri = [0, k, k + 1]
            u3, p3 = U[tri], P[tri]
            lo = np.floor(u3.min(0) - 2).astype(int)
            hi = np.ceil(u3.max(0) + 2).astype(int)
            xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            q = np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5], 1)
            a, b, c = u3
            m = np.array([[b[0] - a[0], c[0] - a[0]], [b[1] - a[1], c[1] - a[1]]])
            if abs(np.linalg.det(m)) < 1e-9:
                continue
            l12 = np.linalg.solve(m, (q - a).T).T
            w = np.stack([1 - l12.sum(1), l12[:, 0], l12[:, 1]], 1)
            inside = (w >= -0.25).all(1)  # a little dilation over the island border
            if not inside.any():
                continue
            w = np.clip(w[inside], 0, None)
            w /= w.sum(1, keepdims=True)
            q = q[inside].astype(int)
            pos = w @ p3
            dmin = np.full(len(pos), 1e9)
            for e0, e1 in edges:
                ab = e1 - e0
                t = np.clip(((pos - e0) @ ab) / max(ab @ ab, 1e-12), 0, 1)
                dmin = np.minimum(dmin, np.linalg.norm(pos - (e0 + t[:, None] * ab), axis=1))
            edge = np.clip(1 - dmin / 0.0034, 0, 1) ** 1.3
            near = np.clip(1 - dmin / 0.009, 0, 1) ** 2
            # height within the shard: brighter towards the tip (normalised per facet group)
            hz = np.clip((pos[:, 2] - P[:, 2].min()) / max(1e-6, (P[:, 2].max() - P[:, 2].min())), 0, 1)
            core = np.array([0.012, 0.016, 0.026]) + np.outer(hz ** 2, [0.02, 0.06, 0.11])
            colr = core * (1 - near[:, None]) + np.array([0.06, 0.25, 0.5]) * near[:, None]
            colr = colr * (1 - edge[:, None]) + np.array([0.42, 0.85, 1.0]) * edge[:, None]
            ok = (q[:, 0] >= 0) & (q[:, 0] < S) & (q[:, 1] >= 0) & (q[:, 1] < S)
            img_px[q[ok, 1], q[ok, 0], :3] = colr[ok]
            tri_count += 1
    log(f'plates painted: {tri_count} triangles')


# ------------------------------------------------------------------ build

def build():
    reset()
    log('metaballs')
    body = to_mesh(body_metaballs(0.005 if not PREVIEW else 0.009))
    select_only(body)
    for o in skull_and_jaw():
        o.select_set(True)
    bpy.ops.object.join()
    body = bpy.context.object
    # the high-res sculpt (for baking) and the game mesh (big forms only, decimated)
    select_only(body)
    bpy.ops.object.duplicate()
    hi = bpy.context.object
    hi.name = 'rexHi'
    voxel(hi, 0.0028 if not PREVIEW else 0.006)
    voxel(body, 0.005 if not PREVIEW else 0.008)
    smooth(hi, 0.5, 3)
    smooth(body, 0.5, 3)
    log(f'body {len(body.data.polygons)} faces; detailing the high-res copy')
    detail(hi, fine=True)
    detail(body, fine=False)
    select_only(body)
    dm = body.modifiers.new('dec', 'DECIMATE')
    dm.ratio = 12300 / (len(body.data.polygons) * 2)
    bpy.ops.object.modifier_apply(modifier='dec')
    body.data.calc_loop_triangles()
    log(f'game body: {len(body.data.loop_triangles)} tris; hi: {len(hi.data.polygons)} faces')
    for p in body.data.polygons:
        p.use_smooth = True
    plates = plates_mesh(body)
    hornob = claws_teeth_mesh()
    eyes = eyes_mesh()
    for p in hornob.data.polygons:
        p.use_smooth = True
    for p in eyes.data.polygons:
        p.use_smooth = True
    # materials (slot order = material index in the joined mesh)
    M = {
        'skin': mat('skin', body_shader),
        'plates': mat('plates', flat_shader((0.02, 0.03, 0.05))),
        'horn': mat('horn', horn_shader),
        # upper / lower teeth: the same look; the names tell the rig which bone carries them
        'horn_head': mat('horn_head', horn_shader),
        'horn_jaw': mat('horn_jaw', horn_shader),
        'eyes': mat('eyes', flat_shader((0.55, 0.9, 1.0))),
    }
    for o, ks in ((body, ['skin']), (plates, ['plates']), (hornob, ['horn', 'horn_head', 'horn_jaw']), (eyes, ['eyes'])):
        idx = [p.material_index for p in o.data.polygons]   # (clearing the slots resets the indices)
        o.data.materials.clear()
        for k in ks:
            o.data.materials.append(M[k])
        for p, i in zip(o.data.polygons, idx):
            p.material_index = i
    # join + one UV atlas
    select_only(body)
    for o in (plates, hornob, eyes):
        o.select_set(True)
    bpy.ops.object.join()
    rex = bpy.context.object
    rex.name = 'reactor-rex'
    me = rex.data
    if 'UVMap' not in me.uv_layers:
        me.uv_layers.new(name='UVMap')
    me.uv_layers.active = me.uv_layers['UVMap']
    select_only(rex)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('uv atlas done')
    return rex, hi, M


def keep_faces(o, keep):
    """delete the faces of mesh object o for which keep(material_index) is False"""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.material_index)], context='FACES')
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def bake(rex, hi, M):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 12 if not PREVIEW else 2
    s.render.bake.margin = 6
    img = bpy.data.images.new('rex_atlas', TEX, TEX, alpha=False)
    for m in M.values():
        tn = m.node_tree.nodes.new('ShaderNodeTexImage')
        tn.image = img
        m.node_tree.nodes.active = tn
    hi.data.materials.clear()
    hi.data.materials.append(M['skin'])
    # body: from the high-res sculpt (only the skin faces are baked against it)
    me = rex.data
    skin_idx = list(me.materials).index(M['skin'])
    # temporarily split: bake the skin part from the hi mesh, the rest from itself
    select_only(rex)
    bpy.ops.object.duplicate()
    tmp = bpy.context.object
    keep_faces(tmp, lambda mi: mi == skin_idx)
    hi.hide_render = False
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    hi.select_set(True)
    tmp.select_set(True)
    bpy.context.view_layer.objects.active = tmp
    log('baking skin from the high-res sculpt')
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=0.012, max_ray_distance=0.03, use_clear=True, margin=6)
    bpy.data.objects.remove(tmp)
    # claws / teeth / eyes / plates from their own shaders (plates repainted below)
    select_only(rex)
    bpy.ops.object.duplicate()
    tmp = bpy.context.object
    keep_faces(tmp, lambda mi: mi != skin_idx)
    select_only(tmp)
    log('baking claws, teeth, eyes')
    bpy.ops.object.bake(type='EMIT', use_clear=False, margin=4)
    bpy.data.objects.remove(tmp)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(TEX, TEX, 4)
    paint_plates(px, me, list(me.materials).index(M['plates']))
    img.pixels = px.ravel()
    return img


def finish(rex, img, M):
    me = rex.data
    # the plate-height UV map: u = height along the back (0 tail base .. 1 neck), v = 1 on a plate
    pl = me.uv_layers.new(name='plate')
    hattr = me.attributes.get('plate_h')
    pidx = list(me.materials).index(M['plates'])
    hv = np.zeros(len(me.polygons))
    if hattr:
        hattr.data.foreach_get('value', hv)
    uvs = np.zeros((len(me.loops), 2))
    eidx = list(me.materials).index(M['eyes'])
    for p in me.polygons:
        if p.material_index == pidx:
            for li in p.loop_indices:
                uvs[li] = (hv[p.index], 1.0)
        elif p.material_index == eidx:      # the eyes: (0, 0.5) = a fixed glow in the game
            for li in p.loop_indices:
                uvs[li] = (0.0, 0.5)
    pl.data.foreach_set('uv', uvs.ravel())
    me.uv_layers.active = me.uv_layers['UVMap']
    me.uv_layers['UVMap'].active_render = True
    if hattr:
        me.attributes.remove(me.attributes['plate_h'])
    # export materials: one shared atlas (base colour), PBR-ish values
    for k, m in M.items():
        nt = m.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        b = nt.nodes.new('ShaderNodeBsdfPrincipled')
        tx = nt.nodes.new('ShaderNodeTexImage')
        tx.image = img
        nt.links.new(tx.outputs['Color'], b.inputs['Base Color'])
        nt.links.new(b.outputs[0], out.inputs['Surface'])
        b.inputs['Roughness'].default_value = {'skin': 0.72, 'plates': 0.3, 'eyes': 0.2}.get(k, 0.45)
    # normalise: height 1, feet at 0, origin between the feet
    co = arr(me)
    h = co[:, 2].max() - co[:, 2].min()
    me.transform(Matrix.Scale(1 / h, 4) @ Matrix.Translation((0, 0, -co[:, 2].min())))
    me.update()
    log(f'normalised: height {h:.4f} -> 1 (scale {1 / h:.4f}), y {co[:, 1].min() / h:.3f}..{co[:, 1].max() / h:.3f}')
    return 1 / h


def save(rex):
    for o in list(bpy.context.scene.objects):
        if o is not rex:
            bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    select_only(rex)
    rex.data.calc_loop_triangles()
    log(f'export: {len(rex.data.loop_triangles)} tris, {len(rex.data.vertices)} verts -> {OUT}')
    bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90,
                              export_texcoords=True, export_normals=True, export_yup=True, export_apply=True, export_animations=False,
                              export_skins=False, export_morph=False, export_extras=False)


def preview(rex, path):
    s = render_setup((520, 520), samples=24, transparent=False)
    world_color((0.5, 0.55, 0.62), 0.8)
    add_light('SUN', (2, -3, 4), 3.0)
    add_light('AREA', (-1.5, 1.5, 1.5), 120, (0.6, 0.8, 1.0), size=1.0, target=(0, 0, 0.6))
    views = [((1.6, -2.2, 0.9), (0, 0.15, 0.5)), ((2.8, 0, 0.55), (0, 0.15, 0.5)), ((0, -2.8, 0.6), (0, 0, 0.5)), ((-1.2, 2.2, 1.6), (0, 0.1, 0.5)), ((0.5, -1.0, 0.95), (0, -0.3, 0.8))]
    for i, (loc, tgt) in enumerate(views):
        cam = add_camera(loc, tgt, lens=50 if i < 4 else 55)
        s.render.filepath = path.replace('.png', f'-{i}.png')
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam)


if __name__ == '__main__':
    rex, hi, M = build()
    img = bake(rex, hi, M)
    finish(rex, img, M)
    if PREVIEW or '--views' in sys.argv:
        dst = [a for a in sys.argv if a.endswith('.png')]
        # unlit emission preview needs a lit material: give the export materials a quick look
        for o in list(bpy.context.scene.objects):
            if o is not rex:
                bpy.data.objects.remove(o)
        preview(rex, dst[0] if dst else '/tmp/rex-preview.png')
    if not PREVIEW:
        img.filepath_raw = os.path.join(os.path.dirname(OUT), '_reactor-rex-atlas.png')
        save(rex)
