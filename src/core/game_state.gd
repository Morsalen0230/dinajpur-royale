extends Node
## Global autoload managing character roster, .glb discovery, Dinajpur map POIs,
## weapon specs, graphics presets (Smooth / Standard / Ultra), and match results.

signal quality_changed(preset_index: int)
signal character_selected(char_id: String)

enum QualityPreset {
	SMOOTH = 0,   ## Low-RAM (2GB-3GB) phones: shadows off, reduced draw distance, max FPS
	STANDARD = 1, ## Balanced mobile/PC: medium shadows, full props
	ULTRA = 2     ## High-end PC/Phone: crisp shadows, glow/fog atmosphere, high draw distance
}

var current_quality: int = QualityPreset.STANDARD
var selected_character_id: String = "rocky"
var selected_drop_poi_id: String = "kantajew"
var force_mobile_hud: bool = false
var test_mode_zone_immunity: bool = true ## Test Mode: slow safe zone & player cannot die to zone damage
var ui_font: Font = null

const SFX_PATHS: Dictionary = {
	"booyah":        "res://assets/audio/sfx_booyah.mp3",
	"fire":          "res://assets/audio/sfx_fire.mp3",
	"reload":        "res://assets/audio/sfx_reload.mp3",
	"terrorist_win": "res://assets/audio/sfx_terrorist_win.mp3",
	"walking":       "res://assets/audio/sfx_walking.mp3"
}

var _sfx_cache: Dictionary = {}
var _ui_sfx_player: AudioStreamPlayer = null
var _orientation_layer: CanvasLayer = null
var _orientation_banner: PanelContainer = null
var _orientation_dismissed: bool = false
var _web_dom_handles_orientation: bool = false

## Match summary populated when match ends
var last_match_result: Dictionary = {
	"victory": false,
	"rank": 1,
	"total_players": 16,
	"kills": 0,
	"damage": 0,
	"character_name": "Rocky"
}

## Playable Free Fire-style character roster using the new Skinned Mixamo Hero (`hero_base.fbx`)
## merged with all 6 Mixamo animations (`Firing Rifle`, `Run Forward`, `Start Walking`, `Swimming`, `Standing Death`)!
var characters: Dictionary = {
	"rocky": {
		"id": "rocky",
		"name": "COMMANDO RYAN • রায়ান (Rusher)",
		"role": "Dinajpur Elite Striker • Skinned 3D FBX",
		"skill_name": "Dash Rush",
		"skill_desc": "৬ সেকেন্ডের জন্য দৌড়ের স্পিড +45% বাড়িয়ে দেয়",
		"cooldown": 16.0,
		"duration": 6.0,
		"model_file": "hero_base.fbx",
		"outfit_tint": Color(1.0, 1.0, 1.0),
		"primary_color": Color(0.92, 0.26, 0.18),
		"accent_color": Color(1.0, 0.78, 0.22),
		"skin_color": Color(0.76, 0.54, 0.38),
		"hair_color": Color(0.10, 0.10, 0.12)
	},
	"tanha": {
		"id": "tanha",
		"name": "MEDIC ZAYN • জায়ান (Medic)",
		"role": "Medic • Ramsagar Guardian",
		"skill_name": "Healing Rhythm",
		"skill_desc": "৫ সেকেন্ডে +55 HP রিকভার করে এবং +15% স্পিড দেয় (Alok স্টাইল)",
		"cooldown": 20.0,
		"duration": 5.0,
		"model_file": "hero_base.fbx",
		"outfit_tint": Color(0.82, 1.0, 0.90),
		"primary_color": Color(0.16, 0.68, 0.58),
		"accent_color": Color(0.95, 0.92, 0.35),
		"skin_color": Color(0.80, 0.58, 0.42),
		"hair_color": Color(0.14, 0.08, 0.08)
	},
	"kabir": {
		"id": "kabir",
		"name": "KABIR • কবীর (Defender)",
		"role": "Defender • Barapukuria Tank",
		"skill_name": "Force Dome",
		"skill_desc": "৫ সেকেন্ড এনার্জি শিল্ড অন থাকে, এনিমির ৬৫% ড্যামেজ আটকে দেয় (Chrono স্টাইল)",
		"cooldown": 22.0,
		"duration": 5.0,
		"model_file": "hero_base.fbx",
		"outfit_tint": Color(0.82, 0.92, 1.0),
		"primary_color": Color(0.20, 0.44, 0.88),
		"accent_color": Color(0.35, 0.88, 1.0),
		"skin_color": Color(0.72, 0.50, 0.35),
		"hair_color": Color(0.08, 0.08, 0.10)
	},
	"arif": {
		"id": "arif",
		"name": "ARIF • আরিফ (Sniper)",
		"role": "Marksman • Rajbari Sniper",
		"skill_name": "Eagle Focus",
		"skill_desc": "৬ সেকেন্ডের জন্য গানের ড্যামেজ +40% এবং নিখুঁত নিশানা দেয়",
		"cooldown": 18.0,
		"duration": 6.0,
		"model_file": "hero_base.fbx",
		"outfit_tint": Color(1.0, 0.90, 0.78),
		"primary_color": Color(0.56, 0.28, 0.82),
		"accent_color": Color(1.0, 0.58, 0.20),
		"skin_color": Color(0.75, 0.53, 0.37),
		"hair_color": Color(0.12, 0.10, 0.08)
	}
}

