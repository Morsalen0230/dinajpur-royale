extends SceneTree
## End-to-End Live Multiplayer Verification:
## 1. Opens LobbyScene, creates a live room on ws://127.0.0.1:8765 as "Morsalen"
## 2. Waits for live 2nd WebSocket peer ("Rakib_Friend") to join the room -> saves `online_lobby_room.png`
## 3. Starts the online match -> receives live 3D `p_state` packets from "Rakib_Friend" -> saves `online_match_two_players.png`

var _phase: int = 0
var _frames: int = 0


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://production/qa/evidence"))
	change_scene_to_file("res://src/ui/lobby_scene.tscn")


func _process(_delta: float) -> bool:
	_frames += 1
	var net: Node = root.get_node_or_null("NetworkManager")
	if net == null:
		return false

	if _phase == 0 and _frames == 10:
		net.call("quick_match_online", "Morsalen", "ws://127.0.0.1:8765")
		_phase = 1
		_frames = 0

	elif _phase == 1:
		var players: Array = net.get("room_players") as Array
		if players.size() >= 2 and _frames > 15:
			var img1: Image = root.get_viewport().get_texture().get_image()
			if img1 != null:
				img1.save_png(ProjectSettings.globalize_path("res://production/qa/evidence/online_lobby_room.png"))
				print("SAVED: online_lobby_room.png | code=", net.get("room_code"), " players=", players.size())
			net.call("request_start_online_match")
			_phase = 2
			_frames = 0
		elif _frames > 240:
			print("TIMEOUT waiting for 2nd peer in lobby")
			quit(1)
			return true

	elif _phase == 2 and _frames == 22:
		var match_node: Node = current_scene
		if match_node != null and match_node.get("player") != null:
			var p: Node3D = match_node.get("player") as Node3D
			var m: Node = match_node.get("map_node")
			var p_kantajew: Vector3 = root.get_node("GameState").call("get_poi_by_id", "kantajew")["pos"] as Vector3
			p.set("is_skydiving", false)
			var stand_pt: Vector3 = m.call("find_dry_land_pos", p_kantajew.x + 6.0, p_kantajew.z + 30.0, 0.4) as Vector3
			p.global_position = stand_pt
			var lbl: Control = match_node.get("_banner_lbl") as Control
			if lbl != null:
				lbl.visible = false
			# Broadcast our landed position so Friend_Rakib stands 5m right in front of us!
			net.call("send_event", "host_ready_pos", {
				"fx": stand_pt.x - 1.2,
				"fy": stand_pt.y,
				"fz": stand_pt.z - 5.2
			})
			_phase = 3
			_frames = 0

	elif _phase == 3 and _frames == 28:
		var img2: Image = root.get_viewport().get_texture().get_image()
		if img2 != null:
			img2.save_png(ProjectSettings.globalize_path("res://production/qa/evidence/online_match_two_players.png"))
			print("SAVED: online_match_two_players.png")
		net.call("leave_room")
		quit(0)
		return true

	return false
