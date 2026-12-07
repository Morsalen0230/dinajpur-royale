class_name BotEnemy
extends CharacterBody3D
## Smart AI Survivor Bot on the Dinajpur Map:
## - Uses the same .glb / stylized 3D Free Fire character rigs
## - Roams Dinajpur POIs, rotates inside shrinking Blue Safe Zone
## - Engages BOTH the player and rival bots, strafes, uses skills, and drops loot!

signal bot_eliminated(victim_name: String, killer_name: String)

const MOVE_SPEED: float = 4.6
const GRAVITY: float = 17.5

var bot_id: int = -1
var is_remote_puppet: bool = false
var display_name: String = "Bot_Dinajpur"
var is_alive: bool = true
var max_hp: int = 150
var hp: int = 150
var character_id: String = "rocky"

var rig: CharacterRig
var safe_zone_ref: SafeZone
var _hp_label: Label3D
var _is_on_screen: bool = false
var _far_step_accum: float = 0.0

var _target_combatant: Node3D = null
var _roam_goal: Vector3 = Vector3.ZERO
var _think_timer: float = 0.0
var _shoot_cooldown: float = 0.8
var _strafe_dir: float = 1.0
var _rng: RandomNumberGenerator = RandomNumberGenerator.new()
var _net_target_pos: Vector3 = Vector3.ZERO
var _net_target_yaw: float = 0.0
var _net_spd: float = 0.0


func setup_bot(bot_name: String, char_id: String, spawn_pos: Vector3, zone: SafeZone, b_id: int = -1, puppet: bool = false) -> void:
	_rng.randomize()
	bot_id = b_id
	is_remote_puppet = puppet
	display_name = bot_name
	character_id = char_id
	safe_zone_ref = zone
	position = spawn_pos
	_net_target_pos = spawn_pos
	_roam_goal = spawn_pos


func _ready() -> void:
	add_to_group("combatants")
	add_to_group("bots")
	collision_layer = 2
	collision_mask = 1 | 2
	floor_max_angle = deg_to_rad(62.0)
	floor_snap_length = 0.40
	floor_block_on_wall = false
	safe_margin = 0.05

	var col: CollisionShape3D = CollisionShape3D.new()
	var cap: CapsuleShape3D = CapsuleShape3D.new()
	cap.radius = 0.19
	cap.height = 1.12
	col.shape = cap
	col.position = Vector3(0.0, 0.56, 0.0)
	add_child(col)

	rig = CharacterRig.new()
	rig.scale = Vector3.ONE * 0.64
	add_child(rig)
	rig.setup_character(character_id)
	var bot_weps: Array[String] = ["ar47", "ump", "m1887", "awm"]
	rig.set_weapon_model(bot_weps[maxi(0, bot_id) % bot_weps.size()])
	rig.set_shadow_casting(false)

	_hp_label = Label3D.new()
	_hp_label.text = display_name
	if GameState.ui_font != null:
		_hp_label.font = GameState.ui_font
	_hp_label.font_size = 22
	_hp_label.outline_size = 7
	_hp_label.modulate = Color(1.0, 0.42, 0.36)
	_hp_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_hp_label.visibility_range_end = 52.0
	_hp_label.position = Vector3(0.0, 1.42, 0.0)
	add_child(_hp_label)

	var vis_notif: VisibleOnScreenNotifier3D = VisibleOnScreenNotifier3D.new()
	vis_notif.aabb = AABB(Vector3(-0.8, 0.0, -0.8), Vector3(1.6, 2.3, 1.6))
	vis_notif.screen_entered.connect(func() -> void: _is_on_screen = true)
	vis_notif.screen_exited.connect(func() -> void: _is_on_screen = false)
	add_child(vis_notif)

	_think_timer = _rng.randf_range(0.1, 0.9)


