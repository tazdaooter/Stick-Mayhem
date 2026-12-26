"""Blender (headless) pass on the uploaded Dodge cars GLB.

The uploaded file holds two cars (Durango SRT and widebody Charger SRT) posed
side by side at odd angles in one scene, with unnamed parts and black-based
materials. This script, run by .github/workflows/blender-cars.yml:

  * splits the two cars into their own scenes by x position,
  * aligns each car's long axis to Y (front to -Y, which is the game's +Z
    forward after glTF export), centres it and puts its wheels on z = 0,
  * joins and names each wheel (wheel_front_l / wheel_front_r / wheel_rear_l /
    wheel_rear_r with the origin at the wheel's own centre so the game spins
    and steers them), names the main shell 'body',
  * repairs the imported materials (white base colour over the paint texture,
    car-paint roughness instead of the metallic black FBX material),
  * adds the cat-head decal on the rear quarter of both sides (the Charger's
    also carries the SRT lettering, as in the reference),
  * exports public/models/cars/durango-srt.glb and charger-srt.glb.
"""
import bpy
import math
import os
from mathutils import Vector, Matrix

SRC = 'public/models/cars/durango-charger.glb'
OUTDIR = 'public/models/cars'
DECALS = {
    'durango': ('assets/cars/cathead.png', 1.0),
    'charger': ('assets/cars/cathead-srt.png', 1024.0 / 640.0),
}


def obj_bb(o):
    mw = o.matrix_world
    xs = []
    ys = []
    zs = []
    for v in o.data.vertices:
        p = mw @ v.co
        xs.append(p.x)
        ys.append(p.y)
        zs.append(p.z)
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def group_bb(objs):
    xs = []
    ys = []
    zs = []
    for o in objs:
        mw = o.matrix_world
        for v in o.data.vertices:
            p = mw @ v.co
            xs.append(p.x)
            ys.append(p.y)
            zs.append(p.z)
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def move(objs, M):
    for o in objs:
        o.matrix_world = M @ o.matrix_world
    bpy.context.view_layer.update()


def wheel_info(objs):
    circ = [o for o in objs if o.name.startswith('Circle')]
    cents = []
    for o in circ:
        a, b = obj_bb(o)
        cents.append((a + b) / 2)
    used = [False] * len(cents)
    groups = []
    for i, c in enumerate(cents):
        if used[i]:
            continue
        g = [i]
        used[i] = True
        for j in range(i + 1, len(cents)):
            if not used[j] and (cents[j] - c).length < 0.2:
                g.append(j)
                used[j] = True
        groups.append(g)
    wc = [sum((cents[k] for k in g), Vector()) / len(g) for g in groups]
    return circ, groups, wc


def analyse(objs):
    circ, groups, wc = wheel_info(objs)
    C = sum(wc, Vector()) / max(1, len(wc))
    sxx = sxy = syy = 0.0
    for p in wc:
        dx = p.x - C.x
        dy = p.y - C.y
        sxx += dx * dx
        sxy += dx * dy
        syy += dy * dy
    ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
    # wheelbase (long side of the wheel rectangle) and the body height
    ux, uy = math.cos(ang), math.sin(ang)
    proj = [((p.x - C.x) * ux + (p.y - C.y) * uy) for p in wc]
    wheelbase = max(proj) - min(proj)
    a, b = group_bb([o for o in objs if not o.name.startswith('Circle')])
    height = b.z - a.z
    return ang, C, wheelbase, height


def fix_mat(m):
    nt = m.node_tree
    if not nt:
        return
    img = None
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            img = n.image
            break
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    bsdf.inputs['Roughness'].default_value = 0.5
    bsdf.inputs['Metallic'].default_value = 0.15
    if img:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (0.75, 0.75, 0.75, 1.0)


def make_decal_mat(name, png):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    img = bpy.data.images.load(os.path.abspath(png))
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.5
    bsdf.inputs['Metallic'].default_value = 0.0
    try:
        mat.blend_method = 'CLIP'
        mat.alpha_threshold = 0.5
    except Exception:
        pass
    try:
        mat.use_backface_culling = False
    except Exception:
        pass
    return mat


