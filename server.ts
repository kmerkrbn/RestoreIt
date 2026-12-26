import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  applyBalancerChemical,
  createInitialPoolSnapshot,
  sanitizeRoomCode,
  stepWaterSimulation,
} from './src/game/rules';
import { PLAYER_COLORS } from './src/game/catalog';
import type {
  LeaderboardEntry,
  MapId,
  RemotePlayer,
  RoomPoolSnapshot,
  ToolId,
  WeatherId,
} from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

interface RoomRecord {
  pool: RoomPoolSnapshot;
  clients: Map<string, { ws: WebSocket; player: RemotePlayer }>;
  lastTick: number;
  seedCounter: number;
}

const rooms = new Map<string, RoomRecord>();
const leaderboard: LeaderboardEntry[] = [];

function getOrCreateRoom(rawRoomId: string, mapId: MapId = 'backyard'): RoomRecord {
  const roomId = sanitizeRoomCode(rawRoomId);
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      pool: createInitialPoolSnapshot(roomId, mapId, Date.now()),
      clients: new Map(),
      lastTick: Date.now(),
      seedCounter: 1,
    };
    rooms.set(roomId, room);
  }
  return room;
}

function broadcast(room: RoomRecord, msg: unknown, excludeId?: string) {
  const payload = JSON.stringify(msg);
  for (const [cid, entry] of room.clients.entries()) {
    if (excludeId && cid === excludeId) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(payload);
    }
  }
}

function serializeRoomPlayers(room: RoomRecord): RemotePlayer[] {
  return Array.from(room.clients.values()).map((c) => c.player);
}

