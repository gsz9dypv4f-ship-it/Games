"""Keyframed animation clips for the scanned models.

Poses are written as rotations in the armature's own axes (degrees), relative to the
parent bone: rx > 0 tips forward (a hanging limb swings back), ry > 0 rolls towards the
character's left, rz > 0 turns towards the character's left. Each clip is a Blender
action; frames are at 30 fps. Clips keep a full pose on every key, so blending in the
game never mixes in a stale bone.
"""
import math

import bpy
from mathutils import Euler, Vector

FPS = 30
CLIPS = ['idle', 'walk', 'attack', 'attackL', 'hit', 'death', 'deploy']


def _apply(arm, pose, loc, scale=None):
    scale = scale or {}
    for pb in arm.pose.bones:
        R = pb.bone.matrix_local.to_3x3()
        Ri = R.inverted()
        r = pose.get(pb.name, (0, 0, 0))
        W = Euler([math.radians(v) for v in r], 'XYZ').to_matrix()
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (Ri @ W @ R).to_quaternion()
        pb.location = Ri @ Vector(loc.get(pb.name, (0, 0, 0)))
        sc = scale.get(pb.name, 1)
        pb.scale = (sc, sc, sc) if isinstance(sc, (int, float)) else tuple(sc)


def key(arm, frame, pose, loc=None, scale=None):
    """scale: {bone: s or (sx, sy, sz)} in the bone's own axes (y = along the bone)"""
    _apply(arm, pose, loc or {}, scale)
    for pb in arm.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        pb.keyframe_insert('location', frame=frame)
        pb.keyframe_insert('scale', frame=frame)


def new_action(arm, name):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    return act


def finish(arm, act, cyclic=False, linear=False):
    """auto-clamped Bezier eases every key (anticipation / overshoot come from the keys themselves);
    loops get cyclic extrapolation so their ends meet smoothly"""
    fcs = act.fcurves if hasattr(act, 'fcurves') else [fc for layer in act.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]
    for fc in fcs:
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR' if linear else 'BEZIER'
            kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
        if cyclic:
            fc.modifiers.new('CYCLES')
        fc.update()
    track = arm.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, int(act.frame_range[0]), act)
    track.mute = True
    arm.animation_data.action = None
    return act


# ------------------------------------------------------------------ brawler

def _mirror(pose):
    """swap .L/.R and flip the side-dependent rotations (ry, rz)"""
    out = {}
    for k, (rx, ry, rz) in pose.items():
        if k.endswith('.L'):
            k2 = k[:-2] + '.R'
        elif k.endswith('.R'):
            k2 = k[:-2] + '.L'
        else:
            k2 = k
        out[k2] = (rx, -ry, -rz)
    return out


def brawler_guard(breath=0.0, bounce=0.0):
    """fighting stance: knees soft, chest up, fists raised in front"""
    return {
        'hips': (4, 0, 0),
        'spine': (3 + breath * 1.5, 0, 0),
        'chest': (2 - breath * 3, 0, 0),
        'neck': (-4, 0, 0),
        'head': (-5 + breath * 1.5, 0, 0),
        'shoulder.L': (0, -2 - breath * 2, 0), 'shoulder.R': (0, 2 + breath * 2, 0),
        'upper_arm.L': (-24 - bounce * 4, -10, 6), 'upper_arm.R': (-30 - bounce * 4, 10, -6),
        'forearm.L': (-62, 0, 0), 'forearm.R': (-70, 0, 0),
        'hand.L': (-8, 0, 0), 'hand.R': (-8, 0, 0),
        'thigh.L': (-12, -4, 4), 'thigh.R': (-12, 4, -4),
        'shin.L': (22 + bounce * 6, 0, 0), 'shin.R': (22 + bounce * 6, 0, 0),
        'foot.L': (-10 - bounce * 6, 0, 0), 'foot.R': (-10 - bounce * 6, 0, 0),
    }


