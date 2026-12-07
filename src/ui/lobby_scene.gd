extends Node3D
## Free Fire-style Clean 3D Main Lobby Scene with Expandable Drawers:
## - Clean unobstructed 3D Stage showcasing the Skinned Hero + 3D AK-47 centered on a glowing pedestal
## - 3 Compact Expandable Left Pills (HERO, DROP ZONE, ONLINE ROOM) — tap to expand/select, tap to close!
## - Sleek Bottom-Right Squad Status + Iconic Orange START Button

var _showcase_rig: CharacterRig
var _pedestal_pivot: Node3D
var _dragging_character: bool = false

# Compact Pill Buttons (always visible on clean lobby)
var _hero_pill_btn: Button
var _drop_pill_btn: Button
var _room_pill_btn: Button
var _quality_btn: Button
var _touch_toggle_btn: Button

# Expandable Drawers (only 1 open at a time, hidden by default for clean Free Fire look!)
var _backdrop_btn: Button
var _hero_drawer: PanelContainer
var _drop_drawer: PanelContainer
var _room_drawer: PanelContainer
var _active_drawer: String = ""

# Hero drawer labels
var _char_title_lbl: Label
var _skill_lbl: Label

# Drop drawer widgets
var _drop_title_lbl: Label
var _map_preview: MinimapWidget

# Online Room widgets
var _name_input: LineEdit
var _code_input: LineEdit
var _room_status_lbl: Label
var _copy_code_btn: Button
var _leave_room_btn: Button
var _squad_badge_lbl: Label
var _start_btn: Button


func _ready() -> void:
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	_build_3d_lobby_stage()
	_build_lobby_ui()
	_connect_network_signals()
	_refresh_character_showcase()
	_refresh_drop_zone_ui()
	_refresh_room_ui()


func _process(delta: float) -> void:
	if _pedestal_pivot != null and not _dragging_character:
		_pedestal_pivot.rotation.y += delta * 0.42
	if _showcase_rig != null:
		_showcase_rig.update_animation(delta, 0.0, true, false, false)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and (event as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
		_dragging_character = (event as InputEventMouseButton).pressed
	elif event is InputEventMouseMotion and _dragging_character and _pedestal_pivot != null:
		_pedestal_pivot.rotation.y += (event as InputEventMouseMotion).relative.x * 0.01


func _build_3d_lobby_stage() -> void:
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.07, 0.10, 0.17)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.70, 0.76, 0.90)
	env.ambient_light_energy = 0.88
	var we: WorldEnvironment = WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var key_light: DirectionalLight3D = DirectionalLight3D.new()
	key_light.rotation_degrees = Vector3(-35.0, 28.0, 0.0)
	key_light.light_color = Color(1.0, 0.95, 0.86)
	key_light.light_energy = 1.35
	add_child(key_light)

	var rim_light: OmniLight3D = OmniLight3D.new()
	rim_light.position = Vector3(-2.2, 2.4, -2.2)
	rim_light.light_color = Color(1.0, 0.55, 0.20)
	rim_light.light_energy = 1.65
	rim_light.omni_range = 8.5
	add_child(rim_light)

	var cam: Camera3D = Camera3D.new()
	cam.position = Vector3(0.0, 1.24, 3.05)
	cam.rotation_degrees = Vector3(-5.0, 0.0, 0.0)
	cam.fov = 50.0
	cam.current = true
	add_child(cam)

	_pedestal_pivot = Node3D.new()
	_pedestal_pivot.position = Vector3(0.08, 0.0, 0.0)
	_pedestal_pivot.rotation.y = PI - 0.28
	add_child(_pedestal_pivot)

	var base_cyl: MeshInstance3D = MeshInstance3D.new()
	var cm: CylinderMesh = CylinderMesh.new()
	cm.top_radius = 0.95
	cm.bottom_radius = 1.12
	cm.height = 0.14
	cm.radial_segments = 32
	base_cyl.mesh = cm
	base_cyl.position = Vector3(0.0, -0.07, 0.0)
	var bmat: StandardMaterial3D = StandardMaterial3D.new()
	bmat.albedo_color = Color(0.15, 0.19, 0.29)
	bmat.metallic = 0.65
	bmat.roughness = 0.28
	base_cyl.material_override = bmat
	_pedestal_pivot.add_child(base_cyl)

	var ring_inst: MeshInstance3D = MeshInstance3D.new()
	var rm: CylinderMesh = CylinderMesh.new()
	rm.top_radius = 1.02
	rm.bottom_radius = 1.02
	rm.height = 0.05
	rm.radial_segments = 36
	rm.cap_top = false
	rm.cap_bottom = false
	ring_inst.mesh = rm
	ring_inst.position = Vector3(0.0, 0.01, 0.0)
	var rmat: StandardMaterial3D = StandardMaterial3D.new()
	rmat.albedo_color = Color(1.0, 0.72, 0.18)
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	ring_inst.material_override = rmat
	_pedestal_pivot.add_child(ring_inst)

	var arch_mat: StandardMaterial3D = StandardMaterial3D.new()
	arch_mat.albedo_color = Color(0.45, 0.20, 0.16)
	arch_mat.roughness = 0.9
	for x_off: float in [-2.6, 2.2]:
		var pil: MeshInstance3D = MeshInstance3D.new()
		var pm: BoxMesh = BoxMesh.new()
		pm.size = Vector3(0.55, 3.6, 0.55)
		pil.mesh = pm
		pil.position = Vector3(x_off, 1.6, -2.8)
		pil.material_override = arch_mat
		add_child(pil)

	_showcase_rig = CharacterRig.new()
	_pedestal_pivot.add_child(_showcase_rig)


