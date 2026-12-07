class_name SafeZone
extends Node3D
## Free Fire-style shrinking Blue Safe Zone with phase timer, warning, and tick damage.

signal phase_changed(phase_num: int, damage_per_sec: float)

var center_pos: Vector2 = Vector2.ZERO
var current_radius: float = 195.0
var target_radius: float = 140.0
var target_center: Vector2 = Vector2.ZERO

var current_phase: int = 1
var max_phases: int = 4
var phase_timer: float = 210.0
var is_shrinking: bool = false
var shrink_speed: float = 0.95
var damage_per_sec: float = 4.0

var _zone_mesh_inst: MeshInstance3D
var _cyl_mesh: CylinderMesh
var _damage_accum: float = 0.0


func _ready() -> void:
	var rng: RandomNumberGenerator = RandomNumberGenerator.new()
	if NetworkManager.is_online_mode:
		rng.seed = NetworkManager.match_seed + 77
	else:
		rng.randomize()
	target_center = Vector2(rng.randf_range(-38.0, 38.0), rng.randf_range(-38.0, 38.0))
	_build_zone_wall()


func apply_net_sync(d: Dictionary) -> void:
	center_pos = Vector2(float(d.get("cx", center_pos.x)), float(d.get("cy", center_pos.y)))
	current_radius = float(d.get("cr", current_radius))
	target_center = Vector2(float(d.get("tx", target_center.x)), float(d.get("ty", target_center.y)))
	target_radius = float(d.get("tr", target_radius))
	current_phase = int(d.get("ph", current_phase))
	phase_timer = float(d.get("tm", phase_timer))
	is_shrinking = bool(d.get("sh", is_shrinking))
	damage_per_sec = float(d.get("dmg", damage_per_sec))
	_update_visual()


func _process(delta: float) -> void:
	if not is_shrinking:
		phase_timer -= delta
		if phase_timer <= 0.0:
			is_shrinking = true
	else:
		current_radius = move_toward(current_radius, target_radius, shrink_speed * delta)
		center_pos = center_pos.move_toward(target_center, shrink_speed * 0.35 * delta)
		_update_visual()
		if absf(current_radius - target_radius) < 0.2:
			is_shrinking = false
			if current_phase < max_phases:
				current_phase += 1
				phase_timer = maxf(120.0, 210.0 - float(current_phase) * 25.0)
				target_radius = maxf(24.0, target_radius * 0.58)
				damage_per_sec = 3.0 + float(current_phase) * 2.5
				phase_changed.emit(current_phase, damage_per_sec)
			else:
				phase_timer = 999.0

	_damage_accum += delta
	if _damage_accum >= 1.0:
		_damage_accum -= 1.0
		_apply_zone_damage()


func is_inside_zone(world_pos: Vector3) -> bool:
	var p2: Vector2 = Vector2(world_pos.x, world_pos.z)
	return p2.distance_to(center_pos) <= current_radius


func get_status_text() -> String:
	if is_shrinking:
		return "জোন ছোট হচ্ছে! (Phase %d)" % current_phase
	return "সেফ জোন শ্রিংক: %ds (Phase %d)" % [ceili(maxf(0.0, phase_timer)), current_phase]


func _build_zone_wall() -> void:
	_cyl_mesh = CylinderMesh.new()
	_cyl_mesh.top_radius = current_radius
	_cyl_mesh.bottom_radius = current_radius
	_cyl_mesh.height = 96.0
	_cyl_mesh.radial_segments = 48
	_cyl_mesh.cap_top = false
	_cyl_mesh.cap_bottom = false

	_zone_mesh_inst = MeshInstance3D.new()
	_zone_mesh_inst.mesh = _cyl_mesh
	_zone_mesh_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color(0.12, 0.56, 1.0, 0.22)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_zone_mesh_inst.material_override = mat
	add_child(_zone_mesh_inst)
	_update_visual()


func _update_visual() -> void:
	if _zone_mesh_inst == null:
		return
	_zone_mesh_inst.position = Vector3(center_pos.x, 22.0, center_pos.y)
	var scale_ratio: float = current_radius / 195.0
	_zone_mesh_inst.scale = Vector3(scale_ratio, 1.0, scale_ratio)


func _apply_zone_damage() -> void:
	var combatants: Array[Node] = get_tree().get_nodes_in_group("combatants")
	for node: Node in combatants:
		if node is Node3D and is_instance_valid(node):
			var n3: Node3D = node as Node3D
			if not is_inside_zone(n3.global_position):
				if n3.has_method("take_zone_damage"):
					n3.call("take_zone_damage", int(roundf(damage_per_sec)))
