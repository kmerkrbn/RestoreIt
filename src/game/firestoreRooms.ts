import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { LeaderboardEntry, MapId, RemotePlayer, ToolId, WeatherId } from './types';

export interface OnlineRoomInfo {
  roomId: string;
  name: string;
  mapId: MapId;
  weather: WeatherId;
  hostUid: string;
  hostName: string;
  isPublic: boolean;
  playerCount: number;
  progressPct: number;
  status: 'open' | 'completed';
}

export interface RoomEventPayload {
  id: string;
  actorUid: string;
  kind: 'debris' | 'lost' | 'clean_patch' | 'weather';
  targetId: string;
  wx?: number;
  wz?: number;
  val?: number;
}

export interface RoomSessionCallbacks {
  onRoomMeta: (room: OnlineRoomInfo) => void;
  onPlayersChange: (players: RemotePlayer[]) => void;
  onEvent: (evt: RoomEventPayload) => void;
  onError: (message: string) => void;
}

const VALID_MAPS = new Set<MapId>(['backyard', 'hotel', 'olympic', 'car', 'camper', 'house_facade']);

function cleanRoomCode(raw: string): string {
  const code = raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  return code.length >= 2 ? code : `ODA-${Math.floor(100 + Math.random() * 899)}`;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'RST-';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export async function listPublicRooms(): Promise<OnlineRoomInfo[]> {
  if (!auth.currentUser) return [];
  const path = 'rooms';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          roomId: String(data.roomId || d.id),
          name: String(data.name || d.id),
          mapId: VALID_MAPS.has(data.mapId) ? (data.mapId as MapId) : 'backyard',
          weather: (data.weather as WeatherId) || 'sunny',
          hostUid: String(data.hostUid || ''),
          hostName: String(data.hostName || 'Oyuncu'),
          isPublic: Boolean(data.isPublic),
          playerCount: Number(data.playerCount ?? 1),
          progressPct: Number(data.progressPct ?? 0),
          status: data.status === 'completed' ? 'completed' : 'open',
        } as OnlineRoomInfo;
      })
      .filter((r) => r.status === 'open');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createOnlineRoom(params: {
  roomId?: string;
  name: string;
  mapId: MapId;
  weather: WeatherId;
  isPublic: boolean;
  hostName: string;
}): Promise<OnlineRoomInfo> {
  const user = auth.currentUser;
  if (!user) throw new Error('Oda oluşturmak için Google ile giriş yapmalısınız.');
  const roomId = cleanRoomCode(params.roomId || generateRoomCode());
  const safeName = params.name.trim().slice(0, 48) || `${params.hostName.slice(0, 18)} Odası`;
  const path = `rooms/${roomId}`;
  try {
    const ref = doc(db, 'rooms', roomId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const data = existing.data();
      return {
        roomId,
        name: String(data.name || safeName),
        mapId: VALID_MAPS.has(data.mapId) ? (data.mapId as MapId) : 'backyard',
        weather: (data.weather as WeatherId) || 'sunny',
        hostUid: String(data.hostUid || user.uid),
        hostName: String(data.hostName || params.hostName),
        isPublic: Boolean(data.isPublic),
        playerCount: Number(data.playerCount ?? 1),
        progressPct: Number(data.progressPct ?? 0),
        status: data.status === 'completed' ? 'completed' : 'open',
      };
    }
    await setDoc(ref, {
      roomId,
      name: safeName,
      mapId: params.mapId,
      weather: params.weather,
      hostUid: user.uid,
      hostName: params.hostName.slice(0, 36) || 'Oyuncu',
      isPublic: params.isPublic,
      playerCount: 1,
      progressPct: 0,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      roomId,
      name: safeName,
      mapId: params.mapId,
      weather: params.weather,
      hostUid: user.uid,
      hostName: params.hostName.slice(0, 36) || 'Oyuncu',
      isPublic: params.isPublic,
      playerCount: 1,
      progressPct: 0,
      status: 'open',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function getOnlineRoom(rawCode: string): Promise<OnlineRoomInfo | null> {
  if (!auth.currentUser) throw new Error('Odaya katılmak için Google ile giriş yapmalısınız.');
  const roomId = cleanRoomCode(rawCode);
  const path = `rooms/${roomId}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', roomId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      roomId,
      name: String(data.name || roomId),
      mapId: VALID_MAPS.has(data.mapId) ? (data.mapId as MapId) : 'backyard',
      weather: (data.weather as WeatherId) || 'sunny',
      hostUid: String(data.hostUid || ''),
      hostName: String(data.hostName || 'Oyuncu'),
      isPublic: Boolean(data.isPublic),
      playerCount: Number(data.playerCount ?? 1),
      progressPct: Number(data.progressPct ?? 0),
      status: data.status === 'completed' ? 'completed' : 'open',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchFirestoreLeaderboard(): Promise<LeaderboardEntry[]> {
  if (!auth.currentUser) return [];
  const path = 'leaderboard';
  try {
    const q = query(collection(db, path), where('score', '>=', 0), orderBy('score', 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        playerName: String(data.playerName || 'Oyuncu'),
        companyName: String(data.companyName || 'Restore It'),
        score: Number(data.score ?? 0),
        completedContracts: Number(data.completedContracts ?? 0),
        prestige: Number(data.prestige ?? 0),
        updatedAt: Date.now(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function publishFirestoreLeaderboard(entry: {
  playerName: string;
  companyName: string;
  score: number;
  completedContracts: number;
  prestige: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `leaderboard/${user.uid}`;
  try {
    await setDoc(doc(db, 'leaderboard', user.uid), {
      uid: user.uid,
      playerName: entry.playerName.trim().slice(0, 36) || 'Oyuncu',
      companyName: entry.companyName.trim().slice(0, 42) || 'Restore It',
      score: Math.max(0, Math.min(50000000, Math.round(entry.score))),
      completedContracts: Math.max(0, Math.min(50000, Math.round(entry.completedContracts))),
      prestige: Math.max(0, Math.min(1000, Math.round(entry.prestige))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export class FirestoreRoomClient {
  private roomId: string | null = null;
  private unsubs: Unsubscribe[] = [];
  private seenEvents = new Set<string>();
  private lastMoveSent = 0;
  private lastProgressSent = 0;
  private cleanFlushTimer: number | null = null;
  private pendingFloorCells = new Map<number, { idx: number; val: number; foam?: number }>();
  private pendingWallCells = new Map<number, { idx: number; val: number; foam?: number }>();
  private cb: RoomSessionCallbacks;

  constructor(cb: RoomSessionCallbacks) {
    this.cb = cb;
  }

  public get activeRoomId(): string | null {
    return this.roomId;
  }

  public async join(roomIdRaw: string, playerName: string, colorHex: string): Promise<void> {
    const user = auth.currentUser;
    if (!user) throw new Error('Giriş yapılmadı');
    this.leave();
    const roomId = cleanRoomCode(roomIdRaw);
    this.roomId = roomId;
    this.seenEvents.clear();

    const safeColor = /^#[0-9a-fA-F]{6}$/.test(colorHex) ? colorHex : '#0ea5e9';
    const playerRef = doc(db, 'rooms', roomId, 'players', user.uid);
    try {
      await setDoc(playerRef, {
        uid: user.uid,
        name: playerName.trim().slice(0, 36) || 'Oyuncu',
        color: safeColor,
        x: 0,
        y: 0,
        z: 10,
        yaw: 0,
        tool: 'skimmer',
        cleanedCount: 0,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      this.roomId = null;
      handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}/players/${user.uid}`);
    }

    const roomRef = doc(db, 'rooms', roomId);
    this.unsubs.push(
      onSnapshot(
        roomRef,
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          this.cb.onRoomMeta({
            roomId,
            name: String(d.name || roomId),
            mapId: VALID_MAPS.has(d.mapId) ? (d.mapId as MapId) : 'backyard',
            weather: (d.weather as WeatherId) || 'sunny',
            hostUid: String(d.hostUid || ''),
            hostName: String(d.hostName || 'Oyuncu'),
            isPublic: Boolean(d.isPublic),
            playerCount: Number(d.playerCount ?? 1),
            progressPct: Number(d.progressPct ?? 0),
            status: d.status === 'completed' ? 'completed' : 'open',
          });
        },
        (err) => {
          this.cb.onError(err.message);
        },
      ),
    );

    const playersQ = query(collection(db, 'rooms', roomId, 'players'), limit(24));
    this.unsubs.push(
      onSnapshot(
        playersQ,
        (snap) => {
          const others: RemotePlayer[] = [];
          for (const d of snap.docs) {
            if (d.id === user.uid) continue;
            const pd = d.data();
            others.push({
              id: d.id,
              name: String(pd.name || 'Oyuncu'),
              color: String(pd.color || '#38bdf8'),
              x: Number(pd.x ?? 0),
              y: Number(pd.y ?? 0),
              z: Number(pd.z ?? 0),
              yaw: Number(pd.yaw ?? 0),
              tool: (pd.tool as ToolId) || 'skimmer',
              active: false,
              aimX: Number(pd.x ?? 0),
              aimY: Number(pd.y ?? 0),
              aimZ: Number(pd.z ?? 0),
              cleanedCount: Number(pd.cleanedCount ?? 0),
            });
          }
          this.cb.onPlayersChange(others);
        },
        (err) => {
          this.cb.onError(err.message);
        },
      ),
    );

    const eventsQ = query(
      collection(db, 'rooms', roomId, 'events'),
      orderBy('createdAt', 'desc'),
      limit(2000),
    );
    let loadingExistingEvents = true;
    this.unsubs.push(
      onSnapshot(
        eventsQ,
        (snap) => {
          const changes = snap.docChanges().filter((change) => change.type === 'added').reverse();
          for (const change of changes) {
            const id = change.doc.id;
            if (this.seenEvents.has(id)) continue;
            this.seenEvents.add(id);
            const ev = change.doc.data();
            if (ev.actorUid === user.uid && !loadingExistingEvents) continue;
            this.cb.onEvent({
              id,
              actorUid: String(ev.actorUid || ''),
              kind: ev.kind as RoomEventPayload['kind'],
              targetId: String(ev.targetId || ''),
              wx: typeof ev.wx === 'number' ? ev.wx : undefined,
              wz: typeof ev.wz === 'number' ? ev.wz : undefined,
              val: typeof ev.val === 'number' ? ev.val : undefined,
            });
          }
          loadingExistingEvents = false;
        },
        (err) => {
          this.cb.onError(err.message);
        },
      ),
    );
  }

  public sendMove(pos: {
    name: string;
    color: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    tool: ToolId;
    cleanedCount: number;
  }) {
    const user = auth.currentUser;
    if (!user || !this.roomId) return;
    const now = performance.now();
    // Quota-efficient throttle: max 1 presence write per 1.2s
    if (now - this.lastMoveSent < 1200) return;
    this.lastMoveSent = now;
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(pos.color) ? pos.color : '#0ea5e9';
    void setDoc(
      doc(db, 'rooms', this.roomId, 'players', user.uid),
      {
        uid: user.uid,
        name: pos.name.slice(0, 36) || 'Oyuncu',
        color: safeColor,
        x: Math.max(-99, Math.min(99, Math.round(pos.x * 10) / 10)),
        y: Math.max(-19, Math.min(29, Math.round(pos.y * 10) / 10)),
        z: Math.max(-99, Math.min(99, Math.round(pos.z * 10) / 10)),
        yaw: Math.max(-99, Math.min(99, Math.round(pos.yaw * 100) / 100)),
        tool: pos.tool,
        cleanedCount: Math.max(0, Math.min(100000, Math.round(pos.cleanedCount))),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => {
      // Non-fatal transient write failure
    });
  }

  public emitEvent(evt: {
    kind: 'debris' | 'lost' | 'clean_patch' | 'weather';
    targetId: string;
    wx?: number;
    wz?: number;
    val?: number;
  }) {
    const user = auth.currentUser;
    if (!user || !this.roomId) return;
    const payload: Record<string, unknown> = {
      actorUid: user.uid,
      kind: evt.kind,
      targetId: evt.targetId.slice(0, 64),
      createdAt: serverTimestamp(),
    };
    if (typeof evt.wx === 'number') payload.wx = Math.max(-99, Math.min(99, Math.round(evt.wx * 10) / 10));
    if (typeof evt.wz === 'number') payload.wz = Math.max(-99, Math.min(99, Math.round(evt.wz * 10) / 10));
    if (typeof evt.val === 'number') payload.val = Math.max(-1, Math.min(100, Math.round(evt.val * 100) / 100));
    void addDoc(collection(db, 'rooms', this.roomId, 'events'), payload).catch(() => {
      // Non-fatal
    });
  }

  public emitCleanCells(targetId: 'floor' | 'wall', cells: Array<{ idx: number; val: number; foam?: number }>) {
    if (!this.roomId || !auth.currentUser) return;
    const pending = targetId === 'floor' ? this.pendingFloorCells : this.pendingWallCells;
    for (const cell of cells) {
      if (!Number.isInteger(cell.idx) || !Number.isFinite(cell.val)) continue;
      pending.set(cell.idx, {
        idx: cell.idx,
        val: Math.max(0, Math.min(1, cell.val)),
        ...(typeof cell.foam === 'number' ? { foam: Math.max(0, Math.min(1, cell.foam)) } : {}),
      });
    }
    if (this.cleanFlushTimer !== null) return;
    this.cleanFlushTimer = window.setTimeout(() => this.flushCleanCells(), 350);
  }

  private flushCleanCells() {
    this.cleanFlushTimer = null;
    const roomId = this.roomId;
    const user = auth.currentUser;
    if (!roomId || !user) {
      this.pendingFloorCells.clear();
      this.pendingWallCells.clear();
      return;
    }
    for (const [targetId, pending] of [
      ['floor', this.pendingFloorCells],
      ['wall', this.pendingWallCells],
    ] as const) {
      const cells = Array.from(pending.values());
      pending.clear();
      const prefix = targetId === 'floor' ? 'f' : 'w';
      for (let start = 0; start < cells.length; start += 5) {
        const packed = cells.slice(start, start + 5).map((cell) => {
          const val = Math.round(cell.val * 100).toString(36);
          const foam = typeof cell.foam === 'number' ? `~${Math.round(cell.foam * 100).toString(36)}` : '';
          return `${cell.idx.toString(36)}=${val}${foam}`;
        });
        this.emitEvent({ kind: 'clean_patch', targetId: `${prefix}:${packed.join(',')}` });
      }
    }
  }

  public syncRoomProgress(progressPct: number, playerCount: number, weather: WeatherId) {
    if (!auth.currentUser || !this.roomId) return;
    const now = performance.now();
    if (now - this.lastProgressSent < 2500) return;
    this.lastProgressSent = now;
    void updateDoc(doc(db, 'rooms', this.roomId), {
      progressPct: Math.max(0, Math.min(100, Math.round(progressPct))),
      playerCount: Math.max(1, Math.min(32, Math.round(playerCount))),
      weather,
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // Non-fatal if completed or read-only
    });
  }

  public leave() {
    const user = auth.currentUser;
    if (this.roomId && user) {
      void deleteDoc(doc(db, 'rooms', this.roomId, 'players', user.uid)).catch(() => {});
    }
    for (const u of this.unsubs) u();
    this.unsubs = [];
    if (this.cleanFlushTimer !== null) {
      window.clearTimeout(this.cleanFlushTimer);
      this.cleanFlushTimer = null;
    }
    this.pendingFloorCells.clear();
    this.pendingWallCells.clear();
    this.roomId = null;
    this.seenEvents.clear();
  }
}