func _build_lobby_ui() -> void:
	var canvas: CanvasLayer = CanvasLayer.new()
	add_child(canvas)

	var root: Control = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	canvas.add_child(root)

	# 1. Slim Free Fire Top Bar
	var top_bar: PanelContainer = _styled_panel(Color(0.05, 0.08, 0.14, 0.80), Color(1.0, 0.72, 0.18, 0.75))
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_left = 12
	top_bar.offset_top = 8
	top_bar.offset_right = -12
	top_bar.offset_bottom = 52
	root.add_child(top_bar)

	var top_hbox: HBoxContainer = HBoxContainer.new()
	top_hbox.add_theme_constant_override("separation", 10)
	top_bar.add_child(top_hbox)

	var brand: Label = Label.new()
	brand.text = "  BENGAL BATTLEGROUNDS"
	brand.add_theme_font_size_override("font_size", 18)
	brand.add_theme_color_override("font_color", Color(1.0, 0.84, 0.26))
	brand.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_hbox.add_child(brand)

	_quality_btn = _styled_button("", Color(0.16, 0.36, 0.58))
	_quality_btn.add_theme_font_size_override("font_size", 12)
	_quality_btn.pressed.connect(_on_cycle_quality)
	_attach_lobby_icon(_quality_btn, "graphics", Color.WHITE)
	top_hbox.add_child(_quality_btn)
	_update_quality_btn_text()

	_touch_toggle_btn = _styled_button("", Color(0.20, 0.44, 0.34))
	_touch_toggle_btn.add_theme_font_size_override("font_size", 12)
	_touch_toggle_btn.pressed.connect(_on_toggle_touch_hud)
	_attach_lobby_icon(_touch_toggle_btn, "touch", Color.WHITE)
	top_hbox.add_child(_touch_toggle_btn)
	_update_touch_btn_text()

	# 2. Left Compact Expandable Menu Rail (Only 3 sleek pills — keeps center 3D hero 100% clean!)
	var left_rail: VBoxContainer = VBoxContainer.new()
	left_rail.set_anchors_preset(Control.PRESET_TOP_LEFT)
	left_rail.offset_left = 14
	left_rail.offset_top = 66
	left_rail.offset_right = 236
	left_rail.offset_bottom = 260
	left_rail.add_theme_constant_override("separation", 10)
	root.add_child(left_rail)

	_hero_pill_btn = _styled_button("   HERO", Color(0.12, 0.16, 0.26, 0.90))
	_hero_pill_btn.custom_minimum_size = Vector2(216, 44)
	_hero_pill_btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_hero_pill_btn.clip_text = true
	_hero_pill_btn.add_theme_font_size_override("font_size", 13)
	_attach_lobby_icon(_hero_pill_btn, "user", Color(1.0, 0.78, 0.25))
	_hero_pill_btn.pressed.connect(func() -> void: _toggle_drawer("hero"))
	left_rail.add_child(_hero_pill_btn)

	_drop_pill_btn = _styled_button("   DROP ZONE", Color(0.12, 0.16, 0.26, 0.90))
	_drop_pill_btn.custom_minimum_size = Vector2(216, 44)
	_drop_pill_btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_drop_pill_btn.clip_text = true
	_drop_pill_btn.add_theme_font_size_override("font_size", 13)
	_attach_lobby_icon(_drop_pill_btn, "scope", Color(0.35, 0.85, 1.0))
	_drop_pill_btn.pressed.connect(func() -> void: _toggle_drawer("drop"))
	left_rail.add_child(_drop_pill_btn)

	_room_pill_btn = _styled_button("   ONLINE ROOM", Color(0.12, 0.16, 0.26, 0.90))
	_room_pill_btn.custom_minimum_size = Vector2(216, 44)
	_room_pill_btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_room_pill_btn.clip_text = true
	_room_pill_btn.add_theme_font_size_override("font_size", 13)
	_attach_lobby_icon(_room_pill_btn, "room", Color(0.42, 0.95, 0.62))
	_room_pill_btn.pressed.connect(func() -> void: _toggle_drawer("room"))
	left_rail.add_child(_room_pill_btn)

	# 3. Bottom-Right Clean Squad Badge + Iconic Free Fire START Button
	var br_vbox: VBoxContainer = VBoxContainer.new()
	br_vbox.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	br_vbox.offset_left = -242
	br_vbox.offset_top = -104
	br_vbox.offset_right = -14
	br_vbox.offset_bottom = -14
	br_vbox.add_theme_constant_override("separation", 6)
	root.add_child(br_vbox)

	_squad_badge_lbl = Label.new()
	_squad_badge_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_squad_badge_lbl.add_theme_font_size_override("font_size", 13)
	_squad_badge_lbl.add_theme_color_override("font_color", Color(0.68, 0.96, 0.76))
	br_vbox.add_child(_squad_badge_lbl)

	_start_btn = _styled_button("   START", Color(0.94, 0.42, 0.08))
	_start_btn.custom_minimum_size = Vector2(226, 54)
	_start_btn.clip_text = true
	_start_btn.add_theme_font_size_override("font_size", 20)
	_attach_lobby_icon(_start_btn, "play", Color.WHITE)
	_start_btn.pressed.connect(_on_start_match)
	br_vbox.add_child(_start_btn)

	# 4. Transparent Click-Outside Backdrop for Drawers
	_backdrop_btn = Button.new()
	_backdrop_btn.set_anchors_preset(Control.PRESET_FULL_RECT)
	_backdrop_btn.flat = true
	_backdrop_btn.visible = false
	_backdrop_btn.pressed.connect(func() -> void: _toggle_drawer("none"))
	root.add_child(_backdrop_btn)

	# 5. Expandable Drawer A: HERO SELECTOR
	_hero_drawer = _build_drawer_panel(root, Color(0.95, 0.55, 0.18, 0.90), 295, 360)
	var hv: VBoxContainer = VBoxContainer.new()
	hv.add_theme_constant_override("separation", 7)
	_hero_drawer.add_child(hv)
	hv.add_child(_drawer_header("SELECT HERO (হিরো বাছুন)", Color(1.0, 0.80, 0.28)))

	for cid: String in ["rocky", "tanha", "kabir", "arif"]:
		var cdata: Dictionary = GameState.characters[cid]
		var cbtn: Button = _styled_button("   " + String(cdata["name"]).split("•")[0].strip_edges(), (cdata["primary_color"] as Color).darkened(0.32))
		cbtn.custom_minimum_size = Vector2(0, 38)
		_attach_lobby_icon(cbtn, "user", Color.WHITE)
		cbtn.pressed.connect(func() -> void:
			GameState.selected_character_id = cid
			_refresh_character_showcase()
			NetworkManager.sync_lobby_selection()
			_toggle_drawer("none")
		)
		hv.add_child(cbtn)

	hv.add_child(HSeparator.new())
	_char_title_lbl = Label.new()
	_char_title_lbl.add_theme_font_size_override("font_size", 16)
	_char_title_lbl.add_theme_color_override("font_color", Color.WHITE)
	hv.add_child(_char_title_lbl)

	_skill_lbl = Label.new()
	_skill_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_skill_lbl.add_theme_font_size_override("font_size", 12)
	_skill_lbl.add_theme_color_override("font_color", Color(0.95, 0.92, 0.65))
	hv.add_child(_skill_lbl)

	# 6. Expandable Drawer B: DROP ZONE & RADAR MAP
	_drop_drawer = _build_drawer_panel(root, Color(0.25, 0.76, 0.98, 0.90), 400, 360)
	var dv: VBoxContainer = VBoxContainer.new()
	dv.add_theme_constant_override("separation", 6)
	_drop_drawer.add_child(dv)
	dv.add_child(_drawer_header("DROP ZONE (নামার জায়গা বাছুন)", Color(0.45, 0.88, 1.0)))

	_drop_title_lbl = Label.new()
	_drop_title_lbl.add_theme_font_size_override("font_size", 13)
	_drop_title_lbl.add_theme_color_override("font_color", Color(1.0, 0.88, 0.35))
	dv.add_child(_drop_title_lbl)

	_map_preview = MinimapWidget.new()
	_map_preview.custom_minimum_size = Vector2(368, 140)
	_map_preview.show_full_map = false
	dv.add_child(_map_preview)

	var poi_grid: GridContainer = GridContainer.new()
	poi_grid.columns = 3
	poi_grid.add_theme_constant_override("h_separation", 4)
	poi_grid.add_theme_constant_override("v_separation", 4)
	dv.add_child(poi_grid)

	for poi: Dictionary in GameState.dinajpur_pois:
		var pid: String = String(poi["id"])
		var pbtn: Button = _styled_button(String(poi["name"]), Color(0.15, 0.22, 0.34))
		pbtn.custom_minimum_size = Vector2(118, 30)
		pbtn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		pbtn.clip_text = true
		pbtn.add_theme_font_size_override("font_size", 11)
		pbtn.pressed.connect(func() -> void:
			GameState.selected_drop_poi_id = pid
			_refresh_drop_zone_ui()
			NetworkManager.sync_lobby_selection()
			_toggle_drawer("none")
		)
		poi_grid.add_child(pbtn)

	# 7. Expandable Drawer C: LIVE ONLINE ROOM
	_room_drawer = _build_drawer_panel(root, Color(0.32, 0.90, 0.56, 0.90), 360, 290)
	var rv: VBoxContainer = VBoxContainer.new()
	rv.add_theme_constant_override("separation", 8)
	_room_drawer.add_child(rv)
	rv.add_child(_drawer_header("ONLINE CUSTOM ROOM", Color(0.42, 0.96, 0.65)))

	var cfg_row: HBoxContainer = HBoxContainer.new()
	cfg_row.add_theme_constant_override("separation", 8)
	rv.add_child(cfg_row)
	cfg_row.add_child(HudIcon.new("user", Color(0.75, 0.86, 1.0), Vector2(22, 22)))

	_name_input = LineEdit.new()
	_name_input.text = NetworkManager.player_name
	_name_input.placeholder_text = "আপনার নাম লিখুন"
	_name_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_name_input.custom_minimum_size = Vector2(180, 32)
	_name_input.add_theme_font_size_override("font_size", 13)
	cfg_row.add_child(_name_input)

	var create_row: HBoxContainer = HBoxContainer.new()
	create_row.add_theme_constant_override("separation", 6)
	rv.add_child(create_row)

	var create_btn: Button = _styled_button("   Create", Color(0.16, 0.54, 0.34))
	create_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	create_btn.custom_minimum_size = Vector2(0, 34)
	create_btn.add_theme_font_size_override("font_size", 12)
	_attach_lobby_icon(create_btn, "room", Color.WHITE)
	create_btn.pressed.connect(func() -> void:
		_room_status_lbl.text = "Creating room..."
		NetworkManager.create_custom_room(_name_input.text, NetworkManager.DEFAULT_RELAY_URL)
	)
	create_row.add_child(create_btn)

	var quick_btn: Button = _styled_button("   Quick Match", Color(0.54, 0.32, 0.72))
	quick_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	quick_btn.custom_minimum_size = Vector2(0, 34)
	quick_btn.add_theme_font_size_override("font_size", 12)
	_attach_lobby_icon(quick_btn, "skill", Color(1.0, 0.92, 0.45))
	quick_btn.pressed.connect(func() -> void:
		_room_status_lbl.text = "Matching..."
		NetworkManager.quick_match_online(_name_input.text, NetworkManager.DEFAULT_RELAY_URL)
	)
	create_row.add_child(quick_btn)

	var join_row: HBoxContainer = HBoxContainer.new()
	join_row.add_theme_constant_override("separation", 6)
	rv.add_child(join_row)

	_code_input = LineEdit.new()
	_code_input.placeholder_text = "Room Code (DINA-1234)"
	_code_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_code_input.custom_minimum_size = Vector2(120, 32)
	_code_input.add_theme_font_size_override("font_size", 13)
	join_row.add_child(_code_input)

	var join_btn: Button = _styled_button("Join", Color(0.18, 0.44, 0.76))
	join_btn.add_theme_font_size_override("font_size", 12)
	join_btn.pressed.connect(func() -> void:
		_room_status_lbl.text = "রুমে জয়েন করা হচ্ছে..."
		NetworkManager.join_custom_room(_code_input.text, _name_input.text, NetworkManager.DEFAULT_RELAY_URL)
	)
	join_row.add_child(join_btn)

	_copy_code_btn = _styled_button("Copy", Color(0.32, 0.38, 0.48))
	_copy_code_btn.add_theme_font_size_override("font_size", 12)
	_copy_code_btn.visible = false
	_copy_code_btn.pressed.connect(func() -> void:
		DisplayServer.clipboard_set(NetworkManager.room_code)
		_copy_code_btn.text = "Copied!"
	)
	join_row.add_child(_copy_code_btn)

	_leave_room_btn = _styled_button("Leave", Color(0.68, 0.22, 0.22))
	_leave_room_btn.add_theme_font_size_override("font_size", 12)
	_leave_room_btn.visible = false
	_leave_room_btn.pressed.connect(func() -> void:
		NetworkManager.leave_room()
		_refresh_room_ui()
	)
	join_row.add_child(_leave_room_btn)

	_room_status_lbl = Label.new()
	_room_status_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_room_status_lbl.custom_minimum_size = Vector2(0, 44)
	_room_status_lbl.add_theme_font_size_override("font_size", 12)
	_room_status_lbl.add_theme_color_override("font_color", Color(0.62, 0.95, 0.72))
	rv.add_child(_room_status_lbl)


