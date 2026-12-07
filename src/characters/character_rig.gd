class_name CharacterRig
extends Node3D
## Skinned 3D Mixamo FBX Character Rig (`hero_base.fbx`) with:
## - Upright, smooth Unarmed Walk (`walk_unarmed`) & Unarmed Fist-Sprint (`sprint_unarmed`)
##   with 3D `ak47.glb` slung diagonally on his back (`mixamorig_Spine2`) — ZERO unwanted flips!
## - Parkour Dive-Roll (`parkour_roll` from `anim_running_unarmed.fbx`) triggered ONLY when
##   jumping/landing from high places or parachute!
## - Full Armed Two-Hand Rifle Grip (`idle_armed`, `run_armed`, `strafe`, `shoot`, `reload`)
## - `swim` in water & `death` collapse on elimination!

const HERO_BASE_PATH: String = "res://assets/characters/clean_hero.scn"
const MERGED_ANIMS_PATH: String = "res://assets/characters/merged_mixamo_anims.res"
const CLEAN_AK47_PATH: String = "res://assets/weapons/clean_ak47.scn"
const EXTRA_ANIMS: Dictionary = {
	"shoot":        { "path": "res://assets/characters/anim_fire_burst.fbx",      "loop": Animation.LOOP_LINEAR, "in_place": true },
	"run_armed":    { "path": "res://assets/characters/anim_run_forward.fbx",     "loop": Animation.LOOP_LINEAR, "in_place": true },
	"strafe":       { "path": "res://assets/characters/anim_strafe.fbx",          "loop": Animation.LOOP_LINEAR, "in_place": true },
	"reload":       { "path": "res://assets/characters/anim_reload.fbx",          "loop": Animation.LOOP_NONE,   "in_place": true },
	"walk_raw":     { "path": "res://assets/characters/anim_start_walking.fbx",   "loop": Animation.LOOP_LINEAR, "in_place": true },
	"parkour_raw":  { "path": "res://assets/characters/anim_running_unarmed.fbx", "loop": Animation.LOOP_NONE,   "in_place": true },
	"hard_landing": { "path": "res://assets/characters/anim_hard_landing.fbx",    "loop": Animation.LOOP_NONE,   "in_place": true },
	"swim":         { "path": "res://assets/characters/anim_swimming.fbx",        "loop": Animation.LOOP_LINEAR, "in_place": true },
	"death":        { "path": "res://assets/characters/anim_death_forward.fbx",   "loop": Animation.LOOP_NONE,   "in_place": false }
}

static var _shared_anim_lib: AnimationLibrary = null
static var _clean_ak_scene: PackedScene = null

var character_id: String = "rocky"
var using_custom_glb: bool = false
var is_dead_state: bool = false
var _lod_active: bool = true

var _anim_player: AnimationPlayer
var _skeleton: Skeleton3D
var _body_root: Node3D
var _rhand_bone_idx: int = -1
var _lhand_bone_idx: int = -1
var _spine_bone_idx: int = -1
var _gun_holder: Node3D
var _active_weapon_visual: Node3D
var current_weapon_id: String = "ar47"
var _muzzle_node: Marker3D
var _muzzle_flash_mesh: MeshInstance3D
var _parachute_node: Node3D
var _skill_vfx_node: MeshInstance3D

var _current_anim: String = ""
var _shoot_hold_timer: float = 0.0
var _reload_anim_timer: float = 0.0
var _reload_speed_scale: float = 1.0
var _landing_anim_timer: float = 0.0
var _muzzle_timer: float = 0.0


func setup_character(char_id: String, show_weapon: bool = true) -> void:
	character_id = char_id
	is_dead_state = false
	_current_anim = ""
	_reload_anim_timer = 0.0
	_landing_anim_timer = 0.0
	for child: Node in get_children():
		child.queue_free()

	_anim_player = null
	_skeleton = null
	_rhand_bone_idx = -1
	_lhand_bone_idx = -1
	_spine_bone_idx = -1
	_gun_holder = null
	_active_weapon_visual = null
	using_custom_glb = false

	_body_root = Node3D.new()
	_body_root.name = "BodyRoot"
	add_child(_body_root)

	var char_data: Dictionary = GameState.characters.get(char_id, GameState.characters["rocky"])
	var model_path: String = GameState.resolve_character_glb_path(char_id)
	if model_path == "":
		model_path = HERO_BASE_PATH

	var model_inst: Node3D = GameState.instantiate_glb_model(model_path)
	if model_inst != null:
		using_custom_glb = true
		model_inst.rotation_degrees.y = 180.0
		_strip_micro_face_meshes(model_inst)
		_body_root.add_child(model_inst)
		_skeleton = _find_skeleton(model_inst)
		_anim_player = _find_anim_player(model_inst)

		var tint: Color = char_data.get("outfit_tint", Color.WHITE) as Color
		if tint != Color.WHITE:
			_apply_character_tint(model_inst, tint)

		if _anim_player != null:
			_attach_merged_mixamo_library(_anim_player)

		if show_weapon:
			_attach_weapon_rig()

	_build_parachute_glider(char_data["accent_color"] as Color, char_data["primary_color"] as Color)
	_build_skill_aura_vfx(char_id, char_data["accent_color"] as Color)
	_play_mixamo("idle_armed", 0.35)


