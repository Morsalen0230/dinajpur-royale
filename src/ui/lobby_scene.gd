extends Node3D
## Free Fire-style 3D Main Lobby Scene with Live Online Custom Room & Quick Match!
## - 3D Stage showcasing the Skinned FBX Hero + 3D AK-47 rotating on a glowing pedestal
## - Character & Active Skill selector
## - Dinajpur Bermuda Map Drop-Zone selector
## - Free Online Multiplayer Panel (Render `wss://` or Local `ws://`, Create Room Code, Join Room, Quick Match)

var _showcase_rig: CharacterRig
var _pedestal_pivot: Node3D
var _dragging_character: bool = false

var _char_title_lbl: Label
var _char_role_lbl: Label
var _skill_lbl: Label
var _glb_badge_lbl: Label
var _drop_title_lbl: Label
var _map_preview: MinimapWidget
var _quality_btn: Button
var _touch_toggle_btn: Button

# Online Room UI widgets
var _name_input: LineEdit
var _code_input: LineEdit
var _room_status_lbl: Label
var _copy_code_btn: Button
var _leave_room_btn: Button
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
		_pedestal_pivot.rotation.y += delta * 0.45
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
	env.background_color = Color(0.08, 0.11, 0.18)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.68, 0.74, 0.88)
	env.ambient_light_energy = 0.85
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
	rim_light.light_energy = 1.6
	rim_light.omni_range = 8.0
	add_child(rim_light)

	var cam: Camera3D = Camera3D.new()
	cam.position = Vector3(0.0, 1.26, 3.15)
	cam.rotation_degrees = Vector3(-5.0, 0.0, 0.0)
	cam.fov = 50.0
	cam.current = true
	add_child(cam)

	_pedestal_pivot = Node3D.new()
	_pedestal_pivot.position = Vector3(-0.22, 0.0, 0.0)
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
	bmat.albedo_color = Color(0.16, 0.20, 0.30)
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

	# Top Header Bar
	var top_bar: PanelContainer = _styled_panel(Color(0.06, 0.08, 0.14, 0.86), Color(1.0, 0.72, 0.18, 0.85))
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_left = 16
	top_bar.offset_top = 10
	top_bar.offset_right = -16
	top_bar.offset_bottom = 62
	root.add_child(top_bar)

	var top_hbox: HBoxContainer = HBoxContainer.new()
	top_hbox.add_theme_constant_override("separation", 12)
	top_bar.add_child(top_hbox)

	var brand: Label = Label.new()
	brand.text = "  BENGAL BATTLEGROUNDS"
	brand.add_theme_font_size_override("font_size", 20)
	brand.add_theme_color_override("font_color", Color(1.0, 0.82, 0.24))
	brand.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_hbox.add_child(brand)

	_quality_btn = _styled_button("", Color(0.16, 0.36, 0.58))
	_quality_btn.pressed.connect(_on_cycle_quality)
	_attach_lobby_icon(_quality_btn, "graphics", Color.WHITE)
	top_hbox.add_child(_quality_btn)
	_update_quality_btn_text()

	_touch_toggle_btn = _styled_button("", Color(0.22, 0.44, 0.34))
	_touch_toggle_btn.pressed.connect(_on_toggle_touch_hud)
	_attach_lobby_icon(_touch_toggle_btn, "touch", Color.WHITE)
	top_hbox.add_child(_touch_toggle_btn)
	_update_touch_btn_text()

	# Left Panel — Character Selector + Skill Card
	var left_panel: PanelContainer = _styled_panel(Color(0.07, 0.10, 0.17, 0.88), Color(0.95, 0.52, 0.18, 0.8))
	left_panel.position = Vector2(16, 74)
	left_panel.size = Vector2(342, 628)
	root.add_child(left_panel)

	var lvbox: VBoxContainer = VBoxContainer.new()
	lvbox.add_theme_constant_override("separation", 7)
	left_panel.add_child(lvbox)

	var sel_hdr: Label = Label.new()
	sel_hdr.text = "HERO"
	sel_hdr.add_theme_font_size_override("font_size", 14)
	sel_hdr.add_theme_color_override("font_color", Color(1.0, 0.78, 0.28))
	lvbox.add_child(sel_hdr)

	for cid: String in ["rocky", "tanha", "kabir", "arif"]:
		var cdata: Dictionary = GameState.characters[cid]
		var cbtn: Button = _styled_button("   " + String(cdata["name"]).split("•")[0].strip_edges(), (cdata["primary_color"] as Color).darkened(0.35))
		cbtn.custom_minimum_size = Vector2(0, 38)
		_attach_lobby_icon(cbtn, "user", Color.WHITE)
		cbtn.pressed.connect(func() -> void:
			GameState.selected_character_id = cid
			_refresh_character_showcase()
			NetworkManager.sync_lobby_selection()
		)
		lvbox.add_child(cbtn)

	lvbox.add_child(HSeparator.new())

	_char_title_lbl = Label.new()
	_char_title_lbl.add_theme_font_size_override("font_size", 18)
	_char_title_lbl.add_theme_color_override("font_color", Color.WHITE)
	lvbox.add_child(_char_title_lbl)

	_char_role_lbl = Label.new()
	_char_role_lbl.add_theme_font_size_override("font_size", 12)
	_char_role_lbl.add_theme_color_override("font_color", Color(0.72, 0.84, 0.98))
	lvbox.add_child(_char_role_lbl)

	_skill_lbl = Label.new()
	_skill_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_skill_lbl.add_theme_font_size_override("font_size", 13)
	_skill_lbl.add_theme_color_override("font_color", Color(0.95, 0.92, 0.65))
	lvbox.add_child(_skill_lbl)

	_glb_badge_lbl = Label.new()
	_glb_badge_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_glb_badge_lbl.add_theme_font_size_override("font_size", 12)
	_glb_badge_lbl.add_theme_color_override("font_color", Color(0.38, 0.95, 0.58))
	lvbox.add_child(_glb_badge_lbl)

	# Right Panel — Drop Zone + LIVE ONLINE CUSTOM ROOM + Start Match
	var right_panel: PanelContainer = _styled_panel(Color(0.07, 0.10, 0.17, 0.90), Color(0.25, 0.72, 0.98, 0.85))
	right_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	right_panel.offset_left = -454
	right_panel.offset_top = 74
	right_panel.offset_right = -16
	right_panel.offset_bottom = 706
	root.add_child(right_panel)

	var rvbox: VBoxContainer = VBoxContainer.new()
	rvbox.add_theme_constant_override("separation", 5)
	right_panel.add_child(rvbox)

	_drop_title_lbl = Label.new()
	_drop_title_lbl.add_theme_font_size_override("font_size", 14)
	_drop_title_lbl.add_theme_color_override("font_color", Color(0.45, 0.88, 1.0))
	rvbox.add_child(_drop_title_lbl)

	_map_preview = MinimapWidget.new()
	_map_preview.custom_minimum_size = Vector2(400, 128)
	_map_preview.show_full_map = false
	rvbox.add_child(_map_preview)

	var poi_grid: GridContainer = GridContainer.new()
	poi_grid.columns = 3
	poi_grid.add_theme_constant_override("h_separation", 4)
	poi_grid.add_theme_constant_override("v_separation", 4)
	rvbox.add_child(poi_grid)

	for poi: Dictionary in GameState.dinajpur_pois:
		var pid: String = String(poi["id"])
		var pbtn: Button = _styled_button(String(poi["name"]), Color(0.15, 0.22, 0.34))
		pbtn.custom_minimum_size = Vector2(130, 28)
		pbtn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		pbtn.clip_text = true
		pbtn.add_theme_font_size_override("font_size", 11)
		pbtn.pressed.connect(func() -> void:
			GameState.selected_drop_poi_id = pid
			_refresh_drop_zone_ui()
			NetworkManager.sync_lobby_selection()
		)
		poi_grid.add_child(pbtn)

	rvbox.add_child(HSeparator.new())

	# === LIVE ONLINE FRIENDS / CUSTOM ROOM SECTION ===
	var net_hdr: Label = Label.new()
	net_hdr.text = "ONLINE ROOM"
	net_hdr.add_theme_font_size_override("font_size", 14)
	net_hdr.add_theme_color_override("font_color", Color(1.0, 0.84, 0.25))
	rvbox.add_child(net_hdr)

	var cfg_row: HBoxContainer = HBoxContainer.new()
	cfg_row.add_theme_constant_override("separation", 8)
	rvbox.add_child(cfg_row)

	var name_ic: HudIcon = HudIcon.new("user", Color(0.75, 0.86, 1.0), Vector2(22, 22))
	cfg_row.add_child(name_ic)

	_name_input = LineEdit.new()
	_name_input.text = NetworkManager.player_name
	_name_input.placeholder_text = "আপনার নাম লিখুন"
	_name_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_name_input.custom_minimum_size = Vector2(180, 30)
	_name_input.add_theme_font_size_override("font_size", 13)
	cfg_row.add_child(_name_input)

	var create_row: HBoxContainer = HBoxContainer.new()
	create_row.add_theme_constant_override("separation", 6)
	rvbox.add_child(create_row)

	var create_btn: Button = _styled_button("   Create", Color(0.16, 0.54, 0.34))
	create_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	create_btn.clip_text = true
	create_btn.add_theme_font_size_override("font_size", 12)
	_attach_lobby_icon(create_btn, "room", Color.WHITE)
	create_btn.pressed.connect(func() -> void:
		_room_status_lbl.text = "Creating room..."
		NetworkManager.create_custom_room(_name_input.text, NetworkManager.DEFAULT_RELAY_URL)
	)
	create_row.add_child(create_btn)

	var quick_btn: Button = _styled_button("   Quick Match", Color(0.54, 0.32, 0.72))
	quick_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	quick_btn.clip_text = true
	quick_btn.add_theme_font_size_override("font_size", 12)
	_attach_lobby_icon(quick_btn, "skill", Color(1.0, 0.92, 0.45))
	quick_btn.pressed.connect(func() -> void:
		_room_status_lbl.text = "Matching..."
		NetworkManager.quick_match_online(_name_input.text, NetworkManager.DEFAULT_RELAY_URL)
	)
	create_row.add_child(quick_btn)

	var join_row: HBoxContainer = HBoxContainer.new()
	join_row.add_theme_constant_override("separation", 6)
	rvbox.add_child(join_row)

	_code_input = LineEdit.new()
	_code_input.placeholder_text = "Room Code (DINA-1234)"
	_code_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_code_input.custom_minimum_size = Vector2(130, 30)
	_code_input.add_theme_font_size_override("font_size", 13)
	join_row.add_child(_code_input)

	var join_btn: Button = _styled_button("Join Room", Color(0.18, 0.44, 0.76))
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
	rvbox.add_child(_room_status_lbl)

	var spacer: Control = Control.new()
	spacer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rvbox.add_child(spacer)

	_start_btn = _styled_button("   START", Color(0.92, 0.42, 0.10))
	_start_btn.custom_minimum_size = Vector2(0, 46)
	_start_btn.clip_text = true
	_start_btn.add_theme_font_size_override("font_size", 18)
	_attach_lobby_icon(_start_btn, "play", Color.WHITE)
	_start_btn.pressed.connect(_on_start_match)
	rvbox.add_child(_start_btn)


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
	_room_status_lbl.text = "Room: %s (%d জন যুক্ত) — বন্ধুদের কোড দিন!\nপ্লেয়ার: %s" % [
		NetworkManager.room_code,
		NetworkManager.room_players.size(),
		", ".join(names_list)
	]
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

	_char_title_lbl.text = String(cdata["name"]).split("•")[0].strip_edges()
	_char_role_lbl.text = ""
	_skill_lbl.text = "%s (%ds)" % [String(cdata["skill_name"]), int(cdata["cooldown"])]
	_glb_badge_lbl.text = ""


