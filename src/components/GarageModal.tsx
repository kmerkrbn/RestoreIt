import { useCallback, useEffect, useState } from 'react';
import {
  X,
  Wrench,
  ShoppingCart,
  Check,
  Users,
  Trophy,
  Sparkles,
  Award,
  Droplet,
  Shield,
  Sun,
  Waves,
  Crown,
  Clock,
  Wind,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  DoorOpen,
  Car,
  Home,
  Truck,
  Camera,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  ATMOSPHERE_LABELS,
  CHARACTER_PALETTES,
  CHEMICALS,
  COMPANY_LOGOS,
  DECK_FINISHES,
  LIGHT_FINISHES,
  MAP_ORDER,
  MAP_PREVIEW_IMAGES,
  MAPS,
  MAX_TOOL_LEVEL,
  PRESTIGE_LEVEL_REQ,
  STAFF_CATALOG,
  STORY_CONTRACTS,
  TILE_FINISHES,
  TOOL_ORDER,
  TOOLS,
  WEATHER_LABELS,
} from '../game/catalog';
import { isFirebaseConfigured } from '../game/firebase';
import { fetchActiveRooms, fetchLeaderboard } from '../game/network';
import {
  fetchFirestoreLeaderboard,
  listPublicRooms,
  type OnlineRoomInfo,
} from '../game/firestoreRooms';
import {
  getAchievementProgress,
  getRepairCost,
  getToolUpgradeStats,
  getUpgradeCost,
  getXpProgress,
  sanitizeRoomCode,
} from '../game/rules';
import type {
  ChemicalId,
  CompanyLogoId,
  LeaderboardEntry,
  MapId,
  ModalTab,
  PlayerAppearance,
  PlayerSave,
  RestorationState,
  StoryContractDef,
  ToolId,
  WaterState,
  WeatherId,
} from '../game/types';
import { TechWorkshopPanel } from './TechWorkshopPanel';
import type { WorkshopProjectId } from '../game/workshop';

export interface AuthUserLite {
  uid: string;
  displayName: string | null;
  email: string | null;
}

interface GarageModalProps {
  tab: ModalTab;
  onTabChange: (t: ModalTab) => void;
  onClose: () => void;
  save: PlayerSave;
  restoration: RestorationState;
  water: WaterState;
  currentMapId: MapId;
  weather: WeatherId;
  roomId: string | null;
  connected: boolean;
  authUser: AuthUserLite | null;
  onlineRoom: OnlineRoomInfo | null;
  activeChemical: ChemicalId;
  onBuyTool: (toolId: ToolId) => void;
  onUpgradeTool: (toolId: ToolId) => void;
  onRepairTool: (toolId: ToolId) => void;
  onSelectChemical: (chem: ChemicalId) => void;
  onRefillChemical: (chem: Exclude<ChemicalId, 'none'>) => void;
  onWaterBalance: () => void;
  onUpdateRestoration: (patch: Partial<RestorationState>, cost: number) => void;
  onSelectMap: (mapId: MapId) => void;
  onStartStory: (story: StoryContractDef) => void;
  onSetWeather: (w: WeatherId) => void;
  onHireStaff: (staffId: string, cost: number) => void;
  onUpdateCompany: (companyName: string, playerName: string, companyLogo: CompanyLogoId) => void;
  onPrestige: () => void;
  onSellCollectionItem: (id: string) => void;
  onClaimAchievement: (id: string) => void;
  onJoinRoom: (roomId: string, playerName: string) => Promise<void>;
  onCreateOnlineRoom: (params: { name: string; mapId: MapId; weather: WeatherId; isPublic: boolean }) => Promise<void>;
  onLeaveOnlineRoom: () => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignInRedirect: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onUpdateAppearance: (patch: Partial<PlayerAppearance>) => void;
  onTriggerEmote: () => void;
  onWorkshopComplete: (projectId: WorkshopProjectId, score: number) => void;
}

const TABS: Array<{ id: ModalTab; label: string }> = [
  { id: 'shop', label: 'Ekipman' },
  { id: 'chemistry', label: 'Kimyasal' },
  { id: 'restoration', label: 'Restorasyon' },
  { id: 'contracts', label: 'Sözleşmeler' },
  { id: 'album', label: 'Albüm' },
  { id: 'character', label: 'Karakter' },
  { id: 'achievements', label: 'Başarımlar' },
  { id: 'company', label: 'Şirket' },
  { id: 'collection', label: 'Koleksiyon' },
  { id: 'workshop', label: 'PC Atölyesi' },
  { id: 'online', label: 'Çevrimiçi' },
];

const LOGO_ICONS: Record<CompanyLogoId, typeof Droplet> = {
  droplet: Droplet,
  sparkles: Sparkles,
  shield: Shield,
  sun: Sun,
  waves: Waves,
  crown: Crown,
};

const ZONE_LABELS = {
  surface: 'Yüzey Bölgesi',
  floor: 'Taban Bölgesi',
  pump: 'Pompa & Teknik',
} as const;

