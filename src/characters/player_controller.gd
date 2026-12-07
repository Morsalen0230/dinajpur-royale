class_name PlayerController
extends CharacterBody3D
## Free Fire-style Third-Person Survivor Controller:
## - Sky-drop parachute onto selected Dinajpur POI
## - Over-the-shoulder SpringArm3D camera + Scope ADS zoom + Red Crosshair Aim-Assist
## - PC (WASD + Mouse) & Mobile (Virtual Joystick + Touch Aim + Action Buttons)
## - 2 Weapon slots, Reload, Medkits, Armor Vest, and Active Character Skills!

signal stats_updated()
signal weapon_updated()
signal skill_updated(cooldown_left: float, active_left: float)
signal kill_scored(victim_name: String, weapon_name: String)
signal player_eliminated(killer_name: String)
signal parachute_landed()
signal net_action_triggered(action_name: String, extra: Dictionary)

const BASE_SPEED: float = 5.4
const SPRINT_SPEED: float = 8.0
const CROUCH_SPEED: float = 3.2
const JUMP_VELOCITY: float = 6.6
const GRAVITY: float = 17.5

var display_name: String = "YOU"
var is_alive: bool = true
var is_skydiving: bool = true

var max_hp: int = 200
var hp: int = 200
var armor: int = 50
var max_armor: int = 100
var medkits: int = 2
var kills: int = 0
var total_damage_dealt: int = 0

# Weapons inventory (3 Weapon Slots: AK, UMP, M1887; plus AWM pickup!) + Free Fire Holster/Draw state!
var weapon_slots: Array[String] = ["ar47", "ump", "m1887"]
var active_slot: int = 0
var is_gun_equipped: bool = false
var clip_ammo: Array[int] = [30, 36, 6]
var fire_cooldown: float = 0.0
var reload_timer: float = 0.0
var is_reloading: bool = false
var is_scoped: bool = false
var is_crouching: bool = false
var _was_on_floor: bool = false
var _last_air_vy: float = 0.0
var last_input_dir: Vector2 = Vector2.ZERO

# Active Character Skill state
var character_id: String = "rocky"
var skill_cooldown_left: float = 0.0
var skill_active_left: float = 0.0
var _heal_tick_accum: float = 0.0

# Mobile touch input state injected by HUD
var mobile_move_vec: Vector2 = Vector2.ZERO
var mobile_firing: bool = false
var mobile_sprinting: bool = false

# Aim-assist status exposed to HUD crosshair
var is_target_locked: bool = false
var _locked_aim_point: Vector3 = Vector3.ZERO
var _aim_check_accum: float = 0.0

var rig: CharacterRig
var _col_shape: CollisionShape3D
var _cap_shape: CapsuleShape3D
var camera_pivot: Node3D
var spring_arm: SpringArm3D
var camera: Camera3D
var _fire_sfx: AudioStreamPlayer
var _reload_sfx: AudioStreamPlayer
var _walk_sfx: AudioStreamPlayer
var _sfx_rng: RandomNumberGenerator = RandomNumberGenerator.new()

var _yaw: float = 0.0
var _pitch: float = -0.14


func _ready() -> void:
	add_to_group("combatants")
	add_to_group("player")
	collision_layer = 2
	collision_mask = 1 | 2
	floor_max_angle = deg_to_rad(62.0)
	floor_snap_length = 0.40
	floor_block_on_wall = false
	floor_constant_speed = true
	safe_margin = 0.05

	character_id = GameState.selected_character_id
	_sfx_rng.randomize()
	_build_collider_and_camera()
	_setup_player_audio()

	rig = CharacterRig.new()
	rig.scale = Vector3.ONE * 0.64
	add_child(rig)
	rig.setup_character(character_id)
	_apply_weapon_visual()


func start_skydive_at(poi_pos: Vector3) -> void:
	global_position = poi_pos + Vector3(0.0, 62.0, 26.0)
	velocity = Vector3.ZERO
	is_skydiving = true
	rig.set_parachute_visible(true)


