class_name BulletTracer
extends Node3D
## Lightweight pooled-style 3D bullet tracer beam + impact spark for mobile & PC.

var _timer: float = 0.09


static func spawn(parent: Node, from_pos: Vector3, to_pos: Vector3, color: Color = Color(1.0, 0.88, 0.35)) -> void:
	var dist: float = from_pos.distance_to(to_pos)
	if dist < 0.25:
		return
	var tracer: BulletTracer = BulletTracer.new()
	parent.add_child(tracer)

	var mid: Vector3 = (from_pos + to_pos) * 0.5
	tracer.global_position = mid
	tracer.look_at_from_position(mid, to_pos, Vector3.UP)

	var mi: MeshInstance3D = MeshInstance3D.new()
	var bm: BoxMesh = BoxMesh.new()
	bm.size = Vector3(0.045, 0.045, dist)
	mi.mesh = bm
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = color
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	tracer.add_child(mi)


func _process(delta: float) -> void:
	_timer -= delta
	if _timer <= 0.0:
		queue_free()