def brawler_clips(arm, stride):
    acts = {}
    drop = lambda b: {'hips': (0, 0, -0.014 - b * 0.01)}  # noqa: E731

    # idle: 2 s loop, breathing + a light boxer's bounce (two bounces per loop)
    a = new_action(arm, 'idle')
    for f in range(0, 61, 5):
        t = f / 60 * 2 * math.pi
        br, bo = math.sin(t), max(0.0, math.sin(t * 2))
        key(arm, f, brawler_guard(br, bo), drop(bo))
    acts['idle'] = finish(arm, a, cyclic=True)

    # walk: one cycle = two steps (32 frames); foot travel per step = `stride`
    a = new_action(arm, 'walk')
    swing = math.degrees(math.asin(min(0.9, stride / (2 * 0.36))))
    for f in range(0, 33, 2):
        t = f / 32 * 2 * math.pi
        s, c = math.sin(t), math.cos(t)
        lift_l, lift_r = max(0.0, c), max(0.0, -c)
        p = {
            'hips': (5, -3 * s, -8 * s),
            'spine': (4, 2 * s, 4 * s),
            'chest': (3, 2 * s, 9 * s),
            'neck': (-3, 0, -2 * s),
            'head': (-4, -1 * s, -3 * s),
            'shoulder.L': (0, -2, 0), 'shoulder.R': (0, 2, 0),
            # big arms swing against the legs, elbows bent, a little swagger out to the side
            'upper_arm.L': (20 * s - 6, -10, 6), 'upper_arm.R': (-20 * s - 6, 10, -6),
            'forearm.L': (-32 - 10 * max(0.0, -s), 0, 0), 'forearm.R': (-32 - 10 * max(0.0, s), 0, 0),
            'hand.L': (-6, 0, 0), 'hand.R': (-6, 0, 0),
            'thigh.L': (-swing * s - 6 * lift_l, -2, 3), 'thigh.R': (swing * s - 6 * lift_r, 2, -3),
            'shin.L': (8 + 46 * lift_l ** 1.4, 0, 0), 'shin.R': (8 + 46 * lift_r ** 1.4, 0, 0),
            'foot.L': (-8 - 10 * lift_l + 14 * max(0.0, s) * (1 - lift_l), 0, 0),
            'foot.R': (-8 - 10 * lift_r + 14 * max(0.0, -s) * (1 - lift_r), 0, 0),
        }
        # down on each contact, up while passing
        key(arm, f, p, {'hips': (0, 0, -0.012 + 0.012 * math.cos(2 * t))})
    acts['walk'] = finish(arm, a, cyclic=True)

    # punch (right): anticipation (wind back, crouch) -> fast strike (impact at frame 9) ->
    # overshoot -> settle back to guard
    def punch(name, mirror):
        m = _mirror if mirror else (lambda p: p)
        a = new_action(arm, name)
        g = brawler_guard()
        wind = dict(g, **{
            'hips': (2, 0, -10), 'spine': (-2, 0, -12), 'chest': (-4, -3, -16), 'head': (-2, 0, 14),
            'upper_arm.R': (24, 18, -10), 'forearm.R': (-112, 0, 0), 'hand.R': (-14, 0, 0),
            'upper_arm.L': (-40, -8, 10), 'forearm.L': (-80, 0, 0),
            'thigh.L': (-16, -4, 4), 'thigh.R': (-6, 4, -4), 'shin.L': (30, 0, 0), 'shin.R': (28, 0, 0), 'foot.L': (-14, 0, 0), 'foot.R': (-16, 0, 0),
        })
        hit = dict(g, **{
            'hips': (8, 0, 12), 'spine': (10, 0, 14), 'chest': (8, 4, 22), 'neck': (-6, 0, -10), 'head': (-10, 0, -14),
            'shoulder.R': (-10, 6, 12),
            'upper_arm.R': (-88, 6, 8), 'forearm.R': (-6, 0, 0), 'hand.R': (6, 0, 0),
            'upper_arm.L': (-10, -12, 4), 'forearm.L': (-96, 0, 0),
            'thigh.L': (-26, -4, 4), 'thigh.R': (4, 4, -4), 'shin.L': (26, 0, 0), 'shin.R': (14, 0, 0), 'foot.L': (0, 0, 0), 'foot.R': (-18, 0, 0),
        })
        over = dict(hit, **{'chest': (10, 5, 28), 'spine': (12, 0, 17), 'upper_arm.R': (-84, 4, 12), 'forearm.R': (-10, 0, 0), 'hips': (9, 0, 14)})
        settle = dict(g, **{'chest': (3, 0, 6), 'upper_arm.R': (-40, 10, -4), 'forearm.R': (-60, 0, 0)})
        key(arm, 0, m(g), drop(0))
        key(arm, 6, m(wind), {'hips': (0, 0.012, -0.03)})
        key(arm, 9, m(hit), {'hips': (0, -0.03, -0.02)})
        key(arm, 13, m(over), {'hips': (0, -0.036, -0.022)})
        key(arm, 21, m(settle), {'hips': (0, -0.01, -0.016)})
        key(arm, 30, m(g), drop(0))
        return finish(arm, a)

    acts['attack'] = punch('attack', False)
    acts['attackL'] = punch('attackL', True)

    # hit-react: snap back, overshoot forward a touch, recover (0.4 s)
    a = new_action(arm, 'hit')
    g = brawler_guard()
    recoil = dict(g, **{'spine': (-10, 0, 3), 'chest': (-10, 2, 6), 'neck': (-10, 0, 0), 'head': (-20, 4, 8),
                        'upper_arm.L': (-8, -24, 6), 'upper_arm.R': (-12, 24, -6), 'forearm.L': (-48, 0, 0), 'forearm.R': (-52, 0, 0),
                        'shin.L': (28, 0, 0), 'shin.R': (30, 0, 0)})
    fwd = dict(g, **{'spine': (6, 0, -1), 'chest': (5, 0, -2), 'head': (-2, 0, -2)})
    key(arm, 0, g, drop(0))
    key(arm, 3, recoil, {'hips': (0, 0.03, -0.02)})
    key(arm, 7, fwd, {'hips': (0, -0.004, -0.016)})
    key(arm, 12, g, drop(0))
    acts['hit'] = finish(arm, a)

    # death: recoil, knees buckle, topple backwards, bounce, settle (1.4 s, holds the last pose)
    a = new_action(arm, 'death')
    hitp = dict(recoil, **{'head': (-30, 6, 12), 'chest': (-16, 4, 10)})
    buckle = dict(g, **{'hips': (-6, 0, 6), 'spine': (-14, 0, 4), 'chest': (-12, 4, 8), 'head': (-14, 0, 10),
                        'upper_arm.L': (-30, -30, 0), 'upper_arm.R': (-20, 34, 0), 'forearm.L': (-40, 0, 0), 'forearm.R': (-30, 0, 0),
                        'thigh.L': (-40, -6, 6), 'thigh.R': (-34, 6, -6), 'shin.L': (64, 0, 0), 'shin.R': (58, 0, 0), 'foot.L': (-20, 0, 0), 'foot.R': (-20, 0, 0)})
    flat = {'root': (-84, 0, 6), 'hips': (-4, 0, 0), 'spine': (-6, 0, 0), 'chest': (-6, 0, 0), 'neck': (-8, 0, 0), 'head': (-12, 0, 18),
            'upper_arm.L': (-60, -58, 0), 'upper_arm.R': (-70, 62, 0), 'forearm.L': (-24, 0, 0), 'forearm.R': (-18, 0, 0),
            'thigh.L': (-26, -10, 8), 'thigh.R': (-10, 8, -8), 'shin.L': (34, 0, 0), 'shin.R': (20, 0, 0), 'foot.L': (-30, 0, 0), 'foot.R': (-28, 0, 0)}
    bounce = dict(flat, **{'root': (-76, 0, 6), 'head': (-4, 0, 18), 'upper_arm.L': (-52, -50, 0), 'upper_arm.R': (-62, 54, 0)})
    key(arm, 0, g, drop(0))
    key(arm, 4, hitp, {'hips': (0, 0.03, -0.02)})
    key(arm, 13, buckle, {'hips': (0, 0.04, -0.09)})
    key(arm, 22, dict(buckle, root=(-52, 0, 4)), {'hips': (0, 0.05, -0.1)})
    key(arm, 29, flat, {'hips': (0, 0.0, -0.1)})
    key(arm, 33, bounce, {'hips': (0, 0.0, -0.095)})
    key(arm, 40, flat, {'hips': (0, 0.0, -0.1)})
    acts['death'] = finish(arm, a)

    # deploy: drops in tucked, lands in a deep crouch (impact at frame 5), springs up to guard
    a = new_action(arm, 'deploy')
    air = dict(g, **{'hips': (-4, 0, 0), 'spine': (-6, 0, 0), 'upper_arm.L': (-60, -30, 10), 'upper_arm.R': (-60, 30, -10),
                     'forearm.L': (-70, 0, 0), 'forearm.R': (-70, 0, 0), 'thigh.L': (-40, -6, 6), 'thigh.R': (-20, 6, -6),
                     'shin.L': (60, 0, 0), 'shin.R': (40, 0, 0), 'foot.L': (10, 0, 0), 'foot.R': (10, 0, 0)})
    land = dict(g, **{'hips': (14, 0, 0), 'spine': (12, 0, 0), 'chest': (8, 0, 0), 'head': (-16, 0, 0),
                      'upper_arm.L': (-20, -34, 0), 'upper_arm.R': (-20, 34, 0), 'forearm.L': (-50, 0, 0), 'forearm.R': (-50, 0, 0),
                      'thigh.L': (-48, -8, 6), 'thigh.R': (-48, 8, -6), 'shin.L': (86, 0, 0), 'shin.R': (86, 0, 0), 'foot.L': (-38, 0, 0), 'foot.R': (-38, 0, 0)})
    rise = dict(g, **{'spine': (-2, 0, 0), 'chest': (-4, 0, 0), 'head': (-8, 0, 0), 'upper_arm.L': (-50, -20, 8), 'upper_arm.R': (-50, 20, -8), 'forearm.L': (-90, 0, 0), 'forearm.R': (-90, 0, 0)})
    key(arm, 0, air, {'hips': (0, 0, 0.02)})
    key(arm, 5, land, {'hips': (0, -0.01, -0.11)})
    key(arm, 8, land, {'hips': (0, -0.01, -0.1)})
    key(arm, 13, rise, {'hips': (0, 0, 0.006)})
    key(arm, 20, g, drop(0))
    acts['deploy'] = finish(arm, a)
    return acts


# ------------------------------------------------------------------ caster (ranged: hands pull in, then push out to fire)

def caster_ready(breath=0.0):
    """calm ready stance: forearms raised in front, hands open, weight centred"""
    return {
        'hips': (2, 0, 0), 'spine': (2 + breath, 0, 0), 'chest': (1 - breath * 2, 0, 0),
        'neck': (-2, 0, 0), 'head': (-3 + breath, 0, 0),
        'shoulder.L': (0, -breath, 0), 'shoulder.R': (0, breath, 0),
        'upper_arm.L': (-18, -8, 10), 'upper_arm.R': (-18, 8, -10),
        'forearm.L': (-58, 0, 0), 'forearm.R': (-58, 0, 0), 'hand.L': (-10, 0, 0), 'hand.R': (-10, 0, 0),
        'thigh.L': (-6, -3, 3), 'thigh.R': (-6, 3, -3), 'shin.L': (10, 0, 0), 'shin.R': (10, 0, 0),
        'foot.L': (-4, 0, 0), 'foot.R': (-4, 0, 0),
    }


def caster_clips(arm, stride):
    """walk / hit / death / deploy from the brawler set (any biped); a calmer idle and a two-handed cast"""
    acts = brawler_clips(arm, stride)
    for k in ('idle', 'attack', 'attackL'):
        act = acts.pop(k)
        for t in list(arm.animation_data.nla_tracks):
            if t.name == act.name:
                arm.animation_data.nla_tracks.remove(t)
        bpy.data.actions.remove(act)
    a = new_action(arm, 'idle')
    for f in range(0, 61, 5):
        br = math.sin(f / 60 * 2 * math.pi)
        key(arm, f, caster_ready(br), {'hips': (0, 0, -0.006 - 0.004 * br)})
    acts['idle'] = finish(arm, a, cyclic=True)
    # cast: draw the hands in to the chest, lean back (anticipation) -> both hands thrust out at frame 9 ->
    # hold the push, then ease back to ready
    a = new_action(arm, 'attack')
    r = caster_ready()
    gather = dict(r, **{'spine': (-6, 0, 0), 'chest': (-8, 0, 0), 'head': (-8, 0, 0),
                        'upper_arm.L': (-4, -18, 24), 'upper_arm.R': (-4, 18, -24), 'forearm.L': (-118, 0, 0), 'forearm.R': (-118, 0, 0),
                        'hand.L': (-24, 0, 0), 'hand.R': (-24, 0, 0), 'shin.L': (16, 0, 0), 'shin.R': (16, 0, 0)})
    push = dict(r, **{'spine': (10, 0, 0), 'chest': (12, 0, 0), 'head': (-12, 0, 0),
                      'upper_arm.L': (-80, -6, 6), 'upper_arm.R': (-80, 6, -6), 'forearm.L': (-6, 0, 0), 'forearm.R': (-6, 0, 0),
                      'hand.L': (18, 0, 0), 'hand.R': (18, 0, 0), 'thigh.L': (-18, -3, 3), 'thigh.R': (4, 3, -3), 'shin.L': (18, 0, 0)})
    over = dict(push, **{'chest': (15, 0, 0), 'upper_arm.L': (-86, -4, 4), 'upper_arm.R': (-86, 4, -4), 'hand.L': (24, 0, 0), 'hand.R': (24, 0, 0)})
    key(arm, 0, r)
    key(arm, 6, gather, {'hips': (0, 0.02, -0.02)})
    key(arm, 9, push, {'hips': (0, -0.025, -0.01)})
    key(arm, 14, over, {'hips': (0, -0.03, -0.01)})
    key(arm, 22, dict(r, **{'upper_arm.L': (-40, -8, 10), 'upper_arm.R': (-40, 8, -10), 'forearm.L': (-40, 0, 0), 'forearm.R': (-40, 0, 0)}))
    key(arm, 30, r)
    acts['attack'] = finish(arm, a)
    return acts


