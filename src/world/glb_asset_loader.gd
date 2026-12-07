class_name GlbAssetLoader
extends RefCounted
## Clean, leak-free .glb loader, sub-mesh filter, AABB normalizer, and Trimesh
## StaticBody3D collision generator for terrains, Free Fire buildings, palms & weapons.

static var _packed_cache: Dictionary = {}
static var _trimesh_cache: Dictionary = {}
static var _clean_weapon_meshes: Dictionary = {}
static var _prebaked_weapon_scenes: Dictionary = {}
static var _prebaked_loot_box_ps: PackedScene = null

const PREBAKED_WEAPONS: Dictionary = {
	"ar47":  { "scn": "res://assets/weapons/clean_ak47.scn",  "ref": 1.06 },
	"ump":   { "scn": "res://assets/weapons/clean_ump.scn",   "ref": 0.78 },
	"m1887": { "scn": "res://assets/weapons/clean_m1887.scn", "ref": 0.94 },
	"awm":   { "scn": "res://assets/weapons/clean_awm.scn",   "ref": 1.18 }
}


static func instantiate_raw(res_path: String) -> Node3D:
	if _packed_cache.has(res_path):
		var ps: PackedScene = _packed_cache[res_path] as PackedScene
		if ps != null:
			var dup: Node = ps.instantiate()
			if dup is Node3D:
				return dup as Node3D

	if ResourceLoader.exists(res_path):
		var res: Resource = load(res_path)
		if res is PackedScene:
			_packed_cache[res_path] = res
			var inst: Node = (res as PackedScene).instantiate()
			if inst is Node3D:
				return inst as Node3D

	var global_path: String = ProjectSettings.globalize_path(res_path)
	if FileAccess.file_exists(global_path):
		var doc: GLTFDocument = GLTFDocument.new()
		var state: GLTFState = GLTFState.new()
		if doc.append_from_file(global_path, state) == OK:
			var gen: Node = doc.generate_scene(state)
			if gen is Node3D:
				return gen as Node3D

	return null


## Spawns a .glb normalized to `target_metric` ("height" or "footprint") with bottom at Y=0,
## centered X/Z, optional mesh name prefix filter, and optional Trimesh physics collision!
static func spawn_model(
	res_path: String,
	target_metric: float,
	fit_mode: String = "height",
	with_collision: bool = true,
	cast_shadows: bool = true,
	keep_mesh_substring: String = "",
	collider_mode: String = "trimesh",
	cull_distance: float = 0.0
) -> Node3D:
	var raw_inst: Node3D = instantiate_raw(res_path)
	if raw_inst == null:
		return null

	if keep_mesh_substring != "":
		_prune_unwanted_meshes(raw_inst, keep_mesh_substring.to_lower())

	var wrapper: Node3D = Node3D.new()
	wrapper.name = res_path.get_file().get_basename()
	wrapper.add_child(raw_inst)

	var bounds: AABB = compute_combined_aabb(raw_inst)
	var applied_scale: float = 1.0
	if bounds.size.length() > 0.0001:
		var ref_dim: float = bounds.size.y
		if fit_mode == "footprint":
			ref_dim = maxf(bounds.size.x, bounds.size.z)
		elif fit_mode == "max_axis":
			ref_dim = maxf(bounds.size.x, maxf(bounds.size.y, bounds.size.z))

		if ref_dim > 0.0001:
			var s: float = target_metric / ref_dim
			applied_scale = s
			raw_inst.scale = raw_inst.scale * s
			var cx: float = (bounds.position.x + bounds.size.x * 0.5) * s
			var cz: float = (bounds.position.z + bounds.size.z * 0.5) * s
			var min_y: float = bounds.position.y * s
			raw_inst.position = Vector3(-cx, -min_y, -cz)

	var meshes: Array[MeshInstance3D] = []
	collect_meshes(raw_inst, meshes)
	for mi: MeshInstance3D in meshes:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if cast_shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if cull_distance > 0.0 and mi.mesh != null:
			var rel_xf: Transform3D = raw_inst.transform * get_relative_transform(mi, raw_inst)
			var approx_size: float = mi.mesh.get_aabb().get_longest_axis_size() * rel_xf.basis.get_scale().length() * 0.577
			if approx_size < 2.25:
				mi.visibility_range_end = minf(38.0, cull_distance)
			else:
				mi.visibility_range_end = cull_distance

	if with_collision and collider_mode != "none":
		if collider_mode == "box":
			var final_size: Vector3 = bounds.size * applied_scale
			attach_box_static_body(wrapper, final_size)
		else:
			attach_trimesh_static_body(wrapper, raw_inst, meshes)

	return wrapper


