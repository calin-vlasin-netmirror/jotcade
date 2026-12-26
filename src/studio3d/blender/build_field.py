"""Construct the entire editable Jotcade battlefield from a bounded capture.

Run with stock Blender in background mode in a temporary working directory.
Inputs are typed arrays, transforms, colours and one baked ground map. The
renderer never supplies paths, Python code, drivers, or arbitrary shader graphs.
"""
import base64
import hashlib
import json
import re
import struct
import zlib
from collections import defaultdict
from functools import lru_cache
from math import cos, pi, radians, sin
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

BASIS = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
FOLDER = Path.cwd()
F = "<f4"
I = "<i4"


def require(test):
    if not test:
        raise ValueError("Invalid scene data")


def number(x, low, high):
    return type(x) in (float, int) and low <= x <= high


def vector(x, n=3, limit=10000):
    require(type(x) is list and len(x) == n and all(number(t, -limit, limit) for t in x))
    return x


@lru_cache(maxsize=16384)
def rgb(s):
    require(isinstance(s, str) and re.fullmatch(r"#[A-Fa-f0-9]{6}", s))
    channels = [int(s[i:i+2], 16)/255 for i in [1, 3, 5]]
    return tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in channels)


def name(s):
    require(isinstance(s, str) and 0 < len(s) <= 128 and s.isprintable() and not s.startswith("JC@"))
    # Reserve room for Blender's automatic numeric suffix.
    return s.encode("utf-8")[:55].decode("utf-8", "ignore")


def raw64(string):
    require(type(string) is str and len(string) % 4 == 0)
    return base64.b64decode(string, validate=True)


def floats(string, width, count=None):
    values = np.frombuffer(raw64(string), dtype=F).reshape(-1, width)
    require((count is None or len(values) == count) and len(values) and
            np.isfinite(values).all() and np.abs(values).max() <= 100000)
    return values


def packed_image(encoded):
    # Accept exactly one 8-bit canvas PNG. Drop optional metadata (including
    # compressed profiles) and verify the stream's dimensions before decoding.
    data = raw64(encoded)
    require(data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) <= 20 * 1024**2)
    result = bytearray(data[:8])
    start = 8
    width = 0
    stream = zlib.decompressobj()
    total = 0
    chunks = 0
    while start < len(data):
        chunks += 1
        length, chunk = struct.unpack_from(">I4s", data, start)
        end = start + 12 + length
        require(end <= len(data) and chunks <= 32768)
        body = data[start+8:end-4]
        if chunk == b"IHDR":
            require(start == 8 and length == 13)
            width, height, depth, kind, cmp, flt, interlace = struct.unpack(">IIBBBBB", body)
            require(0 < width == height <= 2048 and depth == 8 and kind in (2, 6) and cmp == flt == interlace == 0)
            expected = height * (1 + width*(4 if kind == 6 else 3))
        elif chunk == b"IDAT":
            require(width and not stream.eof)
            total += len(stream.decompress(body, expected+1-total))
            require(total <= expected and not stream.unconsumed_tail and not stream.unused_data)
        elif chunk == b"IEND":
            require(length == 0 and end == len(data) and width and stream.eof and total == expected)
        else:
            require(width and chunk[0] & 32)
            start = end
            continue
        require(zlib.crc32(data[start+4:end-4]) == struct.unpack_from(">I", data, end-4)[0])
        result.extend(data[start:end])
        start = end
    require(start == len(data) and width and chunk == b"IEND")
    with TemporaryDirectory(dir=FOLDER) as folder:
        path = Path(folder)/"Jotcade-Ground.png"
        path.write_bytes(result)
        image = bpy.data.images.load(str(path), check_existing=False)
        image.name = "Battlefield • baked ground"
        require(tuple(image.size) == (width, height))
        image.pack()
    image.filepath_raw = "//Jotcade-Ground.png"
    return image


