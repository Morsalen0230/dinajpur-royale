extends Node
## Global Autoload managing Free Online Custom Rooms & Quick Match over WebSocket!
## Works seamlessly across Android (.apk/.aab), Windows (.exe), and Web (HTML5)
## with Render.com Free Tier (`wss://...onrender.com`) or Local Relay (`ws://127.0.0.1:8765`).

signal room_joined(room_code: String, my_id: int, is_host: bool)
signal room_updated(room_data: Dictionary)
signal connection_error(message: String)
signal disconnected_from_room()
signal match_started(seed_val: int, room_data: Dictionary)
signal peer_left(peer_id: int, new_host_id: int)
signal packet_received(from_id: int, event_name: String, data: Dictionary)

const CONFIG_PATH: String = "user://net_config.cfg"
const DEFAULT_RELAY_URL: String = "wss://dinajpur-royale-relay.onrender.com"
const HEALTH_WAKE_URL: String = "https://dinajpur-royale-relay.onrender.com/health"

var relay_url: String = DEFAULT_RELAY_URL
var player_name: String = "Player_%d" % (Time.get_ticks_msec() % 900 + 100)

var is_online_mode: bool = false
var in_room: bool = false
var room_code: String = ""
var my_peer_id: int = 0
var host_peer_id: int = 1
var match_seed: int = 123456
var room_players: Array = []

var _ws: WebSocketPeer = null
var _connecting: bool = false
var _pending_handshake: Dictionary = {}
var _connect_timeout: float = 0.0


func _ready() -> void:
	_load_saved_config()
	_wake_render_server()


func _wake_render_server() -> void:
	var http: HTTPRequest = HTTPRequest.new()
	add_child(http)
	http.request_completed.connect(func(_r: int, _c: int, _h: PackedStringArray, _b: PackedByteArray) -> void:
		http.queue_free()
	)
	http.request(HEALTH_WAKE_URL)


func is_host() -> bool:
	return (not is_online_mode) or (my_peer_id == host_peer_id)


func normalize_ws_url(raw_url: String) -> String:
	var u: String = raw_url.strip_edges()
	if u == "":
		return DEFAULT_RELAY_URL
	if u.begins_with("https://"):
		u = "wss://" + u.trim_prefix("https://")
	elif u.begins_with("http://"):
		u = "ws://" + u.trim_prefix("http://")
	elif not u.begins_with("ws://") and not u.begins_with("wss://"):
		if "onrender.com" in u or "glitch.me" in u or "koyeb.app" in u or "railway.app" in u:
			u = "wss://" + u
		else:
			u = "ws://" + u
	return u.trim_suffix("/")


func save_config(new_name: String, new_url: String) -> void:
	if new_name.strip_edges() != "":
		player_name = new_name.strip_edges().left(18)
	relay_url = normalize_ws_url(new_url)
	var cfg: ConfigFile = ConfigFile.new()
	cfg.set_value("net", "player_name", player_name)
	cfg.set_value("net", "relay_url", relay_url)
	cfg.save(CONFIG_PATH)


func _load_saved_config() -> void:
	var cfg: ConfigFile = ConfigFile.new()
	if cfg.load(CONFIG_PATH) == OK:
		player_name = String(cfg.get_value("net", "player_name", player_name))
		var saved_url: String = String(cfg.get_value("net", "relay_url", DEFAULT_RELAY_URL))
		if "127.0.0.1" in saved_url or "localhost" in saved_url or saved_url == "":
			relay_url = DEFAULT_RELAY_URL
		else:
			relay_url = saved_url


func create_custom_room(custom_name: String, server_url: String) -> void:
	save_config(custom_name, server_url)
	_connect_and_send({
		"t": "create_room",
		"name": player_name,
		"char_id": GameState.selected_character_id,
		"drop_poi": GameState.selected_drop_poi_id
	})


func join_custom_room(code: String, custom_name: String, server_url: String) -> void:
	var clean_code: String = code.strip_edges().to_upper()
	if clean_code == "":
		connection_error.emit("রুম কোড লিখুন (যেমন: DINA-1234)")
		return
	save_config(custom_name, server_url)
	_connect_and_send({
		"t": "join_room",
		"code": clean_code,
		"name": player_name,
		"char_id": GameState.selected_character_id,
		"drop_poi": GameState.selected_drop_poi_id
	})


func quick_match_online(custom_name: String, server_url: String) -> void:
	save_config(custom_name, server_url)
	_connect_and_send({
		"t": "quick_match",
		"name": player_name,
		"char_id": GameState.selected_character_id,
		"drop_poi": GameState.selected_drop_poi_id
	})


func sync_lobby_selection() -> void:
	if not in_room or _ws == null:
		return
	_send_raw({
		"t": "update_meta",
		"name": player_name,
		"char_id": GameState.selected_character_id,
		"drop_poi": GameState.selected_drop_poi_id
	})


