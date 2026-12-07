# res://src/world/dinajpur_map.gd
class_name DinajpurMap
extends Node3D
## Authentic 3D Battle Royale Dinajpur Map built from pre-baked 3D .glb/.scn assets:
## - Sculpted 3D hilly island terrain & water (`clean_terrain.scn` — 4 draw calls)
## - Enterable hero landmarks (`clean_clock_tower.scn`, `clean_ff_house.scn`, `clean_motel.scn`, `clean_store.scn`, `clean_colorful.scn`)
## - GPU-instanced Dinajpur Decor Pack (`clean_dinajpur_decor.scn` — 184 KB total!):
##   * `coconut_palm` (decimated 512v low-poly coconut palms)
##   * `litchi_tree` (decimated 874v broadleaf litchi & forest trees)
##   * 28 shared-palette low-poly village cottages, barns, wells, river bridges, boats,
##     railway locomotive & tracks, Barapukuria crane & storage tanks, watchtowers,
##     trucks/SUVs, boulders, streetlamps, and half-wall stealth squat cover!

const GRID_RES: int = 181
const HALF_EXTENT: float = 190.0
const CLEAN_TERRAIN_PATH: String = "res://assets/models/clean_terrain.scn"
const TERRAIN_HEIGHTS_PATH: String = "res://assets/models/terrain_heights.bin"
const CLEAN_PALM_PATH: String = "res://assets/models/clean_palm.scn"
const CLEAN_DECOR_PATH: String = "res://assets/models/clean_dinajpur_decor.scn"

const PREBAKED_BUILDINGS: Dictionary = {
	"res://assets/models/clock_tower.glb":     { "scn": "res://assets/models/clean_clock_tower.scn", "ref": 92.0 },
	"res://assets/models/free_fire_house.glb": { "scn": "res://assets/models/clean_ff_house.scn",    "ref": 11.2 },
	"res://assets/models/motel_building.glb":  { "scn": "res://assets/models/clean_motel.scn",       "ref": 8.6 },
	"res://assets/models/abandoned_store.glb": { "scn": "res://assets/models/clean_store.scn",       "ref": 23.0 },
	"res://assets/models/colorful_houses.glb": { "scn": "res://assets/models/clean_colorful.scn",    "ref": 40.0 }
}

static var _building_scn_cache: Dictionary = {}
static var _decor_mesh_cache: Dictionary = {}
static var _decor_size_cache: Dictionary = {}
static var _legacy_palm_mesh_cache: Mesh = null

var loot_container: Node3D
var water_level_y: float = 0.45

var _static_body: StaticBody3D
var _height_grid: PackedFloat32Array = PackedFloat32Array()
var _mat_cache: Dictionary = {}
var _building_keepouts: Array[Vector3] = [] # (x, z, radius)
var _decor_xforms: Dictionary = {}          # prop_id -> Array[Transform3D]
var _decor_mmi_nodes: Dictionary = {}       # prop_id -> MultiMeshInstance3D
var _foliage_primary_counts: Dictionary = {} # prop_id -> int (collidable primary instances)


func _ready() -> void:
	_static_body = StaticBody3D.new()
	_static_body.name = "MapExtraColliders"
	_static_body.collision_layer = 1
	_static_body.collision_mask = 0
	add_child(_static_body)

	loot_container = Node3D.new()
	loot_container.name = "LootCrates"
	add_child(loot_container)

	_ensure_decor_catalog_loaded()
	_build_erangel_hilly_terrain()
	_snap_dinajpur_pois_to_dry_land()
	_build_dinajpur_glb_compounds()
	_decorate_dinajpur_landmarks_and_villages()
	_scatter_trees_palms_and_boulders()
	_commit_all_decor_multimeshes()
	_build_poi_sky_markers()
	_spawn_map_loot()

	GameState.quality_changed.connect(_on_quality_changed)
	_on_quality_changed(GameState.current_quality)


func _ensure_decor_catalog_loaded() -> void:
	if not _decor_mesh_cache.is_empty():
		return
	if ResourceLoader.exists(CLEAN_DECOR_PATH):
		var ps: PackedScene = load(CLEAN_DECOR_PATH) as PackedScene
		if ps != null:
			var inst: Node = ps.instantiate()
			if inst != null:
				for c: Node in inst.get_children():
					if c is MeshInstance3D and (c as MeshInstance3D).mesh != null:
						var mi: MeshInstance3D = c as MeshInstance3D
						var key: String = String(mi.name)
						_decor_mesh_cache[key] = mi.mesh
						if mi.has_meta("box_size"):
							_decor_size_cache[key] = mi.get_meta("box_size") as Vector3
						else:
							_decor_size_cache[key] = mi.mesh.get_aabb().size
				inst.free()

	if _legacy_palm_mesh_cache == null and ResourceLoader.exists(CLEAN_PALM_PATH):
		var pps: PackedScene = load(CLEAN_PALM_PATH) as PackedScene
		if pps != null:
			var pinst: Node = pps.instantiate()
			if pinst != null:
				var mmi: MeshInstance3D = pinst.get_node_or_null("MainMesh") as MeshInstance3D
				if mmi != null and mmi.mesh != null:
					_legacy_palm_mesh_cache = mmi.mesh
				pinst.free()
	if _legacy_palm_mesh_cache != null:
		_decor_mesh_cache["legacy_palm"] = _legacy_palm_mesh_cache
		_decor_size_cache["legacy_palm"] = Vector3(0.54, 1.0, 0.54)


## Returns exact terrain height at world (x, z) from our sampled 3D Erangel terrain mesh
func get_ground_height(wx: float, wz: float) -> float:
	if _height_grid.is_empty():
		return 0.0
	var fx: float = clampf((wx + HALF_EXTENT) / (HALF_EXTENT * 2.0), 0.0, 0.999) * float(GRID_RES - 1)
	var fz: float = clampf((wz + HALF_EXTENT) / (HALF_EXTENT * 2.0), 0.0, 0.999) * float(GRID_RES - 1)
	var ix: int = int(fx)
	var iz: int = int(fz)
	var ix1: int = mini(GRID_RES - 1, ix + 1)
	var iz1: int = mini(GRID_RES - 1, iz + 1)
	var tx: float = fx - float(ix)
	var tz: float = fz - float(iz)

	var h00: float = _height_grid[iz * GRID_RES + ix]
	var h10: float = _height_grid[iz * GRID_RES + ix1]
	var h01: float = _height_grid[iz1 * GRID_RES + ix]
	var h11: float = _height_grid[iz1 * GRID_RES + ix1]
	return lerpf(lerpf(h00, h10, tx), lerpf(h01, h11, tx), tz)


## Finds the nearest dry, walkable land coordinate around (wx, wz) above water level
func find_dry_land_pos(wx: float, wz: float, y_offset: float = 0.2) -> Vector3:
	var h0: float = get_ground_height(wx, wz)
	if h0 > water_level_y + 0.65:
		return Vector3(wx, h0 + y_offset, wz)

	for radius: float in [8.0, 16.0, 26.0, 38.0, 52.0]:
		for step: int in range(12):
			var ang: float = (TAU / 12.0) * float(step)
			var tx: float = clampf(wx + cos(ang) * radius, -160.0, 160.0)
			var tz: float = clampf(wz + sin(ang) * radius, -160.0, 160.0)
			var th: float = get_ground_height(tx, tz)
			if th > water_level_y + 0.75:
				return Vector3(tx, th + y_offset, tz)

	return Vector3(wx, maxf(h0, water_level_y) + y_offset, wz)


func _is_clear_of_buildings(wx: float, wz: float, extra_pad: float = 2.0) -> bool:
	var pt: Vector2 = Vector2(wx, wz)
	for kz: Vector3 in _building_keepouts:
		if pt.distance_to(Vector2(kz.x, kz.y)) < (kz.z + extra_pad):
			return false
	return true


