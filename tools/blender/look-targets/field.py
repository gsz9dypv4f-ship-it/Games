"""Bake the battle field of each arena in Blender.

The field fills about 80% of the battle screen, so this is where modelling pays off most.
For each arena the script builds the floor as real geometry: grass tufts, pebbles,
cobbles, floor plates, kerbs, glowing veins and so on. The lane and plaza paths have the
same shapes the game paints today (apps/chaos-clash/src/render/ground.ts).

It then renders each half of the field straight down with Cycles, using soft sky light
plus a little sun. The result is one texture per half with real contact shadows and
ambient occlusion. In game the texture replaces the painted canvas, so it costs nothing
extra to draw.

  python tools/blender/field.py <arena|all> [--samples N] [--px N]

Output: apps/chaos-clash/public/arenas/<arena>-field-{blue,red}.webp
(the blue half is sim rows 0..25, the red half is rows 27..52)

Sim (x, y) maps to Blender (x - 14.5, y - 26, z). The red end is +Y, so the top of each
image is the far end of that half.
"""
import math
import os
import random
import sys

import bpy  # noqa: F401  (must come before bmesh)
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'apps', 'chaos-clash', 'public', 'arenas')

W, H = 29.0, 52.0
RIVER_MIN, RIVER_MAX = 25.0, 27.0
RIM = True   # the low wall round the field (the posters build their own curb)
KING = (14.5, 4.75)
SIDES = [(5.8, 10.2), (23.2, 10.2)]


def sock(coll, name):
    """the enabled socket of that name (Mix nodes keep hidden float/vector twins with the same names)"""
    return next(x for x in coll if x.name == name and x.enabled)


def hexcol(h, a=1.0):
    h = h.lstrip('#')
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)] + [a]


def lin(c):
    """sRGB -> linear for colour attributes (Blender stores them linear)."""
    return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c[:3]] + [c[3] if len(c) > 3 else 1.0]


def shade(c, k):
    return [min(1, max(0, v * (1 + k) if k < 0 else v + (1 - v) * k)) for v in c[:3]] + [1.0]


# ---------------------------------------------------------------- path shapes (same as ground.ts)

def towers(team):
    m = (lambda y: y) if team == 0 else (lambda y: H - y)
    return (KING[0], m(KING[1])), [(x, m(y)) for x, y in SIDES]


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t