# ------------------------------------------------------------------ blob (goo: squash and stretch)

def blob_clips(arm, stride):
    """bones: body (lower half), upper, top. Scale is (x, y = up the bone, z)."""
    acts = {}

    def sq(k):  # squash (k > 0) / stretch (k < 0), keeping the volume
        return (1 + k * 0.5, 1 - k, 1 + k * 0.5)

    a = new_action(arm, 'idle')
    for f in range(0, 61, 5):
        t = f / 60 * 2 * math.pi
        b = math.sin(t)
        key(arm, f, {'upper': (2 * math.sin(t + 0.6), 0, 3 * math.sin(t * 0.5)), 'top': (4 * math.sin(t + 1.2), 0, 0)},
            scale={'body': sq(0.05 * b), 'upper': sq(-0.04 * b), 'top': sq(0.05 * math.sin(t + 1.0))})
    acts['idle'] = finish(arm, a, cyclic=True)

    # walk: two lurching hops per cycle: squash on landing, stretch and lean as it pushes off
    a = new_action(arm, 'walk')
    for f in range(0, 33, 2):
        ph = (f % 16) / 16 * 2 * math.pi
        up = max(0.0, math.sin(ph))
        land = max(0.0, -math.sin(ph))
        side = 1 if f < 16 else -1
        key(arm, f, {'body': (6, 0, 4 * side * up), 'upper': (8 - 10 * land, 0, -3 * side), 'top': (-6 + 14 * land, 0, 0)},
            {'body': (0, 0, 0.03 * up)}, scale={'body': sq(0.14 * land - 0.08 * up), 'upper': sq(0.06 * land - 0.06 * up), 'top': sq(-0.08 * land)})
    acts['walk'] = finish(arm, a, cyclic=True)

    # attack: rears up tall and back (anticipation) -> slams down and forward at frame 9 -> jiggles -> settles
    a = new_action(arm, 'attack')
    key(arm, 0, {}, scale={})
    key(arm, 6, {'body': (-8, 0, 0), 'upper': (-18, 0, 0), 'top': (-16, 0, 0)}, {'body': (0, 0.03, 0.02)}, scale={'body': sq(-0.12), 'upper': sq(-0.14), 'top': sq(-0.1)})
    key(arm, 9, {'body': (14, 0, 0), 'upper': (34, 0, 0), 'top': (28, 0, 0)}, {'body': (0, -0.06, -0.01)}, scale={'body': sq(0.22), 'upper': sq(0.14), 'top': sq(0.2)})
    key(arm, 13, {'body': (10, 0, 0), 'upper': (24, 0, 0), 'top': (12, 0, 0)}, {'body': (0, -0.05, 0)}, scale={'body': sq(0.08), 'upper': sq(-0.04), 'top': sq(-0.06)})
    key(arm, 19, {'body': (2, 0, 0), 'upper': (4, 0, 0), 'top': (-4, 0, 0)}, {'body': (0, -0.01, 0)}, scale={'body': sq(-0.04), 'upper': sq(0.03), 'top': sq(0.04)})
    key(arm, 30, {}, scale={})
    acts['attack'] = finish(arm, a)

    a = new_action(arm, 'hit')
    key(arm, 0, {}, scale={})
    key(arm, 3, {'upper': (-14, 0, 6), 'top': (-12, 0, 0)}, {'body': (0, 0.03, 0)}, scale={'body': sq(0.14), 'upper': sq(0.1)})
    key(arm, 7, {'upper': (6, 0, -3), 'top': (6, 0, 0)}, scale={'body': sq(-0.05), 'upper': sq(-0.04)})
    key(arm, 12, {}, scale={})
    acts['hit'] = finish(arm, a)

    # death: shudders, then melts into a puddle (the game sinks what is left)
    a = new_action(arm, 'death')
    key(arm, 0, {}, scale={})
    key(arm, 5, {'upper': (-16, 0, 8), 'top': (-20, 0, 0)}, scale={'body': sq(0.12), 'upper': sq(-0.1)})
    key(arm, 12, {'upper': (10, 0, -6), 'top': (16, 0, 0)}, scale={'body': sq(0.3), 'upper': sq(0.25), 'top': sq(0.2)})
    key(arm, 26, {'upper': (8, 0, 0), 'top': (20, 0, 0)}, scale={'body': (1.6, 0.35, 1.6), 'upper': (1.3, 0.4, 1.3), 'top': (1.2, 0.5, 1.2)})
    key(arm, 40, {'upper': (6, 0, 0), 'top': (16, 0, 0)}, scale={'body': (1.75, 0.22, 1.75), 'upper': (1.3, 0.3, 1.3), 'top': (1.1, 0.4, 1.1)})
    acts['death'] = finish(arm, a)

    # deploy: falls in stretched, splats flat at frame 5, wobbles back up
    a = new_action(arm, 'deploy')
    key(arm, 0, {}, {'body': (0, 0, 0.03)}, scale={'body': sq(-0.18), 'upper': sq(-0.12)})
    key(arm, 5, {'top': (10, 0, 0)}, scale={'body': sq(0.38), 'upper': sq(0.24), 'top': sq(0.2)})
    key(arm, 10, {'top': (-6, 0, 0)}, scale={'body': sq(-0.12), 'upper': sq(-0.1), 'top': sq(-0.1)})
    key(arm, 15, {}, scale={'body': sq(0.06), 'upper': sq(0.04)})
    key(arm, 20, {}, scale={})
    acts['deploy'] = finish(arm, a)
    return acts


# ------------------------------------------------------------------ crawler (six legs: tripod gait)

LEGS = ['leg1.L', 'leg2.L', 'leg3.L', 'leg1.R', 'leg2.R', 'leg3.R']
TRIPOD_A = {'leg1.L', 'leg2.R', 'leg3.L'}


def _leg(name, lift, swing):
    """upper leg bone pose: lift (deg, tip up) and swing (deg, tip forward), mirrored for the right side"""
    p = (0, -lift, -swing)
    return {name: p if name.endswith('.L') else (p[0], -p[1], -p[2])}


def _legs(lifts, swings=None, knee=None):
    out = {}
    for n in LEGS:
        out.update(_leg(n, lifts.get(n, 0), (swings or {}).get(n, 0)))
        k = (knee or {}).get(n, 0)
        lo = n.replace('leg', 'foot')
        out[lo] = (0, k, 0) if n.endswith('.L') else (0, -k, 0)
    return out