export function GarageModal({
  tab,
  onTabChange,
  onClose,
  save,
  restoration,
  water,
  currentMapId,
  weather,
  roomId,
  connected,
  authUser,
  onlineRoom,
  activeChemical,
  onBuyTool,
  onUpgradeTool,
  onRepairTool,
  onSelectChemical,
  onRefillChemical,
  onWaterBalance,
  onUpdateRestoration,
  onSelectMap,
  onStartStory,
  onSetWeather,
  onHireStaff,
  onUpdateCompany,
  onPrestige,
  onSellCollectionItem,
  onClaimAchievement,
  onJoinRoom,
  onCreateOnlineRoom,
  onLeaveOnlineRoom,
  onGoogleSignIn,
  onGoogleSignInRedirect,
  onGoogleSignOut,
  onUpdateAppearance,
  onTriggerEmote,
  onWorkshopComplete,
}: GarageModalProps) {
  const [companyDraft, setCompanyDraft] = useState(save.companyName);
  const [logoDraft, setLogoDraft] = useState<CompanyLogoId>(save.companyLogo ?? 'droplet');
  const [nameDraft, setNameDraft] = useState(save.playerName);
  const [roomDraft, setRoomDraft] = useState(roomId || 'RST-101');
  const [newRoomName, setNewRoomName] = useState(`${save.companyName} Odası`);
  const [newRoomMap, setNewRoomMap] = useState<MapId>('backyard');
  const [newRoomWeather, setNewRoomWeather] = useState<WeatherId>('sunny');
  const [newRoomPublic, setNewRoomPublic] = useState(true);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [publicRooms, setPublicRooms] = useState<OnlineRoomInfo[]>([]);
  const [activeRooms, setActiveRooms] = useState<Array<{ roomId: string; mapId: MapId; players: number; weather: WeatherId }>>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const xp = getXpProgress(save.xp);
  const unclaimedCount = ACHIEVEMENTS.filter((a) => {
    const st = getAchievementProgress(a, save);
    return st.complete && !st.claimed;
  }).length;

  const refreshOnlineLists = useCallback(async () => {
    setOnlineError(null);
    if (authUser) {
      try {
        const [rooms, board] = await Promise.all([listPublicRooms(), fetchFirestoreLeaderboard()]);
        setPublicRooms(rooms);
        setLeaderboard(board);
        return;
      } catch {
        setOnlineError('Çevrimiçi listesi şu an alınamadı.');
      }
    }
    const [rooms, board] = await Promise.all([fetchActiveRooms(), fetchLeaderboard()]);
    setActiveRooms(rooms);
    setLeaderboard(board);
  }, [authUser]);

  const joinRoomSafely = async (code: string, playerName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      await onJoinRoom(code, playerName);
    } catch (error) {
      setOnlineError(error instanceof Error ? error.message : 'Odaya katılınamadı.');
    } finally {
      setOnlineBusy(false);
    }
  };

  useEffect(() => {
    if (tab === 'online') {
      void refreshOnlineLists();
    }
  }, [tab, refreshOnlineLists]);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 13, 22, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Şirket ve Garaj Yönetimi"
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-xl border border-slate-600/60 shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'rgba(11, 22, 34, 0.97)' }}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-700/70 flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              GARAJ &amp; YÖNETİM
            </h2>
            <span className="text-xs text-slate-400">
              {Math.round(save.coins)} Coin · {save.gems} Gem · Sv.{save.level}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-2.5 pb-2 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {t.label}
              {t.id === 'achievements' && unclaimedCount > 0 ? ` (${unclaimedCount})` : ''}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto restore-scroll flex-1 space-y-4">
          {tab === 'shop' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Her ekipmanı 5. seviyeye (<span className="text-amber-300 font-semibold">Usta Serisi</span>) kadar yükseltin; her yükseltme elinizdeki 3D aleti de fiziksel olarak büyütür ve güçlendirir.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {TOOL_ORDER.map((id) => {
                  const def = TOOLS[id];
                  const state = save.tools[id];
                  const isMax = state.level >= MAX_TOOL_LEVEL;
                  const upCost = getUpgradeCost(id, state.level);
                  const repCost = getRepairCost(state.durability, id);
                  const st = getToolUpgradeStats(id, state.level);
                  return (
                    <div
                      key={id}
                      className="rounded-lg p-4 border border-slate-700/70 bg-slate-900/70 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-white">{def.name}</h3>
                            <p className="text-[11px] text-slate-400">{def.role}</p>
                          </div>
                          <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-slate-800 text-sky-300 whitespace-nowrap">
                            {state.unlocked ? `${st.tierName} · Sv.${state.level}/${MAX_TOOL_LEVEL}` : 'Kilitli'}
                          </span>
                        </div>

                        {/* 5-tier upgrade progress pips */}
                        {state.unlocked && (
                          <div className="flex items-center gap-1" aria-label={`Seviye ${state.level} / ${MAX_TOOL_LEVEL}`}>
                            {Array.from({ length: MAX_TOOL_LEVEL }).map((_, idx) => (
                              <span
                                key={idx}
                                className={`h-1.5 flex-1 rounded-sm ${
                                  idx < state.level
                                    ? state.level >= MAX_TOOL_LEVEL
                                      ? 'bg-amber-400'
                                      : 'bg-sky-400'
                                    : 'bg-slate-800'
                                }`}
                              />
                            ))}
                          </div>
                        )}

                        {/* Clear before/after stat breakdown */}
                        <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num bg-slate-950/65 rounded p-2 border border-slate-800">
                          <div>
                            <div className="text-[9px] text-slate-500 uppercase">Güç</div>
                            <div className="text-slate-100">
                              {st.power.toFixed(2)}
                              {state.unlocked && !isMax && (
                                <span className="text-emerald-400"> → {st.nextPower.toFixed(2)}</span>
                              )}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9px] text-slate-500 uppercase">Genişlik</div>
                            <div className="text-slate-100">
                              {st.radius.toFixed(2)}
                              {state.unlocked && !isMax && (
                                <span className="text-emerald-400"> → {st.nextRadius.toFixed(2)}</span>
                              )}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9px] text-slate-500 uppercase">Ömür</div>
                            <div className="text-slate-100">
                              +%{st.durabilityBonus}
                              {state.unlocked && !isMax && (
                                <span className="text-emerald-400"> → +%{st.nextDurabilityBonus}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!state.unlocked ? (
                          <button
                            type="button"
                            onClick={() => onBuyTool(id)}
                            disabled={save.coins < def.baseCost || save.gems < def.gemCost}
                            className="flex-1 py-2 px-3 rounded-md bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            Satın Al · {def.baseCost} Coin
                            {def.gemCost > 0 ? ` + ${def.gemCost} Gem` : ''}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpgradeTool(id)}
                              disabled={isMax || save.coins < upCost}
                              className="flex-1 py-1.5 px-3 rounded-md bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
                            >
                              {isMax ? 'Maksimum Seviye (Usta)' : `Yükselt → ${st.nextTierName} (${upCost})`}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRepairTool(id)}
                              disabled={repCost === 0 || save.coins < repCost}
                              className="py-1.5 px-3 rounded-md border border-amber-500/60 text-amber-300 hover:bg-amber-500/15 disabled:border-slate-700 disabled:text-slate-600 text-xs font-medium flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                              {repCost === 0 ? `%${Math.round(state.durability)}` : `Tamir (${repCost})`}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'chemistry' && (
            <div className="space-y-4">
              {/* Live Water Lab Telemetry & Interactive pH Spectrum Meter */}
              <div className="rounded-xl p-4 border border-slate-700/70 bg-slate-900/75 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Su Laboratuvarı</h3>
                    <p className="text-[11px] text-slate-400">
                      Hedef aralık: pH {MAPS[currentMapId].targetPhMin}–{MAPS[currentMapId].targetPhMax} · Klor 55–75 · Sıcaklık {water.temperature}°C
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onWaterBalance}
                    className="px-3.5 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
                  >
                    Hızlı Dengele
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-300">pH Dengesi (6.0 – 8.5)</span>
                      <span className="font-mono-num font-semibold text-white">{water.ph.toFixed(2)}</span>
                    </div>
                    <div
                      className="relative h-3 rounded-full overflow-hidden border border-slate-700"
                      style={{
                        background:
                          'linear-gradient(90deg, #ef4444 0%, #f59e0b 28%, #10b981 48%, #10b981 64%, #38bdf8 82%, #6366f1 100%)',
                      }}
                    >
                      <div
                        className="absolute top-0 bottom-0 w-1.5 bg-white border border-slate-900 rounded-sm shadow"
                        style={{
                          left: `calc(${Math.max(2, Math.min(98, ((water.ph - 6.0) / 2.5) * 100))}% - 3px)`,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-300">Klor &amp; Berraklık</span>
                      <span className="font-mono-num font-semibold text-sky-300">
                        {Math.round(water.chlorine)} ppm · %{Math.round((1 - water.turbidity) * 100)} Berrak
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="h-3 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                        <div
                          className="h-full bg-sky-400 transition-all duration-200"
                          style={{ width: `${Math.min(100, water.chlorine)}%` }}
                        />
                      </div>
                      <div className="h-3 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-200"
                          style={{ width: `${Math.max(2, Math.round((1 - water.turbidity) * 100))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-300">
                Doğru kimyasal temizleme hızını büyük ölçüde artırır. Yanlış kimyasal verimi düşürür.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(['algaecide', 'descaler', 'degreaser', 'general', 'balancer'] as const).map((cid) => {
                  const chem = CHEMICALS[cid];
                  const stock = Math.round(save.chemicals[cid] ?? 0);
                  const selected = activeChemical === cid;
                  return (
                    <div
                      key={cid}
                      className={`rounded-lg p-4 border transition-colors ${
                        selected
                          ? 'border-sky-400 bg-sky-500/10'
                          : 'border-slate-700/70 bg-slate-900/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: chem.color }} />
                          <h3 className="text-sm font-semibold text-white">{chem.name}</h3>
                        </div>
                        <span className="font-mono-num text-xs text-slate-300">Stok: %{stock}</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 mb-3">{chem.role}</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectChemical(cid)}
                          className={`flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                            selected
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-slate-800 hover:bg-slate-700 text-white'
                          }`}
                        >
                          {selected ? 'Aktif' : 'Seç'}
                        </button>
                        <button
                          type="button"
                          disabled={save.coins < chem.costPerRefill || stock >= 100}
                          onClick={() => onRefillChemical(cid)}
                          className="py-1.5 px-3 rounded-md border border-emerald-500/60 text-emerald-300 hover:bg-emerald-500/15 disabled:border-slate-700 disabled:text-slate-600 text-xs font-medium cursor-pointer disabled:cursor-not-allowed"
                        >
                          Doldur ({chem.costPerRefill})
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'restoration' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">Fayans Deseni</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TILE_FINISHES.map((tf) => {
                    const active = restoration.tile === tf.id;
                    return (
                      <button
                        key={tf.id}
                        type="button"
                        onClick={() => onUpdateRestoration({ tile: tf.id }, active ? 0 : tf.cost)}
                        disabled={!active && save.coins < tf.cost}
                        className={`p-3 rounded-lg border text-left cursor-pointer disabled:opacity-50 ${
                          active ? 'border-sky-400 bg-sky-500/15' : 'border-slate-700 bg-slate-900/70 hover:border-slate-500'
                        }`}
                      >
                        <div className="w-full h-6 rounded mb-2 border border-white/15" style={{ backgroundColor: tf.color }} />
                        <div className="text-xs font-medium text-white truncate">{tf.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          {active ? 'Seçili' : tf.cost === 0 ? 'Ücretsiz' : `${tf.cost} Coin`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">Kenar &amp; Güverte Kaplaması</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {DECK_FINISHES.map((df) => {
                    const active = restoration.deck === df.id;
                    return (
                      <button
                        key={df.id}
                        type="button"
                        onClick={() => onUpdateRestoration({ deck: df.id }, active ? 0 : df.cost)}
                        disabled={!active && save.coins < df.cost}
                        className={`p-3 rounded-lg border text-left cursor-pointer disabled:opacity-50 ${
                          active ? 'border-sky-400 bg-sky-500/15' : 'border-slate-700 bg-slate-900/70 hover:border-slate-500'
                        }`}
                      >
                        <div className="w-full h-5 rounded mb-2" style={{ backgroundColor: df.color }} />
                        <div className="text-xs font-medium text-white">{df.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          {active ? 'Seçili' : df.cost === 0 ? 'Ücretsiz' : `${df.cost} Coin`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">Su Altı Aydınlatma</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {LIGHT_FINISHES.map((lf) => {
                    const active = restoration.light === lf.id;
                    return (
                      <button
                        key={lf.id}
                        type="button"
                        onClick={() => onUpdateRestoration({ light: lf.id }, active ? 0 : lf.cost)}
                        disabled={!active && save.coins < lf.cost}
                        className={`p-3 rounded-lg border text-left cursor-pointer disabled:opacity-50 ${
                          active ? 'border-sky-400 bg-sky-500/15' : 'border-slate-700 bg-slate-900/70 hover:border-slate-500'
                        }`}
                      >
                        <div className="w-6 h-3 rounded-sm mb-2" style={{ backgroundColor: lf.color }} />
                        <div className="text-xs font-medium text-white">{lf.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          {active ? 'Aktif' : lf.cost === 0 ? 'Ücretsiz' : `${lf.cost} Coin`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">Çevre Dekorasyonu</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { key: 'loungers' as const, label: 'Teak Şezlong Takımı', cost: 160, active: restoration.loungers },
                    { key: 'umbrella' as const, label: 'Güneş Şemsiyeleri', cost: 140, active: restoration.umbrella },
                    { key: 'fountain' as const, label: 'Su Kemeri Fıskiyeleri', cost: 260, active: restoration.fountain },
                  ].map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      disabled={item.active || save.coins < item.cost}
                      onClick={() => onUpdateRestoration({ [item.key]: true }, item.cost)}
                      className={`p-3 rounded-lg border text-left flex items-center justify-between cursor-pointer disabled:cursor-default ${
                        item.active
                          ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-200'
                          : 'border-slate-700 bg-slate-900/70 hover:border-sky-400 text-white'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="text-[11px] font-mono-num text-slate-400">
                          {item.active ? 'Kuruldu' : `${item.cost} Coin`}
                        </div>
                      </div>
                      {item.active ? <Check className="w-4 h-4 text-emerald-400" /> : <Sparkles className="w-4 h-4 text-sky-400" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'contracts' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <span className="text-xs text-slate-300 flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-sky-400" />
                  Dinamik Hava Koşulu
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['sunny', 'cloudy', 'rainy', 'storm'] as WeatherId[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onSetWeather(w)}
                      className={`px-3 py-1 rounded text-xs font-medium cursor-pointer ${
                        weather === w
                          ? w === 'storm'
                            ? 'bg-amber-400 text-slate-950 font-semibold'
                            : 'bg-sky-500 text-slate-950 font-semibold'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      {WEATHER_LABELS[w]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Special Urgent Story Contracts */}
              <div className="space-y-2.5">
                <h3 className="text-xs uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Özel Müşteri Hikâyeleri &amp; Süreli Acil İşler
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {STORY_CONTRACTS.map((story) => (
                    <div
                      key={story.id}
                      className="rounded-xl p-3.5 border border-amber-500/35 bg-amber-500/8 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-amber-100">{story.title}</div>
                            <div className="text-[11px] text-slate-300">
                              {story.client} · {MAPS[story.mapId]?.name}
                            </div>
                          </div>
                          <span className="font-mono-num text-[10px] px-2 py-0.5 rounded bg-slate-900/90 text-amber-300 border border-amber-500/35 whitespace-nowrap">
                            {Math.round(story.limitSec / 60)} dk · {ATMOSPHERE_LABELS[story.atmosphere]}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{story.story}</p>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-amber-500/20">
                        <span className="font-mono-num text-[11px] text-emerald-300">
                          Bonus: +{story.bonusCoins} Coin · +{story.bonusGems} Gem
                        </span>
                        <button
                          type="button"
                          onClick={() => onStartStory(story)}
                          className="px-3 py-1.5 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold cursor-pointer"
                        >
                          Acil İşi Başlat
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Standard Locations: Pools, Car, Camper, House Facade */}
              <div className="space-y-2.5">
                <h3 className="text-xs uppercase tracking-wider text-slate-400">
                  Tüm Temizlik Alanları (Havuz, Araç, Karavan, Ev Cephesi)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {MAP_ORDER.map((mid) => {
                    const m = MAPS[mid];
                    const unlocked = save.level >= m.requiredLevel || save.unlockedMaps.includes(mid);
                    const active = currentMapId === mid;
                    const imgSrc = MAP_PREVIEW_IMAGES[mid];
                    const showImg = Boolean(imgSrc && !failedImages[mid]);
                    const JobIcon = m.jobKind === 'car' ? Car : m.jobKind === 'camper' ? Truck : m.jobKind === 'house_facade' ? Home : Waves;
                    const fallbackBg =
                      m.jobKind === 'car'
                        ? 'linear-gradient(135deg, #1e293b 0%, #9a3412 55%, #0f172a 100%)'
                        : m.jobKind === 'camper'
                        ? 'linear-gradient(135deg, #14532d 0%, #0f766e 55%, #0b1622 100%)'
                        : m.jobKind === 'house_facade'
                        ? 'linear-gradient(135deg, #451a03 0%, #78350f 50%, #0f172a 100%)'
                        : 'linear-gradient(135deg, #0c2d48 0%, #145da0 50%, #0b1622 100%)';

                    return (
                      <div
                        key={mid}
                        className={`rounded-xl border overflow-hidden flex flex-col justify-between ${
                          active
                            ? 'border-sky-400 bg-sky-500/10'
                            : 'border-slate-700/70 bg-slate-900/75'
                        }`}
                      >
                        <div>
                          <div className="relative h-36 w-full bg-slate-800 overflow-hidden">
                            {showImg ? (
                              <img
                                src={imgSrc}
                                alt={m.name}
                                referrerPolicy="no-referrer"
                                onError={() => setFailedImages((prev) => ({ ...prev, [mid]: true }))}
                                className={`w-full h-full object-cover ${!unlocked ? 'grayscale opacity-55' : ''}`}
                              />
                            ) : (
                              <div
                                className={`w-full h-full flex flex-col items-center justify-center gap-2 text-slate-100 ${!unlocked ? 'grayscale opacity-60' : ''}`}
                                style={{ background: fallbackBg }}
                              >
                                <JobIcon className="w-10 h-10 text-sky-200/90" />
                                <span className="text-[11px] uppercase tracking-wider text-slate-200/80">
                                  {m.jobKind === 'car'
                                    ? 'Araç Detay'
                                    : m.jobKind === 'camper'
                                    ? 'Karavan Kampı'
                                    : m.jobKind === 'house_facade'
                                    ? 'Ev Cephesi'
                                    : 'Havuz'}
                                </span>
                              </div>
                            )}
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(to top, rgba(11,22,34,0.92) 0%, rgba(11,22,34,0.18) 55%, transparent 100%)',
                              }}
                            />
                            <div className="absolute bottom-2 left-3 right-3 flex items-baseline justify-between gap-2 text-[11px]">
                              <span className="text-slate-200 font-medium">{m.difficulty} · {m.client}</span>
                              <span className="font-mono-num text-sky-300">{m.width}×{m.length}m</span>
                            </div>
                          </div>

                          <div className="p-3.5">
                            <h3 className="text-base font-semibold text-white">{m.name}</h3>
                            <p className="text-xs text-slate-400 mt-1 leading-relaxed">{m.subtitle}</p>
                            <div className="flex items-center justify-between text-xs font-mono-num mt-3 pt-2 border-t border-slate-800">
                              <span className="text-amber-300">
                                {m.rewardCoins} Coin · {m.rewardGems} Gem
                              </span>
                              <span className="text-slate-400">{m.debrisCount} Atık</span>
                            </div>
                          </div>
                        </div>
                        <div className="px-3.5 pb-3.5">
                          <button
                            type="button"
                            disabled={!unlocked || Boolean(onlineRoom)}
                            onClick={() => onSelectMap(mid)}
                            className={`w-full py-2 rounded-md text-xs font-semibold cursor-pointer disabled:cursor-not-allowed ${
                              active
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : unlocked
                                ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                                : 'bg-slate-800 text-slate-500'
                            }`}
                          >
                            {onlineRoom ? 'Oda haritası sabit' : active ? 'Yeniden Başlat' : unlocked ? 'Sözleşmeyi Aç' : `Seviye ${m.requiredLevel} Gerekli`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'album' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Tamamladığınız her iş otomatik olarak öncesi ve sonrası fotoğraflarıyla portföyünüze kaydedilir (son 8 iş).
              </p>
              {(!save.album || save.album.length === 0) ? (
                <div className="py-12 rounded-xl border border-slate-800 bg-slate-900/50 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <Camera className="w-8 h-8 text-slate-600" />
                  <div className="text-sm">Henüz fotoğraf albümünüzde kayıt yok.</div>
                  <div className="text-xs text-slate-500">İlk sözleşmenizi teslim ettiğinizde Öncesi / Sonrası kartı burada oluşur.</div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {save.album.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-slate-700/75 bg-slate-900/75 overflow-hidden"
                    >
                      <div className="grid grid-cols-2 gap-px bg-slate-800">
                        <div className="relative h-32 bg-slate-950">
                          {entry.beforeImg ? (
                            <img src={entry.beforeImg} alt="Öncesi" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-500">Görsel yok</div>
                          )}
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/85 text-[10px] font-semibold text-amber-300">
                            Öncesi
                          </span>
                        </div>
                        <div className="relative h-32 bg-slate-950">
                          {entry.afterImg ? (
                            <img src={entry.afterImg} alt="Sonrası" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-500">Görsel yok</div>
                          )}
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/85 text-[10px] font-semibold text-emerald-300">
                            Sonrası
                          </span>
                        </div>
                      </div>
                      <div className="p-3 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-white">{entry.mapName}</div>
                          <div className="text-[11px] text-slate-400">
                            {entry.client} · {entry.dateStr}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-amber-300">{'★'.repeat(entry.stars)}{'☆'.repeat(Math.max(0, 3 - entry.stars))}</div>
                          <div className="text-[11px] text-emerald-300">%{entry.overallPct} · +{entry.rewardCoins} Coin</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'character' && (() => {
            const app: PlayerAppearance = save.appearance ?? {
              skinColor: '#d9aa82',
              shirtColor: '#0ea5e9',
              pantsColor: '#1e2b3a',
              capColor: '#0f172a',
              hairColor: '#261d15',
              beltColor: '#5c4028',
              glasses: true,
            };
            const swatchGroups: Array<{
              key: keyof Omit<PlayerAppearance, 'glasses'>;
              label: string;
              options: ReadonlyArray<{ name: string; hex: string }>;
            }> = [
              { key: 'skinColor', label: 'Ten Rengi', options: CHARACTER_PALETTES.skin },
              { key: 'shirtColor', label: 'Üniforma Rengi (1. & 3. Şahıs)', options: CHARACTER_PALETTES.shirt },
              { key: 'pantsColor', label: 'Pantolon Rengi', options: CHARACTER_PALETTES.pants },
              { key: 'capColor', label: 'Şapka Rengi', options: CHARACTER_PALETTES.cap },
              { key: 'hairColor', label: 'Saç Rengi', options: CHARACTER_PALETTES.hair },
              { key: 'beltColor', label: 'Alet Kemeri Rengi', options: CHARACTER_PALETTES.belt },
            ];
            return (
              <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5 items-start">
                <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-4 flex flex-col items-center gap-3">
                  <svg viewBox="0 0 180 230" className="w-40 h-52" role="img" aria-label="Karakter Önizleme">
                    <rect x="0" y="0" width="180" height="230" rx="12" fill="#0f172a" />
                    <ellipse cx="90" cy="212" rx="44" ry="8" fill="#020617" opacity="0.65" />
                    {/* Legs & boots */}
                    <rect x="64" y="132" width="22" height="68" rx="9" fill={app.pantsColor} />
                    <rect x="94" y="132" width="22" height="68" rx="9" fill={app.pantsColor} />
                    <rect x="60" y="194" width="28" height="16" rx="5" fill="#16191e" />
                    <rect x="92" y="194" width="28" height="16" rx="5" fill="#16191e" />
                    {/* Torso & vest straps */}
                    <rect x="52" y="72" width="76" height="68" rx="14" fill={app.shirtColor} />
                    <rect x="64" y="72" width="10" height="64" fill="#132030" />
                    <rect x="106" y="72" width="10" height="64" fill="#132030" />
                    <rect x="64" y="96" width="10" height="5" fill="#e2e8f0" />
                    <rect x="106" y="96" width="10" height="5" fill="#e2e8f0" />
                    {/* Belt & pouch */}
                    <rect x="54" y="128" width="72" height="10" rx="3" fill="#16191e" />
                    <rect x="46" y="127" width="14" height="16" rx="3" fill={app.beltColor} />
                    <rect x="82" y="129" width="16" height="8" rx="2" fill="#cbd5e1" />
                    {/* Arms & gloves */}
                    <rect x="34" y="78" width="20" height="40" rx="9" fill={app.shirtColor} />
                    <rect x="35" y="114" width="18" height="22" rx="7" fill={app.skinColor} />
                    <rect x="35" y="132" width="18" height="14" rx="6" fill="#1c3554" />
                    <rect x="126" y="78" width="20" height="40" rx="9" fill={app.shirtColor} />
                    <rect x="127" y="114" width="18" height="22" rx="7" fill={app.skinColor} />
                    <rect x="127" y="132" width="18" height="14" rx="6" fill="#1c3554" />
                    {/* Head, hair, cap & glasses */}
                    <rect x="81" y="56" width="18" height="20" rx="6" fill={app.skinColor} />
                    <ellipse cx="90" cy="44" rx="24" ry="26" fill={app.skinColor} />
                    <path d="M66 36 C68 18 112 18 114 36 C114 26 66 26 66 36 Z" fill={app.hairColor} />
                    <path d="M64 32 C64 12 116 12 116 32 Z" fill={app.capColor} />
                    <rect x="66" y="30" width="48" height="6" rx="3" fill={app.shirtColor} />
                    {app.glasses && (
                      <rect x="72" y="39" width="36" height="10" rx="4" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
                    )}
                  </svg>
                  <div className="text-center">
                    <div className="text-sm font-semibold text-white">{save.playerName}</div>
                    <div className="text-[11px] text-slate-400">Değişiklikler anında 1. ve 3. şahsa uygulanır.</div>
                  </div>
                  <button
                    type="button"
                    onClick={onTriggerEmote}
                    className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer transition-colors"
                  >
                    El Salla Animasyonu [G]
                  </button>
                </div>

                <div className="space-y-4">
                  {swatchGroups.map((group) => (
                    <div key={group.key} className="space-y-1.5">
                      <div className="text-xs font-medium text-slate-200">{group.label}</div>
                      <div className="flex flex-wrap gap-2">
                        {group.options.map((opt) => {
                          const active = app[group.key].toLowerCase() === opt.hex.toLowerCase();
                          return (
                            <button
                              key={opt.hex}
                              type="button"
                              onClick={() => onUpdateAppearance({ [group.key]: opt.hex })}
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                active
                                  ? 'border-sky-400 bg-sky-500/15 text-white font-semibold'
                                  : 'border-slate-700 bg-slate-900/75 text-slate-300 hover:border-slate-500'
                              }`}
                            >
                              <span
                                className="w-4 h-4 rounded-full border border-white/25 shrink-0"
                                style={{ backgroundColor: opt.hex }}
                              />
                              {opt.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-slate-200">Güneş Gözlüğü</div>
                      <div className="text-[11px] text-slate-400">3. şahıs karakterde koruyucu koyu gözlük</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateAppearance({ glasses: !app.glasses })}
                      className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        app.glasses
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {app.glasses ? 'Açık' : 'Kapalı'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {tab === 'achievements' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Hedefleri tamamlayarak tek seferlik Coin ve Gem bonuslarını toplayın.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ACHIEVEMENTS.map((ach) => {
                  const st = getAchievementProgress(ach, save);
                  const pct = Math.round((st.current / Math.max(1, st.target)) * 100);
                  return (
                    <div
                      key={ach.id}
                      className={`rounded-xl p-4 border flex flex-col justify-between gap-3 ${
                        st.claimed
                          ? 'border-emerald-500/40 bg-emerald-500/8'
                          : st.complete
                          ? 'border-amber-400/60 bg-amber-500/10'
                          : 'border-slate-700/70 bg-slate-900/70'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-white">{ach.title}</h3>
                            <p className="text-xs text-slate-400 mt-0.5">{ach.description}</p>
                          </div>
                          <span className="font-mono-num text-[11px] text-amber-300 whitespace-nowrap">
                            +{ach.rewardCoins} Coin{ach.rewardGems > 0 ? ` · +${ach.rewardGems} Gem` : ''}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
                            <span>İlerleme</span>
                            <span>
                              {st.current}/{st.target}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full transition-all duration-200 ${
                                st.complete ? 'bg-emerald-400' : 'bg-sky-400'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!st.complete || st.claimed}
                        onClick={() => onClaimAchievement(ach.id)}
                        className={`w-full py-1.5 rounded-md text-xs font-semibold cursor-pointer disabled:cursor-not-allowed ${
                          st.claimed
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                            : st.complete
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {st.claimed ? 'Ödül Alındı' : st.complete ? 'Ödülü Al' : 'Devam Ediyor'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'company' && (
            <div className="space-y-5">
              {/* Career Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg p-3 border border-slate-700/70 bg-slate-900/70">
                  <div className="text-[11px] text-slate-400">Şirket Seviyesi</div>
                  <div className="font-display text-2xl font-bold text-white tabular-nums">Sv.{xp.level}</div>
                  <div className="mt-1 h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                    <div className="h-full bg-emerald-400" style={{ width: `${xp.pct}%` }} />
                  </div>
                </div>
                <div className="rounded-lg p-3 border border-slate-700/70 bg-slate-900/70">
                  <div className="text-[11px] text-slate-400">Temizlenen Hücre</div>
                  <div className="font-display text-2xl font-bold text-sky-400 tabular-nums">{Math.round(save.totalCleanedCells)}</div>
                </div>
                <div className="rounded-lg p-3 border border-slate-700/70 bg-slate-900/70">
                  <div className="text-[11px] text-slate-400">Toplanan Atık</div>
                  <div className="font-display text-2xl font-bold text-amber-300 tabular-nums">{save.totalDebrisCollected}</div>
                </div>
                <div className="rounded-lg p-3 border border-slate-700/70 bg-slate-900/70">
                  <div className="text-[11px] text-slate-400">İtibar Puanı</div>
                  <div className="font-display text-2xl font-bold text-emerald-300 tabular-nums">{save.reputation}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 rounded-lg border border-slate-700 bg-slate-900/70">
                <div>
                  <label htmlFor="company-name" className="block text-xs text-slate-400 mb-1">
                    Şirket Adı
                  </label>
                  <input
                    id="company-name"
                    value={companyDraft}
                    onChange={(e) => setCompanyDraft(e.target.value)}
                    maxLength={28}
                    className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-600 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="player-name" className="block text-xs text-slate-400 mb-1">
                    Oyuncu Adı
                  </label>
                  <input
                    id="player-name"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={20}
                    className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-600 text-sm text-white"
                  />
                </div>
                <div className="md:col-span-2 space-y-1.5">
                  <div className="text-xs text-slate-400">Şirket Logosu</div>
                  <div className="flex flex-wrap gap-2">
                    {COMPANY_LOGOS.map((lg) => {
                      const Icon = LOGO_ICONS[lg.id];
                      const active = logoDraft === lg.id;
                      return (
                        <button
                          key={lg.id}
                          type="button"
                          onClick={() => setLogoDraft(lg.id)}
                          className={`px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 cursor-pointer ${
                            active
                              ? 'border-sky-400 bg-sky-500/20 text-white font-semibold'
                              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 text-sky-400" />
                          {lg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="md:col-span-2 flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-400 font-mono-num">
                    Tamamlanan Sözleşme: {save.completedContracts} · Prestij: {save.prestige} (+%{save.prestige * 15} güç)
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateCompany(companyDraft, nameDraft, logoDraft)}
                    className="px-4 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
                  >
                    Kaydet
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">
                  Yardımcı Ekip &amp; Vardiyalar (3D Sahada Çalışırlar)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {STAFF_CATALOG.map((st) => {
                    const hired = save.hiredStaff.includes(st.id);
                    return (
                      <div key={st.id} className="p-3.5 rounded-lg border border-slate-700 bg-slate-900/70 flex flex-col justify-between gap-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                              <div className="text-sm font-semibold text-white">{st.name}</div>
                            </div>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700">
                              {ZONE_LABELS[st.zone]}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400">{st.role}</div>
                        </div>
                        <button
                          type="button"
                          disabled={hired || save.coins < st.cost}
                          onClick={() => onHireStaff(st.id, st.cost)}
                          className={`py-1.5 rounded text-xs font-semibold cursor-pointer disabled:cursor-not-allowed ${
                            hired
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white'
                          }`}
                        >
                          {hired ? 'Sahada Çalışıyor' : `İşe Al (${st.cost} Coin)`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-amber-200 flex items-center gap-1.5">
                    <Award className="w-4 h-4" />
                    Prestij Yükseltmesi
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Seviye {PRESTIGE_LEVEL_REQ}+ olduğunuzda Prestij yaparak kalıcı +%15 temizlik gücü ve +5 Gem kazanın.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={save.level < PRESTIGE_LEVEL_REQ}
                  onClick={onPrestige}
                  className="px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
                >
                  Prestij Yap
                </button>
              </div>
            </div>
          )}

          {tab === 'collection' && (
            <div>
              {save.collection.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Henüz kayıp eşya bulunmadı. Havuz suyunu tahliye edip parlayan nesnelere tıklayın.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {save.collection.map((item) => (
                    <div key={item.id} className="p-3.5 rounded-lg border border-slate-700 bg-slate-900/70 flex flex-col justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-amber-300">{item.rarity} · x{item.count}</div>
                        <div className="text-sm font-semibold text-white">{item.name}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSellCollectionItem(item.id)}
                        className="py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-200 text-xs font-medium cursor-pointer"
                      >
                        1 Adet Sat (+{item.valueCoins} Coin)
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'workshop' && (
            <TechWorkshopPanel save={save} onComplete={onWorkshopComplete} />
          )}

          {tab === 'online' && (
            <div className="space-y-4">
              {/* Google Account Auth Banner */}
              <div className="p-4 rounded-xl border border-slate-700 bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {authUser ? `Hoş geldin, ${authUser.displayName || authUser.email}` : 'Çevrimiçi Odalar & Bulut Liderlik'}
                  </div>
                  <div className="text-xs text-slate-400">
                    {authUser
                      ? 'Firebase bulut senkronizasyonu aktif — arkadaşlarınla aynı odada temizlik yapabilirsin.'
                      : isFirebaseConfigured
                        ? 'Oda oluşturmak ve gerçek oyuncularla çevrimiçi oynamak için Google hesabınla giriş yap.'
                        : 'Çevrimiçi özellikler için Firebase ayarları eksik. Vercel ortam değişkenlerini tamamla.'}
                  </div>
                </div>
                {authUser ? (
                  <button
                    type="button"
                    disabled={onlineBusy || !isFirebaseConfigured}
                    onClick={async () => {
                      setOnlineBusy(true);
                      try {
                        await onGoogleSignOut();
                      } finally {
                        setOnlineBusy(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Çıkış Yap
                  </button>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={onlineBusy || !isFirebaseConfigured}
                      onClick={async () => {
                        setOnlineBusy(true);
                        setOnlineError(null);
                        try {
                          await onGoogleSignIn();
                        } catch (error) {
                          setOnlineError(error instanceof Error ? error.message : 'Google ile giriş tamamlanamadı.');
                        } finally {
                          setOnlineBusy(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      {isFirebaseConfigured ? 'Google ile Giriş Yap' : 'Firebase Ayarı Gerekli'}
                    </button>
                    <button
                      type="button"
                      disabled={onlineBusy || !isFirebaseConfigured}
                      onClick={async () => {
                        setOnlineBusy(true);
                        setOnlineError(null);
                        try {
                          await onGoogleSignInRedirect();
                        } catch (error) {
                          setOnlineError(error instanceof Error ? error.message : 'Google yönlendirmesi açılamadı.');
                        } finally {
                          setOnlineBusy(false);
                        }
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-600 text-slate-300 text-xs hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Pencere açılmazsa yönlendir
                    </button>
                  </div>
                )}
              </div>

              {onlineError && (
                <div className="px-3 py-2 rounded-lg border border-rose-500/50 bg-rose-500/10 text-xs text-rose-200">
                  {onlineError}
                </div>
              )}

              {/* Active Room Strip */}
              {(onlineRoom || (connected && roomId)) && (
                <div className="p-3.5 rounded-xl border border-emerald-500/45 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-emerald-300 font-semibold">
                      Aktif Oda: {onlineRoom ? `${onlineRoom.name} (${onlineRoom.roomId})` : roomId}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {MAPS[onlineRoom?.mapId ?? currentMapId]?.name} · {WEATHER_LABELS[onlineRoom?.weather ?? weather]}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLeaveOnlineRoom}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-600 hover:border-rose-400 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <DoorOpen className="w-3.5 h-3.5" />
                    Odadan Ayrıl
                  </button>
                </div>
              )}

              {/* Create New Online Room */}
              <div className="p-4 rounded-xl border border-slate-700 bg-slate-900/70 space-y-3">
                <div className="text-xs uppercase tracking-wider text-sky-300 font-semibold">Yeni Oda Oluştur</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    maxLength={40}
                    placeholder="Oda adı..."
                    className="px-3 py-2 rounded bg-slate-950 border border-slate-600 text-xs text-white"
                  />
                  <select
                    value={newRoomMap}
                    onChange={(e) => setNewRoomMap(e.target.value as MapId)}
                    className="px-3 py-2 rounded bg-slate-950 border border-slate-600 text-xs text-white"
                  >
                    {MAP_ORDER.map((mid) => (
                      <option key={mid} value={mid}>{MAPS[mid].name}</option>
                    ))}
                  </select>
                  <select
                    value={newRoomWeather}
                    onChange={(e) => setNewRoomWeather(e.target.value as WeatherId)}
                    className="px-3 py-2 rounded bg-slate-950 border border-slate-600 text-xs text-white"
                  >
                    {(['sunny', 'cloudy', 'rainy', 'storm'] as WeatherId[]).map((w) => (
                      <option key={w} value={w}>{WEATHER_LABELS[w]}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRoomPublic}
                      onChange={(e) => setNewRoomPublic(e.target.checked)}
                      className="rounded border-slate-600"
                    />
                    Herkese açık oda listesinde görünsün
                  </label>
                  <button
                    type="button"
                    disabled={!authUser || onlineBusy}
                    onClick={async () => {
                      setOnlineBusy(true);
                      setOnlineError(null);
                      try {
                        await onCreateOnlineRoom({
                          name: newRoomName,
                          mapId: newRoomMap,
                          weather: newRoomWeather,
                          isPublic: newRoomPublic,
                        });
                        await refreshOnlineLists();
                      } catch (e) {
                        setOnlineError(e instanceof Error ? e.message : 'Oda oluşturulamadı.');
                      } finally {
                        setOnlineBusy(false);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Odayı Oluştur
                  </button>
                </div>
              </div>

              {/* Join Room by Code */}
              <div className="p-4 rounded-xl border border-slate-700 bg-slate-900/70 flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[160px]">
                  <label htmlFor="online-room-input" className="block text-xs text-slate-400 mb-1">
                    Oda Kodu ile Katıl
                  </label>
                  <input
                    id="online-room-input"
                    value={roomDraft}
                    onChange={(e) => setRoomDraft(e.target.value.toUpperCase())}
                    maxLength={16}
                    className="w-full px-3 py-2 rounded bg-slate-950 border border-slate-600 text-sm font-mono-num text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={onlineBusy || !authUser}
                  onClick={() => void joinRoomSafely(sanitizeRoomCode(roomDraft), save.playerName)}
                  className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <Users className="w-4 h-4" />
                  Odaya Katıl
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs uppercase tracking-wider text-slate-400">Aktif Odalar</h3>
                    <button
                      type="button"
                      onClick={() => void refreshOnlineLists()}
                      className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Yenile
                    </button>
                  </div>
                  {authUser ? (
                    publicRooms.length === 0 ? (
                      <div className="text-xs text-slate-500 p-4 rounded-lg border border-slate-800">
                        Henüz açık oda yok. Yukarıdan yeni bir oda oluşturabilirsin.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {publicRooms.map((r) => (
                          <div key={r.roomId} className="p-3 rounded-lg border border-slate-700 bg-slate-900/70 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-white">
                                {r.name} <span className="font-mono-num text-[11px] text-sky-300">({r.roomId})</span>
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {MAPS[r.mapId]?.name} · %{r.progressPct} · {r.hostName}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={onlineBusy}
                              onClick={() => void joinRoomSafely(r.roomId, save.playerName)}
                              className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:bg-slate-700 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
                            >
                              Katıl
                            </button>
                          </div>
                        ))}
                      </div>
                    )
                  ) : activeRooms.length === 0 ? (
                    <div className="text-xs text-slate-500 p-4 rounded-lg border border-slate-800">
                      Bulut odalarını görmek için Google ile giriş yapın.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {activeRooms.map((r) => (
                        <div key={r.roomId} className="p-3 rounded-lg border border-slate-700 bg-slate-900/70 flex items-center justify-between">
                          <div>
                            <div className="font-mono-num text-sm text-white">{r.roomId}</div>
                            <div className="text-[11px] text-slate-400">{MAPS[r.mapId]?.name} · {r.players}/4 oyuncu</div>
                          </div>
                          <button
                            type="button"
                            disabled={onlineBusy}
                            onClick={() => void joinRoomSafely(r.roomId, save.playerName)}
                            className="px-3 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:bg-slate-700 text-white text-xs cursor-pointer disabled:cursor-not-allowed"
                          >
                            Katıl
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-amber-400" />
                    Liderlik Tablosu
                  </h3>
                  {leaderboard.length === 0 ? (
                    <div className="text-xs text-slate-500 p-4 rounded-lg border border-slate-800">
                      Henüz skor kaydedilmedi. İlk sözleşmeni tamamla!
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {leaderboard.map((entry, idx) => (
                        <div key={`${entry.playerName}-${idx}`} className="px-3 py-2 rounded-lg border border-slate-700/70 bg-slate-900/70 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-mono-num text-slate-400 mr-2">#{idx + 1}</span>
                            <span className="text-white font-semibold">{entry.playerName}</span>
                            <span className="text-slate-400 ml-1.5">· {entry.companyName}</span>
                          </div>
                          <span className="font-mono-num text-amber-300 font-semibold">{entry.score}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