func _attach_merged_mixamo_library(ap: AnimationPlayer) -> void:
	if _shared_anim_lib == null and ResourceLoader.exists(MERGED_ANIMS_PATH):
		var prebaked: Resource = load(MERGED_ANIMS_PATH)
		if prebaked is AnimationLibrary:
			_shared_anim_lib = prebaked as AnimationLibrary

	if _shared_anim_lib == null:
		_shared_anim_lib = AnimationLibrary.new()

		if ap.has_animation("mixamo_com"):
			var idle_armed: Animation = ap.get_animation("mixamo_com").duplicate(true) as Animation
			_make_hips_in_place(idle_armed)
			idle_armed.loop_mode = Animation.LOOP_PINGPONG
			_shared_anim_lib.add_animation("idle_armed", idle_armed)

		for anim_key: String in EXTRA_ANIMS.keys():
			var spec: Dictionary = EXTRA_ANIMS[anim_key]
			var fbx_path: String = String(spec["path"])
			if not ResourceLoader.exists(fbx_path):
				continue
			var ps: Resource = load(fbx_path)
			if not (ps is PackedScene):
				continue
			var temp_node: Node = (ps as PackedScene).instantiate()
			var src_ap: AnimationPlayer = _find_anim_player(temp_node)
			if src_ap != null:
				var src_anim: Animation = _pick_best_animation(src_ap)
				if src_anim != null:
					var dup_anim: Animation = src_anim.duplicate(true) as Animation
					if bool(spec["in_place"]):
						_make_hips_in_place(dup_anim)
					dup_anim.loop_mode = int(spec["loop"]) as Animation.LoopMode
					_shared_anim_lib.add_animation(anim_key, dup_anim)
			temp_node.free()

		# 1. Build clean upright Unarmed Idle (`0.0 .. 0.22s` of Start Walking)
		#    AND 100% SEAMLESS C1-continuous Unarmed Walk loop (`1.65s .. 2.55s` steady stride + 0.30s Hermite closure = 1.20s)!
		if _shared_anim_lib.has_animation("walk_raw"):
			var wraw: Animation = _shared_anim_lib.get_animation("walk_raw")
			var unarmed_idle: Animation = _crop_animation_segment(wraw, 0.0, 0.22, Animation.LOOP_PINGPONG)
			_shared_anim_lib.add_animation("idle_unarmed", unarmed_idle)

			var clean_walk: Animation = _build_seamless_walk_loop(wraw)
			_shared_anim_lib.add_animation("walk_unarmed", clean_walk)

			# 2. Build 100% upright, phase-locked Unarmed Fist-Sprint (`sprint_unarmed`):
			if _shared_anim_lib.has_animation("run_armed"):
				var r_armed: Animation = _shared_anim_lib.get_animation("run_armed")
				var fist_sprint: Animation = _build_unarmed_sprint(r_armed, clean_walk)
				_shared_anim_lib.add_animation("sprint_unarmed", fist_sprint)

		# 4. Build Free Fire Deep Tactical Squat / Wall-Cover animations (`crouch_armed`, `crouch_shoot`,
		#    `crouch_unarmed`, `crouch_walk_armed`, `crouch_walk_unarmed`) from `hard_landing` [1.12s..1.48s]!
		if _shared_anim_lib.has_animation("hard_landing"):
			var hland: Animation = _shared_anim_lib.get_animation("hard_landing")
			var squat_base: Animation = _crop_animation_segment(hland, 1.12, minf(1.48, hland.length), Animation.LOOP_PINGPONG)
			_make_hips_in_place(squat_base)

			if _shared_anim_lib.has_animation("idle_armed"):
				var c_armed: Animation = _combine_lower_and_upper(squat_base, _shared_anim_lib.get_animation("idle_armed"), Animation.LOOP_PINGPONG)
				_shared_anim_lib.add_animation("crouch_armed", c_armed)
			if _shared_anim_lib.has_animation("shoot"):
				var c_shoot: Animation = _combine_lower_and_upper(squat_base, _shared_anim_lib.get_animation("shoot"), Animation.LOOP_LINEAR)
				_shared_anim_lib.add_animation("crouch_shoot", c_shoot)
			if _shared_anim_lib.has_animation("idle_unarmed"):
				var c_unarmed: Animation = _combine_lower_and_upper(squat_base, _shared_anim_lib.get_animation("idle_unarmed"), Animation.LOOP_PINGPONG)
				_shared_anim_lib.add_animation("crouch_unarmed", c_unarmed)
			if _shared_anim_lib.has_animation("run_armed") and _shared_anim_lib.has_animation("idle_armed"):
				var cw_armed: Animation = _build_crouch_walk(squat_base, _shared_anim_lib.get_animation("run_armed"), _shared_anim_lib.get_animation("idle_armed"))
				_shared_anim_lib.add_animation("crouch_walk_armed", cw_armed)
			if _shared_anim_lib.has_animation("walk_unarmed"):
				var cw_unarmed: Animation = _build_crouch_walk(squat_base, _shared_anim_lib.get_animation("walk_unarmed"), _shared_anim_lib.get_animation("walk_unarmed"))
				_shared_anim_lib.add_animation("crouch_walk_unarmed", cw_unarmed)

	for lib_name: StringName in ap.get_animation_library_list():
		ap.remove_animation_library(lib_name)
	ap.add_animation_library("", _shared_anim_lib)