def add_decal(name, x, y0, y1, z0, z1, mirror_u, mat):
    mesh = bpy.data.meshes.new(name)
    verts = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
    mesh.from_pydata(verts, [], [(0, 1, 2, 3)])
    mesh.update()
    uv = mesh.uv_layers.new(name='UVMap')
    uvs = [(1, 0), (0, 0), (0, 1), (1, 1)] if mirror_u else [(0, 0), (1, 0), (1, 1), (0, 1)]
    for i, c in enumerate(uvs):
        uv.data[i].uv = c
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def process(car_name, objs):
    circ, groups, _ = wheel_info(objs)
    ang, C, wheelbase, height = analyse(objs)

    # long axis to Y
    M = Matrix.Translation(C) @ Matrix.Rotation(math.pi / 2 - ang, 4, 'Z') @ Matrix.Translation(-C)
    move(objs, M)

    # front is the end the cabin is not biased to (the roof sits toward the rear)
    bodies = [o for o in objs if not o.name.startswith('Circle')]
    verts = []
    for o in bodies:
        mw = o.matrix_world
        for v in o.data.vertices:
            verts.append(mw @ v.co)
    zmin = min(v.z for v in verts)
    zmax = max(v.z for v in verts)
    roof = [v for v in verts if v.z > zmin + 0.82 * (zmax - zmin)]
    roof_y = sum(v.y for v in roof) / max(1, len(roof))
    circ2, groups2, wc2 = wheel_info(objs)
    cy = sum(p.y for p in wc2) / max(1, len(wc2))
    if roof_y <= cy:
        M2 = Matrix.Translation(C) @ Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Translation(-C)
        move(objs, M2)
        circ2, groups2, wc2 = wheel_info(objs)

    # centre on x / y and put the wheels on z = 0
    a, b = group_bb(objs)
    T = Matrix.Translation(Vector((-(a.x + b.x) / 2, -(a.y + b.y) / 2, -a.z)))
    move(objs, T)
    circ2, groups2, wc2 = wheel_info(objs)

    # wheels: join each wheel's parts into one object named wheel_front/rear_l/r
    # with its origin at the wheel centre
    wheel_objs = []
    for g, p in zip(groups2, wc2):
        parts = [circ2[k] for k in g]
        nm = 'wheel_%s_%s' % ('front' if p.y < 0 else 'rear', 'l' if p.x < 0 else 'r')
        bpy.ops.object.select_all(action='DESELECT')
        for o in parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        if len(parts) > 1:
            bpy.ops.object.join()
        w = bpy.context.view_layer.objects.active
        w.name = nm
        # the wheel's origin must sit on its own geometry centre, or the game's
        # spin turns it in a circle: the front wheels came in 3 cm off their
        # axis and wobbled every revolution
        bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='MEDIAN')
        # the median is pulled off the axle by the brake piece on the wheel, and
        # the front wheels came in steered: fit the tyre's own circle in the
        # y-z plane and put the origin on its centre, so the spin turns in place
        try:
            import numpy as np
            mesh = w.data
            ys = np.array([v.co.y for v in mesh.vertices])
            zs = np.array([v.co.z for v in mesh.vertices])
            xs = np.array([v.co.x for v in mesh.vertices])
            A = np.stack([ys, zs, np.ones_like(ys)], axis=1)
            bvec = -(ys * ys + zs * zs)
            sol, _res, _rank, _sv = np.linalg.lstsq(A, bvec, rcond=None)
            cy = float(-sol[0] / 2.0)
            cz = float(-sol[1] / 2.0)
            cx = float(np.median(xs))
            if abs(cy) < 0.2 and abs(cz) < 0.2:
                for v in mesh.vertices:
                    v.co.x -= cx
                    v.co.y -= cy
                    v.co.z -= cz
                w.location.x += cx
                w.location.y += cy
                w.location.z += cz
        except Exception as ex:
            print('wheel centre fit skipped:', ex)
        wheel_objs.append(w)

    bodies.sort(key=lambda o: len(o.data.polygons), reverse=True)
    for i, o in enumerate(bodies):
        o.name = 'body' if i == 0 else 'part_%02d' % i

    final = bodies + wheel_objs

    # materials: white base colour over the paint texture
    seen = set()
    for o in final:
        for slot in o.material_slots:
            m = slot.material
            if not m or m.name in seen:
                continue
            seen.add(m.name)
            fix_mat(m)

    # keep the uploaded cars exactly as they came (no added parts): only stretch
    # each one to its real-world size in metres so it is not small and stubby
    a2, b2 = group_bb(final)
    L = b2.y - a2.y
    W = b2.x - a2.x
    H = b2.z - a2.z
    TARGET = {'durango': (5.10, 1.94, 1.83), 'charger': (5.04, 2.02, 1.47)}
    tL, tW, tH = TARGET[car_name]
    S = Matrix.Diagonal(Vector((tW / max(0.01, W), tL / max(0.01, L), tH / max(0.01, H), 1.0)))
    move(final, S)
    bpy.context.view_layer.update()
    a, b = group_bb(final)
    L = b.y - a.y
    W = b.x - a.x
    H = b.z - a.z

    out = os.path.join(OUTDIR, car_name + '-srt.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in final:
        o.select_set(True)
    bpy.context.view_layer.objects.active = final[0]
    # bake the alignment rotation and scale into the meshes: every part's own
    # axes then match the car's (wheel local X is the axle the game spins on)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True)
    print('EXPORTED', out, 'objs', len(final), 'L', round(L, 2), 'W', round(b.x - a.x, 2), 'H', round(H, 2))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SRC)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    grpA = []
    grpB = []
    for o in meshes:
        a, b = obj_bb(o)
        (grpA if (a.x + b.x) / 2 < 0.15 else grpB).append(o)

    # the taller one (height over wheelbase) is the Durango
    def tall(objs):
        ang, C, wheelbase, height = analyse(objs)
        return height / max(0.01, wheelbase)

    tA = tall(grpA)
    tB = tall(grpB)
    print('groups', len(grpA), round(tA, 3), len(grpB), round(tB, 3))
    if tA >= tB:
        d_grp, c_grp = grpA, grpB
    else:
        d_grp, c_grp = grpB, grpA
    process('durango', d_grp)
    process('charger', c_grp)
    print('DONE')


main()
