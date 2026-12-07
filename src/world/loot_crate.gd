# res://src/world/loot_crate.gd
class_name LootCrate
extends Area3D
## Auto-pickup 3D Free Fire Loot Box (`clean_loot_box.scn`) + floating 3D weapons (`AK`, `UMP`, `M1887`, `AWM`).

enum LootType {
	WEAPON_AR,
	WEAPON_SMG,
	WEAPON_SHOTGUN,
	WEAPON_SNIPER,
	MEDKIT,
	ARMOR_VEST
}

@export var loot_type: int = LootType.MEDKIT
var crate_id: int = -1
var collected: bool = false
var _visual_root: Node3D
var _spin_time: float = 0.0


func _ready() -> void:
	collision_layer = 4
	collision_mask = 2
	monitoring = true
	body_entered.connect(_on_body_entered)
	_build_visual()
	set_process(false)
	var vis_notif: VisibleOnScreenNotifier3D = VisibleOnScreenNotifier3D.new()
	vis_notif.aabb = AABB(Vector3(-1.0, 0.0, -1.0), Vector3(2.0, 1.8, 2.0))
	vis_notif.screen_entered.connect(func() -> void: if not collected: set_process(true))
	vis_notif.screen_exited.connect(func() -> void: set_process(false))
	add_child(vis_notif)


func _process(delta: float) -> void:
	if collected or _visual_root == null:
		return
	_spin_time += delta * 2.0
	_visual_root.rotation.y = _spin_time
	_visual_root.position.y = 0.54 + sin(_spin_time * 1.6) * 0.08


func _build_visual() -> void:
	var col_shape: CollisionShape3D = CollisionShape3D.new()
	var sphere: SphereShape3D = SphereShape3D.new()
	sphere.radius = 1.65
	col_shape.shape = sphere
	col_shape.position = Vector3(0.0, 0.6, 0.0)
	add_child(col_shape)

	var item_color: Color = _get_loot_color()
	var pad_mesh: CylinderMesh = CylinderMesh.new()
	pad_mesh.top_radius = 0.78
	pad_mesh.bottom_radius = 0.88
	pad_mesh.height = 0.05
	pad_mesh.radial_segments = 16
	var pad_inst: MeshInstance3D = MeshInstance3D.new()
	pad_inst.mesh = pad_mesh
	pad_inst.position = Vector3(0.0, 0.03, 0.0)

	var pad_mat: StandardMaterial3D = StandardMaterial3D.new()
	pad_mat.albedo_color = Color(item_color.r, item_color.g, item_color.b, 0.52)
	pad_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	pad_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	pad_inst.material_override = pad_mat
	pad_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pad_inst.visibility_range_end = 68.0
	add_child(pad_inst)

	# Authentic 160-vertex 3D Free Fire Skull Loot Box resting on the ground pad!
	var crate_3d: Node3D = GlbAssetLoader.spawn_loot_box_model(0.95)
	if crate_3d != null:
		crate_3d.position = Vector3(0.0, 0.05, 0.0)
		var c_meshes: Array[MeshInstance3D] = []
		GlbAssetLoader.collect_meshes(crate_3d, c_meshes)
		for cmi: MeshInstance3D in c_meshes:
			cmi.visibility_range_end = 70.0
		add_child(crate_3d)

	_visual_root = Node3D.new()
	_visual_root.position = Vector3(0.0, 0.54, 0.0)
	add_child(_visual_root)

	var wid: String = _get_loot_weapon_id()
	if wid != "":
		var w_3d: Node3D = GlbAssetLoader.spawn_weapon_by_id(wid, 0.92)
		if w_3d != null:
			var w_meshes: Array[MeshInstance3D] = []
			GlbAssetLoader.collect_meshes(w_3d, w_meshes)
			for wmi: MeshInstance3D in w_meshes:
				wmi.visibility_range_end = 66.0
			_visual_root.add_child(w_3d)

	var lbl: Label3D = Label3D.new()
	lbl.text = _get_loot_label()
	if GameState.ui_font != null:
		lbl.font = GameState.ui_font
	lbl.font_size = 24
	lbl.outline_size = 7
	lbl.modulate = item_color.lightened(0.35)
	lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lbl.visibility_range_end = 48.0
	lbl.position = Vector3(0.0, 1.02, 0.0)
	add_child(lbl)


func _get_loot_weapon_id() -> String:
	match loot_type:
		LootType.WEAPON_AR:
			return "ar47"
		LootType.WEAPON_SMG:
			return "ump"
		LootType.WEAPON_SHOTGUN:
			return "m1887"
		LootType.WEAPON_SNIPER:
			return "awm"
	return ""


func _get_loot_color() -> Color:
	match loot_type:
		LootType.WEAPON_AR:
			return Color(0.95, 0.50, 0.15)
		LootType.WEAPON_SMG:
			return Color(0.32, 0.75, 1.0)
		LootType.WEAPON_SHOTGUN:
			return Color(0.92, 0.24, 0.28)
		LootType.WEAPON_SNIPER:
			return Color(0.25, 0.88, 0.52)
		LootType.MEDKIT:
			return Color(0.22, 0.90, 0.35)
		LootType.ARMOR_VEST:
			return Color(0.28, 0.68, 0.98)
	return Color.WHITE


func _get_loot_label() -> String:
	match loot_type:
		LootType.WEAPON_AR:
			return "AK"
		LootType.WEAPON_SMG:
			return "UMP"
		LootType.WEAPON_SHOTGUN:
			return "M1887"
		LootType.WEAPON_SNIPER:
			return "AWM"
		LootType.MEDKIT:
			return "+HP"
		LootType.ARMOR_VEST:
			return "+Vest"
	return "Loot"


func _on_body_entered(body: Node3D) -> void:
	if collected:
		return
	if body != null and body.is_in_group("player") and body.has_method("collect_loot"):
		var picked: bool = bool(body.call("collect_loot", loot_type))
		if picked:
			if crate_id >= 0 and NetworkManager.is_online_mode:
				NetworkManager.send_event("loot_taken", {"cid": crate_id})
			consume_crate()


func consume_crate() -> void:
	if collected:
		return
	collected = true
	set_process(false)
	visible = false
	set_deferred("monitoring", false)
	queue_free()