def crawler_clips(arm, stride):
    acts = {}
    a = new_action(arm, 'idle')
    for f in range(0, 61, 5):
        t = f / 60 * 2 * math.pi
        lifts = {n: 3 * math.sin(t * 2 + i) for i, n in enumerate(LEGS)}
        key(arm, f, dict(_legs(lifts), body=(3 * math.sin(t), 0, 4 * math.sin(t * 0.5))), {'body': (0, 0, 0.01 * math.sin(t * 2))})
    acts['idle'] = finish(arm, a, cyclic=True)

    # walk: tripods alternate; a lifted leg swings forward, planted legs push back
    a = new_action(arm, 'walk')
    for f in range(0, 33, 2):
        t = f / 32 * 2 * math.pi
        s_ = math.sin(t)
        lifts, swings = {}, {}
        for n in LEGS:
            ph = s_ if n in TRIPOD_A else -s_
            lifts[n] = 22 * max(0.0, ph)
            swings[n] = 18 * math.cos(t) * (1 if n in TRIPOD_A else -1)
        key(arm, f, dict(_legs(lifts, swings, {n: -0.6 * lifts[n] for n in LEGS}), body=(4, 0, 4 * s_)), {'body': (0, 0, 0.015 * abs(s_))})
    acts['walk'] = finish(arm, a, cyclic=True)

    # attack: rear up, front legs raised (anticipation) -> lunge down and bite at frame 9 -> recoil
    a = new_action(arm, 'attack')
    rest = _legs({})
    rear = dict(_legs({'leg1.L': 40, 'leg1.R': 40, 'leg2.L': 8, 'leg2.R': 8}, {'leg1.L': 20, 'leg1.R': 20}), body=(-22, 0, 0))
    bite = dict(_legs({'leg1.L': -6, 'leg1.R': -6}, {'leg1.L': 26, 'leg1.R': 26, 'leg3.L': -10, 'leg3.R': -10}), body=(20, 0, 0))
    key(arm, 0, rest)
    key(arm, 6, rear, {'body': (0, 0.04, 0.05)})
    key(arm, 9, bite, {'body': (0, -0.08, -0.03)})
    key(arm, 14, dict(bite, body=(12, 0, 0)), {'body': (0, -0.06, -0.02)})
    key(arm, 22, dict(_legs({}), body=(-3, 0, 0)), {'body': (0, -0.01, 0)})
    key(arm, 30, rest)
    acts['attack'] = finish(arm, a)

    a = new_action(arm, 'hit')
    key(arm, 0, rest)
    key(arm, 3, dict(_legs({n: 14 for n in LEGS}), body=(-14, 0, 8)), {'body': (0, 0.04, 0.02)})
    key(arm, 7, dict(_legs({n: -4 for n in LEGS}), body=(5, 0, -2)))
    key(arm, 12, rest)
    acts['hit'] = finish(arm, a)

    # death: hop, flip onto its back, legs curl up and twitch
    a = new_action(arm, 'death')
    curl = _legs({n: 50 for n in LEGS}, None, {n: -70 for n in LEGS})
    key(arm, 0, rest)
    key(arm, 5, dict(_legs({n: 20 for n in LEGS}), body=(-20, 0, 0)), {'body': (0, 0.02, 0.08)})
    # flips over around its own middle (the body bone starts at 0.2: lift it so the shell lands on the ground)
    key(arm, 14, dict(curl, body=(0, 100, 0)), {'body': (0, 0, 0.22)})
    key(arm, 22, dict(curl, body=(0, 180, 0)), {'body': (0, 0, 0.36)})
    key(arm, 30, dict(_legs({n: 60 for n in LEGS}, None, {n: -80 for n in LEGS}), body=(0, 175, 0)), {'body': (0, 0, 0.33)})
    key(arm, 40, dict(curl, body=(0, 180, 0)), {'body': (0, 0, 0.35)})
    acts['death'] = finish(arm, a)

    a = new_action(arm, 'deploy')
    key(arm, 0, dict(_legs({n: 30 for n in LEGS}), body=(0, 0, 0)), {'body': (0, 0, 0.05)})
    key(arm, 5, _legs({n: -14 for n in LEGS}, None, {n: 20 for n in LEGS}), {'body': (0, 0, -0.08)})
    key(arm, 11, _legs({n: 6 for n in LEGS}), {'body': (0, 0, 0.02)})
    key(arm, 20, rest)
    acts['deploy'] = finish(arm, a)
    return acts


# ------------------------------------------------------------------ hover (drone: body + spinning rotors)

ROTORS = ['rotor0', 'rotor1', 'rotor2', 'rotor3']


def hover_clips(arm, stride):
    acts = {}

    def rot(angle, sign=1):
        # the scanned rotor discs are not centred on a clean axis, so they are not spun (a spin is invisible at
        # battle size anyway): each rotor only wobbles a little with the motion
        w = math.sin(math.radians(angle) * 0.25)
        return {r: (4 * w * (1 if i % 2 else -1), 0, 0) for i, r in enumerate(ROTORS)}

    def loop(name, frames, turns, body):
        a = new_action(arm, name)
        step = 360 * turns / (frames - 1)
        for f in range(frames):
            pose, loc = body(f / (frames - 1) * 2 * math.pi)
            key(arm, f, dict(rot(step * f), **pose), loc)
        return finish(arm, a, cyclic=True)

    acts['idle'] = loop('idle', 61, 4, lambda t: ({'body': (3 * math.sin(t), 0, 4 * math.sin(t))}, {'body': (0, 0, 0.03 * math.sin(t * 2))}))
    acts['walk'] = loop('walk', 33, 3, lambda t: ({'body': (14, 2 * math.sin(t), 3 * math.sin(t))}, {'body': (0, 0, 0.02 * math.sin(t * 2))}))

    def oneshot(name, keys, frames, spin=30.0, slow=False):
        a = new_action(arm, name)
        ks = sorted(keys)
        for f in range(frames):
            # nearest preceding / following body key, eased between
            prev = max(k for k in ks if k <= f); nxt = min([k for k in ks if k >= f] or [prev])
            u = 0 if nxt == prev else (f - prev) / (nxt - prev)
            u = u * u * (3 - 2 * u)
            (pa, la), (pb, lb) = keys[prev], keys[nxt]
            pose = {k: tuple(pa.get(k, (0, 0, 0))[j] * (1 - u) + pb.get(k, (0, 0, 0))[j] * u for j in range(3)) for k in set(pa) | set(pb)}
            loc = {k: tuple(la.get(k, (0, 0, 0))[j] * (1 - u) + lb.get(k, (0, 0, 0))[j] * u for j in range(3)) for k in set(la) | set(lb)}
            ang = spin * f * (max(0.0, 1 - f / frames) if slow else 1)
            key(arm, f, dict(rot(ang), **pose), loc)
        return finish(arm, a)

    # attack: tips forward to aim and gathers (anticipation) -> recoils back as the laser fires at frame 9 -> settles
    acts['attack'] = oneshot('attack', {0: ({}, {}), 6: ({'body': (12, 0, 0)}, {'body': (0, -0.02, -0.02)}),
                                        9: ({'body': (-16, 0, 0)}, {'body': (0, 0.07, 0.02)}), 15: ({'body': (-6, 0, 0)}, {'body': (0, 0.03, 0.01)}),
                                        30: ({}, {})}, 31, spin=40)
    acts['hit'] = oneshot('hit', {0: ({}, {}), 3: ({'body': (-10, 18, 6)}, {'body': (0, 0.05, 0.03)}), 7: ({'body': (4, -6, -2)}, {}), 12: ({}, {})}, 13)
    # death: sparks out of control, spins and tips over; the game drops it to the ground
    acts['death'] = oneshot('death', {0: ({}, {}), 6: ({'body': (-20, 24, 40)}, {'body': (0, 0, 0.04)}), 18: ({'body': (24, 50, 110)}, {}),
                                       30: ({'body': (40, 70, 150)}, {}), 40: ({'body': (44, 74, 160)}, {})}, 41, spin=40, slow=True)
    acts['deploy'] = oneshot('deploy', {0: ({'body': (-10, 0, 0)}, {'body': (0, 0, 0.25)}), 5: ({'body': (6, 0, 0)}, {'body': (0, 0, -0.06)}),
                                         11: ({'body': (-3, 0, 0)}, {'body': (0, 0, 0.03)}), 20: ({}, {})}, 21, spin=36)
    return acts


# ------------------------------------------------------------------ runner (raptor + rider: two legs, tail, neck, head)