## Builds a 100% seamless, zero-hitch 1.20s walk cycle from the pure steady-state window
## `[1.65s .. 2.55s]` (3/4 cycle: M2 -> LeftStep -> M1 -> RightStep) of `Start Walking`,
## closing the final 1/4 cycle `[0.90s .. 1.20s]` back into `1.65s` with C1 Hermite continuity!
static func _build_seamless_walk_loop(src: Animation) -> Animation:
	var t0: float = 1.65
	var t1: float = minf(2.55, src.length - 0.06)
	var raw_span: float = t1 - t0 # 0.90s (3/4 stride)
	var bridge_dur: float = 0.30  # 0.30s (final 1/4 stride closing B -> M2)
	var total_len: float = raw_span + bridge_dur # 1.20s exact 2-step cycle

	var out: Animation = Animation.new()
	out.length = total_len
	out.loop_mode = Animation.LOOP_LINEAR

	var dt_eps: float = 0.04
	var sample_steps_raw: int = 18
	var sample_steps_bridge: int = 8

	for ti: int in range(src.get_track_count()):
		var ttype: Animation.TrackType = src.track_get_type(ti)
		if not (ttype in [Animation.TYPE_POSITION_3D, Animation.TYPE_ROTATION_3D, Animation.TYPE_SCALE_3D]):
			continue
		var pstr: String = String(src.track_get_path(ti))
		var is_hips_pos: bool = (ttype == Animation.TYPE_POSITION_3D and "Hips" in pstr)

		var dst_t: int = out.add_track(ttype)
		out.track_set_path(dst_t, src.track_get_path(ti))
		out.track_set_interpolation_type(dst_t, Animation.INTERPOLATION_LINEAR)

		if ttype == Animation.TYPE_POSITION_3D:
			var p_start: Vector3 = src.position_track_interpolate(ti, t0)
			var fixed_x: float = p_start.x
			var fixed_z: float = p_start.z
			for s: int in range(sample_steps_raw + 1):
				var u: float = float(s) / float(sample_steps_raw)
				var stime: float = t0 + u * raw_span
				var pv: Vector3 = src.position_track_interpolate(ti, stime)
				if is_hips_pos:
					pv = Vector3(fixed_x, pv.y, fixed_z)
				out.position_track_insert_key(dst_t, u * raw_span, pv)

			var pb0: Vector3 = src.position_track_interpolate(ti, t1)
			var pb0_prev: Vector3 = src.position_track_interpolate(ti, t1 - dt_eps)
			var pb1: Vector3 = p_start
			var pb1_next: Vector3 = src.position_track_interpolate(ti, t0 + dt_eps)
			if is_hips_pos:
				pb0 = Vector3(fixed_x, pb0.y, fixed_z)
				pb0_prev = Vector3(fixed_x, pb0_prev.y, fixed_z)
				pb1 = Vector3(fixed_x, pb1.y, fixed_z)
				pb1_next = Vector3(fixed_x, pb1_next.y, fixed_z)
			var m0: Vector3 = ((pb0 - pb0_prev) / dt_eps) * bridge_dur
			var m1: Vector3 = ((pb1_next - pb1) / dt_eps) * bridge_dur

			for b: int in range(1, sample_steps_bridge + 1):
				var w: float = float(b) / float(sample_steps_bridge)
				var w2: float = w * w
				var w3: float = w2 * w
				var h00: float = 2.0 * w3 - 3.0 * w2 + 1.0
				var h10: float = w3 - 2.0 * w2 + w
				var h01: float = -2.0 * w3 + 3.0 * w2
				var h11: float = w3 - w2
				var hv: Vector3 = h00 * pb0 + h10 * m0 + h01 * pb1 + h11 * m1
				if b == sample_steps_bridge:
					hv = pb1
				out.position_track_insert_key(dst_t, raw_span + w * bridge_dur, hv)

		elif ttype == Animation.TYPE_ROTATION_3D:
			var q_start: Quaternion = src.rotation_track_interpolate(ti, t0).normalized()
			var prev_q: Quaternion = q_start
			for s: int in range(sample_steps_raw + 1):
				var u: float = float(s) / float(sample_steps_raw)
				var rq: Quaternion = src.rotation_track_interpolate(ti, t0 + u * raw_span).normalized()
				if prev_q.dot(rq) < 0.0:
					rq = -rq
				prev_q = rq
				out.rotation_track_insert_key(dst_t, u * raw_span, rq)

			var qb0: Quaternion = prev_q
			var qb0_prev: Quaternion = src.rotation_track_interpolate(ti, t1 - dt_eps).normalized()
			if qb0.dot(qb0_prev) < 0.0:
				qb0_prev = -qb0_prev
			var qb1: Quaternion = q_start
			if qb0.dot(qb1) < 0.0:
				qb1 = -qb1
			var qb1_next: Quaternion = src.rotation_track_interpolate(ti, t0 + dt_eps).normalized()
			if qb1.dot(qb1_next) < 0.0:
				qb1_next = -qb1_next

			# C1 quaternion Hermite via tangent control points!
			var scale_tan: float = bridge_dur / (3.0 * dt_eps)
			var c0: Quaternion = (qb0 + (qb0 - qb0_prev) * scale_tan).normalized()
			var c1: Quaternion = (qb1 - (qb1_next - qb1) * scale_tan).normalized()
			if qb0.dot(c0) < 0.0:
				c0 = -c0
			if qb1.dot(c1) < 0.0:
				c1 = -c1

			for b: int in range(1, sample_steps_bridge + 1):
				var w: float = float(b) / float(sample_steps_bridge)
				var a0: Quaternion = qb0.slerp(c0, w)
				var a1: Quaternion = c0.slerp(c1, w)
				var a2: Quaternion = c1.slerp(qb1, w)
				var b0: Quaternion = a0.slerp(a1, w)
				var b1: Quaternion = a1.slerp(a2, w)
				var fq: Quaternion = b0.slerp(b1, w).normalized()
				if b == sample_steps_bridge:
					fq = q_start
				if prev_q.dot(fq) < 0.0:
					fq = -fq
				prev_q = fq
				out.rotation_track_insert_key(dst_t, raw_span + w * bridge_dur, fq)

		elif ttype == Animation.TYPE_SCALE_3D:
			var sv: Vector3 = src.scale_track_interpolate(ti, t0)
			out.scale_track_insert_key(dst_t, 0.0, sv)
			out.scale_track_insert_key(dst_t, total_len, sv)

	return out