static func _prune_unwanted_meshes(node: Node, sub_low: String) -> void:
	for c: Node in node.get_children():
		_prune_unwanted_meshes(c, sub_low)
	if node is MeshInstance3D:
		var nm: String = String(node.name).to_lower()
		var pnm: String = String(node.get_parent().name).to_lower() if node.get_parent() != null else ""
		if not (sub_low in nm or sub_low in pnm):
			if node.get_parent() != null:
				node.get_parent().remove_child(node)
			node.free()


## Spawns a pre-baked 3D weapon by weapon ID (`ar47`, `ump`, `m1887`, `awm`) in < 0.05ms!
static func spawn_weapon_by_id(weapon_id: String, scale_mult: float = 1.0) -> Node3D:
	var wid: String = weapon_id if PREBAKED_WEAPONS.has(weapon_id) else "ar47"
	var spec: Dictionary = PREBAKED_WEAPONS[wid]
	var scn_path: String = String(spec["scn"])
	if not _prebaked_weapon_scenes.has(scn_path) and ResourceLoader.exists(scn_path):
		_prebaked_weapon_scenes[scn_path] = load(scn_path)
	var ps: PackedScene = _prebaked_weapon_scenes.get(scn_path, null) as PackedScene
	if ps != null:
		var inst: Node3D = ps.instantiate() as Node3D
		if inst != null:
			inst.scale = Vector3.ONE * scale_mult
			return inst
	return null


## Spawns the pre-baked 160-vertex 3D Free Fire Skull Loot Box (`clean_loot_box.scn`)!
static func spawn_loot_box_model(scale_mult: float = 1.0) -> Node3D:
	var lb_path: String = "res://assets/models/clean_loot_box.scn"
	if _prebaked_loot_box_ps == null and ResourceLoader.exists(lb_path):
		_prebaked_loot_box_ps = load(lb_path) as PackedScene
	if _prebaked_loot_box_ps != null:
		var inst: Node3D = _prebaked_loot_box_ps.instantiate() as Node3D
		if inst != null:
			inst.scale = Vector3.ONE * scale_mult
			return inst
	return null


## Spawns a clean, unskinned 3D weapon mesh at exact real-world meter length
static func spawn_weapon_model(res_path: String, target_length: float = 0.92) -> Node3D:
	if PREBAKED_WEAPONS.has(res_path):
		var spec: Dictionary = PREBAKED_WEAPONS[res_path]
		return spawn_weapon_by_id(res_path, target_length / float(spec["ref"]))
	if res_path.ends_with("ak47.glb"):
		return spawn_weapon_by_id("ar47", target_length / 1.06)

	if not _clean_weapon_meshes.has(res_path):
		var raw_inst: Node3D = instantiate_raw(res_path)
		if raw_inst == null:
			return null
		var src_meshes: Array[MeshInstance3D] = []
		collect_meshes(raw_inst, src_meshes)
		var built_meshes: Array[ArrayMesh] = []
		for smi: MeshInstance3D in src_meshes:
			if smi.mesh == null:
				continue
			var clean_mesh: ArrayMesh = ArrayMesh.new()
			for s_idx: int in range(smi.mesh.get_surface_count()):
				var arrays: Array = smi.mesh.surface_get_arrays(s_idx)
				arrays[Mesh.ARRAY_BONES] = null
				arrays[Mesh.ARRAY_WEIGHTS] = null
				clean_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
				var active_mat: Material = smi.get_active_material(s_idx)
				if active_mat != null:
					clean_mesh.surface_set_material(s_idx, active_mat)
			built_meshes.append(clean_mesh)
		raw_inst.free()
		_clean_weapon_meshes[res_path] = built_meshes

	var cached_list: Array = _clean_weapon_meshes[res_path]
	if cached_list.is_empty():
		return null

	var pivot: Node3D = Node3D.new()
	pivot.name = "WeaponGLB"
	var holder: Node3D = Node3D.new()
	pivot.add_child(holder)

	for am: Variant in cached_list:
		var clean_mi: MeshInstance3D = MeshInstance3D.new()
		clean_mi.mesh = am as ArrayMesh
		clean_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		holder.add_child(clean_mi)

	var b0: AABB = compute_combined_aabb(holder)
	if b0.size.y > b0.size.z and b0.size.y > b0.size.x:
		holder.rotation_degrees.x = -90.0
	elif b0.size.x > b0.size.z and b0.size.x > b0.size.y:
		holder.rotation_degrees.y = 90.0

	var b1: AABB = compute_combined_aabb(pivot)
	var max_dim: float = maxf(0.001, maxf(b1.size.x, maxf(b1.size.y, b1.size.z)))
	var s: float = target_length / max_dim
	holder.scale = Vector3.ONE * s
	var center: Vector3 = (b1.position + b1.size * 0.5) * s
	holder.position = -center

	return pivot