func _physics_process(delta: float) -> void:
	if not is_alive:
		return

	var player_node: Node3D = get_tree().get_first_node_in_group("player") as Node3D
	var dist_to_player: float = global_position.distance_to(player_node.global_position) if player_node != null else 0.0
	var anim_lod_on: bool = _is_on_screen and dist_to_player < 92.0
	if rig != null:
		rig.set_rig_lod_active(anim_lod_on)

	if is_remote_puppet:
		global_position = global_position.lerp(_net_target_pos, minf(1.0, delta * 12.0))
		rotation.y = lerp_angle(rotation.y, _net_target_yaw, minf(1.0, delta * 12.0))
		if anim_lod_on:
			rig.update_animation(delta, _net_spd, true, false, false, false)
		return

	# Throttle physics for far/off-screen bots to save 75% CPU!
	if not anim_lod_on and dist_to_player > 78.0 and _target_combatant == null:
		_far_step_accum += delta
		if _far_step_accum < 0.08:
			return
		delta = _far_step_accum
		_far_step_accum = 0.0

	if not is_on_floor():
		velocity.y -= GRAVITY * delta

	_think_timer -= delta
	if _think_timer <= 0.0:
		_think_timer = _rng.randf_range(0.65, 1.25)
		_evaluate_ai_goal()

	var move_dir: Vector3 = Vector3.ZERO
	var outside_zone: bool = safe_zone_ref != null and not safe_zone_ref.is_inside_zone(global_position)

	if outside_zone:
		var zc: Vector3 = Vector3(safe_zone_ref.center_pos.x, 0.0, safe_zone_ref.center_pos.y)
		move_dir = (zc - global_position)
		move_dir.y = 0.0
		if move_dir.length_squared() > 0.1:
			move_dir = move_dir.normalized()
	elif _target_combatant != null and is_instance_valid(_target_combatant) and bool(_target_combatant.get("is_alive")):
		var to_enemy: Vector3 = _target_combatant.global_position - global_position
		var flat_dist: float = Vector2(to_enemy.x, to_enemy.z).length()
		var face_dir: Vector3 = Vector3(to_enemy.x, 0.0, to_enemy.z).normalized()
		if face_dir.length_squared() > 0.01:
			rotation.y = lerp_angle(rotation.y, atan2(-face_dir.x, -face_dir.z), minf(1.0, delta * 8.0))

		if flat_dist > 26.0:
			move_dir = face_dir
		elif flat_dist < 9.0:
			move_dir = -face_dir * 0.6 + face_dir.cross(Vector3.UP) * _strafe_dir * 0.8
		else:
			move_dir = face_dir.cross(Vector3.UP) * _strafe_dir * 0.75

		_shoot_cooldown -= delta
		if _shoot_cooldown <= 0.0 and flat_dist <= 62.0:
			_shoot_cooldown = _rng.randf_range(0.55, 1.05)
			_fire_at_target(_target_combatant)
	else:
		var to_goal: Vector3 = _roam_goal - global_position
		to_goal.y = 0.0
		if to_goal.length() > 2.4:
			move_dir = to_goal.normalized()
			rotation.y = lerp_angle(rotation.y, atan2(-move_dir.x, -move_dir.z), minf(1.0, delta * 6.0))

	if move_dir.length_squared() > 0.01:
		velocity.x = move_dir.x * MOVE_SPEED
		velocity.z = move_dir.z * MOVE_SPEED
	else:
		velocity.x = move_toward(velocity.x, 0.0, 18.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 18.0 * delta)

	move_and_slide()
	if is_on_wall() and is_on_floor():
		velocity.y = 5.8

	if anim_lod_on:
		var in_water: bool = false
		var p_match: Node = get_parent()
		if p_match != null and p_match.get("map_node") != null:
			in_water = global_position.y <= float(p_match.get("map_node").get("water_level_y")) + 0.22
		rig.update_animation(delta, Vector2(velocity.x, velocity.z).length(), is_on_floor(), false, false, in_water)


