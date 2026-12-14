import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type TeamMode = 'duo' | 'squad';

interface ServerPlayer {
  id: number;
  slot: number; // 1..4
  name: string;
  char_id: string;
  drop_poi: string;
  is_host: boolean;
  ready: boolean;
  color: string;
  alive: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  kills: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  weaponId: string;
  equipped: boolean;
  speed: number;
  crouch: boolean;
  skydiving: boolean;
  inWater: boolean;
  ws: WebSocket;
}

interface ChatItem {
  id: string;
  senderId: number;
  senderName: string;
  senderColor: string;
  text: string;
  ts: number;
}

interface GameRoom {
  code: string;
  mode: TeamMode;
  maxPlayers: number;
  isPublic: boolean;
  status: 'lobby' | 'in_match';
  hostId: number;
  dropPoi: string;
  seed: number;
  nextPeerId: number;
  players: Map<number, ServerPlayer>;
  deadBotIds: Set<number>;
  botHp: Map<number, number>;
  chat: ChatItem[];
  createdAt: number;
}

const SLOT_COLORS = ['#38d984', '#38c8ff', '#ffca3a', '#c77dff'];
const rooms = new Map<string, GameRoom>();
const socketMeta = new Map<WebSocket, { roomCode: string; peerId: number }>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const code = `DINA-${suffix}`;
    if (!rooms.has(code)) return code;
  }
  return `DINA-${Math.floor(1000 + Math.random() * 9000)}`;
}

function sanitizeName(raw: unknown): string {
  const clean = String(raw ?? '')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, 18);
  return clean || `Player_${100 + Math.floor(Math.random() * 900)}`;
}

function sanitizeMode(raw: unknown): TeamMode {
  return raw === 'duo' ? 'duo' : 'squad';
}

function serializePlayer(p: ServerPlayer) {
  return {
    id: p.id,
    slot: p.slot,
    name: p.name,
    char_id: p.char_id,
    drop_poi: p.drop_poi,
    is_host: p.is_host,
    ready: p.ready,
    color: p.color,
    alive: p.alive,
    hp: p.hp,
    maxHp: p.maxHp,
    armor: p.armor,
    kills: p.kills,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    weaponId: p.weaponId,
    equipped: p.equipped,
    speed: p.speed,
    crouch: p.crouch,
    skydiving: p.skydiving,
    inWater: p.inWater,
  };
}

function serializeRoom(room: GameRoom) {
  const players = Array.from(room.players.values())
    .sort((a, b) => a.slot - b.slot)
    .map(serializePlayer);
  return {
    code: room.code,
    mode: room.mode,
    max_players: room.maxPlayers,
    status: room.status,
    host_id: room.hostId,
    drop_poi: room.dropPoi,
    seed: room.seed,
    players,
    chat: room.chat.slice(-24),
  };
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: GameRoom, payload: Record<string, unknown>, excludePeerId?: number): void {
  const raw = JSON.stringify(payload);
  for (const p of room.players.values()) {
    if (excludePeerId !== undefined && p.id === excludePeerId) continue;
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(raw);
    }
  }
}

function assignNextSlot(room: GameRoom): number {
  const used = new Set<number>();
  for (const p of room.players.values()) used.add(p.slot);
  for (let s = 1; s <= room.maxPlayers; s++) {
    if (!used.has(s)) return s;
  }
  return room.players.size + 1;
}

function removeSocketFromCurrentRoom(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  const leaving = room.players.get(meta.peerId);
  room.players.delete(meta.peerId);

  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }

  // Host migration if host left
  if (room.hostId === meta.peerId) {
    const nextHost = Array.from(room.players.values()).sort((a, b) => a.slot - b.slot)[0];
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.is_host = true;
      nextHost.ready = true;
    }
  }

  broadcastRoom(room, {
    t: 'peer_left',
    peer_id: meta.peerId,
    name: leaving?.name ?? 'Teammate',
    room: serializeRoom(room),
  });
}