func request_start_online_match() -> void:
	if not in_room or not is_host():
		return
	_send_raw({
		"t": "start_match",
		"drop_poi": GameState.selected_drop_poi_id
	})


func send_event(event_name: String, data: Dictionary, target_peer_id: int = 0) -> void:
	if not is_online_mode or _ws == null or _ws.get_ready_state() != WebSocketPeer.STATE_OPEN:
		return
	_send_raw({
		"t": "relay",
		"to": target_peer_id,
		"ev": event_name,
		"d": data
	})


func leave_room() -> void:
	if _ws != null:
		if _ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
			_send_raw({"t": "leave_room"})
		_ws.close()
	_ws = null
	_connecting = false
	_pending_handshake.clear()
	var was_in_room: bool = in_room
	is_online_mode = false
	in_room = false
	room_code = ""
	my_peer_id = 0
	host_peer_id = 1
	room_players.clear()
	if was_in_room:
		disconnected_from_room.emit()


func _connect_and_send(handshake_payload: Dictionary) -> void:
	leave_room()
	_ws = WebSocketPeer.new()
	_ws.outbound_buffer_size = 262144
	_ws.inbound_buffer_size = 262144
	var err: Error = _ws.connect_to_url(relay_url)
	if err != OK:
		_ws = null
		connection_error.emit("সার্ভারে কানেক্ট করা যায়নি (%s)" % relay_url)
		return
	_connecting = true
	_connect_timeout = 55.0 # Render Free tier cold-start friendly timeout
	_pending_handshake = handshake_payload


func _process(delta: float) -> void:
	if _ws == null:
		return

	_ws.poll()
	var state: WebSocketPeer.State = _ws.get_ready_state()

	if state == WebSocketPeer.STATE_CONNECTING:
		_connect_timeout -= delta
		if _connect_timeout <= 0.0:
			leave_room()
			connection_error.emit("সার্ভার সাড়া দিচ্ছে না! রিলে সার্ভার চালু আছে কি না দেখুন।")
		return

	if state == WebSocketPeer.STATE_OPEN:
		if _connecting:
			_connecting = false
			if not _pending_handshake.is_empty():
				_send_raw(_pending_handshake)
				_pending_handshake.clear()

		while _ws.get_available_packet_count() > 0:
			var raw_str: String = _ws.get_packet().get_string_from_utf8()
			var parsed: Variant = JSON.parse_string(raw_str)
			if parsed is Dictionary:
				_handle_server_msg(parsed as Dictionary)

	elif state == WebSocketPeer.STATE_CLOSED:
		var was_active: bool = in_room or _connecting
		_ws = null
		_connecting = false
		is_online_mode = false
		in_room = false
		room_code = ""
		room_players.clear()
		if was_active:
			connection_error.emit("সার্ভার থেকে ডিসকানেক্ট হয়ে গেছে।")
			disconnected_from_room.emit()


func _handle_server_msg(msg: Dictionary) -> void:
	var mtype: String = String(msg.get("t", ""))
	match mtype:
		"joined":
			my_peer_id = int(msg.get("peer_id", 1))
			var r: Dictionary = msg.get("room", {}) as Dictionary
			_apply_room_dict(r)
			in_room = true
			is_online_mode = true
			room_joined.emit(room_code, my_peer_id, is_host())
			room_updated.emit(r)

		"room_updated":
			var r: Dictionary = msg.get("room", {}) as Dictionary
			_apply_room_dict(r)
			room_updated.emit(r)

		"peer_left":
			var left_id: int = int(msg.get("peer_id", 0))
			var r: Dictionary = msg.get("room", {}) as Dictionary
			_apply_room_dict(r)
			peer_left.emit(left_id, host_peer_id)
			room_updated.emit(r)

		"match_start":
			match_seed = int(msg.get("seed", 123456))
			var r: Dictionary = msg.get("room", {}) as Dictionary
			_apply_room_dict(r)
			is_online_mode = true
			match_started.emit(match_seed, r)

		"pkt":
			var from_id: int = int(msg.get("from", 0))
			var ev: String = String(msg.get("ev", ""))
			var d: Dictionary = msg.get("d", {}) as Dictionary
			packet_received.emit(from_id, ev, d)

		"error":
			connection_error.emit(String(msg.get("message", "Unknown Server Error")))


func _apply_room_dict(r: Dictionary) -> void:
	room_code = String(r.get("code", room_code))
	host_peer_id = int(r.get("host_id", 1))
	match_seed = int(r.get("seed", match_seed))
	if r.has("players") and r["players"] is Array:
		room_players = r["players"] as Array


func _send_raw(payload: Dictionary) -> void:
	if _ws != null and _ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_ws.send_text(JSON.stringify(payload))
