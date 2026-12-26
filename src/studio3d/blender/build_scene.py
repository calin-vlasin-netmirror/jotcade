# Jotcade 3D Studio, Blender 4.2 LTS. Only the fixed job.json schema is read.
# Run in a new directory with --background --factory-startup --disable-autoexec.
import json
import math
import re
import sys
from pathlib import Path
from math import cos, sin, pi, radians

import bpy
import bmesh
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
folder = Path.cwd() if {"--glb-only", "--blend-only"}.intersection(args) else Path(__file__).resolve().parent
mobile = True
animated = False


def check(condition):
    if not condition:
        raise ValueError("Invalid scene data")


def number(x, low, high):
    return type(x) in (float, int) and low <= x <= high


def color(s):
    return isinstance(s, str) and bool(re.fullmatch(r"#[a-fA-F0-9]{6}", s))


def check_shape(piece):
    check(set(piece) == set("shape color joint glow x y z w h d rx ry rz".split()))
    check(piece["shape"] in ("box", "ball", "cylinder", "cone", "crystal", "ring", "wedge", "capsule"))
    check(color(piece["color"]) and type(piece["glow"]) is bool)
    check(piece["joint"] in ("body", "head", "leftArm", "rightArm", "leftLeg", "rightLeg"))
    for k in ("x", "y", "z"):
        check(number(piece[k], 0 if k == "y" else -64, 128 if k == "y" else 64))
        check(number(piece["r" + k], -360, 360))
    for k in "whd":
        check(number(piece[k], .25, 128))


def read_job():
    file = folder / "job.json"
    check(file.stat().st_size <= 28 * 1024)
    job = json.loads(file.read_bytes())
    check(set(job) == {"version", "selected", "quality", "animate", "scene"} and job["version"] == 1)
    check(type(job["animate"]) is bool and job["quality"] in ("mobile", "studio"))
    data = job["scene"]
    check(set(data) == {"version", "nodes", "ambient", "sky", "sun", "fog", "quality"} and data["version"] == 1)
    check(data["quality"] in ("mobile", "high", "auto") and color(data["sky"]))
    check(number(data["ambient"], 0, 5) and number(data["sun"], 0, 5) and number(data["fog"], 0, 1))
    check(type(data["nodes"]) is list and 0 < len(data["nodes"]) <= 64)
    nodes = {}
    fields = set("id name kind parent x y z rx ry rz w h d color metal rough glow texture motion speed range body mass bounce hidden".split())
    for n in data["nodes"]:
        check(fields <= set(n) <= fields | {"model", "heights", "license", "materialLicense", "trigger", "poses"})
        check(re.fullmatch("[a-z][a-z0-9_]{0,23}", n["id"]) and n["id"] not in nodes)
        check(isinstance(n["name"], str) and 0 < len(n["name"]) <= 42 and n["name"].isprintable())
        check(n["kind"] in "box sphere cylinder rock tree tower hero terrain water road light fire snow group model".split())
        check(type(n["hidden"]) is bool and color(n["color"]))
        check(n["motion"] in "still spin float patrol walk wave pulse path".split())
        if "poses" in n:
            check(isinstance(n["poses"], list) and len(n["poses"]) <= 12)
            for pose in n["poses"]:
                check(isinstance(pose, list) and len(pose) == 6)
                for i, val in enumerate(pose):
                    check(number(val, -2048, 2048) if i < 3 else number(val, -360, 360))
        check(n["texture"] in "plain stone metal grass wood ice".split())
        check(n["body"] in "none dynamic static sensor".split())
        if "trigger" in n:
            check(n["trigger"] in ("jump", "stop", "reset"))
        for k in "xyz":
            check(number(n[k], -2048, 2048) and number(n["r"+k], -360, 360))
        for k in "whd":
            check(number(n[k], .05, 256))
        for k, lo, hi in (("metal", 0, 1), ("rough", 0, 1), ("glow", 0, 5), ("speed", 0, 10),
                          ("range", 0, 100), ("mass", .1, 100), ("bounce", 0, 1)):
            check(number(n[k], lo, hi))
        for k in ("license", "materialLicense"):
            if k in n:
                check(re.fullmatch("[a-f0-9-]{36}", n[k]))
        if n["kind"] == "terrain":
            check(len(n["heights"]) == 81 and all(number(v, -1, 1) for v in n["heights"]))
        if "model" in n:
            model = n["model"]
            check(n["kind"] == "model" and model["version"] == 1 and set(model) == {"version", "parts"})
            check(4 <= len(model["parts"]) <= 40)
            for piece in model["parts"]:
                check_shape(piece)
        nodes[n["id"]] = n
    selected = job["selected"]
    check(selected == "" or selected in nodes)
    visible = {}
    for key, n in nodes.items():
        lineage = [n]
        while lineage[-1]["parent"] != "":
            check(len(lineage) < 8)
            lineage.append(nodes[lineage[-1]["parent"]])
        if selected:
            ids = [i["id"] for i in lineage]
            if selected not in ids:
                continue
            lineage = lineage[:ids.index(selected)+1]
        if not any(obj["hidden"] for obj in lineage):
            visible[key] = n
    check(any(n["kind"] not in ("light", "group") for n in visible.values()))
    return job, visible


