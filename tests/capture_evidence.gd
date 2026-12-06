extends SceneTree
## Verifies BOTH Unarmed Back-Slung AK-47 (`Running.fbx`) AND Armed Two-Hand AK-47 (`Strafe.fbx`)!

var _step: int = 0
var _wait_frames: int = 0


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://production/qa/evidence"))
	var gs: Node = root.get_node_or_null("GameState")
	if gs != null:
		gs.set("force_mobile_hud", false)
		gs.set("selected_drop_poi_id", "kantajew")
	change_scene_to_file("res://src/world/match_scene.tscn")


func _process(_delta: float) -> bool:
	_wait_frames += 1

	if _step == 0 and _wait_frames == 18:
		var match_node: Node = current_scene
		if match_node != null:
			var p: Node3D = match_node.get("player") as Node3D
			var m: Node = match_node.get("map_node")
			if p != null and m != null:
				var p_kantajew: Vector3 = root.get_node("GameState").call("get_poi_by_id", "kantajew")["pos"] as Vector3
				p.set("is_skydiving", false)
				p.call("set_gun_holstered", true)
				var stand_pt: Vector3 = m.call("find_dry_land_pos", p_kantajew.x + 8.0, p_kantajew.z + 32.0, 0.4) as Vector3
				p.global_position = stand_pt
				p.set("mobile_move_vec", Vector2(0.0, -0.95)) # Unarmed Running.fbx with AK-47 on back!
				var lbl: Control = match_node.get("_banner_lbl") as Control
				if lbl != null:
					lbl.visible = false
		_step = 1
		_wait_frames = 0

	elif _step == 1 and _wait_frames == 16:
		var img1: Image = root.get_viewport().get_texture().get_image()
		if img1 != null:
			img1.save_png(ProjectSettings.globalize_path("res://production/qa/evidence/unarmed_back_gun_run.png"))
			print("SAVED: unarmed_back_gun_run.png")

		# Now equip gun (`switch_weapon_slot(0)`) & test Strafe.fbx!
		var match_node: Node = current_scene
		if match_node != null:
			var p: Node3D = match_node.get("player") as Node3D
			if p != null:
				p.call("switch_weapon_slot", 0)
				p.set("mobile_move_vec", Vector2(0.85, 0.0))
		_step = 2
		_wait_frames = 0

	elif _step == 2 and _wait_frames == 16:
		var img2: Image = root.get_viewport().get_texture().get_image()
		if img2 != null:
			img2.save_png(ProjectSettings.globalize_path("res://production/qa/evidence/armed_strafe_and_aim.png"))
			print("SAVED: armed_strafe_and_aim.png")
		quit(0)
		return true

	return false
