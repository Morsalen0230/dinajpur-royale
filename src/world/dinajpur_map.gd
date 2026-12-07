class_name DinajpurMap
extends Node3D
## Authentic 3D Battle Royale Dinajpur Map built from real .glb 3D assets:
## - Sculpted 3D hilly island terrain & water (`erangel_terrain.glb` — 4 draw calls!)
## - Real Free Fire Clock Tower (`clock_tower.glb`)
## - Real Free Fire Houses (`free_fire_house.glb`) across Dinajpur POIs
## - HSTU / Station 2-story buildings (`motel_building.glb`)
## - Barapukuria industrial buildings (`abandoned_store.glb`)
## - Rajbari / Swapnapuri compounds (`colorful_houses.glb`)
## - Realistic 3D Palm Trees (`single_palm.glb`) + Kantajew & Eidgah landmarks!

const GRID_RES: int = 181
const HALF_EXTENT: float = 190.0
const CLEAN_TERRAIN_PATH: String = "res://assets/models/clean_terrain.scn"
const TERRAIN_HEIGHTS_PATH: String = "res://assets/models/terrain_heights.bin"
const CLEAN_PALM_PATH: String = "res://assets/models/clean_palm.scn"
const PREBAKED_BUILDINGS: Dictionary = {
	"res://assets/models/clock_tower.glb":     { "scn": "res://assets/models/clean_clock_tower.scn", "ref": 46.0 },
	"res://assets/models/free_fire_house.glb": { "scn": "res://assets/models/clean_ff_house.scn",    "ref": 6.8 },
	"res://assets/models/motel_building.glb":  { "scn": "res://assets/models/clean_motel.scn",       "ref": 24.0 },
	"res://assets/models/abandoned_store.glb": { "scn": "res://assets/models/clean_store.scn",       "ref": 17.0 },
	"res://assets/models/colorful_houses.glb": { "scn": "res://assets/models/clean_colorful.scn",    "ref": 28.0 }
}

static var _building_scn_cache: Dictionary = {}

var loot_container: Node3D
var water_level_y: float = 0.45

var _static_body: StaticBody3D
var _height_grid: PackedFloat32Array = PackedFloat32Array()
var _mat_cache: Dictionary = {}
var _palm_nodes: Array[Node3D] = []