func _build_erangel_hilly_terrain() -> void:
	var loaded_fast_terrain: bool = false
	if ResourceLoader.exists(CLEAN_TERRAIN_PATH) and FileAccess.file_exists(TERRAIN_HEIGHTS_PATH):
		var terr_ps: PackedScene = load(CLEAN_TERRAIN_PATH) as PackedScene
		if terr_ps != null:
			var fast_terr: Node3D = terr_ps.instantiate() as Node3D
			if fast_terr != null and _load_prebaked_height_grid():
				add_child(fast_terr)
				_attach_seamless_heightmap_collider()
				loaded_fast_terrain = true

	if not loaded_fast_terrain:
		var terrain_wrapper: Node3D = GlbAssetLoader.spawn_model(
			"res://assets/models/erangel_terrain.glb",
			820.0,
			"footprint",
			false,
			false,
			"plane"
		)
		if terrain_wrapper != null:
			_enhance_terrain_grass_detail(terrain_wrapper)
			add_child(terrain_wrapper)
			_bake_height_grid_from_terrain(terrain_wrapper)
			_attach_seamless_heightmap_collider()
		else:
			_height_grid.resize(GRID_RES * GRID_RES)
			_height_grid.fill(0.0)
			_add_solid_box(Vector3(0.0, -0.5, 0.0), Vector3(380.0, 1.0, 380.0), _get_mat("fb_grass", Color(0.26, 0.48, 0.22)))

	# Add invisible outer island walls + safety underwater floor so players can wade across shallow rivers!
	var seabed_cs: CollisionShape3D = CollisionShape3D.new()
	var seabed_box: BoxShape3D = BoxShape3D.new()
	seabed_box.size = Vector3(440.0, 1.0, 440.0)
	seabed_cs.shape = seabed_box
	seabed_cs.position = Vector3(0.0, water_level_y - 0.85, 0.0)
	_static_body.add_child(seabed_cs)

	for b_data: Array in [
		[Vector3(0.0, 25.0, -182.0), Vector3(370.0, 60.0, 2.0)],
		[Vector3(0.0, 25.0, 182.0), Vector3(370.0, 60.0, 2.0)],
		[Vector3(-182.0, 25.0, 0.0), Vector3(2.0, 60.0, 370.0)],
		[Vector3(182.0, 25.0, 0.0), Vector3(2.0, 60.0, 370.0)]
	]:
		var cs: CollisionShape3D = CollisionShape3D.new()
		var bs: BoxShape3D = BoxShape3D.new()
		bs.size = b_data[1]
		cs.shape = bs
		cs.position = b_data[0]
		_static_body.add_child(cs)


func _load_prebaked_height_grid() -> bool:
	var f: FileAccess = FileAccess.open(TERRAIN_HEIGHTS_PATH, FileAccess.READ)
	if f == null:
		return false
	var saved_res: int = f.get_32()
	if saved_res != GRID_RES:
		f.close()
		return false
	water_level_y = f.get_float()
	var byte_len: int = f.get_32()
	var raw_bytes: PackedByteArray = f.get_buffer(byte_len)
	f.close()
	if raw_bytes.size() != GRID_RES * GRID_RES * 4:
		return false
	_height_grid = raw_bytes.to_float32_array()
	return _height_grid.size() == GRID_RES * GRID_RES


func _bake_height_grid_from_terrain(terrain_wrapper: Node3D) -> void:
	_height_grid.resize(GRID_RES * GRID_RES)
	_height_grid.fill(-100.0)

	var meshes: Array[MeshInstance3D] = []
	GlbAssetLoader.collect_meshes(terrain_wrapper, meshes)

	var detected_water_y: float = 0.45
	for mi: MeshInstance3D in meshes:
		if mi.mesh == null:
			continue
		var xf: Transform3D = GlbAssetLoader.get_relative_transform(mi, terrain_wrapper)
		var mname: String = String(mi.name).to_lower()
		if "water" in mname or "plane003" in mname:
			var wb: AABB = mi.mesh.get_aabb()
			detected_water_y = (xf * wb.position).y
			continue

		var faces: PackedVector3Array = mi.mesh.get_faces()
		var total_verts: int = faces.size()
		var cell_step: float = (HALF_EXTENT * 2.0) / float(GRID_RES - 1)
		for idx: int in range(0, total_verts, 3):
			var v0: Vector3 = xf * faces[idx]
			var v1: Vector3 = xf * faces[idx + 1]
			var v2: Vector3 = xf * faces[idx + 2]

			var min_gx: int = maxi(0, int(floorf((minf(v0.x, minf(v1.x, v2.x)) + HALF_EXTENT) / cell_step)))
			var max_gx: int = mini(GRID_RES - 1, int(ceilf((maxf(v0.x, maxf(v1.x, v2.x)) + HALF_EXTENT) / cell_step)))
			var min_gz: int = maxi(0, int(floorf((minf(v0.z, minf(v1.z, v2.z)) + HALF_EXTENT) / cell_step)))
			var max_gz: int = mini(GRID_RES - 1, int(ceilf((maxf(v0.z, maxf(v1.z, v2.z)) + HALF_EXTENT) / cell_step)))

			var denom: float = (v1.z - v2.z) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.z - v2.z)
			if absf(denom) < 0.00001:
				continue
			var inv_denom: float = 1.0 / denom

			for gz: int in range(min_gz, max_gz + 1):
				var pz: float = -HALF_EXTENT + float(gz) * cell_step
				for gx: int in range(min_gx, max_gx + 1):
					var px: float = -HALF_EXTENT + float(gx) * cell_step
					var w0: float = ((v1.z - v2.z) * (px - v2.x) + (v2.x - v1.x) * (pz - v2.z)) * inv_denom
					var w1: float = ((v2.z - v0.z) * (px - v2.x) + (v0.x - v2.x) * (pz - v2.z)) * inv_denom
					var w2: float = 1.0 - w0 - w1
					if w0 >= -0.06 and w1 >= -0.06 and w2 >= -0.06:
						var hy: float = w0 * v0.y + w1 * v1.y + w2 * v2.y
						var cell: int = gz * GRID_RES + gx
						if hy > _height_grid[cell]:
							_height_grid[cell] = hy

	water_level_y = detected_water_y

	for _pass: int in range(4):
		for gz: int in range(GRID_RES):
			for gx: int in range(GRID_RES):
				var c: int = gz * GRID_RES + gx
				if _height_grid[c] < -50.0:
					var sum_h: float = 0.0
					var cnt: int = 0
					for dz: int in range(-1, 2):
						for dx: int in range(-1, 2):
							var nx: int = gx + dx
							var nz: int = gz + dz
							if nx >= 0 and nx < GRID_RES and nz >= 0 and nz < GRID_RES:
								var nh: float = _height_grid[nz * GRID_RES + nx]
								if nh > -50.0:
									sum_h += nh
									cnt += 1
					if cnt > 0:
						_height_grid[c] = sum_h / float(cnt)

	for i: int in range(_height_grid.size()):
		if _height_grid[i] < -50.0:
			_height_grid[i] = water_level_y - 0.5

	var smoothed: PackedFloat32Array = _height_grid.duplicate()
	for gz: int in range(1, GRID_RES - 1):
		for gx: int in range(1, GRID_RES - 1):
			var c: int = gz * GRID_RES + gx
			var hc: float = _height_grid[c]
			var hl: float = _height_grid[c - 1]
			var hr: float = _height_grid[c + 1]
			var hu: float = _height_grid[c - GRID_RES]
			var hd: float = _height_grid[c + GRID_RES]
			if hc < minf(hl, hr) - 1.2:
				smoothed[c] = (hl + hr) * 0.5
			elif hc < minf(hu, hd) - 1.2:
				smoothed[c] = (hu + hd) * 0.5
	_height_grid = smoothed


func _attach_seamless_heightmap_collider() -> void:
	var cell_step: float = (HALF_EXTENT * 2.0) / float(GRID_RES - 1)
	var hshape: HeightMapShape3D = HeightMapShape3D.new()
	hshape.map_width = GRID_RES
	hshape.map_depth = GRID_RES

	var scaled_data: PackedFloat32Array = PackedFloat32Array()
	scaled_data.resize(_height_grid.size())
	for i: int in range(_height_grid.size()):
		scaled_data[i] = (_height_grid[i] + 0.04) / cell_step
	hshape.map_data = scaled_data

	var hcs: CollisionShape3D = CollisionShape3D.new()
	hcs.name = "SeamlessTerrainHeightmap"
	hcs.shape = hshape
	hcs.scale = Vector3.ONE * cell_step
	_static_body.add_child(hcs)


