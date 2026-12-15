import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  Boolean(process.env.K_SERVICE) ||
  Boolean(process.env.RENDER);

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
  in_match: boolean;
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

interface GlobalChatItem {
  id: string;
  senderName: string;
  senderColor: string;
  text: string;
  ts: number;
}

const SLOT_COLORS = ['#38d984', '#38c8ff', '#ffca3a', '#c77dff'];
const GLOBAL_CHAT_COLORS = [
  '#38d984',
  '#38c8ff',
  '#fbbf24',
  '#c084fc',
  '#fb7185',
  '#2dd4bf',
  '#f97316',
];
const MAX_GLOBAL_CHAT_HISTORY = 60;
const rooms = new Map<string, GameRoom>();
const socketMeta = new Map<WebSocket, { roomCode: string; peerId: number }>();
const globalChatSockets = new Set<WebSocket>();
const globalChatHistory: GlobalChatItem[] = [];
const globalChatLastSent = new WeakMap<WebSocket, number>();

function pickGlobalChatColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return GLOBAL_CHAT_COLORS[Math.abs(hash) % GLOBAL_CHAT_COLORS.length];
}

function sanitizeChatText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

function broadcastGlobalChat(payload: Record<string, unknown>) {
  const encoded = JSON.stringify(payload);
  for (const client of globalChatSockets) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(encoded);
      } catch {
        // Ignore transient write errors
      }
    }
  }
}

function removeSocketFromGlobalChat(ws: WebSocket) {
  if (!globalChatSockets.delete(ws)) return;
  broadcastGlobalChat({
    t: 'global_chat_online',
    onlineCount: Math.max(1, globalChatSockets.size),
  });
}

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