## Dinajpur Bermuda-style Map Points of Interest (Map size: 360m x 360m, -180..+180)
var map_size: float = 360.0
var dinajpur_pois: Array[Dictionary] = [
	{
		"id": "kantajew",
		"name": "কান্তজিউ মন্দির",
		"en_name": "Kantajew Temple",
		"pos": Vector3(0.0, 0.0, -18.0),
		"tier": "HIGH LOOT",
		"color": Color(0.86, 0.36, 0.20),
		"radius": 34.0
	},
	{
		"id": "rajbari",
		"name": "দিনাজপুর রাজবাড়ী",
		"en_name": "Dinajpur Rajbari",
		"pos": Vector3(-88.0, 0.0, -78.0),
		"tier": "HIGH LOOT",
		"color": Color(0.84, 0.62, 0.24),
		"radius": 32.0
	},
	{
		"id": "ramsagar",
		"name": "রামসাগর দীঘি",
		"en_name": "Ramsagar Dighi",
		"pos": Vector3(72.0, 0.0, 82.0),
		"tier": "MID LOOT",
		"color": Color(0.18, 0.62, 0.85),
		"radius": 38.0
	},
	{
		"id": "hstu",
		"name": "হাজী দানেশ (HSTU)",
		"en_name": "HSTU Campus",
		"pos": Vector3(-82.0, 0.0, 12.0),
		"tier": "HIGH LOOT",
		"color": Color(0.24, 0.72, 0.44),
		"radius": 34.0
	},
	{
		"id": "barapukuria",
		"name": "বড়পুকুরিয়া কয়লাখনি",
		"en_name": "Barapukuria Mine",
		"pos": Vector3(96.0, 0.0, -82.0),
		"tier": "HIGH LOOT",
		"color": Color(0.45, 0.48, 0.56),
		"radius": 34.0
	},
	{
		"id": "swapnapuri",
		"name": "স্বপ্নপুরী পার্ক",
		"en_name": "Swapnapuri",
		"pos": Vector3(102.0, 0.0, 4.0),
		"tier": "MID LOOT",
		"color": Color(0.88, 0.32, 0.66),
		"radius": 30.0
	},
	{
		"id": "boromath",
		"name": "বড়মাঠ ও রেলস্টেশন",
		"en_name": "Boro Math & Station",
		"pos": Vector3(-84.0, 0.0, 92.0),
		"tier": "MID LOOT",
		"color": Color(0.92, 0.78, 0.28),
		"radius": 34.0
	},
	{
		"id": "punarbhaba",
		"name": "পুনর্ভবা ব্রিজ",
		"en_name": "Punarbhaba Bridge",
		"pos": Vector3(74.0, 0.0, -34.0),
		"tier": "CHOKEPOINT",
		"color": Color(0.32, 0.74, 0.92),
		"radius": 24.0
	},
	{
		"id": "litchibagan",
		"name": "দিনাজপুর লিচু বাগান",
		"en_name": "Litchi Orchards",
		"pos": Vector3(-6.0, 0.0, 86.0),
		"tier": "STEALTH",
		"color": Color(0.38, 0.80, 0.26),
		"radius": 30.0
	}
]

