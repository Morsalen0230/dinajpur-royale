class_name RemotePlayer
extends CharacterBody3D
## Represents a live online friend / rival survivor connected via NetworkManager!
## Smoothly interpolates 3D position, yaw, all 10 Mixamo animations, back/hand AK-47,
## active character skill VFX, gunfire tracers, and synced bullet damage.

var peer_id: int = 0
var display_name: String = "Friend"
var character_id: String = "rocky"
var is_alive: bool = true
var is_skydiving: bool = true
var max_hp: int = 200
var hp: int = 200

var rig: CharacterRig
var _name_label: Label3D

var _target_pos: Vector3 = Vector3.ZERO
var _target_yaw: float = 0.0
var _net_move_speed: float = 0.0
var _net_on_floor: bool = true
var _net_crouching: bool = false
var _net_in_water: bool = false
var _net_gun_equipped: bool = false
var _net_move_dir: Vector2 = Vector2.ZERO


func setup_remote(pid: int, pname: String, char_id: String, start_pos: Vector3) -> void:
	peer_id = pid
	display_name = pname
	character_id = char_id
	position = start_pos
	_target_pos = start_pos


func _ready() -> void:
	add_to_group("combatants")
	add_to_group("remote_players")
	collision_layer = 2
	collision_mask = 0

	var col: CollisionShape3D = CollisionShape3D.new()
	var cap: CapsuleShape3D = CapsuleShape3D.new()
	cap.radius = 0.20
	cap.height = 1.14
	col.shape = cap
	col.position = Vector3(0.0, 0.57, 0.0)
	add_child(col)

	rig = CharacterRig.new()
	rig.scale = Vector3.ONE * 0.64
	add_child(rig)
	rig.setup_character(character_id, true)

	_name_label = Label3D.new()
	_name_label.text = "%s [%d HP]" % [display_name, hp]
	if GameState.ui_font != null:
		_name_label.font = GameState.ui_font
	_name_label.font_size = 26
	_name_label.outline_size = 9
	_name_label.modulate = Color(0.35, 0.95, 1.0)
	_name_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_name_label.position = Vector3(0.0, 1.45, 0.0)
	add_child(_name_label)


func _physics_process(delta: float) -> void:
	if not is_alive:
		return

	# Smooth exponential interpolation (jitter-free even on 4G mobile data!)
	var snap_dist: float = global_position.distance_to(_target_pos)
	if snap_dist > 25.0:
		global_position = _target_pos
	else:
		global_position = global_position.lerp(_target_pos, minf(1.0, delta * 14.0))

	rotation.y = lerp_angle(rotation.y, _target_yaw, minf(1.0, delta * 14.0))

	if rig != null:
		rig.update_animation(
			delta,
			_net_move_speed,
			_net_on_floor,
			_net_crouching,
			is_skydiving,
			_net_in_water,
			_net_gun_equipped,
			_net_move_dir
		)


func apply_net_state(d: Dictionary) -> void:
	if not is_alive:
		return
	_target_pos = Vector3(float(d.get("x", global_position.x)), float(d.get("y", global_position.y)), float(d.get("z", global_position.z)))
	_target_yaw = float(d.get("yaw", rotation.y))
	_net_move_speed = float(d.get("spd", 0.0))
	_net_on_floor = bool(d.get("flr", true))
	_net_crouching = bool(d.get("crch", false))
	is_skydiving = bool(d.get("sky", false))
	_net_in_water = bool(d.get("wtr", false))
	_net_gun_equipped = bool(d.get("gun", false))
	_net_move_dir = Vector2(float(d.get("dx", 0.0)), float(d.get("dy", 0.0)))
	hp = int(d.get("hp", hp))
	if rig != null:
		if d.has("wid"):
			rig.set_weapon_model(String(d.get("wid", "ar47")))
		rig.set_skill_vfx_active(bool(d.get("skl", false)))
	_refresh_overhead_label(false)


func play_remote_action(act: String, extra: Dictionary) -> void:
	if rig == null or not is_alive:
		return
	match act:
		"fire":
			rig.trigger_fire_recoil()
			var end_pt: Vector3 = Vector3(
				float(extra.get("ex", global_position.x)),
				float(extra.get("ey", global_position.y + 1.2)),
				float(extra.get("ez", global_position.z))
			)
			var muz: Vector3 = rig.get_muzzle_global_pos()
			BulletTracer.spawn(get_parent(), muz, end_pt, Color(1.0, 0.78, 0.25))
			GameState.play_3d_sfx_at(self, muz, "fire", -4.0, 1.0, 0.01)
		"reload":
			rig.trigger_reload_animation(float(extra.get("dur", 1.7)))
			GameState.play_3d_sfx_at(self, global_position + Vector3(0.0, 0.9, 0.0), "reload", -5.0, 1.0, 0.22)
		"land":
			rig.trigger_hard_landing()


## Called when local player or host-controlled AI bot shoots this online player!
func take_bullet_damage(amount: int, attacker: Node, is_headshot: bool = false) -> bool:
	if not is_alive or is_skydiving:
		return false

	var attacker_name: String = NetworkManager.player_name
	var weapon_name: String = "AK-Dinajpur"
	if attacker != null and is_instance_valid(attacker):
		var dn: Variant = attacker.get("display_name")
		if dn != null and String(dn) != "YOU":
			attacker_name = String(dn)
		if attacker.has_method("get_current_weapon_spec"):
			var ws: Dictionary = attacker.call("get_current_weapon_spec")
			weapon_name = String(ws.get("name", weapon_name))

	# Send authoritative damage packet directly to that online peer!
	NetworkManager.send_event("player_hit", {
		"dmg": amount,
		"hs": is_headshot,
		"by_id": NetworkManager.my_peer_id if attacker != null and attacker.is_in_group("player") else 0,
		"by_name": attacker_name,
		"wep": weapon_name
	}, peer_id)

	hp = maxi(1, hp - amount)
	_refresh_overhead_label(is_headshot)
	return false


func mark_eliminated_remotely() -> void:
	if not is_alive:
		return
	is_alive = false
	hp = 0
	collision_layer = 0
	if _name_label != null:
		_name_label.visible = false
	var drop: LootCrate = LootCrate.new()
	drop.loot_type = LootCrate.LootType.MEDKIT
	drop.position = global_position
	get_parent().add_child(drop)
	if rig != null:
		var anim_len: float = rig.play_death_animation()
		await get_tree().create_timer(maxf(2.4, anim_len)).timeout
	if is_instance_valid(self):
		queue_free()


func _refresh_overhead_label(headshot: bool) -> void:
	if _name_label != null:
		_name_label.text = "%s [%d HP]%s" % [display_name, hp, " HEADSHOT!" if headshot else ""]