func _build_drawer_panel(root: Control, border_col: Color, w: float, h: float) -> PanelContainer:
	var pc: PanelContainer = _styled_panel(Color(0.06, 0.09, 0.16, 0.96), border_col)
	pc.set_anchors_preset(Control.PRESET_TOP_LEFT)
	pc.offset_left = 242
	pc.offset_top = 66
	pc.offset_right = 242 + w
	pc.offset_bottom = 66 + h
	pc.visible = false
	root.add_child(pc)
	return pc


func _drawer_header(title_txt: String, col: Color) -> HBoxContainer:
	var hb: HBoxContainer = HBoxContainer.new()
	var lbl: Label = Label.new()
	lbl.text = title_txt
	lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lbl.add_theme_font_size_override("font_size", 14)
	lbl.add_theme_color_override("font_color", col)
	hb.add_child(lbl)

	var xbtn: Button = _styled_button("X", Color(0.55, 0.20, 0.22))
	xbtn.custom_minimum_size = Vector2(30, 26)
	xbtn.add_theme_font_size_override("font_size", 12)
	xbtn.pressed.connect(func() -> void: _toggle_drawer("none"))
	hb.add_child(xbtn)
	return hb


func _toggle_drawer(drawer_id: String) -> void:
	if drawer_id == "none" or _active_drawer == drawer_id:
		_active_drawer = ""
	else:
		_active_drawer = drawer_id

	_hero_drawer.visible = (_active_drawer == "hero")
	_drop_drawer.visible = (_active_drawer == "drop")
	_room_drawer.visible = (_active_drawer == "room")
	_backdrop_btn.visible = (_active_drawer != "")