func apply_look_delta(delta_vec: Vector2, sensitivity: float = 0.0032) -> void:
	var zoom_scale: float = 0.55 if is_scoped else 1.0
	_yaw -= delta_vec.x * sensitivity * zoom_scale
	_pitch = clampf(_pitch - delta_vec.y * sensitivity * zoom_scale, -1.05, 0.68)
	rotation.y = _yaw
	if camera_pivot != null:
		camera_pivot.rotation.x = _pitch


func _unhandled_input(event: InputEvent) -> void:
	if not is_alive:
		return
	if event is InputEventMouseMotion and Input.get_mouse_mode() == Input.MOUSE_MODE_CAPTURED:
		var mm: InputEventMouseMotion = event as InputEventMouseMotion
		apply_look_delta(mm.relative, 0.0028)
	elif event is InputEventMouseButton:
		var mb: InputEventMouseButton = event as InputEventMouseButton
		if mb.pressed and mb.button_index == MOUSE_BUTTON_RIGHT:
			toggle_scope()
		elif mb.pressed and mb.button_index == MOUSE_BUTTON_LEFT and not GameState.is_mobile_controls_enabled():
			if Input.get_mouse_mode() != Input.MOUSE_MODE_CAPTURED:
				Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)
	elif event is InputEventKey and event.pressed:
		var ke: InputEventKey = event as InputEventKey
		if ke.physical_keycode == KEY_ESCAPE:
			Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)


func _physics_process(delta: float) -> void:
	if not is_alive:
		_update_footstep_audio(0.0)
		return

	_update_timers_and_skills(delta)
	_handle_keyboard_shortcuts()
	_aim_check_accum += delta
	if _aim_check_accum >= 0.075:
		_aim_check_accum = 0.0
		_update_aim_target_check()

	# Smooth camera FOV for scope ADS + smooth crouch camera lower for wall-cover peeking!
	if camera != null:
		var wspec: Dictionary = get_current_weapon_spec()
		var target_fov: float = float(wspec["fov_zoom"]) if is_scoped else 70.0
		camera.fov = lerpf(camera.fov, target_fov, minf(1.0, delta * 12.0))
	if camera_pivot != null:
		var target_cam_y: float = 0.72 if is_crouching else 1.05
		camera_pivot.position.y = lerpf(camera_pivot.position.y, target_cam_y, minf(1.0, delta * 12.0))

	# Movement Vector (combines PC WASD + Mobile Virtual Joystick)
	var input_dir: Vector2 = Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	if mobile_move_vec.length_squared() > 0.01:
		input_dir = mobile_move_vec
	last_input_dir = input_dir

	var world_dir: Vector3 = (transform.basis * Vector3(input_dir.x, 0.0, input_dir.y))
	if world_dir.length_squared() > 1.0:
		world_dir = world_dir.normalized()

	if is_skydiving:
		_update_footstep_audio(0.0)
		velocity.y = -9.5
		velocity.x = world_dir.x * 14.0
		velocity.z = world_dir.z * 14.0
		move_and_slide()
		if is_on_floor() or global_position.y <= -2.0:
			is_skydiving = false
			rig.set_parachute_visible(false)
			net_action_triggered.emit("land", {})
			_was_on_floor = true
			_last_air_vy = 0.0
			parachute_landed.emit()
		rig.update_animation(delta, Vector2(velocity.x, velocity.z).length(), false, false, is_skydiving, false, is_gun_equipped, input_dir)
		return

	if not is_on_floor():
		_last_air_vy = velocity.y
		_was_on_floor = false
		velocity.y -= GRAVITY * delta
	else:
		if not _was_on_floor and _last_air_vy < -22.0:
			rig.trigger_hard_landing()
			net_action_triggered.emit("land", {})
		_was_on_floor = true
		_last_air_vy = 0.0
		if Input.is_action_just_pressed("jump"):
			is_crouching = false
			_sync_capsule_crouch()
			weapon_updated.emit()
			velocity.y = JUMP_VELOCITY

	var sprinting: bool = (Input.is_action_pressed("sprint") or mobile_sprinting or mobile_move_vec.y < -0.78) and not is_crouching and not is_scoped
	var move_spd: float = BASE_SPEED
	if is_crouching:
		move_spd = CROUCH_SPEED
	elif sprinting:
		move_spd = SPRINT_SPEED * (1.10 if not is_gun_equipped else 1.0)
	elif not is_gun_equipped:
		move_spd = BASE_SPEED * 1.06

	# Apply Character Skill speed boosts (Rocky +45%, Tanha +15%)
	if skill_active_left > 0.0:
		if character_id == "rocky":
			move_spd *= 1.45
		elif character_id == "tanha":
			move_spd *= 1.15

	if world_dir.length_squared() > 0.001:
		velocity.x = world_dir.x * move_spd
		velocity.z = world_dir.z * move_spd
	else:
		velocity.x = move_toward(velocity.x, 0.0, 26.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 26.0 * delta)

	move_and_slide()

	# Firing (PC Left Mouse when captured OR Mobile Fire button)
	var wants_fire: bool = mobile_firing or (Input.is_action_pressed("fire") and Input.get_mouse_mode() == Input.MOUSE_MODE_CAPTURED)
	if wants_fire:
		try_fire_weapon()

	var horiz_speed: float = Vector2(velocity.x, velocity.z).length()
	var in_water: bool = false
	var parent_match: Node = get_parent()
	if parent_match != null and parent_match.get("map_node") != null:
		var mnode: Node = parent_match.get("map_node")
		in_water = global_position.y <= float(mnode.get("water_level_y")) + 0.22
	_update_footstep_audio(horiz_speed)
	rig.update_animation(delta, horiz_speed, is_on_floor(), is_crouching, false, in_water, is_gun_equipped, input_dir)