## Weapon Specs (All 4 with authentic pre-baked 3D models: AK, UMP, M1887, AWM!)
var weapons: Dictionary = {
	"ar47": {
		"id": "ar47",
		"name": "AK",
		"damage": 24,
		"fire_rate": 0.13,
		"range": 115.0,
		"mag_size": 30,
		"reload_time": 1.6,
		"pellets": 1,
		"spread": 0.018,
		"fov_zoom": 54.0,
		"color": Color(0.88, 0.42, 0.16)
	},
	"ump": {
		"id": "ump",
		"name": "UMP",
		"damage": 19,
		"fire_rate": 0.095,
		"range": 82.0,
		"mag_size": 36,
		"reload_time": 1.35,
		"pellets": 1,
		"spread": 0.022,
		"fov_zoom": 58.0,
		"color": Color(0.32, 0.72, 0.98)
	},
	"m1887": {
		"id": "m1887",
		"name": "M1887",
		"damage": 16,
		"fire_rate": 0.60,
		"range": 38.0,
		"mag_size": 6,
		"reload_time": 1.85,
		"pellets": 6,
		"spread": 0.072,
		"fov_zoom": 62.0,
		"color": Color(0.86, 0.22, 0.24)
	},
	"awm": {
		"id": "awm",
		"name": "AWM",
		"damage": 85,
		"fire_rate": 0.95,
		"range": 210.0,
		"mag_size": 5,
		"reload_time": 2.2,
		"pellets": 1,
		"spread": 0.003,
		"fov_zoom": 28.0,
		"color": Color(0.26, 0.76, 0.48)
	}
}

## Discovered custom .glb files in assets/characters/
var discovered_glb_files: Array[String] = []
var _packed_model_cache: Dictionary = {}
var _scanned_custom_once: bool = false


func _ready() -> void:
	_setup_ui_font()
	_setup_input_actions()
	_preload_all_sfx()
	if OS.has_feature("web"):
		current_quality = QualityPreset.SMOOTH
	if OS.has_feature("mobile") or OS.has_feature("web_android") or OS.has_feature("web_ios"):
		current_quality = QualityPreset.SMOOTH
		force_mobile_hud = true
	scan_custom_glb_characters()
	call_deferred("apply_viewport_render_scale")
	call_deferred("_setup_mobile_landscape_watcher")


func _preload_all_sfx() -> void:
	for k: String in SFX_PATHS.keys():
		get_sfx_stream(k)
	_ui_sfx_player = AudioStreamPlayer.new()
	_ui_sfx_player.name = "GlobalUISfxPlayer"
	_ui_sfx_player.max_polyphony = 3
	add_child(_ui_sfx_player)