def rgb(s):
    values = (int(s[i:i+2], 16)/255 for i in [1, 3, 5])
    return tuple(c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in values)


def material(paint, n, glow=None):
    light = n["glow"] if glow is None else glow
    tag = (paint, n["texture"], n["metal"], n["rough"], light)
    if tag not in materials:
        m = bpy.data.materials.new(n["texture"].title() + " " + paint)
        m.use_nodes = True
        shader = m.node_tree.nodes.get("Principled BSDF")
        m.diffuse_color = (*rgb(paint), 1)
        shader.inputs["Base Color"].default_value = m.diffuse_color
        shader.inputs["Metallic"].default_value = n["metal"]
        shader.inputs["Roughness"].default_value = n["rough"]
        if light:
            shader.inputs["Emission Color"].default_value = m.diffuse_color
            shader.inputs["Emission Strength"].default_value = light
        materials[tag] = m
    return materials[tag]


def object3d(name, data=None, parent=None):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent = parent
    return obj


# Three.js uses Y up and XYZ Euler composition. Blender uses Z up.
basis = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))


def rotation(n):
    return (Matrix.Rotation(radians(n["rx"]), 3, "X") @ Matrix.Rotation(radians(n["ry"]), 3, "Y")
            @ Matrix.Rotation(radians(n["rz"]), 3, "Z"))


