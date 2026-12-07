extends Node3D
## Main Battle Royale Match Scene on the Dinajpur 3D Map:
## Spawns DinajpurMap, SafeZone, PlayerController, AI Survivors, Minimap,
## Mobile Touch HUD + PC HUD, Killfeed, and #1 BOOYAH Victory Screen.

var map_node: DinajpurMap
var safe_zone: SafeZone
var player: PlayerController

var _sun: DirectionalLight3D
var _world_env: WorldEnvironment
var _match_ended: bool = false
var _initial_total_players: int = 16
var _remote_players: Dictionary = {} # peer_id (int) -> RemotePlayer
var _bots_by_id: Dictionary = {}     # bot_id (int) -> BotEnemy
var _net_state_accum: float = 0.0
var _host_bots_accum: float = 0.0
var _host_zone_accum: float = 0.0

# HUD elements
var _minimap: MinimapWidget
var _full_map_modal: PanelContainer
var _full_map_widget: MinimapWidget
var _alive_lbl: Label
var _kills_lbl: Label
var _zone_lbl: Label
var _banner_lbl: Label
var _killfeed_lbl: Label
var _hp_bar: ProgressBar
var _hp_lbl: Label
var _armor_bar: ProgressBar
var _wep1_btn: Button
var _wep2_btn: Button
var _wep3_btn: Button
var _holster_btn: Button
var _crouch_btn: Button
var _mob_crouch_btn: Button
var _mob_sprint_btn: Button
var _mob_holster_btn: Button
var _mob_wep_btn: Button
var _medkit_btn: Button
var _skill_btn: Button
var _crosshair_box: Control
var _joystick: TouchJoystick
var _mobile_layer: Control
var _result_modal: PanelContainer
var _result_title: Label
var _result_stats: Label

var _look_touch_idx: int = -1
var _banner_timer: float = 4.5
var _last_crosshair_locked: bool = false


func _ready() -> void:
	GameState.apply_viewport_render_scale()
	_setup_lighting_and_sky()

	map_node = DinajpurMap.new()
	add_child(map_node)

	safe_zone = SafeZone.new()
	add_child(safe_zone)

	player = PlayerController.new()
	if NetworkManager.is_online_mode:
		player.display_name = NetworkManager.player_name
	add_child(player)

	var drop_poi: Dictionary = GameState.get_poi_by_id(GameState.selected_drop_poi_id)
	var drop_offset_x: float = float((NetworkManager.my_peer_id % 5) - 2) * 3.8 if NetworkManager.is_online_mode else 0.0
	player.start_skydive_at((drop_poi["pos"] as Vector3) + Vector3(drop_offset_x, 0.0, 0.0))

	if NetworkManager.is_online_mode:
		_spawn_online_friends()
	_spawn_dinajpur_bots()
	_build_battle_hud()
	_connect_signals()
	_refresh_all_hud()

	if not GameState.is_mobile_controls_enabled():
		Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)


func _process(delta: float) -> void:
	if _banner_timer > 0.0:
		_banner_timer -= delta
		if _banner_timer <= 0.0 and _banner_lbl != null:
			_banner_lbl.visible = false

	if _zone_lbl != null and safe_zone != null:
		var outside: bool = player != null and player.is_alive and not safe_zone.is_inside_zone(player.global_position)
		if outside and GameState.test_mode_zone_immunity:
			_zone_lbl.text = "টেস্ট মোড (জোনে মৃত্যু বন্ধ) | " + safe_zone.get_status_text()
			_zone_lbl.add_theme_color_override("font_color", Color(1.0, 0.84, 0.28))
		else:
			_zone_lbl.text = ("[!] জোনের বাইরে! ভেতরে যান! | " if outside else "") + safe_zone.get_status_text()
			_zone_lbl.add_theme_color_override("font_color", Color(1.0, 0.32, 0.28) if outside else Color(0.58, 0.88, 1.0))

	if player != null and player.is_alive:
		if _joystick != null and _mobile_layer != null and _mobile_layer.visible:
			player.mobile_move_vec = _joystick.output_vector
		else:
			player.mobile_move_vec = Vector2.ZERO

	if _crosshair_box != null and player != null:
		if player.is_target_locked != _last_crosshair_locked:
			_last_crosshair_locked = player.is_target_locked
			_crosshair_box.queue_redraw()

	if Input.is_action_just_pressed("toggle_map"):
		_toggle_full_map()

	if NetworkManager.is_online_mode:
		_process_network_sync(delta)


func _setup_lighting_and_sky() -> void:
	var sky_mat: ProceduralSkyMaterial = ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.18, 0.48, 0.86)
	sky_mat.sky_horizon_color = Color(0.68, 0.84, 0.96)
	sky_mat.ground_horizon_color = Color(0.58, 0.72, 0.80)
	sky_mat.ground_bottom_color = Color(0.22, 0.32, 0.26)
	sky_mat.sun_angle_max = 28.0
	var sky: Sky = Sky.new()
	sky.sky_material = sky_mat

	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 0.65
	env.ambient_light_color = Color(0.80, 0.85, 0.92)
	env.ambient_light_energy = 0.95
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC

	if GameState.current_quality == GameState.QualityPreset.ULTRA:
		env.fog_enabled = true
		env.fog_light_color = Color(0.68, 0.82, 0.95)
		env.fog_density = 0.0014

	_world_env = WorldEnvironment.new()
	_world_env.environment = env
	add_child(_world_env)

	_sun = DirectionalLight3D.new()
	_sun.rotation_degrees = Vector3(-46.0, 38.0, 0.0)
	_sun.light_color = Color(1.0, 0.96, 0.88)
	_sun.light_energy = 1.25
	_sun.shadow_enabled = (GameState.current_quality != GameState.QualityPreset.SMOOTH)
	_sun.directional_shadow_max_distance = 48.0
	add_child(_sun)