func get_sfx_stream(sfx_key: String) -> AudioStreamMP3:
	if _sfx_cache.has(sfx_key):
		return _sfx_cache[sfx_key] as AudioStreamMP3
	if not SFX_PATHS.has(sfx_key):
		return null

	var res_path: String = String(SFX_PATHS[sfx_key])
	var stream: AudioStreamMP3 = null
	if ResourceLoader.exists(res_path):
		var loaded: Resource = load(res_path)
		if loaded is AudioStreamMP3:
			stream = (loaded as AudioStreamMP3).duplicate() as AudioStreamMP3

	if stream == null:
		var raw_bytes: PackedByteArray = FileAccess.get_file_as_bytes(res_path)
		if raw_bytes.is_empty():
			var gpath: String = ProjectSettings.globalize_path(res_path)
			if FileAccess.file_exists(gpath):
				raw_bytes = FileAccess.get_file_as_bytes(gpath)
		if not raw_bytes.is_empty():
			stream = AudioStreamMP3.new()
			stream.data = raw_bytes

	if stream != null:
		if sfx_key == "walking":
			stream.loop = true
			stream.loop_offset = 0.28
		else:
			stream.loop = false
		_sfx_cache[sfx_key] = stream
	return stream


func play_ui_sfx(sfx_key: String, vol_db: float = 0.0, from_sec: float = 0.0, pitch: float = 1.0) -> void:
	var stream: AudioStreamMP3 = get_sfx_stream(sfx_key)
	if stream == null or _ui_sfx_player == null:
		return
	_ui_sfx_player.stream = stream
	_ui_sfx_player.volume_db = vol_db
	_ui_sfx_player.pitch_scale = pitch
	_ui_sfx_player.play(from_sec)


func play_3d_sfx_at(context_node: Node, world_pos: Vector3, sfx_key: String, vol_db: float = -4.5, pitch: float = 1.0, from_sec: float = 0.01) -> void:
	if context_node == null or not context_node.is_inside_tree():
		return
	var tree: SceneTree = context_node.get_tree()
	if tree == null:
		return
	var pnode: Node3D = tree.get_first_node_in_group("player") as Node3D
	if pnode != null and pnode.global_position.distance_to(world_pos) > 68.0:
		return
	var stream: AudioStreamMP3 = get_sfx_stream(sfx_key)
	if stream == null:
		return

	var sp: AudioStreamPlayer3D = AudioStreamPlayer3D.new()
	sp.stream = stream
	sp.volume_db = vol_db
	sp.pitch_scale = pitch
	sp.unit_size = 11.0
	sp.max_distance = 68.0
	sp.attenuation_filter_cutoff_hz = 9500.0
	var target_parent: Node = tree.current_scene if tree.current_scene != null else tree.root
	target_parent.add_child(sp)
	sp.global_position = world_pos
	sp.finished.connect(sp.queue_free)
	sp.play(from_sec)


func _setup_ui_font() -> void:
	if ResourceLoader.exists("res://assets/fonts/HindSiliguri-SemiBold.ttf"):
		var f: Resource = load("res://assets/fonts/HindSiliguri-SemiBold.ttf")
		if f is Font:
			ui_font = f as Font
			var def_theme: Theme = ThemeDB.get_default_theme()
			if def_theme != null:
				def_theme.default_font = ui_font
			var proj_theme: Theme = ThemeDB.get_project_theme()
			if proj_theme != null:
				proj_theme.default_font = ui_font


func is_mobile_controls_enabled() -> bool:
	return force_mobile_hud or DisplayServer.is_touchscreen_available() or OS.has_feature("mobile")


func set_quality(preset: int) -> void:
	current_quality = clampi(preset, 0, 2)
	apply_viewport_render_scale()
	quality_changed.emit(current_quality)


func apply_viewport_render_scale() -> void:
	var tree: SceneTree = get_tree()
	if tree == null or tree.root == null:
		return
	match current_quality:
		QualityPreset.SMOOTH:
			tree.root.scaling_3d_scale = 0.78
		QualityPreset.STANDARD:
			tree.root.scaling_3d_scale = 0.90
		_:
			tree.root.scaling_3d_scale = 1.0


