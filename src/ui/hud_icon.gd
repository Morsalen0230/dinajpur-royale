class_name HudIcon
extends Control
## Lightweight vector icon widget for Mobile HUD & Lobby buttons (0 extra texture bytes).

var icon_type: String = "fire"
var icon_color: Color = Color.WHITE


func _init(p_type: String = "fire", p_color: Color = Color.WHITE, p_size: Vector2 = Vector2(28, 28)) -> void:
	icon_type = p_type
	icon_color = p_color
	custom_minimum_size = p_size
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func set_icon(p_type: String, p_color: Color = icon_color) -> void:
	icon_type = p_type
	icon_color = p_color
	queue_redraw()


func _draw() -> void:
	var c: Vector2 = size * 0.5
	var r: float = minf(size.x, size.y) * 0.38
	var w: float = maxf(2.0, r * 0.19)
	var col: Color = icon_color

	match icon_type:
		"fire":
			draw_arc(c, r * 0.72, 0.0, TAU, 24, col, w)
			draw_circle(c, r * 0.22, col)
			draw_line(c + Vector2(-r, 0), c + Vector2(-r * 0.45, 0), col, w)
			draw_line(c + Vector2(r * 0.45, 0), c + Vector2(r, 0), col, w)
			draw_line(c + Vector2(0, -r), c + Vector2(0, -r * 0.45), col, w)
			draw_line(c + Vector2(0, r * 0.45), c + Vector2(0, r), col, w)
		"reload":
			draw_arc(c, r * 0.72, -PI * 0.75, PI * 0.75, 22, col, w)
			var tip: Vector2 = c + Vector2(cos(PI * 0.75), sin(PI * 0.75)) * (r * 0.72)
			draw_line(tip, tip + Vector2(r * 0.34, -r * 0.08), col, w)
			draw_line(tip, tip + Vector2(r * 0.08, -r * 0.34), col, w)
		"scope":
			draw_arc(c, r * 0.85, 0.0, TAU, 26, col, w)
			draw_arc(c, r * 0.34, 0.0, TAU, 18, col, w * 0.85)
			draw_line(c + Vector2(-r * 0.85, 0), c + Vector2(r * 0.85, 0), col, w * 0.7)
			draw_line(c + Vector2(0, -r * 0.85), c + Vector2(0, r * 0.85), col, w * 0.7)
		"jump":
			draw_line(c + Vector2(0, r * 0.75), c + Vector2(0, -r * 0.65), col, w * 1.1)
			draw_line(c + Vector2(-r * 0.52, -r * 0.15), c + Vector2(0, -r * 0.72), col, w * 1.1)
			draw_line(c + Vector2(r * 0.52, -r * 0.15), c + Vector2(0, -r * 0.72), col, w * 1.1)
			draw_line(c + Vector2(-r * 0.55, r * 0.82), c + Vector2(r * 0.55, r * 0.82), col, w)
		"sit":
			# Crouch / Sit silhouette
			draw_circle(c + Vector2(-r * 0.15, -r * 0.55), r * 0.22, col)
			draw_line(c + Vector2(-r * 0.15, -r * 0.30), c + Vector2(-r * 0.25, r * 0.20), col, w * 1.15)
			draw_line(c + Vector2(-r * 0.25, r * 0.20), c + Vector2(r * 0.35, r * 0.25), col, w * 1.15)
			draw_line(c + Vector2(r * 0.35, r * 0.25), c + Vector2(r * 0.25, r * 0.78), col, w * 1.15)
			draw_line(c + Vector2(-r * 0.65, r * 0.82), c + Vector2(r * 0.65, r * 0.82), col, w * 0.85)
		"sprint":
			# Double forward chevron + runner slant
			for x_off: float in [-r * 0.35, r * 0.18]:
				draw_line(c + Vector2(x_off - r * 0.25, -r * 0.55), c + Vector2(x_off + r * 0.28, 0.0), col, w * 1.1)
				draw_line(c + Vector2(x_off - r * 0.25, r * 0.55), c + Vector2(x_off + r * 0.28, 0.0), col, w * 1.1)
		"gun":
			draw_rect(Rect2(c + Vector2(-r * 0.85, -r * 0.22), Vector2(r * 1.45, r * 0.34)), col)
			draw_rect(Rect2(c + Vector2(-r * 0.45, r * 0.10), Vector2(r * 0.32, r * 0.55)), col)
			draw_line(c + Vector2(r * 0.55, -r * 0.05), c + Vector2(r * 0.92, -r * 0.05), col, w)
		"fist":
			draw_rect(Rect2(c + Vector2(-r * 0.52, -r * 0.40), Vector2(r * 1.04, r * 0.80)), col, false, w)
			draw_line(c + Vector2(-r * 0.18, -r * 0.40), c + Vector2(-r * 0.18, r * 0.05), col, w * 0.8)
			draw_line(c + Vector2(r * 0.18, -r * 0.40), c + Vector2(r * 0.18, r * 0.05), col, w * 0.8)
		"medkit":
			draw_rect(Rect2(c + Vector2(-r * 0.72, -r * 0.58), Vector2(r * 1.44, r * 1.16)), col, false, w)
			draw_line(c + Vector2(-r * 0.38, 0), c + Vector2(r * 0.38, 0), col, w * 1.2)
			draw_line(c + Vector2(0, -r * 0.38), c + Vector2(0, r * 0.38), col, w * 1.2)
		"skill":
			# Lightning bolt
			var pts: PackedVector2Array = PackedVector2Array([
				c + Vector2(r * 0.12, -r * 0.85),
				c + Vector2(-r * 0.42, r * 0.06),
				c + Vector2(r * 0.02, r * 0.06),
				c + Vector2(-r * 0.14, r * 0.85),
				c + Vector2(r * 0.46, -r * 0.08),
				c + Vector2(r * 0.02, -r * 0.08)
			])
			draw_colored_polygon(pts, col)
		"play":
			var pts: PackedVector2Array = PackedVector2Array([
				c + Vector2(-r * 0.45, -r * 0.68),
				c + Vector2(r * 0.72, 0.0),
				c + Vector2(-r * 0.45, r * 0.68)
			])
			draw_colored_polygon(pts, col)
		"lobby":
			draw_rect(Rect2(c + Vector2(-r * 0.62, -r * 0.15), Vector2(r * 1.24, r * 0.82)), col, false, w)
			draw_line(c + Vector2(-r * 0.78, -r * 0.12), c + Vector2(0, -r * 0.78), col, w)
			draw_line(c + Vector2(0, -r * 0.78), c + Vector2(r * 0.78, -r * 0.12), col, w)
		"graphics":
			draw_rect(Rect2(c + Vector2(-r * 0.78, -r * 0.56), Vector2(r * 1.56, r * 1.12)), col, false, w)
			draw_line(c + Vector2(-r * 0.35, r * 0.76), c + Vector2(r * 0.35, r * 0.76), col, w)
		"touch":
			draw_rect(Rect2(c + Vector2(-r * 0.48, -r * 0.78), Vector2(r * 0.96, r * 1.56)), col, false, w)
			draw_circle(c + Vector2(0, r * 0.46), r * 0.12, col)
		"room":
			draw_circle(c + Vector2(-r * 0.30, -r * 0.28), r * 0.24, col)
			draw_circle(c + Vector2(r * 0.32, -r * 0.22), r * 0.20, col)
			draw_arc(c + Vector2(-r * 0.30, r * 0.56), r * 0.46, PI, TAU, 14, col, w)
			draw_arc(c + Vector2(r * 0.32, r * 0.56), r * 0.38, PI, TAU, 14, col, w)
		"user":
			draw_circle(c + Vector2(0, -r * 0.32), r * 0.30, col)
			draw_arc(c + Vector2(0, r * 0.66), r * 0.58, PI, TAU, 16, col, w)
