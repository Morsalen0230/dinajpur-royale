export interface GlobalChatMessage {
  id: string;
  senderName: string;
  senderColor: string;
  text: string;
  ts: number;
}

export interface GlobalChatSnapshot {
  connected: boolean;
  onlineCount: number;
  messages: GlobalChatMessage[];
  unreadCount: number;
}

type GlobalChatListener = (snap: GlobalChatSnapshot) => void;

const MAX_MESSAGES = 60;

class GlobalChatClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<GlobalChatListener>();
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempt = 0;
  private desiredConnected = false;
  private isOpen = false;
  private senderName = 'Player';
  private lifecycleBound = false;

  private snap: GlobalChatSnapshot = {
    connected: false,
    onlineCount: 1,
    messages: [],
    unreadCount: 0,
  };

  get snapshot(): GlobalChatSnapshot {
    return this.snap;
  }

  private emit() {
    const next: GlobalChatSnapshot = {
      connected: this.snap.connected,
      onlineCount: this.snap.onlineCount,
      messages: [...this.snap.messages],
      unreadCount: this.snap.unreadCount,
    };
    this.snap = next;
    for (const cb of this.listeners) {
      cb(next);
    }
  }

  subscribe(listener: GlobalChatListener): () => void {
    this.listeners.add(listener);
    listener(this.snap);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setSenderName(name: string) {
    const clean = name.trim().slice(0, 18);
    if (clean) {
      this.senderName = clean;
    }
  }

  setOpenState(open: boolean) {
    this.isOpen = open;
    if (open && this.snap.unreadCount > 0) {
      this.snap.unreadCount = 0;
      this.emit();
    }
  }

  markRead() {
    if (this.snap.unreadCount > 0) {
      this.snap.unreadCount = 0;
      this.emit();
    }
  }

  connect(name?: string) {
    if (name) this.setSenderName(name);
    this.desiredConnected = true;
    this.bindLifecycle();

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.openSocket();
  }

  disconnect() {
    this.desiredConnected = false;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.snap.connected) {
      this.snap.connected = false;
      this.emit();
    }
  }

  sendMessage(rawText: string, overrideName?: string): boolean {
    const text = rawText.replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!text) return false;
    if (overrideName) this.setSenderName(overrideName);

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.desiredConnected) this.openSocket();
      return false;
    }

    try {
      this.ws.send(
        JSON.stringify({
          t: 'global_chat_send',
          name: this.senderName,
          text,
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  private bindLifecycle() {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;
    window.addEventListener('online', () => {
      if (this.desiredConnected && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
        this.reconnectAttempt = 0;
        this.openSocket();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (
        !document.hidden &&
        this.desiredConnected &&
        (!this.ws || this.ws.readyState !== WebSocket.OPEN)
      ) {
        this.reconnectAttempt = 0;
        this.openSocket();
      }
    });
  }

  private clearTimers() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect() {
    if (!this.desiredConnected || this.reconnectTimer !== null || typeof window === 'undefined') {
      return;
    }
    const delay = Math.min(8000, 1500 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.desiredConnected) {
        this.openSocket();
      }
    }, delay);
  }

  private openSocket() {
    if (typeof window === 'undefined') return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempt = 0;
      this.snap.connected = true;
      this.emit();

      try {
        ws.send(JSON.stringify({ t: 'global_chat_join' }));
      } catch {
        // ignore
      }

      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(JSON.stringify({ t: 'ping' }));
          } catch {
            // ignore
          }
        }
      }, 20000);
    };

    ws.onmessage = (evt) => {
      if (this.ws !== ws) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const t = String(msg.t ?? '');
      if (t === 'global_chat_history') {
        const incoming = Array.isArray(msg.messages)
          ? (msg.messages as GlobalChatMessage[])
          : [];
        const byId = new Map<string, GlobalChatMessage>();
        for (const m of this.snap.messages) {
          if (m && m.id) byId.set(m.id, m);
        }
        for (const m of incoming) {
          if (m && m.id) byId.set(m.id, m);
        }
        const merged = Array.from(byId.values())
          .sort((a, b) => a.ts - b.ts)
          .slice(-MAX_MESSAGES);
        this.snap.messages = merged;
        if (typeof msg.onlineCount === 'number' && msg.onlineCount >= 1) {
          this.snap.onlineCount = msg.onlineCount;
        }
        this.emit();
        return;
      }

      if (t === 'global_chat_msg') {
        const item = msg.message as GlobalChatMessage | undefined;
        if (!item || !item.id) return;
        const alreadyExists = this.snap.messages.some((m) => m.id === item.id);
        if (!alreadyExists) {
          this.snap.messages = [...this.snap.messages, item].slice(-MAX_MESSAGES);
          if (!this.isOpen) {
            this.snap.unreadCount = Math.min(99, this.snap.unreadCount + 1);
          }
        }
        if (typeof msg.onlineCount === 'number' && msg.onlineCount >= 1) {
          this.snap.onlineCount = msg.onlineCount;
        }
        this.emit();
        return;
      }

      if (t === 'global_chat_online') {
        if (typeof msg.onlineCount === 'number' && msg.onlineCount >= 1) {
          this.snap.onlineCount = msg.onlineCount;
          this.emit();
        }
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
      }
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (this.snap.connected) {
        this.snap.connected = false;
        this.emit();
      }
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    };
  }
}

export const globalChatClient = new GlobalChatClient();
