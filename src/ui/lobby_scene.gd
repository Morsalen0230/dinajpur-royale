extends Node3D
## Free Fire-style 3D Main Lobby Scene:
## - 3D Stage showcasing the real `nulla.glb` character rotating on a glowing pedestal
## - Character & Active Skill selector
## - Dinajpur Bermuda Map Drop-Zone selector with live radar preview
## - Graphics preset switcher (Smooth 2GB RAM / Standard / Ultra) + Start Match!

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


func _ready() -> void:
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	_build_3d_lobby_stage()
	_build_lobby_ui()
	_refresh_character_showcase()
	_refresh_drop_zone_ui()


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

	# Glowing Free Fire Gold/Cyan Lobby Pedestal (facing camera at PI!)
	_pedestal_pivot = Node3D.new()
	_pedestal_pivot.position = Vector3(-0.15, 0.0, 0.0)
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

	# Subtle Kantajew terracotta arch silhouette behind lobby stage
	var arch_mat: StandardMaterial3D = StandardMaterial3D.new()
	arch_mat.albedo_color = Color(0.45, 0.20, 0.16)
	arch_mat.roughness = 0.9
	for x_off: float in [-2.6, 2.3]:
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
	top_bar.offset_top = 12
	top_bar.offset_right = -16
	top_bar.offset_bottom = 66
	root.add_child(top_bar)

	var top_hbox: HBoxContainer = HBoxContainer.new()
	top_hbox.add_theme_constant_override("separation", 14)
	top_bar.add_child(top_hbox)

	var brand: Label = Label.new()
	brand.text = "  DINAJPUR ROYALE • দিনাজপুর ব্যাটল রয়্যাল"
	brand.add_theme_font_size_override("font_size", 21)
	brand.add_theme_color_override("font_color", Color(1.0, 0.82, 0.24))
	brand.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_hbox.add_child(brand)

	_quality_btn = _styled_button("", Color(0.16, 0.36, 0.58))
	_quality_btn.pressed.connect(_on_cycle_quality)
	top_hbox.add_child(_quality_btn)
	_update_quality_btn_text()

	_touch_toggle_btn = _styled_button("", Color(0.22, 0.44, 0.34))
	_touch_toggle_btn.pressed.connect(_on_toggle_touch_hud)
	top_hbox.add_child(_touch_toggle_btn)
	_update_touch_btn_text()

	# Left Panel — Character Selector + Skill Card
	var left_panel: PanelContainer = _styled_panel(Color(0.07, 0.10, 0.17, 0.88), Color(0.95, 0.52, 0.18, 0.8))
	left_panel.position = Vector2(18, 82)
	left_panel.size = Vector2(355, 540)
	root.add_child(left_panel)

	var lvbox: VBoxContainer = VBoxContainer.new()
	lvbox.add_theme_constant_override("separation", 8)
	left_panel.add_child(lvbox)

	var sel_hdr: Label = Label.new()
	sel_hdr.text = "CHARACTER & SKILL (ক্যারেক্টার বেছে নিন)"
	sel_hdr.add_theme_font_size_override("font_size", 15)
	sel_hdr.add_theme_color_override("font_color", Color(1.0, 0.78, 0.28))
	lvbox.add_child(sel_hdr)

	for cid: String in ["rocky", "tanha", "kabir", "arif"]:
		var cdata: Dictionary = GameState.characters[cid]
		var cbtn: Button = _styled_button(String(cdata["name"]), (cdata["primary_color"] as Color).darkened(0.35))
		cbtn.custom_minimum_size = Vector2(0, 42)
		cbtn.pressed.connect(func() -> void:
			GameState.selected_character_id = cid
			_refresh_character_showcase()
		)
		lvbox.add_child(cbtn)

	var sep: HSeparator = HSeparator.new()
	lvbox.add_child(sep)

	_char_title_lbl = Label.new()
	_char_title_lbl.add_theme_font_size_override("font_size", 20)
	_char_title_lbl.add_theme_color_override("font_color", Color.WHITE)
	lvbox.add_child(_char_title_lbl)

	_char_role_lbl = Label.new()
	_char_role_lbl.add_theme_font_size_override("font_size", 13)
	_char_role_lbl.add_theme_color_override("font_color", Color(0.72, 0.84, 0.98))
	lvbox.add_child(_char_role_lbl)

	_skill_lbl = Label.new()
	_skill_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_skill_lbl.add_theme_font_size_override("font_size", 14)
	_skill_lbl.add_theme_color_override("font_color", Color(0.95, 0.92, 0.65))
	lvbox.add_child(_skill_lbl)

	_glb_badge_lbl = Label.new()
	_glb_badge_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_glb_badge_lbl.add_theme_font_size_override("font_size", 12)
	_glb_badge_lbl.add_theme_color_override("font_color", Color(0.38, 0.95, 0.58))
	lvbox.add_child(_glb_badge_lbl)

	# Right Panel — Dinajpur Bermuda Map Drop Zone Picker + Start Match
	var right_panel: PanelContainer = _styled_panel(Color(0.07, 0.10, 0.17, 0.88), Color(0.25, 0.72, 0.98, 0.8))
	right_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	right_panel.offset_left = -415
	right_panel.offset_top = 82
	right_panel.offset_right = -18
	right_panel.offset_bottom = 698
	root.add_child(right_panel)

	var rvbox: VBoxContainer = VBoxContainer.new()
	rvbox.add_theme_constant_override("separation", 6)
	right_panel.add_child(rvbox)

	_drop_title_lbl = Label.new()
	_drop_title_lbl.add_theme_font_size_override("font_size", 15)
	_drop_title_lbl.add_theme_color_override("font_color", Color(0.45, 0.88, 1.0))
	rvbox.add_child(_drop_title_lbl)

	_map_preview = MinimapWidget.new()
	_map_preview.custom_minimum_size = Vector2(365, 195)
	_map_preview.show_full_map = false
	rvbox.add_child(_map_preview)

	var poi_grid: GridContainer = GridContainer.new()
	poi_grid.columns = 2
	poi_grid.add_theme_constant_override("h_separation", 6)
	poi_grid.add_theme_constant_override("v_separation", 5)
	rvbox.add_child(poi_grid)

	for poi: Dictionary in GameState.dinajpur_pois:
		var pid: String = String(poi["id"])
		var pbtn: Button = _styled_button(String(poi["name"]), Color(0.15, 0.22, 0.34))
		pbtn.custom_minimum_size = Vector2(180, 34)
		pbtn.add_theme_font_size_override("font_size", 13)
		pbtn.pressed.connect(func() -> void:
			GameState.selected_drop_poi_id = pid
			_refresh_drop_zone_ui()
		)
		poi_grid.add_child(pbtn)

	var spacer: Control = Control.new()
	spacer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rvbox.add_child(spacer)

	var start_btn: Button = _styled_button("START MATCH • খেলা শুরু করুন ▶", Color(0.92, 0.42, 0.10))
	start_btn.custom_minimum_size = Vector2(0, 56)
	start_btn.add_theme_font_size_override("font_size", 20)
	start_btn.pressed.connect(_on_start_match)
	rvbox.add_child(start_btn)


