"""Look targets, round 2: the game's real layout (2 straight lanes, river with one bridge per lane,
3 towers a side), textured ground (no checkerboard), modelled props, bright readable troops.

  python poster2.py <arena> [--scale 0.5] [--samples 64]
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import poster as P  # noqa: E402

W, H, HERE = P.W, P.H, P.HERE
b, add, hexc, sock = P.b, P.add, P.hexc, P.sock
LANES = (5.8, 23.2)          # sim x of the two lanes (and bridges)
LANE_W = 2.7
RIVER = 1.25                 # half-width of the river band (Blender y)

# ------------------------------------------------------------------ kit: batched geometry per material

class Kit:
    """collects shapes into one bmesh per material, then makes one object per material"""
    def __init__(self, name):
        self.name, self.bms, self.mats, self.smooth, self.bevel = name, {}, {}, {}, {}

    def m(self, key, color, rough=0.6, metal=0.0, emit=None, emit_k=0.0, smooth=False, bevel=0.0):
        if key not in self.mats:
            self.mats[key] = P.mat(f'{self.name}_{key}', color, rough=rough, metal=metal, emit=emit, emit_k=emit_k)
            self.bms[key] = bmesh.new(); self.smooth[key] = smooth; self.bevel[key] = bevel
        return key

    def _put(self, key, verts, M):
        bmesh.ops.transform(self.bms[key], matrix=M, verts=verts)

    @staticmethod
    def M(c, size=(1, 1, 1), rz=0.0, rx=0.0, ry=0.0):
        return (Matrix.Translation(c) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
                @ Matrix.Diagonal((*size, 1)))

    def box(self, key, c, size, rz=0.0, rx=0.0, ry=0.0):
        r = bmesh.ops.create_cube(self.bms[key], size=1)
        self._put(key, r['verts'], self.M(c, size, rz, rx, ry))

    def cyl(self, key, c, r, h, seg=16, rz=0.0, rx=0.0, ry=0.0, r2=None):
        res = bmesh.ops.create_cone(self.bms[key], cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
        self._put(key, res['verts'], self.M(c, (1, 1, 1), rz, rx, ry))

    def ball(self, key, c, r, scale=(1, 1, 1), sub=2, rz=0.0):
        res = bmesh.ops.create_icosphere(self.bms[key], subdivisions=sub, radius=r)
        self._put(key, res['verts'], self.M(c, scale, rz))

    def ring(self, key, c, R, r, seg=24, seg2=8, rx=0.0, ry=0.0, rz=0.0):
        bm = self.bms[key]; vs = []
        for i in range(seg):
            a = i / seg * math.tau
            for j in range(seg2):
                t = j / seg2 * math.tau
                vs.append(bm.verts.new(((R + r * math.cos(t)) * math.cos(a), (R + r * math.cos(t)) * math.sin(a), r * math.sin(t))))
        bm.verts.index_update()
        for i in range(seg):
            for j in range(seg2):
                a, b_, c_, d = i * seg2 + j, ((i + 1) % seg) * seg2 + j, ((i + 1) % seg) * seg2 + (j + 1) % seg2, i * seg2 + (j + 1) % seg2
                bm.faces.new((vs[a], vs[b_], vs[c_], vs[d]))
        self._put(key, vs, self.M(c, (1, 1, 1), rz, rx, ry))

    def done(self):
        for k, bm in self.bms.items():
            if self.bevel[k]:
                bmesh.ops.bevel(bm, geom=list(bm.edges), offset=self.bevel[k], segments=2, affect='EDGES', clamp_overlap=True)
            P.obj_from_bm(f'{self.name}_{k}', bm, self.mats[k], smooth=self.smooth[k])


# ------------------------------------------------------------------ ground: textured, no squares

def ground_mat(name, T):
    """noise-blended two-tone ground, worn patches, speckle and bump"""
    G = T['ground']
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']; N = nt.nodes.new; L = nt.links.new
    bs.inputs['Roughness'].default_value = G.get('rough', 0.9)
    tc = N('ShaderNodeTexCoord')
    def noise(scale, detail=4, rough=0.55):
        n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough; L(tc.outputs['Object'], n.inputs['Vector']); return n
    def ramp(fac, stops):
        r = N('ShaderNodeValToRGB'); L(fac, r.inputs['Fac'])
        el = r.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (pos, col) in zip(el, stops):
            e.position = pos; e.color = hexc(col)
        return r.outputs['Color']
    def mix(a, b_, fac):
        mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'
        L(fac, sock(mx.inputs, 'Factor')); L(a, sock(mx.inputs, 'A')); L(b_, sock(mx.inputs, 'B'))
        return sock(mx.outputs, 'Result')
    big = noise(0.09, 3)
    base = ramp(big.outputs['Fac'], [(0.35, G['c0']), (0.65, G['c1'])])
    mid = noise(0.6, 5)
    base = mix(base, ramp(mid.outputs['Fac'], [(0.3, G['c0']), (0.7, G['c2'])]), mid.outputs['Fac'])
    worn = noise(0.22, 6)
    wm = N('ShaderNodeMapRange'); L(worn.outputs['Fac'], wm.inputs['Value'])
    wm.inputs['From Min'].default_value = G.get('worn_at', 0.6); wm.inputs['From Max'].default_value = G.get('worn_at', 0.6) + 0.05
    wcol = N('ShaderNodeRGB'); wcol.outputs[0].default_value = hexc(G['worn'])
    base = mix(base, wcol.outputs[0], wm.outputs['Result'])
    fine = noise(9.0, 2)
    sp = N('ShaderNodeMapRange'); L(fine.outputs['Fac'], sp.inputs['Value']); sp.inputs['To Min'].default_value = 0.86; sp.inputs['To Max'].default_value = 1.12
    mul = N('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; sock(mul.inputs, 'Factor').default_value = 1
    L(base, sock(mul.inputs, 'A')); L(sp.outputs['Result'], sock(mul.inputs, 'B'))
    L(sock(mul.outputs, 'Result'), bs.inputs['Base Color'])
    bump = N('ShaderNodeBump'); bump.inputs['Strength'].default_value = G.get('bump', 0.35)
    L(fine.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], bs.inputs['Normal'])
    if G.get('wet'):   # shiny puddles in the worn patches (neon rooftop)
        rr = N('ShaderNodeMapRange'); L(wm.outputs['Result'], rr.inputs['Value']); rr.inputs['To Min'].default_value = G.get('rough', 0.9); rr.inputs['To Max'].default_value = 0.08
        L(rr.outputs['Result'], bs.inputs['Roughness'])
    return m


def ground(T):
    m = ground_mat('field', T)
    for side in (-1, 1):
        y0, y1 = (RIVER - 0.05, H / 2 + 0.6) if side > 0 else (-H / 2 - 0.6, -RIVER + 0.05)
        o = add('primitive_plane_add', size=1, location=(0, (y0 + y1) / 2, 0))
        o.scale = (W + 1.2, y1 - y0, 1); o.data.materials.append(m)


def in_lane(x, y, pad=0.0):
    sx = x + W / 2
    return any(abs(sx - lx) < LANE_W / 2 + pad for lx in LANES)


TOWERS = [(0, 'main', 14.5, 4.75), (0, 'side', 5.8, 10.2), (0, 'side', 23.2, 10.2),
          (1, 'main', 14.5, 47.25), (1, 'side', 5.8, 41.8), (1, 'side', 23.2, 41.8)]


def near_tower(x, y, pad=0.0):
    for _, kind, tx, ty in TOWERS:
        cx, cy = b(tx, ty)
        if math.hypot(x - cx, y - cy) < (2.7 if kind == 'main' else 2.1) + pad:
            return True
    return False


def ground_detail(T, rnd):
    """tufts / pebbles / stains on the field, kept off the lanes and pads"""
    D = T['detail']; k = Kit('gd')
    for i, c in enumerate(D.get('tuft', [])):
        k.m(f't{i}', c, rough=0.8)
    k.m('peb', D.get('pebble', '#8a8478'), rough=0.85, smooth=True)
    if D.get('glow_tip'):
        k.m('tip', D['glow_tip'], rough=0.4, emit=D['glow_tip'], emit_k=2.5, smooth=True)
    n_tuft = D.get('tufts', 900)
    for _ in range(n_tuft):
        x, y = rnd.uniform(-W / 2 + 0.3, W / 2 - 0.3), rnd.uniform(-H / 2 + 0.3, H / 2 - 0.3)
        if abs(y) < RIVER + 0.4 or in_lane(x, y, 0.2) or near_tower(x, y):
            continue
        key = f't{rnd.randrange(len(D["tuft"]))}'
        bm = k.bms[key]
        for j in range(rnd.randint(4, 7)):   # a tuft: thin leaning blades
            a = rnd.random() * math.tau; h = rnd.uniform(0.14, 0.3) * D.get('tuft_h', 1.0)
            bx, by = x + math.cos(a) * 0.05, y + math.sin(a) * 0.05
            lean = Vector((math.cos(a), math.sin(a), 0)) * h * 0.45
            w_ = 0.035
            v1 = bm.verts.new((bx - math.sin(a) * w_, by + math.cos(a) * w_, 0.0))
            v2 = bm.verts.new((bx + math.sin(a) * w_, by - math.cos(a) * w_, 0.0))
            v3 = bm.verts.new((bx + lean.x, by + lean.y, h))
            bm.faces.new((v1, v2, v3))
            if D.get('glow_tip') and j == 0 and rnd.random() < 0.5:
                k.ball('tip', (bx + lean.x, by + lean.y, h), 0.035, sub=1)
        bm.verts.index_update()
    for _ in range(D.get('pebbles', 260)):
        x, y = rnd.uniform(-W / 2 + 0.3, W / 2 - 0.3), rnd.uniform(-H / 2 + 0.3, H / 2 - 0.3)
        if abs(y) < RIVER + 0.3 or in_lane(x, y, 0.1) or near_tower(x, y):
            continue
        r = rnd.uniform(0.05, 0.14)
        k.ball('peb', (x, y, r * 0.15), r, (1, rnd.uniform(0.7, 1.0), 0.45), sub=1, rz=rnd.random() * 3)
    if D.get('flowers'):
        for i, c in enumerate(D['flowers']):
            k.m(f'f{i}', c, rough=0.6, smooth=True)
        for _ in range(D.get('n_flowers', 120)):
            x, y = rnd.uniform(-W / 2 + 0.4, W / 2 - 0.4), rnd.uniform(-H / 2 + 0.4, H / 2 - 0.4)
            if abs(y) < RIVER + 0.5 or in_lane(x, y, 0.3) or near_tower(x, y):
                continue
            key = f'f{rnd.randrange(len(D["flowers"]))}'
            for j in range(5):
                a = j / 5 * math.tau
                k.ball(key, (x + math.cos(a) * 0.06, y + math.sin(a) * 0.06, 0.12), 0.05, (1, 1, 0.5), sub=1)
    if D.get('stains'):   # oil / scorch stains: flat dark blobs
        k.m('stain', D['stains'], rough=0.25)
        for _ in range(28):
            x, y = rnd.uniform(-W / 2 + 1, W / 2 - 1), rnd.uniform(-H / 2 + 1, H / 2 - 1)
            if abs(y) < RIVER + 0.6 or in_lane(x, y) or near_tower(x, y):
                continue
            for j in range(3):
                k.cyl('stain', (x + rnd.uniform(-0.3, 0.3), y + rnd.uniform(-0.3, 0.3), 0.004), rnd.uniform(0.25, 0.6), 0.004, seg=20)
    if D.get('bolts'):    # floor fixtures: bolted hatches and grates
        k.m('hatch', D['bolts'], rough=0.4, metal=0.6, bevel=0.02)
        k.m('bolt', '#c8ccd4', rough=0.3, metal=0.8)
        for _ in range(30):
            x, y = rnd.uniform(-W / 2 + 1, W / 2 - 1), rnd.uniform(-H / 2 + 1, H / 2 - 1)
            if abs(y) < RIVER + 0.8 or in_lane(x, y, 0.4) or near_tower(x, y, 0.4):
                continue
            s = rnd.uniform(0.5, 0.9)
            k.box('hatch', (x, y, 0.015), (s, s, 0.03))
            for dx in (-1, 1):
                for dy in (-1, 1):
                    k.cyl('bolt', (x + dx * s * 0.4, y + dy * s * 0.4, 0.035), 0.035, 0.02, seg=8)
    k.done()


def lanes(T, rnd):
    """two straight paved lanes, one per bridge, full length; kerb edges; a few cracked pavers"""
    Ln = T['lane']; k = Kit('lane')
    cols = Ln['cols']
    for i, c in enumerate(cols):
        k.m(f'p{i}', c, rough=Ln.get('rough', 0.8), metal=Ln.get('metal', 0.0), bevel=Ln.get('bevel', 0.045))
    k.m('kerb', Ln['kerb'], rough=0.8, bevel=0.04)
    if Ln.get('glow'):
        k.m('glow', Ln['glow'], rough=0.3, emit=Ln['glow'], emit_k=Ln.get('glow_k', 4.0))
    if Ln.get('rivets'):
        k.m('rivet', '#d0d4dc', rough=0.3, metal=0.8)
    if Ln.get('hazard'):
        k.m('hz0', '#ffd23a', rough=0.6, bevel=0.02); k.m('hz1', '#24242a', rough=0.6, bevel=0.02)
    pw, ph = Ln.get('paver', (0.55, 0.42))
    for lx in LANES:
        cx = lx - W / 2
        inner = LANE_W - 0.4
        for half in (-1, 1):
            y0, y1 = (-H / 2 + 0.05, -RIVER - 0.1) if half < 0 else (RIVER + 0.1, H / 2 - 0.05)
            y, row = y0, 0
            while y < y1 - 0.05:
                hh = min(ph, y1 - y)
                x = cx - inner / 2 - (pw / 2 if row % 2 else 0)
                while x < cx + inner / 2 - 0.05:
                    xa, xb = max(x, cx - inner / 2), min(x + pw, cx + inner / 2)
                    if xb - xa > 0.08:
                        key = f'p{rnd.randrange(len(cols))}'
                        top = 0.06 + rnd.uniform(-0.012, 0.012)
                        gap = Ln.get('gap', 0.05)
                        if rnd.random() < Ln.get('crack', 0.07):   # cracked: two pieces with a gap
                            cut = rnd.uniform(0.35, 0.65)
                            xm = xa + (xb - xa) * cut
                            k.box(key, ((xa + xm) / 2, y + hh / 2, top / 2), (xm - xa - gap - 0.03, hh - gap, top), rz=rnd.uniform(-0.04, 0.04))
                            k.box(key, ((xm + xb) / 2, y + hh / 2, top / 2 - 0.01), (xb - xm - gap - 0.03, hh - gap, top - 0.02), rz=rnd.uniform(-0.04, 0.04))
                        else:
                            k.box(key, ((xa + xb) / 2, y + hh / 2, top / 2), (xb - xa - gap, hh - gap, top), rz=rnd.uniform(-0.02, 0.02))
                        if Ln.get('rivets') and xb - xa > pw * 0.8:
                            for dx in (-1, 1):
                                for dy in (-1, 1):
                                    k.cyl('rivet', ((xa + xb) / 2 + dx * (xb - xa) * 0.38, y + hh / 2 + dy * hh * 0.36, top + 0.008), 0.03, 0.02, seg=8)
                    x += pw
                y += ph; row += 1
            # kerbs along both edges (hazard stripes on the lab, glow strips on neon / alien)
            for side in (-1, 1):
                kx = cx + side * (LANE_W / 2 - 0.1)
                yy = y0
                i = 0
                while yy < y1 - 0.05:
                    l = min(rnd.uniform(0.7, 1.1), y1 - yy)
                    key = (f'hz{i % 2}' if Ln.get('hazard') else 'kerb')
                    k.box(key, (kx, yy + l / 2, 0.06), (0.2, l - 0.04, 0.12))
                    yy += l; i += 1
                if Ln.get('glow'):
                    k.box('glow', (kx - side * 0.16, (y0 + y1) / 2, 0.075), (0.05, y1 - y0, 0.02))
    # paved pads under all six towers
    for _, kind, tx, ty in TOWERS:
        cx, cy = b(tx, ty)
        R = 2.6 if kind == 'main' else 2.0
        rings = int(R / 0.45)
        for ri in range(rings):
            r0, r1 = ri * R / rings, (ri + 1) * R / rings
            n = max(1, int(math.tau * (r0 + r1) / 2 / 0.55))
            off = rnd.random()
            for j in range(n):
                a0, a1 = (j + off) / n * math.tau, (j + 1 + off) / n * math.tau
                am, rm = (a0 + a1) / 2, (r0 + r1) / 2
                if ri == 0:
                    k.cyl(f'p{rnd.randrange(len(cols))}', (cx, cy, 0.04), r1 - 0.03, 0.08, seg=12)
                    break
                k.box(f'p{rnd.randrange(len(cols))}', (cx + math.cos(am) * rm, cy + math.sin(am) * rm, 0.04),
                      (r1 - r0 - 0.05, rm * (a1 - a0) - 0.05, 0.08 + rnd.uniform(-0.01, 0.01)), rz=am)
        k.ring('kerb', (cx, cy, 0.05), R + 0.12, 0.13, seg=48, seg2=8)
    k.done()


# ------------------------------------------------------------------ modelled props

def p_tree(k, rnd, x, y, z, h, T):
    P.place_glb('tree', (x, y, z), h, yaw=rnd.random() * math.tau)


def p_rock(k, rnd, x, y, z, h, T):
    P.place_glb('rock-cluster', (x, y, z), h, yaw=rnd.random() * math.tau)


def p_bush(k, rnd, x, y, z, s, T):
    key = k.m(f'bush{rnd.randrange(3)}', rnd.choice(T['hedge']), rough=0.85, smooth=True)
    for i in range(3):
        rr = s * rnd.uniform(0.7, 1.0)
        k.ball(key, (x + rnd.uniform(-0.4, 0.4) * s, y + rnd.uniform(-0.4, 0.4) * s, z + rr * 0.55), rr, (1, 1, 0.82), sub=2)
    if T.get('flowers') and rnd.random() < 0.5:
        fk = k.m(f'fl{rnd.randrange(3)}', rnd.choice(T['flowers']), rough=0.6, smooth=True)
        for j in range(6):
            a = rnd.random() * math.tau
            k.ball(fk, (x + math.cos(a) * s * 0.6, y + math.sin(a) * s * 0.6, z + s * 0.95), 0.08, sub=1)


def p_fence(k, rnd, x, y, z, s, T):     # wooden picket section
    wood = k.m('wood', '#a8743e', rough=0.8, bevel=0.015)
    for i in range(5):
        k.box(wood, (x + (i - 2) * 0.28, y, z + 0.4), (0.12, 0.08, 0.8))
    for zz in (0.25, 0.6):
        k.box(wood, (x, y + 0.06, z + zz), (1.4, 0.06, 0.1))


def p_ac(k, rnd, x, y, z, s, T):       # rooftop AC unit with fan and louvres
    body = k.m('acbody', '#b9bfd0', rough=0.5, metal=0.3, bevel=0.04)
    dark = k.m('acdark', '#2a2a36', rough=0.6)
    fan = k.m('acfan', '#5a5f70', rough=0.4, metal=0.5)
    rz = rnd.choice((0, math.pi / 2))
    k.box(body, (x, y, z + 0.45 * s), (1.3 * s, 1.0 * s, 0.9 * s), rz=rz)
    k.cyl(dark, (x, y, z + 0.91 * s), 0.38 * s, 0.03, seg=24)
    for i in range(4):
        k.box(fan, (x, y, z + 0.93 * s), (0.66 * s, 0.09 * s, 0.02), rz=i * math.pi / 4 + rnd.random())
    k.ring(fan, (x, y, z + 0.93 * s), 0.38 * s, 0.03, seg=24, seg2=6)
    for i in range(5):
        k.box(dark, (x + math.sin(rz) * 0.51 * s, y - math.cos(rz) * 0.51 * s, z + (0.15 + i * 0.13) * s), (1.1 * s, 0.03, 0.05), rz=rz)


def p_watertower(k, rnd, x, y, z, s, T):
    wood = k.m('wtwood', '#7a5236', rough=0.85)
    band = k.m('wtband', '#3a3a44', rough=0.5, metal=0.6)
    leg = k.m('wtleg', '#4a4a56', rough=0.5, metal=0.5)
    for dx in (-1, 1):
        for dy in (-1, 1):
            k.cyl(leg, (x + dx * 0.7 * s, y + dy * 0.7 * s, z + 1.0 * s), 0.07 * s, 2.0 * s, seg=8)
    k.box(leg, (x, y, z + 1.0 * s), (1.6 * s, 0.06, 0.06), rz=0.0)
    k.box(leg, (x, y, z + 1.0 * s), (0.06, 1.6 * s, 0.06))
    k.cyl(wood, (x, y, z + 2.8 * s), 1.0 * s, 1.6 * s, seg=24)
    for zz in (2.2, 2.8, 3.4):
        k.cyl(band, (x, y, z + zz * s), 1.03 * s, 0.07 * s, seg=24)
    k.cyl(band, (x, y, z + 3.9 * s), 1.15 * s, 0.7 * s, seg=24, r2=0.05)


def p_vent(k, rnd, x, y, z, s, T):
    m_ = k.m('vent', '#9aa0b0', rough=0.4, metal=0.6, smooth=True)
    k.cyl(m_, (x, y, z + 0.35 * s), 0.18 * s, 0.7 * s, seg=16)
    k.cyl(m_, (x, y, z + 0.78 * s), 0.34 * s, 0.12 * s, seg=16, r2=0.1 * s)


def p_neonsign(k, rnd, x, y, z, s, T):
    frame = k.m('nsframe', '#26233a', rough=0.5, bevel=0.03)
    g = rnd.choice(T['glows'])
    lit = k.m('ns' + g, g, rough=0.3, emit=g, emit_k=7.0, smooth=True)
    for dx in (-0.8, 0.8):
        k.cyl(frame, (x + dx * s, y, z + 0.8 * s), 0.05 * s, 1.6 * s, seg=8)
    k.box(frame, (x, y, z + 2.0 * s), (2.2 * s, 0.15 * s, 1.0 * s))
    # glowing tube shapes: a lightning zig-zag and a ring
    pts = [(-0.8, 1.7), (-0.4, 2.3), (-0.1, 1.8), (0.2, 2.3)]
    for (ax, az), (bx_, bz) in zip(pts, pts[1:]):
        L = math.hypot(bx_ - ax, bz - az)
        k.cyl(lit, (x + (ax + bx_) / 2 * s, y - 0.1 * s, z + (az + bz) / 2 * s), 0.045 * s, L * s, seg=8, ry=math.atan2(bx_ - ax, bz - az))
    k.ring(lit, (x + 0.6 * s, y - 0.1 * s, z + 2.0 * s), 0.28 * s, 0.045 * s, seg=24, seg2=6, rx=math.pi / 2)


def p_building(k, rnd, x, y, z, s, T):
    """a city block below the roof: setbacks, a ledge, a grid of windows (some lit), roof kit"""
    wall = k.m(f'bw{rnd.randrange(2)}', rnd.choice(T['bld']), rough=0.75, bevel=0.06)
    ledge = k.m('bledge', '#4a4566', rough=0.6, bevel=0.03)
    dark = k.m('bwin', '#1a1830', rough=0.2)
    w, d = rnd.uniform(3.0, 4.6), rnd.uniform(3.0, 4.4)
    hh = s * rnd.uniform(1.6, 2.6)
    base = z - 6.0
    k.box(wall, (x, y, base + hh / 2), (w, d, hh))
    k.box(ledge, (x, y, base + hh + 0.08), (w + 0.25, d + 0.25, 0.16))
    top = base + hh + 0.16
    if rnd.random() < 0.6:
        k.box(wall, (x + w * 0.15, y + d * 0.1, top + 0.8), (w * 0.55, d * 0.55, 1.6))
        k.box(ledge, (x + w * 0.15, y + d * 0.1, top + 1.65), (w * 0.6, d * 0.6, 0.1))
    glows = T['glows']
    for face in (-1,):   # the face the camera sees (-y), and the side toward the field
        nx = int(w / 0.55)
        for i in range(nx):
            for j in range(int(hh / 0.75)):
                wx = x - w / 2 + (i + 0.5) * w / nx
                wz = base + 0.5 + j * 0.75
                if wz > base + hh - 0.4:
                    continue
                if rnd.random() < 0.35:
                    g = rnd.choice(glows + ['#ffe7a8', '#ffe7a8'])
                    key = k.m('bl' + g, g, rough=0.3, emit=g, emit_k=3.5)
                else:
                    key = dark
                k.box(key, (wx, y + face * (d / 2 + 0.01), wz), (w / nx * 0.6, 0.03, 0.42))
    if rnd.random() < 0.7:
        p_ac(k, rnd, x - w * 0.25, y - d * 0.2, top, 0.7, T)
    if rnd.random() < 0.4:
        p_neonsign(k, rnd, x, y - d * 0.3, top, 0.8, T)


def p_crate(k, rnd, x, y, z, s, T):
    wood = k.m('crate', '#b07a40', rough=0.8, bevel=0.02)
    frame = k.m('crateframe', '#7a5028', rough=0.8, bevel=0.015)
    rz = rnd.uniform(-0.4, 0.4)
    k.box(wood, (x, y, z + s / 2), (s * 0.94, s * 0.94, s * 0.94), rz=rz)
    e = s * 0.5
    c, sn = math.cos(rz), math.sin(rz)
    for dx in (-1, 1):
        for dy in (-1, 1):
            px, py = dx * e, dy * e
            k.box(frame, (x + px * c - py * sn, y + px * sn + py * c, z + s / 2), (0.1 * s, 0.1 * s, s), rz=rz)
    for zz in (0.05, 0.95):
        for dy in (-1, 1):
            px, py = 0, dy * e
            k.box(frame, (x + px * c - py * sn, y + px * sn + py * c, z + zz * s), (s, 0.1 * s, 0.1 * s), rz=rz)
            px, py = dy * e, 0
            k.box(frame, (x + px * c - py * sn, y + px * sn + py * c, z + zz * s), (0.1 * s, s, 0.1 * s), rz=rz)
    k.box(frame, (x - e * sn * 1.01, y + e * c * 1.01 - 2 * e * c, z + s / 2), (s * 1.2, 0.06, 0.1 * s), rz=rz, ry=0.78)


def p_barrel(k, rnd, x, y, z, s, T):
    col = rnd.choice(['#c84a2a', '#2a8a9a', '#d8a020', '#5a7a3a'])
    body = k.m('barrel' + col, col, rough=0.5, metal=0.3, smooth=True)
    rim = k.m('barrelrim', '#3a3a3a', rough=0.5, metal=0.6, smooth=True)
    k.cyl(body, (x, y, z + 0.5 * s), 0.32 * s, 1.0 * s, seg=20)
    for zz in (0.05, 0.35, 0.65, 0.97):
        k.cyl(rim, (x, y, z + zz * s), 0.335 * s, 0.05 * s, seg=20)
    if rnd.random() < 0.3:
        k.m('ooze', '#7aff4a', rough=0.2, emit='#5aff30', emit_k=2.0, smooth=True)
        k.cyl('ooze', (x, y, z + 1.0 * s), 0.25 * s, 0.03, seg=16)


def p_tyres(k, rnd, x, y, z, s, T):
    t = k.m('tyre', '#26221f', rough=0.9, smooth=True)
    hub = k.m('hub', '#9a9aa2', rough=0.4, metal=0.7, smooth=True)
    for i in range(rnd.randint(2, 4)):
        k.ring(t, (x + rnd.uniform(-0.05, 0.05), y + rnd.uniform(-0.05, 0.05), z + 0.14 * s + i * 0.27 * s), 0.34 * s, 0.14 * s, seg=20, seg2=8)
    k.cyl(hub, (x, y, z + 0.1 * s), 0.2 * s, 0.05, seg=12)


def p_car(k, rnd, x, y, z, s, T):
    col = rnd.choice(['#b8452a', '#3a6a9a', '#c89a2a', '#6a8a4a'])
    body = k.m('car' + col, col, rough=0.55, metal=0.35, bevel=0.08)
    glass = k.m('carglass', '#2a3440', rough=0.15)
    tyre = k.m('tyre', '#26221f', rough=0.9, smooth=True)
    rust = k.m('rust', '#7a4a2a', rough=0.9)
    rz = rnd.uniform(0, math.tau); tilt = rnd.uniform(-0.15, 0.15)
    c, sn = math.cos(rz), math.sin(rz)
    def at(px, py):
        return x + px * c - py * sn, y + px * sn + py * c
    k.box(body, (*at(0, 0), z + 0.5 * s), (2.6 * s, 1.3 * s, 0.6 * s), rz=rz, rx=tilt)
    k.box(body, (*at(-0.2 * s, 0), z + 1.0 * s), (1.4 * s, 1.15 * s, 0.5 * s), rz=rz, rx=tilt)
    k.box(glass, (*at(-0.2 * s, 0), z + 1.02 * s), (1.42 * s, 1.0 * s, 0.34 * s), rz=rz, rx=tilt)
    for px in (-0.85, 0.85):
        for py in (-0.62, 0.62):
            if rnd.random() < 0.8:
                k.cyl(tyre, (*at(px * s, py * s), z + 0.28 * s), 0.28 * s, 0.22 * s, seg=16, rz=rz, rx=math.pi / 2)
    for i in range(3):
        k.box(rust, (*at(rnd.uniform(-1, 1) * s, -0.66 * s), z + rnd.uniform(0.35, 0.7) * s), (0.3 * s, 0.02, 0.15 * s), rz=rz)


def p_scrap(k, rnd, x, y, z, s, T):
    """a heap of real junk: bent plates, pipes, a wheel, a barrel, a crate"""
    plate = k.m('scrapplate', rnd.choice(T['scrapcol']), rough=0.7, metal=0.4, bevel=0.02)
    pipe = k.m('scrappipe', '#8a8f98', rough=0.4, metal=0.7, smooth=True)
    for i in range(rnd.randint(4, 6)):
        a = rnd.random() * math.tau; r = rnd.random() * s * 0.6
        k.box(plate, (x + math.cos(a) * r, y + math.sin(a) * r, z + rnd.uniform(0.1, 0.6) * s),
              (rnd.uniform(0.8, 1.6) * s, rnd.uniform(0.5, 1.0) * s, 0.06), rz=rnd.random() * 3, rx=rnd.uniform(-0.7, 0.7), ry=rnd.uniform(-0.5, 0.5))
    for i in range(rnd.randint(2, 4)):
        a = rnd.random() * math.tau
        k.cyl(pipe, (x + math.cos(a) * 0.4 * s, y + math.sin(a) * 0.4 * s, z + rnd.uniform(0.2, 0.7) * s), 0.09 * s, rnd.uniform(1.2, 2.0) * s, seg=12,
              rz=rnd.random() * 3, rx=math.pi / 2 + rnd.uniform(-0.4, 0.4))
    if rnd.random() < 0.6:
        p_barrel(k, rnd, x + 0.7 * s, y - 0.5 * s, z, 0.8 * s, T)
    if rnd.random() < 0.5:
        p_tyres(k, rnd, x - 0.8 * s, y - 0.4 * s, z, 0.9 * s, T)


def p_crystal(k, rnd, x, y, z, s, T):
    g = rnd.choice(T['glows'])
    cm = k.m('cr' + g, g, rough=0.12, emit=g, emit_k=1.4)
    rock = k.m('crrock', '#3e2a64', rough=0.85, smooth=True)
    k.ball(rock, (x, y, z + 0.1 * s), 0.6 * s, (1.2, 1.0, 0.45), sub=1)
    for i in range(rnd.randint(4, 7)):
        hh = s * rnd.uniform(0.7, 1.6); r = s * rnd.uniform(0.12, 0.22)
        tx, ty = rnd.uniform(-0.8, 0.8), rnd.uniform(-0.8, 0.8)
        px, py = x + rnd.uniform(-0.35, 0.35) * s, y + rnd.uniform(-0.35, 0.35) * s
        rx, ry = ty * 0.5, -tx * 0.5
        # hex prism with a pointed tip
        M = Matrix.Translation((px, py, z)) @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(ry, 4, 'Y')
        res = bmesh.ops.create_cone(k.bms[cm], cap_ends=True, segments=6, radius1=r, radius2=r, depth=hh)
        bmesh.ops.transform(k.bms[cm], matrix=M @ Matrix.Translation((0, 0, hh / 2)), verts=res['verts'])
        res = bmesh.ops.create_cone(k.bms[cm], cap_ends=True, segments=6, radius1=r, radius2=0, depth=r * 2.2)
        bmesh.ops.transform(k.bms[cm], matrix=M @ Matrix.Translation((0, 0, hh + r * 1.1)), verts=res['verts'])


def p_mushroom(k, rnd, x, y, z, s, T):
    g = rnd.choice(T['glows'])
    stem = k.m('mstem', T['stem'], rough=0.7, smooth=True)
    capc = rnd.choice(T['caps'])
    cap = k.m('mcap' + capc, capc, rough=0.45, smooth=True, emit=capc, emit_k=0.25)
    spot = k.m('mspot' + g, g, rough=0.3, emit=g, emit_k=3.0, smooth=True)
    gill = k.m('mgill', '#f0d8ff', rough=0.6, emit='#d0a8ff', emit_k=0.6, smooth=True)
    hh = s * rnd.uniform(0.9, 1.4); R = s * rnd.uniform(0.5, 0.75); lean = rnd.uniform(-0.15, 0.15)
    k.cyl(stem, (x, y, z + hh / 2), 0.16 * s, hh, seg=16, r2=0.11 * s, rx=lean)
    k.ring(stem, (x, y + lean * hh * 0.6, z + hh * 0.62), 0.16 * s, 0.035 * s, seg=16, seg2=6)
    top = (x, y - lean * hh * 0.9, z + hh)
    k.cyl(gill, (top[0], top[1], top[2] - 0.02), R * 0.95, 0.04, seg=24)
    bm = k.bms[cap]
    res = bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=R)
    bmesh.ops.delete(bm, geom=[v for v in res['verts'] if v.co.z < -0.001], context='VERTS')
    bmesh.ops.transform(bm, matrix=Matrix.Translation(top) @ Matrix.Diagonal((1, 1, 0.6, 1)), verts=[v for v in res['verts'] if v.is_valid])
    for i in range(rnd.randint(5, 9)):
        a = rnd.random() * math.tau; e = rnd.uniform(0.25, 1.1)
        px = top[0] + math.cos(a) * math.sin(e) * R; py = top[1] + math.sin(a) * math.sin(e) * R; pz = top[2] + math.cos(e) * R * 0.6
        k.ball(spot, (px, py, pz), 0.07 * s, (1, 1, 0.5), sub=1)


def p_tentacle(k, rnd, x, y, z, s, T):
    g = rnd.choice(T['glows'])
    body = k.m('tent', '#6a3aa8', rough=0.5, smooth=True)
    tip = k.m('tt' + g, g, rough=0.3, emit=g, emit_k=3.0, smooth=True)
    for t in range(3):
        a0 = rnd.random() * math.tau; bend = rnd.uniform(0.6, 1.2)
        px, py, pz = x, y, z
        for i in range(9):
            r = s * 0.16 * (1 - i / 11)
            ang = bend * i / 9
            px += math.cos(a0) * math.sin(ang) * 0.18 * s; py += math.sin(a0) * math.sin(ang) * 0.18 * s; pz += math.cos(ang) * 0.2 * s
            k.ball(body, (px, py, pz), r, sub=1)
        k.ball(tip, (px, py, pz + 0.05), s * 0.09, sub=2)


def p_tank(k, rnd, x, y, z, s, T):
    g = rnd.choice(T['glows'])
    steel = k.m('steel', '#a8b2c4', rough=0.35, metal=0.7, smooth=True)
    dark = k.m('steeld', '#4a5266', rough=0.4, metal=0.6, smooth=True)
    liq = k.m('liq' + g, g, rough=0.05, emit=g, emit_k=2.2, smooth=True)
    k.cyl(steel, (x, y, z + 0.15 * s), 0.55 * s, 0.3 * s, seg=24)
    k.cyl(liq, (x, y, z + 0.9 * s), 0.45 * s, 1.2 * s, seg=24)
    for zz in (0.35, 0.9, 1.45):
        k.ring(dark, (x, y, z + zz * s), 0.47 * s, 0.04 * s, seg=24, seg2=6)
    k.cyl(steel, (x, y, z + 1.6 * s), 0.55 * s, 0.22 * s, seg=24)
    k.cyl(dark, (x, y, z + 1.78 * s), 0.25 * s, 0.15 * s, seg=16)
    for i in range(3):   # struts
        a = i / 3 * math.tau
        k.cyl(dark, (x + math.cos(a) * 0.5 * s, y + math.sin(a) * 0.5 * s, z + 0.9 * s), 0.04 * s, 1.4 * s, seg=8)
    # a pipe running off to the side with flanges and a valve wheel
    a = rnd.random() * math.tau
    for i in range(3):
        px, py = x + math.cos(a) * (0.75 + i * 0.5) * s, y + math.sin(a) * (0.75 + i * 0.5) * s
        k.cyl(steel, (px, py, z + 0.35 * s), 0.09 * s, 0.5 * s, seg=12, rz=a, ry=math.pi / 2)
        k.cyl(dark, (px, py, z + 0.35 * s), 0.13 * s, 0.05 * s, seg=12, rz=a, ry=math.pi / 2)
    red = k.m('valve', '#e0402a', rough=0.4, smooth=True)
    k.ring(red, (x + math.cos(a) * 1.0 * s, y + math.sin(a) * 1.0 * s, z + 0.62 * s), 0.14 * s, 0.025 * s, seg=16, seg2=6)


def p_console(k, rnd, x, y, z, s, T):
    g = rnd.choice(T['glows'])
    body = k.m('console', '#5a6480', rough=0.45, metal=0.4, bevel=0.04)
    scr = k.m('scr' + g, g, rough=0.15, emit=g, emit_k=3.0)
    k.box(body, (x, y, z + 0.45 * s), (1.3 * s, 0.7 * s, 0.9 * s))
    k.box(body, (x, y + 0.1 * s, z + 1.15 * s), (1.2 * s, 0.25 * s, 0.6 * s), rx=-0.35)
    k.box(scr, (x, y - 0.02 * s, z + 1.17 * s), (1.0 * s, 0.03, 0.45 * s), rx=-0.35)
    for i in range(5):
        c = rnd.choice(['#ff4a3a', '#ffd23a', '#4aff8a', '#3ad8ff'])
        bk = k.m('btn' + c, c, rough=0.3, emit=c, emit_k=2.0, smooth=True)
        k.cyl(bk, (x + (i - 2) * 0.2 * s, y - 0.2 * s, z + 0.92 * s), 0.05 * s, 0.04, seg=10)


def p_rack(k, rnd, x, y, z, s, T):
    body = k.m('rack', '#3a4258', rough=0.5, metal=0.4, bevel=0.03)
    k.box(body, (x, y, z + 1.0 * s), (0.9 * s, 0.7 * s, 2.0 * s))
    for j in range(8):
        c = rnd.choice(T['glows'])
        lk = k.m('led' + c, c, rough=0.3, emit=c, emit_k=3.5)
        k.box(lk, (x, y - 0.36 * s, z + (0.3 + j * 0.2) * s), (0.6 * s, 0.02, 0.04 * s))


def p_barrier(k, rnd, x, y, z, s, T):   # hazard-striped barrier section
    post = k.m('bpost', '#5a6478', rough=0.4, metal=0.6, bevel=0.02)
    hz = [k.m('bhz0', '#ffd23a', rough=0.5, bevel=0.01), k.m('bhz1', '#24242a', rough=0.5, bevel=0.01)]
    for dx in (-0.7, 0.7):
        k.box(post, (x + dx * s, y, z + 0.5 * s), (0.14 * s, 0.14 * s, 1.0 * s))
    for zz in (0.45, 0.85):
        for i in range(6):
            k.box(hz[i % 2], (x + (i - 2.5) * 0.24 * s, y, z + zz * s), (0.24 * s, 0.08 * s, 0.16 * s))


def p_parapet(k, rnd, x, y, z, s, T):   # rooftop parapet wall with coping and a neon strip
    wall = k.m('para', '#4a4664', rough=0.7, bevel=0.03)
    cap = k.m('paracap', '#6a6488', rough=0.6, bevel=0.02)
    g = T['glows'][0] if y > 0 else T['glows'][1]
    strip = k.m('pstrip' + g, g, rough=0.3, emit=g, emit_k=5.0)
    k.box(wall, (x, y, z + 0.45), (s, 0.5, 0.9))
    k.box(cap, (x, y, z + 0.95), (s + 0.04, 0.62, 0.1))
    k.box(strip, (x, y - 0.27 if y > 0 else y + 0.27, z + 0.6), (s, 0.04, 0.08))


PROPS = dict(tree=p_tree, rock=p_rock, bush=p_bush, fence=p_fence, ac=p_ac, watertower=p_watertower, vent=p_vent,
             neonsign=p_neonsign, building=p_building, crate=p_crate, barrel=p_barrel, tyres=p_tyres, car=p_car,
             scrap=p_scrap, crystal=p_crystal, mushroom=p_mushroom, tentacle=p_tentacle, tank=p_tank,
             console=p_console, rack=p_rack, barrier=p_barrier, parapet=p_parapet)


def border(T, rnd):
    """the ring just outside the kerb: hedges / parapet / crates and barrels / crystals / barriers"""
    k = Kit('border')
    kind = T['border']
    d = W / 2 + 1.35
    def spots():
        y = -H / 2 - 1.0
        while y < H / 2 + 1.0:
            if abs(y) > 2.4:
                for side in (-1, 1):
                    yield side * d, y, 0
            y += T.get('border_step', 1.0)
        x = -W / 2 - 1.0
        while x < W / 2 + 1.0:
            for side in (-1, 1):
                yield x, side * (H / 2 + 1.35), 1
            x += T.get('border_step', 1.0)
    for x, y, horiz in spots():
        if kind == 'hedge':
            p_bush(k, rnd, x + rnd.uniform(-0.1, 0.1), y, 0, rnd.uniform(0.55, 0.75), T)
        elif kind == 'parapet':
            if horiz:
                p_parapet(k, rnd, x, y, 0, 1.02, T)
            else:   # side walls run along y: build rotated
                wall = k.m('para', '#4a4664', rough=0.7, bevel=0.03); cap = k.m('paracap', '#6a6488', rough=0.6, bevel=0.02)
                g = T['glows'][1] if x > 0 else T['glows'][0]
                strip = k.m('pstrip' + g, g, rough=0.3, emit=g, emit_k=5.0)
                k.box(wall, (x, y, 0.45), (0.5, 1.02, 0.9)); k.box(cap, (x, y, 0.95), (0.62, 1.06, 0.1))
                k.box(strip, (x - 0.27 * (1 if x > 0 else -1), y, 0.6), (0.04, 1.02, 0.08))
        elif kind == 'junk':
            r = rnd.random()
            if r < 0.45:
                p_crate(k, rnd, x, y, 0, rnd.uniform(0.8, 1.0), T)
                if rnd.random() < 0.3:
                    p_crate(k, rnd, x + rnd.uniform(-0.1, 0.1), y, 0.95, 0.7, T)
            elif r < 0.75:
                p_barrel(k, rnd, x, y, 0, rnd.uniform(0.9, 1.1), T)
            else:
                p_tyres(k, rnd, x, y, 0, 1.0, T)
        elif kind == 'crystal':
            p_crystal(k, rnd, x, y, 0, rnd.uniform(0.7, 1.0), T)
        elif kind == 'barrier':
            if horiz:
                p_barrier(k, rnd, x, y, 0, 1.0, T)
            else:
                post = k.m('bpost', '#5a6478', rough=0.4, metal=0.6, bevel=0.02)
                hz = [k.m('bhz0', '#ffd23a', rough=0.5, bevel=0.01), k.m('bhz1', '#24242a', rough=0.5, bevel=0.01)]
                k.box(post, (x, y - 0.4, 0.5), (0.14, 0.14, 1.0))
                for zz in (0.45, 0.85):
                    for i in range(4):
                        k.box(hz[i % 2], (x, y - 0.375 + i * 0.25, zz), (0.08, 0.25, 0.16))
    k.done()


def surroundings(T, rnd, hgt):
    k = Kit('sur')
    placed = []
    for name, n, pad, spread, smin, smax in T['scatter']:
        tries = 0; c = 0
        while c < n and tries < n * 60:
            tries += 1
            x, y = rnd.uniform(-W / 2 - spread, W / 2 + spread), rnd.uniform(-H / 2 - spread, H / 2 + spread)
            if not (abs(x) > W / 2 + pad or abs(y) > H / 2 + pad) or abs(y) < 2.6:
                continue
            if H / 2 + 5.5 < y < H / 2 + 8.5:
                continue
            minsep = 2.6 if name in ('building', 'watertower', 'car', 'tank') else 1.6
            if any((x - a) ** 2 + (y - c_) ** 2 < minsep ** 2 for a, c_ in placed):
                continue
            placed.append((x, y))
            PROPS[name](k, rnd, x, y, hgt(x, y) - 0.05, rnd.uniform(smin, smax), T)
            c += 1
    k.done()


# ------------------------------------------------------------------ troops: bright, rim-lit, with rings

CAST = [
    # glb, sim radius, team, x, y, hover, yaw offset
    ('mech-titan', 0.9, 0, 5.8, 16.0, 0, 0.6),
    ('scrap-bot', 0.4, 0, 7.6, 12.6, 0, -0.9),
    ('street-brawler', 0.5, 0, 23.2, 21.8, 0, -0.7),
    ('raptor-rider', 0.6, 0, 20.8, 17.6, 0, 0.9),
    ('laser-drone', 0.45, 0, 10.4, 21.0, 1.6, 0.5),
    ('goo-monster', 0.75, 1, 23.2, 31.2, 0, -0.3),
    ('hacker', 0.45, 1, 20.0, 34.6, 0, 0.4),
    ('raven-queen', 0.7, 1, 6.6, 33.2, 2.2, 0.2),
    ('alien-swarm', 0.25, 1, 11.0, 32.0, 0, 0.3), ('alien-swarm', 0.25, 1, 12.3, 33.2, 0, -0.2),
    ('alien-swarm', 0.25, 1, 13.4, 31.6, 0, 0.1), ('alien-swarm', 0.25, 1, 11.8, 30.6, 0, -0.4),
]
BOOM = (14.2, 29.6)    # mid-explosion in the middle of the red half, among the swarm


def troops():
    for glb, r, team, x, y, hover, dyaw in CAST:
        h = P.foot_height(glb, r, 1.0)
        yaw = (math.pi if team == 0 else 0.0) + dyaw
        P.place_glb(glb, (*b(x, y), hover), h, yaw=yaw, tint='red' if team else 'blue')
        P.ground_ring(x, y, max(0.62, 2 * r * 1.3) * 1.25 * 0.5, team)


def rim_light():
    """a strong back light from behind the troops (opposite the camera) for bright edges"""
    sc = bpy.context.scene
    L = bpy.data.lights.new('rim', 'SUN'); L.energy = 3.0; L.angle = math.radians(8)
    L.color = (1.0, 0.96, 0.9)
    o = bpy.data.objects.new('rim', L); sc.collection.objects.link(o)
    o.rotation_euler = Vector((0.0, 1.0, 0.55)).normalized().to_track_quat('Z', 'Y').to_euler()


# ------------------------------------------------------------------ themes

THEMES = {
    'sunny': dict(
        base='sunny', border='hedge', border_step=0.8,
        ground=dict(c0='#54a038', c1='#6ab443', c2='#468e2e', worn='#9c8456', worn_at=0.6, rough=0.95),
        detail=dict(tuft=['#4c962e', '#6cbc42', '#88d258'], tufts=1700, pebble='#a8a090', pebbles=160,
                    flowers=['#ffffff', '#ffe04a', '#ff8ab8'], n_flowers=70),
        lane=dict(cols=['#e4d4b0', '#d6c49c', '#ecdcbc', '#cbb88e'], kerb='#9c8e76', paver=(0.55, 0.42)),
        scatter=(('tree', 90, 3.4, 24, 3.2, 5.0), ('rock', 26, 3.0, 22, 0.8, 1.6), ('bush', 40, 2.8, 20, 0.6, 0.9), ('fence', 10, 3.2, 12, 1, 1)),
    ),
    'neon': dict(
        base='neon', border='parapet',
        ground=dict(c0='#4a3f70', c1='#5a4c84', c2='#40366a', worn='#2c2648', worn_at=0.62, rough=0.7, wet=True, bump=0.25),
        detail=dict(tuft=[], tufts=0, pebble='#6a6488', pebbles=80, bolts='#6a6890'),
        lane=dict(cols=['#7c74b8', '#8a82c6', '#6e68a8'], kerb='#3a3456', paver=(1.3, 1.0), rivets=True, glow='#ff4fd8', glow_k=5.0, bevel=0.03, crack=0.04),
        scatter=(('building', 90, 4.5, 20, 6.0, 8.5), ('ac', 30, 2.2, 6, 0.8, 1.0), ('vent', 36, 2.0, 6, 0.8, 1.2),
                 ('watertower', 4, 3.0, 8, 0.9, 1.0), ('neonsign', 6, 2.6, 6, 0.9, 1.1)),
    ),
    'junkyard': dict(
        base='junkyard', border='junk', border_step=1.1, meadow=['#9a7448', '#a8804e'], sun_k=3.0,
        ground=dict(c0='#a87c4c', c1='#bc8e58', c2='#946a40', worn='#6a5038', worn_at=0.6, rough=0.95),
        detail=dict(tuft=['#8a8a3a', '#a09a48'], tufts=350, tuft_h=0.8, pebble='#7a7068', pebbles=420),
        lane=dict(cols=['#8c9098', '#7c8088', '#9aa0a8', '#86705e'], kerb='#5a4a3a', paver=(1.2, 0.9), rivets=True, metal=0.45, rough=0.55, crack=0.1),
        scatter=(('car', 26, 3.6, 16, 0.9, 1.1), ('scrap', 70, 3.2, 16, 1.2, 1.8), ('crate', 40, 2.6, 12, 0.8, 1.1),
                 ('barrel', 40, 2.4, 12, 0.9, 1.1), ('tyres', 30, 2.4, 12, 0.9, 1.1), ('rock', 14, 3.0, 16, 0.8, 1.4)),
        scrapcol=['#8a4e2e', '#6e7478', '#a0683c', '#5a5e64'],
    ),
    'alien': dict(
        base='alien', border='crystal', border_step=1.2, caps=['#b45aff', '#ff6ad8', '#5ad8ff'], stem='#e8e0f0',
        ground=dict(c0='#6a42b0', c1='#8254c8', c2='#5a3a9e', worn='#3e2a70', worn_at=0.62, rough=0.85),
        detail=dict(tuft=['#3ad0b0', '#5ae8c8', '#b06aff'], tufts=1300, pebble='#4a3478', pebbles=160, glow_tip='#9affe0'),
        lane=dict(cols=['#e8e0c8', '#d6ccb0', '#f2ead6', '#cfc2a2'], kerb='#4a3280', glow='#2fd0b0', glow_k=3.0),
        scatter=(('mushroom', 80, 3.0, 16, 1.2, 2.2), ('crystal', 80, 2.8, 16, 1.2, 2.2), ('tentacle', 50, 2.6, 14, 1.0, 1.6), ('rock', 12, 3.0, 16, 0.8, 1.4)),
    ),
    'lab': dict(
        base='lab', border='barrier', border_step=1.2,
        ground=dict(c0='#8290ac', c1='#a0aac2', c2='#7286a8', worn='#5e6a88', worn_at=0.58, rough=0.55, bump=0.2),
        detail=dict(tuft=[], tufts=0, pebble='#6a7488', pebbles=40, bolts='#5a6478'),
        lane=dict(cols=['#d4dce8', '#c4ccda', '#dee4ee'], kerb='#2a2a30', paver=(0.9, 0.9), hazard=True, glow='#3df0ff', glow_k=3.5, crack=0.03),
        scatter=(('tank', 50, 2.8, 15, 1.2, 1.6), ('console', 45, 2.4, 12, 0.9, 1.1), ('rack', 45, 2.4, 14, 0.9, 1.1), ('barrel', 20, 2.4, 12, 0.9, 1.0)),
    ),
}


def main():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    arena = a[0] if a else 'sunny'
    scale = float(a[a.index('--scale') + 1]) if '--scale' in a else 0.5
    samples = int(a[a.index('--samples') + 1]) if '--samples' in a else 64
    T2 = THEMES[arena]
    T = dict(P.THEMES[T2['base']]); T.update(T2)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rnd = random.Random(arena + '2')
    ground(T)
    ground_detail(T, rnd)
    lanes(T, rnd)
    P.curb(T, rnd)
    border(T, rnd)
    hgt = P.terrain(T, rnd)
    P.river(T)
    P.bridges(T)
    P.towers()
    P.castle_wall(T, rnd, H / 2 + 7.0)
    surroundings(T, rnd, hgt)
    troops()
    P.explosion(*BOOM, z=1.0, scale=0.9)
    P.world_and_sun(T)
    rim_light()
    P.camera(scale)
    P.render_setup(samples)
    out = os.path.join(HERE, f'v2-{arena}.png')
    bpy.context.scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print('[poster2] wrote', out, flush=True)


if __name__ == '__main__':
    main()