class Mesh:
    def __init__(self, node):
        self.n = node
        self.verts, self.faces, self.paints, self.weights = [], [], [], {}
        self.bone = None

    def point(self, p):
        return basis @ Vector(tuple(a*self.n[k] for a, k in zip(p, "whd")))

    def add(self, v, f, paint=None, light=None):
        index = len(self.verts)
        self.verts.extend(self.point(p) for p in v)
        self.faces.extend(tuple(i+index for i in face) for face in f)
        self.paints.extend([material(paint or self.n["color"], self.n, light)] * len(f))
        if self.bone:
            self.weights.setdefault(self.bone, []).extend(range(index, len(self.verts)))

    def part(self, shape, xyz, size, paint=None, light=None, rotate=None):
        sides = 8 if mobile else 16
        v, f = [], []
        if shape in ("box", "wedge"):
            v = [(x, y, z) for y in (-.5, .5) for x, z in ((-.5, -.5), (-.5, .5), (.5, .5), (.5, -.5))]
            if shape == "wedge":
                for i in (5, 6):
                    v[i] = (v[i][0], -.46, .5)
            f = [(3, 2, 1, 0), (4, 5, 6, 7)]
            f.extend((j, (j+1)%4, (j+1)%4+4, j+4) for j in range(4))
        elif shape == "ring":
            count = 4 if mobile else 8
            for i in range(sides):
                theta = 2*pi*i/sides
                for j in range(count):
                    phi = 2*pi*j/count
                    r = .37 + .13*cos(phi)
                    v.append((r*cos(theta), r*sin(theta), .5*sin(phi)))
                    a, b = i*count, (i+1)%sides*count
                    f.append((a+j, b+j, b+(j+1)%count, a+(j+1)%count))
        else:
            rings = [(-.5, .5), (.5, .5)]
            if shape == "cone":
                rings[-1] = (.5, .018)
            elif shape == "crystal":
                sides = 6
                rings = [(-.5, .03), (-.16, .5), (.25, .4), (.5, .025)]
            elif shape in ("sphere", "ball", "capsule"):
                count = 4 if mobile else 8
                rings = [(-.5*cos(pi*i/count), max(.02, .5*sin(pi*i/count))) for i in range(count+1)]
                if shape == "capsule":
                    rings = [(-.5, .02), (-.45, .34), (-.3, .5), (.3, .5), (.45, .34), (.5, .02)]
            elif shape == "rock":
                sides = 7 if mobile else 11
                rings = [(-.5, .32), (-.18, .47), (.3, .39), (.5, .21)]
            for row, (y, radius) in enumerate(rings):
                for i in range(sides):
                    theta = 2*pi*i/sides
                    r = radius
                    if shape == "rock":
                        r *= .94 + .11*sin(i*7.13+row*4.1)
                        theta += row*.32
                    v.append((r*cos(theta), y, r*sin(theta)))
                    if row:
                        j = row*sides+i
                        k = row*sides+(i+1)%sides
                        f.append((j-sides, j, k, k-sides))
            f.extend([tuple(range(sides)), tuple(reversed(range(len(v)-sides, len(v))))])
        center = Vector(xyz)
        transform = rotate if rotate is not None else Matrix.Identity(3)
        self.add([center + transform @ Vector(tuple(a*b for a, b in zip(p, size))) for p in v], f, paint, light)

    def finish(self, root):
        if not self.faces:
            return
        geo = bpy.data.meshes.new(self.n["name"])
        geo.from_pydata(self.verts, [], self.faces)
        slots = {}
        for face, mat in zip(geo.polygons, self.paints):
            if mat not in slots:
                slots[mat] = len(slots)
                geo.materials.append(mat)
            face.material_index = slots[mat]
        bm = bmesh.new()
        bm.from_mesh(geo)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(geo)
        bm.free()
        if self.n["kind"] in ("terrain", "sphere"):
            for p in geo.polygons:
                p.use_smooth = True
        geo.update()
        obj = object3d(self.n["name"]+" mesh", geo, root)
        if self.weights:
            for name, indices in self.weights.items():
                group = obj.vertex_groups.new(name=name)
                group.add(indices, 1, "REPLACE")
            modifier = obj.modifiers.new("Pilot skeleton", "ARMATURE")
            modifier.object = root
        elif self.n["kind"] in ("box", "road", "tower") and not mobile:
            bevel = obj.modifiers.new("Edge finish", "BEVEL")
            bevel.width = min(self.n[k] for k in "whd")*.018
            bevel.segments = 2
        return obj