func _snap_dinajpur_pois_to_dry_land() -> void:
	for i: int in range(GameState.dinajpur_pois.size()):
		var p: Vector3 = GameState.dinajpur_pois[i]["pos"] as Vector3
		var snapped: Vector3 = find_dry_land_pos(p.x, p.z, 0.0)
		GameState.dinajpur_pois[i]["pos"] = snapped


## Places a .glb building on sloped/hilly terrain with a concrete foundation plinth so it never floats!
func _place_glb_building(
	res_path: String,
	world_xz: Vector2,
	target_metric: float,
	fit_mode: String,
	rot_y_deg: float,
	plinth_size: Vector2 = Vector2.ZERO,
	collider_mode: String = "trimesh",
	cull_dist: float = 165.0
) -> Vector3:
	var dry_pt: Vector3 = find_dry_land_pos(world_xz.x, world_xz.y, 0.0)
	var keepout_r: float = maxf(plinth_size.x, plinth_size.y) * 0.56
	if res_path.ends_with("clock_tower.glb"):
		keepout_r = 44.0
	elif res_path.ends_with("motel_building.glb"):
		keepout_r = 25.0
	elif res_path.ends_with("abandoned_store.glb"):
		keepout_r = 14.5
	elif keepout_r < 8.0:
		keepout_r = 10.5
	_building_keepouts.append(Vector3(dry_pt.x, dry_pt.z, keepout_r))

	var bnode: Node3D = _instantiate_fast_building(res_path, target_metric, fit_mode, collider_mode, cull_dist)
	if bnode == null:
		return dry_pt

	var r: float = maxf(plinth_size.x, plinth_size.y) * 0.45
	var min_h: float = dry_pt.y
	var max_h: float = dry_pt.y
	if r > 1.0:
		for c_off: Vector2 in [Vector2(-r, -r), Vector2(r, -r), Vector2(-r, r), Vector2(r, r)]:
			var ch: float = get_ground_height(dry_pt.x + c_off.x, dry_pt.z + c_off.y)
			min_h = minf(min_h, ch)
			max_h = maxf(max_h, ch)

	var base_y: float = dry_pt.y
	var is_clock_tower: bool = res_path.ends_with("clock_tower.glb")
	if not is_clock_tower and plinth_size.length_squared() > 1.0 and (base_y - min_h) > 0.22:
		var pad_h: float = clampf((base_y - min_h) + 0.45, 0.4, 3.8)
		_add_solid_box(
			Vector3(dry_pt.x, base_y - pad_h * 0.5 - 0.05, dry_pt.z),
			Vector3(plinth_size.x, pad_h, plinth_size.y),
			_get_mat("stone_plinth", Color(0.42, 0.40, 0.36), 0.92),
			rot_y_deg,
			false
		)

	# Clock Tower's stairs/walls start at local y = 0.18..0.34m, so seating at -0.34m puts every bottom stair step 100% flush with the grass!
	var y_seat: float = -0.34 if is_clock_tower else -0.05
	bnode.position = Vector3(dry_pt.x, base_y + y_seat, dry_pt.z)
	bnode.rotation_degrees.y = rot_y_deg
	add_child(bnode)
	if is_clock_tower:
		_build_clock_tower_street_terrace(bnode.position)
	return bnode.position


func _instantiate_fast_building(res_path: String, target_metric: float, fit_mode: String, collider_mode: String, cull_dist: float) -> Node3D:
	if PREBAKED_BUILDINGS.has(res_path):
		var spec: Dictionary = PREBAKED_BUILDINGS[res_path]
		var scn_path: String = String(spec["scn"])
		if not _building_scn_cache.has(scn_path) and ResourceLoader.exists(scn_path):
			_building_scn_cache[scn_path] = load(scn_path)
		var ps: PackedScene = _building_scn_cache.get(scn_path, null) as PackedScene
		if ps != null:
			var inst: Node3D = ps.instantiate() as Node3D
			if inst != null:
				var ref_val: float = float(spec["ref"])
				inst.scale = Vector3.ONE * (target_metric / ref_val)
				var cast_shad: bool = (GameState.current_quality == GameState.QualityPreset.ULTRA)
				var main_mi: MeshInstance3D = inst.get_node_or_null("MainMesh") as MeshInstance3D
				if main_mi != null:
					main_mi.visibility_range_end = cull_dist
					main_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if cast_shad else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				return inst

	return GlbAssetLoader.spawn_model(
		res_path,
		target_metric,
		fit_mode,
		true,
		GameState.current_quality == GameState.QualityPreset.ULTRA,
		"",
		collider_mode,
		cull_dist
	)


func _build_dinajpur_glb_compounds() -> void:
	# 1. কান্তজিউ মন্দির ও ক্লক টাওয়ার হট-ড্রপ (Center: Lightweight 92m Free Fire Clock Tower Compound + Kantajew Shrine!)
	var p_kantajew: Vector3 = GameState.get_poi_by_id("kantajew")["pos"] as Vector3
	_place_glb_building("res://assets/models/clock_tower.glb", Vector2(p_kantajew.x, p_kantajew.z), 92.0, "footprint", 0.0, Vector2(44.0, 34.0), "trimesh", 260.0)
	_build_kantajew_shrine_accent(find_dry_land_pos(p_kantajew.x - 54.0, p_kantajew.z + 42.0, 0.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_kantajew.x + 56.0, p_kantajew.z - 42.0), 10.5, "height", -35.0, Vector2(16.0, 16.0))

	# 2. দিনাজপুর রাজবাড়ী (NW: Grand Colorful Palace Row + Free Fire Houses)
	var p_rajbari: Vector3 = GameState.get_poi_by_id("rajbari")["pos"] as Vector3
	_place_glb_building("res://assets/models/colorful_houses.glb", Vector2(p_rajbari.x, p_rajbari.z), 40.0, "footprint", 20.0, Vector2(36.0, 14.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_rajbari.x - 24.0, p_rajbari.z + 22.0), 11.2, "height", 90.0, Vector2(18.0, 18.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_rajbari.x + 24.0, p_rajbari.z + 20.0), 11.2, "height", -90.0, Vector2(18.0, 18.0))

	# 3. রামসাগর দীঘি (SE: Free Fire Lakeside Houses)
	var p_ramsagar: Vector3 = GameState.get_poi_by_id("ramsagar")["pos"] as Vector3
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_ramsagar.x - 16.0, p_ramsagar.z - 12.0), 11.2, "height", 15.0, Vector2(18.0, 18.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_ramsagar.x + 18.0, p_ramsagar.z + 14.0), 11.2, "height", -140.0, Vector2(18.0, 18.0))
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_ramsagar.x + 2.0, p_ramsagar.z - 32.0), 22.0, "footprint", 0.0, Vector2(19.0, 19.0))

	# 4. হাজী দানেশ বিশ্ববিদ্যালয় - HSTU (West: Twin 2-Story Academic Motel Buildings + Hostel)
	var p_hstu: Vector3 = GameState.get_poi_by_id("hstu")["pos"] as Vector3
	_place_glb_building("res://assets/models/motel_building.glb", Vector2(p_hstu.x - 24.0, p_hstu.z - 22.0), 7.2, "height", 0.0, Vector2(32.0, 38.0))
	_place_glb_building("res://assets/models/motel_building.glb", Vector2(p_hstu.x + 32.0, p_hstu.z + 24.0), 7.2, "height", 90.0, Vector2(38.0, 32.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_hstu.x - 28.0, p_hstu.z + 30.0), 11.2, "height", 45.0, Vector2(18.0, 18.0))

	# 5. বড়পুকুরিয়া কয়লাখনি (NE: Abandoned Industrial Buildings + Free Fire House)
	var p_mine: Vector3 = GameState.get_poi_by_id("barapukuria")["pos"] as Vector3
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_mine.x - 15.0, p_mine.z - 10.0), 23.0, "footprint", 10.0, Vector2(20.0, 20.0))
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_mine.x + 18.0, p_mine.z + 14.0), 23.0, "footprint", -80.0, Vector2(20.0, 20.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_mine.x + 14.0, p_mine.z - 26.0), 11.2, "height", 180.0, Vector2(18.0, 18.0))

	# 6. স্বপ্নপুরী পার্ক (East: Colorful Houses + Free Fire Cabins)
	var p_swapna: Vector3 = GameState.get_poi_by_id("swapnapuri")["pos"] as Vector3
	_place_glb_building("res://assets/models/colorful_houses.glb", Vector2(p_swapna.x, p_swapna.z), 38.0, "footprint", -40.0, Vector2(34.0, 13.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_swapna.x - 24.0, p_swapna.z + 20.0), 11.2, "height", 60.0, Vector2(18.0, 18.0))

	# 7. গোড়-এ-শহীদ বড়মাঠ ও রেলস্টেশন (SW: Station Building + Houses)
	var p_boro: Vector3 = GameState.get_poi_by_id("boromath")["pos"] as Vector3
	_place_glb_building("res://assets/models/motel_building.glb", Vector2(p_boro.x + 22.0, p_boro.z), 8.6, "height", -90.0, Vector2(42.0, 36.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_boro.x - 22.0, p_boro.z + 22.0), 11.2, "height", 20.0, Vector2(18.0, 18.0))

	# 8. পুনর্ভবা ব্রিজ ও পোস্ট (Chokepoint Outpost)
	var p_bridge: Vector3 = GameState.get_poi_by_id("punarbhaba")["pos"] as Vector3
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_bridge.x - 6.0, p_bridge.z - 6.0), 11.2, "height", 0.0, Vector2(18.0, 18.0))
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_bridge.x + 20.0, p_bridge.z + 16.0), 22.0, "footprint", 130.0, Vector2(19.0, 19.0))

	# 9. দিনাজপুর লিচু বাগান (South Village & Orchard)
	var p_litchi: Vector3 = GameState.get_poi_by_id("litchibagan")["pos"] as Vector3
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_litchi.x - 18.0, p_litchi.z - 10.0), 11.2, "height", 35.0, Vector2(18.0, 18.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_litchi.x + 18.0, p_litchi.z + 12.0), 11.2, "height", -120.0, Vector2(18.0, 18.0))

	# Extra scattered rural Free Fire village houses on hills across the island!
	for v_xz: Vector2 in [
		Vector2(-48.0, -50.0), Vector2(52.0, -56.0),
		Vector2(-50.0, 56.0), Vector2(50.0, 48.0)
	]:
		_place_glb_building("res://assets/models/free_fire_house.glb", v_xz, 10.8, "height", v_xz.x * 2.5, Vector2(17.5, 17.5))


