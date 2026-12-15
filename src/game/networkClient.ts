import { CharacterId, WeaponId } from './gameData';

export type TeamMode = 'duo' | 'squad';

export interface RoomPlayerInfo {
  id: number;
  slot: number; // 1..4
  name: string;
  char_id: CharacterId;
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
  weaponId: WeaponId;
  equipped: boolean;
  speed: number;
  crouch: boolean;
  skydiving: boolean;
  inWater: boolean;
}

export interface TeamChatMessage {
  id: string;
  senderId: number;
  senderName: string;
  senderColor: string;
  text: string;
  ts: number;
}

export interface PeerStateUpdate {
  peer_id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  weaponId: WeaponId;
  equipped: boolean;
  speed: number;
  crouch: boolean;
  skydiving: boolean;
  inWater: boolean;
  hp: number;
  armor: number;
  alive: boolean;
  kills: number;
}

export interface PeerFireEvent {
  peer_id: number;
  weaponId: WeaponId;
  sx: number;
  sy: number;
  sz: number;
  ex: number;
  ey: number;
  ez: number;
  color: string;
}

export interface BotSyncEvent {
  bot_id: number;
  hp: number;
  killed: boolean;
  killer_id: number;
  killer_name: string;
  weapon_name: string;
}

export interface TeamPingEvent {
  peer_id: number;
  name: string;
  color: string;
  label: string;
  x: number;
  y: number;
  z: number;
}

export interface RoomSnapshot {
  inRoom: boolean;
  isOnlineMode: boolean;
  connected: boolean;
  connecting: boolean;
  roomCode: string;
  mode: TeamMode;
  maxPlayers: number;
  status: 'lobby' | 'in_match';
  dropPoi: string;
  myPeerId: number;
  hostPeerId: number;
  matchSeed: number;
  players: RoomPlayerInfo[];
  chat: TeamChatMessage[];
  statusMessage: string;
  isError: boolean;
}

type SnapshotListener = (snap: RoomSnapshot) => void;
type MatchStartListener = (seed: number, dropPoi: string, players: RoomPlayerInfo[]) => void;
type PeerStateListener = (evt: PeerStateUpdate) => void;
type PeerFireListener = (evt: PeerFireEvent) => void;
type BotSyncListener = (evt: BotSyncEvent) => void;
type TeamPingListener = (evt: TeamPingEvent) => void;
type PeerLeftListener = (peerId: number, name: string) => void;

const STORAGE_KEY_NAME = 'bengal_battlegrounds_player_name';

function buildWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:3000/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function getPendingInviteRoomCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '').trim().toUpperCase();
    return code.startsWith('DINA-') ? code : '';
  } catch {
    return '';
  }
}

export function clearInviteRoomParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // ignore
  }
}

class NetworkClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<SnapshotListener>();
  private matchStartListeners = new Set<MatchStartListener>();
  private peerStateListeners = new Set<PeerStateListener>();
  private peerFireListeners = new Set<PeerFireListener>();
  private botSyncListeners = new Set<BotSyncListener>();
  private teamPingListeners = new Set<TeamPingListener>();
  private peerLeftListeners = new Set<PeerLeftListener>();

  private pendingHandshake: Record<string, unknown> | null = null;
  private connectTimer: number | null = null;
  private pingTimer: number | null = null;

  public playerName = this.loadPlayerName();
  public snapshot: RoomSnapshot = this.createEmptySnapshot();

  private createEmptySnapshot(statusMessage = 'Solo / Duo / Squad প্রস্তুত'): RoomSnapshot {
    return {
      inRoom: false,
      isOnlineMode: false,
      connected: false,
      connecting: false,
      roomCode: '',
      mode: 'squad',
      maxPlayers: 4,
      status: 'lobby',
      dropPoi: 'kantajew',
      myPeerId: 0,
      hostPeerId: 1,
      matchSeed: 123456,
      players: [],
      chat: [],
      statusMessage,
      isError: false,
    };
  }

  private loadPlayerName(): string {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_NAME);
      if (saved && saved.trim()) return saved.trim().slice(0, 18);
    } catch {
      // ignore
    }
    return `Player_${100 + (Math.floor(Date.now() / 7) % 900)}`;
  }

  public setPlayerName(name: string): void {
    const clean = name.trim().slice(0, 18);
    if (!clean) return;
    this.playerName = clean;
    try {
      localStorage.setItem(STORAGE_KEY_NAME, clean);
    } catch {
      // ignore
    }
  }

  public isHost(): boolean {
    return !this.snapshot.isOnlineMode || this.snapshot.myPeerId === this.snapshot.hostPeerId;
  }

  public getMyPlayer(): RoomPlayerInfo | undefined {
    return this.snapshot.players.find((p) => p.id === this.snapshot.myPeerId);
  }

  public getInviteUrl(): string {
    if (typeof window === 'undefined' || !this.snapshot.roomCode) return '';
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', this.snapshot.roomCode);
      return url.toString();
    } catch {
      return '';
    }
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.cloneSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onMatchStart(listener: MatchStartListener): () => void {
    this.matchStartListeners.add(listener);
    return () => {
      this.matchStartListeners.delete(listener);
    };
  }

  public onPeerState(listener: PeerStateListener): () => void {
    this.peerStateListeners.add(listener);
    return () => {
      this.peerStateListeners.delete(listener);
    };
  }

  public onPeerFire(listener: PeerFireListener): () => void {
    this.peerFireListeners.add(listener);
    return () => {
      this.peerFireListeners.delete(listener);
    };
  }

  public onBotSync(listener: BotSyncListener): () => void {
    this.botSyncListeners.add(listener);
    return () => {
      this.botSyncListeners.delete(listener);
    };
  }

  public onTeamPing(listener: TeamPingListener): () => void {
    this.teamPingListeners.add(listener);
    return () => {
      this.teamPingListeners.delete(listener);
    };
  }

  public onPeerLeft(listener: PeerLeftListener): () => void {
    this.peerLeftListeners.add(listener);
    return () => {
      this.peerLeftListeners.delete(listener);
    };
  }

  private cloneSnapshot(): RoomSnapshot {
    return {
      ...this.snapshot,
      players: this.snapshot.players.map((p) => ({ ...p })),
      chat: [...this.snapshot.chat],
    };
  }

  private emit(): void {
    const copy = this.cloneSnapshot();
    this.listeners.forEach((fn) => fn(copy));
  }

  public createCustomRoom(
    customName: string,
    charId: CharacterId,
    dropPoi: string,
    mode: TeamMode = 'squad'
  ): void {
    this.setPlayerName(customName);
    this.connectAndSend(
      {
        t: 'create_room',
        name: this.playerName,
        char_id: charId,
        drop_poi: dropPoi,
        mode,
        is_public: false,
      },
      mode === 'duo' ? 'ডুও রুম তৈরি হচ্ছে...' : 'স্কোয়াড রুম তৈরি হচ্ছে...'
    );
  }

  public joinCustomRoom(
    code: string,
    customName: string,
    charId: CharacterId,
    dropPoi: string
  ): void {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      this.snapshot.statusMessage = 'রুম কোড লিখুন (যেমন: DINA-1234)';
      this.snapshot.isError = true;
      this.emit();
      return;
    }
    this.setPlayerName(customName);
    this.connectAndSend(
      {
        t: 'join_room',
        code: cleanCode,
        name: this.playerName,
        char_id: charId,
        drop_poi: dropPoi,
      },
      `${cleanCode} রুমে যুক্ত হওয়া হচ্ছে...`
    );
  }

  public quickMatchOnline(
    customName: string,
    charId: CharacterId,
    dropPoi: string,
    mode: TeamMode = 'squad'
  ): void {
    this.setPlayerName(customName);
    this.connectAndSend(
      {
        t: 'quick_match',
        name: this.playerName,
        char_id: charId,
        drop_poi: dropPoi,
        mode,
      },
      mode === 'duo' ? 'ডুও টিমমেট খোঁজা হচ্ছে...' : 'স্কোয়াড টিমমেট খোঁজা হচ্ছে...'
    );
  }

  public syncLobbySelection(charId: CharacterId, dropPoi: string): void {
    if (!this.snapshot.inRoom || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.sendRaw({
      t: 'update_meta',
      name: this.playerName,
      char_id: charId,
      drop_poi: dropPoi,
    });
  }

  public setRoomMode(mode: TeamMode): void {
    if (!this.snapshot.inRoom || !this.isHost()) return;
    this.sendRaw({ t: 'update_meta', mode });
  }

  public toggleReady(): void {
    if (!this.snapshot.inRoom || this.isHost()) return;
    const me = this.getMyPlayer();
    const nextReady = !(me?.ready ?? false);
    this.sendRaw({ t: 'update_meta', ready: nextReady });
  }

  public sendChat(text: string): void {
    const clean = text.trim().slice(0, 120);
    if (!clean || !this.snapshot.inRoom) return;
    this.sendRaw({ t: 'chat', text: clean });
  }

  public requestStartOnlineMatch(dropPoi: string): void {
    if (!this.snapshot.inRoom || !this.isHost()) return;
    this.sendRaw({
      t: 'start_match',
      drop_poi: dropPoi,
    });
  }

  public returnToRoomLobby(): void {
    if (!this.snapshot.inRoom) return;
    this.snapshot.status = 'lobby';
    this.sendRaw({ t: 'return_lobby' });
    this.emit();
  }

  public sendPlayerState(state: Omit<PeerStateUpdate, 'peer_id'>): void {
    if (!this.snapshot.inRoom || !this.snapshot.isOnlineMode) return;
    this.sendRaw({
      t: 'player_state',
      ...state,
    });
  }

  public sendPlayerFire(fire: Omit<PeerFireEvent, 'peer_id'>): void {
    if (!this.snapshot.inRoom || !this.snapshot.isOnlineMode) return;
    this.sendRaw({
      t: 'player_fire',
      ...fire,
    });
  }

  public sendBotDamage(botId: number, dmg: number, weaponName: string): void {
    if (!this.snapshot.inRoom || !this.snapshot.isOnlineMode) return;
    this.sendRaw({
      t: 'bot_damage',
      bot_id: botId,
      dmg,
      weapon_name: weaponName,
    });
  }

  public sendTeamPing(x: number, y: number, z: number, label = 'এখানে শত্রু/লুট আছে!'): void {
    if (!this.snapshot.inRoom || !this.snapshot.isOnlineMode) return;
    this.sendRaw({
      t: 'team_ping',
      x,
      y,
      z,
      label,
    });
  }

  private clearTimers(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public leaveRoom(): void {
    this.clearTimers();
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.sendRaw({ t: 'leave_room' });
      }
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }
    this.pendingHandshake = null;
    this.snapshot = this.createEmptySnapshot();
    this.emit();
  }

  private connectAndSend(handshake: Record<string, unknown>, statusText: string): void {
    this.leaveRoom();
    this.snapshot.connecting = true;
    this.snapshot.statusMessage = statusText;
    this.snapshot.isError = false;
    this.emit();

    try {
      const ws = new WebSocket(buildWsUrl());
      this.ws = ws;
      this.pendingHandshake = handshake;

      this.connectTimer = window.setTimeout(() => {
        if (this.ws && this.ws.readyState !== WebSocket.OPEN) {
          this.leaveRoom();
          this.snapshot.statusMessage = 'লাইভ সার্ভারে কানেক্ট করতে সময় লাগছে — আবার চেষ্টা করুন।';
          this.snapshot.isError = true;
          this.emit();
        }
      }, 9000);

      ws.onopen = () => {
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this.snapshot.connected = true;
        this.snapshot.connecting = false;
        this.pingTimer = window.setInterval(() => {
          this.sendRaw({ t: 'ping' });
        }, 20000);

        if (this.pendingHandshake) {
          this.sendRaw(this.pendingHandshake);
          this.pendingHandshake = null;
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          this.handleMessage(msg);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        this.leaveRoom();
        this.snapshot.statusMessage = 'লাইভ সার্ভারে সংযোগ বিচ্ছিন্ন — আবার চেষ্টা করুন।';
        this.snapshot.isError = true;
        this.emit();
      };

      ws.onclose = () => {
        const wasInRoom = this.snapshot.inRoom;
        const wasConnecting = this.snapshot.connecting;
        this.clearTimers();
        this.ws = null;
        if (wasInRoom) {
          this.snapshot = this.createEmptySnapshot('লাইভ সার্ভার থেকে সংযোগ বিচ্ছিন্ন হয়েছে।');
          this.snapshot.isError = true;
          this.emit();
        } else if (wasConnecting) {
          this.snapshot.connecting = false;
          this.snapshot.connected = false;
          this.snapshot.statusMessage = 'লাইভ সার্ভারে সংযোগ বিচ্ছিন্ন — আবার চেষ্টা করুন।';
          this.snapshot.isError = true;
          this.emit();
        }
      };
    } catch {
      this.snapshot.connecting = false;
      this.snapshot.statusMessage = 'লাইভ সার্ভারে কানেক্ট করা যায়নি।';
      this.snapshot.isError = true;
      this.emit();
    }
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const t = String(msg.t ?? '');
    const room = (msg.room ?? {}) as Record<string, unknown>;

    if (t === 'pong') return;

    if (t === 'joined') {
      this.snapshot.myPeerId = Number(msg.peer_id ?? 1);
      this.applyRoom(room);
      this.snapshot.inRoom = true;
      this.snapshot.isOnlineMode = true;
      this.snapshot.connected = true;
      this.snapshot.connecting = false;
      this.snapshot.isError = false;
      clearInviteRoomParam();
      this.emit();
      return;
    }

    if (t === 'room_updated') {
      this.applyRoom(room);
      this.emit();
      return;
    }

    if (t === 'peer_left') {
      const peerId = Number(msg.peer_id ?? 0);
      const name = String(msg.name ?? 'Teammate');
      this.applyRoom(room);
      this.emit();
      this.peerLeftListeners.forEach((fn) => fn(peerId, name));
      return;
    }

    if (t === 'chat') {
      const item = msg.message as TeamChatMessage | undefined;
      if (item && item.id) {
        this.snapshot.chat = [...this.snapshot.chat.slice(-29), item];
        this.emit();
      }
      return;
    }

    if (t === 'match_start') {
      this.snapshot.matchSeed = Number(msg.seed ?? 123456);
      this.snapshot.dropPoi = String(msg.drop_poi ?? this.snapshot.dropPoi);
      this.applyRoom(room);
      this.snapshot.status = 'in_match';
      this.snapshot.isOnlineMode = true;
      this.emit();
      this.matchStartListeners.forEach((fn) =>
        fn(this.snapshot.matchSeed, this.snapshot.dropPoi, [...this.snapshot.players])
      );
      return;
    }

    if (t === 'peer_state') {
      const update: PeerStateUpdate = {
        peer_id: Number(msg.peer_id ?? 0),
        x: Number(msg.x ?? 0),
        y: Number(msg.y ?? 0),
        z: Number(msg.z ?? 0),
        yaw: Number(msg.yaw ?? 0),
        weaponId: (msg.weaponId as WeaponId) || 'ar47',
        equipped: Boolean(msg.equipped ?? true),
        speed: Number(msg.speed ?? 0),
        crouch: Boolean(msg.crouch),
        skydiving: Boolean(msg.skydiving),
        inWater: Boolean(msg.inWater),
        hp: Number(msg.hp ?? 200),
        armor: Number(msg.armor ?? 0),
        alive: Boolean(msg.alive ?? true),
        kills: Number(msg.kills ?? 0),
      };
      // Keep local snapshot players synced too
      const idx = this.snapshot.players.findIndex((p) => p.id === update.peer_id);
      if (idx >= 0) {
        const p = this.snapshot.players[idx];
        p.x = update.x;
        p.y = update.y;
        p.z = update.z;
        p.yaw = update.yaw;
        p.weaponId = update.weaponId;
        p.equipped = update.equipped;
        p.speed = update.speed;
        p.crouch = update.crouch;
        p.skydiving = update.skydiving;
        p.inWater = update.inWater;
        p.hp = update.hp;
        p.armor = update.armor;
        p.alive = update.alive;
        p.kills = update.kills;
      }
      this.peerStateListeners.forEach((fn) => fn(update));
      return;
    }

    if (t === 'peer_fire') {
      const evt: PeerFireEvent = {
        peer_id: Number(msg.peer_id ?? 0),
        weaponId: (msg.weaponId as WeaponId) || 'ar47',
        sx: Number(msg.sx ?? 0),
        sy: Number(msg.sy ?? 0),
        sz: Number(msg.sz ?? 0),
        ex: Number(msg.ex ?? 0),
        ey: Number(msg.ey ?? 0),
        ez: Number(msg.ez ?? 0),
        color: String(msg.color ?? '#ffd24c'),
      };
      this.peerFireListeners.forEach((fn) => fn(evt));
      return;
    }

    if (t === 'bot_sync') {
      const evt: BotSyncEvent = {
        bot_id: Number(msg.bot_id ?? -1),
        hp: Number(msg.hp ?? 0),
        killed: Boolean(msg.killed),
        killer_id: Number(msg.killer_id ?? 0),
        killer_name: String(msg.killer_name ?? 'Teammate'),
        weapon_name: String(msg.weapon_name ?? 'AK'),
      };
      this.botSyncListeners.forEach((fn) => fn(evt));
      return;
    }

    if (t === 'team_ping') {
      const evt: TeamPingEvent = {
        peer_id: Number(msg.peer_id ?? 0),
        name: String(msg.name ?? 'Teammate'),
        color: String(msg.color ?? '#38d984'),
        label: String(msg.label ?? 'এখানে আসো!'),
        x: Number(msg.x ?? 0),
        y: Number(msg.y ?? 0),
        z: Number(msg.z ?? 0),
      };
      this.teamPingListeners.forEach((fn) => fn(evt));
      return;
    }

    if (t === 'error') {
      this.snapshot.connecting = false;
      this.snapshot.statusMessage = String(msg.message ?? 'সার্ভার ত্রুটি হয়েছে।');
      this.snapshot.isError = true;
      clearInviteRoomParam();
      this.emit();
    }
  }

  private applyRoom(room: Record<string, unknown>): void {
    if (room.code) this.snapshot.roomCode = String(room.code);
    if (room.mode === 'duo' || room.mode === 'squad') this.snapshot.mode = room.mode;
    if (room.max_players) this.snapshot.maxPlayers = Number(room.max_players);
    if (room.status === 'lobby' || room.status === 'in_match') this.snapshot.status = room.status;
    if (room.drop_poi) this.snapshot.dropPoi = String(room.drop_poi);
    if (room.host_id) this.snapshot.hostPeerId = Number(room.host_id);
    if (room.seed) this.snapshot.matchSeed = Number(room.seed);
    if (Array.isArray(room.players)) {
      this.snapshot.players = room.players as RoomPlayerInfo[];
    }
    if (Array.isArray(room.chat)) {
      this.snapshot.chat = room.chat as TeamChatMessage[];
    }
    const modeLabel = this.snapshot.mode === 'duo' ? 'DUO' : 'SQUAD';
    this.snapshot.statusMessage = `${modeLabel} রুম ${this.snapshot.roomCode} — ${this.snapshot.players.length}/${this.snapshot.maxPlayers} জন যুক্ত`;
    this.snapshot.isError = false;
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }
}

export const networkClient = new NetworkClient();
