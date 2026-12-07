class_name LootCrate
extends Area3D
## Free Fire-style auto-pickup loot crate / supply item on the Dinajpur map.

enum LootType {
	WEAPON_AR,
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
	_spin_time += delta * 2.2
	_visual_root.rotation.y = _spin_time
	_visual_root.position.y = 0.45 + sin(_spin_time * 1.6) * 0.12


func _build_visual() -> void:
	var col_shape: CollisionShape3D = CollisionShape3D.new()
	var sphere: SphereShape3D = SphereShape3D.new()
	sphere.radius = 1.65
	col_shape.shape = sphere
	col_shape.position = Vector3(0.0, 0.6, 0.0)
	add_child(col_shape)

	# Glowing Free Fire-style ground ring pad
	var pad_mesh: CylinderMesh = CylinderMesh.new()
	pad_mesh.top_radius = 0.85
	pad_mesh.bottom_radius = 0.95
	pad_mesh.height = 0.06
	pad_mesh.radial_segments = 16
	var pad_inst: MeshInstance3D = MeshInstance3D.new()
	pad_inst.mesh = pad_mesh
	pad_inst.position = Vector3(0.0, 0.04, 0.0)

	var item_color: Color = _get_loot_color()
	var pad_mat: StandardMaterial3D = StandardMaterial3D.new()
	pad_mat.albedo_color = Color(item_color.r, item_color.g, item_color.b, 0.55)
	pad_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	pad_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	pad_inst.material_override = pad_mat
	pad_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pad_inst.visibility_range_end = 68.0
	add_child(pad_inst)

	_visual_root = Node3D.new()
	_visual_root.position = Vector3(0.0, 0.45, 0.0)
	add_child(_visual_root)

	var box_mat: StandardMaterial3D = StandardMaterial3D.new()
	box_mat.albedo_color = item_color
	box_mat.roughness = 0.35
	box_mat.metallic = 0.25

	var used_glb_gun: bool = false
	if loot_type in [LootType.WEAPON_AR, LootType.WEAPON_SHOTGUN, LootType.WEAPON_SNIPER]:
		var w_glb: Node3D = GlbAssetLoader.spawn_weapon_model("res://assets/weapons/ak47.glb", 0.95)
		if w_glb != null:
			var w_meshes: Array[MeshInstance3D] = []
			GlbAssetLoader.collect_meshes(w_glb, w_meshes)
			for wmi: MeshInstance3D in w_meshes:
				wmi.visibility_range_end = 68.0
			_visual_root.add_child(w_glb)
			used_glb_gun = true

	if not used_glb_gun:
		var box: MeshInstance3D = MeshInstance3D.new()
		var bmesh: BoxMesh = BoxMesh.new()
		if loot_type in [LootType.WEAPON_AR, LootType.WEAPON_SHOTGUN, LootType.WEAPON_SNIPER]:
			bmesh.size = Vector3(0.95, 0.26, 0.32)
		elif loot_type == LootType.MEDKIT:
			bmesh.size = Vector3(0.52, 0.38, 0.42)
		else:
			bmesh.size = Vector3(0.56, 0.62, 0.28)
		box.mesh = bmesh
		box.material_override = box_mat
		box.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		box.visibility_range_end = 68.0
		_visual_root.add_child(box)

	var lbl: Label3D = Label3D.new()
	lbl.text = _get_loot_label()
	if GameState.ui_font != null:
		lbl.font = GameState.ui_font
	lbl.font_size = 26
	lbl.outline_size = 8
	lbl.modulate = item_color.lightened(0.35)
	lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lbl.no_depth_test = false
	lbl.visibility_range_end = 52.0
	lbl.position = Vector3(0.0, 1.15, 0.0)
	add_child(lbl)


func _get_loot_color() -> Color:
	match loot_type:
		LootType.WEAPON_AR:
			return Color(0.95, 0.50, 0.15)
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
			return "AK-Dinajpur [AR]"
		LootType.WEAPON_SHOTGUN:
			return "M1887 [Shotgun]"
		LootType.WEAPON_SNIPER:
			return "AWM [Sniper]"
		LootType.MEDKIT:
			return "+Medkit"
		LootType.ARMOR_VEST:
			return "+Vest Lv.3"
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