func _build_kantajew_shrine_accent(origin: Vector3) -> void:
	_building_keepouts.append(Vector3(origin.x, origin.z, 9.0))
	var terra_mat: StandardMaterial3D = _get_mat("terracotta", Color(0.74, 0.30, 0.18), 0.82)
	var trim_mat: StandardMaterial3D = _get_mat("terra_trim", Color(0.88, 0.56, 0.28), 0.75)
	_add_solid_box(origin + Vector3(0.0, 0.6, 0.0), Vector3(11.0, 1.2, 11.0), trim_mat)
	_add_solid_box(origin + Vector3(0.0, 2.8, 0.0), Vector3(7.6, 3.4, 7.6), terra_mat)
	_add_solid_box(origin + Vector3(0.0, 5.4, 0.0), Vector3(4.8, 2.2, 4.8), terra_mat)
	_add_solid_box(origin + Vector3(0.0, 7.3, 0.0), Vector3(2.2, 1.8, 2.2), trim_mat)


## Builds solid stone foundations + walkable wide stairs underneath Clock Tower's raised East/South street houses
## (whose bottom vertices in `clean_clock_tower.scn` sit at local y = 0.85..1.14m) so ZERO houses ever float!
func _build_clock_tower_street_terrace(ct_origin: Vector3) -> void:
	var stone_mat: StandardMaterial3D = _get_mat("ct_terrace_stone", Color(0.47, 0.46, 0.43), 0.90)
	var step_mat: StandardMaterial3D = _get_mat("ct_terrace_step", Color(0.54, 0.53, 0.49), 0.88)

	# 1. Sub-grade base slab under the entire main courtyard & stairs (local Y = -0.60..+0.34m) so no wall corner ever shows a gap
	_add_solid_box(
		ct_origin + Vector3(-11.5, -0.13, -1.0),
		Vector3(69.0, 0.94, 68.0),
		stone_mat,
		0.0,
		false
	)

	# 2. Raised East Street Terrace under the two right-hand houses (local X = +12.5..+46.2, Z = -26.4..+35.7, top at local Y = +1.15m)
	_add_solid_box(
		ct_origin + Vector3(29.3, 0.32, 4.6),
		Vector3(33.8, 1.66, 62.2),
		stone_mat,
		0.0,
		false
	)
	# South-Center House Foundation extension (local X = +0.5..+14.0, Z = +11.5..+35.6, top at local Y = +0.98m)
	_add_solid_box(
		ct_origin + Vector3(7.2, 0.24, 23.5),
		Vector3(13.6, 1.48, 24.2),
		stone_mat,
		0.0,
		false
	)

	# 3. Walkable wide gradual stone steps / ramps on South, East, and North edges of the East Street Terrace
	#    (each step rises only 0.14m — smaller than the player's 0.18m capsule hemisphere, so players walk right up effortlessly!)
	for step_i: int in range(6):
		var frac: float = float(step_i + 1) / 6.0
		var top_y: float = lerpf(0.36, 1.15, frac)
		var out_ext: float = float(6 - step_i) * 0.65
		# South approach stairs (facing player in screenshot!)
		_add_solid_box(
			ct_origin + Vector3(24.0, top_y * 0.5, 35.6 + out_ext * 0.5),
			Vector3(44.0, top_y, out_ext + 0.4),
			step_mat,
			0.0,
			false
		)
		# North approach stairs
		_add_solid_box(
			ct_origin + Vector3(29.3, top_y * 0.5, -26.4 - out_ext * 0.5),
			Vector3(33.6, top_y, out_ext + 0.4),
			step_mat,
			0.0,
			false
		)
		# West courtyard-side connecting steps (local X = +12.5 going down toward X = +8.5)
		_add_solid_box(
			ct_origin + Vector3(12.5 - out_ext * 0.5, top_y * 0.5, -6.0),
			Vector3(out_ext + 0.4, top_y, 38.0),
			step_mat,
			0.0,
			false
		)