## Combines `lower_src` (Hips + Legs deep squat) with `upper_src` (Spine + Arms + Head rifle aim or unarmed)
static func _combine_lower_and_upper(lower_src: Animation, upper_src: Animation, loop_mode: Animation.LoopMode) -> Animation:
	var out: Animation = lower_src.duplicate(true) as Animation
	out.loop_mode = loop_mode
	var dur: float = out.length
	var up_len: float = maxf(0.05, upper_src.length)
	var upper_keywords: Array[String] = ["Spine", "Neck", "Head", "Shoulder", "Arm", "ForeArm", "Hand"]

	for ti: int in range(out.get_track_count() - 1, -1, -1):
		var pstr: String = String(out.track_get_path(ti))
		for kw: String in upper_keywords:
			if kw in pstr:
				out.remove_track(ti)
				break

	for uti: int in range(upper_src.get_track_count()):
		var upstr: String = String(upper_src.track_get_path(uti))
		var is_upper: bool = false
		for kw: String in upper_keywords:
			if kw in upstr:
				is_upper = true
				break
		if not is_upper:
			continue
		var ttype: Animation.TrackType = upper_src.track_get_type(uti)
		if not (ttype in [Animation.TYPE_POSITION_3D, Animation.TYPE_ROTATION_3D, Animation.TYPE_SCALE_3D]):
			continue
		var dti: int = out.add_track(ttype)
		out.track_set_path(dti, upper_src.track_get_path(uti))
		out.track_set_interpolation_type(dti, Animation.INTERPOLATION_LINEAR)
		var steps: int = 10
		var prev_q: Quaternion = Quaternion.IDENTITY
		for s: int in range(steps + 1):
			var frac: float = float(s) / float(steps)
			var stime: float = minf(up_len, frac * up_len)
			if ttype == Animation.TYPE_ROTATION_3D:
				var rq: Quaternion = upper_src.rotation_track_interpolate(uti, stime).normalized()
				if s > 0 and prev_q.dot(rq) < 0.0:
					rq = -rq
				prev_q = rq
				out.rotation_track_insert_key(dti, frac * dur, rq)
			else:
				_insert_sampled_key(upper_src, uti, stime, out, dti, frac * dur)
	return out


## Builds a low stealth crouch-walk cycle keeping Hips low & knees bent while stepping smoothly!
static func _build_crouch_walk(squat_src: Animation, stride_src: Animation, upper_src: Animation) -> Animation:
	var dur: float = stride_src.length
	var out: Animation = Animation.new()
	out.length = dur
	out.loop_mode = Animation.LOOP_LINEAR
	var upper_keywords: Array[String] = ["Spine", "Neck", "Head", "Shoulder", "Arm", "ForeArm", "Hand"]
	var sq_mid: float = squat_src.length * 0.5
	var up_len: float = maxf(0.05, upper_src.length)
	var steps: int = 16

	# 1. Lower body: blend 58% deep squat pose with 42% stride motion so he stays low behind walls while sneaking!
	for sti: int in range(stride_src.get_track_count()):
		var spstr: String = String(stride_src.track_get_path(sti))
		var is_upper: bool = false
		for kw: String in upper_keywords:
			if kw in spstr:
				is_upper = true
				break
		if is_upper:
			continue
		var ttype: Animation.TrackType = stride_src.track_get_type(sti)
		if not (ttype in [Animation.TYPE_POSITION_3D, Animation.TYPE_ROTATION_3D]):
			continue
		var sq_ti: int = squat_src.find_track(stride_src.track_get_path(sti), ttype)
		var dti: int = out.add_track(ttype)
		out.track_set_path(dti, stride_src.track_get_path(sti))
		out.track_set_interpolation_type(dti, Animation.INTERPOLATION_LINEAR)

		if ttype == Animation.TYPE_POSITION_3D:
			var sq_pos: Vector3 = squat_src.position_track_interpolate(sq_ti, sq_mid) if sq_ti >= 0 else stride_src.position_track_interpolate(sti, 0.0)
			for s: int in range(steps + 1):
				var frac: float = float(s) / float(steps)
				var t_s: float = 0.0 if s == steps else frac * dur
				var st_pos: Vector3 = stride_src.position_track_interpolate(sti, t_s)
				var blended_p: Vector3 = Vector3(sq_pos.x, lerpf(sq_pos.y, st_pos.y, 0.20), sq_pos.z)
				out.position_track_insert_key(dti, frac * dur, blended_p)
		elif ttype == Animation.TYPE_ROTATION_3D:
			var sq_q: Quaternion = squat_src.rotation_track_interpolate(sq_ti, sq_mid).normalized() if sq_ti >= 0 else Quaternion.IDENTITY
			var prev_q: Quaternion = Quaternion.IDENTITY
			for s: int in range(steps + 1):
				var frac: float = float(s) / float(steps)
				var t_s: float = 0.0 if s == steps else frac * dur
				var st_q: Quaternion = stride_src.rotation_track_interpolate(sti, t_s).normalized()
				if sq_q.dot(st_q) < 0.0:
					st_q = -st_q
				var bq: Quaternion = sq_q.slerp(st_q, 0.44).normalized() if sq_ti >= 0 else st_q
				if s > 0 and prev_q.dot(bq) < 0.0:
					bq = -bq
				prev_q = bq
				out.rotation_track_insert_key(dti, frac * dur, bq)

	# 2. Upper body from upper_src
	for uti: int in range(upper_src.get_track_count()):
		var upstr: String = String(upper_src.track_get_path(uti))
		var is_up: bool = false
		for kw: String in upper_keywords:
			if kw in upstr:
				is_up = true
				break
		if not is_up:
			continue
		var ttype: Animation.TrackType = upper_src.track_get_type(uti)
		if ttype != Animation.TYPE_ROTATION_3D:
			continue
		var dti: int = out.add_track(ttype)
		out.track_set_path(dti, upper_src.track_get_path(uti))
		out.track_set_interpolation_type(dti, Animation.INTERPOLATION_LINEAR)
		var prev_uq: Quaternion = Quaternion.IDENTITY
		for s: int in range(steps + 1):
			var frac: float = float(s) / float(steps)
			var t_u: float = 0.0 if s == steps else frac * up_len
			var uq: Quaternion = upper_src.rotation_track_interpolate(uti, t_u).normalized()
			if s > 0 and prev_uq.dot(uq) < 0.0:
				uq = -uq
			prev_uq = uq
			out.rotation_track_insert_key(dti, frac * dur, uq)

	return out