func _ready() -> void:
	_static_body = StaticBody3D.new()
	_static_body.name = "MapExtraColliders"
	_static_body.collision_layer = 1
	_static_body.collision_mask = 0
	add_child(_static_body)

	loot_container = Node3D.new()
	loot_container.name = "LootCrates"
	add_child(loot_container)

	_build_erangel_hilly_terrain()
	_snap_dinajpur_pois_to_dry_land()
	_build_dinajpur_glb_compounds()
	_scatter_palm_trees()
	_build_poi_sky_markers()
	_spawn_map_loot()

	GameState.quality_changed.connect(_on_quality_changed)
	_on_quality_changed(GameState.current_quality)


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
		# Exact 2D barycentric triangle rasterization into our 120x120 height grid!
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

	# Fill any sparse empty cells from neighbors so height queries are 100% continuous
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

	# Bridge any 1-cell seam cracks between submeshes so terrain collider is 100% smooth & gap-free!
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
	var bnode: Node3D = _instantiate_fast_building(res_path, target_metric, fit_mode, collider_mode, cull_dist)
	if bnode == null:
		return dry_pt

	# Check terrain slope under footprint and build stone foundation pad if sloped
	var r: float = maxf(plinth_size.x, plinth_size.y) * 0.45
	var min_h: float = dry_pt.y
	var max_h: float = dry_pt.y
	if r > 1.0:
		for c_off: Vector2 in [Vector2(-r, -r), Vector2(r, -r), Vector2(-r, r), Vector2(r, r)]:
			var ch: float = get_ground_height(dry_pt.x + c_off.x, dry_pt.z + c_off.y)
			min_h = minf(min_h, ch)
			max_h = maxf(max_h, ch)

	var base_y: float = dry_pt.y
	if plinth_size.length_squared() > 1.0:
		var pad_h: float = clampf((base_y - min_h) + 0.65, 0.5, 4.2)
		_add_solid_box(
			Vector3(dry_pt.x, base_y - pad_h * 0.5 + 0.02, dry_pt.z),
			Vector3(plinth_size.x, pad_h, plinth_size.y),
			_get_mat("stone_plinth", Color(0.42, 0.40, 0.36), 0.92),
			rot_y_deg,
			false
		)

	bnode.position = Vector3(dry_pt.x, base_y + 0.05, dry_pt.z)
	bnode.rotation_degrees.y = rot_y_deg
	add_child(bnode)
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
	# 1. কান্তজিউ মন্দির ও ক্লক টাওয়ার হট-ড্রপ (Center: Authentic Free Fire Clock Tower + Kantajew Shrine!)
	var p_kantajew: Vector3 = GameState.get_poi_by_id("kantajew")["pos"] as Vector3
	_place_glb_building("res://assets/models/clock_tower.glb", Vector2(p_kantajew.x, p_kantajew.z), 46.0, "footprint", 0.0, Vector2(38.0, 38.0), "trimesh", 240.0)
	_build_kantajew_shrine_accent(find_dry_land_pos(p_kantajew.x - 24.0, p_kantajew.z + 16.0, 0.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_kantajew.x + 26.0, p_kantajew.z - 14.0), 6.8, "height", -35.0, Vector2(11.0, 11.0))

	# 2. দিনাজপুর রাজবাড়ী (NW: Grand Colorful Palace Row + Free Fire Houses)
	var p_rajbari: Vector3 = GameState.get_poi_by_id("rajbari")["pos"] as Vector3
	_place_glb_building("res://assets/models/colorful_houses.glb", Vector2(p_rajbari.x, p_rajbari.z), 28.0, "footprint", 20.0, Vector2(26.0, 12.0), "box")
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_rajbari.x - 18.0, p_rajbari.z + 15.0), 6.8, "height", 90.0, Vector2(11.0, 11.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_rajbari.x + 17.0, p_rajbari.z + 14.0), 6.8, "height", -90.0, Vector2(11.0, 11.0))

	# 3. রামসাগর দীঘি (SE: Free Fire Lakeside Houses)
	var p_ramsagar: Vector3 = GameState.get_poi_by_id("ramsagar")["pos"] as Vector3
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_ramsagar.x - 10.0, p_ramsagar.z - 8.0), 6.8, "height", 15.0, Vector2(11.0, 11.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_ramsagar.x + 12.0, p_ramsagar.z + 8.0), 6.8, "height", -140.0, Vector2(11.0, 11.0))
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_ramsagar.x + 2.0, p_ramsagar.z - 20.0), 15.0, "footprint", 0.0, Vector2(14.0, 14.0), "box")

	# 4. হাজী দানেশ বিশ্ববিদ্যালয় - HSTU (West: Twin 2-Story Academic Motel Buildings + Hostel)
	var p_hstu: Vector3 = GameState.get_poi_by_id("hstu")["pos"] as Vector3
	_place_glb_building("res://assets/models/motel_building.glb", Vector2(p_hstu.x - 10.0, p_hstu.z - 8.0), 24.0, "footprint", 0.0, Vector2(20.0, 22.0), "box")
	_place_glb_building("res://assets/models/motel_building.glb", Vector2(p_hstu.x + 15.0, p_hstu.z + 12.0), 24.0, "footprint", 90.0, Vector2(22.0, 20.0), "box")
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_hstu.x - 14.0, p_hstu.z + 14.0), 6.8, "height", 45.0, Vector2(11.0, 11.0))

	# 5. বড়পুকুরিয়া কয়লাখনি (NE: Abandoned Industrial Buildings + Free Fire House)
	var p_mine: Vector3 = GameState.get_poi_by_id("barapukuria")["pos"] as Vector3
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_mine.x - 10.0, p_mine.z - 6.0), 17.0, "footprint", 10.0, Vector2(16.0, 16.0), "box")
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_mine.x + 12.0, p_mine.z + 8.0), 17.0, "footprint", -80.0, Vector2(16.0, 16.0), "box")
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_mine.x + 10.0, p_mine.z - 16.0), 6.8, "height", 180.0, Vector2(11.0, 11.0))

	# 6. স্বপ্নপুরী পার্ক (East: Colorful Houses + Free Fire Cabins)
	var p_swapna: Vector3 = GameState.get_poi_by_id("swapnapuri")["pos"] as Vector3
	_place_glb_building("res://assets/models/colorful_houses.glb", Vector2(p_swapna.x, p_swapna.z), 25.0, "footprint", -40.0, Vector2(24.0, 11.0), "box")
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_swapna.x - 16.0, p_swapna.z + 12.0), 6.8, "height", 60.0, Vector2(11.0, 11.0))

	# 7. গোড়-এ-শহীদ বড়মাঠ ও রেলস্টেশন (SW: Station Building + Eidgah Wall + Houses)
	var p_boro: Vector3 = GameState.get_poi_by_id("boromath")["pos"] as Vector3
	_place_glb_building("res://assets/models/motel_building.glb", Vector2(p_boro.x + 14.0, p_boro.z), 24.0, "footprint", -90.0, Vector2(22.0, 20.0), "box")
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_boro.x - 14.0, p_boro.z + 14.0), 6.8, "height", 20.0, Vector2(11.0, 11.0))

	# 8. পুনর্ভবা ব্রিজ ও পোস্ট (Chokepoint Outpost)
	var p_bridge: Vector3 = GameState.get_poi_by_id("punarbhaba")["pos"] as Vector3
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_bridge.x, p_bridge.z), 6.8, "height", 0.0, Vector2(11.0, 11.0))
	_place_glb_building("res://assets/models/abandoned_store.glb", Vector2(p_bridge.x + 15.0, p_bridge.z + 10.0), 16.0, "footprint", 130.0, Vector2(15.0, 15.0), "box")

	# 9. দিনাজপুর লিচু বাগান (South Village & Orchard)
	var p_litchi: Vector3 = GameState.get_poi_by_id("litchibagan")["pos"] as Vector3
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_litchi.x - 12.0, p_litchi.z - 6.0), 6.8, "height", 35.0, Vector2(11.0, 11.0))
	_place_glb_building("res://assets/models/free_fire_house.glb", Vector2(p_litchi.x + 13.0, p_litchi.z + 8.0), 6.8, "height", -120.0, Vector2(11.0, 11.0))

	# Extra scattered rural Free Fire village houses on hills across the island!
	for v_xz: Vector2 in [
		Vector2(-42.0, -45.0), Vector2(48.0, -52.0),
		Vector2(-46.0, 52.0), Vector2(46.0, 44.0)
	]:
		_place_glb_building("res://assets/models/free_fire_house.glb", v_xz, 6.6, "height", v_xz.x * 2.5, Vector2(10.5, 10.5))