func _handle_keyboard_shortcuts() -> void:
	if Input.is_action_just_pressed("crouch"):
		toggle_crouch()
	if Input.is_action_just_pressed("reload"):
		start_reload()
	if Input.is_action_just_pressed("use_medkit"):
		use_medkit()
	if Input.is_action_just_pressed("use_skill"):
		activate_skill()
	if Input.is_action_just_pressed("toggle_holster"):
		toggle_gun_holster()
	if Input.is_action_just_pressed("weapon_1"):
		switch_weapon_slot(0)
	if Input.is_action_just_pressed("weapon_2"):
		switch_weapon_slot(1)
	if Input.is_action_just_pressed("weapon_3"):
		switch_weapon_slot(2)


func _update_timers_and_skills(delta: float) -> void:
	if fire_cooldown > 0.0:
		fire_cooldown = maxf(0.0, fire_cooldown - delta)

	if is_reloading:
		reload_timer -= delta
		if reload_timer <= 0.0:
			is_reloading = false
			var wspec: Dictionary = get_current_weapon_spec()
			clip_ammo[active_slot] = int(wspec["mag_size"])
			weapon_updated.emit()

	var skill_changed: bool = false
	if skill_cooldown_left > 0.0:
		skill_cooldown_left = maxf(0.0, skill_cooldown_left - delta)
		skill_changed = true

	if skill_active_left > 0.0:
		skill_active_left = maxf(0.0, skill_active_left - delta)
		skill_changed = true
		# Tanha Healing Rhythm (Alok-style +11 HP/s)
		if character_id == "tanha":
			_heal_tick_accum += delta
			if _heal_tick_accum >= 0.5:
				_heal_tick_accum -= 0.5
				hp = mini(max_hp, hp + 6)
				stats_updated.emit()
		if skill_active_left <= 0.0:
			rig.set_skill_vfx_active(false)

	if skill_changed:
		skill_updated.emit(skill_cooldown_left, skill_active_left)


func get_current_weapon_spec() -> Dictionary:
	var wid: String = weapon_slots[active_slot]
	return GameState.weapons.get(wid, GameState.weapons["ar47"])