func _connect_network_signals() -> void:
	NetworkManager.room_joined.connect(func(_code: String, _id: int, _host: bool) -> void:
		_copy_code_btn.text = "Copy"
		_refresh_room_ui()
	)
	NetworkManager.room_updated.connect(func(_r: Dictionary) -> void:
		_refresh_room_ui()
	)
	NetworkManager.connection_error.connect(func(err_msg: String) -> void:
		_room_status_lbl.add_theme_color_override("font_color", Color(1.0, 0.42, 0.36))
		_room_status_lbl.text = "[!] " + err_msg
		_refresh_start_btn()
	)
	NetworkManager.disconnected_from_room.connect(func() -> void:
		_refresh_room_ui()
	)
	NetworkManager.match_started.connect(func(_seed: int, _r: Dictionary) -> void:
		get_tree().change_scene_to_file("res://src/world/match_scene.tscn")
	)


func _refresh_room_ui() -> void:
	if not NetworkManager.in_room:
		_copy_code_btn.visible = false
		_leave_room_btn.visible = false
		_room_status_lbl.add_theme_color_override("font_color", Color(0.75, 0.84, 0.95))
		_room_status_lbl.text = "Solo / Custom Room Ready"
		_room_pill_btn.text = "    ROOM: Solo"
		_squad_badge_lbl.text = "Solo Match Ready"
		_refresh_start_btn()
		return

	_copy_code_btn.visible = true
	_leave_room_btn.visible = true
	_code_input.text = NetworkManager.room_code

	var names_list: PackedStringArray = PackedStringArray()
	for p_var: Variant in NetworkManager.room_players:
		if p_var is Dictionary:
			var pd: Dictionary = p_var as Dictionary
			var tag: String = "[Host] " if bool(pd.get("is_host", false)) else ""
			names_list.append("%s%s" % [tag, String(pd.get("name", "Player"))])

	_room_status_lbl.add_theme_color_override("font_color", Color(0.42, 0.98, 0.62))
	_room_status_lbl.text = "Room: %s (%d জন যুক্ত)\nপ্লেয়ার: %s" % [
		NetworkManager.room_code,
		NetworkManager.room_players.size(),
		", ".join(names_list)
	]
	_room_pill_btn.text = "    %s (%d)" % [NetworkManager.room_code, NetworkManager.room_players.size()]
	_squad_badge_lbl.text = "Room %s • %d Players" % [NetworkManager.room_code, NetworkManager.room_players.size()]
	_refresh_start_btn()


