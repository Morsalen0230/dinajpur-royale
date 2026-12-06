/**
 * Dinajpur Royale — Lightweight WebSocket Custom Room & Quick-Match Relay Server
 * Designed for 0-cost hosting on Render.com Free Tier (Web + Android + Windows PC)
 * as well as local / LAN play (`ws://127.0.0.1:8765`).
 */

const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 8765);
const MAX_PLAYERS_PER_ROOM = 16;

/** @type {Map<string, { code: string, isPublic: boolean, started: boolean, hostId: number, nextPeerId: number, seed: number, peers: Map<number, { ws: WebSocket, id: number, name: string, charId: string, dropPoi: string }> }>} */
const rooms = new Map();

function generateRoomCode() {
  const digits = Math.floor(1000 + Math.random() * 9000);
  const code = `DINA-${digits}`;
  return rooms.has(code) ? generateRoomCode() : code;
}

function serializeRoom(room) {
  const players = [];
  for (const p of room.peers.values()) {
    players.push({
      id: p.id,
      name: p.name,
      char_id: p.charId,
      drop_poi: p.dropPoi,
      is_host: p.id === room.hostId
    });
  }
  return {
    code: room.code,
    is_public: room.isPublic,
    started: room.started,
    host_id: room.hostId,
    seed: room.seed,
    players
  };
}

function sendJson(ws, obj) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

function broadcastRoom(room, obj, excludeId = -1) {
  const raw = JSON.stringify(obj);
  for (const p of room.peers.values()) {
    if (p.id !== excludeId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(raw);
    }
  }
}

function removeSocketFromRoom(ws) {
  const roomCode = ws._roomCode;
  const peerId = ws._peerId;
  if (!roomCode || !rooms.has(roomCode)) return;

  const room = rooms.get(roomCode);
  room.peers.delete(peerId);
  ws._roomCode = null;
  ws._peerId = 0;

  if (room.peers.size === 0) {
    rooms.delete(roomCode);
    return;
  }

  if (room.hostId === peerId) {
    const nextHost = room.peers.keys().next().value;
    room.hostId = nextHost;
  }

  broadcastRoom(room, {
    t: "peer_left",
    peer_id: peerId,
    host_id: room.hostId,
    room: serializeRoom(room)
  });
}

const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    let totalPlayers = 0;
    for (const r of rooms.values()) totalPlayers += r.peers.size;
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(
      JSON.stringify({
        ok: true,
        service: "Dinajpur Royale Live Relay",
        active_rooms: rooms.size,
        online_players: totalPlayers
      })
    );
    return;
  }
  res.writeHead(404);
  res.end("Not Found");
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  ws._isAlive = true;
  ws._roomCode = null;
  ws._peerId = 0;

  ws.on("pong", () => {
    ws._isAlive = true;
  });

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    const type = msg.t;

    if (type === "create_room" || type === "quick_match") {
      removeSocketFromRoom(ws);

      let targetRoom = null;
      if (type === "quick_match") {
        for (const r of rooms.values()) {
          if (r.isPublic && !r.started && r.peers.size < MAX_PLAYERS_PER_ROOM) {
            targetRoom = r;
            break;
          }
        }
      }

      if (!targetRoom) {
        const code = generateRoomCode();
        targetRoom = {
          code,
          isPublic: type === "quick_match",
          started: false,
          hostId: 1,
          nextPeerId: 1,
          seed: Math.floor(Math.random() * 900000) + 100000,
          peers: new Map()
        };
        rooms.set(code, targetRoom);
      }

      const assignedId = targetRoom.nextPeerId++;
      const playerObj = {
        ws,
        id: assignedId,
        name: String(msg.name || `Survivor_${assignedId}`).slice(0, 20),
        charId: String(msg.char_id || "rocky"),
        dropPoi: String(msg.drop_poi || "kantajew")
      };
      targetRoom.peers.set(assignedId, playerObj);
      ws._roomCode = targetRoom.code;
      ws._peerId = assignedId;

      sendJson(ws, {
        t: "joined",
        peer_id: assignedId,
        room: serializeRoom(targetRoom)
      });

      broadcastRoom(
        targetRoom,
        {
          t: "room_updated",
          room: serializeRoom(targetRoom)
        },
        assignedId
      );
      return;
    }

    if (type === "join_room") {
      removeSocketFromRoom(ws);
      let code = String(msg.code || "").trim().toUpperCase();
      if (/^\d{4}$/.test(code)) {
        code = `DINA-${code}`;
      }

      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, { t: "error", message: `Room ${code} পাওয়া যায়নি!` });
        return;
      }
      if (room.started) {
        sendJson(ws, { t: "error", message: "এই রুমে ম্যাচ ইতিমধ্যে শুরু হয়ে গেছে!" });
        return;
      }
      if (room.peers.size >= MAX_PLAYERS_PER_ROOM) {
        sendJson(ws, { t: "error", message: "রুম ফুল হয়ে গেছে!" });
        return;
      }

      const assignedId = room.nextPeerId++;
      room.peers.set(assignedId, {
        ws,
        id: assignedId,
        name: String(msg.name || `Survivor_${assignedId}`).slice(0, 20),
        charId: String(msg.char_id || "rocky"),
        dropPoi: String(msg.drop_poi || "kantajew")
      });
      ws._roomCode = room.code;
      ws._peerId = assignedId;

      sendJson(ws, {
        t: "joined",
        peer_id: assignedId,
        room: serializeRoom(room)
      });

      broadcastRoom(
        room,
        {
          t: "room_updated",
          room: serializeRoom(room)
        },
        assignedId
      );
      return;
    }

    if (type === "leave_room") {
      removeSocketFromRoom(ws);
      sendJson(ws, { t: "left" });
      return;
    }

    const room = ws._roomCode ? rooms.get(ws._roomCode) : null;
    if (!room) return;
    const peer = room.peers.get(ws._peerId);
    if (!peer) return;

    if (type === "update_meta") {
      if (msg.name) peer.name = String(msg.name).slice(0, 20);
      if (msg.char_id) peer.charId = String(msg.char_id);
      if (msg.drop_poi) peer.dropPoi = String(msg.drop_poi);
      broadcastRoom(room, { t: "room_updated", room: serializeRoom(room) });
      return;
    }

    if (type === "start_match") {
      if (peer.id !== room.hostId) return;
      room.started = true;
      if (msg.drop_poi) peer.dropPoi = String(msg.drop_poi);
      broadcastRoom(room, {
        t: "match_start",
        seed: room.seed,
        room: serializeRoom(room)
      });
      return;
    }

    if (type === "relay") {
      const out = {
        t: "pkt",
        from: peer.id,
        ev: msg.ev,
        d: msg.d
      };
      const target = Number(msg.to || 0);
      if (target > 0) {
        const dest = room.peers.get(target);
        if (dest) sendJson(dest.ws, out);
      } else {
        broadcastRoom(room, out, peer.id);
      }
    }
  });

  ws.on("close", () => {
    removeSocketFromRoom(ws);
  });

  ws.on("error", () => {
    removeSocketFromRoom(ws);
  });
});

// Keep Render WebSocket connections alive across load balancers (every 25s)
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws._isAlive === false) {
      removeSocketFromRoom(ws);
      ws.terminate();
      continue;
    }
    ws._isAlive = false;
    ws.ping();
  }
}, 25000);

wss.on("close", () => clearInterval(heartbeat));

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[Dinajpur Royale Relay] Listening on ws://0.0.0.0:${PORT}`);
});