function addPlayerToRoom(
  ws: WebSocket,
  room: GameRoom,
  name: string,
  charId: string,
  dropPoi: string
): ServerPlayer {
  const id = room.nextPeerId++;
  const slot = assignNextSlot(room);
  const isHost = room.players.size === 0;
  const player: ServerPlayer = {
    id,
    slot,
    name,
    char_id: charId || 'rocky',
    drop_poi: dropPoi || room.dropPoi || 'kantajew',
    is_host: isHost,
    ready: isHost,
    color: SLOT_COLORS[(slot - 1) % SLOT_COLORS.length],
    alive: true,
    hp: 200,
    maxHp: 200,
    armor: 50,
    kills: 0,
    x: 0,
    y: 58,
    z: 0,
    yaw: 0,
    weaponId: 'ar47',
    equipped: true,
    speed: 0,
    crouch: false,
    skydiving: true,
    inWater: false,
    ws,
  };

  if (isHost) {
    room.hostId = id;
    room.dropPoi = player.drop_poi;
  }
  room.players.set(id, player);
  socketMeta.set(ws, { roomCode: room.code, peerId: id });

  sendJson(ws, {
    t: 'joined',
    peer_id: id,
    room: serializeRoom(room),
  });

  broadcastRoom(
    room,
    {
      t: 'room_updated',
      room: serializeRoom(room),
    },
    id
  );

  return player;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    let totalPlayers = 0;
    let openRooms = 0;
    for (const r of rooms.values()) {
      totalPlayers += r.players.size;
      if (r.status === 'lobby' && r.players.size < r.maxPlayers) openRooms++;
    }
    res.json({
      ok: true,
      rooms: rooms.size,
      openRooms,
      players: totalPlayers,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const t = String(msg.t ?? '');

      if (t === 'ping') {
        sendJson(ws, { t: 'pong', ts: Date.now() });
        return;
      }

      if (t === 'create_room') {
        removeSocketFromCurrentRoom(ws);
        const mode = sanitizeMode(msg.mode);
        const maxPlayers = mode === 'duo' ? 2 : 4;
        const code = generateRoomCode();
        const dropPoi = String(msg.drop_poi ?? 'kantajew');
        const room: GameRoom = {
          code,
          mode,
          maxPlayers,
          isPublic: Boolean(msg.is_public),
          status: 'lobby',
          hostId: 1,
          dropPoi,
          seed: Math.floor(100000 + Math.random() * 899999),
          nextPeerId: 1,
          players: new Map(),
          deadBotIds: new Set(),
          botHp: new Map(),
          chat: [],
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        addPlayerToRoom(
          ws,
          room,
          sanitizeName(msg.name),
          String(msg.char_id ?? 'rocky'),
          dropPoi
        );
        return;
      }

      if (t === 'join_room') {
        removeSocketFromCurrentRoom(ws);
        const code = String(msg.code ?? '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { t: 'error', message: `রুম কোড "${code}" পাওয়া যায়নি। কোডটি আবার চেক করুন।` });
          return;
        }
        if (room.status === 'in_match') {
          sendJson(ws, { t: 'error', message: 'এই টিমের ম্যাচ ইতিমধ্যে শুরু হয়ে গেছে!' });
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          sendJson(ws, {
            t: 'error',
            message: `রুমটি পূর্ণ (${room.players.size}/${room.maxPlayers} জন)।`,
          });
          return;
        }
        addPlayerToRoom(
          ws,
          room,
          sanitizeName(msg.name),
          String(msg.char_id ?? 'rocky'),
          String(msg.drop_poi ?? room.dropPoi)
        );
        return;
      }

      if (t === 'quick_match') {
        removeSocketFromCurrentRoom(ws);
        const mode = sanitizeMode(msg.mode);
        const maxPlayers = mode === 'duo' ? 2 : 4;
        let targetRoom: GameRoom | null = null;
        for (const r of rooms.values()) {
          if (r.isPublic && r.status === 'lobby' && r.mode === mode && r.players.size < r.maxPlayers) {
            targetRoom = r;
            break;
          }
        }
        const dropPoi = String(msg.drop_poi ?? 'kantajew');
        if (!targetRoom) {
          const code = generateRoomCode();
          targetRoom = {
            code,
            mode,
            maxPlayers,
            isPublic: true,
            status: 'lobby',
            hostId: 1,
            dropPoi,
            seed: Math.floor(100000 + Math.random() * 899999),
            nextPeerId: 1,
            players: new Map(),
            deadBotIds: new Set(),
            botHp: new Map(),
            chat: [],
            createdAt: Date.now(),
          };
          rooms.set(code, targetRoom);
        }
        addPlayerToRoom(
          ws,
          targetRoom,
          sanitizeName(msg.name),
          String(msg.char_id ?? 'rocky'),
          dropPoi
        );
        return;
      }

      if (t === 'leave_room') {
        removeSocketFromCurrentRoom(ws);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.peerId);
      if (!player) return;

      if (t === 'update_meta') {
        if (msg.name) player.name = sanitizeName(msg.name);
        if (msg.char_id) player.char_id = String(msg.char_id);
        if (msg.drop_poi) {
          player.drop_poi = String(msg.drop_poi);
          if (player.is_host) room.dropPoi = player.drop_poi;
        }
        if (typeof msg.ready === 'boolean') {
          player.ready = player.is_host ? true : msg.ready;
        }
        if (player.is_host && (msg.mode === 'duo' || msg.mode === 'squad') && room.status === 'lobby') {
          const nextMax = msg.mode === 'duo' ? 2 : 4;
          if (room.players.size <= nextMax) {
            room.mode = msg.mode;
            room.maxPlayers = nextMax;
          }
        }
        broadcastRoom(room, { t: 'room_updated', room: serializeRoom(room) });
        return;
      }

      if (t === 'chat') {
        const text = String(msg.text ?? '').trim().slice(0, 120);
        if (!text) return;
        const item: ChatItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          senderId: player.id,
          senderName: player.name,
          senderColor: player.color,
          text,
          ts: Date.now(),
        };
        room.chat.push(item);
        if (room.chat.length > 40) room.chat.shift();
        broadcastRoom(room, { t: 'chat', message: item });
        return;
      }

      if (t === 'start_match') {
        if (room.hostId !== player.id) {
          sendJson(ws, { t: 'error', message: 'শুধুমাত্র টিম হোস্ট ম্যাচ শুরু করতে পারবেন।' });
          return;
        }
        if (msg.drop_poi) room.dropPoi = String(msg.drop_poi);
        room.status = 'in_match';
        room.seed = Math.floor(100000 + Math.random() * 899999);
        room.deadBotIds.clear();
        room.botHp.clear();

        for (const p of room.players.values()) {
          p.alive = true;
          p.hp = 200;
          p.armor = 50;
          p.kills = 0;
          p.skydiving = true;
          p.drop_poi = room.dropPoi;
        }

        broadcastRoom(room, {
          t: 'match_start',
          seed: room.seed,
          drop_poi: room.dropPoi,
          room: serializeRoom(room),
        });
        return;
      }

      if (t === 'return_lobby') {
        room.status = 'lobby';
        for (const p of room.players.values()) {
          p.ready = p.is_host;
        }
        broadcastRoom(room, { t: 'room_updated', room: serializeRoom(room) });
        return;
      }

      if (t === 'player_state') {
        player.x = Number(msg.x ?? player.x);
        player.y = Number(msg.y ?? player.y);
        player.z = Number(msg.z ?? player.z);
        player.yaw = Number(msg.yaw ?? player.yaw);
        player.weaponId = String(msg.weaponId ?? player.weaponId);
        player.equipped = Boolean(msg.equipped ?? player.equipped);
        player.speed = Number(msg.speed ?? 0);
        player.crouch = Boolean(msg.crouch);
        player.skydiving = Boolean(msg.skydiving);
        player.inWater = Boolean(msg.inWater);
        player.hp = Math.max(0, Math.min(200, Number(msg.hp ?? player.hp)));
        player.armor = Math.max(0, Math.min(100, Number(msg.armor ?? player.armor)));
        player.alive = Boolean(msg.alive ?? player.alive);
        player.kills = Math.max(0, Number(msg.kills ?? player.kills));

        broadcastRoom(
          room,
          {
            t: 'peer_state',
            peer_id: player.id,
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
            weaponId: player.weaponId,
            equipped: player.equipped,
            speed: player.speed,
            crouch: player.crouch,
            skydiving: player.skydiving,
            inWater: player.inWater,
            hp: player.hp,
            armor: player.armor,
            alive: player.alive,
            kills: player.kills,
          },
          player.id
        );
        return;
      }

      if (t === 'player_fire') {
        broadcastRoom(
          room,
          {
            t: 'peer_fire',
            peer_id: player.id,
            weaponId: String(msg.weaponId ?? player.weaponId),
            sx: Number(msg.sx ?? player.x),
            sy: Number(msg.sy ?? player.y + 1.3),
            sz: Number(msg.sz ?? player.z),
            ex: Number(msg.ex ?? player.x),
            ey: Number(msg.ey ?? player.y + 1.3),
            ez: Number(msg.ez ?? player.z),
            color: String(msg.color ?? '#ffd24c'),
          },
          player.id
        );
        return;
      }

      if (t === 'bot_damage') {
        const botId = Number(msg.bot_id);
        const dmg = Math.max(1, Math.min(200, Number(msg.dmg ?? 0)));
        if (Number.isNaN(botId) || room.deadBotIds.has(botId)) return;
        const curHp = room.botHp.get(botId) ?? 150;
        const nextHp = Math.max(0, curHp - dmg);
        room.botHp.set(botId, nextHp);
        const killed = nextHp <= 0;
        if (killed) {
          room.deadBotIds.add(botId);
          player.kills += 1;
        }
        broadcastRoom(room, {
          t: 'bot_sync',
          bot_id: botId,
          hp: nextHp,
          killed,
          killer_id: player.id,
          killer_name: player.name,
          weapon_name: String(msg.weapon_name ?? 'AK'),
        });
        return;
      }

      if (t === 'team_ping') {
        broadcastRoom(room, {
          t: 'team_ping',
          peer_id: player.id,
          name: player.name,
          color: player.color,
          label: String(msg.label ?? 'এখানে আসো!').slice(0, 48),
          x: Number(msg.x ?? player.x),
          y: Number(msg.y ?? player.y),
          z: Number(msg.z ?? player.z),
        });
        return;
      }
    });

    ws.on('close', () => {
      removeSocketFromCurrentRoom(ws);
    });

    ws.on('error', () => {
      removeSocketFromCurrentRoom(ws);
    });
  });

  // Mount Vite dev middleware in development or serve static dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Dinajpur Royale] Full-Stack Multiplayer Server ready on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Dinajpur Royale] Server failed to start:', err);
  process.exit(1);
});