const ALLOWED_CHAR_IDS = new Set(['rocky', 'tanha', 'kabir', 'arif']);
const ALLOWED_WEAPON_IDS = new Set(['ar47', 'ump', 'm1887', 'awm']);
const ALLOWED_POI_IDS = new Set([
  'kantajew',
  'rajbari',
  'ramsagar',
  'hstu',
  'barapukuria',
  'swapnapuri',
  'boromath',
  'punarbhaba',
  'litchibagan',
]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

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

function sanitizeCharId(raw: unknown, fallback = 'rocky'): string {
  const val = String(raw ?? '').trim();
  return ALLOWED_CHAR_IDS.has(val) ? val : fallback;
}

function sanitizeWeaponId(raw: unknown, fallback = 'ar47'): string {
  const val = String(raw ?? '').trim();
  return ALLOWED_WEAPON_IDS.has(val) ? val : fallback;
}

function sanitizePoiId(raw: unknown, fallback = 'kantajew'): string {
  const val = String(raw ?? '').trim();
  return ALLOWED_POI_IDS.has(val) ? val : fallback;
}

function sanitizeColor(raw: unknown, fallback = '#ffd24c'): string {
  const val = String(raw ?? '').trim();
  return HEX_COLOR_RE.test(val) ? val : fallback;
}

function clampFinite(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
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
    char_id: sanitizeCharId(charId, 'rocky'),
    drop_poi: sanitizePoiId(dropPoi, room.dropPoi || 'kantajew'),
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
    in_match: false,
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

  const healthHandler = (_req: express.Request, res: express.Response) => {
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
  };
  app.get('/api/health', healthHandler);
  app.get('/health', healthHandler);

  const resolvePublicOrigin = (req: express.Request): string => {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl) return envUrl.replace(/\/+$/, '');
    const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https');
    const proto = protoHeader.split(',')[0].trim() || 'https';
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000')
      .split(',')[0]
      .trim();
    return `${proto}://${host}`;
  };

  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /ws\n\nSitemap: ${origin}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n` +
        `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
        `  <url>\n` +
        `    <loc>${origin}/</loc>\n` +
        `    <lastmod>${today}</lastmod>\n` +
        `    <changefreq>weekly</changefreq>\n` +
        `    <priority>1.0</priority>\n` +
        `    <image:image>\n` +
        `      <image:loc>${origin}/og-cover.png</image:loc>\n` +
        `      <image:title>বাংলা ব্যাটল (Bangla Battle) – 3D Battle Royale Game</image:title>\n` +
        `      <image:caption>বাংলা ব্যাটল (Bangla Battle / Bengal Battle) — দিনাজপুরের ম্যাপে তৈরি ফ্রি 3D ব্যাটল রয়্যাল গেম</image:caption>\n` +
        `    </image:image>\n` +
        `  </url>\n` +
        `</urlset>\n`
    );
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  const aliveSockets = new WeakMap<WebSocket, boolean>();

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        removeSocketFromCurrentRoom(client);
        removeSocketFromGlobalChat(client);
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        removeSocketFromCurrentRoom(client);
        removeSocketFromGlobalChat(client);
        client.terminate();
      }
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws) => {
    aliveSockets.set(ws, true);
    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });

    ws.on('message', (rawBuf) => {
      aliveSockets.set(ws, true);
      let msg: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(rawBuf.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const t = String(msg.t ?? '');

      if (t === 'ping') {
        sendJson(ws, { t: 'pong', ts: Date.now() });
        return;
      }

      if (t === 'global_chat_join') {
        globalChatSockets.add(ws);
        const onlineCount = Math.max(1, globalChatSockets.size);
        sendJson(ws, {
          t: 'global_chat_history',
          messages: globalChatHistory,
          onlineCount,
        });
        broadcastGlobalChat({
          t: 'global_chat_online',
          onlineCount,
        });
        return;
      }

      if (t === 'global_chat_send') {
        globalChatSockets.add(ws);
        const now = Date.now();
        const last = globalChatLastSent.get(ws) ?? 0;
        if (now - last < 550) return;
        const text = sanitizeChatText(msg.text);
        if (!text) return;
        globalChatLastSent.set(ws, now);

        const senderName = sanitizeName(msg.name);
        const item: GlobalChatItem = {
          id: `g-${now}-${Math.random().toString(36).slice(2, 7)}`,
          senderName,
          senderColor: pickGlobalChatColor(senderName),
          text,
          ts: now,
        };
        globalChatHistory.push(item);
        if (globalChatHistory.length > MAX_GLOBAL_CHAT_HISTORY) {
          globalChatHistory.shift();
        }
        broadcastGlobalChat({
          t: 'global_chat_msg',
          message: item,
          onlineCount: Math.max(1, globalChatSockets.size),
        });
        return;
      }

      if (t === 'create_room') {
        removeSocketFromCurrentRoom(ws);
        const mode = sanitizeMode(msg.mode);
        const maxPlayers = mode === 'duo' ? 2 : 4;
        const code = generateRoomCode();
        const dropPoi = sanitizePoiId(msg.drop_poi, 'kantajew');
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
          sanitizeCharId(msg.char_id, 'rocky'),
          dropPoi
        );
        return;
      }

      if (t === 'join_room') {
        removeSocketFromCurrentRoom(ws);
        const code = String(msg.code ?? '').trim().toUpperCase().slice(0, 16);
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
          sanitizeCharId(msg.char_id, 'rocky'),
          sanitizePoiId(msg.drop_poi, room.dropPoi)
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
        const dropPoi = sanitizePoiId(msg.drop_poi, 'kantajew');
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
          sanitizeCharId(msg.char_id, 'rocky'),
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
        if (msg.char_id) player.char_id = sanitizeCharId(msg.char_id, player.char_id);
        if (msg.drop_poi) {
          player.drop_poi = sanitizePoiId(msg.drop_poi, player.drop_poi);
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
        if (msg.drop_poi) room.dropPoi = sanitizePoiId(msg.drop_poi, room.dropPoi);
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
          p.in_match = true;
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
        player.in_match = false;
        player.ready = player.is_host;
        const anyStillInMatch = Array.from(room.players.values()).some((p) => p.in_match);
        if (!anyStillInMatch || player.is_host) {
          room.status = 'lobby';
          for (const p of room.players.values()) {
            p.in_match = false;
            p.ready = p.is_host;
          }
        }
        broadcastRoom(room, { t: 'room_updated', room: serializeRoom(room) });
        return;
      }

      if (t === 'player_state') {
        player.x = clampFinite(msg.x, -400, 400, player.x);
        player.y = clampFinite(msg.y, -40, 260, player.y);
        player.z = clampFinite(msg.z, -400, 400, player.z);
        player.yaw = clampFinite(msg.yaw, -100, 100, player.yaw);
        player.weaponId = sanitizeWeaponId(msg.weaponId, player.weaponId);
        player.equipped = Boolean(msg.equipped ?? player.equipped);
        player.speed = clampFinite(msg.speed, 0, 40, 0);
        player.crouch = Boolean(msg.crouch);
        player.skydiving = Boolean(msg.skydiving);
        player.inWater = Boolean(msg.inWater);
        player.hp = clampFinite(msg.hp, 0, 200, player.hp);
        player.armor = clampFinite(msg.armor, 0, 100, player.armor);
        player.alive = Boolean(msg.alive ?? player.alive);
        player.kills = Math.floor(clampFinite(msg.kills, 0, 99, player.kills));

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
            weaponId: sanitizeWeaponId(msg.weaponId, player.weaponId),
            sx: clampFinite(msg.sx, -400, 400, player.x),
            sy: clampFinite(msg.sy, -40, 260, player.y + 1.3),
            sz: clampFinite(msg.sz, -400, 400, player.z),
            ex: clampFinite(msg.ex, -500, 500, player.x),
            ey: clampFinite(msg.ey, -60, 320, player.y + 1.3),
            ez: clampFinite(msg.ez, -500, 500, player.z),
            color: sanitizeColor(msg.color, '#ffd24c'),
          },
          player.id
        );
        return;
      }

      if (t === 'bot_damage') {
        const botId = Number(msg.bot_id);
        const dmg = clampFinite(msg.dmg, 1, 200, 0);
        if (!Number.isInteger(botId) || botId < 0 || botId > 64 || dmg <= 0 || room.deadBotIds.has(botId)) {
          return;
        }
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
          weapon_name: String(msg.weapon_name ?? 'AK').slice(0, 16),
        });
        return;
      }

      if (t === 'team_ping') {
        broadcastRoom(room, {
          t: 'team_ping',
          peer_id: player.id,
          name: player.name,
          color: player.color,
          label: String(msg.label ?? 'এখানে আসো!').replace(/[<>&"'`]/g, '').slice(0, 48),
          x: clampFinite(msg.x, -400, 400, player.x),
          y: clampFinite(msg.y, -40, 260, player.y),
          z: clampFinite(msg.z, -400, 400, player.z),
        });
        return;
      }
    });

    ws.on('close', () => {
      removeSocketFromCurrentRoom(ws);
      removeSocketFromGlobalChat(ws);
    });

    ws.on('error', () => {
      removeSocketFromCurrentRoom(ws);
      removeSocketFromGlobalChat(ws);
    });
  });

  // Mount Vite dev middleware in development or serve static dist/ in production
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  let mountedVite = false;

  if (!IS_PROD) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      mountedVite = true;
    } catch (err) {
      if (!fs.existsSync(distIndex)) {
        throw err;
      }
      console.warn('[Dinajpur Royale] Vite unavailable; falling back to static dist/:', err);
    }
  }

  if (!mountedVite) {
    const COMPRESSIBLE_EXTS = new Set([
      '.js',
      '.mjs',
      '.css',
      '.html',
      '.json',
      '.svg',
      '.glb',
      '.fbx',
      '.bin',
      '.ttf',
      '.wasm',
      '.txt',
    ]);
    const MIME_TYPES: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.mp3': 'audio/mpeg',
      '.ttf': 'font/ttf',
      '.woff2': 'font/woff2',
      '.glb': 'model/gltf-binary',
      '.fbx': 'application/octet-stream',
      '.bin': 'application/octet-stream',
      '.wasm': 'application/wasm',
    };

    const distRootWithSep = distDir.endsWith(path.sep) ? distDir : `${distDir}${path.sep}`;

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/') || req.path === '/ws') {
        next();
        return;
      }

      let relPath = '/';
      try {
        relPath = decodeURIComponent(req.path);
      } catch {
        res.status(400).end();
        return;
      }

      const candidate = relPath === '/' ? distIndex : path.resolve(distDir, `.${relPath}`);
      if (candidate !== distIndex && !candidate.startsWith(distRootWithSep)) {
        res.status(403).end();
        return;
      }

      fs.stat(candidate, (err, stat) => {
        if (err || !stat.isFile()) {
          next();
          return;
        }

        const ext = path.extname(candidate).toLowerCase();
        const isHtml = ext === '.html';
        const isImmutableAsset = !isHtml && relPath.startsWith('/assets/');

        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        res.setHeader(
          'Cache-Control',
          isHtml
            ? 'no-cache, must-revalidate'
            : isImmutableAsset
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=86400'
        );

        const acceptEnc = String(req.headers['accept-encoding'] || '');
        const shouldCompress = COMPRESSIBLE_EXTS.has(ext) && stat.size >= 1024;
        const useBr = shouldCompress && acceptEnc.includes('br');
        const useGzip = shouldCompress && !useBr && acceptEnc.includes('gzip');

        if (useBr || useGzip) {
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Encoding', useBr ? 'br' : 'gzip');
        } else {
          res.setHeader('Content-Length', String(stat.size));
        }

        if (req.method === 'HEAD') {
          res.status(200).end();
          return;
        }

        const readStream = fs.createReadStream(candidate);
        readStream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.destroy();
        });

        if (useBr) {
          const brotli = zlib.createBrotliCompress({
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          });
          res.on('close', () => {
            readStream.destroy();
            brotli.destroy();
          });
          readStream.pipe(brotli).pipe(res);
        } else if (useGzip) {
          const gzip = zlib.createGzip({ level: 6 });
          res.on('close', () => {
            readStream.destroy();
            gzip.destroy();
          });
          readStream.pipe(gzip).pipe(res);
        } else {
          res.on('close', () => readStream.destroy());
          readStream.pipe(res);
        }
      });
    });

    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path === '/ws') {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(distIndex);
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