func switch_weapon_slot(slot_idx: int) -> void:
	if slot_idx < 0 or slot_idx >= weapon_slots.size():
		return
	if is_gun_equipped and slot_idx == active_slot:
		return
	active_slot = slot_idx
	is_gun_equipped = true
	is_reloading = false
	if _reload_sfx != null and _reload_sfx.playing:
		_reload_sfx.stop()
	rig.cancel_reload_animation()
	is_scoped = false
	_apply_weapon_visual()
	weapon_updated.emit()


func toggle_gun_holster() -> void:
	if is_skydiving:
		return
	is_gun_equipped = not is_gun_equipped
	if not is_gun_equipped:
		is_scoped = false
		is_reloading = false
		if _reload_sfx != null and _reload_sfx.playing:
			_reload_sfx.stop()
		rig.cancel_reload_animation()
	weapon_updated.emit()


func set_gun_holstered(holstered: bool) -> void:
	if is_skydiving:
		return
	is_gun_equipped = not holstered
	if not is_gun_equipped:
		is_scoped = false
		is_reloading = false
		if _reload_sfx != null and _reload_sfx.playing:
			_reload_sfx.stop()
		rig.cancel_reload_animation()
	weapon_updated.emit()


func toggle_scope() -> void:
	if is_skydiving:
		return
	if not is_gun_equipped:
		is_gun_equipped = true
		weapon_updated.emit()
	is_scoped = not is_scoped


func toggle_crouch() -> void:
	if is_skydiving:
		return
	is_crouching = not is_crouching
	_sync_capsule_crouch()
	weapon_updated.emit()


func _sync_capsule_crouch() -> void:
	if _cap_shape == null or _col_shape == null:
		return
	if is_crouching:
		_cap_shape.height = 0.62
		_col_shape.position.y = 0.31
	else:
		_cap_shape.height = 1.12
		_col_shape.position.y = 0.56


func trigger_jump() -> void:
	if is_alive and not is_skydiving and is_on_floor():
		is_crouching = false
		_sync_capsule_crouch()
		weapon_updated.emit()
		velocity.y = JUMP_VELOCITY


func start_reload() -> void:
	if is_reloading or is_skydiving:
		return
	if not is_gun_equipped:
		is_gun_equipped = true
	var wspec: Dictionary = get_current_weapon_spec()
	if clip_ammo[active_slot] >= int(wspec["mag_size"]):
		weapon_updated.emit()
		return
	is_reloading = true
	is_scoped = false
	reload_timer = float(wspec["reload_time"])
	if _reload_sfx != null and _reload_sfx.stream != null:
		_reload_sfx.pitch_scale = 1.0
		_reload_sfx.play(0.22)
	rig.trigger_reload_animation(reload_timer)
	net_action_triggered.emit("reload", {"dur": reload_timer})
	weapon_updated.emit()


func use_medkit() -> void:
	if medkits <= 0 or hp >= max_hp or not is_alive:
		return
	medkits -= 1
	hp = mini(max_hp, hp + 75)
	stats_updated.emit()


func activate_skill() -> void:
	if skill_cooldown_left > 0.0 or not is_alive or is_skydiving:
		return
	var cdata: Dictionary = GameState.characters.get(character_id, GameState.characters["rocky"])
	skill_cooldown_left = float(cdata["cooldown"])
	skill_active_left = float(cdata["duration"])
	_heal_tick_accum = 0.0
	rig.set_skill_vfx_active(true)
	skill_updated.emit(skill_cooldown_left, skill_active_left)