func _spawn_online_friends() -> void:
	for p_var: Variant in NetworkManager.room_players:
		if not (p_var is Dictionary):
			continue
		var pd: Dictionary = p_var as Dictionary
		var pid: int = int(pd.get("id", 0))
		if pid <= 0 or pid == NetworkManager.my_peer_id:
			continue
		var p_poi_id: String = String(pd.get("drop_poi", "kantajew"))
		var p_poi_pos: Vector3 = GameState.get_poi_by_id(p_poi_id)["pos"] as Vector3
		var start_p: Vector3 = p_poi_pos + Vector3(float((pid % 5) - 2) * 3.8, 44.0, 16.0)
		var rp: RemotePlayer = RemotePlayer.new()
		rp.setup_remote(pid, String(pd.get("name", "Friend_%d" % pid)), String(pd.get("char_id", "rocky")), start_p)
		add_child(rp)
		_remote_players[pid] = rp


func _spawn_dinajpur_bots() -> void:
	var bot_names: Array[String] = [
		"Bot_Kantajew", "Bot_Rajbari", "Bot_Ramsagar", "Bot_HSTU",
		"Bot_Barapukuria", "Bot_Swapnapuri", "Bot_BoroMath", "Bot_Birganj",
		"Bot_Parbatipur", "Bot_Setabganj", "Bot_Phulbari", "Bot_Biral",
		"Bot_Kaharole", "Bot_Chirirbandar", "Bot_Hakimpur"
	]
	var char_ids: Array[String] = ["rocky", "tanha", "kabir", "arif"]
	var human_count: int = maxi(1, NetworkManager.room_players.size()) if NetworkManager.is_online_mode else 1
	var max_total: int = 9 if GameState.current_quality == GameState.QualityPreset.SMOOTH else 12
	var bot_count: int = maxi(0, mini(bot_names.size(), max_total - human_count))
	_initial_total_players = human_count + bot_count

	var rng: RandomNumberGenerator = RandomNumberGenerator.new()
	if NetworkManager.is_online_mode:
		rng.seed = NetworkManager.match_seed + 999
	else:
		rng.randomize()

	var puppet_mode: bool = NetworkManager.is_online_mode and (not NetworkManager.is_host())

	for i: int in range(bot_count):
		var poi: Dictionary = GameState.dinajpur_pois[i % GameState.dinajpur_pois.size()]
		var base: Vector3 = poi["pos"] as Vector3
		var ang: float = rng.randf_range(0.0, TAU)
		var dist: float = rng.randf_range(14.0, 28.0)
		var raw_x: float = clampf(base.x + cos(ang) * dist, -155.0, 155.0)
		var raw_z: float = clampf(base.z + sin(ang) * dist, -155.0, 155.0)
		var player_drop: Vector3 = (GameState.get_poi_by_id(GameState.selected_drop_poi_id)["pos"] as Vector3)
		if Vector2(raw_x, raw_z).distance_to(Vector2(player_drop.x, player_drop.z)) < 18.0:
			raw_x += 22.0
			raw_z -= 18.0
		var sp: Vector3 = map_node.find_dry_land_pos(raw_x, raw_z, 1.2)

		var bot: BotEnemy = BotEnemy.new()
		bot.setup_bot(bot_names[i], char_ids[i % char_ids.size()], sp, safe_zone, i, puppet_mode)
		bot.bot_eliminated.connect(_on_any_bot_eliminated)
		add_child(bot)
		_bots_by_id[i] = bot