def runner_clips(arm, stride):
    acts = {}

    def legs(sw, lift_l=0.0, lift_r=0.0, crouch=0.0):
        # thigh rx > 0 swings the leg back; the shin folds forward when lifted
        return {'thigh.L': (sw - 10 * lift_l - crouch, 0, 0), 'thigh.R': (-sw - 10 * lift_r - crouch, 0, 0),
                'shin.L': (-36 * lift_l + crouch * 1.4, 0, 0), 'shin.R': (-36 * lift_r + crouch * 1.4, 0, 0),
                'foot.L': (20 * lift_l - crouch * 0.4, 0, 0), 'foot.R': (20 * lift_r - crouch * 0.4, 0, 0)}

    a = new_action(arm, 'idle')
    for f in range(0, 61, 5):
        t = f / 60 * 2 * math.pi
        b = math.sin(t)
        p = dict(legs(0, crouch=4 + 2 * b), hips=(2 * b, 0, 0), spine=(-1.5 * b, 0, 0), neck=(-3 * b, 0, 10 * math.sin(t * 0.5)),
                 head=(4 * math.sin(t + 0.8), 0, 8 * math.sin(t * 0.5 + 1)), tail1=(-4 * b, 0, 8 * math.sin(t)), tail2=(-6 * b, 0, 12 * math.sin(t - 0.7)),
                 rider=(3 * b, 0, 4 * math.sin(t * 0.5)), riderHead=(-2 * b, 0, -6 * math.sin(t * 0.5)))
        key(arm, f, p, {'hips': (0, 0, -0.006 * b)})
    acts['idle'] = finish(arm, a, cyclic=True)

    a = new_action(arm, 'walk')
    for f in range(0, 33, 2):
        t = f / 32 * 2 * math.pi
        s_, c = math.sin(t), math.cos(t)
        ll, lr = max(0.0, c), max(0.0, -c)
        p = dict(legs(30 * s_, ll, lr, 6), hips=(8, 0, 5 * s_), spine=(-2, 0, -3 * s_), neck=(-8 + 3 * abs(s_), 0, -2 * s_),
                 head=(-2 - 3 * abs(s_), 0, -1 * s_), tail1=(-6 + 4 * abs(s_), 0, -10 * s_), tail2=(-4, 0, -14 * s_),
                 rider=(6 - 6 * abs(s_), 0, -3 * s_), riderHead=(-4 + 4 * abs(s_), 0, 2 * s_))
        key(arm, f, p, {'hips': (0, 0, -0.012 + 0.026 * abs(math.sin(2 * t)) ** 0.8)})
    acts['walk'] = finish(arm, a, cyclic=True)

    # attack: rears its head back, mouth to the sky (anticipation) -> snaps down and forward at frame 9 -> shakes
    a = new_action(arm, 'attack')
    rest = dict(legs(0, crouch=4))
    rear = dict(legs(-6, crouch=10), hips=(-10, 0, 0), spine=(-8, 0, 0), neck=(-24, 0, 0), head=(-20, 0, 0), tail1=(10, 0, 0), tail2=(8, 0, 0),
                rider=(-10, 0, 0), riderHead=(-6, 0, 0))
    snap = dict(legs(10, crouch=14), hips=(10, 0, 0), spine=(10, 0, 0), neck=(26, 0, 0), head=(18, 0, 0), tail1=(-12, 0, 0), tail2=(-10, 0, 0),
                rider=(16, 0, 0), riderHead=(8, 0, 0))
    key(arm, 0, rest)
    key(arm, 6, rear, {'hips': (0, 0.03, 0.01)})
    key(arm, 9, snap, {'hips': (0, -0.06, -0.02)})
    key(arm, 13, dict(snap, head=(12, 0, 14), neck=(22, 0, -10)), {'hips': (0, -0.05, -0.02)})
    key(arm, 17, dict(snap, head=(12, 0, -12), neck=(20, 0, 8)), {'hips': (0, -0.04, -0.015)})
    key(arm, 30, rest)
    acts['attack'] = finish(arm, a)

    a = new_action(arm, 'hit')
    key(arm, 0, rest)
    key(arm, 3, dict(legs(-4, crouch=8), hips=(-8, 0, 4), neck=(-16, 0, 6), head=(-12, 0, 0), rider=(-14, 0, 0), tail1=(8, 0, 0)), {'hips': (0, 0.04, 0)})
    key(arm, 7, dict(legs(2, crouch=4), hips=(3, 0, -1), neck=(4, 0, 0), rider=(4, 0, 0)))
    key(arm, 12, rest)
    acts['hit'] = finish(arm, a)

    # death: stumbles, collapses onto its side, the rider tumbles; tail and head flop
    a = new_action(arm, 'death')
    key(arm, 0, rest)
    key(arm, 5, dict(legs(-8, 0.4, 0, 12), hips=(-8, 0, 6), neck=(-20, 0, 10), head=(-16, 0, 0), rider=(-18, 0, 0)), {'hips': (0, 0.03, 0)})
    key(arm, 14, dict(legs(10, 0.8, 0.6, 30), hips=(6, -40, 10), neck=(10, 0, 20), head=(10, 0, 10), rider=(-10, -30, 0), tail1=(0, 0, 20)), {'hips': (0, 0, -0.12)})
    key(arm, 24, dict(legs(20, 0.6, 0.9, 20), hips=(4, -86, 8), neck=(14, 10, 16), head=(18, 0, 6), rider=(-20, -40, 0), tail1=(4, 0, 14), tail2=(0, 0, 10)), {'hips': (0, 0, -0.26)})
    key(arm, 30, dict(legs(16, 0.5, 0.8, 18), hips=(4, -80, 8), neck=(10, 10, 16), head=(10, 0, 6), rider=(-16, -36, 0), tail1=(4, 0, 12)), {'hips': (0, 0, -0.24)})
    key(arm, 40, dict(legs(18, 0.5, 0.8, 18), hips=(4, -84, 8), neck=(12, 10, 16), head=(14, 0, 6), rider=(-18, -40, 0), tail1=(4, 0, 12)), {'hips': (0, 0, -0.26)})
    acts['death'] = finish(arm, a)

    a = new_action(arm, 'deploy')
    key(arm, 0, dict(legs(-10, 0.6, 0.6), neck=(-10, 0, 0), tail1=(-10, 0, 0), rider=(-8, 0, 0)), {'hips': (0, 0, 0.04)})
    key(arm, 5, dict(legs(4, crouch=30), hips=(10, 0, 0), neck=(14, 0, 0), head=(-10, 0, 0), tail1=(10, 0, 0), rider=(14, 0, 0)), {'hips': (0, 0, -0.09)})
    key(arm, 11, dict(legs(0, crouch=0), neck=(-6, 0, 0), head=(-8, 0, 0), tail1=(-6, 0, 0), rider=(-6, 0, 0)), {'hips': (0, 0, 0.01)})
    key(arm, 20, rest)
    acts['deploy'] = finish(arm, a)
    return acts


# ------------------------------------------------------------------ queen (flying caster: wings, robe, staff arm)

def _wings(up1, up2, fold=0.0):
    """wing pose: up1 / up2 = inner / outer segment raise (deg, tip up); fold swings them back (deg)"""
    return {'wing1.L': (0, -up1, fold), 'wing2.L': (0, -up2, fold * 0.6),
            'wing1.R': (0, up1, -fold), 'wing2.R': (0, up2, -fold * 0.6)}


def queen_clips(arm, stride):
    acts = {}
    base = {'upper_arm.L': (-10, 0, 0), 'forearm.L': (-20, 0, 0), 'upper_arm.R': (-14, 0, 0), 'forearm.R': (-10, 0, 0)}

    def flap(t, amp, lift=0.0):
        # down-stroke fast, up-stroke slow: the outer segment lags the inner one
        w = math.sin(t)
        return _wings(lift + amp * w, lift + amp * 1.3 * math.sin(t - 0.6))

    a = new_action(arm, 'idle')
    for f in range(0, 61, 3):
        t = f / 60 * 2 * math.pi
        p = dict(base, **flap(t * 2, 14, 6), hips=(2 * math.sin(t * 2 + 0.5), 0, 0), spine=(-1.5 * math.sin(t * 2), 0, 0),
                 head=(2 * math.sin(t), 0, 6 * math.sin(t)))
        key(arm, f, p, {'hips': (0, 0, 0.03 * math.sin(t * 2 - 1.2))})
    acts['idle'] = finish(arm, a, cyclic=True)

    a = new_action(arm, 'walk')
    for f in range(0, 33, 2):
        t = f / 32 * 2 * math.pi
        p = dict(base, **flap(t * 2, 22, 4), hips=(10, 0, 0), spine=(4, 0, 0), head=(-10, 0, 0), staff=(6, 0, 0))
        key(arm, f, p, {'hips': (0, 0, 0.035 * math.sin(t * 2 - 1.2))})
    acts['walk'] = finish(arm, a, cyclic=True)

    # attack: lifts the staff high and back, wings flare (anticipation) -> thrusts it forward at frame 9 -> holds, settles
    a = new_action(arm, 'attack')
    # (kept modest: the staff and wings overlap the cape, so big swings would drag cloth with them)
    raise_ = dict(base, **_wings(14, 16), hips=(-6, 0, 0), spine=(-8, 0, 0), chest=(-8, 0, 6), head=(-8, 0, 0),
                  **{'upper_arm.R': (-34, 0, 4), 'forearm.R': (-22, 0, 0), 'upper_arm.L': (-30, 0, -10)})
    thrust = dict(base, **_wings(-4, -6), hips=(6, 0, 0), spine=(10, 0, 0), chest=(10, 0, -6), head=(4, 0, 0),
                  **{'upper_arm.R': (-30, 0, -2), 'forearm.R': (-4, 0, 0), 'upper_arm.L': (-6, 0, 0)})
    key(arm, 0, dict(base, **_wings(6, 6)))
    key(arm, 6, raise_, {'hips': (0, 0.02, 0.03)})
    key(arm, 9, thrust, {'hips': (0, -0.04, -0.01)})
    key(arm, 15, dict(thrust, **_wings(2, 0)), {'hips': (0, -0.03, 0)})
    key(arm, 30, dict(base, **_wings(6, 6)))
    acts['attack'] = finish(arm, a)

    a = new_action(arm, 'hit')
    key(arm, 0, dict(base, **_wings(6, 6)))
    key(arm, 3, dict(base, **_wings(30, 40), spine=(-12, 0, 4), head=(-14, 0, 6)), {'hips': (0, 0.05, 0.02)})
    key(arm, 7, dict(base, **_wings(0, 0), spine=(4, 0, 0)))
    key(arm, 12, dict(base, **_wings(6, 6)))
    acts['hit'] = finish(arm, a)

    # death: a last flare of the wings, they fold, she slumps forward (the game drops her to the ground)
    a = new_action(arm, 'death')
    key(arm, 0, dict(base, **_wings(6, 6)))
    key(arm, 5, dict(base, **_wings(40, 50), spine=(-16, 0, 0), head=(-20, 0, 0)), {'hips': (0, 0.03, 0.03)})
    key(arm, 16, dict(base, **_wings(-30, -50, 30), spine=(20, 0, 6), chest=(16, 0, 0), head=(24, 0, 10),
                      **{'upper_arm.R': (10, 0, 20), 'upper_arm.L': (10, 0, -20)}), {'hips': (0, -0.02, -0.06)})
    key(arm, 40, dict(base, **_wings(-40, -60, 40), spine=(30, 0, 8), chest=(20, 0, 0), head=(30, 0, 14),
                      **{'upper_arm.R': (20, 0, 24), 'upper_arm.L': (20, 0, -24)}), {'hips': (0, -0.04, -0.12)})
    acts['death'] = finish(arm, a)

    # deploy: arrives with the wings high, a big down-beat as she lands (frame 5), settles into the hover
    a = new_action(arm, 'deploy')
    key(arm, 0, dict(base, **_wings(50, 60)), {'hips': (0, 0, 0.08)})
    key(arm, 5, dict(base, **_wings(-30, -40), spine=(8, 0, 0)), {'hips': (0, 0, -0.05)})
    key(arm, 12, dict(base, **_wings(16, 22)), {'hips': (0, 0, 0.02)})
    key(arm, 20, dict(base, **_wings(6, 6)))
    acts['deploy'] = finish(arm, a)
    return acts