func try_fire_weapon() -> void:
	if is_skydiving or is_reloading or fire_cooldown > 0.0:
		return
	if not is_gun_equipped:
		is_gun_equipped = true
		weapon_updated.emit()
	if clip_ammo[active_slot] <= 0:
		start_reload()
		return

	var wspec: Dictionary = get_current_weapon_spec()
	clip_ammo[active_slot] -= 1
	fire_cooldown = float(wspec["fire_rate"])
	if _fire_sfx != null and _fire_sfx.stream != null:
		var wid: String = String(wspec.get("id", "ar47"))
		if wid == "m1887":
			_fire_sfx.pitch_scale = _sfx_rng.randf_range(0.84, 0.90)
		elif wid == "awm":
			_fire_sfx.pitch_scale = _sfx_rng.randf_range(0.75, 0.80)
		elif wid == "ump":
			_fire_sfx.pitch_scale = _sfx_rng.randf_range(1.12, 1.20)
		else:
			_fire_sfx.pitch_scale = _sfx_rng.randf_range(0.97, 1.05)
		_fire_sfx.play(0.01)
	rig.trigger_fire_recoil()
	weapon_updated.emit()

	var pellets: int = int(wspec["pellets"])
	var base_dmg: int = int(wspec["damage"])
	if skill_active_left > 0.0 and character_id == "arif":
		base_dmg = int(roundf(float(base_dmg) * 1.40))

	var spread: float = float(wspec["spread"])
	if is_scoped or (skill_active_left > 0.0 and character_id == "arif"):
		spread *= 0.28

	var cam_origin: Vector3 = camera.global_position
	var cam_forward: Vector3 = -camera.global_transform.basis.z
	if is_target_locked:
		cam_forward = cam_forward.lerp((_locked_aim_point - cam_origin).normalized(), 0.42).normalized()

	var max_dist: float = float(wspec["range"])
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	var muzzle_pos: Vector3 = rig.get_muzzle_global_pos()

	for _p: int in range(pellets):
		var dir: Vector3 = (cam_forward + Vector3(
			randf_range(-spread, spread),
			randf_range(-spread, spread),
			randf_range(-spread, spread)
		)).normalized()

		var ray_to: Vector3 = cam_origin + dir * max_dist
		var query: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(cam_origin, ray_to, 1 | 2)
		query.exclude = [get_rid()]
		var hit: Dictionary = space.intersect_ray(query)

		var end_pt: Vector3 = ray_to
		if not hit.is_empty():
			end_pt = hit["position"] as Vector3
			var collider: Object = hit["collider"]
			if collider != null and collider.has_method("take_bullet_damage"):
				var hit_y: float = end_pt.y - (collider as Node3D).global_position.y
				var is_headshot: bool = hit_y > 0.94
				var final_dmg: int = int(float(base_dmg) * 1.65) if is_headshot else base_dmg
				total_damage_dealt += final_dmg
				var died: bool = bool(collider.call("take_bullet_damage", final_dmg, self, is_headshot))
				if died:
					kills += 1
					var vname: String = String(collider.get("display_name"))
					kill_scored.emit(vname, String(wspec["name"]))
					stats_updated.emit()

		BulletTracer.spawn(get_parent(), muzzle_pos, end_pt, wspec["color"] as Color)
		if _p == 0:
			net_action_triggered.emit("fire", {"ex": end_pt.x, "ey": end_pt.y, "ez": end_pt.z})

	if clip_ammo[active_slot] <= 0:
		start_reload()


func _update_aim_target_check() -> void:
	is_target_locked = false
	if camera == null or is_skydiving:
		return
	var wspec: Dictionary = get_current_weapon_spec()
	var max_dist: float = float(wspec["range"])
	var cam_pos: Vector3 = camera.global_position
	var cam_fwd: Vector3 = -camera.global_transform.basis.z

	# Direct ray check + subtle 2.4 degree cone Free Fire mobile aim-assist
	var best_dot: float = 0.9988
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	for node: Node in get_tree().get_nodes_in_group("combatants"):
		if node == self or not (node is Node3D) or not is_instance_valid(node):
			continue
		if not bool(node.get("is_alive")):
			continue
		var chest_pt: Vector3 = (node as Node3D).global_position + Vector3(0.0, 1.25, 0.0)
		var dist: float = cam_pos.distance_to(chest_pt)
		if dist > max_dist:
			continue
		var to_bot: Vector3 = (chest_pt - cam_pos) / maxf(0.01, dist)
		var d: float = cam_fwd.dot(to_bot)
		if d > best_dot:
			var q: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(cam_pos, chest_pt, 1 | 2)
			q.exclude = [get_rid()]
			var res: Dictionary = space.intersect_ray(q)
			if not res.is_empty() and res["collider"] == node:
				best_dot = d
				is_target_locked = true
				_locked_aim_point = chest_pt