## Crops `[t_start, t_end]` out of `src` cleanly so keys begin at t = 0.0 with exact interpolated endpoints!
static func _crop_animation_segment(src: Animation, t_start: float, t_end: float, loop_mode: Animation.LoopMode) -> Animation:
	var dur: float = maxf(0.1, t_end - t_start)
	var out: Animation = Animation.new()
	out.length = dur
	out.loop_mode = loop_mode

	for ti: int in range(src.get_track_count()):
		var ttype: Animation.TrackType = src.track_get_type(ti)
		if not (ttype in [Animation.TYPE_POSITION_3D, Animation.TYPE_ROTATION_3D, Animation.TYPE_SCALE_3D]):
			continue
		var dst_t: int = out.add_track(ttype)
		out.track_set_path(dst_t, src.track_get_path(ti))
		out.track_set_interpolation_type(dst_t, src.track_get_interpolation_type(ti))

		# Exact start & end boundary keys
		_insert_sampled_key(src, ti, t_start, out, dst_t, 0.0)
		for ki: int in range(src.track_get_key_count(ti)):
			var kt: float = src.track_get_key_time(ti, ki)
			if kt > t_start + 0.005 and kt < t_end - 0.005:
				out.track_insert_key(dst_t, kt - t_start, src.track_get_key_value(ti, ki))
		_insert_sampled_key(src, ti, t_end, out, dst_t, dur)

	return out


static func _insert_sampled_key(src: Animation, src_t: int, sample_time: float, dst: Animation, dst_t: int, dst_time: float) -> void:
	match src.track_get_type(src_t):
		Animation.TYPE_POSITION_3D:
			dst.position_track_insert_key(dst_t, dst_time, src.position_track_interpolate(src_t, sample_time))
		Animation.TYPE_ROTATION_3D:
			dst.rotation_track_insert_key(dst_t, dst_time, src.rotation_track_interpolate(src_t, sample_time))
		Animation.TYPE_SCALE_3D:
			dst.scale_track_insert_key(dst_t, dst_time, src.scale_track_interpolate(src_t, sample_time))


## Combines `run_armed`'s fast upright running legs/hips (`0.50s` cycle) with `walk_unarmed`'s
## natural arms-down swinging shoulders/arms/spine — 100% upright Free Fire Fist-Sprint!
static func _build_unarmed_sprint(run_legs: Animation, walk_arms: Animation) -> Animation:
	var out: Animation = run_legs.duplicate(true) as Animation
	out.loop_mode = Animation.LOOP_LINEAR
	var run_len: float = out.length
	var walk_len: float = maxf(0.1, walk_arms.length)

	var upper_keywords: Array[String] = ["Spine", "Neck", "Head", "Shoulder", "Arm", "ForeArm", "Hand"]

	# Remove rifle-clasp upper-body tracks from `out`
	for ti: int in range(out.get_track_count() - 1, -1, -1):
		var pstr: String = String(out.track_get_path(ti))
		for kw: String in upper_keywords:
			if kw in pstr:
				out.remove_track(ti)
				break

	# Copy upright arms-swinging upper-body tracks from `walk_arms` time-scaled to `run_len`!
	for wti: int in range(walk_arms.get_track_count()):
		var wpstr: String = String(walk_arms.track_get_path(wti))
		var is_upper: bool = false
		for kw: String in upper_keywords:
			if kw in wpstr:
				is_upper = true
				break
		if not is_upper:
			continue

		var ttype: Animation.TrackType = walk_arms.track_get_type(wti)
		var dti: int = out.add_track(ttype)
		out.track_set_path(dti, walk_arms.track_get_path(wti))
		out.track_set_interpolation_type(dti, walk_arms.track_get_interpolation_type(wti))

		var steps: int = 16
		var prev_rq: Quaternion = Quaternion.IDENTITY
		for s: int in range(steps + 1):
			var frac: float = float(s) / float(steps)
			# Phase shift +0.25 aligns clean_walk's LeftLeg/RightArm peak (at 0.25) with run_legs' peak (at 0.0)!
			var w_time: float = fmod(frac + 0.25, 1.0) * walk_len
			if s == steps:
				w_time = 0.25 * walk_len
			if ttype == Animation.TYPE_ROTATION_3D:
				var rq: Quaternion = walk_arms.rotation_track_interpolate(wti, w_time).normalized()
				if s > 0 and prev_rq.dot(rq) < 0.0:
					rq = -rq
				prev_rq = rq
				out.rotation_track_insert_key(dti, frac * run_len, rq)
			else:
				_insert_sampled_key(walk_arms, wti, w_time, out, dti, frac * run_len)

	return out


static func _pick_best_animation(ap: AnimationPlayer) -> Animation:
	if ap.has_animation("mixamo_com"):
		return ap.get_animation("mixamo_com")
	for nm: StringName in ap.get_animation_list():
		var a: Animation = ap.get_animation(nm)
		if a != null and a.get_track_count() > 0:
			return a
	return null


