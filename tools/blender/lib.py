"""Shared helpers for the Chaos Clash Blender pipeline (run with Blender's Python: `pip install bpy`).

Everything works in Blender's space: Z up, the character facing -Y (= glTF +Z),
x = the character's left, feet at z = 0, height 1.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC_MODELS = os.path.join(ROOT, 'apps', 'chaos-clash', 'assets-src', 'models')
OUT_DIR = os.path.join(ROOT, 'tools', 'blender', 'out')


def log(*a):
    print('[blender]', *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def select_only(obj):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def import_source(name, yaw_deg=0.0, center=True):
    """Import assets-src/models/<name>.glb as one mesh, normalised (facing -Y, feet at 0, height 1).
    center=False keeps the source's own ground origin (a long tail would otherwise pull the
    footprint centre away from the feet)."""
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_MODELS, f'{name}.glb'))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH':
            # keep the meshes' world transforms, drop empties
            for c in o.children:
                mw = c.matrix_world.copy(); c.parent = None; c.matrix_world = mw
            bpy.data.objects.remove(o)
    obj = meshes[0]
    if len(meshes) > 1:
        select_only(obj)
        for m in meshes[1:]:
            m.select_set(True)
        bpy.ops.object.join()
    select_only(obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # the Tripo files face +X (glTF +X = Blender +X): turn a quarter so they face -Y
    obj.data.transform(Matrix.Rotation(math.radians(-90 + yaw_deg), 4, 'Z'))
    co = verts_np(obj)
    lo, hi = co.min(0), co.max(0)
    h = hi[2] - lo[2]
    cx, cy = ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2) if center else (0.0, 0.0)
    obj.data.transform(Matrix.Scale(1 / h, 4) @ Matrix.Translation((-cx, -cy, -lo[2])))
    obj.name = name
    obj.data.name = name
    return obj


def verts_np(obj):
    me = obj.data
    co = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def cleanup(obj, min_island_faces=60, smooth_angle=55.0):
    """Scan clean-up that keeps the silhouette: weld split vertices, drop tiny floating bits,
    consistent outward normals, smooth shading with sharp edges kept above `smooth_angle`."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    v0, f0 = len(bm.verts), len(bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # floating bits: small islands of faces not connected to the body
    bm.faces.ensure_lookup_table()
    seen, islands = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, isl = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index); stack.append(h)
        islands.append(isl)
    islands.sort(key=len, reverse=True)
    removed = []
    for isl in islands[1:]:
        if len(isl) < min_island_faces:
            removed.append(len(isl))
            bmesh.ops.delete(bm, geom=isl, context='FACES')
    # degenerate faces + loose verts / edges
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.update()
    select_only(obj)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle), keep_sharp_edges=True)
    log(f'cleanup: {v0} -> {len(me.vertices)} verts, {f0} -> {len(me.polygons)} faces, {len(islands)} islands, removed {len(removed)} floating bits {removed[:12]}')
    return {'islands': len(islands), 'removed': removed}


def denoise(obj, factor=0.35, repeat=2):
    """Gentle scan-noise smoothing that keeps volume and the outline: a corrective smooth that only
    evens out bumps (it relaxes towards the original shape's own curvature)."""
    select_only(obj)
    m = obj.modifiers.new('denoise', 'CORRECTIVE_SMOOTH')
    m.factor = factor
    m.iterations = repeat
    m.smooth_type = 'LENGTH_WEIGHTED'
    m.use_only_smooth = True
    m.rest_source = 'ORCO'
    bpy.ops.object.modifier_apply(modifier=m.name)


def joint_depth(co, x, z, r=0.05):
    """median depth (y) of the body around a joint at (x, z)"""
    m = (np.abs(co[:, 0] - x) < r) & (np.abs(co[:, 2] - z) < r)
    if m.sum() < 5:
        m = (np.abs(co[:, 0] - x) < r * 2) & (np.abs(co[:, 2] - z) < r * 2)
    return float(np.median(co[m, 1])) if m.any() else 0.0


def render_setup(res=(512, 512), samples=24, transparent=True):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = res
    s.render.film_transparent = transparent
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    return s


def look_at(cam, target):
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def add_camera(loc, target, lens=50, ortho=None):
    cam_data = bpy.data.cameras.new('cam')
    if ortho:
        cam_data.type = 'ORTHO'; cam_data.ortho_scale = ortho
    cam_data.lens = lens
    cam = bpy.data.objects.new('cam', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    look_at(cam, target)
    bpy.context.scene.camera = cam
    return cam


def add_light(kind, loc, energy, color=(1, 1, 1), size=1.0, target=(0, 0, 0.5)):
    ld = bpy.data.lights.new(kind, kind)
    ld.energy = energy
    ld.color = color
    if hasattr(ld, 'size'):
        ld.size = size
    if kind == 'SUN':
        ld.angle = math.radians(size * 10)
    lo = bpy.data.objects.new(kind, ld)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = loc
    look_at(lo, target)
    return lo


def world_color(color=(0.8, 0.82, 0.9), strength=1.0):
    w = bpy.data.worlds.new('w') if not bpy.context.scene.world else bpy.context.scene.world
    bpy.context.scene.world = w
    nt = w.node_tree
    bg = nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength
    out = nt.nodes.get('World Output') or nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs[0], out.inputs[0])
    return w