func _evaluate_ai_goal() -> void:
	_strafe_dir = -1.0 if _rng.randf() < 0.5 else 1.0
	_target_combatant = null
	var nearest_dist: float = 58.0

	for node: Node in get_tree().get_nodes_in_group("combatants"):
		if node == self or not (node is Node3D) or not is_instance_valid(node):
			continue
		if not bool(node.get("is_alive")):
			continue
		if node.get("is_skydiving") == true:
			continue
		var d: float = global_position.distance_to((node as Node3D).global_position)
		if d < nearest_dist and _has_line_of_sight(node as Node3D):
			nearest_dist = d
			_target_combatant = node as Node3D

	# Pick next Dinajpur POI / zone interior waypoint when idle
	if global_position.distance_to(_roam_goal) < 4.5 or (safe_zone_ref != null and not safe_zone_ref.is_inside_zone(_roam_goal)):
		var zc: Vector2 = safe_zone_ref.center_pos if safe_zone_ref != null else Vector2.ZERO
		var rad: float = minf(135.0, safe_zone_ref.current_radius * 0.72) if safe_zone_ref != null else 110.0
		var ang: float = _rng.randf_range(0.0, TAU)
		var r: float = _rng.randf_range(8.0, maxf(12.0, rad))
		_roam_goal = Vector3(zc.x + cos(ang) * r, 0.0, zc.y + sin(ang) * r)


func _has_line_of_sight(target: Node3D) -> bool:
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	var from_pt: Vector3 = global_position + Vector3(0.0, 0.96, 0.0)
	var t_crouch: bool = (target.get("is_crouching") == true) or (target.get("_net_crouching") == true)
	var to_pt: Vector3 = target.global_position + Vector3(0.0, 0.38 if t_crouch else 0.78, 0.0)
	var q: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(from_pt, to_pt, 1 | 2)
	q.exclude = [get_rid()]
	var hit: Dictionary = space.intersect_ray(q)
	return not hit.is_empty() and hit["collider"] == target


func _fire_at_target(target: Node3D) -> void:
	rig.trigger_fire_recoil()
	var muzzle: Vector3 = rig.get_muzzle_global_pos()
	var t_crouch: bool = (target.get("is_crouching") == true) or (target.get("_net_crouching") == true)
	var aim_y: float = 0.36 if t_crouch else 0.75
	var aim_pt: Vector3 = target.global_position + Vector3(
		_rng.randf_range(-0.45, 0.45),
		aim_y + _rng.randf_range(-0.18, 0.18),
		_rng.randf_range(-0.45, 0.45)
	)
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	var q: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(muzzle, muzzle + (aim_pt - muzzle).normalized() * 68.0, 1 | 2)
	q.exclude = [get_rid()]
	var hit: Dictionary = space.intersect_ray(q)
	var end_pt: Vector3 = aim_pt
	if not hit.is_empty():
		end_pt = hit["position"] as Vector3
		var col: Object = hit["collider"]
		if col != null and col.has_method("take_bullet_damage"):
			col.call("take_bullet_damage", _rng.randi_range(9, 15), self, false)
	BulletTracer.spawn(get_parent(), muzzle, end_pt, Color(1.0, 0.45, 0.25))
	GameState.play_3d_sfx_at(self, muzzle, "fire", -5.5, _rng.randf_range(0.95, 1.05), 0.01)
	if NetworkManager.is_online_mode and NetworkManager.is_host() and bot_id >= 0:
		NetworkManager.send_event("bot_fire", {
			"bid": bot_id,
			"ex": end_pt.x,
			"ey": end_pt.y,
			"ez": end_pt.z
		})


func apply_puppet_sync(px: float, py: float, pz: float, pyaw: float, pspd: float, php: int) -> void:
	_net_target_pos = Vector3(px, py, pz)
	_net_target_yaw = pyaw
	_net_spd = pspd
	hp = php
	if _hp_label != null:
		_hp_label.text = "%s [%d HP]" % [display_name, hp]