class Paths:
    """The lanes, tower plazas and diagonal walks of one half, as point tests and outlines."""

    def __init__(self, team):
        self.team = team
        king, sides = towers(team)
        river = RIVER_MIN if team == 0 else RIVER_MAX
        toward = 1 if team == 0 else -1
        self.rects, self.circles, self.walks = [], [], []
        for sx, sy in sides:
            ya, yb = sorted((sy, river + toward * 0.3))
            self.rects.append((sx - 1.15, ya, sx + 1.15, yb))
            self.circles.append((sx, sy, 2.35))
            sg = 1 if sx > king[0] else -1
            self.walks.append((king[0] + sg * 2.2, king[1] + toward * 1.2, sx - sg * 1.6, sy - toward * 0.9, 0.75))
        self.king = (king[0], king[1], 3.0, 1.2)  # rounded square: centre, half size, corner radius

    def inside(self, x, y, pad=0.0):
        for x0, y0, x1, y1 in self.rects:
            if x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad:
                return True
        for cx, cy, r in self.circles:
            if (x - cx) ** 2 + (y - cy) ** 2 <= (r + pad) ** 2:
                return True
        for ax, ay, bx, by, hw in self.walks:
            d, t = seg_dist(x, y, ax, ay, bx, by)
            if 0 < t < 1 and d <= hw + pad:
                return True
        kx, ky, h, q = self.king
        dx, dy = abs(x - kx) - (h - q), abs(y - ky) - (h - q)
        if math.hypot(max(dx, 0), max(dy, 0)) + min(max(dx, dy), 0) <= q + pad:
            return True
        return False

    def outline(self, step=0.26):
        """Points (x, y, angle) along the edge of the path area (pieces hidden inside other pieces are left out)."""
        pts = []

        def add_line(ax, ay, bx, by):
            n = max(1, int(math.hypot(bx - ax, by - ay) / step))
            ang = math.atan2(by - ay, bx - ax)
            for i in range(n + 1):
                t = i / n
                pts.append((ax + (bx - ax) * t, ay + (by - ay) * t, ang))

        def add_arc(cx, cy, r, a0=0.0, a1=2 * math.pi):
            n = max(4, int(r * (a1 - a0) / step))
            for i in range(n + 1):
                a = a0 + (a1 - a0) * i / n
                pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r, a + math.pi / 2))

        for x0, y0, x1, y1 in self.rects:
            add_line(x0, y0, x0, y1); add_line(x1, y0, x1, y1); add_line(x0, y0, x1, y0); add_line(x0, y1, x1, y1)
        for cx, cy, r in self.circles:
            add_arc(cx, cy, r)
        for ax, ay, bx, by, hw in self.walks:
            dx, dy = bx - ax, by - ay
            l = math.hypot(dx, dy)
            nx, ny = -dy / l * hw, dx / l * hw
            add_line(ax + nx, ay + ny, bx + nx, by + ny); add_line(ax - nx, ay - ny, bx - nx, by - ny)
        kx, ky, h, q = self.king
        for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            add_arc(kx + sx * (h - q), ky + sy * (h - q), q, k * math.pi / 2, (k + 1) * math.pi / 2)
        add_line(kx - h + q, ky + h, kx + h - q, ky + h); add_line(kx - h + q, ky - h, kx + h - q, ky - h)
        add_line(kx - h, ky - h + q, kx - h, ky + h - q); add_line(kx + h, ky - h + q, kx + h, ky + h - q)
        # keep the outer edge only, and drop points off the field or in the river
        out, seen = [], set()
        rmin, rmax = (0, RIVER_MIN) if self.team == 0 else (RIVER_MAX, H)
        for x, y, a in pts:
            if not (0 <= x <= W and rmin - 0.2 <= y <= rmax + 0.2):
                continue
            if self.inside(x + 0.12, y, -0.0) and self.inside(x - 0.12, y) and self.inside(x, y + 0.12) and self.inside(x, y - 0.12):
                continue  # buried inside a neighbouring piece
            key = (round(x / (step * 0.8)), round(y / (step * 0.8)))
            if key in seen:
                continue
            seen.add(key)
            out.append((x, y, a))
        return out


# ---------------------------------------------------------------- mesh batching

def template(kind):
    """Small unit meshes as (verts Nx3, faces list) that instances are copied from."""
    bm = bmesh.new()
    if kind == 'stone':        # rounded cobble / flagstone
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.22, segments=2, affect='EDGES', profile=0.6)
    elif kind == 'plate':      # floor plate with a small chamfer
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.05, segments=1, affect='EDGES')
    elif kind == 'box':
        bmesh.ops.create_cube(bm, size=1.0)
    elif kind == 'pebble':
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.5)
    elif kind == 'bump':
        bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=0.5)
    elif kind == 'rivet':
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.5, radius2=0.35, depth=1.0)
    elif kind == 'crystal':
        bmesh.ops.create_cone(bm, cap_ends=True, segments=5, radius1=0.5, radius2=0.0, depth=1.0)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, 0.5))
    elif kind == 'disc':
        bmesh.ops.create_circle(bm, cap_ends=True, segments=10, radius=0.5)
    elif kind == 'tuft':       # five blades fanned round a point, base at z=0, height 1
        for i in range(5):
            a = i * 2 * math.pi / 5 + 0.3
            ca, sa = math.cos(a), math.sin(a)
            lean = 0.85   # leaning well over, so the blades read from the camera high above
            v0 = bm.verts.new((-0.2 * sa, 0.2 * ca, 0))
            v1 = bm.verts.new((0.2 * sa, -0.2 * ca, 0))
            v2 = bm.verts.new((ca * lean, sa * lean, 1.0))
            bm.faces.new((v0, v1, v2))
    else:
        raise ValueError(kind)
    bm.verts.index_update()   # verts made with verts.new() have no index until this
    bm.verts.ensure_lookup_table()
    verts = np.array([v.co[:] for v in bm.verts], dtype=np.float32)
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return verts, faces