func _build_battle_hud() -> void:
	var canvas: CanvasLayer = CanvasLayer.new()
	add_child(canvas)

	var root: Control = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	canvas.add_child(root)

	# 1. Mobile Right-Half Camera Touch-Look Area (behind buttons)
	var look_pad: Control = Control.new()
	look_pad.anchor_left = 0.42
	look_pad.anchor_top = 0.12
	look_pad.anchor_right = 1.0
	look_pad.anchor_bottom = 1.0
	look_pad.mouse_filter = Control.MOUSE_FILTER_PASS if GameState.is_mobile_controls_enabled() else Control.MOUSE_FILTER_IGNORE
	look_pad.gui_input.connect(_on_look_pad_input)
	root.add_child(look_pad)

	var is_mob: bool = GameState.is_mobile_controls_enabled()

	# 2. Top-Left Minimap + Zone Status (sleek compact size on Mobile so center view is wide open!)
	_minimap = MinimapWidget.new()
	_minimap.position = Vector2(12, 12)
	_minimap.size = Vector2(132, 132) if is_mob else Vector2(174, 174)
	_minimap.player_ref = player
	_minimap.safe_zone_ref = safe_zone
	_minimap.gui_input.connect(func(ev: InputEvent) -> void:
		if ev is InputEventMouseButton and (ev as InputEventMouseButton).pressed:
			_toggle_full_map()
	)
	root.add_child(_minimap)

	_zone_lbl = Label.new()
	_zone_lbl.position = Vector2(12, 148 if is_mob else 192)
	_zone_lbl.add_theme_font_size_override("font_size", 12 if is_mob else 14)
	_zone_lbl.add_theme_color_override("font_color", Color(0.58, 0.88, 1.0))
	root.add_child(_zone_lbl)

	# 3. Top-Center Drop Banner & Killfeed
	var drop_poi: Dictionary = GameState.get_poi_by_id(GameState.selected_drop_poi_id)
	_banner_lbl = Label.new()
	_banner_lbl.text = "প্যারাসুট ড্রপ: %s\n(WASD / Joystick দিয়ে ল্যান্ডিং ঠিক করুন)" % String(drop_poi["name"])
	_banner_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_banner_lbl.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_banner_lbl.offset_top = 18
	_banner_lbl.offset_bottom = 72
	_banner_lbl.add_theme_font_size_override("font_size", 19)
	_banner_lbl.add_theme_color_override("font_color", Color(1.0, 0.88, 0.25))
	root.add_child(_banner_lbl)

	_killfeed_lbl = Label.new()
	_killfeed_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_killfeed_lbl.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_killfeed_lbl.offset_top = 74
	_killfeed_lbl.offset_bottom = 104
	_killfeed_lbl.add_theme_font_size_override("font_size", 15)
	_killfeed_lbl.add_theme_color_override("font_color", Color(1.0, 0.56, 0.28))
	root.add_child(_killfeed_lbl)

	# 4. Top-Right ALIVE, KILLS & Weapon Slots (Free Fire layout!)
	var tr_vbox: VBoxContainer = VBoxContainer.new()
	tr_vbox.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	tr_vbox.offset_left = -182 if is_mob else -245
	tr_vbox.offset_top = 12
	tr_vbox.offset_right = -12
	tr_vbox.offset_bottom = 220
	tr_vbox.add_theme_constant_override("separation", 5)
	root.add_child(tr_vbox)

	var score_hbox: HBoxContainer = HBoxContainer.new()
	score_hbox.add_theme_constant_override("separation", 8)
	tr_vbox.add_child(score_hbox)

	_alive_lbl = _badge_label("ALIVE: 16", Color(0.90, 0.36, 0.14))
	score_hbox.add_child(_alive_lbl)
	_kills_lbl = _badge_label("KILLS: 0", Color(0.18, 0.24, 0.36))
	score_hbox.add_child(_kills_lbl)

	var lobby_btn: Button = _hud_btn("", Color(0.25, 0.28, 0.36))
	lobby_btn.custom_minimum_size = Vector2(40, 34)
	_attach_icon_to_btn(lobby_btn, "lobby", Color.WHITE, Vector2(22, 22), true)
	lobby_btn.pressed.connect(_go_to_lobby)
	score_hbox.add_child(lobby_btn)

	_wep1_btn = _hud_btn("1: AK", Color(0.22, 0.30, 0.44))
	_wep1_btn.custom_minimum_size = Vector2(145 if is_mob else 215, 30 if is_mob else 34)
	_attach_icon_to_btn(_wep1_btn, "gun", Color(1.0, 0.85, 0.35), Vector2(18, 18), false)
	_wep1_btn.pressed.connect(func() -> void: player.switch_weapon_slot(0))
	tr_vbox.add_child(_wep1_btn)

	_wep2_btn = _hud_btn("2: UMP", Color(0.16, 0.22, 0.32))
	_wep2_btn.custom_minimum_size = Vector2(145 if is_mob else 215, 30 if is_mob else 34)
	_attach_icon_to_btn(_wep2_btn, "gun", Color(0.55, 0.85, 1.0), Vector2(18, 18), false)
	_wep2_btn.pressed.connect(func() -> void: player.switch_weapon_slot(1))
	tr_vbox.add_child(_wep2_btn)

	_wep3_btn = _hud_btn("3: M1887", Color(0.16, 0.20, 0.28))
	_wep3_btn.custom_minimum_size = Vector2(145 if is_mob else 215, 30 if is_mob else 34)
	_attach_icon_to_btn(_wep3_btn, "gun", Color(0.95, 0.62, 0.65), Vector2(18, 18), false)
	_wep3_btn.pressed.connect(func() -> void: player.switch_weapon_slot(2))
	tr_vbox.add_child(_wep3_btn)

	_holster_btn = _hud_btn("" if is_mob else "খালি হাত [G]", Color(0.55, 0.34, 0.14))
	_holster_btn.custom_minimum_size = Vector2(145 if is_mob else 235, 32 if is_mob else 34)
	_holster_btn.visible = not is_mob
	_holster_btn.pressed.connect(func() -> void: player.toggle_gun_holster())
	tr_vbox.add_child(_holster_btn)

	_crouch_btn = _hud_btn("" if is_mob else "বসুন [C]", Color(0.18, 0.40, 0.44))
	_crouch_btn.custom_minimum_size = Vector2(145 if is_mob else 235, 32 if is_mob else 34)
	_crouch_btn.visible = not is_mob
	_crouch_btn.pressed.connect(func() -> void: player.toggle_crouch())
	tr_vbox.add_child(_crouch_btn)

	# 5. Center Crosshair (Red when locked onto enemy!)
	_crosshair_box = Control.new()
	_crosshair_box.set_anchors_preset(Control.PRESET_CENTER)
	_crosshair_box.offset_left = -24
	_crosshair_box.offset_top = -24
	_crosshair_box.offset_right = 24
	_crosshair_box.offset_bottom = 24
	_crosshair_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_crosshair_box.draw.connect(_draw_crosshair)
	root.add_child(_crosshair_box)

	# 6. Bottom-Center HP + Armor Bar + Quick Skill/Medkit Strip (Slim & sleek on Mobile!)
	var bot_panel: PanelContainer = _panel(Color(0.05, 0.08, 0.14, 0.78), Color(1.0, 0.78, 0.22, 0.70))
	bot_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	bot_panel.offset_left = -168 if is_mob else -220
	bot_panel.offset_top = -94 if is_mob else -98
	bot_panel.offset_right = 168 if is_mob else 220
	bot_panel.offset_bottom = -8
	root.add_child(bot_panel)

	var bvbox: VBoxContainer = VBoxContainer.new()
	bvbox.add_theme_constant_override("separation", 4)
	bot_panel.add_child(bvbox)

	var quick_hbox: HBoxContainer = HBoxContainer.new()
	quick_hbox.add_theme_constant_override("separation", 10)
	bvbox.add_child(quick_hbox)

	_medkit_btn = _hud_btn(" (2)" if is_mob else "+Medkit (2) [H]", Color(0.16, 0.56, 0.28))
	_medkit_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_attach_icon_to_btn(_medkit_btn, "medkit", Color.WHITE, Vector2(20, 20), false)
	_medkit_btn.pressed.connect(func() -> void: player.use_medkit())
	quick_hbox.add_child(_medkit_btn)

	_skill_btn = _hud_btn("" if is_mob else "* Skill Ready [E]", Color(0.78, 0.44, 0.12))
	_skill_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_attach_icon_to_btn(_skill_btn, "skill", Color(1.0, 0.92, 0.45), Vector2(20, 20), false)
	_skill_btn.pressed.connect(func() -> void: player.activate_skill())
	quick_hbox.add_child(_skill_btn)

	_armor_bar = ProgressBar.new()
	_armor_bar.max_value = 100
	_armor_bar.show_percentage = false
	_armor_bar.custom_minimum_size = Vector2(0, 8)
	bvbox.add_child(_armor_bar)

	_hp_bar = ProgressBar.new()
	_hp_bar.max_value = 200
	_hp_bar.show_percentage = false
	_hp_bar.custom_minimum_size = Vector2(0, 18)
	var hp_fill: StyleBoxFlat = StyleBoxFlat.new()
	hp_fill.bg_color = Color(0.95, 0.86, 0.22)
	hp_fill.set_corner_radius_all(4)
	_hp_bar.add_theme_stylebox_override("fill", hp_fill)
	bvbox.add_child(_hp_bar)

	_hp_lbl = Label.new()
	_hp_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hp_lbl.add_theme_font_size_override("font_size", 12)
	bvbox.add_child(_hp_lbl)

	# 7. Mobile Free Fire Virtual Joystick + Action Buttons Layer
	_mobile_layer = Control.new()
	_mobile_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_mobile_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_mobile_layer.visible = GameState.is_mobile_controls_enabled()
	root.add_child(_mobile_layer)

	_joystick = TouchJoystick.new()
	_joystick.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joystick.offset_left = 26
	_joystick.offset_top = -196
	_joystick.offset_right = 192
	_joystick.offset_bottom = -30
	_mobile_layer.add_child(_joystick)

	# Dedicated Left-Side Sprint Toggle Icon Button (above joystick)
	_mob_sprint_btn = _icon_circle_btn("sprint", Color(0.18, 0.46, 0.68), Color.WHITE, Vector2(60, 60))
	_mob_sprint_btn.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_mob_sprint_btn.offset_left = 78
	_mob_sprint_btn.offset_top = -268
	_mob_sprint_btn.offset_right = 138
	_mob_sprint_btn.offset_bottom = -208
	_mob_sprint_btn.pressed.connect(func() -> void:
		player.mobile_sprinting = not player.mobile_sprinting
		_refresh_weapon_hud()
	)
	_enable_multitouch_on_btn(_mob_sprint_btn)
	_mobile_layer.add_child(_mob_sprint_btn)

	# Big Free Fire Right-Side Icon Action Cluster (Zero text clutter!)
	var fire_btn: Button = _icon_circle_btn("fire", Color(0.92, 0.30, 0.10), Color.WHITE, Vector2(98, 98))
	fire_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	fire_btn.offset_left = -208
	fire_btn.offset_top = -182
	fire_btn.offset_right = -110
	fire_btn.offset_bottom = -84
	fire_btn.button_down.connect(func() -> void: player.mobile_firing = true)
	fire_btn.button_up.connect(func() -> void: player.mobile_firing = false)
	_enable_multitouch_on_btn(fire_btn, true)
	_mobile_layer.add_child(fire_btn)

	var scope_btn: Button = _icon_circle_btn("scope", Color(0.18, 0.38, 0.64), Color.WHITE, Vector2(64, 64))
	scope_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	scope_btn.offset_left = -88
	scope_btn.offset_top = -274
	scope_btn.offset_right = -24
	scope_btn.offset_bottom = -210
	scope_btn.pressed.connect(func() -> void: player.toggle_scope())
	_enable_multitouch_on_btn(scope_btn)
	_mobile_layer.add_child(scope_btn)

	var jump_btn: Button = _icon_circle_btn("jump", Color(0.20, 0.50, 0.36), Color.WHITE, Vector2(64, 64))
	jump_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	jump_btn.offset_left = -88
	jump_btn.offset_top = -198
	jump_btn.offset_right = -24
	jump_btn.offset_bottom = -134
	jump_btn.pressed.connect(func() -> void: player.trigger_jump())
	_enable_multitouch_on_btn(jump_btn)
	_mobile_layer.add_child(jump_btn)

	_mob_crouch_btn = _icon_circle_btn("sit", Color(0.24, 0.32, 0.46), Color.WHITE, Vector2(64, 64))
	_mob_crouch_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_mob_crouch_btn.offset_left = -88
	_mob_crouch_btn.offset_top = -122
	_mob_crouch_btn.offset_right = -24
	_mob_crouch_btn.offset_bottom = -58
	_mob_crouch_btn.pressed.connect(func() -> void: player.toggle_crouch())
	_enable_multitouch_on_btn(_mob_crouch_btn)
	_mobile_layer.add_child(_mob_crouch_btn)

	var reload_btn: Button = _icon_circle_btn("reload", Color(0.46, 0.34, 0.16), Color.WHITE, Vector2(60, 60))
	reload_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	reload_btn.offset_left = -190
	reload_btn.offset_top = -258
	reload_btn.offset_right = -130
	reload_btn.offset_bottom = -198
	reload_btn.pressed.connect(func() -> void: player.start_reload())
	_enable_multitouch_on_btn(reload_btn)
	_mobile_layer.add_child(reload_btn)

	_mob_holster_btn = _icon_circle_btn("fist", Color(0.55, 0.34, 0.14), Color.WHITE, Vector2(56, 56))
	_mob_holster_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_mob_holster_btn.offset_left = -268
	_mob_holster_btn.offset_top = -152
	_mob_holster_btn.offset_right = -212
	_mob_holster_btn.offset_bottom = -96
	_mob_holster_btn.pressed.connect(func() -> void: player.toggle_gun_holster())
	_enable_multitouch_on_btn(_mob_holster_btn)
	_mobile_layer.add_child(_mob_holster_btn)

	_mob_wep_btn = _icon_circle_btn("gun", Color(0.22, 0.34, 0.52), Color(1.0, 0.85, 0.30), Vector2(56, 56))
	_mob_wep_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_mob_wep_btn.offset_left = -268
	_mob_wep_btn.offset_top = -220
	_mob_wep_btn.offset_right = -212
	_mob_wep_btn.offset_bottom = -164
	_mob_wep_btn.pressed.connect(func() -> void: player.switch_weapon_slot((player.active_slot + 1) % player.weapon_slots.size()))
	_enable_multitouch_on_btn(_mob_wep_btn)
	_mobile_layer.add_child(_mob_wep_btn)

	# 8. Fullscreen Dinajpur Bermuda Map Modal (Press M or Tap Minimap)
	_full_map_modal = _panel(Color(0.05, 0.08, 0.14, 0.94), Color(1.0, 0.78, 0.25))
	_full_map_modal.set_anchors_preset(Control.PRESET_CENTER)
	_full_map_modal.offset_left = -280
	_full_map_modal.offset_top = -275
	_full_map_modal.offset_right = 280
	_full_map_modal.offset_bottom = 275
	_full_map_modal.visible = false
	root.add_child(_full_map_modal)

	var fmv: VBoxContainer = VBoxContainer.new()
	_full_map_modal.add_child(fmv)
	var fmh: HBoxContainer = HBoxContainer.new()
	fmv.add_child(fmh)
	var fmt: Label = Label.new()
	fmt.text = "ম্যাপ [M]"
	fmt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	fmt.add_theme_color_override("font_color", Color(1.0, 0.84, 0.28))
	fmh.add_child(fmt)
	var close_m: Button = _hud_btn("X Close", Color(0.65, 0.20, 0.20))
	close_m.pressed.connect(_toggle_full_map)
	fmh.add_child(close_m)

	_full_map_widget = MinimapWidget.new()
	_full_map_widget.custom_minimum_size = Vector2(520, 480)
	_full_map_widget.show_full_map = true
	_full_map_widget.player_ref = player
	_full_map_widget.safe_zone_ref = safe_zone
	fmv.add_child(_full_map_widget)

	# 9. #1 BOOYAH! / Match End Result Overlay
	_result_modal = _panel(Color(0.06, 0.08, 0.15, 0.95), Color(1.0, 0.78, 0.18))
	_result_modal.set_anchors_preset(Control.PRESET_CENTER)
	_result_modal.offset_left = -250
	_result_modal.offset_top = -175
	_result_modal.offset_right = 250
	_result_modal.offset_bottom = 175
	_result_modal.visible = false
	root.add_child(_result_modal)

	var rv: VBoxContainer = VBoxContainer.new()
	rv.alignment = BoxContainer.ALIGNMENT_CENTER
	rv.add_theme_constant_override("separation", 14)
	_result_modal.add_child(rv)

	_result_title = Label.new()
	_result_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_result_title.add_theme_font_size_override("font_size", 32)
	rv.add_child(_result_title)

	_result_stats = Label.new()
	_result_stats.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_result_stats.add_theme_font_size_override("font_size", 17)
	rv.add_child(_result_stats)

	var rh: HBoxContainer = HBoxContainer.new()
	rh.alignment = BoxContainer.ALIGNMENT_CENTER
	rh.add_theme_constant_override("separation", 16)
	rv.add_child(rh)

	var again_btn: Button = _hud_btn("আবার খেলুন (Play Again)", Color(0.90, 0.44, 0.12))
	again_btn.custom_minimum_size = Vector2(195, 46)
	again_btn.visible = not NetworkManager.is_online_mode
	again_btn.pressed.connect(func() -> void: get_tree().reload_current_scene())
	rh.add_child(again_btn)

	var back_btn: Button = _hud_btn("লবিতে যান (Lobby)", Color(0.20, 0.36, 0.58))
	back_btn.custom_minimum_size = Vector2(175, 46)
	back_btn.pressed.connect(_go_to_lobby)
	rh.add_child(back_btn)