// Authoritative water simulation tick (every 250ms) for rooms with active clients
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms.entries()) {
    if (room.clients.size === 0) {
      // Prune idle rooms after 15 minutes
      if (now - room.lastTick > 15 * 60 * 1000) {
        rooms.delete(roomId);
      }
      continue;
    }
    const dt = Math.min(0.5, (now - room.lastTick) / 1000);
    room.lastTick = now;

    if (room.pool.water.draining || room.pool.water.filling) {
      let floorSum = 0;
      for (const v of room.pool.floorDirt) floorSum += v;
      const surfacePct = Math.round((1 - floorSum / Math.max(1, room.pool.floorDirt.length)) * 100);
      const cleared = room.pool.debris.filter((d) => d.collected).length;
      const debrisPct = Math.round((cleared / Math.max(1, room.pool.debris.length)) * 100);
      room.pool.water = stepWaterSimulation(room.pool.water, surfacePct, debrisPct, dt);
      broadcast(room, { type: 'water:sync', water: room.pool.water });
    }
  }
}, 250);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.clients.size > 0)
      .map((r) => ({
        roomId: r.pool.roomId,
        mapId: r.pool.mapId,
        players: r.clients.size,
        weather: r.pool.weather,
      }))
      .slice(0, 20);
    res.json({ rooms: list });
  });

  app.get('/api/leaderboard', (_req, res) => {
    const sorted = [...leaderboard]
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
    res.json({ entries: sorted });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body ?? {};
    const playerName = String(body.playerName || 'Kaptan').trim().slice(0, 24);
    const companyName = String(body.companyName || 'AquaRestorasyon').trim().slice(0, 32);
    const score = Number(body.score || 0);
    const completedContracts = Number(body.completedContracts || 0);
    const prestige = Number(body.prestige || 0);
    if (!Number.isFinite(score) || score < 0) {
      res.status(400).json({ error: 'Geçersiz skor' });
      return;
    }
    const existing = leaderboard.find(
      (e) => e.playerName === playerName && e.companyName === companyName,
    );
    if (existing) {
      existing.score = Math.max(existing.score, Math.round(score));
      existing.completedContracts = Math.max(existing.completedContracts, Math.round(completedContracts));
      existing.prestige = Math.max(existing.prestige, Math.round(prestige));
      existing.updatedAt = Date.now();
    } else {
      leaderboard.push({
        playerName,
        companyName,
        score: Math.round(score),
        completedContracts: Math.round(completedContracts),
        prestige: Math.round(prestige),
        updatedAt: Date.now(),
      });
    }
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  let nextClientSeq = 1;

  wss.on('connection', (ws) => {
    const clientId = `p_${nextClientSeq++}_${Math.random().toString(36).slice(2, 6)}`;
    let currentRoom: RoomRecord | null = null;

    const send = (payload: unknown) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const leaveCurrentRoom = () => {
      if (!currentRoom) return;
      currentRoom.clients.delete(clientId);
      broadcast(currentRoom, { type: 'player:left', id: clientId });
      currentRoom = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'room:join') {
        leaveCurrentRoom();
        const roomId = sanitizeRoomCode(String(msg.roomId || 'HAVUZ-101'));
        const mapRaw = String(msg.mapId || 'backyard');
        const mapId: MapId = mapRaw === 'hotel' || mapRaw === 'olympic' ? mapRaw : 'backyard';
        const name = String(msg.name || 'Oyuncu').trim().slice(0, 20) || 'Oyuncu';

        const room = getOrCreateRoom(roomId, mapId);
        if (room.clients.size >= 4) {
          send({ type: 'room:error', message: 'Bu oda dolu (maksimum 4 oyuncu).' });
          return;
        }
        currentRoom = room;
        const color = PLAYER_COLORS[room.clients.size % PLAYER_COLORS.length];
        const player: RemotePlayer = {
          id: clientId,
          name,
          color,
          x: -3 + room.clients.size * 1.4,
          y: 0,
          z: room.pool.mapId === 'olympic' ? 14.5 : room.pool.mapId === 'hotel' ? 11.5 : 8.5,
          yaw: Math.PI,
          tool: 'skimmer',
          active: false,
          aimX: 0,
          aimY: 0,
          aimZ: 0,
          cleanedCount: 0,
        };
        room.clients.set(clientId, { ws, player });
        room.pool.players = serializeRoomPlayers(room);
        send({
          type: 'room:state',
          selfId: clientId,
          room: room.pool,
        });
        broadcast(room, { type: 'player:joined', player }, clientId);
        return;
      }

      if (!currentRoom) return;
      const room = currentRoom;
      const entry = room.clients.get(clientId);
      if (!entry) return;

      if (type === 'player:move') {
        entry.player.x = Number(msg.x ?? entry.player.x);
        entry.player.y = Number(msg.y ?? entry.player.y);
        entry.player.z = Number(msg.z ?? entry.player.z);
        entry.player.yaw = Number(msg.yaw ?? entry.player.yaw);
        entry.player.tool = (String(msg.tool || entry.player.tool) as ToolId);
        entry.player.active = Boolean(msg.active);
        entry.player.aimX = Number(msg.aimX ?? 0);
        entry.player.aimY = Number(msg.aimY ?? 0);
        entry.player.aimZ = Number(msg.aimZ ?? 0);
        broadcast(room, { type: 'player:moved', player: entry.player }, clientId);
        return;
      }

      if (type === 'clean:floor' && Array.isArray(msg.cells)) {
        const applied: Array<{ idx: number; val: number; foam?: number }> = [];
        for (const c of msg.cells as Array<{ idx: number; val: number; foam?: number }>) {
          const idx = Number(c.idx);
          if (!Number.isInteger(idx) || idx < 0 || idx >= room.pool.floorDirt.length) continue;
          const val = Math.max(0, Math.min(1, Number(c.val)));
          if (val < room.pool.floorDirt[idx]) {
            room.pool.floorDirt[idx] = val;
          }
          if (typeof c.foam === 'number') {
            room.pool.floorFoam[idx] = Math.max(0, Math.min(1, c.foam));
          }
          applied.push({ idx, val: room.pool.floorDirt[idx], foam: room.pool.floorFoam[idx] });
        }
        if (applied.length > 0) {
          entry.player.cleanedCount += applied.length;
          broadcast(room, { type: 'clean:floor', by: clientId, cells: applied }, clientId);
        }
        return;
      }

      if (type === 'clean:wall' && Array.isArray(msg.cells)) {
        const applied: Array<{ idx: number; val: number }> = [];
        for (const c of msg.cells as Array<{ idx: number; val: number }>) {
          const idx = Number(c.idx);
          if (!Number.isInteger(idx) || idx < 0 || idx >= room.pool.wallDirt.length) continue;
          const val = Math.max(0, Math.min(1, Number(c.val)));
          if (val < room.pool.wallDirt[idx]) {
            room.pool.wallDirt[idx] = val;
          }
          applied.push({ idx, val: room.pool.wallDirt[idx] });
        }
        if (applied.length > 0) {
          entry.player.cleanedCount += applied.length;
          broadcast(room, { type: 'clean:wall', by: clientId, cells: applied }, clientId);
        }
        return;
      }

      if (type === 'debris:collect') {
        const id = String(msg.id || '');
        const item = room.pool.debris.find((d) => d.id === id);
        if (item && !item.collected) {
          item.collected = true;
          broadcast(room, { type: 'debris:collected', id, by: clientId });
        }
        return;
      }

      if (type === 'lost:collect') {
        const id = String(msg.id || '');
        const item = room.pool.lostItems.find((l) => l.id === id);
        if (item && !item.found) {
          item.found = true;
          broadcast(room, { type: 'lost:collected', id, by: clientId });
        }
        return;
      }

      if (type === 'water:action') {
        const action = String(msg.action || '');
        const w = room.pool.water;
        if (action === 'drain') {
          w.draining = true;
          w.filling = false;
        } else if (action === 'fill') {
          w.filling = true;
          w.draining = false;
        } else if (action === 'stop') {
          w.draining = false;
          w.filling = false;
        } else if (action === 'balance') {
          room.pool.water = applyBalancerChemical(w);
        } else if (action === 'clean_filter') {
          w.filterHealth = 100;
          w.turbidity = Math.max(0.03, w.turbidity - 0.14);
        } else if (action === 'repair_pump') {
          w.pumpHealth = 100;
        }
        broadcast(room, { type: 'water:sync', water: room.pool.water });
        return;
      }

      if (type === 'restoration:set' && msg.patch && typeof msg.patch === 'object') {
        room.pool.restoration = {
          ...room.pool.restoration,
          ...(msg.patch as Record<string, unknown>),
        };
        broadcast(room, { type: 'restoration:sync', restoration: room.pool.restoration });
        return;
      }

      if (type === 'weather:set') {
        const w = String(msg.weather || 'sunny');
        if (w === 'sunny' || w === 'cloudy' || w === 'rainy') {
          room.pool.weather = w as WeatherId;
          broadcast(room, { type: 'weather:sync', weather: room.pool.weather });
        }
        return;
      }

      if (type === 'robot:toggle') {
        room.pool.robotActive = Boolean(msg.active);
        broadcast(room, { type: 'robot:sync', active: room.pool.robotActive });
        return;
      }

      if (type === 'map:reset') {
        const mapRaw = String(msg.mapId || room.pool.mapId);
        const mapId: MapId = mapRaw === 'hotel' || mapRaw === 'olympic' ? mapRaw : 'backyard';
        room.seedCounter += 1;
        room.pool = createInitialPoolSnapshot(
          room.pool.roomId,
          mapId,
          Date.now() + room.seedCounter * 97,
        );
        room.pool.players = serializeRoomPlayers(room);
        broadcast(room, { type: 'room:reset', room: room.pool });
        return;
      }
    });

    ws.on('close', leaveCurrentRoom);
    ws.on('error', leaveCurrentRoom);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
    console.log(`RESTORE IT! server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