func _refresh_start_btn() -> void:
	if _start_btn == null:
		return
	if not NetworkManager.in_room:
		_start_btn.disabled = false
		_start_btn.text = "   START"
	elif NetworkManager.is_host():
		_start_btn.disabled = false
		_start_btn.text = "   START (%d)" % maxi(1, NetworkManager.room_players.size())
	else:
		_start_btn.disabled = true
		_start_btn.text = "Waiting for Host..."


func _refresh_character_showcase() -> void:
	var cid: String = GameState.selected_character_id
	var cdata: Dictionary = GameState.get_selected_character()
	_showcase_rig.setup_character(cid, true)

	var short_name: String = String(cdata["name"]).split("•")[0].strip_edges()
	_char_title_lbl.text = short_name
	_skill_lbl.text = "%s (%ds) — %s" % [String(cdata["skill_name"]), int(cdata["cooldown"]), String(cdata["skill_desc"])]
	_hero_pill_btn.text = "    %s" % short_name


func _refresh_drop_zone_ui() -> void:
	var poi: Dictionary = GameState.get_poi_by_id(GameState.selected_drop_poi_id)
	_drop_title_lbl.text = "%s (%s)" % [String(poi["name"]), String(poi["tier"])]
	_drop_pill_btn.text = "    %s" % String(poi["name"])
	_map_preview.highlight_poi_id = String(poi["id"])
	_map_preview.queue_redraw()