func _connect_signals() -> void:
	player.stats_updated.connect(_refresh_all_hud)
	player.weapon_updated.connect(_refresh_weapon_hud)
	player.skill_updated.connect(_refresh_skill_hud)
	player.parachute_landed.connect(func() -> void:
		_banner_lbl.text = "ল্যান্ডিং সফল! টিকে থাকুন!"
		_banner_lbl.visible = true
		_banner_timer = 2.4
	)
	player.kill_scored.connect(func(vname: String, wname: String) -> void:
		_killfeed_lbl.text = "YOU [%s] eliminated %s!" % [wname, vname]
		_refresh_all_hud()
	)
	player.player_eliminated.connect(_on_player_eliminated)
	player.net_action_triggered.connect(func(act: String, extra: Dictionary) -> void:
		if NetworkManager.is_online_mode:
			var payload: Dictionary = extra.duplicate()
			payload["act"] = act
			NetworkManager.send_event("p_act", payload)
	)

	if NetworkManager.is_online_mode:
		NetworkManager.packet_received.connect(_on_network_packet)
		NetworkManager.peer_left.connect(_on_online_peer_left)


func _on_any_bot_eliminated(victim: String, killer: String) -> void:
	if killer != "YOU":
		_killfeed_lbl.text = "%s eliminated %s" % [killer, victim]
	call_deferred("_check_alive_and_victory")


