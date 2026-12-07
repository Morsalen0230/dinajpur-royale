class_name MinimapWidget
extends Control
## Free Fire-style Dinajpur Bermuda Radar / Full Map widget:
## Draws island coastline, Punarbhaba River, highways, 9 Dinajpur POIs,
## shrinking Blue Safe Zone, Player direction arrow, and nearby bots.

var player_ref: Node3D
var safe_zone_ref: SafeZone
var show_full_map: bool = false
var highlight_poi_id: String = ""
var _redraw_accum: float = 0.0


func _process(delta: float) -> void:
	if not visible:
		return
	_redraw_accum += delta
	if _redraw_accum >= 0.10:
		_redraw_accum = 0.0
		queue_redraw()


func _draw() -> void:
	var rect_sz: Vector2 = size
	var half_map: float = GameState.map_size * 0.5 # 180m

	# Ocean background + Dinajpur island base
	draw_rect(Rect2(Vector2.ZERO, rect_sz), Color(0.07, 0.28, 0.46, 0.92), true)
	var pad: Vector2 = rect_sz * 0.05
	var island_rect: Rect2 = Rect2(pad, rect_sz - pad * 2.0)
	draw_rect(island_rect, Color(0.82, 0.74, 0.52, 0.95), true)

	var grass_pad: Vector2 = rect_sz * 0.075
	var grass_rect: Rect2 = Rect2(grass_pad, rect_sz - grass_pad * 2.0)
	draw_rect(grass_rect, Color(0.20, 0.44, 0.20, 0.96), true)

	# Punarbhaba River (X = +36 in world -180..+180)
	var river_x: float = _world_to_map(Vector2(36.0, 0.0), grass_rect, half_map).x
	draw_line(
		Vector2(river_x, grass_rect.position.y),
		Vector2(river_x, grass_rect.end.y),
		Color(0.14, 0.56, 0.84, 0.95),
		maxf(3.0, rect_sz.x * 0.022)
	)

	# Main Dinajpur Roads
	var road_col: Color = Color(0.32, 0.34, 0.36, 0.85)
	draw_line(
		_world_to_map(Vector2(-120.0, -14.0), grass_rect, half_map),
		_world_to_map(Vector2(135.0, -14.0), grass_rect, half_map),
		road_col, 2.0
	)
	draw_line(
		_world_to_map(Vector2(-84.0, -105.0), grass_rect, half_map),
		_world_to_map(Vector2(-84.0, 115.0), grass_rect, half_map),
		road_col, 2.0
	)
	draw_line(
		_world_to_map(Vector2(96.0, -105.0), grass_rect, half_map),
		_world_to_map(Vector2(96.0, 105.0), grass_rect, half_map),
		road_col, 2.0
	)

	# Ramsagar Dighi water patch
	var ram_pt: Vector2 = _world_to_map(Vector2(72.0, 82.0), grass_rect, half_map)
	draw_rect(Rect2(ram_pt - Vector2(6, 9), Vector2(12, 18)), Color(0.12, 0.62, 0.82), true)

	# Draw Dinajpur POIs
	var font: Font = GameState.ui_font if GameState.ui_font != null else ThemeDB.fallback_font
	var fsize: int = 13 if show_full_map else 9
	for poi: Dictionary in GameState.dinajpur_pois:
		var wpos: Vector3 = poi["pos"] as Vector3
		var mpt: Vector2 = _world_to_map(Vector2(wpos.x, wpos.z), grass_rect, half_map)
		var pcol: Color = poi["color"] as Color
		var is_sel: bool = String(poi["id"]) == highlight_poi_id
		draw_circle(mpt, 6.5 if is_sel else 4.0, Color(1.0, 0.90, 0.25) if is_sel else pcol)
		if is_sel:
			draw_arc(mpt, 10.5, 0.0, TAU, 24, Color(1.0, 0.88, 0.20), 2.2)

		var label_txt: String = String(poi["name"]) if show_full_map else String(poi["en_name"]).split(" ")[0]
		if show_full_map or rect_sz.x >= 165.0:
			draw_string(
				font,
				mpt + Vector2(-24.0, -7.0),
				label_txt,
				HORIZONTAL_ALIGNMENT_LEFT,
				-1,
				fsize,
				Color(1.0, 0.98, 0.88)
			)

	# Draw Shrinking Blue Safe Zone
	if safe_zone_ref != null and is_instance_valid(safe_zone_ref):
		var zc: Vector2 = _world_to_map(safe_zone_ref.center_pos, grass_rect, half_map)
		var zr: float = (safe_zone_ref.current_radius / GameState.map_size) * grass_rect.size.x
		draw_arc(zc, zr, 0.0, TAU, 48, Color(0.22, 0.76, 1.0, 0.95), 2.2)
		var tc: Vector2 = _world_to_map(safe_zone_ref.target_center, grass_rect, half_map)
		var tr: float = (safe_zone_ref.target_radius / GameState.map_size) * grass_rect.size.x
		draw_arc(tc, tr, 0.0, TAU, 36, Color(1.0, 1.0, 1.0, 0.55), 1.2)

	# Nearby Bots & Online Rival Players radar dots (within 95m)
	if player_ref != null and is_instance_valid(player_ref):
		for bnode: Node in get_tree().get_nodes_in_group("bots"):
			if bnode is Node3D and is_instance_valid(bnode) and bool(bnode.get("is_alive")):
				var bp: Vector3 = (bnode as Node3D).global_position
				if player_ref.global_position.distance_to(bp) <= 85.0:
					var bpt: Vector2 = _world_to_map(Vector2(bp.x, bp.z), grass_rect, half_map)
					draw_circle(bpt, 3.2, Color(1.0, 0.25, 0.22))

		for rnode: Node in get_tree().get_nodes_in_group("remote_players"):
			if rnode is Node3D and is_instance_valid(rnode) and bool(rnode.get("is_alive")):
				var rp: Vector3 = (rnode as Node3D).global_position
				var rpt: Vector2 = _world_to_map(Vector2(rp.x, rp.z), grass_rect, half_map)
				draw_circle(rpt, 4.4, Color(0.25, 0.95, 1.0))

		# Player directional arrow
		var pp: Vector3 = player_ref.global_position
		var ppt: Vector2 = _world_to_map(Vector2(pp.x, pp.z), grass_rect, half_map)
		var fwd3: Vector3 = -player_ref.global_transform.basis.z
		var fwd2: Vector2 = Vector2(fwd3.x, fwd3.z).normalized()
		var side2: Vector2 = Vector2(-fwd2.y, fwd2.x)
		var pts: PackedVector2Array = PackedVector2Array([
			ppt + fwd2 * 7.5,
			ppt - fwd2 * 5.0 + side2 * 4.8,
			ppt - fwd2 * 5.0 - side2 * 4.8
		])
		draw_colored_polygon(pts, Color(1.0, 0.92, 0.18))

	draw_rect(Rect2(Vector2.ZERO, rect_sz), Color(0.95, 0.76, 0.25, 0.85), false, 2.0)


func _world_to_map(w2: Vector2, map_rect: Rect2, half_extent: float) -> Vector2:
	var nx: float = clampf((w2.x + half_extent) / (half_extent * 2.0), 0.0, 1.0)
	var ny: float = clampf((w2.y + half_extent) / (half_extent * 2.0), 0.0, 1.0)
	return map_rect.position + Vector2(nx * map_rect.size.x, ny * map_rect.size.y)