# ------------------------------------------------------------------ dragon (flying, four legs, wings)

def dragon_clips(arm, stride):
    """always airborne (the game lifts it to its hover height): legs tucked, wings carry the motion"""
    acts = {}
    tuck = {'upper_arm.L': (-30, 0, 0), 'forearm.L': (50, 0, 0), 'upper_arm.R': (-30, 0, 0), 'forearm.R': (50, 0, 0),
            'thigh.L': (30, 0, 0), 'shin.L': (-30, 0, 0), 'thigh.R': (30, 0, 0), 'shin.R': (-30, 0, 0)}

    def flap(t, amp, lift=0.0):
        return _wings(lift + amp * math.sin(t), lift + amp * 1.25 * math.sin(t - 0.7))

    def tail(t, amp):
        return {'tail1': (4 * math.sin(t), 0, amp * math.sin(t)), 'tail2': (0, 0, amp * 1.3 * math.sin(t - 0.8)),
                'tail3': (0, 0, amp * 1.6 * math.sin(t - 1.6))}

    a = new_action(arm, 'idle')
    for f in range(0, 61, 3):
        t = f / 60 * 2 * math.pi
        p = dict(tuck, **flap(t * 2, 28, 8), **tail(t, 10), neck=(-3 * math.sin(t * 2 - 1), 0, 5 * math.sin(t)), head=(3 * math.sin(t * 2), 0, 0))
        key(arm, f, p, {'hips': (0, 0, 0.04 * math.sin(t * 2 - 1.4))})
    acts['idle'] = finish(arm, a, cyclic=True)

    a = new_action(arm, 'walk')
    for f in range(0, 33, 2):
        t = f / 32 * 2 * math.pi
        p = dict(tuck, **flap(t * 2, 30, 2), **tail(t * 2, 7), hips=(10, 0, 0), neck=(-12, 0, 0), head=(-6, 0, 0))
        key(arm, f, p, {'hips': (0, 0, 0.05 * math.sin(t * 2 - 1.4))})
    acts['walk'] = finish(arm, a, cyclic=True)

    # attack: rears back with the wings high and the head up (wind-up) -> lunges, jaw-first breath at frame 9 -> holds, settles
    a = new_action(arm, 'attack')
    rear = dict(tuck, **_wings(46, 54), hips=(-16, 0, 0), chest=(-10, 0, 0), neck=(-24, 0, 0), head=(-18, 0, 0), **tail(0, 0))
    lunge = dict(tuck, **_wings(-26, -34), hips=(10, 0, 0), chest=(8, 0, 0), neck=(22, 0, 0), head=(10, 0, 0),
                 tail1=(-10, 0, 0), tail2=(-8, 0, 0))
    key(arm, 0, dict(tuck, **_wings(8, 8)))
    key(arm, 6, rear, {'hips': (0, 0.05, 0.04)})
    key(arm, 9, lunge, {'hips': (0, -0.07, -0.02)})
    key(arm, 15, dict(lunge, **_wings(-18, -24)), {'hips': (0, -0.06, -0.02)})
    key(arm, 30, dict(tuck, **_wings(8, 8)))
    acts['attack'] = finish(arm, a)

    a = new_action(arm, 'hit')
    key(arm, 0, dict(tuck, **_wings(8, 8)))
    key(arm, 3, dict(tuck, **_wings(28, 34), hips=(-10, 0, 6), neck=(-16, 0, 10), head=(-12, 0, 0)), {'hips': (0, 0.06, 0.03)})
    key(arm, 7, dict(tuck, **_wings(-6, -8), neck=(6, 0, 0)))
    key(arm, 12, dict(tuck, **_wings(8, 8)))
    acts['hit'] = finish(arm, a)

    # death: a last wing flare (head thrown back), then the wings drop and it falls nose-first
    # (no roll: the scan's wing membranes crumple when twisted; the game lowers it to the ground)
    a = new_action(arm, 'death')
    key(arm, 0, dict(tuck, **_wings(8, 8)))
    key(arm, 5, dict(tuck, **_wings(42, 50), hips=(-14, 0, 0), neck=(-24, 0, 0), head=(-16, 0, 0)), {'hips': (0, 0, 0.04)})
    key(arm, 18, dict(tuck, **_wings(-24, -30, 8), hips=(14, 0, 4), neck=(26, 0, 10), head=(18, 0, 6), tail1=(-8, 0, 12)),
        {'hips': (0, 0, -0.05)})
    key(arm, 40, dict(tuck, **_wings(-30, -36, 12), hips=(18, 0, 6), neck=(30, 0, 14), head=(22, 0, 8), tail1=(-10, 0, 16), tail2=(0, 0, 12)),
        {'hips': (0, 0, -0.1)})
    acts['death'] = finish(arm, a)

    # deploy: swoops in with the wings high, a big down-beat as it arrives (frame 5), settles into the hover
    a = new_action(arm, 'deploy')
    key(arm, 0, dict(tuck, **_wings(60, 70), neck=(-10, 0, 0)), {'hips': (0, 0, 0.1)})
    key(arm, 5, dict(tuck, **_wings(-36, -46), hips=(8, 0, 0), neck=(10, 0, 0)), {'hips': (0, 0, -0.06)})
    key(arm, 12, dict(tuck, **_wings(24, 30)), {'hips': (0, 0, 0.02)})
    key(arm, 20, dict(tuck, **_wings(8, 8)))
    acts['deploy'] = finish(arm, a)
    return acts


STYLES = {'brawler': brawler_clips, 'caster': caster_clips, 'blob': blob_clips, 'crawler': crawler_clips, 'hover': hover_clips,
          'runner': runner_clips, 'queen': queen_clips, 'dragon': dragon_clips}


# ------------------------------------------------------------------ kaiju (Reactor Rex: slow, colossal, planted feet)

# leg joints in the rest pose (y, z): hip, knee, ankle (tools/blender/models.py 'reactor-rex'); the
# hips bone pivots on its head
_K_HIPS = (0.07, 0.43)
_K_LEG = {'H': (0.02, 0.42), 'K': (-0.055, 0.235), 'A': (0.01, 0.075)}


def _rot2(v, deg):
    """rotate (y, z) by `deg` about the X axis (positive tips +y towards +z)"""
    a = math.radians(deg)
    return (v[0] * math.cos(a) - v[1] * math.sin(a), v[0] * math.sin(a) + v[1] * math.cos(a))


def _leg_ik(side, ankle, hips_loc=(0, 0, 0), hips_rx=0.0, foot_pitch=0.0, hips_ry=0.0):
    """thigh / shin / foot rotations (deg) that put the ankle at `ankle` (y, z), knee forward;
    the foot keeps its rest angle plus `foot_pitch` (> 0: toes down)"""
    H0, K0, A0 = _K_LEG['H'], _K_LEG['K'], _K_LEG['A']
    lt, ls = math.dist(H0, K0), math.dist(K0, A0)
    r = _rot2((H0[0] - _K_HIPS[0], H0[1] - _K_HIPS[1]), hips_rx)
    # a roll of the hips lifts one hip joint and drops the other
    hz = -(0.14 if side == 'L' else -0.14) * math.sin(math.radians(hips_ry))
    H = (_K_HIPS[0] + r[0] + hips_loc[1], _K_HIPS[1] + r[1] + hips_loc[2] + hz)
    dy, dz = ankle[0] - H[0], ankle[1] - H[1]
    d = min(max(math.hypot(dy, dz), 0.05), (lt + ls) * 0.998)
    al = math.atan2(dz, dy)
    be = math.acos(max(-1.0, min(1.0, (lt * lt + d * d - ls * ls) / (2 * lt * d))))
    best = None
    for phi in (al + be, al - be):
        K = (H[0] + lt * math.cos(phi), H[1] + lt * math.sin(phi))
        if best is None or K[0] < best[1][0]:
            best = (phi, K)
    pt, K = best
    A = (H[0] + d * math.cos(al), H[1] + d * math.sin(al))
    ps = math.atan2(A[1] - K[1], A[0] - K[0])
    pt0 = math.atan2(K0[1] - H0[1], K0[0] - H0[0])
    ps0 = math.atan2(A0[1] - K0[1], A0[0] - K0[0])
    dt, ds = math.degrees(pt - pt0), math.degrees(ps - ps0)
    return {f'thigh.{side}': (dt - hips_rx, 0, 0), f'shin.{side}': (ds - dt, 0, 0), f'foot.{side}': (foot_pitch - ds, 0, 0)}