@lru_cache(maxsize=5)
def studio_pattern(pattern):
    # Match the high quality deterministic UV tiles in studio3d/render.ts.
    image = bpy.data.images.new("Studio • "+pattern, 64, 64)
    image.colorspace_settings.name = "Non-Color"
    pixels = np.ones((64, 64, 4), dtype=F)
    seed = 65743
    for j in range(64):
        for i in range(64):
            seed = (seed*1664525 + 1013904223) % 2**32
            u, v, n = i/64, j/64, seed/2**32
            if pattern == "stone":
                y = v*5
                x = u*3+(int(y)%2)*.5
                light = (.51 if x%1 < .044 or y%1 < .08 else .82)+n*.18
            elif pattern == "grass":
                light = .68+.25*n+.06*sin((i+2*j)*.55)
            elif pattern == "wood":
                grain = 2*pi*(v*11+.26*sin(2*pi*u))
                light = (.51 if v*4%1 < .044 else .83)+.12*cos(grain)+.05*n
            elif pattern == "metal":
                light = (.55 if u < .027 or v < .027 else .88)+.08*cos(6.28*v*9)+.04*n
            else:
                light = 1 if abs(sin(6.28*(v+u*.5)+sin(u*19))) < .11 else .78+n*.12
            pixels[j, i, :3] = round(light*255)/255
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    return image


def mesh_source(m):
    pos = floats(m["pos"], 3)
    n = len(pos)
    idx = (np.frombuffer(raw64(m["idx"]), dtype="<u4") if "idx" in m
           else np.arange(n, dtype=I)).reshape(-1, 3)
    require(0 < len(idx) <= 1000000 and int(idx.max()) < n and
            not np.any(idx[:, 0] == idx[:, 1]) and not np.any(idx[:, 0] == idx[:, 2])
            and not np.any(idx[:, 1] == idx[:, 2]))
    use_texture = m.get("texture", False)
    require(type(use_texture) is bool and (not use_texture or "uv" in m))
    uv = floats(m["uv"], 2, n) if "uv" in m else None
    tint = np.array(rgb(m["material"]), dtype=F)
    col = floats(m["color"], 3, n) * tint if "color" in m else tint
    attrs = tuple(m.get(k, v) for k, v in (("glow", 0), ("opacity", 1), ("metal", 0), ("rough", .76)))
    require(number(attrs[0], 0, 100) and all(number(v, 0, 1) for v in attrs[1:]))
    pattern = m.get("pattern")
    require(pattern in (None, "stone", "grass", "wood", "metal", "ice"))
    glaze = floats(m["glaze"], 2, n) if "glaze" in m else None
    key = (use_texture,) + tuple(round(v, 3) for v in attrs) + (pattern, glaze is not None)
    return (name(m["name"]), pos, idx, uv, col, key, glaze)


def transform(root, obj):
    p = vector(root["p"])
    r = vector(root.get("r", [0, 0, 0]))
    scale = vector(root.get("s", [1, 1, 1]))
    obj.location = BASIS @ Vector(p)
    obj.scale = scale[0], scale[2], scale[1]
    # Three uses intrinsic XYZ Euler angles. Bake the basis conversion once,
    # leaving ordinary Blender XYZ channels and identity delta transforms.
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (BASIS @ Euler(r, "ZYX").to_matrix() @ BASIS.transposed()).to_euler("XYZ")
    obj.color = (*rgb(root.get("color", "#ffffff")), 1)
    obj["jotcade_id"] = root["id"]
    obj["jotcade_kind"] = root["kind"]