static func _make_hips_in_place(anim: Animation) -> void:
	for ti: int in range(anim.get_track_count()):
		if anim.track_get_type(ti) == Animation.TYPE_POSITION_3D:
			var path_str: String = String(anim.track_get_path(ti))
			if "Hips" in path_str:
				var kcount: int = anim.track_get_key_count(ti)
				if kcount > 0:
					var first_pos: Vector3 = anim.track_get_key_value(ti, 0) as Vector3
					for ki: int in range(kcount):
						var v: Vector3 = anim.track_get_key_value(ti, ki) as Vector3
						anim.track_set_key_value(ti, ki, Vector3(first_pos.x, v.y, first_pos.z))


func _attach_weapon_rig() -> void:
	if _skeleton != null:
		_rhand_bone_idx = _skeleton.find_bone("mixamorig_RightHand")
		_lhand_bone_idx = _skeleton.find_bone("mixamorig_LeftHand")
		_spine_bone_idx = _skeleton.find_bone("mixamorig_Spine2")
		if _spine_bone_idx < 0:
			_spine_bone_idx = _skeleton.find_bone("mixamorig_Spine1")

	_gun_holder = Node3D.new()
	_gun_holder.name = "WeaponHolder"
	_gun_holder.position = Vector3(0.06, 1.34, -0.34)
	add_child(_gun_holder)

	_muzzle_node = Marker3D.new()
	_muzzle_node.position = Vector3(0.0, 0.04, -0.52)
	_gun_holder.add_child(_muzzle_node)
	_build_muzzle_flash()

	set_weapon_model(current_weapon_id, true)


func set_weapon_model(weapon_id: String, force_rebuild: bool = false) -> void:
	var target_id: String = weapon_id if weapon_id in ["ar47", "ump", "m1887", "awm"] else "ar47"
	if not force_rebuild and target_id == current_weapon_id and _active_weapon_visual != null:
		return
	current_weapon_id = target_id
	if _gun_holder == null:
		return
	if _active_weapon_visual != null and is_instance_valid(_active_weapon_visual):
		_gun_holder.remove_child(_active_weapon_visual)
		_active_weapon_visual.queue_free()
		_active_weapon_visual = null

	var w_model: Node3D = GlbAssetLoader.spawn_weapon_by_id(target_id)
	if w_model != null:
		var w_meshes: Array[MeshInstance3D] = []
		GlbAssetLoader.collect_meshes(w_model, w_meshes)
		for wmi: MeshInstance3D in w_meshes:
			wmi.visibility_range_end = 88.0
		_gun_holder.add_child(w_model)
		_active_weapon_visual = w_model

	if _muzzle_node != null:
		match target_id:
			"awm":
				_muzzle_node.position = Vector3(0.0, 0.03, -0.59)
			"m1887":
				_muzzle_node.position = Vector3(0.0, 0.04, -0.47)
			"ump":
				_muzzle_node.position = Vector3(0.0, 0.04, -0.39)
			_:
				_muzzle_node.position = Vector3(0.0, 0.04, -0.52)


func get_muzzle_global_pos() -> Vector3:
	if _muzzle_node != null and is_instance_valid(_muzzle_node):
		return _muzzle_node.global_position
	return global_position + Vector3(0.0, 1.35, 0.0)


func trigger_fire_recoil() -> void:
	if is_dead_state or not _lod_active:
		return
	_shoot_hold_timer = 0.28
	_muzzle_timer = 0.055
	if _muzzle_flash_mesh != null:
		_muzzle_flash_mesh.visible = true
	if _current_anim == "idle_armed":
		_play_mixamo("shoot", 1.30)
	elif _current_anim == "crouch_armed":
		_play_mixamo("crouch_shoot", 1.30)


func trigger_reload_animation(duration: float) -> void:
	if is_dead_state or _anim_player == null:
		return
	if _anim_player.has_animation("reload"):
		var raw_len: float = _anim_player.get_animation("reload").length
		_reload_speed_scale = raw_len / maxf(0.4, duration)
		_reload_anim_timer = duration
		_current_anim = ""
		_play_mixamo("reload", _reload_speed_scale)


func cancel_reload_animation() -> void:
	_reload_anim_timer = 0.0


## Triggered ONLY on extreme cliff drops -> upright knee-absorb `hard_landing` (NEVER involuntary somersault!)
func trigger_hard_landing() -> void:
	if is_dead_state or _anim_player == null:
		return
	if _anim_player.has_animation("hard_landing"):
		_landing_anim_timer = 0.55
		_current_anim = ""
		_play_mixamo("hard_landing", 2.6)


func play_death_animation() -> float:
	is_dead_state = true
	_lod_active = true
	visible = true
	if _anim_player != null:
		_anim_player.active = true
	_reload_anim_timer = 0.0
	_landing_anim_timer = 0.0
	set_parachute_visible(false)
	set_skill_vfx_active(false)
	if _anim_player != null and _anim_player.has_animation("death"):
		_current_anim = "death"
		_anim_player.speed_scale = 1.0
		_anim_player.play("death", 0.12)
		return _anim_player.get_animation("death").length
	return 2.0


func set_weapon_tint(_color: Color) -> void:
	pass


func set_parachute_visible(vis: bool) -> void:
	if _parachute_node != null:
		_parachute_node.visible = vis


func set_skill_vfx_active(active: bool) -> void:
	if _skill_vfx_node != null:
		_skill_vfx_node.visible = active


func set_rig_lod_active(active: bool) -> void:
	if _lod_active == active:
		return
	_lod_active = active
	if not is_dead_state:
		visible = active
		if _anim_player != null:
			_anim_player.active = active