func _check_alive_and_victory() -> void:
	if _match_ended:
		return
	var alive_bots: int = 0
	for b: Node in get_tree().get_nodes_in_group("bots"):
		if is_instance_valid(b) and bool(b.get("is_alive")):
			alive_bots += 1
	var alive_remotes: int = 0
	for rp_val: Variant in _remote_players.values():
		var rp: RemotePlayer = rp_val as RemotePlayer
		if is_instance_valid(rp) and rp.is_alive:
			alive_remotes += 1

	var total_alive: int = alive_bots + alive_remotes + (1 if player.is_alive else 0)
	_alive_lbl.text = "ALIVE: %d" % total_alive

	if player.is_alive and alive_bots == 0 and alive_remotes == 0 and _initial_total_players > 1:
		_show_match_end(true, 1, "")


func _on_player_eliminated(killer_name: String) -> void:
	if _match_ended:
		return
	var alive_others: int = 0
	for b: Node in get_tree().get_nodes_in_group("bots"):
		if is_instance_valid(b) and bool(b.get("is_alive")):
			alive_others += 1
	for rp_val: Variant in _remote_players.values():
		var rp: RemotePlayer = rp_val as RemotePlayer
		if is_instance_valid(rp) and rp.is_alive:
			alive_others += 1
	_show_match_end(false, alive_others + 1, killer_name)