## Queues one GPU-instanced low-poly structure/prop/tree + ultra-fast primitive collider in `_static_body`
func _queue_decor(
	prop_id: String,
	world_xz: Vector2,
	rot_y_deg: float = 0.0,
	scale_mult: float = 1.0,
	col_mode: String = "box",
	require_building_clearance: bool = true,
	fixed_y: float = -9999.0
) -> bool:
	if not _decor_mesh_cache.has(prop_id):
		return false

	var pos3: Vector3 = Vector3.ZERO
	if fixed_y > -9000.0:
		pos3 = Vector3(world_xz.x, fixed_y, world_xz.y)
	else:
		var gh: float = get_ground_height(world_xz.x, world_xz.y)
		if gh > water_level_y + 0.42:
			pos3 = Vector3(world_xz.x, gh - 0.05, world_xz.y)
		else:
			var dry: Vector3 = find_dry_land_pos(world_xz.x, world_xz.y, -0.05)
			pos3 = dry

	var bsz: Vector3 = (_decor_size_cache.get(prop_id, Vector3.ONE) as Vector3) * scale_mult
	if require_building_clearance:
		var pad: float = clampf(maxf(bsz.x, bsz.z) * 0.45, 1.2, 5.5)
		if not _is_clear_of_buildings(pos3.x, pos3.z, pad):
			return false

	var basis: Basis = Basis(Vector3.UP, deg_to_rad(rot_y_deg)).scaled(Vector3.ONE * scale_mult)
	var xf: Transform3D = Transform3D(basis, pos3)
	if not _decor_xforms.has(prop_id):
		var empty_list: Array[Transform3D] = []
		_decor_xforms[prop_id] = empty_list
	(_decor_xforms[prop_id] as Array[Transform3D]).append(xf)

	if col_mode == "box":
		var cs: CollisionShape3D = CollisionShape3D.new()
		var bs: BoxShape3D = BoxShape3D.new()
		bs.size = Vector3(maxf(0.25, bsz.x * 0.94), maxf(0.25, bsz.y * 0.96), maxf(0.25, bsz.z * 0.94))
		cs.shape = bs
		cs.position = pos3 + Vector3(0.0, bs.size.y * 0.5, 0.0)
		cs.rotation_degrees.y = rot_y_deg
		_static_body.add_child(cs)
	elif col_mode == "trunk":
		var tcs: CollisionShape3D = CollisionShape3D.new()
		var cyl: CylinderShape3D = CylinderShape3D.new()
		cyl.radius = clampf(scale_mult * 0.042, 0.28, 0.52)
		cyl.height = 3.8
		tcs.shape = cyl
		tcs.position = pos3 + Vector3(0.0, 1.9, 0.0)
		_static_body.add_child(tcs)
	elif col_mode == "cylinder":
		var ccs: CollisionShape3D = CollisionShape3D.new()
		var ccyl: CylinderShape3D = CylinderShape3D.new()
		ccyl.radius = maxf(0.4, maxf(bsz.x, bsz.z) * 0.47)
		ccyl.height = maxf(0.5, bsz.y * 0.96)
		ccs.shape = ccyl
		ccs.position = pos3 + Vector3(0.0, ccyl.height * 0.5, 0.0)
		_static_body.add_child(ccs)
	elif col_mode == "bridge":
		# Walkable bridge roadway deck at y = 1.70 * scale_mult + twin side guardrails so players walk right under the steel arches!
		var deck_y: float = 1.70 * scale_mult
		var dcs: CollisionShape3D = CollisionShape3D.new()
		var dbs: BoxShape3D = BoxShape3D.new()
		dbs.size = Vector3(bsz.x, 0.48, bsz.z * 0.84)
		dcs.shape = dbs
		dcs.position = pos3 + Vector3(0.0, deck_y - 0.20, 0.0)
		dcs.rotation_degrees.y = rot_y_deg
		_static_body.add_child(dcs)

		var yaw_rad: float = deg_to_rad(rot_y_deg)
		var side_dir: Vector3 = Vector3(-sin(yaw_rad), 0.0, cos(yaw_rad))
		for side_sign: float in [-1.0, 1.0]:
			var rcs: CollisionShape3D = CollisionShape3D.new()
			var rbs: BoxShape3D = BoxShape3D.new()
			rbs.size = Vector3(bsz.x, 1.05, 0.36)
			rcs.shape = rbs
			rcs.position = pos3 + side_dir * (side_sign * bsz.z * 0.44) + Vector3(0.0, deck_y + 0.50, 0.0)
			rcs.rotation_degrees.y = rot_y_deg
			_static_body.add_child(rcs)

	return true