func set_shadow_casting(enabled: bool) -> void:
	if _body_root == null:
		return
	var meshes: Array[MeshInstance3D] = []
	GlbAssetLoader.collect_meshes(_body_root, meshes)
	for mi: MeshInstance3D in meshes:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if enabled else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _strip_micro_face_meshes(node: Node) -> void:
	for c: Node in node.get_children():
		_strip_micro_face_meshes(c)
	if node is MeshInstance3D:
		var mi: MeshInstance3D = node as MeshInstance3D
		var nm: String = String(mi.name)
		if "Caruncula" in nm or "Teeth" in nm or "BrowsLashes" in nm:
			if mi.get_parent() != null:
				mi.get_parent().remove_child(mi)
			mi.free()
		elif "Eyes" in nm:
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			mi.visibility_range_end = 28.0
		else:
			mi.visibility_range_end = 125.0
			if GameState.current_quality == GameState.QualityPreset.SMOOTH:
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func update_animation(
	delta: float,
	move_speed: float,
	on_floor: bool,
	crouching: bool,
	skydiving: bool,
	in_water: bool = false,
	gun_equipped: bool = true,
	local_move_dir: Vector2 = Vector2.ZERO
) -> void:
	if _muzzle_timer > 0.0:
		_muzzle_timer -= delta
		if _muzzle_timer <= 0.0 and _muzzle_flash_mesh != null:
			_muzzle_flash_mesh.visible = false

	if is_dead_state:
		return
	if not _lod_active and not skydiving:
		return

	if _shoot_hold_timer > 0.0:
		_shoot_hold_timer = maxf(0.0, _shoot_hold_timer - delta)
	if _reload_anim_timer > 0.0:
		_reload_anim_timer = maxf(0.0, _reload_anim_timer - delta)
	if _landing_anim_timer > 0.0:
		_landing_anim_timer = maxf(0.0, _landing_anim_timer - delta)

	set_parachute_visible(skydiving)

	if _body_root != null:
		_body_root.position.y = lerpf(_body_root.position.y, 0.0, minf(1.0, delta * 12.0))

	if skydiving:
		_play_mixamo("swim", 0.85)
	elif in_water:
		_play_mixamo("swim", 1.15 if move_speed > 0.4 else 0.65)
	elif _landing_anim_timer > 0.0:
		_play_mixamo("hard_landing", 2.6)
	elif _reload_anim_timer > 0.0 and gun_equipped:
		_play_mixamo("reload", _reload_speed_scale)
	elif not on_floor:
		_play_mixamo("run_armed" if gun_equipped else "sprint_unarmed", 0.55)
	elif crouching:
		# DEEP TACTICAL WALL-COVER SQUAT (Sit & Hide behind low walls, with or without gun!):
		if gun_equipped:
			if move_speed > 0.25:
				_play_mixamo("crouch_walk_armed", 0.92)
			elif _shoot_hold_timer > 0.0:
				_play_mixamo("crouch_shoot", 1.30)
			else:
				_play_mixamo("crouch_armed", 0.45)
		else:
			if move_speed > 0.25:
				_play_mixamo("crouch_walk_unarmed", 1.10)
			else:
				_play_mixamo("crouch_unarmed", 0.40)
	elif gun_equipped:
		# ARMED: Rifle stays locked in both hands!
		var is_strafing: bool = absf(local_move_dir.x) > 0.48 and absf(local_move_dir.x) >= absf(local_move_dir.y) * 0.75
		if move_speed > 0.35 and is_strafing:
			_play_mixamo("strafe", 1.15 if move_speed > 4.5 else 0.90)
		elif move_speed > 5.8:
			_play_mixamo("run_armed", 1.28)
		elif move_speed > 2.5:
			_play_mixamo("run_armed", 0.96)
		elif move_speed > 0.30:
			_play_mixamo("run_armed", 0.68)
		elif _shoot_hold_timer > 0.0:
			_play_mixamo("shoot", 1.30)
		else:
			_play_mixamo("idle_armed", 0.36)
	else:
		# UNARMED (Gun slung diagonally on back — 100% upright walk & sprint, ZERO flips!):
		if move_speed > 6.8:
			_play_mixamo("sprint_unarmed", 1.12)
		elif move_speed > 0.30:
			_play_mixamo("walk_unarmed", clampf(move_speed / 4.6, 0.85, 1.22))
		else:
			_play_mixamo("idle_unarmed", 0.25)

	_update_weapon_attachment(skydiving, in_water, gun_equipped and _landing_anim_timer <= 0.0)

	if _skill_vfx_node != null and _skill_vfx_node.visible:
		_skill_vfx_node.rotation.y += delta * 2.8