func _show_match_end(victory: bool, rank: int, killer_name: String) -> void:
	_match_ended = true
	if player != null:
		player.stop_all_loop_sfx()
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	_result_modal.visible = true

	if victory:
		GameState.play_ui_sfx("booyah", 1.5, 0.05)
		_result_title.text = "BOOYAH! #1"
		_result_title.add_theme_color_override("font_color", Color(1.0, 0.84, 0.18))
		_result_stats.text = "Rank: #1 / %d  |  Kills: %d  |  Damage: %d" % [
			_initial_total_players, player.kills, player.total_damage_dealt
		]
	else:
		GameState.play_ui_sfx("terrorist_win", 4.2, 0.02)
		_result_title.text = "ELIMINATED (#%d)" % rank
		_result_title.add_theme_color_override("font_color", Color(1.0, 0.38, 0.32))
		_result_stats.text = "Eliminated by: %s\nRank: #%d / %d  |  Kills: %d  |  Damage: %d" % [
			killer_name, rank, _initial_total_players, player.kills, player.total_damage_dealt
		]


func _refresh_all_hud() -> void:
	if player == null:
		return
	_hp_bar.value = player.hp
	_armor_bar.value = player.armor
	if GameState.is_mobile_controls_enabled():
		_hp_lbl.text = "%d/%d" % [player.hp, player.max_hp]
		_medkit_btn.text = " (%d)" % player.medkits
	else:
		_hp_lbl.text = "HP %d/%d  |  Vest %d%%" % [player.hp, player.max_hp, player.armor]
		_medkit_btn.text = " (%d) [H]" % player.medkits
	_kills_lbl.text = "KILLS: %d" % player.kills
	_refresh_weapon_hud()
	_check_alive_and_victory()


func _refresh_weapon_hud() -> void:
	var eq: bool = player.is_gun_equipped
	var is_mob: bool = GameState.is_mobile_controls_enabled()
	var btns: Array[Button] = [_wep1_btn, _wep2_btn, _wep3_btn]
	for idx: int in range(mini(btns.size(), player.weapon_slots.size())):
		var b: Button = btns[idx]
		if b == null:
			continue
		var wspec: Dictionary = GameState.weapons.get(player.weapon_slots[idx], GameState.weapons["ar47"])
		var wname: String = String(wspec["name"])
		var r_txt: String = " ..." if (eq and player.is_reloading and player.active_slot == idx) else ""
		var act_p: String = "> " if (eq and player.active_slot == idx) else ""
		if is_mob:
			b.text = "%s%s [%d]%s" % [act_p, wname, player.clip_ammo[idx], r_txt]
		else:
			b.text = "%s%d: %s [%d]%s" % [act_p, idx + 1, wname, player.clip_ammo[idx], r_txt]
	if _holster_btn != null:
		if not eq:
			_holster_btn.text = "> খালি হাত [G]"
		else:
			_holster_btn.text = "পিঠে গান [G]"
	if _crouch_btn != null:
		if player.is_crouching:
			_crouch_btn.text = "> বসে আছেন [C]"
		else:
			_crouch_btn.text = "বসুন [C]"
	if _mob_crouch_btn != null:
		var ic: HudIcon = _mob_crouch_btn.get_node_or_null("BtnIcon") as HudIcon
		if ic != null:
			ic.set_icon("sit", Color(1.0, 0.86, 0.25) if player.is_crouching else Color.WHITE)
	if _mob_sprint_btn != null:
		var sic: HudIcon = _mob_sprint_btn.get_node_or_null("BtnIcon") as HudIcon
		if sic != null:
			sic.set_icon("sprint", Color(1.0, 0.86, 0.25) if player.mobile_sprinting else Color.WHITE)
	if _mob_holster_btn != null:
		var hic: HudIcon = _mob_holster_btn.get_node_or_null("BtnIcon") as HudIcon
		if hic != null:
			hic.set_icon("gun" if not eq else "fist", Color(1.0, 0.86, 0.25) if not eq else Color.WHITE)


func _refresh_skill_hud(cd_left: float, active_left: float) -> void:
	var cdata: Dictionary = GameState.get_selected_character()
	var is_mob: bool = GameState.is_mobile_controls_enabled()
	if active_left > 0.0:
		_skill_btn.text = " %.1fs" % active_left
	elif cd_left > 0.0:
		_skill_btn.text = " %ds" % ceili(cd_left)
	else:
		_skill_btn.text = " ON" if is_mob else " [E]"


func _draw_crosshair() -> void:
	var c: Vector2 = _crosshair_box.size * 0.5
	var locked: bool = player != null and player.is_target_locked
	var col: Color = Color(1.0, 0.20, 0.18, 0.96) if locked else Color(1.0, 1.0, 1.0, 0.88)
	var gap: float = 5.0 if (player != null and player.is_scoped) else 8.0
	var len_px: float = 9.0
	_crosshair_box.draw_line(c + Vector2(-gap - len_px, 0), c + Vector2(-gap, 0), col, 2.2)
	_crosshair_box.draw_line(c + Vector2(gap, 0), c + Vector2(gap + len_px, 0), col, 2.2)
	_crosshair_box.draw_line(c + Vector2(0, -gap - len_px), c + Vector2(0, -gap), col, 2.2)
	_crosshair_box.draw_line(c + Vector2(0, gap), c + Vector2(0, gap + len_px), col, 2.2)
	_crosshair_box.draw_circle(c, 2.2, col)
	if player != null and player.is_scoped:
		_crosshair_box.draw_arc(c, 22.0, 0.0, TAU, 32, col, 1.6)


func _on_look_pad_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var st: InputEventScreenTouch = event as InputEventScreenTouch
		if st.pressed and _look_touch_idx == -1:
			_look_touch_idx = st.index
		elif not st.pressed and st.index == _look_touch_idx:
			_look_touch_idx = -1
	elif event is InputEventScreenDrag:
		var sd: InputEventScreenDrag = event as InputEventScreenDrag
		if sd.index == _look_touch_idx and player != null:
			player.apply_look_delta(sd.relative, 0.0045)


func _toggle_full_map() -> void:
	_full_map_modal.visible = not _full_map_modal.visible
	if _full_map_modal.visible:
		Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	elif not GameState.is_mobile_controls_enabled() and not _match_ended:
		Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)


