class_name TouchJoystick
extends Control
## Free Fire-style Mobile Virtual Analog Joystick (supports multi-touch + mouse drag testing).

var output_vector: Vector2 = Vector2.ZERO
var _touch_index: int = -1
var _mouse_dragging: bool = false
var _knob_offset: Vector2 = Vector2.ZERO


func _gui_input(event: InputEvent) -> void:
	var center: Vector2 = size * 0.5
	var max_rad: float = minf(size.x, size.y) * 0.40

	if event is InputEventScreenTouch:
		var st: InputEventScreenTouch = event as InputEventScreenTouch
		if st.pressed and _touch_index == -1:
			_touch_index = st.index
			_update_knob(st.position - center, max_rad)
			accept_event()
		elif not st.pressed and st.index == _touch_index:
			_reset_knob()
			accept_event()
	elif event is InputEventScreenDrag:
		var sd: InputEventScreenDrag = event as InputEventScreenDrag
		if sd.index == _touch_index:
			_update_knob(sd.position - center, max_rad)
			accept_event()
	elif event is InputEventMouseButton:
		var mb: InputEventMouseButton = event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_mouse_dragging = true
				_update_knob(mb.position - center, max_rad)
				accept_event()
			else:
				_mouse_dragging = false
				_reset_knob()
				accept_event()
	elif event is InputEventMouseMotion and _mouse_dragging:
		var mm: InputEventMouseMotion = event as InputEventMouseMotion
		_update_knob(mm.position - center, max_rad)
		accept_event()


func _update_knob(delta_pos: Vector2, max_rad: float) -> void:
	if delta_pos.length() > max_rad:
		_knob_offset = delta_pos.normalized() * max_rad
	else:
		_knob_offset = delta_pos
	output_vector = _knob_offset / maxf(1.0, max_rad)
	queue_redraw()


func _reset_knob() -> void:
	_touch_index = -1
	_knob_offset = Vector2.ZERO
	output_vector = Vector2.ZERO
	queue_redraw()


func _draw() -> void:
	var center: Vector2 = size * 0.5
	var outer_r: float = minf(size.x, size.y) * 0.44
	draw_circle(center, outer_r, Color(0.08, 0.10, 0.15, 0.45))
	draw_arc(center, outer_r, 0.0, TAU, 36, Color(1.0, 0.85, 0.35, 0.65), 2.5)
	draw_circle(center + _knob_offset, outer_r * 0.40, Color(1.0, 0.72, 0.18, 0.88))