func _update_weapon_attachment(skydiving: bool, in_water: bool, gun_in_hands: bool) -> void:
	if _gun_holder == null or _skeleton == null or not is_inside_tree():
		return
	if skydiving:
		_gun_holder.visible = false
		return

	_gun_holder.visible = true
	var s_f: float = clampf(global_transform.basis.get_scale().x, 0.35, 2.0)
	if gun_in_hands and not in_water and _rhand_bone_idx >= 0:
		var rhand_pos: Vector3 = (_skeleton.global_transform * _skeleton.get_bone_global_pose(_rhand_bone_idx)).origin
		if _lhand_bone_idx >= 0 and _reload_anim_timer <= 0.0:
			var lhand_pos: Vector3 = (_skeleton.global_transform * _skeleton.get_bone_global_pose(_lhand_bone_idx)).origin
			var barrel_dir: Vector3 = (lhand_pos - rhand_pos)
			if barrel_dir.length_squared() > 0.0008:
				var fwd_n: Vector3 = barrel_dir.normalized()
				var grip_center: Vector3 = rhand_pos + fwd_n * (0.28 * s_f) + Vector3(0.0, 0.03 * s_f, 0.0)
				_gun_holder.look_at_from_position(grip_center, grip_center + fwd_n * 1.0, Vector3.UP)
				_gun_holder.scale = Vector3.ONE
				return
		_gun_holder.global_position = rhand_pos + global_transform.basis * Vector3(0.0, 0.02, -0.24)
		_gun_holder.global_basis = global_transform.basis
	else:
		# Free Fire Diagonal Back Sling attached directly to `mixamorig_Spine2` pose!
		if _spine_bone_idx >= 0:
			var spine_xf: Transform3D = _skeleton.global_transform * _skeleton.get_bone_global_pose(_spine_bone_idx).orthonormalized()
			_gun_holder.global_position = spine_xf.origin - spine_xf.basis.z * 0.16 + spine_xf.basis.y * 0.04
			_gun_holder.global_basis = spine_xf.basis * Basis.from_euler(Vector3(deg_to_rad(-75.0), deg_to_rad(-90.0), deg_to_rad(32.0)))
		else:
			_gun_holder.global_position = global_position + global_transform.basis * Vector3(0.04, 1.30, 0.16)
			_gun_holder.global_basis = global_transform.basis * Basis.from_euler(Vector3(deg_to_rad(-72.0), deg_to_rad(90.0), deg_to_rad(32.0)))


func _play_mixamo(anim_name: String, speed: float = 1.0) -> void:
	if _anim_player == null:
		return
	var target: String = anim_name
	if not _anim_player.has_animation(target):
		target = "idle_armed"
	if not _anim_player.has_animation(target):
		return

	_anim_player.speed_scale = speed
	if _current_anim != target:
		_current_anim = target
		_anim_player.play(target, 0.14)


func _apply_character_tint(root_node: Node, tint: Color) -> void:
	if root_node is MeshInstance3D:
		var mi: MeshInstance3D = root_node as MeshInstance3D
		if ("Body" in String(mi.name) or "Hat" in String(mi.name)) and mi.mesh != null:
			for s_idx: int in range(mi.mesh.get_surface_count()):
				var orig: Material = mi.get_active_material(s_idx)
				if orig is StandardMaterial3D:
					var dup: StandardMaterial3D = (orig as StandardMaterial3D).duplicate() as StandardMaterial3D
					dup.albedo_color = dup.albedo_color * tint
					mi.set_surface_override_material(s_idx, dup)
	for c: Node in root_node.get_children():
		_apply_character_tint(c, tint)


func _find_anim_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node as AnimationPlayer
	for c: Node in node.get_children():
		var found: AnimationPlayer = _find_anim_player(c)
		if found != null:
			return found
	return null


func _find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node as Skeleton3D
	for c: Node in node.get_children():
		var found: Skeleton3D = _find_skeleton(c)
		if found != null:
			return found
	return null


func _build_muzzle_flash() -> void:
	if _muzzle_node == null:
		return
	var mf_mat: StandardMaterial3D = StandardMaterial3D.new()
	mf_mat.albedo_color = Color(1.0, 0.85, 0.25)
	mf_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var mi: MeshInstance3D = MeshInstance3D.new()
	var bm: BoxMesh = BoxMesh.new()
	bm.size = Vector3(0.18, 0.18, 0.18)
	mi.mesh = bm
	mi.material_override = mf_mat
	mi.visible = false
	_muzzle_flash_mesh = mi
	_muzzle_node.add_child(_muzzle_flash_mesh)


func _build_parachute_glider(accent: Color, primary: Color) -> void:
	_parachute_node = Node3D.new()
	_parachute_node.position = Vector3(0.0, 2.6, 0.0)
	_parachute_node.visible = false
	add_child(_parachute_node)

	var wing_main: MeshInstance3D = MeshInstance3D.new()
	var b1: BoxMesh = BoxMesh.new()
	b1.size = Vector3(2.9, 0.14, 1.25)
	wing_main.mesh = b1
	var m1: StandardMaterial3D = StandardMaterial3D.new()
	m1.albedo_color = primary
	wing_main.material_override = m1
	_parachute_node.add_child(wing_main)

	var wing_stripe: MeshInstance3D = MeshInstance3D.new()
	var b2: BoxMesh = BoxMesh.new()
	b2.size = Vector3(1.1, 0.17, 1.28)
	wing_stripe.mesh = b2
	var m2: StandardMaterial3D = StandardMaterial3D.new()
	m2.albedo_color = accent
	wing_stripe.material_override = m2
	_parachute_node.add_child(wing_stripe)


func _build_skill_aura_vfx(char_id: String, color: Color) -> void:
	_skill_vfx_node = MeshInstance3D.new()
	_skill_vfx_node.visible = false
	_skill_vfx_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	if char_id == "kabir":
		var sph: SphereMesh = SphereMesh.new()
		sph.radius = 1.65
		sph.height = 3.1
		sph.radial_segments = 20
		sph.rings = 10
		_skill_vfx_node.mesh = sph
		_skill_vfx_node.position = Vector3(0.0, 1.0, 0.0)
		mat.albedo_color = Color(0.20, 0.78, 1.0, 0.28)
	else:
		var cyl: CylinderMesh = CylinderMesh.new()
		cyl.top_radius = 1.85
		cyl.bottom_radius = 1.85
		cyl.height = 0.22
		cyl.radial_segments = 24
		cyl.cap_top = false
		cyl.cap_bottom = false
		_skill_vfx_node.mesh = cyl
		_skill_vfx_node.position = Vector3(0.0, 0.15, 0.0)
		mat.albedo_color = Color(color.r, color.g, color.b, 0.58)

	_skill_vfx_node.material_override = mat
	add_child(_skill_vfx_node)