def _tail(t, amp, lift=0.0, lag=0.75):
    """a heavy tail: the sway travels down the chain, growing towards the tip"""
    return {f'tail{i + 1}': (lift * (0.6 + 0.2 * i), 0, amp * (0.55 + 0.3 * i) * math.sin(t - lag * i)) for i in range(5)}


def _fcurves(act):
    return act.fcurves if hasattr(act, 'fcurves') else [fc for layer in act.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]


def _settle_on_ground(arm, act, frames, groups=None):
    """the death clip ends ON the ground: measure the posed mesh's lowest point on the given frames
    and move the root so it touches z = 0 (only vertices mostly weighted to `groups` count, so the
    torso rests on the ground and a stray claw may sink into it)"""
    mesh = next((c for c in arm.children if c.type == 'MESH'), None)
    if mesh is None:
        return
    idx = []
    if groups:
        gi = {mesh.vertex_groups[g].index for g in groups if g in mesh.vertex_groups}
        for v in mesh.data.vertices:
            w = sum(g.weight for g in v.groups if g.group in gi)
            if w > 0.6:
                idx.append(v.index)
    arm.animation_data.action = act
    if getattr(arm.animation_data, 'action_slot', None) is None and getattr(act, 'slots', None):
        arm.animation_data.action_slot = act.slots[0]
    # root's local axes: the root bone points straight up, so its local Y is world Z
    zc = [fc for fc in _fcurves(act) if fc.data_path == 'pose.bones["root"].location' and fc.array_index == 1]
    for f in frames:
        bpy.context.scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        ev = mesh.evaluated_get(dg)
        zs = [(mesh.matrix_world @ ev.data.vertices[i].co).z for i in idx] if idx else [(mesh.matrix_world @ v.co).z for v in ev.data.vertices]
        lo = min(zs)
        for fc in zc:
            for kp in fc.keyframe_points:
                if int(round(kp.co[0])) == f:
                    kp.co[1] -= lo
                    kp.handle_left[1] -= lo
                    kp.handle_right[1] -= lo
            fc.update()
    arm.animation_data.action = None