func _build_kantajew_shrine_accent(origin: Vector3) -> void:
	var terra_mat: StandardMaterial3D = _get_mat("terracotta", Color(0.74, 0.30, 0.18), 0.82)
	var trim_mat: StandardMaterial3D = _get_mat("terra_trim", Color(0.88, 0.56, 0.28), 0.75)
	_add_solid_box(origin + Vector3(0.0, 0.6, 0.0), Vector3(11.0, 1.2, 11.0), trim_mat)
	_add_solid_box(origin + Vector3(0.0, 2.8, 0.0), Vector3(7.6, 3.4, 7.6), terra_mat)
	_add_solid_box(origin + Vector3(0.0, 5.4, 0.0), Vector3(4.8, 2.2, 4.8), terra_mat)
	_add_solid_box(origin + Vector3(0.0, 7.3, 0.0), Vector3(2.2, 1.8, 2.2), trim_mat)


func _scatter_palm_trees() -> void:
	var rng: RandomNumberGenerator = RandomNumberGenerator.new()
	rng.seed = 20260889
	var clean_palm_ps: PackedScene = load(CLEAN_PALM_PATH) as PackedScene if ResourceLoader.exists(CLEAN_PALM_PATH) else null

	for _i: int in range(28):
		var tx: float = rng.randf_range(-148.0, 148.0)
		var tz: float = rng.randf_range(-148.0, 148.0)
		var th: float = get_ground_height(tx, tz)
		if th <= water_level_y + 0.45:
			continue

		var too_close: bool = false
		for poi: Dictionary in GameState.dinajpur_pois:
			var p: Vector3 = poi["pos"] as Vector3
			if Vector2(tx, tz).distance_to(Vector2(p.x, p.z)) < 19.0:
				too_close = true
				break
		if too_close:
			continue

		var palm_h: float = rng.randf_range(9.0, 12.5)
		var palm: Node3D = null
		if clean_palm_ps != null:
			palm = clean_palm_ps.instantiate() as Node3D
			if palm != null:
				palm.scale = Vector3.ONE * palm_h
				for p_child: Node in palm.get_children():
					if p_child is GeometryInstance3D:
						(p_child as GeometryInstance3D).visibility_range_end = 105.0
		else:
			palm = GlbAssetLoader.spawn_model(
				"res://assets/models/single_palm.glb",
				palm_h,
				"height",
				false,
				false,
				"31",
				"none",
				105.0
			)
		if palm != null:
			palm.position = Vector3(tx, th - 0.15, tz)
			palm.rotation_degrees.y = rng.randf_range(0.0, 360.0)
			add_child(palm)
			_palm_nodes.append(palm)
			# Simple trunk cylinder collision so bullets/players collide with tree trunk cleanly
			var cs: CollisionShape3D = CollisionShape3D.new()
			var cyl: CylinderShape3D = CylinderShape3D.new()
			cyl.radius = 0.42
			cyl.height = 4.5
			cs.shape = cyl
			cs.position = Vector3(tx, th + 2.2, tz)
			_static_body.add_child(cs)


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
			next_cid += 1
			crate.loot_type = rng.randi_range(0, 4)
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
	for idx: int in range(_palm_nodes.size()):
		if is_instance_valid(_palm_nodes[idx]):
			_palm_nodes[idx].visible = true if preset != GameState.QualityPreset.SMOOTH else (idx % 2 == 0)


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
				# Use second UV / triplanar detail so grass is razor-sharp even on steep cliffs!
				bm.detail_uv_layer = BaseMaterial3D.DETAIL_UV_1
				mi.set_surface_override_material(s_idx, bm)
