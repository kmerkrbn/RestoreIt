import type {
  LeaderboardEntry,
  MapId,
  RemotePlayer,
  RestorationState,
  RoomPoolSnapshot,
  ToolId,
  WaterState,
  WeatherId,
} from './types';

export interface NetworkCallbacks {
  onStatus: (connected: boolean, selfId: string | null) => void;
  onRoomState: (room: RoomPoolSnapshot) => void;
  onRoomReset: (room: RoomPoolSnapshot) => void;
  onPlayerJoined: (player: RemotePlayer) => void;
  onPlayerMoved: (player: RemotePlayer) => void;
  onPlayerLeft: (id: string) => void;
  onFloorClean: (cells: Array<{ idx: number; val: number; foam?: number }>) => void;
  onWallClean: (cells: Array<{ idx: number; val: number }>) => void;
  onDebrisCollected: (id: string) => void;
  onLostCollected: (id: string) => void;
  onWaterSync: (water: WaterState) => void;
  onRestorationSync: (restoration: RestorationState) => void;
  onWeatherSync: (weather: WeatherId) => void;
  onRobotSync: (active: boolean) => void;
  onError: (msg: string) => void;
}

export class PoolNetworkClient {
  private ws: WebSocket | null = null;
  private cb: NetworkCallbacks;
  private lastJoin: { roomId: string; mapId: MapId; name: string } | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;
  private hasEverConnected = false;
  private failedAttempts = 0;
  public selfId: string | null = null;
  public connected = false;

  constructor(cb: NetworkCallbacks) {
    this.cb = cb;
  }

  public joinRoom(roomId: string, mapId: MapId, name: string) {
    this.lastJoin = { roomId, mapId, name };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'room:join', roomId, mapId, name }));
      return;
    }
    this.connect();
  }

  private connect() {
    if (this.disposed) return;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.hasEverConnected = true;
      this.failedAttempts = 0;
      if (this.lastJoin) {
        ws.send(JSON.stringify({ type: 'room:join', ...this.lastJoin }));
      }
      this.cb.onStatus(true, this.selfId);
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const type = String(msg.type || '');
      switch (type) {
        case 'room:state':
          this.selfId = String(msg.selfId || '');
          this.cb.onStatus(true, this.selfId);
          this.cb.onRoomState(msg.room as RoomPoolSnapshot);
          break;
        case 'room:reset':
          this.cb.onRoomReset(msg.room as RoomPoolSnapshot);
          break;
        case 'room:error':
          this.cb.onError(String(msg.message || 'Oda hatası'));
          break;
        case 'player:joined':
          this.cb.onPlayerJoined(msg.player as RemotePlayer);
          break;
        case 'player:moved':
          this.cb.onPlayerMoved(msg.player as RemotePlayer);
          break;
        case 'player:left':
          this.cb.onPlayerLeft(String(msg.id || ''));
          break;
        case 'clean:floor':
          this.cb.onFloorClean(msg.cells as Array<{ idx: number; val: number; foam?: number }>);
          break;
        case 'clean:wall':
          this.cb.onWallClean(msg.cells as Array<{ idx: number; val: number }>);
          break;
        case 'debris:collected':
          this.cb.onDebrisCollected(String(msg.id || ''));
          break;
        case 'lost:collected':
          this.cb.onLostCollected(String(msg.id || ''));
          break;
        case 'water:sync':
          this.cb.onWaterSync(msg.water as WaterState);
          break;
        case 'restoration:sync':
          this.cb.onRestorationSync(msg.restoration as RestorationState);
          break;
        case 'weather:sync':
          this.cb.onWeatherSync(msg.weather as WeatherId);
          break;
        case 'robot:sync':
          this.cb.onRobotSync(Boolean(msg.active));
          break;
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.cb.onStatus(false, this.selfId);
      // On static deployments (e.g. Vercel) without a /ws backend, avoid infinite reconnect error loops.
      if (!this.hasEverConnected) {
        this.failedAttempts += 1;
        if (this.failedAttempts >= 1) {
          return;
        }
      }
      if (!this.disposed && this.lastJoin) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 3500);
      }
    };

    ws.onerror = () => {
      // Quietly fall back to offline solo mode on static hosts
    };
  }

  public send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public sendMove(data: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    tool: ToolId;
    active: boolean;
    aimX: number;
    aimY: number;
    aimZ: number;
  }) {
    this.send({ type: 'player:move', ...data });
  }

  public leaveRoom() {
    this.lastJoin = null;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.selfId = null;
    this.cb.onStatus(false, null);
  }

  public dispose() {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const res = await fetch('/api/leaderboard');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

export async function submitLeaderboard(entry: {
  playerName: string;
  companyName: string;
  score: number;
  completedContracts: number;
  prestige: number;
}): Promise<void> {
  try {
    await fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
  } catch {
    // Non-fatal offline fallback
  }
}

export async function fetchActiveRooms(): Promise<Array<{ roomId: string; mapId: MapId; players: number; weather: WeatherId }>> {
  try {
    const res = await fetch('/api/rooms');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}