func _setup_mobile_landscape_watcher() -> void:
	if OS.has_feature("web"):
		var has_dom_hint: Variant = JavaScriptBridge.eval("Boolean(document.getElementById('landscape-hint'))", true)
		if bool(has_dom_hint):
			_web_dom_handles_orientation = true
			return

	var tree: SceneTree = get_tree()
	if tree == null or tree.root == null:
		return

	_orientation_layer = CanvasLayer.new()
	_orientation_layer.name = "MobileLandscapeHintLayer"
	_orientation_layer.layer = 120
	add_child(_orientation_layer)

	_orientation_banner = PanelContainer.new()
	_orientation_banner.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_orientation_banner.offset_left = 12
	_orientation_banner.offset_top = 12
	_orientation_banner.offset_right = -12
	_orientation_banner.offset_bottom = 68
	_orientation_banner.visible = false

	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = Color(0.06, 0.09, 0.17, 0.94)
	sb.border_color = Color(0.96, 0.74, 0.22, 0.88)
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(10)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	_orientation_banner.add_theme_stylebox_override("panel", sb)
	_orientation_layer.add_child(_orientation_banner)

	var hb: HBoxContainer = HBoxContainer.new()
	hb.add_theme_constant_override("separation", 10)
	_orientation_banner.add_child(hb)

	var lbl: Label = Label.new()
	lbl.text = "ফোনটি আড়াআড়ি (Landscape) ঘুরিয়ে নিলে গেমটি খেলতে আরও সুবিধা হবে"
	lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	lbl.add_theme_font_size_override("font_size", 14)
	lbl.add_theme_color_override("font_color", Color(1.0, 0.88, 0.34))
	hb.add_child(lbl)

	var close_btn: Button = Button.new()
	close_btn.text = "ঠিক আছে"
	close_btn.pressed.connect(func() -> void:
		_orientation_dismissed = true
		if _orientation_banner != null:
			_orientation_banner.visible = false
	)
	hb.add_child(close_btn)

	tree.root.size_changed.connect(_check_mobile_portrait_state)
	_check_mobile_portrait_state()


func _check_mobile_portrait_state() -> void:
	if _web_dom_handles_orientation or _orientation_banner == null:
		return
	if not is_mobile_controls_enabled():
		_orientation_banner.visible = false
		return
	var vp_sz: Vector2 = get_viewport().get_visible_rect().size
	if vp_sz.y > vp_sz.x:
		if not _orientation_dismissed:
			_orientation_banner.visible = true
	else:
		_orientation_dismissed = false
		_orientation_banner.visible = false


func get_selected_character() -> Dictionary:
	if characters.has(selected_character_id):
		return characters[selected_character_id]
	return characters["rocky"]


func get_poi_by_id(poi_id: String) -> Dictionary:
	for poi: Dictionary in dinajpur_pois:
		if poi["id"] == poi_id:
			return poi
	return dinajpur_pois[0]


func scan_custom_glb_characters() -> void:
	discovered_glb_files.clear()
	var dirs_to_check: Array[String] = [
		"res://assets/characters",
		"user://characters"
	]
	for dir_path: String in dirs_to_check:
		var dir: DirAccess = DirAccess.open(dir_path)
		if dir == null:
			continue
		dir.list_dir_begin()
		var fname: String = dir.get_next()
		while fname != "":
			if not dir.current_is_dir():
				var clean_name: String = fname.trim_suffix(".import").trim_suffix(".remap")
				var low_n: String = clean_name.to_lower()
				if low_n.ends_with(".fbx") or low_n.ends_with(".glb") or low_n.ends_with(".gltf"):
					if not low_n.begins_with("anim_"):
						var full_path: String = dir_path + "/" + clean_name
						if not discovered_glb_files.has(full_path):
							discovered_glb_files.append(full_path)
			fname = dir.get_next()
		dir.list_dir_end()