class Batch:
    """Collects many transformed copies of small templates into one mesh with a per-corner colour
    (and, separately, how much each corner glows)."""

    def __init__(self):
        self.verts, self.faces, self.cols, self.glow = [], [], [], []
        self.n = 0
        self.tpl = {}

    def add(self, kind, loc, scale, rot_z=0.0, col=(1, 1, 1, 1), tilt=(0.0, 0.0), glow=0.0, tip=None):
        if kind not in self.tpl:
            self.tpl[kind] = template(kind)
        v, f = self.tpl[kind]
        m = (Matrix.Translation(loc) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Rotation(tilt[0], 4, 'X')
             @ Matrix.Rotation(tilt[1], 4, 'Y') @ Matrix.Diagonal((*scale, 1.0)))
        M = np.array(m, dtype=np.float32)
        vv = v @ M[:3, :3].T + M[:3, 3]
        self.verts.append(vv)
        c0 = lin(col)
        c1 = lin(tip) if tip else c0
        for face in f:
            self.faces.append([i + self.n for i in face])
            for i in face:
                # blades: dark at the root, light at the tip
                self.cols.append(c1 if (tip and v[i][2] > 0.5) else c0)
                self.glow.append(glow)
        self.n += len(v)

    def build(self, name, material):
        if not self.verts:
            return None
        me = bpy.data.meshes.new(name)
        verts = np.concatenate(self.verts)
        me.from_pydata(verts.tolist(), [], self.faces)
        me.update()
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        ca.data.foreach_set('color', np.array(self.cols, dtype=np.float32).ravel())
        ga = me.color_attributes.new('Glow', 'FLOAT_COLOR', 'CORNER')
        g = np.array(self.glow, dtype=np.float32)
        ga.data.foreach_set('color', np.stack([g, g, g, np.ones_like(g)], 1).ravel())
        for p in me.polygons:
            p.use_smooth = False
        ob = bpy.data.objects.new(name, me)
        ob.data.materials.append(material)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def vcol_material(name, rough=0.85, glow_col=None, glow_k=0.0, noise=0.12, noise_scale=0.9):
    """Colour from the 'Col' attribute, broken up by a soft noise so big areas are not flat;
    optional glow (emission) where the 'Glow' attribute is set."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'Col'
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = noise_scale; nz.inputs['Detail'].default_value = 3
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    # brightness factor 1-noise .. 1+noise
    mp = nt.nodes.new('ShaderNodeMapRange')
    mp.inputs['To Min'].default_value = 1 - noise; mp.inputs['To Max'].default_value = 1 + noise
    nt.links.new(nz.outputs['Fac'], mp.inputs['Value'])
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
    sock(mul.inputs, 'Factor').default_value = 1.0
    nt.links.new(attr.outputs['Color'], sock(mul.inputs, 'A'))
    nt.links.new(sock(mp.outputs, 'Result'), sock(mul.inputs, 'B'))
    nt.links.new(sock(mul.outputs, 'Result'), bsdf.inputs['Base Color'])
    if glow_col:
        ga = nt.nodes.new('ShaderNodeAttribute'); ga.attribute_name = 'Glow'
        em = nt.nodes.new('ShaderNodeMath'); em.operation = 'MULTIPLY'; em.inputs[1].default_value = glow_k
        nt.links.new(ga.outputs['Fac'], em.inputs[0])
        bsdf.inputs['Emission Color'].default_value = lin(hexcol(glow_col))
        nt.links.new(em.outputs[0], bsdf.inputs['Emission Strength'])
    return m


# ---------------------------------------------------------------- themes

THEMES = {
    'sunny': dict(
        ground=['#86c95c', '#8fd165'], grout='#8f8068', edge='#e3dccd',
        path='cobble', path_cols=['#e0d2b4', '#d4c4a2', '#e9dcc2', '#c9b994', '#dccbaa'], kerb='stones', kerb_cols=['#9c8e76', '#93856e', '#a49680'],
        detail='grass', tuft=('#5aa640', '#c4f08c'), flowers=['#ffffff', '#fff27a', '#ffb0d0', '#ffffff', '#c9b8ff'],
    ),
    'neon': dict(
        ground=['#8a8fb4', '#969bc0'], grout='#3a3050', edge='#5b6276',
        path='plates', path_cols=['#7d78b0', '#8a84bc', '#736ea4'], kerb='glow', kerb_cols=['#ff4fd8'],
        detail='roof', glow='#ff4fd8',
    ),
    'junkyard': dict(
        ground=['#cdb07f', '#d6ba8a'], grout='#3a3632', edge='#9a8a70',
        path='plates', path_cols=['#8d8f94', '#7c7e84', '#9a9ca2', '#86766a'], kerb='beams', kerb_cols=['#5a4a3a', '#6a5440'],
        detail='dirt',
    ),
    'alien': dict(
        ground=['#8c6ccc', '#9776d4'], grout='#5a3a8a', edge='#5a3a90',
        path='cobble', path_cols=['#e9e0c8', '#d8ccb0', '#f2ead6', '#cfc2a2'], kerb='glow', kerb_cols=['#2fd0b0'],
        detail='moss', glow='#78ffc8',
    ),
    'lab': dict(
        ground=['#9aa6bc', '#8c99b0'], grout='#5a6478', edge='#ffd84a',
        path='tread', path_cols=['#c9d2e0', '#b8c2d2', '#d4dce8'], kerb='hazard', kerb_cols=['#ffd84a', '#2a2a30'],
        detail='panels', glow='#3df0ff',
    ),
}


def build(arena, team, rnd):
    T = THEMES[arena]
    P = Paths(team)
    y0, y1 = (0.0, RIVER_MIN) if team == 0 else (RIVER_MAX, H)
    bx = lambda x: x - W / 2
    by = lambda y: y - H / 2
    pick = lambda cols: hexcol(rnd.choice(cols))
    vary = lambda c, k=0.06: shade(c, (rnd.random() - 0.5) * 2 * k)

    ground = Batch()   # the floor (checker squares), grout under paths
    stuff = Batch()    # everything standing on the floor
    glow = Batch()     # emissive bits

    # 1) the floor: 1x1 checker squares (a little past the field so its edges get shadowed);
    #    under the paths the floor is the grout colour
    gc = [hexcol(c) for c in T['ground']]
    # past the field's far end, but not into the river
    for j in range(int(y0) - (2 if team == 0 else 0), int(y1) + (0 if team == 0 else 2)):
        for i in range(-2, int(W) + 2):
            cx, cy = i + 0.5, j + 0.5
            onp = P.inside(cx, cy, -0.35)
            col = hexcol(T['grout']) if onp else gc[(i + j) % 2]
            ground.add('box', (bx(cx), by(cy), -0.05), (1.0, 1.0, 0.1), col=col)
    # grout fill for squares only partly on the path
    for j in range(int(y0) * 4, int(y1) * 4):
        for i in range(int(W) * 4):
            cx, cy = (i + 0.5) / 4, (j + 0.5) / 4
            if P.inside(cx, cy) and not P.inside(math.floor(cx) + 0.5, math.floor(cy) + 0.5, -0.35):
                ground.add('box', (bx(cx), by(cy), -0.045), (0.25, 0.25, 0.1), col=hexcol(T['grout']))

    # 2) the field rim: a low wall just outside the field throws soft shadow onto the edge squares
    ec = hexcol(T['edge'])
    if not RIM:
        ec = None
    for x in ((-0.35, W + 0.35) if ec else ()):
        stuff.add('plate', (bx(x), by((y0 + y1) / 2), 0.15), (0.7, y1 - y0 + 1.4, 0.5), col=ec)
    far = y0 - 0.35 if team == 0 else y1 + 0.35
    if ec: stuff.add('plate', (0, by(far), 0.15), (W + 1.4, 0.7, 0.5), col=ec)
    near_river = y1 if team == 0 else y0
    if ec: stuff.add('plate', (0, by(near_river + (0.3 if team == 0 else -0.3)), -0.1), (W + 1.4, 0.6, 0.2), col=shade(ec, -0.3))

    # 3) the path surface
    pc = T['path_cols']
    if T['path'] == 'cobble':
        s = 0.56
        for j in range(int((y1 - y0 + 2) / (s * 0.86))):
            yy = y0 - 1 + j * s * 0.86
            off = (j % 2) * s / 2
            for i in range(int(W / s) + 2):
                xx = i * s + off + (rnd.random() - 0.5) * 0.06
                y2 = yy + (rnd.random() - 0.5) * 0.06
                if not P.inside(xx, y2, -0.05):
                    continue
                k = 0.9 + rnd.random() * 0.1
                stuff.add('stone', (bx(xx), by(y2), 0.0), (s * k, s * k * (0.82 + rnd.random() * 0.12), 0.1 + rnd.random() * 0.03),
                          rot_z=(rnd.random() - 0.5) * 0.5, col=vary(pick(pc)), tilt=((rnd.random() - 0.5) * 0.08, (rnd.random() - 0.5) * 0.08))
    else:
        s = 0.95 if T['path'] != 'tread' else 1.0
        for j in range(int((y1 - y0 + 2) / s) + 1):
            for i in range(int(W / s) + 1):
                xx, yy = (i + 0.5) * s, y0 - 1 + (j + 0.5) * s
                if not P.inside(xx, yy, 0.2):
                    continue
                # cut the plate to the path: keep only the quarters that are on it
                for qx in (-0.25, 0.25):
                    for qy in (-0.25, 0.25):
                        px_, py_ = xx + qx * s, yy + qy * s
                        if not P.inside(px_, py_, -0.02):
                            continue
                        col = vary(pick(pc), 0.04) if (qx, qy) == (-0.25, -0.25) else None
                        stuff.add('plate', (bx(px_), by(py_), 0.0), (s * 0.5 - 0.02, s * 0.5 - 0.02, 0.1),
                                  col=col or vary(hexcol(pc[(i * 7 + j * 3) % len(pc)]), 0.03))
                # rivets at the plate corners, and tread bumps on lab plates
                if T['path'] in ('plates', 'tread'):
                    for cx_, cy_ in ((-0.38, -0.38), (0.38, -0.38), (-0.38, 0.38), (0.38, 0.38)):
                        if P.inside(xx + cx_ * s, yy + cy_ * s, -0.05):
                            stuff.add('rivet', (bx(xx + cx_ * s), by(yy + cy_ * s), 0.06), (0.07, 0.07, 0.03), col=shade(hexcol(T['grout']), 0.25))
                if T['path'] == 'tread':
                    for a in range(4):
                        for b in range(4):
                            tx, ty = xx + (a - 1.5) * 0.22 * s, yy + (b - 1.5) * 0.22 * s
                            if P.inside(tx, ty, -0.05):
                                stuff.add('box', (bx(tx), by(ty), 0.055), (0.13, 0.035, 0.02), rot_z=(math.pi / 4) * (1 if (a + b) % 2 else -1),
                                          col=shade(hexcol(pc[0]), 0.12))

    # 4) kerbs along the edge of the paths
    kc = T['kerb_cols']
    for k, (x, y, a) in enumerate(P.outline(0.26 if T['kerb'] != 'beams' else 0.5)):
        if T['kerb'] == 'stones':
            stuff.add('stone', (bx(x), by(y), 0.02), (0.32, 0.26, 0.26), rot_z=a + (rnd.random() - 0.5) * 0.2, col=vary(pick(kc), 0.04))
        elif T['kerb'] == 'beams':
            stuff.add('plate', (bx(x), by(y), 0.02), (0.52, 0.16, 0.14), rot_z=a, col=vary(pick(kc), 0.08))
        elif T['kerb'] == 'hazard':
            stuff.add('plate', (bx(x), by(y), 0.02), (0.27, 0.16, 0.1), rot_z=a, col=hexcol(kc[k % 2]))
        else:  # glowing strip
            glow.add('plate', (bx(x), by(y), 0.0), (0.28, 0.09, 0.08), rot_z=a, col=hexcol(kc[0]), glow=1.0)

    # 5) the surface detail off the paths
    area = [(x, y) for x, y in ((rnd.uniform(0, W), rnd.uniform(y0, y1)) for _ in range(int(W * (y1 - y0) * 14)))]
    off = [(x, y) for x, y in area if not P.inside(x, y, 0.12)]
    d = T['detail']
    if d == 'grass':
        dark, light = hexcol(T['tuft'][0]), hexcol(T['tuft'][1])
        # tufts everywhere off the paths, and a thicker fringe that hangs over the path edges
        fringe = [(x + math.cos(a + math.pi / 2) * 0.1, y + math.sin(a + math.pi / 2) * 0.1) for x, y, a in P.outline(0.3)]
        fringe = [(x, y) for x, y in fringe if 0 < x < W]
        # a few bigger clumps (fine tufts everywhere turn into grey noise at the battle camera's scale),
        # and a fringe that hangs over the path edges
        clumps = off[: int(W * (y1 - y0) * 0.22)]
        for x, y in clumps:
            for _ in range(6):
                fx, fy = x + (rnd.random() - 0.5) * 0.4, y + (rnd.random() - 0.5) * 0.35
                if P.inside(fx, fy, 0.08):
                    continue
                sz = 0.16 + rnd.random() * 0.1
                stuff.add('tuft', (bx(fx), by(fy), 0.0), (sz, sz, 0.12 + rnd.random() * 0.08), rot_z=rnd.random() * 6.3,
                          col=shade(dark, (rnd.random() - 0.5) * 0.1), tip=shade(light, (rnd.random() - 0.5) * 0.1))
        for x, y in fringe:
            sz = 0.14 + rnd.random() * 0.08
            stuff.add('tuft', (bx(x), by(y), 0.0), (sz, sz, 0.1 + rnd.random() * 0.06), rot_z=rnd.random() * 6.3,
                      col=shade(dark, (rnd.random() - 0.5) * 0.1), tip=shade(light, (rnd.random() - 0.5) * 0.1))
        # clover patches: clumps of round leaves a shade darker than the grass
        for x, y in off[int(len(off) * 0.5): int(len(off) * 0.5) + int(W * (y1 - y0) * 0.08)]:
            for _ in range(9):
                fx, fy = x + (rnd.random() - 0.5) * 0.7, y + (rnd.random() - 0.5) * 0.6
                if not P.inside(fx, fy, 0.1):
                    stuff.add('bump', (bx(fx), by(fy), 0.03), (0.12, 0.12, 0.05), col=shade(dark, 0.25 + rnd.random() * 0.15))
        for x, y in off[int(len(off) * 0.75): int(len(off) * 0.75) + int(W * (y1 - y0) * 0.12)]:
            col = pick(T['flowers'])
            for _ in range(5):
                fx, fy = x + (rnd.random() - 0.5) * 0.35, y + (rnd.random() - 0.5) * 0.25
                if P.inside(fx, fy, 0.1):
                    continue
                stuff.add('bump', (bx(fx), by(fy), 0.07), (0.075, 0.075, 0.035), col=col)
                stuff.add('bump', (bx(fx), by(fy), 0.085), (0.03, 0.03, 0.02), col=hexcol('#ffcf3a'))
    elif d == 'dirt':
        for x, y in off[: int(len(off) * 0.22)]:
            sz = 0.05 + rnd.random() ** 2 * 0.16
            stuff.add('pebble', (bx(x), by(y), 0.0), (sz, sz * 0.8, sz * 0.55), rot_z=rnd.random() * 6.3,
                      col=vary(pick(['#b9a582', '#a08c6a', '#c8b896', '#8a7656']), 0.1))
        for x, y in off[int(len(off) * 0.22): int(len(off) * 0.22) + int(W * (y1 - y0) * 0.05)]:
            r = 0.3 + rnd.random() * 0.45   # oil stains
            stuff.add('disc', (bx(x), by(y), 0.004), (r, r * 0.75, 1), rot_z=rnd.random() * 3, col=hexcol('#3a3430'))
        for x, y in off[-int(W * (y1 - y0) * 0.04):]:
            stuff.add('rivet', (bx(x), by(y), 0.02), (0.11, 0.11, 0.05), col=hexcol('#6a6a70'))  # lost bolts
    elif d == 'moss':
        for x, y in off[: int(len(off) * 0.45)]:
            sz = 0.08 + rnd.random() * 0.12
            stuff.add('bump', (bx(x), by(y), 0.0), (sz, sz, sz * 0.5),
                      col=vary(pick(['#6a44a8', '#7a54b8', '#a888e0', '#5a3a98', '#b49ae8']), 0.06))
        # glowing veins: short random walks
        for _ in range(int(W * (y1 - y0) * 0.035)):
            x, y = rnd.uniform(0, W), rnd.uniform(y0, y1)
            a = rnd.random() * 6.3
            for _ in range(8):
                nx, ny = x + math.cos(a) * 0.28, y + math.sin(a) * 0.28
                if P.inside(nx, ny, 0.1) or not (0 < nx < W and y0 < ny < y1):
                    break
                glow.add('box', (bx((x + nx) / 2), by((y + ny) / 2), 0.0), (0.3, 0.05, 0.03), rot_z=a, col=hexcol('#78ffc8'), glow=1.0)
                x, y, a = nx, ny, a + (rnd.random() - 0.5) * 1.2
            glow.add('bump', (bx(x), by(y), 0.02), (0.1, 0.1, 0.06), col=hexcol('#a0ff78'), glow=1.0)
    elif d == 'roof':
        # concrete slabs (2x2 squares) with tar seams, a few puddles
        for j in range(int(y0) - 1, int(y1) + 1, 2):
            for i in range(-1, int(W) + 1, 2):
                cx, cy = i + 1.0, j + 1.0
                if P.inside(cx, cy, -0.6):
                    continue
                stuff.add('plate', (bx(cx), by(cy), -0.03), (1.94, 1.94, 0.08), col=vary(gc[((i + j) // 2) % 2], 0.04),
                          tilt=((rnd.random() - 0.5) * 0.01, (rnd.random() - 0.5) * 0.01))
        for x, y in off[: int(W * (y1 - y0) * 0.03)]:
            r = 0.35 + rnd.random() * 0.5
            stuff.add('disc', (bx(x), by(y), 0.016), (r * 1.4, r, 1), rot_z=rnd.random() * 3, col=hexcol(rnd.choice(['#5a4a90', '#6a3a8a', '#3a5a9a'])))
        for x, y in off[-int(W * (y1 - y0) * 0.02):]:   # little roof vents
            stuff.add('plate', (bx(x), by(y), 0.04), (0.32, 0.32, 0.12), col=hexcol('#6a7090'))
            stuff.add('box', (bx(x), by(y), 0.11), (0.22, 0.04, 0.02), col=hexcol('#3a3a58'))
    elif d == 'panels':
        for j in range(int(y0) - 1, int(y1) + 1, 2):
            for i in range(-1, int(W) + 1, 2):
                cx, cy = i + 1.0, j + 1.0
                if P.inside(cx, cy, -0.6):
                    continue
                stuff.add('plate', (bx(cx), by(cy), -0.03), (1.95, 1.95, 0.08), col=vary(gc[((i + j) // 2) % 2], 0.02))
                for sx, sy in ((-0.82, -0.82), (0.82, -0.82), (-0.82, 0.82), (0.82, 0.82)):
                    if not P.inside(cx + sx, cy + sy, 0.05):
                        stuff.add('rivet', (bx(cx + sx), by(cy + sy), 0.03), (0.07, 0.07, 0.03), col=hexcol('#6a7690'))
        for x, y in off[: int(W * (y1 - y0) * 0.015)]:   # vent grilles
            x, y = math.floor(x / 2) * 2 + 1, math.floor(y / 2) * 2 + 1
            if P.inside(x, y, 1.1):
                continue
            stuff.add('plate', (bx(x), by(y), 0.02), (0.9, 0.55, 0.06), col=hexcol('#3a4458'))
            for k in range(5):
                stuff.add('box', (bx(x - 0.32 + k * 0.16), by(y), 0.06), (0.05, 0.44, 0.03), col=hexcol('#a0b0c8'))

    mats = {
        'ground': vcol_material('ground', noise=0.1 if d in ('grass', 'dirt', 'moss') else 0.04, noise_scale=0.35),
        'stuff': vcol_material('stuff', noise=0.08, noise_scale=1.3),
        'glow': vcol_material('glow', glow_col=T.get('glow', '#ffffff'), glow_k=1.4, noise=0.0),
    }
    ground.build('ground', mats['ground'])
    stuff.build('stuff', mats['stuff'])
    glow.build('glow', mats['glow'])
    return y0, y1


# ---------------------------------------------------------------- lighting and render

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(px, y0, y1, samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.device = 'CPU'
    sc.render.resolution_x = int(W * px)
    sc.render.resolution_y = int((y1 - y0) * px)
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'   # flat ground in open sky renders at its own colour
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    # sky: soft even light (gives the ambient occlusion); sun: the game's light direction, weak,
    # so the in-game lighting is not doubled but the little contact shadows fall the right way
    world = bpy.data.worlds.new('w'); sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.5
    sun_d = Vector((-9, -14, 26)).normalized()
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 0.85; sun.angle = math.radians(6)
    so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
    so.rotation_euler = sun_d.to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = W
    cam.sensor_fit = 'HORIZONTAL'
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co)
    co.location = (0, (y0 + y1) / 2 - H / 2, 30)
    sc.camera = co


PACK = r'''
import sys
from PIL import Image, ImageEnhance
src, sat = sys.argv[1], float(sys.argv[2])
im = ImageEnhance.Color(Image.open(src).convert('RGB')).enhance(sat)
im.save(src[:-4] + '.webp', 'WEBP', quality=86, method=6)
'''


def pack(png, sat):
    """Saturation lift (the bake's soft sky light greys colours a little) and WebP, using the
    system Python's Pillow (Blender's Python has none). The PNG is removed afterwards."""
    import subprocess
    subprocess.run(['python3', '-c', PACK, png, str(sat)], check=True)
    os.remove(png)


def main():
    args = sys.argv[1:]
    which = args[0] if args else 'sunny'
    samples = int(args[args.index('--samples') + 1]) if '--samples' in args else 48
    px = int(args[args.index('--px') + 1]) if '--px' in args else 64
    arenas = list(THEMES) if which == 'all' else [which]
    os.makedirs(OUT, exist_ok=True)
    for arena in arenas:
        for team, name in ((0, 'blue'), (1, 'red')):
            clear()
            rnd = random.Random(f'{arena}-{team}')
            y0, y1 = build(arena, team, rnd)
            setup_render(px, y0, y1, samples)
            path = os.path.join(OUT, f'{arena}-field-{name}.png')
            bpy.context.scene.render.filepath = path
            bpy.ops.render.render(write_still=True)
            pack(path, THEMES[arena].get('sat', 1.15))
            print('[field] wrote', path.replace('.png', '.webp'), flush=True)


if __name__ == '__main__':
    main()