## Enriches all 9 Dinajpur POIs, river crossings, rail yard, coal mine, and rural villages!
func _decorate_dinajpur_landmarks_and_villages() -> void:
	# 1. কান্তজিউ মন্দির ও ক্লক টাওয়ার (`kantajew`) — Perimeter Outpost, Watchtower & Tactical Squat Half-Walls
	var pk: Vector3 = GameState.get_poi_by_id("kantajew")["pos"] as Vector3
	_queue_decor("watchtower",     Vector2(pk.x - 52.0, pk.z - 46.0), 35.0)
	_queue_decor("military_truck", Vector2(pk.x - 46.0, pk.z - 34.0), 25.0)
	_queue_decor("suv_vehicle",    Vector2(pk.x + 48.0, pk.z + 38.0), -55.0)
	_queue_decor("gate",           Vector2(pk.x - 42.0, pk.z + 39.0), 40.0, 1.0, "none", false)
	_queue_decor("booth",          Vector2(pk.x - 38.0, pk.z + 38.0), 40.0, 1.0, "box", false)
	for hw: Array in [
		[Vector2(pk.x - 46.0, pk.z + 10.0), 90.0, "halfwall"],
		[Vector2(pk.x + 48.0, pk.z + 12.0), 85.0, "sandbag"],
		[Vector2(pk.x + 12.0, pk.z + 56.0), 0.0,  "halfwall"],
		[Vector2(pk.x - 16.0, pk.z + 56.0), 12.0, "sandbag"],
		[Vector2(pk.x + 36.0, pk.z - 54.0), -20.0,"roadblock"],
		[Vector2(pk.x - 32.0, pk.z - 54.0), 18.0, "sandbag"]
	]:
		_queue_decor(String(hw[2]), hw[0] as Vector2, float(hw[1]))
	for lp: Vector2 in [
		Vector2(pk.x - 48.0, pk.z - 12.0), Vector2(pk.x - 48.0, pk.z + 18.0),
		Vector2(pk.x + 50.0, pk.z - 12.0), Vector2(pk.x + 50.0, pk.z + 20.0)
	]:
		_queue_decor("streetlamp", lp, 0.0, 1.0, "none")

	# 2. দিনাজপুর রাজবাড়ী (`rajbari`) — Royal Gate, Courtyard Well, Fences, Lamps & Cover
	var pr: Vector3 = GameState.get_poi_by_id("rajbari")["pos"] as Vector3
	_queue_decor("gate",        Vector2(pr.x, pr.z + 34.0), 0.0, 1.15, "none")
	_queue_decor("booth",       Vector2(pr.x + 4.2, pr.z + 34.0), 0.0)
	_queue_decor("well1",       Vector2(pr.x, pr.z + 16.0), 15.0)
	_queue_decor("suv_vehicle", Vector2(pr.x + 16.0, pr.z + 34.0), -25.0)
	_queue_decor("house1",      Vector2(pr.x - 34.0, pr.z - 14.0), 70.0)
	_queue_decor("woodfence",   Vector2(pr.x - 10.0, pr.z + 34.0), 90.0)
	_queue_decor("woodfence",   Vector2(pr.x + 10.0, pr.z + 34.0), 90.0)
	_queue_decor("halfwall",    Vector2(pr.x - 12.0, pr.z + 14.0), 15.0)
	_queue_decor("sandbag",     Vector2(pr.x + 12.0, pr.z + 14.0), -15.0)
	_queue_decor("streetlamp",  Vector2(pr.x - 7.0, pr.z + 24.0), 90.0, 1.0, "none")
	_queue_decor("streetlamp",  Vector2(pr.x + 7.0, pr.z + 24.0), -90.0, 1.0, "none")

	# 3. রামসাগর দীঘি (`ramsagar`) + Steel-Arch River Crossing Bridge + Moored Boats!
	var ps: Vector3 = GameState.get_poi_by_id("ramsagar")["pos"] as Vector3
	var north_bank_y: float = get_ground_height(48.0, 50.0)
	var south_bank_y: float = get_ground_height(48.0, 82.0)
	var bridge_base_y: float = maxf(water_level_y + 0.75, (north_bank_y + south_bank_y) * 0.5) - 1.58
	_queue_decor("bridge_span", Vector2(48.0, 66.0), 90.0, 1.0, "bridge", false, bridge_base_y)
	_building_keepouts.append(Vector3(48.0, 66.0, 17.0))
	_queue_decor("booth",       Vector2(43.5, 48.5), 0.0)
	_queue_decor("roadblock",   Vector2(51.5, 49.0), -15.0)
	_queue_decor("sandbag",     Vector2(44.0, 83.5), 10.0)

	# Moored boats floating directly in Ramsagar Dighi & river water channels!
	for boat_spec: Array in [
		[Vector2(62.0, 66.0),  28.0],
		[Vector2(92.0, 68.0), -42.0],
		[Vector2(98.0, 86.0), 115.0],
		[Vector2(-34.0, 102.0), 15.0]
	]:
		var bxz: Vector2 = boat_spec[0] as Vector2
		if get_ground_height(bxz.x, bxz.y) <= water_level_y + 0.15:
			_queue_decor("boat", bxz, float(boat_spec[1]), 1.0, "box", false, water_level_y - 0.14)

	_queue_decor("house1",    Vector2(ps.x + 28.0, ps.z - 8.0), -95.0)
	_queue_decor("well1",     Vector2(ps.x + 4.0, ps.z + 4.0), 0.0)
	_queue_decor("woodfence", Vector2(ps.x - 6.0, ps.z + 18.0), 40.0)
	_queue_decor("woodbox",   Vector2(ps.x + 6.0, ps.z - 14.0), 22.0)
	_queue_decor("halfwall",  Vector2(ps.x - 24.0, ps.z + 12.0), 65.0)

	# 4. হাজী দানেশ বিশ্ববিদ্যালয় - HSTU (`hstu`) — Campus Archway Gate, Boulevard Lamps & Cover
	var ph: Vector3 = GameState.get_poi_by_id("hstu")["pos"] as Vector3
	_queue_decor("gate",        Vector2(ph.x + 6.0, ph.z - 34.0), 0.0, 1.2, "none")
	_queue_decor("booth",       Vector2(ph.x + 10.5, ph.z - 34.0), 0.0)
	_queue_decor("barrack",     Vector2(ph.x + 26.0, ph.z - 18.0), -90.0)
	_queue_decor("suv_vehicle", Vector2(ph.x + 12.0, ph.z - 12.0), 18.0)
	_queue_decor("halfwall",    Vector2(ph.x + 2.0, ph.z + 4.0), 0.0)
	_queue_decor("sandbag",     Vector2(ph.x - 6.0, ph.z + 14.0), 90.0)
	_queue_decor("roadblock",   Vector2(ph.x + 14.0, ph.z + 36.0), -10.0)
	for h_lp: Vector2 in [
		Vector2(ph.x + 2.0, ph.z - 22.0), Vector2(ph.x + 2.0, ph.z - 6.0),
		Vector2(ph.x + 2.0, ph.z + 12.0), Vector2(ph.x + 2.0, ph.z + 28.0)
	]:
		_queue_decor("streetlamp", h_lp, 0.0, 1.0, "none")

	# 5. বড়পুকুরিয়া কয়লাখনি (`barapukuria`) — Towering Industrial Crane, Storage Tanks, Cargo Yard & Dump Trucks!
	var pm: Vector3 = GameState.get_poi_by_id("barapukuria")["pos"] as Vector3
	_queue_decor("crane",           Vector2(pm.x + 2.0, pm.z + 30.0), -35.0, 1.0, "box", false)
	_queue_decor("bigtank",         Vector2(pm.x - 36.0, pm.z + 18.0), 0.0, 1.0, "cylinder", false)
	_queue_decor("silotank",        Vector2(pm.x - 36.0, pm.z - 6.0), 0.0, 1.0, "cylinder", false)
	_queue_decor("silotank",        Vector2(pm.x - 30.0, pm.z - 12.0), 0.0, 1.0, "cylinder", false)
	_queue_decor("generator",       Vector2(pm.x - 2.0, pm.z + 8.0), 45.0)
	_queue_decor("container_long",  Vector2(pm.x + 36.0, pm.z - 8.0), 12.0)
	_queue_decor("container_long",  Vector2(pm.x + 38.0, pm.z + 4.0), -78.0)
	_queue_decor("container_short", Vector2(pm.x - 16.0, pm.z + 32.0), 25.0)
	_queue_decor("work_truck",      Vector2(pm.x + 32.0, pm.z - 22.0), -40.0)
	_queue_decor("work_truck",      Vector2(pm.x - 28.0, pm.z - 28.0), 65.0)
	_queue_decor("watchtower",      Vector2(pm.x + 36.0, pm.z + 28.0), -135.0)
	_queue_decor("halfwall",        Vector2(pm.x + 4.0, pm.z - 10.0), 0.0)
	_queue_decor("sandbag",         Vector2(pm.x - 4.0, pm.z + 20.0), 20.0)
	_queue_decor("woodbox",         Vector2(pm.x + 8.0, pm.z + 18.0), 10.0)
	for dw_pt: Vector2 in [
		Vector2(pm.x - 44.0, pm.z - 22.0), Vector2(pm.x - 42.0, pm.z + 34.0),
		Vector2(pm.x + 44.0, pm.z - 28.0), Vector2(pm.x + 18.0, pm.z + 40.0)
	]:
		_queue_decor("deadwood_tree", dw_pt, dw_pt.x * 3.0, 7.6, "trunk")

	# 6. স্বপ্নপুরী পার্ক (`swapnapuri`) — Park Gate, Resort Cottages, Garden Fences & Lamps
	var psw: Vector3 = GameState.get_poi_by_id("swapnapuri")["pos"] as Vector3
	_queue_decor("gate",       Vector2(psw.x - 22.0, psw.z - 18.0), 45.0, 1.15, "none")
	_queue_decor("booth",      Vector2(psw.x - 18.5, psw.z - 20.5), 45.0)
	_queue_decor("house1",     Vector2(psw.x + 22.0, psw.z + 22.0), -130.0)
	_queue_decor("house1",     Vector2(psw.x + 24.0, psw.z - 18.0), -60.0)
	_queue_decor("well1",      Vector2(psw.x - 6.0, psw.z + 28.0), 0.0)
	_queue_decor("woodfence",  Vector2(psw.x - 14.0, psw.z - 10.0), 45.0)
	_queue_decor("woodfence",  Vector2(psw.x + 12.0, psw.z + 28.0), -25.0)
	_queue_decor("halfwall",   Vector2(psw.x - 8.0, psw.z - 24.0), 30.0)
	_queue_decor("streetlamp", Vector2(psw.x - 12.0, psw.z - 4.0), 0.0, 1.0, "none")
	_queue_decor("streetlamp", Vector2(psw.x + 12.0, psw.z + 12.0), 0.0, 1.0, "none")

	# 7. গোড়-এ-শহীদ বড়মাঠ ও রেলস্টেশন (`boromath`) — Dinajpur Railway Tracks, Locomotive, Freight Yard & Eidgah Cover!
	var pb: Vector3 = GameState.get_poi_by_id("boromath")["pos"] as Vector3
	for r_off: float in [-14.2, 0.0, 14.2]:
		_queue_decor("train_rails", Vector2(pb.x + r_off - 12.0, pb.z - 26.0), 0.0, 1.0, "none", false)
	_queue_decor("train_engine",    Vector2(pb.x - 10.0, pb.z - 26.0), 0.0, 1.0, "box", false)
	_queue_decor("container_long",  Vector2(pb.x - 26.0, pb.z - 32.0), 0.0)
	_queue_decor("container_short", Vector2(pb.x + 4.0, pb.z - 32.0), 0.0)
	_queue_decor("booth",           Vector2(pb.x - 4.0, pb.z - 19.0), 0.0)
	_queue_decor("work_truck",      Vector2(pb.x - 32.0, pb.z - 16.0), 25.0)
	# Open Eidgah Maidan tactical half-wall & sandbag lines (ideal for final-zone Half-Wall Stealth Squat!)
	for bm_cov: Array in [
		[Vector2(pb.x - 12.0, pb.z - 4.0),  0.0,  "halfwall"],
		[Vector2(pb.x - 26.0, pb.z - 10.0), 35.0, "sandbag"],
		[Vector2(pb.x - 34.0, pb.z + 4.0),  90.0, "halfwall"],
		[Vector2(pb.x - 8.0,  pb.z + 14.0), -25.0,"sandbag"],
		[Vector2(pb.x - 18.0, pb.z - 22.0), 10.0, "roadblock"]
	]:
		_queue_decor(String(bm_cov[2]), bm_cov[0] as Vector2, float(bm_cov[1]))
	for bm_lp: Vector2 in [
		Vector2(pb.x - 2.0, pb.z - 14.0), Vector2(pb.x - 2.0, pb.z + 8.0), Vector2(pb.x - 2.0, pb.z + 26.0)
	]:
		_queue_decor("streetlamp", bm_lp, 90.0, 1.0, "none")

	# 8. পুনর্ভবা ব্রিজ ও পোস্ট (`punarbhaba`) — Fortified Military Bridge Checkpoint & Watchtower
	var pp: Vector3 = GameState.get_poi_by_id("punarbhaba")["pos"] as Vector3
	_queue_decor("watchtower",     Vector2(pp.x - 22.0, pp.z + 16.0), 45.0)
	_queue_decor("barrack",        Vector2(pp.x + 18.0, pp.z - 16.0), -30.0)
	_queue_decor("military_truck", Vector2(pp.x - 20.0, pp.z - 18.0), 50.0)
	_queue_decor("booth",          Vector2(pp.x + 4.0, pp.z - 20.0), 0.0)
	_queue_decor("roadblock",      Vector2(pp.x + 8.0, pp.z - 21.0), 12.0)
	_queue_decor("roadblock",      Vector2(pp.x + 1.0, pp.z + 20.0), -15.0)
	_queue_decor("sandbag",        Vector2(pp.x - 14.0, pp.z + 6.0), 80.0)
	_queue_decor("halfwall",       Vector2(pp.x + 6.0, pp.z + 8.0), -20.0)

	# 9. দিনাজপুর লিচু বাগান (`litchibagan`) — Bengali Orchard Village Cottages, Packing Barn, Well & Crates!
	var pl: Vector3 = GameState.get_poi_by_id("litchibagan")["pos"] as Vector3
	_queue_decor("barn1",      Vector2(pl.x + 2.0, pl.z - 24.0), 10.0)
	_queue_decor("house1",     Vector2(pl.x - 28.0, pl.z + 16.0), 55.0)
	_queue_decor("house1",     Vector2(pl.x + 28.0, pl.z - 12.0), -110.0)
	_queue_decor("well1",      Vector2(pl.x + 2.0, pl.z + 2.0), 0.0)
	_queue_decor("work_truck", Vector2(pl.x + 12.0, pl.z - 22.0), -15.0)
	_queue_decor("woodbox",    Vector2(pl.x - 4.0, pl.z - 18.0), 18.0)
	_queue_decor("woodbox",    Vector2(pl.x - 2.5, pl.z - 17.5), -25.0)
	for lf: Array in [
		[Vector2(pl.x - 12.0, pl.z + 24.0), 0.0],
		[Vector2(pl.x - 8.5,  pl.z + 24.0), 4.0],
		[Vector2(pl.x + 10.0, pl.z + 26.0), -8.0],
		[Vector2(pl.x - 28.0, pl.z - 2.0),  85.0]
	]:
		_queue_decor("woodfence", lf[0] as Vector2, float(lf[1]))

	# 10. Scenic Rural Hamlets & Tactical Roadside Cover Between POIs (Zero Empty Dead-Zones!)
	for hamlet: Array in [
		[Vector2(-42.0, -92.0),  25.0],
		[Vector2(38.0,  -98.0), -40.0],
		[Vector2(-124.0, -34.0), 75.0],
		[Vector2(128.0, -38.0), -110.0],
		[Vector2(-42.0,  26.0),  15.0],
		[Vector2(36.0,   18.0), -65.0]
	]:
		var hpos: Vector2 = hamlet[0] as Vector2
		var hrot: float = float(hamlet[1])
		if _queue_decor("house1", hpos, hrot):
			_queue_decor("woodfence", hpos + Vector2(4.2, 2.5), hrot + 90.0)
			_queue_decor("sandbag",   hpos + Vector2(-4.5, -2.5), hrot)
			_queue_decor("woodbox",   hpos + Vector2(2.8, -3.2), hrot + 20.0)