func _on_cycle_quality() -> void:
	GameState.set_quality((GameState.current_quality + 1) % 3)
	_update_quality_btn_text()


func _update_quality_btn_text() -> void:
	var names: Array[String] = ["SMOOTH", "STANDARD", "ULTRA"]
	_quality_btn.text = names[GameState.current_quality]


func _on_toggle_touch_hud() -> void:
	GameState.force_mobile_hud = not GameState.force_mobile_hud
	_update_touch_btn_text()


func _update_touch_btn_text() -> void:
	_touch_toggle_btn.text = "Touch: ON" if GameState.is_mobile_controls_enabled() else "Touch: AUTO"


func _attach_lobby_icon(btn: Button, icon_name: String, col: Color) -> void:
	var ic: HudIcon = HudIcon.new(icon_name, col, Vector2(20, 20))
	ic.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	ic.offset_left = 10
	ic.offset_top = -10
	ic.offset_right = 30
	ic.offset_bottom = 10
	btn.add_child(ic)
	for st_name: String in ["normal", "hover"]:
		var sb: StyleBox = btn.get_theme_stylebox(st_name)
		if sb is StyleBoxFlat:
			var sbc: StyleBoxFlat = (sb as StyleBoxFlat).duplicate() as StyleBoxFlat
			sbc.content_margin_left = 34
			btn.add_theme_stylebox_override(st_name, sbc)


func _on_start_match() -> void:
	NetworkManager.save_config(_name_input.text, NetworkManager.DEFAULT_RELAY_URL)
	if NetworkManager.in_room:
		if NetworkManager.is_host():
			NetworkManager.request_start_online_match()
	else:
		NetworkManager.is_online_mode = false
		get_tree().change_scene_to_file("res://src/world/match_scene.tscn")


func _styled_panel(bg: Color, border: Color) -> PanelContainer:
	var pc: PanelContainer = PanelContainer.new()
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(10)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	pc.add_theme_stylebox_override("panel", sb)
	return pc


func _styled_button(txt: String, bg: Color) -> Button:
	var btn: Button = Button.new()
	btn.text = txt
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = bg.lightened(0.35)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(8)
	sb.content_margin_left = 8
	sb.content_margin_right = 8
	sb.content_margin_top = 5
	sb.content_margin_bottom = 5
	btn.add_theme_stylebox_override("normal", sb)
	var sb_h: StyleBoxFlat = sb.duplicate() as StyleBoxFlat
	sb_h.bg_color = bg.lightened(0.16)
	btn.add_theme_stylebox_override("hover", sb_h)
	return btn