def hero(m, root):
    # Rigid armour segments weighted to a ten-bone skeleton.
    ink, steel, visor = "#172438", "#98AABE", "#53F4FD"
    skeleton = bpy.data.armatures.new("Pilot rig")
    arm = object3d("Pilot", skeleton, root)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")

    def bone(name, start, end, parent=None):
        joint = skeleton.edit_bones.new(name)
        joint.head, joint.tail = m.point(start), m.point(end)
        if parent:
            joint.parent = skeleton.edit_bones[parent]

    bone("Body", (0, .38, 0), (0, .75, 0))
    bone("Head", (0, .75, 0), (0, .98, 0), "Body")
    for side in [-1, 1]:
        k = "L" if side < 0 else "R"
        bone("Shoulder."+k, (.34*side, .7, 0), (.39*side, .54, 0), "Body")
        bone("Wrist."+k, (.39*side, .54, 0), (.39*side, .34, 0), "Shoulder."+k)
        bone("Thigh."+k, (.16*side, .41, 0), (.16*side, .22, 0), "Body")
        bone("Shin."+k, (.16*side, .22, 0), (.16*side, .05, 0), "Thigh."+k)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.select_set(False)
    p = m.part
    m.bone = "Body"
    p("box", (0, .51, 0), (.45, .23, .42), ink)
    p("capsule", (0, .637, 0), (.606, .26, .61))
    p("box", (0, .65, .261), (.28, .09, .11), ink)
    p("box", (0, .65, .33), (.164, .037, .03), visor, 1)
    p("box", (0, .60, -.33), (.34, .25, .20), steel)
    m.bone = "Head"
    p("sphere", (0, .864, 0), (.57, .27, .8))
    p("capsule", (0, .861, .2), (.50, .153, .59), ink)
    for side in [-1, 1]:
        p("box", (side*.093, .86, .475), (.08, .042, .03), visor, 1)
    for side in [-1, 1]:
        k = "L" if side < 0 else "R"
        m.bone = "Shoulder."+k
        p("cylinder", (side*.381, .605, 0), (.16, .15, .24), ink)
        p("sphere", (side*.369, .679, 0), (.26, .136, .43))
        m.bone = "Wrist."+k
        p("capsule", (side*.389, .475, 0), (.191, .156, .285), steel)
        p("box", (side*.389, .372, .02), (.156, .088, .232), ink)
        m.bone = "Thigh."+k
        p("box", (side*.16, .316, 0), (.196, .20, .354), steel)
        p("sphere", (side*.16, .22, .08), (.208, .095, .358), ink)
        m.bone = "Shin."+k
        p("cylinder", (side*.16, .141, 0), (.218, .14, .38))
        p("box", (side*.16, .051, .064), (.254, .102, .58), ink)
    m.finish(arm)
    if animated and m.n["speed"] and m.n["motion"] in ("walk", "wave", "patrol"):
        for t in range(0, scene.frame_end+1, 2):
            shift = sin(2*pi*t*m.n["speed"]/scene.frame_end)
            for b in arm.pose.bones:
                value = 0
                if m.n["motion"] == "wave":
                    if b.name == "Shoulder.R":
                        value = 1.7
                    elif b.name == "Wrist.R":
                        value = .86+.45*shift
                elif "." in b.name:
                    angle = shift if b.name.endswith(".L") else -shift
                    if "Thigh" in b.name:
                        value = angle*.48
                    elif "Shin" in b.name:
                        value = -.63*max(0, angle)
                    elif "Shoulder" in b.name:
                        value = -.36*angle
                    else:
                        value = .32
                else:
                    continue
                b.rotation_mode = "XYZ"
                b.rotation_euler = (value, 0, 0)
                b.keyframe_insert("rotation_euler", frame=t)


def terrain(m, values):
    points = [(col/8-.5, values[row*9+col], row/8-.5) for row in range(9) for col in range(9)]
    faces = []
    for row in range(8):
        for col in range(8):
            i = row*9+col
            faces.extend([(i, i+9, i+1), (i+9, i+10, i+1)])
    m.add(points, faces)


def model(m, parts):
    # Fit the design to the Studio object without exposing a path or external loader.
    extents = []
    for k, dim in zip("xyz", "whd"):
        low = min(p[k]-.5*p[dim] for p in parts)
        high = max(p[k]+.5*p[dim] for p in parts)
        extents.append((low if k == "y" else (low+high)/2, high-low))
    for piece in parts:
        m.part(piece["shape"], [(piece[k]-o)/s for k,(o,s) in zip("xyz",extents)],
               [piece[k]/s for k,(_,s) in zip("whd",extents)], piece["color"],
               1 if piece["glow"] else 0, rotation(piece))