## Scatters GPU-instanced Dinajpur Litchi Orchards (`tree-v1.glb`), Coconut Palm Groves, and Hillside Boulders!
func _scatter_trees_palms_and_boulders() -> void:
	var rng: RandomNumberGenerator = RandomNumberGenerator.new()
	rng.seed = 20260889

	var pl: Vector3 = GameState.get_poi_by_id("litchibagan")["pos"] as Vector3
	var ps: Vector3 = GameState.get_poi_by_id("ramsagar")["pos"] as Vector3
	var ph: Vector3 = GameState.get_poi_by_id("hstu")["pos"] as Vector3
	var pr: Vector3 = GameState.get_poi_by_id("rajbari")["pos"] as Vector3
	var psw: Vector3 = GameState.get_poi_by_id("swapnapuri")["pos"] as Vector3

	# A. Structured Dinajpur Litchi Bagan Orchard Rows + Campus/Palace Shady Avenues (Primary collidable trees)
	for ox: float in [-34.0, -22.0, -10.0, 2.0, 14.0, 26.0, 36.0]:
		for oz: float in [-34.0, -18.0, -4.0, 12.0, 26.0, 38.0]:
			if absf(ox) < 8.0 and absf(oz) < 8.0:
				continue
			var jx: float = pl.x + ox + rng.randf_range(-2.2, 2.2)
			var jz: float = pl.z + oz + rng.randf_range(-2.2, 2.2)
			if get_ground_height(jx, jz) > water_level_y + 0.55:
				_queue_decor("litchi_tree", Vector2(jx, jz), rng.randf_range(0.0, 360.0), rng.randf_range(6.4, 8.8), "trunk")

	for ave_pt: Vector2 in [
		Vector2(ph.x - 8.0, ph.z - 16.0), Vector2(ph.x - 8.0, ph.z + 2.0), Vector2(ph.x - 8.0, ph.z + 20.0),
		Vector2(ph.x + 16.0, ph.z - 26.0), Vector2(ph.x + 16.0, ph.z + 8.0),
		Vector2(pr.x - 20.0, pr.z - 18.0), Vector2(pr.x + 20.0, pr.z - 18.0),
		Vector2(pr.x - 18.0, pr.z + 38.0), Vector2(pr.x + 18.0, pr.z + 38.0),
		Vector2(psw.x - 18.0, psw.z - 4.0), Vector2(psw.x + 18.0, psw.z + 6.0),
		Vector2(ps.x - 26.0, ps.z - 22.0), Vector2(ps.x + 26.0, ps.z + 24.0)
	]:
		_queue_decor("litchi_tree", ave_pt, rng.randf_range(0.0, 360.0), rng.randf_range(7.0, 9.6), "trunk")

	# Primary collidable Coconut Palms along Ramsagar Dighi shoreline, riverbanks & Swapnapuri
	for palm_pt: Vector2 in [
		Vector2(ps.x - 26.0, ps.z - 6.0), Vector2(ps.x - 18.0, ps.z + 22.0),
		Vector2(ps.x + 8.0,  ps.z + 26.0), Vector2(ps.x + 28.0, ps.z + 4.0),
		Vector2(58.0, 50.0), Vector2(36.0, 52.0), Vector2(62.0, 82.0), Vector2(34.0, 84.0),
		Vector2(86.0, 54.0), Vector2(106.0, 62.0), Vector2(112.0, 94.0),
		Vector2(psw.x + 14.0, psw.z - 24.0), Vector2(psw.x - 28.0, psw.z + 6.0),
		Vector2(-22.0, 74.0), Vector2(-46.0, 82.0), Vector2(-64.0, 108.0)
	]:
		if get_ground_height(palm_pt.x, palm_pt.y) > water_level_y + 0.35:
			_queue_decor("coconut_palm", palm_pt, rng.randf_range(0.0, 360.0), rng.randf_range(8.5, 11.8), "trunk")

	# Legacy single palms (now batched into 1 MultiMeshInstance3D!)
	for _i: int in range(24):
		var lx: float = rng.randf_range(-148.0, 148.0)
		var lz: float = rng.randf_range(-148.0, 148.0)
		if get_ground_height(lx, lz) <= water_level_y + 0.50:
			continue
		_queue_decor("legacy_palm", Vector2(lx, lz), rng.randf_range(0.0, 360.0), rng.randf_range(8.8, 12.0), "trunk")

	# Record primary collidable counts before adding secondary visual-only woodland/coastal filler trees
	# (so SMOOTH mode on 2GB RAM phones can trim secondary visual-only trees with ZERO invisible colliders!)
	for fkey: String in ["litchi_tree", "coconut_palm", "legacy_palm"]:
		var flist: Array = _decor_xforms.get(fkey, [])
		_foliage_primary_counts[fkey] = flist.size()

	# B. Secondary Woodland Broadleaf Trees & Coastal Coconut Palms across hills (no physics overhead!)
	for _i: int in range(44):
		var tx: float = rng.randf_range(-154.0, 154.0)
		var tz: float = rng.randf_range(-154.0, 154.0)
		var th: float = get_ground_height(tx, tz)
		if th <= water_level_y + 0.55:
			continue
		if th < water_level_y + 2.6:
			_queue_decor("coconut_palm", Vector2(tx, tz), rng.randf_range(0.0, 360.0), rng.randf_range(8.2, 11.4), "none")
		else:
			_queue_decor("litchi_tree", Vector2(tx, tz), rng.randf_range(0.0, 360.0), rng.randf_range(6.8, 9.8), "none")

	# C. Natural Hillside Boulders & Tactical Squat Cover Rocks across open slopes
	for _b: int in range(38):
		var rx: float = rng.randf_range(-148.0, 148.0)
		var rz: float = rng.randf_range(-148.0, 148.0)
		var rh: float = get_ground_height(rx, rz)
		if rh <= water_level_y + 0.85:
			continue
		var r_id: String = "boulder1" if (_b % 2 == 0) else "boulder2"
		_queue_decor(r_id, Vector2(rx, rz), rng.randf_range(0.0, 360.0), rng.randf_range(0.85, 1.35), "box")