def validate(job):
    require(job["version"] == 2 and re.fullmatch("[0-9a-fA-F-]{36}", job["identity"]))
    require(number(job["ambient"], 0, 20))
    rgb(job["sun"])
    rgb(job["sky"])
    roots = {}
    require(type(job["roots"]) is list and len(job["roots"]) <= 384)
    for r in job["roots"]:
        key = r["id"]
        require(re.fullmatch("[a-zA-Z0-9_.:+-]{1,100}", key) and key not in roots)
        name(r["name"])
        name(r["kind"])
        roots[key] = r
    require(type(job["meshes"]) is list and 0 < len(job["meshes"]) <= 2048)
    require(type(job["instances"]) is list and 0 < len(job["instances"]) <= 40000)
    meshes = [mesh_source(m) for m in job["meshes"]]
    groups = defaultdict(list)
    scenery = defaultdict(list)
    vertices = faces = 0
    for item in job["instances"]:
        index = item["mesh"]
        require(type(index) is int and 0 <= index < len(meshes))
        root = item.get("root")
        require(root is None or root in roots)
        source = meshes[index]
        vertices += len(source[1])
        faces += len(source[2])
        require(vertices <= 1100000 and faces <= 900000)
        mat = np.array(vector(item["m"], 16, 100000), dtype=F).reshape(4, 4).T
        require(tuple(mat[3]) == (0, 0, 0, 1))
        color = rgb(item.get("tint", "#ffffff"))
        if root is None and source[5][0]:
            root = "ground"
            roots.setdefault(root, {"id": "ground", "kind": "ground", "name": "Ground", "p": [0, 0, 0]})
        if root is not None:
            groups[root].append((source, mat, color))
        else:
            scenery[index].append((source, mat, color))
    for root in roots.values():
        key = root.get("parent")
        steps = 0
        while key:
            steps += 1
            require(key in roots and steps <= 12)
            key = roots[key].get("parent")
    return roots, groups, scenery