def kaiju_clips(arm, stride):
    """Reactor Rex: everything slow and heavy. Feet stay planted (2-bone IK in the side plane)."""
    acts = {}
    A0 = _K_LEG['A']
    base = {'neck': (4, 0, 0), 'head': (-4, 0, 0), 'upper_arm.L': (-8, 4, 0), 'upper_arm.R': (-8, -4, 0),
            'forearm.L': (-10, 0, 0), 'forearm.R': (-10, 0, 0), 'hand.L': (8, 0, 0), 'hand.R': (8, 0, 0)}

    def legs(hl=(0, 0, 0), hrx=0.0, hry=0.0, al=None, ar=None, pl=0.0, pr=0.0):
        p = _leg_ik('L', al or A0, hl, hrx, pl, hry)
        p.update(_leg_ik('R', ar or A0, hl, hrx, pr, hry))
        return p

    def pose(*parts, **kw):
        out = {}
        for p in parts:
            out.update(p)
        out.update(kw)
        return out

    # ---- idle: 3 s loop. Deep breaths (the chest swells), a slow look around, the tail sways
    a = new_action(arm, 'idle')
    for f in range(0, 91, 5):
        t = f / 90 * 2 * math.pi
        br = math.sin(t)
        hl = (0, 0, -0.004 - 0.004 * br)
        p = pose(base, legs(hl), _tail(t, 7),
                 hips=(1.5 * br, 0, 0), spine=(-1.5 * br, 0, 0), chest=(-2 * br, 0, 2 * math.sin(t * 0.5)),
                 neck=(4 + 2 * br, 0, 6 * math.sin(t + 0.6)), head=(-4 - 3 * br, 0, 5 * math.sin(t + 1.2)), jaw=(1.5 + 1.5 * br, 0, 0),
                 **{'upper_arm.L': (-8 - 2 * br, 4, 0), 'upper_arm.R': (-8 - 2 * br, -4, 0)})
        key(arm, f, p, {'hips': hl}, {'chest': (1 + 0.018 * br, 1, 1 + 0.024 * br), 'spine': (1 + 0.01 * br, 1, 1 + 0.012 * br)})
    acts['idle'] = finish(arm, a, cyclic=True)

    # ---- walk: one cycle = two steps (48 frames). Lumbering: a long stance (60 %), the weight rolls onto
    # each planted foot (the hips shift and roll over it), a heavy drop on contact, the tail counter-swings
    a = new_action(arm, 'walk')
    stance = 0.6
    travel = 2 * stride * stance          # a planted foot moves back this far while the body walks on

    def foot(u):
        """ankle (y, z) and toe pitch at cycle phase u (0 = this foot's contact)"""
        u %= 1.0
        if u < stance:
            k = u / stance
            return (A0[0] - travel / 2 + travel * k, A0[1]), 0.0
        k = (u - stance) / (1 - stance)
        e = k * k * (3 - 2 * k)
        return (A0[0] + travel / 2 - travel * e, A0[1] + 0.06 * math.sin(math.pi * k) ** 0.8), 14 * math.sin(math.pi * k) - (10 if k < 0.2 else 0)
    for f in range(0, 49, 2):
        u = f / 48
        t = u * 2 * math.pi
        al, pl = foot(u)
        ar, pr = foot(u + 0.5)
        # body: lowest just after each contact, highest at mid-stance; shifts over the planted foot
        drop = -0.006 - 0.012 * max(0.0, math.cos(4 * math.pi * (u - 0.06))) ** 2
        side = math.cos(2 * math.pi * (u - stance / 2))      # +1 over the left foot, -1 over the right
        hl = (0.016 * side, 0, drop)
        hry = 3.5 * side
        p = pose(base, legs(hl, 4, hry, al, ar, pl, pr), _tail(t + math.pi, 9, lift=-2),
                 hips=(4, hry, -4 * math.sin(t)), spine=(2, -1.5 * side, 3 * math.sin(t)), chest=(3, -2 * side, 4 * math.sin(t)),
                 neck=(6, 0, -3 * math.sin(t)), head=(-6 + 3 * max(0.0, math.cos(4 * math.pi * (u - 0.1))), 1.5 * side, -2 * math.sin(t)),
                 jaw=(2, 0, 0),
                 **{'upper_arm.L': (-8 + 10 * math.sin(t), 6, 0), 'upper_arm.R': (-8 - 10 * math.sin(t), -6, 0),
                    'forearm.L': (-14 - 6 * max(0.0, math.sin(t)), 0, 0), 'forearm.R': (-14 - 6 * max(0.0, -math.sin(t)), 0, 0)})
        key(arm, f, p, {'hips': hl})
    acts['walk'] = finish(arm, a, cyclic=True)

    # ---- attack: the stomp (right foot; attack_alt = the left). Weight onto the other leg, the foot
    # rises high (knee up, chest rears back), SLAMS down at frame 24 (impact) with a deep body dip,
    # arms and head driving down, the tail whipping up; a heavy recovery
    def stomp(name, s):
        sx = 1 if s == 'R' else -1             # +x = the weight shifts over the left leg
        a = new_action(arm, name)
        rest = pose(base, legs(), _tail(0, 0))

        def lg(hl, hrx, hry, lift_y, lift_z, pitch):
            fp = (A0[0] + lift_y, A0[1] + lift_z)
            if s == 'R':
                return legs(hl, hrx, hry, A0, fp, 0, pitch)
            return legs(hl, hrx, hry, fp, A0, pitch, 0)

        def arms(rx, spread, fore):
            return {'upper_arm.L': (rx, 4 + spread, 0), 'upper_arm.R': (rx, -4 - spread, 0), 'forearm.L': (fore, 0, 0), 'forearm.R': (fore, 0, 0)}

        key(arm, 0, rest, {'hips': (0, 0, -0.004)})
        hl = (0.03 * sx, 0.005, -0.01)
        key(arm, 10, pose(base, lg(hl, -2, 5 * sx, -0.02, 0.03, 10), _tail(0, 0, lift=4), hips=(-2, 5 * sx, 0), chest=(-4, 0, -4 * sx),
                          neck=(0, 0, 0), head=(-6, 0, 0), **arms(-14, 6, -16)), {'hips': hl})
        hl = (0.035 * sx, 0.012, 0.008)
        key(arm, 18, pose(base, lg(hl, -4, 6 * sx, -0.07, 0.16, 6), _tail(0, 0, lift=8), hips=(-4, 6 * sx, 0), spine=(-3, 0, 0), chest=(-5, 0, -6 * sx),
                          neck=(-2, 0, 0), head=(-6, 0, 0), jaw=(10, 0, 0), **arms(-34, 14, -30)), {'hips': hl})
        hl = (0.02 * sx, -0.02, -0.05)
        slam = pose(base, lg(hl, 6, 2 * sx, -0.1, 0.0, 0), _tail(0, 0, lift=-8), hips=(6, 2 * sx, 0), spine=(4, 0, 0), chest=(6, 0, 4 * sx),
                    neck=(6, 0, 0), head=(0, 0, 0), jaw=(18, 0, 0), **arms(16, 2, -6))
        key(arm, 24, slam, {'hips': hl})
        hl = (0.018 * sx, -0.024, -0.062)
        key(arm, 28, pose(slam, lg(hl, 7, 2 * sx, -0.1, 0.0, 0), _tail(0, 0, lift=6), hips=(7, 2 * sx, 0), chest=(7, 0, 5 * sx), head=(2, 0, 0), jaw=(12, 0, 0)), {'hips': hl})
        hl = (0.01 * sx, -0.012, -0.03)
        key(arm, 36, pose(base, lg(hl, 3, sx, -0.06, 0.0, 0), _tail(0, 0, lift=-2), hips=(3, sx, 0), chest=(3, 0, 2 * sx), head=(0, 0, 0), jaw=(4, 0, 0),
                          **arms(-4, 2, -12)), {'hips': hl})
        key(arm, 44, rest, {'hips': (0, 0, -0.004)})
        return finish(arm, a)

    acts['attack'] = stomp('attack', 'R')
    acts['attack_alt'] = stomp('attack_alt', 'L')

    # ---- hit: a heavy flinch (0.5 s): chest and head snap back and aside, the tail jerks
    a = new_action(arm, 'hit')
    rest = pose(base, legs(), _tail(0, 0))
    key(arm, 0, rest, {'hips': (0, 0, -0.004)})
    hl = (0, 0.02, -0.012)
    key(arm, 4, pose(base, legs(hl, -5), _tail(0, 0, lift=6), hips=(-5, 0, 0), spine=(-6, 0, 3), chest=(-8, 2, 6), neck=(-8, 0, 0), head=(-14, 4, 10), jaw=(12, 0, 0),
                     **{'upper_arm.L': (-20, 12, 0), 'upper_arm.R': (-16, -12, 0)}), {'hips': hl})
    hl = (0, -0.006, -0.01)
    key(arm, 9, pose(base, legs(hl, 3), _tail(0, 0, lift=-3), hips=(3, 0, 0), chest=(4, 0, -2), head=(2, 0, -2)), {'hips': hl})
    key(arm, 15, rest, {'hips': (0, 0, -0.004)})
    acts['hit'] = finish(arm, a)

    # ---- death (2.4 s): a last roar to the sky, the knees buckle, it topples forward and over onto its
    # left side, the tail and head slam down, a final shudder; it ends lying on the ground
    a = new_action(arm, 'death')
    key(arm, 0, rest, {'hips': (0, 0, -0.004)})
    hl = (0, 0.02, 0.0)
    key(arm, 8, pose(base, legs(hl, -4), _tail(0, 0, lift=10), hips=(-4, 0, 0), spine=(-4, 0, 0), chest=(-6, 0, 0), neck=(-10, 0, 0), head=(-12, 0, 0), jaw=(34, 0, 0),
                     **{'upper_arm.L': (-30, 18, 0), 'upper_arm.R': (-30, -18, 0), 'forearm.L': (-30, 0, 0), 'forearm.R': (-30, 0, 0)}), {'hips': hl})
    hl = (0.02, -0.02, -0.09)
    buckle = pose(base, legs(hl, 14, 6, (A0[0] - 0.01, A0[1]), (A0[0] + 0.02, A0[1])), _tail(0, 0, lift=-4), hips=(14, 6, 4), spine=(10, 0, 4), chest=(10, 4, 6),
                  neck=(10, 0, 4), head=(14, 0, 6), jaw=(20, 0, 0),
                  **{'upper_arm.L': (6, 10, 0), 'upper_arm.R': (-4, -14, 0), 'forearm.L': (-20, 0, 0), 'forearm.R': (-16, 0, 0)})
    key(arm, 22, buckle, {'hips': hl})
    # topple: the root rolls the body over onto its left side (+x) and pitches it forward; the legs fold
    fold = {'thigh.L': (-34, 0, 0), 'shin.L': (52, 0, 0), 'foot.L': (-14, 0, 0), 'thigh.R': (-24, 0, 0), 'shin.R': (40, 0, 0), 'foot.R': (-14, 0, 0)}
    over = pose(base, fold, _tail(0, 0), root=(10, 42, 0), hips=(10, 0, 4), spine=(4, 0, 4), chest=(4, 0, 6), neck=(4, 0, 8), head=(6, 0, 10), jaw=(22, 0, 0),
                **{'upper_arm.L': (-30, 30, 0), 'upper_arm.R': (-30, -30, 0), 'forearm.L': (-20, 0, 0), 'forearm.R': (-30, 0, 0)})
    key(arm, 34, over, {'root': (0.05, -0.05, 0.0), 'hips': (0, 0, -0.04)})
    down = pose(over, _tail(0, 0), root=(6, 84, 0), hips=(6, 0, 2), neck=(0, 0, 6), head=(0, 0, 8), jaw=(28, 0, 0),
                **{'upper_arm.L': (-10, 20, 0), 'upper_arm.R': (-20, -10, 0), 'forearm.L': (-10, 0, 0), 'forearm.R': (-16, 0, 0)})
    key(arm, 46, down, {'root': (0.1, -0.08, 0.0), 'hips': (0, 0, -0.04)})
    key(arm, 52, pose(down, root=(6, 80, 0), head=(-4, 0, 8)), {'root': (0.1, -0.08, 0.0), 'hips': (0, 0, -0.04)})
    key(arm, 60, pose(down, root=(6, 85, 0), jaw=(30, 0, 0)), {'root': (0.1, -0.08, 0.0), 'hips': (0, 0, -0.04)})
    key(arm, 72, pose(down, root=(6, 85, 0), jaw=(24, 0, 0)), {'root': (0.1, -0.08, 0.0), 'hips': (0, 0, -0.04)})
    acts['death'] = finish(arm, a)
    _settle_on_ground(arm, acts['death'], [46, 52, 60, 72], ['hips', 'spine', 'chest', 'tail1', 'tail2'])

    # ---- deploy: lands crouched (the drop), rises, rears its head and ROARS (jaw wide, arms out, tail up),
    # then settles into its stance (1.6 s)
    a = new_action(arm, 'deploy')
    hl = (0, 0.0, -0.07)
    key(arm, 0, pose(base, legs(hl, 12), _tail(0, 0, lift=-6), hips=(12, 0, 0), chest=(10, 0, 0), neck=(10, 0, 0), head=(10, 0, 0)), {'hips': hl})
    hl = (0, 0.0, -0.08)
    key(arm, 5, pose(base, legs(hl, 14), _tail(0, 0, lift=-10), hips=(14, 0, 0), chest=(12, 0, 0), neck=(12, 0, 0), head=(12, 0, 0),
                     **{'upper_arm.L': (6, 10, 0), 'upper_arm.R': (6, -10, 0)}), {'hips': hl})
    hl = (0, 0.02, 0.0)
    rear = pose(base, legs(hl, -5), _tail(0, 0, lift=8), hips=(-5, 0, 0), spine=(-5, 0, 0), chest=(-7, 0, 0), neck=(-10, 0, 0), head=(-12, 0, 0), jaw=(30, 0, 0),
                **{'upper_arm.L': (-40, 26, 0), 'upper_arm.R': (-40, -26, 0), 'forearm.L': (-30, 0, 0), 'forearm.R': (-30, 0, 0), 'hand.L': (-10, 0, 0), 'hand.R': (-10, 0, 0)})
    key(arm, 15, rear, {'hips': hl})
    for i, f in enumerate(range(18, 37, 3)):
        tr = 1.5 * (1 if i % 2 else -1)          # the roar shakes the whole body
        key(arm, f, pose(rear, _tail(f / 6, 4, lift=10), chest=(-7 + tr, 0, tr), neck=(-11, 0, tr), head=(-13 - tr, tr, 0), jaw=(38 + tr, 0, 0)),
            {'hips': (0, 0.02, 0.002 * tr)})
    key(arm, 40, pose(base, legs((0, 0.01, -0.012), -2), _tail(0, 0, lift=2), hips=(-2, 0, 0), chest=(-3, 0, 0), neck=(-4, 0, 0), head=(-8, 0, 0), jaw=(10, 0, 0)),
        {'hips': (0, 0.01, -0.012)})
    key(arm, 48, pose(base, legs((0, 0, -0.004)), _tail(0, 0)), {'hips': (0, 0, -0.004)})
    acts['deploy'] = finish(arm, a)
    return acts


STYLES['kaiju'] = kaiju_clips