def geometry(n, root):
    m = Mesh(n)
    p = m.part
    kind = n["kind"]
    if kind == "group":
        return
    if kind == "hero":
        return hero(m, root)
    if kind == "terrain":
        terrain(m, n["heights"])
    elif kind == "tree":
        p("cylinder", (0, .17, 0), (.146, .34, .146), "#644132")
        for tier in range(3):
            r = 1-tier*.18
            p("cone", (0, .41+.19*tier, 0), (r, .42, r))
        if not mobile:
            for i in range(6):
                p("cone", (.28*cos(i*pi/3), .37, .28*sin(i*pi/3)), (.27, .38, .27))
    elif kind == "tower":
        p("cylinder", (0, .38, 0), (.71, .76, .71))
        for y, height, size in [(.061, .122, .926), (.777, .104, .857), (.875, .091, .954)]:
            p("cylinder", (0, y, 0), (size, height, size), "#465172")
        for i in range(8):
            a = 2*pi*i/8
            mat = Matrix.Rotation(-a, 3, "Y")
            p("box", (.39*cos(a), .96, .39*sin(a)), (.14, .08, .16), rotate=mat)
            p("box", (.345*cos(a), .54, .345*sin(a)), (.032, .14, .068), "#ffbd6e", 1, mat)
    elif kind == "road":
        p("box", (0, .459, 0), (1, .918, 1))
        for side in [-1, 1]:
            p("box", (.44*side, .935, 0), (.027, .13, 1), "#efcd90")
        for i in range(4):
            p("box", (0, .96, (i-1.5)*.25), (.032, .08, .12), "#eeeeff")
    elif kind == "model" and "model" in n:
        model(m, n["model"]["parts"])
    elif kind == "light":
        lamp = bpy.data.lights.new(n["name"], "POINT")
        lamp.color = rgb(n["color"])
        lamp.energy = 80*max(.1, n["glow"])
        object3d(n["name"], lamp, root)
    elif kind == "fire":
        p("cone", (0, .5, 0), (.82, 1, .8))
        p("cone", (0, .265, .157), (.53, .53, .56), "#ffdd77", 1)
    elif kind == "snow":
        for i in range(12 if mobile else 28):
            p("box", (.49*cos(7.6*i), (.15+i*.34)%1, .49*sin(4*i)), (.006, .009, .006))
    else:
        p(kind if kind in ("cylinder", "sphere", "rock") else "box", (0, .5, 0), (1, 1, 1))
    m.finish(root)

def motion(n, obj, selected):
    if n["motion"] == "still" or not animated or n["speed"] == 0:
        return
    translation = obj.location.copy()
    orientation = obj.rotation_quaternion.copy()
    for t in range(0, scene.frame_end+1, 2):
        phase = t*2*pi/scene.frame_end*n["speed"]
        amount = n["range"]*sin(phase)
        kind = n["motion"]
        if kind == "path" and n.get("poses"):
            frames = n["poses"]
            u = t / scene.render.fps * n["speed"] % len(frames)
            index = int(u)
            a, b = frames[index], frames[(index+1) % len(frames)]
            v = [start+(end-start)*(u-index) for start, end in zip(a, b)]
            offset = Vector((n["x"], n["y"], n["z"])) if selected == n["id"] else Vector((0, 0, 0))
            obj.location = basis @ (Vector(v[:3])-offset)
            obj.rotation_quaternion = (basis @ rotation(dict(zip(("rx", "ry", "rz"), v[3:]))) @ basis.transposed()).to_quaternion()
            obj.keyframe_insert("rotation_quaternion", frame=t)
            obj.keyframe_insert("location", frame=t)
        elif kind == "spin":
            obj.rotation_quaternion = orientation @ Matrix.Rotation(phase, 3, "Z").to_quaternion()
            obj.keyframe_insert("rotation_quaternion", frame=t)
        elif kind in ("float", "patrol"):
            delta = Vector((0, 0, amount)) if kind == "float" else Vector((amount, 0, 0))
            obj.location = translation + delta
            obj.keyframe_insert("location", frame=t)
        elif kind == "pulse":
            obj.scale = (1 + .12*sin(phase),)*3
            obj.keyframe_insert("scale", frame=t)