static func attach_box_static_body(wrapper: Node3D, box_size: Vector3) -> void:
	var sb: StaticBody3D = StaticBody3D.new()
	sb.name = "GLBBoxCollider"
	sb.collision_layer = 1
	sb.collision_mask = 0
	wrapper.add_child(sb)
	var cs: CollisionShape3D = CollisionShape3D.new()
	var bs: BoxShape3D = BoxShape3D.new()
	bs.size = Vector3(maxf(0.5, box_size.x * 0.92), maxf(0.5, box_size.y * 0.96), maxf(0.5, box_size.z * 0.92))
	cs.shape = bs
	cs.position = Vector3(0.0, bs.size.y * 0.5, 0.0)
	sb.add_child(cs)


static func attach_trimesh_static_body(wrapper: Node3D, model_root: Node3D, meshes: Array[MeshInstance3D]) -> void:
	var sb: StaticBody3D = StaticBody3D.new()
	sb.name = "GLBCollider"
	sb.collision_layer = 1
	sb.collision_mask = 0
	wrapper.add_child(sb)

	for mi: MeshInstance3D in meshes:
		if mi.mesh == null:
			continue
		var full_xf: Transform3D = model_root.transform * get_relative_transform(mi, model_root)
		var approx_sz: float = mi.mesh.get_aabb().get_longest_axis_size() * full_xf.basis.get_scale().length() * 0.577
		if approx_sz < 1.35:
			continue
		var m_rid_key: String = str(mi.mesh.get_rid().get_id())
		var shape: Shape3D = null
		if _trimesh_cache.has(m_rid_key):
			shape = _trimesh_cache[m_rid_key] as Shape3D
		else:
			shape = mi.mesh.create_trimesh_shape()
			if shape != null:
				_trimesh_cache[m_rid_key] = shape

		if shape != null:
			var cs: CollisionShape3D = CollisionShape3D.new()
			cs.shape = shape
			cs.transform = full_xf
			sb.add_child(cs)


static func compute_combined_aabb(root_node: Node3D) -> AABB:
	var meshes: Array[MeshInstance3D] = []
	collect_meshes(root_node, meshes)
	if meshes.is_empty():
		return AABB(Vector3.ZERO, Vector3.ONE)

	var min_pt: Vector3 = Vector3(INF, INF, INF)
	var max_pt: Vector3 = Vector3(-INF, -INF, -INF)
	var found: bool = false

	for mi: MeshInstance3D in meshes:
		if mi.mesh == null:
			continue
		var aabb: AABB = mi.mesh.get_aabb()
		var xf: Transform3D = get_relative_transform(mi, root_node)
		for cx: int in range(2):
			for cy: int in range(2):
				for cz: int in range(2):
					var corner: Vector3 = aabb.position + Vector3(
						aabb.size.x * float(cx),
						aabb.size.y * float(cy),
						aabb.size.z * float(cz)
					)
					var wpt: Vector3 = xf * corner
					min_pt = min_pt.min(wpt)
					max_pt = max_pt.max(wpt)
					found = true

	if not found:
		return AABB(Vector3.ZERO, Vector3.ONE)
	return AABB(min_pt, max_pt - min_pt)


static func collect_meshes(node: Node, out: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		out.append(node as MeshInstance3D)
	for c: Node in node.get_children():
		collect_meshes(c, out)


static func get_relative_transform(node: Node3D, stop_at: Node3D) -> Transform3D:
	var xf: Transform3D = Transform3D.IDENTITY
	var cur: Node = node
	while cur != null and cur != stop_at and cur is Node3D:
		xf = (cur as Node3D).transform * xf
		cur = cur.get_parent()
	return xf
