"""Skeleton + skin weights for the scanned models.

Blender space: Z up, facing -Y, x = the character's left. The humanoid skeleton:

  root ─ hips ─ spine ─ chest ─ neck ─ head
                         ├─ shoulder.L ─ upper_arm.L ─ forearm.L ─ hand.L   (and .R)
         hips ─ thigh.L ─ shin.L ─ foot.L                                    (and .R)

Weights come from Blender's bone-heat (automatic weights); any vertex heat leaves
unweighted (scans are rarely watertight) is filled from its nearest bone segment,
then the weights are smoothed a little and limited to 4 bones per vertex (glTF).
"""
import bmesh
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


def build_custom(obj, bones):
    """any skeleton: bones = [[name, parent|None, head, tail], ...] with head/tail as [x, z] (depth measured
    from the mesh) or [x, y, z] (y = Blender depth, negative = the character's front)"""
    co = verts_np(obj)
    arm_data = bpy.data.armatures.new('skeleton')
    arm = bpy.data.objects.new('skeleton', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    select_only(arm)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    P = {}

    def pt(p):
        return Vector((p[0], p[1], p[2])) if len(p) == 3 else Vector((p[0], joint_depth(co, p[0], p[1], 0.08), p[1]))

    b = eb.new('root'); b.head, b.tail = Vector((0, 0, 0)), Vector((0, 0, 0.12)); b.use_deform = False
    for name, parent, head, tail in bones:
        b = eb.new(name)
        b.head, b.tail = pt(head), pt(tail)
        b.parent = eb[parent or 'root']
        b.use_connect = False
        d = (b.tail - b.head).normalized()
        b.align_roll(Vector((0, -1, 0)) if abs(d.y) < 0.9 else Vector((0, 0, 1)))
        P[name] = b.head.copy()
        P[name + '.tail'] = b.tail.copy()
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm, P


def _segments(arm):
    out = []
    for b in arm.data.bones:
        if b.use_deform:
            out.append((b.name, np.array(b.head_local), np.array(b.tail_local)))
    return out


def _bone_dists(co, segs, radius=None):
    """distance from each vertex to each bone segment; bones with a radius only reach vertices within it"""
    D = np.empty((len(co), len(segs)))
    for i, (name, a, b) in enumerate(segs):
        ab = b - a
        t = np.clip(((co - a) @ ab) / (ab @ ab), 0, 1)
        D[:, i] = np.linalg.norm(co - (a + t[:, None] * ab), axis=1)
        if radius and name in radius:
            D[D[:, i] > radius[name], i] = np.inf
    return D


def _nearest_bone(co, segs, radius=None):
    return np.argmin(_bone_dists(co, segs, radius), axis=1)


def _heat_from_body(obj, arm, materials):
    """bone heat on the closed body only (material-name prefixes `materials`), then every vertex of the
    whole model takes the weights of the body surface under it (plates ride the skin they sit on,
    claws their hand or foot). Bone heat on the full model fails when small separate parts (teeth,
    shards) overlap the body."""
    body = obj.copy()
    body.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(body)
    keep = {i for i, m in enumerate(body.data.materials) if m and any(m.name.startswith(k) for k in materials)}
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in keep], context='FACES')
    bm.to_mesh(body.data)
    bm.free()
    select_only(body)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    select_only(obj)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_NAME')
    select_only(obj)
    dt = obj.modifiers.new('heat', 'DATA_TRANSFER')
    dt.object = body
    dt.use_vert_data = True
    dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_NEAREST'
    dt.layers_vgroup_select_src = 'ALL'
    dt.layers_vgroup_select_dst = 'NAME'
    while obj.modifiers[0].name != 'heat':
        bpy.ops.object.modifier_move_up(modifier='heat')
    bpy.ops.object.modifier_apply(modifier='heat')
    bpy.data.objects.remove(body)


def skin(obj, arm, smooth_repeat=2, limit=4, radius=None, heat_materials=None):
    """automatic (bone heat) weights, gaps filled from the nearest bone, smoothed, max 4 bones.
    radius: {bone: r} keeps thin bones (a staff, wing tips) from grabbing far-away vertices.
    heat_materials: solve bone heat on those faces only (the closed body) and give every other part
    the weights of the body under it (see _heat_from_body).
    If bone heat fails on most of the mesh (non-manifold scans), every vertex is blended between its two
    nearest bones by distance instead (soft seams, no tearing)."""
    select_only(obj)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    try:
        if heat_materials:
            _heat_from_body(obj, arm, heat_materials)
        else:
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
    if radius:  # heat weights on a thin bone beyond its reach are dropped (re-filled below)
        D = _bone_dists(co, segs, radius)
        for j, (name, _, _) in enumerate(segs):
            g = obj.vertex_groups.get(name)
            if g is None or name not in radius:
                continue
            far = [int(i) for i in np.where(np.isinf(D[:, j]))[0]]
            if far:
                g.remove(far)
        has = np.zeros(len(co), dtype=bool)
        for v in me.vertices:
            if any(gg.weight > 1e-4 and vg_by_idx.get(gg.group, '') in arm.data.bones for gg in v.groups):
                has[v.index] = True
        miss = np.where(~has)[0]
    if len(miss) > 0.5 * len(co):
        # soft fallback: two nearest bones, inverse-distance blend
        D = _bone_dists(co, segs, radius)
        order = np.argsort(D, axis=1)[:, :2]
        for i in range(len(co)):
            b0, b1 = order[i]
            d0, d1 = D[i, b0], D[i, b1]
            w1 = 0.0 if not np.isfinite(d1) else float(np.clip((d1 - d0) / max(d1 + d0, 1e-6), 0, 1))
            w0 = 0.5 + 0.5 * w1  # equal distances -> 50/50, much nearer -> ~1
            for b, w in ((b0, w0), (b1, 1 - w0)):
                if w > 1e-3:
                    name = segs[b][0]
                    g = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
                    g.add([i], w, 'REPLACE')
        smooth_repeat = max(smooth_repeat, 6)
    elif len(miss):
        near = _nearest_bone(co[miss], segs, radius)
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


def material_bones(obj, rules):
    """rigid parts named by material: {material-name prefix: bone} gives every vertex of those faces
    one bone, weight 1 (teeth on the jaw or the skull, eyes in the head: nearest-bone filling can't
    tell an upper tooth from a lower one)"""
    me = obj.data
    groups = {g.name: g for g in obj.vertex_groups}
    hits = {}
    for p in me.polygons:
        m = me.materials[p.material_index] if p.material_index < len(me.materials) else None
        if not m:
            continue
        for pre, bone in rules.items():
            if m.name.startswith(pre):
                hits.setdefault(bone, set()).update(p.vertices)
    for bone, vs in hits.items():
        vs = [int(v) for v in vs]
        for g in obj.vertex_groups:
            g.remove(vs)
        g = groups.get(bone) or obj.vertex_groups.new(name=bone)
        g.add(vs, 1.0, 'REPLACE')
    log('material bones:', {b: len(v) for b, v in hits.items()})