def shader(key, image):
    textured, glow, opacity, metal, rough, pattern, glazed = key
    title = "Terrain" if textured else "Light" if glow else "Metal" if metal > .4 else "Paint"
    mat = bpy.data.materials.new("Jotcade • "+title)
    mat.use_nodes = True
    mat.diffuse_color = (1, 1, 1, opacity)
    mat.roughness, mat.metallic = rough, metal
    tree = mat.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.location = (140, 100)
    tree.nodes.get("Material Output").location = (480, 100)
    bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Alpha"].default_value = opacity

    attr = tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Albedo"
    attr.location = (-960, 80)
    info = tree.nodes.new("ShaderNodeObjectInfo")
    info.label = "Object Properties • Viewport Display • Color"
    info.location = (-960, -130)

    def multiply(a, b, x):
        mix = tree.nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.location = (x, 160)
        mix.inputs[0].default_value = 1
        tree.links.new(a, mix.inputs[1])
        tree.links.new(b, mix.inputs[2])
        return mix.outputs[0]

    color = multiply(attr.outputs["Color"], info.outputs["Color"], -590)
    if textured or pattern:
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image = image if textured else studio_pattern(pattern)
        tex.location = (-600, 510)
        tex.extension = "EXTEND" if textured else "REPEAT"
        color = multiply(color, tex.outputs["Color"], -210)
        tree.nodes.active = tex
    if glazed:
        for i, channel in enumerate(("Metallic", "Roughness")):
            attr = tree.nodes.new("ShaderNodeAttribute")
            attr.attribute_name = channel
            attr.location = (-220, -90-i*260)
            tree.links.new(attr.outputs["Fac"], bsdf.inputs[channel])
    tree.links.new(color, bsdf.inputs["Base Color"])
    if glow:
        tree.links.new(color, bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = glow
    return mat


def geometry(label, items, image, materials):
    # Collapse the renderer's instanced passes by gameplay object, preserving
    # each local mesh's vertex attributes and object-space pivot. Native bulk
    # writes avoid creating a Python object for every Blender loop.
    n = sum(len(src[1]) for src, _, _ in items)
    f = sum(len(src[2]) for src, _, _ in items)
    verts = np.empty((n, 3), dtype=F)
    colors = np.ones((n, 4), dtype=F)
    glaze = np.zeros((2, n), dtype=F) if any(src[6] is not None for src, _, _ in items) else None
    triangles = np.empty((f, 3), dtype=I)
    indices = np.empty(f, dtype=I)
    uv = np.zeros((n, 2), dtype=F) if any(src[3] is not None for src, _, _ in items) else None
    slots = {}
    start = face = 0
    for (_, xyz, idx, tex, col, key, finish), transform_mat, tint in items:
        end, next_face = start+len(xyz), face+len(idx)
        block = xyz @ transform_mat[:3, :3].T + transform_mat[:3, 3]
        verts[start:end, 0] = block[:, 0]
        verts[start:end, 1] = -block[:, 2]
        verts[start:end, 2] = block[:, 1]
        colors[start:end, :3] = col * tint
        if finish is not None:
            glaze[:, start:end] = np.clip(finish.T, 0, 1)
        if tex is not None:
            uv[start:end] = tex
        tri = idx[:, ::-1] if np.linalg.det(transform_mat[:3, :3]) < 0 else idx
        triangles[face:next_face] = tri + start
        indices[face:next_face] = slots.setdefault(key, len(slots))
        start, face = end, next_face

    require(np.abs(verts).max() <= 100000)
    mesh = bpy.data.meshes.new(label)
    mesh.vertices.add(n)
    mesh.vertices.foreach_set("co", verts.ravel())
    mesh.loops.add(f*3)
    mesh.loops.foreach_set("vertex_index", triangles.ravel())
    mesh.polygons.add(f)
    mesh.polygons.foreach_set("loop_start", np.arange(0, f*3, 3, dtype=I))
    mesh.update(calc_edges=True)
    require(not mesh.validate(clean_customdata=False))
    for key in slots:
        if key not in materials:
            require(len(materials) < 512)
            materials[key] = shader(key, image)
        mesh.materials.append(materials[key])
    if len(slots) > 1:
        mesh.polygons.foreach_set("material_index", indices)
    attr = mesh.color_attributes.new(name="Albedo", type="BYTE_COLOR", domain="POINT")
    attr.data.foreach_set("color", np.clip(colors, 0, 1).ravel())
    mesh.color_attributes.active_color = attr
    if glaze is not None:
        for channel, values in zip(("Metallic", "Roughness"), glaze):
            layer = mesh.attributes.new(name=channel, type="FLOAT", domain="POINT")
            layer.data.foreach_set("value", values)
    if uv is not None:
        texture = mesh.uv_layers.new(name="UVMap", do_init=False)
        texture.uv.foreach_set("vector", uv[triangles.ravel()].ravel())
    if any(key[0] for key in slots):
        mesh.polygons.foreach_set("use_smooth", np.ones(f, dtype=bool))
    mesh.update()
    obj = bpy.data.objects.new(label, mesh)
    obj["jotcade_hash"] = hashlib.sha256(verts).hexdigest()
    obj["jotcade_indices"] = hashlib.sha256(triangles).hexdigest()
    obj["jotcade_faces"] = f
    return obj


def lighting(scene, job, collection):
    def light(label, loc, color, energy, angle):
        source = bpy.data.lights.new(label, "SUN")
        source.color = color
        source.energy = energy
        source.angle = radians(angle)
        obj = bpy.data.objects.new(label, source)
        obj.location = loc
        obj.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        collection.objects.link(obj)

    world = bpy.data.worlds.new("Battlefield • sky")
    scene.world = world
    world.use_nodes = True
    sky = rgb(job["sky"])
    world.color = sky
    fill = world.node_tree.nodes.get("Background")
    fill.inputs["Color"].default_value = (*[min(1, c+v) for c, v in zip(sky, (.29,.39,.64))], 1)
    fill.inputs["Strength"].default_value = job["ambient"]*.56
    light("Sun", (-18,-17,29), rgb(job["sun"]), 2.65, 6)
    light("Ice • rim", (14,29,12), (.34,.6,1), 1.2, 9)

    camera = bpy.data.objects.new("Battlefield camera", bpy.data.cameras.new("Battlefield camera"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 61
    camera.data.clip_end = 400
    camera.location = (0, -49, 62)
    camera.rotation_euler = (-camera.location).to_track_quat("-Z", "Y").to_euler()
    collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 2048, 1696
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.use_nodes = True
    tree = scene.node_tree
    layers = tree.nodes.get("Render Layers")
    output = tree.nodes.get("Composite")
    glare = tree.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.quality = "HIGH"
    glare.threshold = .95
    glare.size = 7
    glare.mix = -.55
    layers.location, glare.location, output.location = (-400, 50), (-100, 50), (200, 50)
    tree.links.new(layers.outputs["Image"], glare.inputs["Image"])
    tree.links.new(glare.outputs["Image"], output.inputs["Image"])

    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
                space.region_3d.view_distance = 63
                space.region_3d.view_location = (0, 0, 0)
                space.region_3d.view_perspective = "ORTHO"
                space.overlay.show_floor = False
                space.overlay.show_axis_x = False
                space.overlay.show_axis_y = False
                space.shading.color_type = "VERTEX"
                if screen.name == "Layout":
                    space.shading.type = "MATERIAL"
                    space.shading.use_scene_world = True
                    space.shading.use_scene_lights = True


def build():
    path = FOLDER/"job.json"
    require(0 < path.stat().st_size <= 54*1024**2)
    if (FOLDER/"Jotcade.blend").exists():
        raise FileExistsError("Move the previous Jotcade.blend before rebuilding.")
    job = json.loads(path.read_bytes())
    roots, groups, scenery = validate(job)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Jotcade • Battlefield"
    image = packed_image(job["ground"])
    # Drop the JSON, including its base64 buffers, once we have typed arrays.
    del job["ground"], job["meshes"], job["instances"]
    layers, objects, materials = {}, {}, {}

    def link(obj, title):
        if title not in layers:
            layers[title] = bpy.data.collections.new(title)
            scene.collection.children.link(layers[title])
        layers[title].objects.link(obj)
        return obj

    stamp = link(bpy.data.objects.new("JC@"+job["identity"], None), "00 • Map identity")
    stamp.hide_render = stamp.hide_viewport = stamp.hide_select = True
    stamp["jotcade_format"] = 2
    for key, root in roots.items():
        label, kind = name(root["name"]), root["kind"]
        layer = "06 • Studio" if key.startswith("studio:") else {
            "ground":"01 • Terrain", "core":"02 • Defences", "tower":"02 • Defences",
            "waypoint":"03 • Lane handles", "camp":"04 • Camps and shops", "shop":"04 • Camps and shops",
        }.get(kind, "05 • Trees and rocks")
        if key in groups:
            obj = geometry(label, groups[key], image, materials)
        else:
            obj = bpy.data.objects.new(label, None)
            obj.empty_display_type = "CIRCLE" if kind == "waypoint" else "PLAIN_AXES"
            obj.empty_display_size = .84 if kind == "waypoint" else .35
            obj.show_in_front = True
            obj.show_name = kind == "waypoint"
        objects[key] = link(obj, layer)
        transform(root, obj)

    for key, root in roots.items():
        if root.get("parent"):
            objects[key].parent = objects[root["parent"]]

    for items in scenery.values():
        label = items[0][0][0]
        link(geometry(label, items, image, materials), "07 • Environment")
    rig = bpy.data.collections.new("08 • Camera and lights")
    scene.collection.children.link(rig)
    lighting(scene, job, rig)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(FOLDER/"Jotcade.blend"), compress=False)
    print("Built Jotcade map", len(objects), "editable roots,", len(scenery), "landscape meshes")


if __name__ == "__main__":
    if not bpy.app.background:
        raise RuntimeError("Start an isolated background process for this export.")
    build()
