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


def _apply(arm, pose, loc):
    for pb in arm.pose.bones:
        R = pb.bone.matrix_local.to_3x3()
        Ri = R.inverted()
        r = pose.get(pb.name, (0, 0, 0))
        W = Euler([math.radians(v) for v in r], 'XYZ').to_matrix()
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (Ri @ W @ R).to_quaternion()
        pb.location = Ri @ Vector(loc.get(pb.name, (0, 0, 0)))
        pb.scale = (1, 1, 1)


def key(arm, frame, pose, loc=None, interp=None):
    _apply(arm, pose, loc or {})
    for pb in arm.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        pb.keyframe_insert('location', frame=frame)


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


STYLES = {'brawler': brawler_clips}