func _go_to_lobby() -> void:
	if NetworkManager.is_online_mode:
		NetworkManager.leave_room()
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	get_tree().change_scene_to_file("res://src/ui/lobby_scene.tscn")


func _process_network_sync(delta: float) -> void:
	# 1. Broadcast local player state at 15Hz
	if player != null and player.is_alive:
		_net_state_accum += delta
		if _net_state_accum >= 0.066:
			_net_state_accum = 0.0
			var hspd: float = Vector2(player.velocity.x, player.velocity.z).length()
			var in_wtr: bool = map_node != null and player.global_position.y <= map_node.water_level_y + 0.22
			NetworkManager.send_event("p_state", {
				"x": snappedf(player.global_position.x, 0.02),
				"y": snappedf(player.global_position.y, 0.02),
				"z": snappedf(player.global_position.z, 0.02),
				"yaw": snappedf(player.rotation.y, 0.01),
				"spd": snappedf(hspd, 0.05),
				"flr": player.is_on_floor(),
				"crch": player.is_crouching,
				"sky": player.is_skydiving,
				"wtr": in_wtr,
				"gun": player.is_gun_equipped,
				"wid": player.weapon_slots[player.active_slot],
				"dx": snappedf(player.last_input_dir.x, 0.05),
				"dy": snappedf(player.last_input_dir.y, 0.05),
				"hp": player.hp,
				"skl": player.skill_active_left > 0.0
			})

	# 2. Host broadcasts authoritative AI Bot snapshots (8Hz) & Safe Zone sync (0.5Hz)
	if NetworkManager.is_host():
		_host_bots_accum += delta
		if _host_bots_accum >= 0.125:
			_host_bots_accum = 0.0
			var arr: Array = []
			for bid: Variant in _bots_by_id.keys():
				var b: BotEnemy = _bots_by_id[bid] as BotEnemy
				if is_instance_valid(b) and b.is_alive:
					var bspd: float = Vector2(b.velocity.x, b.velocity.z).length()
					arr.append([
						int(bid),
						snappedf(b.global_position.x, 0.05),
						snappedf(b.global_position.y, 0.05),
						snappedf(b.global_position.z, 0.05),
						snappedf(b.rotation.y, 0.02),
						snappedf(bspd, 0.1),
						b.hp
					])
			if not arr.is_empty():
				NetworkManager.send_event("bots_sync", {"b": arr})

		_host_zone_accum += delta
		if _host_zone_accum >= 2.0 and safe_zone != null:
			_host_zone_accum = 0.0
			NetworkManager.send_event("zone_sync", {
				"cx": safe_zone.center_pos.x,
				"cy": safe_zone.center_pos.y,
				"cr": safe_zone.current_radius,
				"tx": safe_zone.target_center.x,
				"ty": safe_zone.target_center.y,
				"tr": safe_zone.target_radius,
				"ph": safe_zone.current_phase,
				"tm": safe_zone.phase_timer,
				"sh": safe_zone.is_shrinking,
				"dmg": safe_zone.damage_per_sec
			})


func _on_network_packet(from_id: int, ev: String, d: Dictionary) -> void:
	match ev:
		"p_state":
			if not _remote_players.has(from_id):
				var rp_new: RemotePlayer = RemotePlayer.new()
				rp_new.setup_remote(from_id, "Player_%d" % from_id, "rocky", Vector3(float(d.get("x", 0)), float(d.get("y", 5)), float(d.get("z", 0))))
				add_child(rp_new)
				_remote_players[from_id] = rp_new
			var rp: RemotePlayer = _remote_players[from_id] as RemotePlayer
			if is_instance_valid(rp):
				rp.apply_net_state(d)

		"p_act":
			if _remote_players.has(from_id):
				var rp: RemotePlayer = _remote_players[from_id] as RemotePlayer
				if is_instance_valid(rp):
					rp.play_remote_action(String(d.get("act", "")), d)

		"player_hit":
			if player != null and player.is_alive:
				player.apply_network_damage(
					int(d.get("dmg", 15)),
					int(d.get("by_id", from_id)),
					String(d.get("by_name", "Enemy")),
					String(d.get("wep", "Rifle"))
				)

		"player_died":
			var vid: int = int(d.get("vid", from_id))
			var vname: String = String(d.get("vname", "Player"))
			var kid: int = int(d.get("kid", 0))
			var kname: String = String(d.get("kname", "Survivor"))
			var wep: String = String(d.get("wep", "Rifle"))

			if _remote_players.has(vid):
				var vrp: RemotePlayer = _remote_players[vid] as RemotePlayer
				if is_instance_valid(vrp):
					vrp.mark_eliminated_remotely()

			if kid == NetworkManager.my_peer_id and player != null:
				player.kills += 1
				_killfeed_lbl.text = "YOU [%s] eliminated %s!" % [wep, vname]
			else:
				_killfeed_lbl.text = "%s [%s] eliminated %s" % [kname, wep, vname]
			_refresh_all_hud()

		"bots_sync":
			if not NetworkManager.is_host() and d.has("b") and d["b"] is Array:
				for entry: Variant in (d["b"] as Array):
					if entry is Array and (entry as Array).size() >= 7:
						var ea: Array = entry as Array
						var bid: int = int(ea[0])
						if _bots_by_id.has(bid):
							var bnode: BotEnemy = _bots_by_id[bid] as BotEnemy
							if is_instance_valid(bnode) and bnode.is_alive:
								bnode.apply_puppet_sync(float(ea[1]), float(ea[2]), float(ea[3]), float(ea[4]), float(ea[5]), int(ea[6]))

		"bot_fire":
			if not NetworkManager.is_host():
				var bid: int = int(d.get("bid", -1))
				if _bots_by_id.has(bid):
					var bnode: BotEnemy = _bots_by_id[bid] as BotEnemy
					if is_instance_valid(bnode) and bnode.is_alive:
						bnode.play_puppet_fire(Vector3(float(d.get("ex", 0)), float(d.get("ey", 1)), float(d.get("ez", 0))))

		"bot_hit":
			if NetworkManager.is_host():
				var bid: int = int(d.get("bid", -1))
				if _bots_by_id.has(bid):
					var bnode: BotEnemy = _bots_by_id[bid] as BotEnemy
					if is_instance_valid(bnode) and bnode.is_alive:
						bnode.apply_host_bot_hit(
							int(d.get("dmg", 20)),
							bool(d.get("hs", false)),
							int(d.get("kid", from_id)),
							String(d.get("kname", "Friend")),
							String(d.get("wep", "Rifle"))
						)

		"bot_died":
			var bid: int = int(d.get("bid", -1))
			var bname: String = String(d.get("bname", "Bot"))
			var kid: int = int(d.get("kid", 0))
			var kname: String = String(d.get("kname", "Survivor"))
			var wep: String = String(d.get("wep", "Rifle"))
			if not NetworkManager.is_host() and _bots_by_id.has(bid):
				var bnode: BotEnemy = _bots_by_id[bid] as BotEnemy
				if is_instance_valid(bnode) and bnode.is_alive:
					bnode._die(kname, kid, wep)
			if kid == NetworkManager.my_peer_id and player != null:
				player.kills += 1
				_killfeed_lbl.text = "YOU [%s] eliminated %s!" % [wep, bname]
				_refresh_all_hud()

		"loot_taken":
			if map_node != null:
				map_node.remove_loot_crate_by_id(int(d.get("cid", -1)))

		"zone_sync":
			if not NetworkManager.is_host() and safe_zone != null:
				safe_zone.apply_net_sync(d)


