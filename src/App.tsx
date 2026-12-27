import { useCallback, useEffect, useRef, useState } from 'react';
import { GarageModal, type AuthUserLite } from './components/GarageModal';
import { HudOverlay } from './components/HudOverlay';
import { MobileControls } from './components/MobileControls';
import { PauseModal, VictoryModal } from './components/StatusModals';
import { QuickStartCard } from './components/QuickStartCard';
import { TitleScreen } from './components/TitleScreen';
import { ProceduralAudio } from './game/audio';
import { ACHIEVEMENTS, CHEMICALS, MAP_ORDER, MAPS, MAX_TOOL_LEVEL, PRESTIGE_LEVEL_REQ, TOOLS } from './game/catalog';
import { isFirebaseConfigured, signInWithGoogle, signInWithGoogleRedirect, signOutUser, subscribeAuth } from './game/firebase';
import {
  createOnlineRoom,
  FirestoreRoomClient,
  getOnlineRoom,
  publishFirestoreLeaderboard,
  type OnlineRoomInfo,
} from './game/firestoreRooms';
import { PoolNetworkClient, submitLeaderboard } from './game/network';
import {
  calculateLevelFromXp,
  createInitialPoolSnapshot,
  getAchievementProgress,
  getRepairCost,
  getUpgradeCost,
  sanitizeRoomCode,
  seedFromRoomCode,
} from './game/rules';
import { RestoreItSceneEngine } from './game/sceneEngine';
import { loadPlayerSave, persistPlayerSave } from './game/storage';
import type {
  AlbumEntry,
  ChemicalId,
  CompanyLogoId,
  CompletionSummary,
  GamePhase,
  HudSnapshot,
  MapId,
  ModalTab,
  PlayerAppearance,
  PlayerSave,
  RestorationState,
  RewardPopupEvent,
  StoryContractDef,
  ToolId,
  WeatherId,
} from './game/types';
import type { WorkshopProjectId } from './game/workshop';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RestoreItSceneEngine | null>(null);
  const startSoloRef = useRef<(mapId: MapId) => void>(() => undefined);
  const networkRef = useRef<PoolNetworkClient | null>(null);
  const firestoreRef = useRef<FirestoreRoomClient | null>(null);
  const prevRemoteIdsRef = useRef<Set<string>>(new Set());
  const beforeSnapRef = useRef<string>('');
  const activeStoryRef = useRef<StoryContractDef | null>(null);
  const audioRef = useRef<ProceduralAudio>(new ProceduralAudio());

  const [save, setSave] = useState<PlayerSave>(() => loadPlayerSave());
  const saveRef = useRef<PlayerSave>(save);
  saveRef.current = save;

  const [authUser, setAuthUser] = useState<AuthUserLite | null>(null);
  const authUserRef = useRef<AuthUserLite | null>(null);
  authUserRef.current = authUser;

  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomInfo | null>(null);

  const [phase, setPhase] = useState<GamePhase>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'playing' : 'title';
  });
  const [titleMapId, setTitleMapId] = useState<MapId>('backyard');
  const titleMapRef = useRef<MapId>(titleMapId);
  titleMapRef.current = titleMapId;
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  const [modalTab, setModalTab] = useState<ModalTab | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [summary, setSummary] = useState<CompletionSummary | null>(null);
  const [showcaseMode, setShowcaseMode] = useState<'before' | 'after'>('after');
  const [roomId, setRoomId] = useState<string | null>(null);
  const [showHud, setShowHud] = useState(true);
  const [showDock, setShowDock] = useState(true);
  const [showChecklist, setShowChecklist] = useState(false);
  const [pumpPanelOpen, setPumpPanelOpen] = useState(false);
  const [recyclePanelOpen, setRecyclePanelOpen] = useState(false);
  const [showQuickStart, setShowQuickStart] = useState(false);
  const [rewardPopups, setRewardPopups] = useState<RewardPopupEvent[]>([]);
  const popupIdRef = useRef(1);

  useEffect(() => {
    if (phase !== 'playing') return;
    try {
      setShowQuickStart(window.localStorage.getItem('restoreit_quick_start_seen') !== '1');
    } catch {
      setShowQuickStart(false);
    }
  }, [phase]);

  const dismissQuickStart = useCallback(() => {
    setShowQuickStart(false);
    try {
      window.localStorage.setItem('restoreit_quick_start_seen', '1');
    } catch {
      // Keep the guide dismissible when browser storage is unavailable.
    }
  }, []);

  const pushPopup = useCallback((text: string, tone: RewardPopupEvent['tone'] = 'coin') => {
    const id = popupIdRef.current++;
    setRewardPopups((prev) => [...prev.slice(-4), { id, text, tone }]);
    window.setTimeout(() => {
      setRewardPopups((prev) => prev.filter((p) => p.id !== id));
    }, 1550);
  }, []);

  const commitSave = useCallback((updater: (prev: PlayerSave) => PlayerSave) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      persistPlayerSave(next);
      return next;
    });
  }, []);

  const handleWorkshopComplete = useCallback((projectId: WorkshopProjectId, score: number) => {
    const alreadyCompleted = (saveRef.current.workshopCompletedProjects ?? []).includes(projectId);
    const rewardCoins = alreadyCompleted ? 0 : Math.round(160 + score * 1.8);
    const rewardXp = alreadyCompleted ? 0 : 140 + Math.round(score * 1.2);
    commitSave((prev) => {
      const completed = prev.workshopCompletedProjects ?? [];
      const isNewProject = !completed.includes(projectId);
      const nextXp = prev.xp + (isNewProject ? rewardXp : 0);
      return {
        ...prev,
        workshopCompletedProjects: isNewProject ? [...completed, projectId] : completed,
        workshopBestScore: Math.max(prev.workshopBestScore ?? 0, score),
        coins: prev.coins + (isNewProject ? rewardCoins : 0),
        xp: nextXp,
        level: Math.max(prev.level, calculateLevelFromXp(nextXp)),
      };
    });
    if (alreadyCompleted) pushPopup(`Atölye puanı: ${score}`, 'info');
    else pushPopup(`+${rewardCoins} Coin · +${rewardXp} XP`, 'xp');
  }, [commitSave, pushPopup]);

  // Subscribe to Firebase Auth changes
  useEffect(() => {
    return subscribeAuth((u) => {
      if (u) {
        setAuthUser({ uid: u.uid, displayName: u.displayName, email: u.email });
      } else {
        setAuthUser(null);
        firestoreRef.current?.leave();
        setOnlineRoom(null);
      }
    });
  }, []);

  // Initialize WebGL engine, Firestore room client, & WebSocket fallback client ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    audioRef.current.setMuted(saveRef.current.muted);
    const initialPool = createInitialPoolSnapshot('SOLO', 'backyard', 202612);

    const fsClient = new FirestoreRoomClient({
      onRoomMeta: (room) => {
        setOnlineRoom(room);
        setRoomId(room.roomId);
        roomIdRef.current = room.roomId;
        engineRef.current?.setRoomConnection(room.roomId, true);
      },
      onPlayersChange: (players) => {
        const eng = engineRef.current;
        if (!eng) return;
        const nextIds = new Set(players.map((p) => p.id));
        for (const oldId of prevRemoteIdsRef.current) {
          if (!nextIds.has(oldId)) eng.removeRemotePlayer(oldId);
        }
        prevRemoteIdsRef.current = nextIds;
        for (const p of players) eng.upsertRemotePlayer(p);
      },
      onEvent: (evt) => {
        const eng = engineRef.current;
        if (!eng) return;
        if (evt.kind === 'debris') eng.applyRemoteDebrisCollected(evt.targetId);
        else if (evt.kind === 'lost') eng.applyRemoteLostCollected(evt.targetId);
        else if (evt.kind === 'clean_patch') {
          const [surface, packedCells] = evt.targetId.split(':', 2);
          const cells = (packedCells || '').split(',').flatMap((packed) => {
            const match = /^([0-9a-z]+)=([0-9a-z]+)(?:~([0-9a-z]+))?$/.exec(packed);
            if (!match) return [];
            const idx = Number.parseInt(match[1], 36);
            const val = Number.parseInt(match[2], 36) / 100;
            const foam = match[3] ? Number.parseInt(match[3], 36) / 100 : undefined;
            return Number.isInteger(idx) && idx >= 0 && Number.isFinite(val)
              ? [{ idx, val, ...(foam === undefined ? {} : { foam }) }]
              : [];
          });
          if (surface === 'f') eng.applyRemoteFloorCells(cells);
          else if (surface === 'w') eng.applyRemoteWallCells(cells);
        }
        else if (evt.kind === 'weather') eng.applyWeather(evt.targetId as WeatherId, false);
      },
      onError: (msg) => {
        engineRef.current?.showToast(msg);
      },
    });
    firestoreRef.current = fsClient;

    const net = new PoolNetworkClient({
      onStatus: (connected) => {
        if (!fsClient.activeRoomId) {
          engineRef.current?.setRoomConnection(connected ? roomIdRef.current : null, connected);
        }
      },
      onRoomState: (room) => {
        if (fsClient.activeRoomId) return;
        roomIdRef.current = room.roomId;
        setRoomId(room.roomId);
        engineRef.current?.syncRoomSnapshot(room, net.selfId);
        engineRef.current?.showToast(`Odaya bağlanıldı: ${room.roomId}`);
      },
      onRoomReset: (room) => {
        if (fsClient.activeRoomId) return;
        engineRef.current?.syncRoomSnapshot(room, net.selfId);
        engineRef.current?.showToast('Yeni sözleşme başlatıldı.');
      },
      onPlayerJoined: (player) => {
        engineRef.current?.upsertRemotePlayer(player);
        engineRef.current?.showToast(`${player.name} odaya katıldı!`);
      },
      onPlayerMoved: (player) => {
        if (player.id !== net.selfId) {
          engineRef.current?.upsertRemotePlayer(player);
        }
      },
      onPlayerLeft: (id) => {
        engineRef.current?.removeRemotePlayer(id);
      },
      onFloorClean: (cells) => {
        engineRef.current?.applyRemoteFloorCells(cells);
      },
      onWallClean: (cells) => {
        engineRef.current?.applyRemoteWallCells(cells);
      },
      onDebrisCollected: (id) => {
        engineRef.current?.applyRemoteDebrisCollected(id);
      },
      onLostCollected: (id) => {
        engineRef.current?.applyRemoteLostCollected(id);
      },
      onWaterSync: (water) => {
        engineRef.current?.applyRemoteWater(water);
      },
      onRestorationSync: (restoration) => {
        engineRef.current?.applyRestorationFinishes(restoration, false);
      },
      onWeatherSync: (weather) => {
        engineRef.current?.applyWeather(weather, false);
      },
      onRobotSync: (active) => {
        const eng = engineRef.current;
        if (!eng) return;
        eng.getPoolSnapshot().robotActive = active;
      },
      onError: () => {
        // Silent fallback on static Vercel hosting where WS backend is unavailable
      },
    });
    networkRef.current = net;

    const engine = new RestoreItSceneEngine(
      container,
      initialPool,
      audioRef.current,
      () => saveRef.current,
      {
        onHudUpdate: (snap) => {
          setHud(snap);
          if (!snap.nearPump) setPumpPanelOpen(false);
          if (!snap.nearRecycle) setRecyclePanelOpen(false);
          if (fsClient.activeRoomId) {
            fsClient.syncRoomProgress(
              snap.cleanStats.overallPct,
              snap.remotePlayers.length + 1,
              snap.weather,
            );
          }
        },
        onGainReward: (coins, gems, xp, cellsCleaned, debrisDelta) => {
          if (debrisDelta > 0) {
            pushPopup(`+${coins} Coin · +${xp} XP`, 'coin');
          } else if (gems > 0) {
            pushPopup(`+${gems} Gem`, 'gem');
          }
          commitSave((prev) => {
            const nextXp = prev.xp + xp;
            return {
              ...prev,
              coins: prev.coins + coins,
              gems: prev.gems + gems,
              xp: nextXp,
              level: Math.max(prev.level, calculateLevelFromXp(nextXp)),
              totalCleanedCells: prev.totalCleanedCells + cellsCleaned,
              totalDebrisCollected: prev.totalDebrisCollected + debrisDelta,
            };
          });
        },
        onToolWear: (toolId, wear) => {
          commitSave((prev) => {
            const cur = prev.tools[toolId];
            if (!cur) return prev;
            return {
              ...prev,
              tools: {
                ...prev.tools,
                [toolId]: {
                  ...cur,
                  durability: Math.max(0, cur.durability - wear),
                },
              },
            };
          });
        },
        onConsumeChem: (chemId, amount) => {
          commitSave((prev) => ({
            ...prev,
            chemicals: {
              ...prev.chemicals,
              [chemId]: Math.max(0, (prev.chemicals[chemId] ?? 0) - amount),
            },
          }));
        },
        onCollectLostItem: (item) => {
          pushPopup(`${item.name} (+${item.valueCoins} Coin)`, 'gem');
          commitSave((prev) => {
            const existing = prev.collection.find((c) => c.kind === item.kind);
            const nextCol = existing
              ? prev.collection.map((c) => (c.kind === item.kind ? { ...c, count: c.count + 1 } : c))
              : [
                  ...prev.collection,
                  {
                    id: item.id,
                    kind: item.kind,
                    name: item.name,
                    rarity: item.rarity,
                    valueCoins: item.valueCoins,
                    count: 1,
                  },
                ];
            return {
              ...prev,
              coins: prev.coins + item.valueCoins,
              gems: prev.gems + item.valueGems,
              xp: prev.xp + 35,
              level: Math.max(prev.level, calculateLevelFromXp(prev.xp + 35)),
              collection: nextCol,
            };
          });
        },
        onNetworkSend: (payload) => {
          if (fsClient.activeRoomId) {
            const type = String(payload.type || '');
            if (type === 'debris:collect') {
              fsClient.emitEvent({ kind: 'debris', targetId: String(payload.id || '') });
            } else if (type === 'lost:collect') {
              fsClient.emitEvent({ kind: 'lost', targetId: String(payload.id || '') });
            } else if (type === 'clean:floor' || type === 'clean:wall') {
              const targetId = type === 'clean:floor' ? 'floor' : 'wall';
              const cells = Array.isArray(payload.cells)
                ? payload.cells as Array<{ idx: number; val: number; foam?: number }>
                : [];
              fsClient.emitCleanCells(targetId, cells);
            } else if (type === 'weather:set') {
              fsClient.emitEvent({ kind: 'weather', targetId: String(payload.weather || 'sunny') });
            }
          }
          net.send(payload);
        },
        onNetworkMove: (data) => {
          if (fsClient.activeRoomId) {
            fsClient.sendMove({
              name: saveRef.current.playerName,
              color: saveRef.current.appearance?.shirtColor || '#0ea5e9',
              x: data.x,
              y: data.y,
              z: data.z,
              yaw: data.yaw,
              tool: data.tool,
              cleanedCount: saveRef.current.totalDebrisCollected,
            });
          } else if (net.connected) {
            net.sendMove(data);
          }
        },
        onRequestPause: () => {
          if (recyclePanelOpenRef.current) {
            setRecyclePanelOpen(false);
            return;
          }
          if (pumpPanelOpenRef.current) {
            setPumpPanelOpen(false);
            return;
          }
          if (modalTabRef.current) {
            setModalTab(null);
            return;
          }
          if (phaseRef.current === 'playing') {
            setPhase('paused');
            engine.setPhase('paused');
          } else if (phaseRef.current === 'paused') {
            setPhase('playing');
            engine.setPhase('playing');
          }
        },
        onRequestStartFromTitle: () => {
          startSoloRef.current(titleMapRef.current);
        },
        onRequestQuickRepair: (toolId) => {
          const cur = saveRef.current.tools[toolId];
          if (!cur || !cur.unlocked) return;
          const cost = getRepairCost(cur.durability, toolId);
          if (cost <= 0) {
            engine.showToast(`${TOOLS[toolId].name} zaten sağlam.`);
            return;
          }
          if (saveRef.current.coins < cost) {
            engine.showToast(`Tamir için ${cost} Coin gerekli.`);
            return;
          }
          commitSave((prev) => ({
            ...prev,
            coins: prev.coins - cost,
            tools: {
              ...prev.tools,
              [toolId]: { ...prev.tools[toolId], durability: 100 },
            },
          }));
          pushPopup(`${TOOLS[toolId].name} tamir edildi`, 'info');
          engine.showToast(`${TOOLS[toolId].name} tamir edildi (-${cost} Coin).`);
        },
        onRequestToggleChecklist: () => setShowChecklist((v) => !v),
        onRequestToggleDock: () => setShowDock((v) => !v),
        onRequestToggleHud: () => setShowHud((v) => !v),
        onRequestTogglePumpPanel: () => setPumpPanelOpen((v) => !v),
        onRequestToggleRecyclePanel: () => setRecyclePanelOpen((v) => !v),
        onRecycleBonus: (coins, xp) => {
          pushPopup(`+${coins} Coin · +${xp} XP`, 'coin');
          commitSave((prev) => {
            const nextXp = prev.xp + xp;
            return {
              ...prev,
              coins: prev.coins + coins,
              xp: nextXp,
              level: Math.max(prev.level, calculateLevelFromXp(nextXp)),
            };
          });
        },
        onRequestOpenTab: (t) => {
          setPumpPanelOpen(false);
          setRecyclePanelOpen(false);
          setModalTab((cur) => (cur === t ? null : t));
        },
      },
    );
    engineRef.current = engine;
    engine.syncStaffRigs();

    const startPhase = phaseRef.current;
    document.body.dataset.state = startPhase;
    engine.setPhase(startPhase);
    window.setTimeout(() => {
      if (!beforeSnapRef.current && engineRef.current) {
        beforeSnapRef.current = engineRef.current.captureCanvasSnapshot();
      }
    }, 650);

    return () => {
      fsClient.leave();
      net.dispose();
      engine.dispose();
      engineRef.current = null;
      networkRef.current = null;
      firestoreRef.current = null;
    };
  }, [commitSave, pushPopup]);

  const roomIdRef = useRef<string | null>(roomId);
  roomIdRef.current = roomId;
  const modalTabRef = useRef<ModalTab | null>(modalTab);
  modalTabRef.current = modalTab;
  const pumpPanelOpenRef = useRef<boolean>(pumpPanelOpen);
  pumpPanelOpenRef.current = pumpPanelOpen;
  const recyclePanelOpenRef = useRef<boolean>(recyclePanelOpen);
  recyclePanelOpenRef.current = recyclePanelOpen;

  const startSolo = useCallback((mapId: MapId) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    firestoreRef.current?.leave();
    networkRef.current?.leaveRoom();
    setOnlineRoom(null);
    setRoomId(null);
    roomIdRef.current = null;
    const fresh = createInitialPoolSnapshot('SOLO', mapId, Date.now());
    engineRef.current?.clearStoryContract();
    activeStoryRef.current = null;
    engineRef.current?.syncRoomSnapshot(fresh);
    setPhase('playing');
    engineRef.current?.setPhase('playing');
    engineRef.current?.syncStaffRigs();
    window.setTimeout(() => {
      if (engineRef.current) beforeSnapRef.current = engineRef.current.captureCanvasSnapshot();
    }, 450);
    engineRef.current?.setRoomConnection(null, false);
  }, []);
  startSoloRef.current = startSolo;

  const handleGoogleSignIn = useCallback(async () => {
    const user = await signInWithGoogle();
    if (!user) return;
    setAuthUser({ uid: user.uid, displayName: user.displayName, email: user.email });
    engineRef.current?.showToast(`Hoş geldin, ${user.displayName || 'Oyuncu'}!`);
  }, []);

  const handleGoogleSignInRedirect = useCallback(async () => {
    await signInWithGoogleRedirect();
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    firestoreRef.current?.leave();
    setOnlineRoom(null);
    await signOutUser();
    setAuthUser(null);
    engineRef.current?.showToast('Oturum kapatıldı.');
  }, []);

  const handleCreateOnlineRoom = useCallback(
    async (params: { name: string; hostName?: string; mapId: MapId; weather: WeatherId; isPublic: boolean }) => {
      if (!isFirebaseConfigured || !authUserRef.current || !firestoreRef.current) {
        throw new Error('Çevrimiçi oda için önce Google hesabınla giriş yap.');
      }
      const hostName = params.hostName?.trim() || saveRef.current.playerName;
      commitSave((prev) => ({ ...prev, playerName: hostName }));
      const created = await createOnlineRoom({
        name: params.name,
        mapId: params.mapId,
        weather: params.weather,
        isPublic: params.isPublic,
        hostName,
      });
      const fresh = createInitialPoolSnapshot(created.roomId, created.mapId, seedFromRoomCode(created.roomId));
      fresh.weather = created.weather;
      engineRef.current?.syncRoomSnapshot(fresh);
      engineRef.current?.applyWeather(created.weather, false);
      engineRef.current?.clearStoryContract();
      activeStoryRef.current = null;
      await firestoreRef.current.join(
        created.roomId,
        hostName,
        saveRef.current.appearance?.shirtColor || '#0ea5e9',
      );
      setOnlineRoom(created);
      setRoomId(created.roomId);
      roomIdRef.current = created.roomId;
      setModalTab(null);
      setPhase('playing');
      engineRef.current?.setPhase('playing');
      engineRef.current?.setRoomConnection(created.roomId, true);
      engineRef.current?.showToast(`Oda oluşturuldu: ${created.roomId}`);
    },
    [commitSave],
  );

  const handleLeaveOnlineRoom = useCallback(() => {
    const eng = engineRef.current;
    if (eng) {
      for (const oldId of prevRemoteIdsRef.current) eng.removeRemotePlayer(oldId);
    }
    prevRemoteIdsRef.current.clear();
    firestoreRef.current?.leave();
    networkRef.current?.leaveRoom();
    setOnlineRoom(null);
    setRoomId(null);
    roomIdRef.current = null;
    eng?.setRoomConnection(null, false);
    eng?.showToast('Çevrimiçi odadan ayrıldın.');
  }, []);

  const joinOnlineRoom = useCallback(
    async (code: string, name: string) => {
      if (!isFirebaseConfigured) {
        throw new Error('Çevrimiçi oyun için Firebase ayarları eksik.');
      }
      const roomClient = firestoreRef.current;
      if (!authUserRef.current || !roomClient) {
        throw new Error('Önce Google hesabınla giriş yap.');
      }
      const cleanCode = sanitizeRoomCode(code);
      const displayName = name || saveRef.current.playerName;
      commitSave((prev) => ({ ...prev, playerName: displayName }));
      const room = await getOnlineRoom(cleanCode);
      if (!room) {
        throw new Error(`“${cleanCode}” koduyla açık oda bulunamadı. Kodu kontrol et veya yeni oda aç.`);
      }
      if (room.status !== 'open') throw new Error('Bu oda artık açık değil.');
      const fresh = createInitialPoolSnapshot(room.roomId, room.mapId, seedFromRoomCode(room.roomId));
      fresh.weather = room.weather;
      roomClient.leave();
      engineRef.current?.syncRoomSnapshot(fresh);
      engineRef.current?.applyWeather(room.weather, false);
      engineRef.current?.clearStoryContract();
      activeStoryRef.current = null;
      await roomClient.join(
        room.roomId,
        displayName,
        saveRef.current.appearance?.shirtColor || '#0ea5e9',
      );
      setOnlineRoom(room);
      setRoomId(room.roomId);
      roomIdRef.current = room.roomId;
      setModalTab(null);
      setPhase('playing');
      engineRef.current?.setPhase('playing');
      engineRef.current?.setRoomConnection(room.roomId, true);
      engineRef.current?.showToast(`Odaya katıldın: ${room.name}`);
    },
    [commitSave],
  );

  const handleSelectTool = useCallback((tool: ToolId) => {
    engineRef.current?.setTool(tool);
  }, []);

  const handleToggleRobot = useCallback(() => {
    const cur = engineRef.current?.getPoolSnapshot().robotActive ?? false;
    engineRef.current?.toggleRobot(!cur);
  }, []);

  const handleWaterAction = useCallback(
    (action: 'drain' | 'fill' | 'stop' | 'balance' | 'clean_filter' | 'repair_pump') => {
      engineRef.current?.triggerWaterAction(action);
    },
    [],
  );

  const handleBuyTool = useCallback(
    (toolId: ToolId) => {
      const def = TOOLS[toolId];
      commitSave((prev) => {
        if (prev.tools[toolId].unlocked) return prev;
        if (prev.coins < def.baseCost || prev.gems < def.gemCost) return prev;
        return {
          ...prev,
          coins: prev.coins - def.baseCost,
          gems: prev.gems - def.gemCost,
          tools: {
            ...prev.tools,
            [toolId]: { unlocked: true, level: 1, durability: 100 },
          },
        };
      });
      audioRef.current.playCoin();
      engineRef.current?.setTool(toolId);
      engineRef.current?.showToast(`${def.name} satın alındı!`);
    },
    [commitSave],
  );

  const handleUpgradeTool = useCallback(
    (toolId: ToolId) => {
      let upgradedLevel = 0;
      commitSave((prev) => {
        const cur = prev.tools[toolId];
        if (!cur.unlocked || cur.level >= MAX_TOOL_LEVEL) return prev;
        const cost = getUpgradeCost(toolId, cur.level);
        if (prev.coins < cost) return prev;
        upgradedLevel = cur.level + 1;
        return {
          ...prev,
          coins: prev.coins - cost,
          tools: {
            ...prev.tools,
            [toolId]: { ...cur, level: upgradedLevel, durability: 100 },
          },
        };
      });
      if (upgradedLevel > 0) {
        audioRef.current.playCoin();
        window.setTimeout(() => engineRef.current?.refreshCurrentToolModel(), 0);
        engineRef.current?.showToast(`${TOOLS[toolId].name} Sv.${upgradedLevel} seviyesine yükseltildi!`);
      }
    },
    [commitSave],
  );

  const handleRepairTool = useCallback(
    (toolId: ToolId) => {
      commitSave((prev) => {
        const cur = prev.tools[toolId];
        const cost = getRepairCost(cur.durability, toolId);
        if (cost === 0 || prev.coins < cost) return prev;
        return {
          ...prev,
          coins: prev.coins - cost,
          tools: {
            ...prev.tools,
            [toolId]: { ...cur, durability: 100 },
          },
        };
      });
      engineRef.current?.showToast(`${TOOLS[toolId].name} tamir edildi.`);
    },
    [commitSave],
  );

  const handleSelectChemical = useCallback((chem: ChemicalId) => {
    engineRef.current?.setChemical(chem);
  }, []);

  const handleRefillChemical = useCallback(
    (chem: Exclude<ChemicalId, 'none'>) => {
      const def = CHEMICALS[chem];
      commitSave((prev) => {
        if (prev.coins < def.costPerRefill) return prev;
        return {
          ...prev,
          coins: prev.coins - def.costPerRefill,
          chemicals: { ...prev.chemicals, [chem]: 100 },
        };
      });
      audioRef.current.playScoop();
      engineRef.current?.showToast(`${def.name} deposu dolduruldu.`);
    },
    [commitSave],
  );

  const handleUpdateRestoration = useCallback(
    (patch: Partial<RestorationState>, cost: number) => {
      if (saveRef.current.coins < cost) return;
      if (cost > 0) {
        commitSave((prev) => ({ ...prev, coins: prev.coins - cost }));
      }
      const eng = engineRef.current;
      if (!eng) return;
      const merged = { ...eng.getPoolSnapshot().restoration, ...patch };
      eng.applyRestorationFinishes(merged, true);
      audioRef.current.playCoin();
    },
    [commitSave],
  );

  const handleEmptyRecycleBin = useCallback((type: 'plastic' | 'organic') => {
    engineRef.current?.emptyRecycleBin(type);
  }, []);

  const handleSelectMap = useCallback((mapId: MapId) => {
    const fresh = createInitialPoolSnapshot(roomIdRef.current || 'SOLO', mapId, Date.now());
    activeStoryRef.current = null;
    engineRef.current?.clearStoryContract();
    engineRef.current?.syncRoomSnapshot(fresh);
    engineRef.current?.syncStaffRigs();
    networkRef.current?.send({ type: 'map:reset', mapId });
    setModalTab(null);
    setSummary(null);
    setRecyclePanelOpen(false);
    setPumpPanelOpen(false);
    setPhase('playing');
    engineRef.current?.setPhase('playing');
    window.setTimeout(() => {
      if (engineRef.current) beforeSnapRef.current = engineRef.current.captureCanvasSnapshot();
    }, 450);
    engineRef.current?.showToast(`${MAPS[mapId].name} sözleşmesi başladı!`);
  }, []);

  const handleStartStory = useCallback((story: StoryContractDef) => {
    const fresh = createInitialPoolSnapshot(roomIdRef.current || 'SOLO', story.mapId, Date.now());
    fresh.weather = story.weather;
    activeStoryRef.current = story;
    engineRef.current?.syncRoomSnapshot(fresh);
    engineRef.current?.startStoryContract(story.title, story.limitSec, story.atmosphere, story.weather);
    engineRef.current?.syncStaffRigs();
    setModalTab(null);
    setSummary(null);
    setRecyclePanelOpen(false);
    setPumpPanelOpen(false);
    setPhase('playing');
    engineRef.current?.setPhase('playing');
    window.setTimeout(() => {
      if (engineRef.current) beforeSnapRef.current = engineRef.current.captureCanvasSnapshot();
    }, 450);
    engineRef.current?.showToast(`Acil görev başladı: ${story.title}`);
  }, []);

  const handleSetWeather = useCallback((w: WeatherId) => {
    engineRef.current?.applyWeather(w, true);
  }, []);

  const handleHireStaff = useCallback(
    (staffId: string, cost: number) => {
      commitSave((prev) => {
        if (prev.hiredStaff.includes(staffId) || prev.coins < cost) return prev;
        return {
          ...prev,
          coins: prev.coins - cost,
          hiredStaff: [...prev.hiredStaff, staffId],
        };
      });
      window.setTimeout(() => engineRef.current?.syncStaffRigs(), 0);
      audioRef.current.playCoin();
      engineRef.current?.showToast('Yeni ekip arkadaşı sahada işe başladı!');
    },
    [commitSave],
  );

  const handleUpdateCompany = useCallback(
    (companyName: string, playerName: string, companyLogo: CompanyLogoId) => {
      commitSave((prev) => ({
        ...prev,
        companyName: companyName.trim() || prev.companyName,
        playerName: playerName.trim() || prev.playerName,
        companyLogo,
      }));
      engineRef.current?.showToast('Şirket bilgileri ve logo kaydedildi.');
    },
    [commitSave],
  );

  const handlePrestige = useCallback(() => {
    commitSave((prev) => {
      if (prev.level < PRESTIGE_LEVEL_REQ) return prev;
      return {
        ...prev,
        prestige: prev.prestige + 1,
        gems: prev.gems + 5,
        coins: Math.max(prev.coins, 250),
        level: 1,
        xp: 0,
      };
    });
    audioRef.current.playVictory();
    engineRef.current?.showToast('Prestij yükseltildi! Kalıcı +%15 temizlik gücü ve +5 Gem.');
  }, [commitSave]);

  const handleSellCollectionItem = useCallback(
    (id: string) => {
      commitSave((prev) => {
        const target = prev.collection.find((c) => c.id === id);
        if (!target) return prev;
        const nextCol =
          target.count > 1
            ? prev.collection.map((c) => (c.id === id ? { ...c, count: c.count - 1 } : c))
            : prev.collection.filter((c) => c.id !== id);
        return { ...prev, coins: prev.coins + target.valueCoins, collection: nextCol };
      });
      audioRef.current.playCoin();
    },
    [commitSave],
  );

  const handleFinishContract = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const pool = eng.getPoolSnapshot();
    const stats = eng.getPoolStats();
    const map = MAPS[pool.mapId];

    const starBonus = stats.stars * 30;
    const elapsedSec = Math.max(1, (Date.now() - pool.startedAt) / 1000);
    const activeStory = activeStoryRef.current;
    const earnedStoryBonus = Boolean(activeStory && elapsedSec <= activeStory.limitSec);
    const storyCoins = earnedStoryBonus && activeStory ? activeStory.bonusCoins : 0;
    const storyGems = earnedStoryBonus && activeStory ? activeStory.bonusGems : 0;
    const storyBonusText = earnedStoryBonus && activeStory
      ? `${activeStory.title} (+${storyCoins} Coin, +${storyGems} Gem)`
      : undefined;

    const rewardCoins = Math.round((map.rewardCoins + starBonus) * (1 + saveRef.current.prestige * 0.15)) + storyCoins;
    const rewardGems = map.rewardGems + (stats.stars === 3 ? 1 : 0) + storyGems;
    const xpGained = 120 + stats.stars * 35 + (earnedStoryBonus ? 80 : 0);

    const afterImg = eng.captureCanvasSnapshot();
    const albumEntry: AlbumEntry = {
      id: `alb-${Date.now()}`,
      mapId: pool.mapId,
      mapName: activeStory ? activeStory.title : map.name,
      client: map.client,
      overallPct: stats.overallPct,
      stars: stats.stars,
      rewardCoins,
      elapsedSec,
      dateStr: new Date().toLocaleDateString('tr-TR'),
      beforeImg: beforeSnapRef.current,
      afterImg,
    };

    commitSave((prev) => {
      const nextXp = prev.xp + xpGained;
      const nextLevel = Math.max(prev.level, calculateLevelFromXp(nextXp));
      const unlocked = new Set(prev.unlockedMaps);
      if (nextLevel >= 2) {
        unlocked.add('hotel');
        unlocked.add('house_facade');
      }
      if (nextLevel >= 4) unlocked.add('olympic');
      const next = {
        ...prev,
        coins: prev.coins + rewardCoins,
        gems: prev.gems + rewardGems,
        xp: nextXp,
        level: nextLevel,
        completedContracts: prev.completedContracts + 1,
        reputation: prev.reputation + stats.stars * 10,
        unlockedMaps: Array.from(unlocked),
        album: [albumEntry, ...(prev.album ?? [])].slice(0, 8),
      };
      const score = next.totalCleanedCells + next.completedContracts * 500 + next.reputation * 10;
      submitLeaderboard({
        playerName: next.playerName,
        companyName: next.companyName,
        score,
        completedContracts: next.completedContracts,
        prestige: next.prestige,
      });
      if (authUserRef.current) {
        void publishFirestoreLeaderboard({
          playerName: next.playerName,
          companyName: next.companyName,
          score,
          completedContracts: next.completedContracts,
          prestige: next.prestige,
        }).catch(() => {});
      }
      return next;
    });

    activeStoryRef.current = null;
    eng.clearStoryContract();

    setSummary({
      mapName: map.name,
      client: map.client,
      stars: stats.stars,
      overallPct: stats.overallPct,
      waterQualityPct: stats.waterQualityPct,
      debrisCleared: stats.debrisCleared,
      lostFound: stats.lostFound,
      rewardCoins,
      rewardGems,
      xpGained,
      elapsedSec,
      storyBonusText,
    });
    setShowcaseMode('after');
    setPhase('gameover');
    eng.setPhase('gameover');
    eng.setShowcaseMode('after');
    audioRef.current.playVictory();
  }, [commitSave]);

  const handleToggleShowcase = useCallback((mode: 'before' | 'after') => {
    setShowcaseMode(mode);
    engineRef.current?.setShowcaseMode(mode);
  }, []);

  const handleNextContract = useCallback(() => {
    const curMap = engineRef.current?.getPoolSnapshot().mapId ?? 'backyard';
    const curIdx = MAP_ORDER.indexOf(curMap);
    const nextIdx = (curIdx + 1) % MAP_ORDER.length;
    const candidate = MAP_ORDER[nextIdx];
    const unlocked =
      saveRef.current.level >= MAPS[candidate].requiredLevel ||
      saveRef.current.unlockedMaps.includes(candidate);
    handleSelectMap(unlocked ? candidate : curMap);
  }, [handleSelectMap]);

  const handleToggleMute = useCallback(() => {
    const next = !saveRef.current.muted;
    audioRef.current.setMuted(next);
    commitSave((prev) => ({ ...prev, muted: next }));
  }, [commitSave]);

  const handleChangeSensitivity = useCallback(
    (val: number) => {
      commitSave((prev) => ({ ...prev, mouseSensitivity: val }));
    },
    [commitSave],
  );

  const handleToggleInvertY = useCallback(() => {
    commitSave((prev) => ({ ...prev, invertY: !prev.invertY }));
  }, [commitSave]);

  const handleUpdateAppearance = useCallback(
    (patch: Partial<PlayerAppearance>) => {
      commitSave((prev) => {
        const current: PlayerAppearance = prev.appearance ?? {
          skinColor: '#d9aa82',
          shirtColor: '#0ea5e9',
          pantsColor: '#1e2b3a',
          capColor: '#0f172a',
          hairColor: '#261d15',
          beltColor: '#5c4028',
          glasses: true,
        };
        const merged = { ...current, ...patch };
        engineRef.current?.applyAppearance(merged);
        return { ...prev, appearance: merged };
      });
    },
    [commitSave],
  );

  const handleTriggerEmote = useCallback(() => {
    engineRef.current?.triggerEmote();
  }, []);

  const handleClaimAchievement = useCallback(
    (id: string) => {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (!def) return;
      const st = getAchievementProgress(def, saveRef.current);
      if (!st.complete || st.claimed) return;
      commitSave((prev) => ({
        ...prev,
        coins: prev.coins + def.rewardCoins,
        gems: prev.gems + def.rewardGems,
        achievements: [...prev.achievements, def.id],
      }));
      pushPopup(`+${def.rewardCoins} Coin${def.rewardGems > 0 ? ` · +${def.rewardGems} Gem` : ''}`, 'gem');
      engineRef.current?.showToast(`Başarım ödülü alındı: ${def.title}`);
      audioRef.current.playCoin();
    },
    [commitSave, pushPopup],
  );

  const unclaimedAchievements = ACHIEVEMENTS.filter((a) => {
    const st = getAchievementProgress(a, save);
    return st.complete && !st.claimed;
  }).length;

  const handleResume = useCallback(() => {
    setPhase('playing');
    engineRef.current?.setPhase('playing');
  }, []);

  const handleRestartCurrent = useCallback(() => {
    const curMap = engineRef.current?.getPoolSnapshot().mapId ?? 'backyard';
    handleSelectMap(curMap);
  }, [handleSelectMap]);

  const handleReturnTitle = useCallback(() => {
    firestoreRef.current?.leave();
    networkRef.current?.leaveRoom();
    setOnlineRoom(null);
    setRoomId(null);
    roomIdRef.current = null;
    engineRef.current?.setRoomConnection(null, false);
    setModalTab(null);
    setSummary(null);
    setPhase('title');
    engineRef.current?.setPhase('title');
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b1622]">
      {/* Dedicated Isolated WebGL Canvas Container */}
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="absolute inset-0 w-full h-full"
      />

      {/* Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          companyName={save.companyName}
          playerName={save.playerName}
          level={save.level}
          coins={save.coins}
          completedContracts={save.completedContracts}
          unlockedMaps={save.unlockedMaps}
          selectedMap={titleMapId}
          onSelectMap={setTitleMapId}
          firebaseConfigured={isFirebaseConfigured}
          signedInName={authUser ? authUser.displayName || authUser.email || save.playerName : null}
          onStartSolo={startSolo}
          onJoinOnline={joinOnlineRoom}
          onCreateOnline={(playerName, mapId) =>
            handleCreateOnlineRoom({
              name: `${playerName} Odası`,
              hostName: playerName,
              mapId,
              weather: 'sunny',
              isPublic: true,
            })
          }
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignInRedirect={handleGoogleSignInRedirect}
        />
      )}

      {/* Active Gameplay HUD */}
      {phase === 'playing' && hud && (
        <>
        <HudOverlay
          hud={hud}
          save={save}
          showHud={showHud}
          showDock={showDock}
          showChecklist={showChecklist}
          pumpPanelOpen={pumpPanelOpen}
          recyclePanelOpen={recyclePanelOpen}
          rewardPopups={rewardPopups}
          unclaimedAchievements={unclaimedAchievements}
          onToggleChecklist={() => setShowChecklist((v) => !v)}
          onClosePumpPanel={() => setPumpPanelOpen(false)}
          onCloseRecyclePanel={() => setRecyclePanelOpen(false)}
          onEmptyRecycleBin={handleEmptyRecycleBin}
          onSelectTool={handleSelectTool}
          onToggleRobot={handleToggleRobot}
          onWaterAction={handleWaterAction}
          onOpenModal={(tab) => {
            setPumpPanelOpen(false);
            setRecyclePanelOpen(false);
            setModalTab(tab);
          }}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onToggleMute={handleToggleMute}
          onPause={() => {
            setPhase('paused');
            engineRef.current?.setPhase('paused');
          }}
          onFinishContract={handleFinishContract}
        />
        {showQuickStart && <QuickStartCard onDismiss={dismissQuickStart} />}
        </>
      )}

      {/* Mobile / Phone Touch Controls (only rendered below md breakpoint) */}
      {phase === 'playing' && hud && !modalTab && !pumpPanelOpen && !recyclePanelOpen && (
        <MobileControls
          visible={showHud}
          nearInteract={hud.nearPump || hud.nearRecycle}
          interactLabel={hud.nearRecycle ? 'Ayrıştır' : 'Pompa'}
          onMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
          onLook={(dx, dy) => engineRef.current?.touchLook(dx, dy)}
          onAction={(down, isClick) => engineRef.current?.setTouchAction(down, isClick)}
          onInteract={() => engineRef.current?.triggerQuickInteract()}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
        />
      )}

      {/* Garage / Shop / Online / Restoration Modal Drawer */}
      {phase === 'playing' && modalTab && hud && (
        <GarageModal
          tab={modalTab}
          onTabChange={setModalTab}
          onClose={() => setModalTab(null)}
          save={save}
          restoration={hud.restoration}
          water={hud.water}
          currentMapId={hud.mapId}
          weather={hud.weather}
          roomId={hud.roomId}
          connected={hud.connected}
          authUser={authUser}
          onlineRoom={onlineRoom}
          activeChemical={hud.activeChemical}
          onBuyTool={handleBuyTool}
          onUpgradeTool={handleUpgradeTool}
          onRepairTool={handleRepairTool}
          onSelectChemical={handleSelectChemical}
          onRefillChemical={handleRefillChemical}
          onWaterBalance={() => handleWaterAction('balance')}
          onUpdateRestoration={handleUpdateRestoration}
          onSelectMap={handleSelectMap}
          onStartStory={handleStartStory}
          onSetWeather={handleSetWeather}
          onHireStaff={handleHireStaff}
          onUpdateCompany={handleUpdateCompany}
          onPrestige={handlePrestige}
          onSellCollectionItem={handleSellCollectionItem}
          onClaimAchievement={handleClaimAchievement}
          onJoinRoom={joinOnlineRoom}
          onCreateOnlineRoom={handleCreateOnlineRoom}
          onLeaveOnlineRoom={handleLeaveOnlineRoom}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignInRedirect={handleGoogleSignInRedirect}
          onGoogleSignOut={handleGoogleSignOut}
          onUpdateAppearance={handleUpdateAppearance}
          onTriggerEmote={handleTriggerEmote}
          onWorkshopComplete={handleWorkshopComplete}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <PauseModal
          muted={save.muted}
          mouseSensitivity={save.mouseSensitivity ?? 1.0}
          invertY={Boolean(save.invertY)}
          onToggleMute={handleToggleMute}
          onChangeSensitivity={handleChangeSensitivity}
          onToggleInvertY={handleToggleInvertY}
          onResume={handleResume}
          onRestart={handleRestartCurrent}
          onTitle={handleReturnTitle}
        />
      )}

      {/* Victory Before/After Showcase */}
      {phase === 'gameover' && summary && (
        <VictoryModal
          summary={summary}
          showcaseMode={showcaseMode}
          onToggleShowcase={handleToggleShowcase}
          onNextContract={handleNextContract}
          onReplay={handleRestartCurrent}
        />
      )}
    </div>
  );
}