func play_puppet_fire(end_pt: Vector3) -> void:
	if rig == null or not is_alive:
		return
	rig.trigger_fire_recoil()
	var muz: Vector3 = rig.get_muzzle_global_pos()
	BulletTracer.spawn(get_parent(), muz, end_pt, Color(1.0, 0.45, 0.25))
	GameState.play_3d_sfx_at(self, muz, "fire", -5.5, _rng.randf_range(0.95, 1.05), 0.01)


func take_bullet_damage(amount: int, attacker: Node, is_headshot: bool = false) -> bool:
	if not is_alive:
		return false

	if is_remote_puppet and NetworkManager.is_online_mode:
		var wname: String = "AK-Dinajpur"
		if attacker != null and attacker.has_method("get_current_weapon_spec"):
			wname = String((attacker.call("get_current_weapon_spec") as Dictionary).get("name", wname))
		NetworkManager.send_event("bot_hit", {
			"bid": bot_id,
			"dmg": amount,
			"hs": is_headshot,
			"kid": NetworkManager.my_peer_id,
			"kname": NetworkManager.player_name,
			"wep": wname
		}, NetworkManager.host_peer_id)
		hp = maxi(1, hp - amount)
		if _hp_label != null:
			_hp_label.text = "%s [%d HP]%s" % [display_name, hp, " HEADSHOT!" if is_headshot else ""]
		return false

	hp = maxi(0, hp - amount)
	if _hp_label != null:
		_hp_label.text = "%s [%d HP]%s" % [display_name, hp, " HEADSHOT!" if is_headshot else ""]
	if attacker is Node3D and is_instance_valid(attacker):
		_target_combatant = attacker as Node3D
	if hp <= 0:
		var kname: String = "Survivor"
		var kid: int = 0
		var wep: String = "Rifle"
		if attacker != null and is_instance_valid(attacker):
			kname = String(attacker.get("display_name"))
			if attacker.is_in_group("player"):
				kname = NetworkManager.player_name if NetworkManager.is_online_mode else "YOU"
				kid = NetworkManager.my_peer_id
				if attacker.has_method("get_current_weapon_spec"):
					wep = String((attacker.call("get_current_weapon_spec") as Dictionary).get("name", wep))
		_die(kname, kid, wep)
		return true
	return false


func take_zone_damage(amount: int) -> void:
	if not is_alive or is_remote_puppet:
		return
	if GameState.test_mode_zone_immunity:
		hp = maxi(30, hp - maxi(1, amount / 2))
		return
	hp = maxi(0, hp - amount * 2)
	if hp <= 0:
		_die("Blue Zone", 0, "Blue Zone")


func apply_host_bot_hit(dmg: int, hs: bool, killer_id: int, killer_name: String, wep: String) -> void:
	if not is_alive:
		return
	hp = maxi(0, hp - dmg)
	if _hp_label != null:
		_hp_label.text = "%s [%d HP]%s" % [display_name, hp, " HEADSHOT!" if hs else ""]
	if hp <= 0:
		_die(killer_name, killer_id, wep)


func _die(killer_name: String, killer_id: int = 0, wep: String = "Rifle") -> void:
	if not is_alive:
		return
	is_alive = false
	set_physics_process(false)
	collision_layer = 0
	collision_mask = 0
	if _hp_label != null:
		_hp_label.visible = false

	if NetworkManager.is_online_mode and NetworkManager.is_host() and bot_id >= 0:
		NetworkManager.send_event("bot_died", {
			"bid": bot_id,
			"bname": display_name,
			"kid": killer_id,
			"kname": killer_name,
			"wep": wep
		})

	var drop: LootCrate = LootCrate.new()
	drop.loot_type = _rng.randi_range(0, 5)
	drop.position = global_position
	get_parent().add_child(drop)
	bot_eliminated.emit(display_name, killer_name)

	var anim_len: float = rig.play_death_animation()
	await get_tree().create_timer(maxf(2.2, anim_len)).timeout
	if is_instance_valid(self):
		queue_free()
