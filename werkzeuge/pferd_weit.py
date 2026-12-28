# Zwei sehr leichte Pferde für die Weiden (js/weide.js) aus modelle/pferd_fern.glb: "weit" etwa 1.100, "winzig" etwa 380 Dreiecke.
# blender -b --factory-startup -P werkzeuge/pferd_weit.py
import bpy, os
hier = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'modelle')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(hier, 'pferd_fern.glb'), merge_vertices=True)
haut = next(o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature()); arm = haut.find_armature()
for o in list(bpy.data.objects):
    if o not in (haut, arm): bpy.data.objects.remove(o)
def kopie(name, ziel):
    o = haut.copy(); o.data = haut.data.copy(); o.name = o.data.name = name; bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    n = sum(len(p.vertices) - 2 for p in o.data.polygons); m = o.modifiers.new('weniger', 'DECIMATE'); m.ratio = ziel / n; m.use_collapse_triangulate = True
    while o.modifiers[0] != m: bpy.ops.object.modifier_move_up(modifier=m.name)
    bpy.ops.object.modifier_apply(modifier=m.name); o.data.materials.clear(); print(name, n, '->', len(o.data.polygons)); return o
neu = [kopie('weit', 1100), kopie('winzig', 380)]
bpy.data.objects.remove(haut); bpy.ops.object.select_all(action='DESELECT')
for o in neu + [arm]: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(hier, 'pferd_weit.glb'), export_format='GLB', use_selection=True, export_materials='NONE', export_animations=False, export_skins=True, export_yup=True, export_tangents=False, export_extras=False)