def lighting(s):
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (*rgb(s["sky"]), 1)
    bg.inputs["Strength"].default_value = s["ambient"]
    sun = bpy.data.lights.new("Key", "SUN")
    sun.energy = s["sun"]*2
    sun.angle = .182
    key = object3d("Sun", sun)
    key.rotation_euler = (.48, -.72, -.42)
    bpy.context.view_layer.update()
    points = [o.matrix_world @ Vector(v) for o in scene.objects if o.type == "MESH" for v in o.bound_box]
    lo = Vector(map(min,zip(*points)))
    hi = Vector(map(max,zip(*points)))
    size = max((hi-lo).length, .5)
    target = (lo+hi)*.5
    camera = object3d("Studio Camera", bpy.data.cameras.new("Jotcade"))
    camera.location = target + Vector((.52, -1.37, .42))*size
    camera.rotation_euler = (target-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 42
    camera.data.clip_end = max(500, size*5)
    camera.data.clip_start = size*.001
    scene.camera = camera
    fill = bpy.data.lights.new("Fill", "AREA")
    fill.energy = 45*size*size
    fill.shape = "DISK"
    fill.size = size
    soft = object3d("Softbox", fill)
    soft.location = target+Vector((.3, -.97, .7))*size
    soft.rotation_euler = (target-soft.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 960, 720
    scene.render.resolution_percentage = 100


def finish_materials():
    # Keep web meshes light. Native Blender files get editable procedural bump detail.
    for (_, texture, _, _, _), mat in materials.items():
        if texture == "plain":
            continue
        tree = mat.node_tree
        shader = tree.nodes.get("Principled BSDF")
        coords = tree.nodes.new("ShaderNodeTexCoord")
        coords.location = (-960, -50)
        if texture == "wood":
            proc = tree.nodes.new("ShaderNodeTexWave")
            proc.inputs["Scale"].default_value = 7
            proc.inputs["Distortion"].default_value = 5.6
        elif texture == "stone":
            proc = tree.nodes.new("ShaderNodeTexBrick")
            proc.inputs["Scale"].default_value = 3
            proc.inputs["Mortar Size"].default_value = .024
        else:
            proc = tree.nodes.new("ShaderNodeTexNoise")
            proc.inputs["Scale"].default_value = {"ice": 5, "metal": 83, "grass": 23}[texture]
            proc.inputs["Detail"].default_value = 3
        proc.location = (-700, -50)
        bump = tree.nodes.new("ShaderNodeBump")
        bump.location = (-425, -50)
        bump.inputs["Strength"].default_value = .36
        bump.inputs["Distance"].default_value = .009 if texture == "metal" else .045
        tree.links.new(coords.outputs["Generated"], proc.inputs["Vector"])
        tree.links.new(proc.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])


def build():
    global scene, materials, mobile, animated
    job, nodes = read_job()
    glb = folder / "Jotcade.glb"
    blend = folder / "Jotcade.blend"
    if blend.exists() or glb.exists():
        raise FileExistsError("Move your previous Jotcade.blend and Jotcade.glb first.")
    mobile, animated = job["quality"] == "mobile", job["animate"]
    materials = {}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 0, 48
    roots = {key:object3d(n["name"]) for key, n in nodes.items()}
    for key,n in nodes.items():
        obj = roots[key]
        obj.parent = roots.get(n["parent"])
        if job["selected"] != key:
            obj.location = basis @ Vector((n["x"], n["y"], n["z"]))
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = (basis @ rotation(n) @ basis.transposed()).to_quaternion()
        for k in ("id", "kind", "license", "materialLicense", "body", "mass", "bounce", "motion", "texture", "trigger"):
            if k in n:
                obj["jotcade_"+k] = n[k]
        geometry(n, obj)
        motion(n, obj, job["selected"])

    scene.frame_set(0)
    if "--blend-only" not in args:
        done = bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB",
            export_texcoords=False, export_yup=True, export_extras=True,
            export_apply=True, export_lights=False, export_cameras=False,
            export_animations=animated, export_animation_mode="SCENE",
            export_frame_step=2, export_optimize_animation_size=True,
            export_skins=True, export_normals=True, export_materials="EXPORT")
        if "FINISHED" not in done:
            raise RuntimeError("No model exported")
    if "--glb-only" not in args:
        lighting(job["scene"])
        finish_materials()
        bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=False)
    print("Jotcade export complete")


if __name__ == "__main__":
    if bpy.app.background:
        build()
    else:
        # Open a separate Blender process so a local export can never reset an open project.
        import subprocess
        subprocess.run([bpy.app.binary_path, "--background", "--factory-startup",
            "--disable-autoexec", "--python-exit-code", "1", "--python", str(Path(__file__).resolve())],
            check=True)
