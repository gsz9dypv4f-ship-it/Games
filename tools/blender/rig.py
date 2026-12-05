"""Skeleton + skin weights for the scanned models.

Blender space: Z up, facing -Y, x = the character's left. The humanoid skeleton:

  root ─ hips ─ spine ─ chest ─ neck ─ head
                         ├─ shoulder.L ─ upper_arm.L ─ forearm.L ─ hand.L   (and .R)
         hips ─ thigh.L ─ shin.L ─ foot.L                                    (and .R)

Weights come from Blender's bone-heat (automatic weights); any vertex heat leaves
unweighted (scans are rarely watertight) is filled from its nearest bone segment,
then the weights are smoothed a little and limited to 4 bones per vertex (glTF).
"""
import bpy
import numpy as np
from mathutils import Vector

from lib import joint_depth, log, select_only, verts_np

HUMANOID_BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head',
                  'shoulder.L', 'upper_arm.L', 'forearm.L', 'hand.L', 'thigh.L', 'shin.L', 'foot.L',
                  'shoulder.R', 'upper_arm.R', 'forearm.R', 'hand.R', 'thigh.R', 'shin.R', 'foot.R']


def humanoid_joints(obj, J):
    """joint positions (Blender space) from the per-model table, depth measured from the mesh"""
    co = verts_np(obj)
    P = {}
    for side, s in (('L', 1), ('R', -1)):
        for k in ('hip', 'knee', 'ankle', 'shoulder', 'elbow', 'wrist', 'hand'):
            x, z = J[k][0] * s, J[k][1]
            P[f'{k}.{side}'] = Vector((x, joint_depth(co, x, z), z))
        a = P[f'ankle.{side}']
        P[f'toe.{side}'] = Vector((a.x, a.y - 0.09, 0.02))
        P[f'clav.{side}'] = Vector((0.06 * s, joint_depth(co, 0.06 * s, J['shoulder'][1]), J['shoulder'][1] + 0.005))
    for k in ('pelvis', 'spine', 'chest', 'neck'):
        P[k] = Vector((0, joint_depth(co, 0, J[k]), J[k]))
    P['headBase'] = Vector((0, P['neck'].y, J['neck'] + (J['headTop'] - J['neck']) * 0.3))
    P['headTop'] = Vector((0, P['neck'].y, J['headTop']))
    return P


def build_humanoid(obj, J):
    P = humanoid_joints(obj, J)
    arm_data = bpy.data.armatures.new('skeleton')
    arm = bpy.data.objects.new('skeleton', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    select_only(arm)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones

    def bone(name, head, tail, parent=None, deform=True):
        b = eb.new(name)
        b.head, b.tail = head, tail
        b.use_deform = deform
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
        # consistent roll: local Z points forward (-Y) where possible
        b.align_roll(Vector((0, -1, 0)) if abs((tail - head).normalized().y) < 0.9 else Vector((0, 0, 1)))
        return b

    bone('root', Vector((0, 0, 0)), Vector((0, 0, 0.12)), deform=False)
    bone('hips', P['pelvis'], P['spine'], 'root')
    bone('spine', P['spine'], P['chest'], 'hips')
    bone('chest', P['chest'], P['neck'], 'spine')
    bone('neck', P['neck'], P['headBase'], 'chest')
    bone('head', P['headBase'], P['headTop'], 'neck')
    for s in ('L', 'R'):
        bone(f'shoulder.{s}', P[f'clav.{s}'], P[f'shoulder.{s}'], 'chest')
        bone(f'upper_arm.{s}', P[f'shoulder.{s}'], P[f'elbow.{s}'], f'shoulder.{s}')
        bone(f'forearm.{s}', P[f'elbow.{s}'], P[f'wrist.{s}'], f'upper_arm.{s}')
        bone(f'hand.{s}', P[f'wrist.{s}'], P[f'hand.{s}'] + (P[f'hand.{s}'] - P[f'wrist.{s}']) * 0.6, f'forearm.{s}')
        bone(f'thigh.{s}', P[f'hip.{s}'], P[f'knee.{s}'], 'hips')
        bone(f'shin.{s}', P[f'knee.{s}'], P[f'ankle.{s}'], f'thigh.{s}')
        bone(f'foot.{s}', P[f'ankle.{s}'], P[f'toe.{s}'], f'shin.{s}')
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm, P


def _segments(arm):
    out = []
    for b in arm.data.bones:
        if b.use_deform:
            out.append((b.name, np.array(b.head_local), np.array(b.tail_local)))
    return out


def _nearest_bone(co, segs):
    best = np.full(len(co), np.inf)
    idx = np.zeros(len(co), dtype=int)
    for i, (_, a, b) in enumerate(segs):
        ab = b - a
        t = np.clip(((co - a) @ ab) / (ab @ ab), 0, 1)
        d = np.linalg.norm(co - (a + t[:, None] * ab), axis=1)
        m = d < best
        best[m] = d[m]; idx[m] = i
    return idx


def skin(obj, arm, smooth_repeat=2, limit=4):
    """automatic (bone heat) weights, gaps filled from the nearest bone, smoothed, max 4 bones"""
    select_only(obj)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    except RuntimeError as e:
        log('bone heat failed, nearest-bone weights only:', e)
        bpy.ops.object.parent_set(type='ARMATURE_NAME')
    co = verts_np(obj)
    me = obj.data
    vg_by_idx = {g.index: g.name for g in obj.vertex_groups}
    has = np.zeros(len(co), dtype=bool)
    for v in me.vertices:
        if any(g.weight > 1e-4 and vg_by_idx.get(g.group, '') in arm.data.bones for g in v.groups):
            has[v.index] = True
    segs = _segments(arm)
    miss = np.where(~has)[0]
    if len(miss):
        near = _nearest_bone(co[miss], segs)
        for i, bi in zip(miss, near):
            name = segs[bi][0]
            g = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
            g.add([int(i)], 1.0, 'REPLACE')
    log(f'skin: {len(co)} verts, {len(miss)} without heat weights filled from the nearest bone')
    select_only(obj)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='BONE_DEFORM', factor=0.5, repeat=smooth_repeat, expand=0.0)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='BONE_DEFORM', limit=limit)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='BONE_DEFORM', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return len(miss)