func _on_online_peer_left(left_id: int, _new_host: int) -> void:
	if _remote_players.has(left_id):
		var rp: RemotePlayer = _remote_players[left_id] as RemotePlayer
		if is_instance_valid(rp) and rp.is_alive:
			_killfeed_lbl.text = "%s ম্যাচ ছেড়ে চলে গেছে" % rp.display_name
			rp.mark_eliminated_remotely()
		_remote_players.erase(left_id)
	call_deferred("_check_alive_and_victory")


func _panel(bg: Color, border: Color) -> PanelContainer:
	var pc: PanelContainer = PanelContainer.new()
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(8)
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 7
	sb.content_margin_bottom = 7
	pc.add_theme_stylebox_override("panel", sb)
	return pc


func _badge_label(txt: String, bg: Color) -> Label:
	var lbl: Label = Label.new()
	lbl.text = " " + txt + " "
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.set_corner_radius_all(5)
	sb.content_margin_left = 6
	sb.content_margin_right = 6
	sb.content_margin_top = 4
	sb.content_margin_bottom = 4
	lbl.add_theme_stylebox_override("normal", sb)
	lbl.add_theme_font_size_override("font_size", 14)
	lbl.add_theme_color_override("font_color", Color.WHITE)
	return lbl


func _hud_btn(txt: String, bg: Color) -> Button:
	var b: Button = Button.new()
	b.text = txt
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = bg.lightened(0.32)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(7)
	sb.content_margin_left = 8
	sb.content_margin_right = 8
	sb.content_margin_top = 5
	sb.content_margin_bottom = 5
	b.add_theme_stylebox_override("normal", sb)
	var hsb: StyleBoxFlat = sb.duplicate() as StyleBoxFlat
	hsb.bg_color = bg.lightened(0.18)
	b.add_theme_stylebox_override("hover", hsb)
	b.add_theme_stylebox_override("pressed", hsb)
	b.add_theme_color_override("font_color", Color.WHITE)
	b.add_theme_font_size_override("font_size", 13)
	return b


func _enable_multitouch_on_btn(btn: Button, is_hold_btn: bool = false) -> void:
	btn.gui_input.connect(func(ev: InputEvent) -> void:
		if ev is InputEventScreenTouch:
			var st: InputEventScreenTouch = ev as InputEventScreenTouch
			# Touch index 0 is already converted to mouse by emulate_mouse_from_touch=true;
			# handle index > 0 directly so multi-touch (joystick + fire/jump/sit) always works!
			if st.index > 0:
				if st.pressed:
					btn.button_down.emit()
					if not is_hold_btn:
						btn.pressed.emit()
				else:
					btn.button_up.emit()
				btn.accept_event()
	)


func _icon_circle_btn(icon_name: String, bg: Color, icon_col: Color, btn_sz: Vector2) -> Button:
	var b: Button = Button.new()
	b.text = ""
	b.focus_mode = Control.FOCUS_NONE
	b.custom_minimum_size = btn_sz
	var st: StyleBoxFlat = StyleBoxFlat.new()
	st.bg_color = Color(bg.r, bg.g, bg.b, 0.82)
	st.border_color = Color(1.0, 1.0, 1.0, 0.48)
	st.set_border_width_all(2)
	st.set_corner_radius_all(int(btn_sz.x * 0.5))
	b.add_theme_stylebox_override("normal", st)
	var hv: StyleBoxFlat = st.duplicate() as StyleBoxFlat
	hv.bg_color = bg.lightened(0.16)
	b.add_theme_stylebox_override("hover", hv)
	var pr: StyleBoxFlat = st.duplicate() as StyleBoxFlat
	pr.bg_color = bg.lightened(0.26)
	b.add_theme_stylebox_override("pressed", pr)
	_attach_icon_to_btn(b, icon_name, icon_col, btn_sz * 0.58, true)
	return b


func _attach_icon_to_btn(btn: Button, icon_name: String, icon_col: Color, icon_sz: Vector2, centered: bool) -> void:
	var ic: HudIcon = HudIcon.new(icon_name, icon_col, icon_sz)
	ic.name = "BtnIcon"
	if centered:
		ic.set_anchors_preset(Control.PRESET_CENTER)
		ic.offset_left = -icon_sz.x * 0.5
		ic.offset_top = -icon_sz.y * 0.5
		ic.offset_right = icon_sz.x * 0.5
		ic.offset_bottom = icon_sz.y * 0.5
	else:
		ic.set_anchors_preset(Control.PRESET_CENTER_LEFT)
		ic.offset_left = 6
		ic.offset_top = -icon_sz.y * 0.5
		ic.offset_right = 6 + icon_sz.x
		ic.offset_bottom = icon_sz.y * 0.5
	btn.add_child(ic)