## Commits every queued prop/tree array into 1 hardware-instanced MultiMeshInstance3D per mesh type!
func _commit_all_decor_multimeshes() -> void:
	var holder: Node3D = Node3D.new()
	holder.name = "InstancedDinajpurDecor"
	add_child(holder)

	for prop_id: String in _decor_xforms.keys():
		var xforms: Array[Transform3D] = _decor_xforms[prop_id] as Array[Transform3D]
		if xforms.is_empty() or not _decor_mesh_cache.has(prop_id):
			continue

		var mm: MultiMesh = MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = _decor_mesh_cache[prop_id] as Mesh
		mm.instance_count = xforms.size()
		for i: int in range(xforms.size()):
			mm.set_instance_transform(i, xforms[i])

		var mmi: MultiMeshInstance3D = MultiMeshInstance3D.new()
		mmi.name = "MM_" + prop_id
		mmi.multimesh = mm
		mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mmi.visibility_range_end = _get_prop_cull_distance(prop_id, GameState.current_quality)
		holder.add_child(mmi)
		_decor_mmi_nodes[prop_id] = mmi


func _get_prop_cull_distance(prop_id: String, preset: int) -> float:
	var base_d: float = 145.0
	if prop_id in ["crane", "bigtank", "watchtower", "bridge_span", "train_engine"]:
		base_d = 210.0
	elif prop_id in ["litchi_tree", "deadwood_tree", "coconut_palm", "legacy_palm", "house1", "barn1", "barrack"]:
		base_d = 165.0
	elif prop_id in ["sandbag", "halfwall", "roadblock", "woodfence", "woodbox", "well1", "streetlamp", "boulder1", "boulder2"]:
		base_d = 120.0

	if preset == GameState.QualityPreset.SMOOTH:
		return base_d * 0.74
	elif preset == GameState.QualityPreset.ULTRA:
		return base_d * 1.22
	return base_d


func _build_poi_sky_markers() -> void:
	for poi: Dictionary in GameState.dinajpur_pois:
		var pos: Vector3 = poi["pos"] as Vector3
		var lbl: Label3D = Label3D.new()
		lbl.text = "%s\n(%s)" % [String(poi["name"]), String(poi["en_name"])]
		if GameState.ui_font != null:
			lbl.font = GameState.ui_font
		lbl.font_size = 42
		lbl.outline_size = 12
		lbl.modulate = (poi["color"] as Color).lightened(0.35)
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.visibility_range_end = 185.0
		lbl.position = pos + Vector3(0.0, 22.0, 0.0)
		add_child(lbl)


func _spawn_map_loot() -> void:
	var rng: RandomNumberGenerator = RandomNumberGenerator.new()
	if NetworkManager.is_online_mode:
		rng.seed = NetworkManager.match_seed
	else:
		rng.randomize()

	var next_cid: int = 0
	for poi: Dictionary in GameState.dinajpur_pois:
		var base: Vector3 = poi["pos"] as Vector3
		var count: int = 6 if String(poi["tier"]) == "HIGH LOOT" else 4
		for i: int in range(count):
			var angle: float = (TAU / float(count)) * float(i) + rng.randf_range(-0.25, 0.25)
			var dist: float = rng.randf_range(9.5, 19.5)
			var lpos: Vector3 = find_dry_land_pos(base.x + cos(angle) * dist, base.z + sin(angle) * dist, 0.05)
			var crate: LootCrate = LootCrate.new()
			crate.crate_id = next_cid
			var ltype: int = (next_cid + rng.randi_range(0, 1)) % 6 if i < 4 else rng.randi_range(0, 5)
			next_cid += 1
			crate.loot_type = ltype
			crate.position = lpos
			loot_container.add_child(crate)


func remove_loot_crate_by_id(cid: int) -> void:
	if loot_container == null:
		return
	for c: Node in loot_container.get_children():
		if c is LootCrate and (c as LootCrate).crate_id == cid:
			(c as LootCrate).consume_crate()
			return


func _get_mat(key: String, color: Color, roughness: float = 0.85) -> StandardMaterial3D:
	if _mat_cache.has(key):
		return _mat_cache[key] as StandardMaterial3D
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = roughness
	_mat_cache[key] = mat
	return mat


func _add_solid_box(pos: Vector3, size: Vector3, mat: StandardMaterial3D, rot_y_deg: float = 0.0, cast_shad: bool = true) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	var bm: BoxMesh = BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees.y = rot_y_deg
	mi.visibility_range_end = 165.0
	if not cast_shad:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)

	var cs: CollisionShape3D = CollisionShape3D.new()
	var bs: BoxShape3D = BoxShape3D.new()
	bs.size = size
	cs.shape = bs
	cs.position = pos
	cs.rotation_degrees.y = rot_y_deg
	_static_body.add_child(cs)
	return mi


func _on_quality_changed(preset: int) -> void:
	var ultra_shad: bool = (preset == GameState.QualityPreset.ULTRA)
	for prop_id: String in _decor_mmi_nodes.keys():
		var mmi: MultiMeshInstance3D = _decor_mmi_nodes[prop_id] as MultiMeshInstance3D
		if not is_instance_valid(mmi) or mmi.multimesh == null:
			continue
		mmi.visibility_range_end = _get_prop_cull_distance(prop_id, preset)
		if prop_id in ["crane", "bigtank", "watchtower", "bridge_span", "train_engine", "house1", "barn1"]:
			mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if ultra_shad else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if _foliage_primary_counts.has(prop_id):
			var total_cnt: int = mmi.multimesh.instance_count
			var prim_cnt: int = int(_foliage_primary_counts[prop_id])
			mmi.multimesh.visible_instance_count = prim_cnt if preset == GameState.QualityPreset.SMOOTH else total_cnt


## Adds a crisp close-up procedural micro-grass detail texture onto the 820m Erangel terrain!
func _enhance_terrain_grass_detail(terrain_wrapper: Node3D) -> void:
	var noise: FastNoiseLite = FastNoiseLite.new()
	noise.seed = 889
	noise.frequency = 0.085
	noise.fractal_octaves = 3

	var img: Image = Image.create(128, 128, true, Image.FORMAT_RGBA8)
	for y: int in range(128):
		for x: int in range(128):
			var n: float = noise.get_noise_2d(float(x), float(y)) * 0.5 + 0.5
			var g_shade: float = lerpf(0.76, 1.18, n)
			img.set_pixel(x, y, Color(g_shade * 0.92, g_shade * 1.04, g_shade * 0.86, 1.0))
	img.generate_mipmaps()
	var detail_tex: ImageTexture = ImageTexture.create_from_image(img)

	var meshes: Array[MeshInstance3D] = []
	GlbAssetLoader.collect_meshes(terrain_wrapper, meshes)
	for mi: MeshInstance3D in meshes:
		if mi.mesh == null or "water" in String(mi.name).to_lower() or "plane003" in String(mi.name).to_lower():
			continue
		for s_idx: int in range(mi.mesh.get_surface_count()):
			var mat: Material = mi.get_active_material(s_idx)
			if mat is BaseMaterial3D:
				var bm: StandardMaterial3D = (mat as BaseMaterial3D).duplicate() as StandardMaterial3D
				bm.detail_enabled = true
				bm.detail_blend_mode = BaseMaterial3D.BLEND_MODE_MUL
				bm.detail_albedo = detail_tex
				bm.uv1_scale = Vector3(1.0, 1.0, 1.0)
				bm.detail_uv_layer = BaseMaterial3D.DETAIL_UV_1
				mi.set_surface_override_material(s_idx, bm)