func _refresh_character_showcase() -> void:
	var cid: String = GameState.selected_character_id
	var cdata: Dictionary = GameState.get_selected_character()
	_showcase_rig.setup_character(cid, true)

	_char_title_lbl.text = String(cdata["name"])
	_char_role_lbl.text = String(cdata["role"])
	_skill_lbl.text = "★ Active Skill: %s\n%s (Cooldown: %ds)" % [
		String(cdata["skill_name"]),
		String(cdata["skill_desc"]),
		int(cdata["cooldown"])
	]

	var glb_path: String = GameState.resolve_character_glb_path(cid)
	if _showcase_rig.using_custom_glb:
		_glb_badge_lbl.text = "✓ Skinned 3D FBX + 6 Mixamo Animations Active!\n(Idle/Aim, Firing Rifle, Walk, Run Forward, Swimming, Death)"
	else:
		_glb_badge_lbl.text = "Using Procedural 3D Rig (assets/characters/-এ .glb রাখুন)"


func _refresh_drop_zone_ui() -> void:
	var poi: Dictionary = GameState.get_poi_by_id(GameState.selected_drop_poi_id)
	_drop_title_lbl.text = "DROP ZONE: %s (%s)" % [String(poi["name"]), String(poi["tier"])]
	_map_preview.highlight_poi_id = String(poi["id"])
	_map_preview.queue_redraw()


func _on_cycle_quality() -> void:
	GameState.set_quality((GameState.current_quality + 1) % 3)
	_update_quality_btn_text()


func _update_quality_btn_text() -> void:
	var names: Array[String] = ["Graphics: SMOOTH (2GB RAM)", "Graphics: STANDARD", "Graphics: ULTRA"]
	_quality_btn.text = names[GameState.current_quality]


func _on_toggle_touch_hud() -> void:
	GameState.force_mobile_hud = not GameState.force_mobile_hud
	_update_touch_btn_text()


func _update_touch_btn_text() -> void:
	_touch_toggle_btn.text = "Mobile Touch HUD: ON" if GameState.is_mobile_controls_enabled() else "Mobile Touch HUD: AUTO (PC)"


func _on_start_match() -> void:
	get_tree().change_scene_to_file("res://src/world/match_scene.tscn")


func _styled_panel(bg: Color, border: Color) -> PanelContainer:
	var pc: PanelContainer = PanelContainer.new()
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(10)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 10
	sb.content_margin_bottom = 10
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
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	btn.add_theme_stylebox_override("normal", sb)

	var hover_sb: StyleBoxFlat = sb.duplicate() as StyleBoxFlat
	hover_sb.bg_color = bg.lightened(0.16)
	btn.add_theme_stylebox_override("hover", hover_sb)
	btn.add_theme_stylebox_override("pressed", hover_sb)
	btn.add_theme_color_override("font_color", Color.WHITE)
	return btn