func collect_loot(loot_type: int) -> bool:
	if not is_alive:
		return false
	match loot_type:
		LootCrate.LootType.MEDKIT:
			medkits += 1
			stats_updated.emit()
			return true
		LootCrate.LootType.ARMOR_VEST:
			if armor >= max_armor:
				return false
			armor = max_armor
			stats_updated.emit()
			return true
		LootCrate.LootType.WEAPON_AR:
			_equip_picked_weapon("ar47")
			return true
		LootCrate.LootType.WEAPON_SMG:
			_equip_picked_weapon("ump")
			return true
		LootCrate.LootType.WEAPON_SHOTGUN:
			_equip_picked_weapon("m1887")
			return true
		LootCrate.LootType.WEAPON_SNIPER:
			_equip_picked_weapon("awm")
			return true
	return false


func _equip_picked_weapon(wid: String) -> void:
	var wspec: Dictionary = GameState.weapons[wid]
	for idx: int in range(weapon_slots.size()):
		if weapon_slots[idx] == wid:
			clip_ammo[idx] = int(wspec["mag_size"])
			active_slot = idx
			is_gun_equipped = true
			_apply_weapon_visual()
			weapon_updated.emit()
			return
	var replace_idx: int = clampi(active_slot, 0, weapon_slots.size() - 1)
	weapon_slots[replace_idx] = wid
	clip_ammo[replace_idx] = int(wspec["mag_size"])
	active_slot = replace_idx
	is_gun_equipped = true
	_apply_weapon_visual()
	weapon_updated.emit()


func take_bullet_damage(amount: int, attacker: Node, _headshot: bool = false) -> bool:
	if not is_alive or is_skydiving:
		return false

	var dmg: int = amount
	# Kabir Force Dome shield blocks 65% bullet damage
	if skill_active_left > 0.0 and character_id == "kabir":
		dmg = maxi(1, int(roundf(float(dmg) * 0.35)))

	if armor > 0:
		var absorbed: int = mini(armor, int(float(dmg) * 0.5))
		armor -= absorbed
		dmg -= absorbed

	hp = maxi(0, hp - dmg)
	stats_updated.emit()

	if hp <= 0:
		is_alive = false
		stop_all_loop_sfx()
		rig.play_death_animation()
		var kname: String = "Blue Zone"
		if attacker != null and is_instance_valid(attacker):
			kname = String(attacker.get("display_name"))
		player_eliminated.emit(kname)
		return true
	return false


func apply_network_damage(raw_dmg: int, killer_id: int, killer_name: String, weapon_name: String) -> void:
	if not is_alive or is_skydiving:
		return
	var dmg: int = raw_dmg
	if skill_active_left > 0.0 and character_id == "kabir":
		dmg = maxi(1, int(roundf(float(dmg) * 0.35)))
	if armor > 0:
		var absorbed: int = mini(armor, int(float(dmg) * 0.5))
		armor -= absorbed
		dmg -= absorbed
	hp = maxi(0, hp - dmg)
	stats_updated.emit()
	if hp <= 0:
		is_alive = false
		stop_all_loop_sfx()
		rig.play_death_animation()
		NetworkManager.send_event("player_died", {
			"vid": NetworkManager.my_peer_id,
			"vname": display_name,
			"kid": killer_id,
			"kname": killer_name,
			"wep": weapon_name
		})
		player_eliminated.emit(killer_name)