## Resolves a .glb character path for a given character ID (exact match or fallback to first available .glb)
func resolve_character_glb_path(char_id: String) -> String:
	if ResourceLoader.exists("res://assets/characters/clean_hero.scn"):
		return "res://assets/characters/clean_hero.scn"
	if not _scanned_custom_once:
		scan_custom_glb_characters()
		_scanned_custom_once = true
	var char_data: Dictionary = characters.get(char_id, characters["rocky"])
	var wanted_file: String = String(char_data.get("model_file", "hero_base.fbx")).to_lower()

	for path: String in discovered_glb_files:
		if path.get_file().to_lower() == wanted_file:
			return path

	for fallback_name: String in ["hero_base.fbx", "character.fbx", "character.glb", "player.glb"]:
		for path: String in discovered_glb_files:
			if path.get_file().to_lower() == fallback_name:
				return path

	if not discovered_glb_files.is_empty():
		return discovered_glb_files[0]

	return ""


## Instantiates a 3D node from an imported PackedScene OR directly from raw .glb file on disk!
func instantiate_glb_model(glb_path: String) -> Node3D:
	if glb_path == "":
		return null

	if _packed_model_cache.has(glb_path):
		var cached_ps: PackedScene = _packed_model_cache[glb_path] as PackedScene
		if cached_ps != null:
			return cached_ps.instantiate() as Node3D

	# 1. Try Godot imported resource first (works on exported APK / EXE / Web + Editor)
	if ResourceLoader.exists(glb_path):
		var packed: Resource = load(glb_path)
		if packed is PackedScene:
			_packed_model_cache[glb_path] = packed
			var inst: Node = (packed as PackedScene).instantiate()
			if inst is Node3D:
				return inst as Node3D

	# 2. Runtime GLTFDocument loader (works immediately when user drops .glb into folder without Editor re-import!)
	var global_path: String = ProjectSettings.globalize_path(glb_path)
	if FileAccess.file_exists(global_path):
		var gltf_doc: GLTFDocument = GLTFDocument.new()
		var gltf_state: GLTFState = GLTFState.new()
		var err: Error = gltf_doc.append_from_file(global_path, gltf_state)
		if err == OK:
			var generated: Node = gltf_doc.generate_scene(gltf_state)
			if generated is Node3D:
				return generated as Node3D

	return null


func _setup_input_actions() -> void:
	_bind_key("move_forward", [KEY_W, KEY_UP])
	_bind_key("move_back", [KEY_S, KEY_DOWN])
	_bind_key("move_left", [KEY_A, KEY_LEFT])
	_bind_key("move_right", [KEY_D, KEY_RIGHT])
	_bind_key("jump", [KEY_SPACE])
	_bind_key("sprint", [KEY_SHIFT])
	_bind_key("crouch", [KEY_C, KEY_CTRL])
	_bind_key("reload", [KEY_R])
	_bind_key("use_medkit", [KEY_H, KEY_4])
	_bind_key("use_skill", [KEY_E, KEY_Q])
	_bind_key("weapon_1", [KEY_1])
	_bind_key("weapon_2", [KEY_2])
	_bind_key("weapon_3", [KEY_3])
	_bind_key("toggle_holster", [KEY_G, KEY_X])
	_bind_key("toggle_map", [KEY_M, KEY_TAB])
	_bind_mouse("fire", MOUSE_BUTTON_LEFT)
	_bind_mouse("aim", MOUSE_BUTTON_RIGHT)


func _bind_key(action_name: String, keys: Array[Key]) -> void:
	if not InputMap.has_action(action_name):
		InputMap.add_action(action_name)
	for k: Key in keys:
		var ev: InputEventKey = InputEventKey.new()
		ev.physical_keycode = k
		InputMap.action_add_event(action_name, ev)


func _bind_mouse(action_name: String, button: MouseButton) -> void:
	if not InputMap.has_action(action_name):
		InputMap.add_action(action_name)
	var ev: InputEventMouseButton = InputEventMouseButton.new()
	ev.button_index = button
	InputMap.action_add_event(action_name, ev)