func _refresh_drop_zone_ui() -> void:
	var poi: Dictionary = GameState.get_poi_by_id(GameState.selected_drop_poi_id)
	_drop_title_lbl.text = "DROP ZONE: %s (%s)" % [String(poi["name"]), String(poi["tier"])]
	_map_preview.highlight_poi_id = String(poi["id"])
	_map_preview.queue_redraw()


func _on_cycle_quality() -> void:
	GameState.set_quality((GameState.current_quality + 1) % 3)
	_update_quality_btn_text()


func _update_quality_btn_text() -> void:
	var names: Array[String] = ["   SMOOTH", "   STANDARD", "   ULTRA"]
	_quality_btn.text = names[GameState.current_quality]


func _on_toggle_touch_hud() -> void:
	GameState.force_mobile_hud = not GameState.force_mobile_hud
	_update_touch_btn_text()


func _update_touch_btn_text() -> void:
	_touch_toggle_btn.text = "   Touch: ON" if GameState.is_mobile_controls_enabled() else "   Touch: AUTO"


func _attach_lobby_icon(btn: Button, icon_name: String, col: Color) -> void:
	var ic: HudIcon = HudIcon.new(icon_name, col, Vector2(20, 20))
	ic.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	ic.offset_left = 8
	ic.offset_top = -10
	ic.offset_right = 28
	ic.offset_bottom = 10
	btn.add_child(ic)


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
	sb.set_corner_radius_all(7)
	sb.content_margin_left = 8
	sb.content_margin_right = 8
	sb.content_margin_top = 5
	sb.content_margin_bottom = 5
	btn.add_theme_stylebox_override("normal", sb)

	var hover_sb: StyleBoxFlat = sb.duplicate() as StyleBoxFlat
	hover_sb.bg_color = bg.lightened(0.16)
	btn.add_theme_stylebox_override("hover", hover_sb)
	btn.add_theme_stylebox_override("pressed", hover_sb)
	btn.add_theme_color_override("font_color", Color.WHITE)
	return btn