func take_zone_damage(amount: int) -> void:
	if not is_alive or is_skydiving or GameState.test_mode_zone_immunity:
		return
	hp = maxi(0, hp - amount)
	stats_updated.emit()
	if hp <= 0:
		is_alive = false
		stop_all_loop_sfx()
		rig.play_death_animation()
		if NetworkManager.is_online_mode:
			NetworkManager.send_event("player_died", {
				"vid": NetworkManager.my_peer_id,
				"vname": display_name,
				"kid": 0,
				"kname": "Blue Safe Zone",
				"wep": "Blue Zone"
			})
		player_eliminated.emit("Blue Safe Zone")


func _apply_weapon_visual() -> void:
	if rig != null:
		var wid: String = weapon_slots[active_slot]
		var wspec: Dictionary = get_current_weapon_spec()
		rig.set_weapon_model(wid)
		rig.set_weapon_tint(wspec["color"] as Color)


func _setup_player_audio() -> void:
	_fire_sfx = AudioStreamPlayer.new()
	_fire_sfx.name = "PlayerFireSfx"
	_fire_sfx.stream = GameState.get_sfx_stream("fire")
	_fire_sfx.max_polyphony = 6
	_fire_sfx.volume_db = 1.2
	add_child(_fire_sfx)

	_reload_sfx = AudioStreamPlayer.new()
	_reload_sfx.name = "PlayerReloadSfx"
	_reload_sfx.stream = GameState.get_sfx_stream("reload")
	_reload_sfx.max_polyphony = 2
	_reload_sfx.volume_db = 1.6
	add_child(_reload_sfx)

	_walk_sfx = AudioStreamPlayer.new()
	_walk_sfx.name = "PlayerWalkSfx"
	_walk_sfx.stream = GameState.get_sfx_stream("walking")
	_walk_sfx.volume_db = 5.0
	add_child(_walk_sfx)


func _update_footstep_audio(horiz_speed: float) -> void:
	if _walk_sfx == null or _walk_sfx.stream == null:
		return
	var should_walk: bool = is_alive and (not is_skydiving) and is_on_floor() and horiz_speed > 0.45
	if not should_walk:
		if _walk_sfx.playing:
			_walk_sfx.stop()
		return

	if is_crouching:
		_walk_sfx.pitch_scale = 0.80
		_walk_sfx.volume_db = 1.0
	elif horiz_speed > 6.4:
		_walk_sfx.pitch_scale = 1.44 if (skill_active_left > 0.0 and character_id == "rocky") else 1.28
		_walk_sfx.volume_db = 6.8
	else:
		_walk_sfx.pitch_scale = 1.02
		_walk_sfx.volume_db = 5.2

	if not _walk_sfx.playing:
		_walk_sfx.play(0.29)
	elif _walk_sfx.get_playback_position() >= 4.32:
		_walk_sfx.seek(0.29)


func stop_all_loop_sfx() -> void:
	if _walk_sfx != null and _walk_sfx.playing:
		_walk_sfx.stop()
	if _reload_sfx != null and _reload_sfx.playing:
		_reload_sfx.stop()


func _build_collider_and_camera() -> void:
	_col_shape = CollisionShape3D.new()
	_cap_shape = CapsuleShape3D.new()
	_cap_shape.radius = 0.18
	_cap_shape.height = 1.12
	_col_shape.shape = _cap_shape
	_col_shape.position = Vector3(0.0, 0.56, 0.0)
	add_child(_col_shape)

	camera_pivot = Node3D.new()
	camera_pivot.position = Vector3(0.0, 1.05, 0.0)
	camera_pivot.rotation.x = _pitch
	add_child(camera_pivot)

	spring_arm = SpringArm3D.new()
	spring_arm.spring_length = 2.45
	spring_arm.collision_mask = 1
	spring_arm.position = Vector3(0.36, 0.10, 0.0)
	camera_pivot.add_child(spring_arm)

	camera = Camera3D.new()
	camera.fov = 70.0
	camera.near = 0.15
	camera.far = 260.0 if GameState.current_quality == GameState.QualityPreset.SMOOTH else 420.0
	camera.current = true
	spring_arm.add_child(camera)
