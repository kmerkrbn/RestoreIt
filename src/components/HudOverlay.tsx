import {
  Volume2,
  VolumeX,
  Pause,
  ShoppingBag,
  CheckCircle2,
  Droplets,
  Wrench,
  Lock,
  Bot,
  Camera,
  ListChecks,
  Check,
  Crosshair,
  X,
  User,
  Recycle,
  Clock,
  Wind,
  Cpu,
} from 'lucide-react';
import {
  CHEMICALS,
  DIRT_LABELS,
  DIRT_RECOMMENDED_CHEM,
  DIRT_RECOMMENDED_TOOL,
  MAPS,
  TOOL_ORDER,
  TOOLS,
} from '../game/catalog';
import { getXpProgress } from '../game/rules';
import type { HudSnapshot, ModalTab, PlayerSave, RewardPopupEvent, ToolId } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  save: PlayerSave;
  showHud: boolean;
  showDock: boolean;
  showChecklist: boolean;
  pumpPanelOpen: boolean;
  recyclePanelOpen: boolean;
  rewardPopups: RewardPopupEvent[];
  unclaimedAchievements: number;
  onToggleChecklist: () => void;
  onClosePumpPanel: () => void;
  onCloseRecyclePanel: () => void;
  onEmptyRecycleBin: (type: 'plastic' | 'organic') => void;
  onSelectTool: (tool: ToolId) => void;
  onToggleRobot: () => void;
  onWaterAction: (action: 'drain' | 'fill' | 'stop' | 'balance' | 'clean_filter' | 'repair_pump') => void;
  onOpenModal: (tab: ModalTab) => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onFinishContract: () => void;
}

const TOOL_ACCENTS: Record<ToolId, string> = {
  skimmer: '#0ea5e9',
  brush: '#10b981',
  sponge: '#eab308',
  vacuum: '#f97316',
  pressure: '#d97706',
  foam: '#bae6fd',
  chemical: '#a855f7',
  robot: '#22d3ee',
};

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function HudOverlay({
  hud,
  save,
  showHud,
  showDock,
  showChecklist,
  pumpPanelOpen,
  recyclePanelOpen,
  rewardPopups,
  unclaimedAchievements,
  onToggleChecklist,
  onClosePumpPanel,
  onCloseRecyclePanel,
  onEmptyRecycleBin,
  onSelectTool,
  onToggleRobot,
  onWaterAction,
  onOpenModal,
  onToggleCamera,
  onToggleMute,
  onPause,
  onFinishContract,
}: HudOverlayProps) {
  const map = MAPS[hud.mapId];
  const stats = hud.cleanStats;
  const xp = getXpProgress(save.xp);
  const isPool = hud.jobKind === 'pool';
  const activeDirtLabel = hud.aimDirtType ? DIRT_LABELS[hud.aimDirtType] : null;
  const activeDirtPct = Math.round(hud.aimDirtAmount * 100);
  const recToolId = hud.aimDirtType ? DIRT_RECOMMENDED_TOOL[hud.aimDirtType] : null;
  const recChemId = hud.aimDirtType ? DIRT_RECOMMENDED_CHEM[hud.aimDirtType] : null;
  const recTool = recToolId ? TOOLS[recToolId] : null;
  const recChem = recChemId ? CHEMICALS[recChemId] : null;

  const basketTotal = hud.basket.plastic + hud.basket.organic;
  const basketFull = basketTotal >= hud.basket.max;
  const basketNearFull = basketTotal >= Math.floor(hud.basket.max * 0.8);

  const phGood = hud.water.ph >= map.targetPhMin && hud.water.ph <= map.targetPhMax;
  const waterOk = !isPool || (hud.water.level >= 0.85 && phGood);
  const mechOk = !isPool || (hud.water.filterHealth >= 85 && hud.water.pumpHealth >= 85);
  const debrisOk = stats.debrisPct >= 90;
  const surfaceOk = stats.surfacePct >= 92;
  const assetCleanPct = stats.assetPct ?? 100;
  const assetTaskLabel = hud.jobKind === 'car'
    ? 'Aracın kaporta ve kabini'
    : hud.jobKind === 'camper'
      ? 'Karavanın dış yüzeyi'
      : 'Villa cephesi';

  const tasks = [
    {
      id: 'debris',
      label: 'Atık Topla',
      detail: `${stats.debrisCleared}/${stats.debrisTotal}`,
      pct: stats.debrisPct,
      done: debrisOk,
    },
    {
      id: 'surface',
      label: isPool ? 'Yüzey Temizle' : 'Alanı Yıka',
      detail: `T:%${stats.floorPct} D:%${stats.wallPct}`,
      pct: stats.surfacePct,
      done: surfaceOk,
    },
    ...(isPool
      ? [
          {
            id: 'water',
            label: 'Su & pH Dengele',
            detail: `pH ${hud.water.ph.toFixed(1)}`,
            pct: Math.round((Math.min(1, hud.water.level / 0.85) * 0.55 + (phGood ? 0.45 : 0.15)) * 100),
            done: waterOk,
          },
          {
            id: 'mech',
            label: 'Filtre & Pompa',
            detail: `%${Math.round(hud.water.filterHealth)} / %${Math.round(hud.water.pumpHealth)}`,
            pct: Math.round((hud.water.filterHealth + hud.water.pumpHealth) / 2),
            done: mechOk,
          },
        ]
      : [
          {
            id: 'asset',
            label: assetTaskLabel,
            detail: `%${assetCleanPct}`,
            pct: assetCleanPct,
            done: assetCleanPct >= 90,
          },
        ]),
  ];

  // Minimal cinematic mode (toggled with H)
  if (!showHud) {
    return (
      <div className="fixed inset-0 z-10 pointer-events-none flex items-end justify-center pb-3 select-none">
        <div
          className="px-3 py-1 rounded text-[11px] text-slate-200/80 border border-slate-600/40"
          style={{ backgroundColor: 'rgba(11, 22, 34, 0.72)' }}
        >
          [H] Arayüzü Göster
        </div>
      </div>
    );
  }

  const targetHint =
    hud.aimTargetKind === 'lost'
      ? hud.aimOutOfRange
        ? 'Çok uzakta — Kayıp eşya'
        : 'Sol Tık: Kayıp eşyayı al'
      : hud.aimTargetKind === 'debris_float'
      ? hud.aimOutOfRange
        ? 'Çok uzakta — Yüzen atık'
        : basketFull
        ? 'Sepet dolu! Geri dönüşüme git'
        : hud.activeTool === 'skimmer'
        ? 'Sol Tık: Tek tek al'
        : '[1] Kepçe gerekli'
      : hud.aimTargetKind === 'debris_sunk'
      ? hud.aimOutOfRange
        ? 'Çok uzakta — Batık atık'
        : basketFull
        ? 'Sepet dolu! Geri dönüşüme git'
        : hud.activeTool === 'vacuum' || (hud.activeTool === 'skimmer' && hud.water.level <= 0.35)
        ? 'Sol Tık: Tek tek al'
        : '[4] Vakum gerekli'
      : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2 md:p-4 select-none">
      {/* Subtle dynamic motion-blur vignette during fast camera whip */}
      {hud.motionBlurAmount > 0.08 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-75"
          style={{
            opacity: Math.min(0.45, hud.motionBlurAmount * 0.42),
            background:
              'radial-gradient(ellipse at center, transparent 54%, rgba(6, 16, 28, 0.7) 100%)',
          }}
        />
      )}

      {/* Floating Reward Popups */}
      <div className="fixed left-1/2 top-[38%] pointer-events-none z-20">
        {rewardPopups.map((p) => (
          <div
            key={p.id}
            className={`reward-popup absolute left-0 top-0 whitespace-nowrap font-mono-num text-xs font-semibold px-2.5 py-0.5 rounded border shadow-lg ${
              p.tone === 'coin'
                ? 'text-amber-200 border-amber-400/50'
                : p.tone === 'gem'
                ? 'text-sky-200 border-sky-400/60'
                : p.tone === 'xp'
                ? 'text-emerald-200 border-emerald-400/50'
                : 'text-white border-slate-400/50'
            }`}
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.9)' }}
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* First-Person Precision Crosshair — dot strictly pinned at (0,0) center */}
      {hud.cameraMode === 'first' && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div className="relative w-7 h-7 flex items-center justify-center">
            <span
              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                hud.aimOutOfRange
                  ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.95)]'
                  : targetHint || activeDirtLabel
                  ? 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.95)]'
                  : 'bg-white/95 shadow-[0_0_6px_rgba(14,165,233,0.95)]'
              }`}
            />
            <span
              className={`absolute inset-0 rounded-full border transition-colors ${
                hud.aimOutOfRange
                  ? 'border-rose-400/80'
                  : targetHint || activeDirtLabel
                  ? 'border-amber-300/80 scale-110'
                  : 'border-sky-300/65'
              }`}
            />
            <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 flex flex-col items-center gap-1">
              {targetHint ? (
                <div
                  className={`px-2.5 py-0.5 rounded text-[10px] whitespace-nowrap border shadow-lg ${
                    hud.aimOutOfRange
                      ? 'text-rose-200 border-rose-500/50'
                      : 'text-sky-100 border-sky-400/50'
                  }`}
                  style={{ backgroundColor: 'rgba(11, 22, 34, 0.9)' }}
                >
                  {targetHint}
                </div>
              ) : hud.aimOutOfRange && activeDirtLabel ? (
                <div
                  className="px-2.5 py-0.5 rounded text-[10px] text-rose-200 border border-rose-500/50 whitespace-nowrap shadow-lg"
                  style={{ backgroundColor: 'rgba(11, 22, 34, 0.9)' }}
                >
                  Menzil dışında · sınır {TOOLS[hud.activeTool].maxReach.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m
                </div>
              ) : activeDirtLabel && activeDirtPct > 4 ? (
                <div
                  className="px-2.5 py-0.5 rounded text-[10px] text-amber-100 border border-amber-400/45 whitespace-nowrap flex items-center gap-2 shadow-lg"
                  style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
                >
                  <span className="font-semibold">
                    {activeDirtLabel} <span className="font-mono-num">%{activeDirtPct}</span>
                  </span>
                  {recTool && (
                    <span className="text-sky-300 border-l border-slate-600/80 pl-2">
                      [{recTool.key}] {recTool.name.split(' ')[0]}
                      {recChem && recChem.id !== 'none' ? ` · ${recChem.name.split(' ')[0]}` : ''}
                    </span>
                  )}
                </div>
              ) : null}
              {!hud.pointerLocked && !pumpPanelOpen && !recyclePanelOpen && (
                <div
                  className="hidden md:flex px-2 py-0.5 rounded text-[10px] text-slate-200/90 border border-slate-500/35 whitespace-nowrap items-center gap-1"
                  style={{ backgroundColor: 'rgba(11, 22, 34, 0.72)' }}
                >
                  <Crosshair className="w-3 h-3 text-sky-400" />
                  Sol tık: iş yap · E: yakındakini al · sağ tık sürükle: bakış
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top Row — Ultra-Clean Minimal Perimeter */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Compact Numeric Strip */}
        <div className="flex flex-col items-start gap-2">
          <div
            className="pointer-events-auto rounded-lg px-2.5 md:px-3.5 py-1.5 border border-slate-600/45 shadow-lg flex flex-wrap items-center gap-2.5 md:gap-3.5 max-w-[66vw] md:max-w-none"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
          >
            <span
              className="font-display text-xl md:text-3xl font-bold leading-none tabular-nums text-sky-400"
              data-testid="hud-progress"
            >
              %{stats.overallPct}
            </span>
            <div className="h-5 w-px bg-slate-700/80 hidden sm:block" aria-hidden="true" />
            <div className="flex items-center gap-2 md:gap-3 text-[11px] md:text-xs font-mono-num">
              <span className="text-amber-300 font-semibold" data-testid="hud-coins">
                {Math.round(save.coins)} <span className="text-[10px] text-slate-400 font-sans font-normal hidden sm:inline">Coin</span>
              </span>
              <span className="text-sky-300 font-semibold">
                {save.gems} <span className="text-[10px] text-slate-400 font-sans font-normal hidden sm:inline">Gem</span>
              </span>
              <span className="text-emerald-300 font-semibold hidden sm:inline">
                Sv.{xp.level}
              </span>
              <span
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] ${
                  basketFull
                    ? 'border-rose-400/70 bg-rose-500/20 text-rose-200 font-semibold'
                    : basketNearFull
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : 'border-slate-700/70 bg-slate-900/70 text-slate-300'
                }`}
                title="Geri dönüşüm sepeti (Plastik + Organik)"
              >
                <Recycle className="w-3 h-3" />
                {basketTotal}/{hud.basket.max}
              </span>
            </div>
          </div>

          {hud.weather === 'storm' && (
            <div
              className="px-2.5 py-1 rounded-md border border-amber-400/55 text-[11px] text-amber-200 flex items-center gap-1.5 shadow-lg"
              style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
            >
              <Wind className="w-3.5 h-3.5 text-amber-300" />
              Fırtına: Rüzgâr atıkları sürüklüyor
            </div>
          )}

          {hud.activeStoryTitle && hud.storyTimeLeft !== null && (
            <div
              className={`px-3 py-1 rounded-md border text-[11px] flex items-center gap-2 shadow-lg ${
                hud.storyTimeLeft <= 60
                  ? 'border-rose-400/75 text-rose-100'
                  : 'border-amber-400/60 text-amber-100'
              }`}
              style={{ backgroundColor: 'rgba(11, 22, 34, 0.9)' }}
            >
              <Clock className={`w-3.5 h-3.5 ${hud.storyTimeLeft <= 60 ? 'text-rose-400' : 'text-amber-300'}`} />
              <span className="font-semibold truncate max-w-[160px]">{hud.activeStoryTitle}</span>
              <span className="font-mono-num font-bold">{formatTimer(hud.storyTimeLeft)}</span>
            </div>
          )}

          {/* Collapsible Live Task Checklist (default collapsed, toggled via F) */}
          {showChecklist && (
            <div
              className="pointer-events-auto w-56 rounded-xl border border-slate-600/45 px-3 py-2.5 shadow-lg space-y-2"
              style={{ backgroundColor: 'rgba(11, 22, 34, 0.9)' }}
              aria-label="Görev Kontrol Listesi"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-200 font-semibold">
                <span className="flex items-center gap-1.5">
                  <ListChecks className="w-3.5 h-3.5 text-sky-400" />
                  Görev Adımları
                </span>
                <button
                  type="button"
                  onClick={onToggleChecklist}
                  className="font-mono-num text-[10px] text-slate-400 hover:text-white cursor-pointer"
                >
                  [F]
                </button>
              </div>
              <div className="space-y-1.5">
                {tasks.map((task) => (
                  <div key={task.id} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`flex items-center gap-1.5 ${task.done ? 'text-emerald-300' : 'text-slate-200'}`}>
                        {task.done ? (
                          <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : (
                          <span className="w-3 h-3 rounded-sm border border-slate-500 shrink-0" />
                        )}
                        {task.label}
                      </span>
                      <span className="font-mono-num text-[10px] text-slate-400">{task.detail}</span>
                    </div>
                    <div className="h-1 w-full rounded bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${
                          task.done ? 'bg-emerald-400' : 'bg-sky-400'
                        }`}
                        style={{ width: `${Math.max(4, Math.min(100, task.pct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Minimal Action Icons (No Minimap!) */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {stats.readyToFinish && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onFinishContract();
              }}
              className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              Teslim Et
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            aria-label="Kamera Görünümü Değiştir"
            title="Kamera (V)"
            className="h-9 px-2.5 rounded-lg border border-slate-600/45 flex items-center gap-1.5 text-xs text-slate-200 hover:text-white hover:border-sky-400 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline font-mono-num text-[11px]">
              {hud.cameraMode === 'first' ? '1.Ş' : '3.Ş'}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenModal('character');
            }}
            aria-label="Karakter Özelleştirme"
            title="Karakter (C)"
            className="w-9 h-9 rounded-lg border border-slate-600/45 flex items-center justify-center text-slate-200 hover:text-white hover:border-sky-400 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
          >
            <User className="w-4 h-4 text-sky-300" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenModal('shop');
            }}
            aria-label="Garaj ve Yönetim"
            title="Garaj & Yönetim (B)"
            className="relative h-9 px-2.5 rounded-lg border border-slate-600/45 flex items-center gap-1.5 text-xs text-slate-200 hover:text-white hover:border-sky-400 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
          >
            <ShoppingBag className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden sm:inline">Garaj</span>
            {(hud.canAffordUpgrade || unclaimedAchievements > 0) && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenModal('workshop');
            }}
            aria-label="PC ve Sunucu Atölyesi"
            title="PC & Sunucu Atölyesi"
            className="relative h-9 px-2.5 rounded-lg border border-cyan-500/35 flex items-center gap-1.5 text-xs text-cyan-100 hover:text-white hover:border-cyan-300 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(8, 30, 42, 0.9)' }}
          >
            <Cpu className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">Atölye</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={save.muted ? 'Sesi Aç' : 'Sesi Kapat'}
            title="Ses (M)"
            className="w-9 h-9 rounded-lg border border-slate-600/45 flex items-center justify-center text-slate-200 hover:text-white hover:border-sky-400 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
          >
            {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Duraklat"
            title="Duraklat (Esc)"
            className="w-9 h-9 rounded-lg border border-slate-600/45 flex items-center justify-center text-slate-200 hover:text-white hover:border-sky-400 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Transient Toast Notification */}
      {hud.toast && (
        <div className="self-center -mt-auto mb-auto pt-3 pointer-events-none">
          <div
            className="px-4 py-1.5 rounded-lg border border-sky-400/50 text-xs font-medium text-sky-50 shadow-lg"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.92)' }}
          >
            {hud.toast}
          </div>
        </div>
      )}

      {/* Contextual Physical Pump Station Panel — only appears on pool maps near Pump Station & pressing E */}
      {isPool && hud.nearPump && !pumpPanelOpen && (
        <div className="self-center mb-2 pointer-events-none">
          <div
            className="px-4 py-1.5 rounded-md border border-sky-400/60 text-xs text-sky-100 shadow-lg"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.92)' }}
          >
            Pompa İstasyonu · <span className="font-semibold text-amber-300">[E]</span> Kontrol Paneli
          </div>
        </div>
      )}

      {/* Contextual Recycling Station Prompt */}
      {hud.nearRecycle && !recyclePanelOpen && !pumpPanelOpen && (
        <div className="self-center mb-2 pointer-events-none">
          <div
            className="px-4 py-1.5 rounded-md border border-emerald-400/65 text-xs text-emerald-100 shadow-lg"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.92)' }}
          >
            Geri Dönüşüm ({basketTotal}/{hud.basket.max}) · <span className="font-semibold text-amber-300">[E]</span> Ayrıştır &amp; Boşalt
          </div>
        </div>
      )}

      {recyclePanelOpen && hud.nearRecycle && (
        <div className="fixed inset-0 z-20 flex items-center justify-center pointer-events-none p-4">
          <div
            className="pointer-events-auto w-full max-w-sm rounded-xl border border-emerald-500/55 p-4 shadow-2xl space-y-3"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.96)' }}
            role="dialog"
            aria-label="Geri Dönüşüm İstasyonu"
          >
            <div className="flex items-center justify-between border-b border-slate-700/70 pb-2">
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <Recycle className="w-4 h-4 text-emerald-400" />
                Geri Dönüşüm İstasyonu
              </div>
              <button
                type="button"
                onClick={onCloseRecyclePanel}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Plastik ve organik atıkları ayrı konteynerlere boşaltarak ekstra bahşiş Coin ve XP kazanın.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={hud.basket.plastic <= 0}
                onClick={() => onEmptyRecycleBin('plastic')}
                className="p-3 rounded-lg border border-sky-400/55 bg-sky-500/15 hover:bg-sky-500/25 disabled:border-slate-700 disabled:bg-slate-900 disabled:text-slate-500 text-left cursor-pointer disabled:cursor-not-allowed"
              >
                <div className="text-xs font-semibold text-sky-200">Plastik Kutusu</div>
                <div className="font-mono-num text-lg font-bold text-white">{hud.basket.plastic} adet</div>
                <div className="text-[10px] text-emerald-300">+{hud.basket.plastic * 3} Coin bahşiş</div>
              </button>
              <button
                type="button"
                disabled={hud.basket.organic <= 0}
                onClick={() => onEmptyRecycleBin('organic')}
                className="p-3 rounded-lg border border-emerald-400/55 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:border-slate-700 disabled:bg-slate-900 disabled:text-slate-500 text-left cursor-pointer disabled:cursor-not-allowed"
              >
                <div className="text-xs font-semibold text-emerald-200">Organik Kutusu</div>
                <div className="font-mono-num text-lg font-bold text-white">{hud.basket.organic} adet</div>
                <div className="text-[10px] text-emerald-300">+{hud.basket.organic * 2} Coin bahşiş</div>
              </button>
            </div>
          </div>
        </div>
      )}

      {isPool && pumpPanelOpen && hud.nearPump && (
        <div className="fixed inset-0 z-20 flex items-center justify-center pointer-events-none p-4">
          <div
            className="pointer-events-auto w-full max-w-sm rounded-xl border border-sky-500/55 p-4 shadow-2xl space-y-3"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.96)' }}
            role="dialog"
            aria-label="Pompa İstasyonu Kontrol Paneli"
          >
            <div className="flex items-center justify-between border-b border-slate-700/70 pb-2">
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <Droplets className="w-4 h-4 text-sky-400" />
                Pompa İstasyonu
              </div>
              <button
                type="button"
                onClick={onClosePumpPanel}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
              <div className="rounded bg-slate-900/80 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400 font-sans">Su Seviyesi</div>
                <div className="text-sky-300 font-semibold">%{Math.round(hud.water.level * 100)}</div>
              </div>
              <div className="rounded bg-slate-900/80 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400 font-sans">Bulanıklık</div>
                <div className="text-amber-300 font-semibold">%{Math.round(hud.water.turbidity * 100)}</div>
              </div>
              <div className="rounded bg-slate-900/80 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400 font-sans">pH / Klor</div>
                <div className={phGood ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                  {hud.water.ph.toFixed(1)} / {Math.round(hud.water.chlorine)}
                </div>
              </div>
              <div className="rounded bg-slate-900/80 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400 font-sans">Filtre / Pompa</div>
                <div className={mechOk ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                  %{Math.round(hud.water.filterHealth)} / %{Math.round(hud.water.pumpHealth)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onWaterAction(hud.water.draining ? 'stop' : 'drain')}
                className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  hud.water.draining
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {hud.water.draining ? 'Tahliyeyi Durdur' : 'Suyu Tahliye Et'}
              </button>
              <button
                type="button"
                onClick={() => onWaterAction(hud.water.filling ? 'stop' : 'fill')}
                className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  hud.water.filling
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                {hud.water.filling ? 'Dolumu Durdur' : 'Havuzu Doldur'}
              </button>
              <button
                type="button"
                onClick={() => onWaterAction('balance')}
                className="py-2 rounded-lg text-xs font-semibold bg-sky-600/85 hover:bg-sky-500 text-white cursor-pointer flex items-center justify-center gap-1"
              >
                <Droplets className="w-3.5 h-3.5" />
                Su Dengele
              </button>
              <button
                type="button"
                onClick={() => onWaterAction(hud.water.filterHealth < hud.water.pumpHealth ? 'clean_filter' : 'repair_pump')}
                className="py-2 rounded-lg text-xs font-semibold bg-amber-600/85 hover:bg-amber-500 text-white cursor-pointer flex items-center justify-center gap-1"
              >
                <Wrench className="w-3.5 h-3.5" />
                {hud.water.filterHealth < 95 ? 'Filtre Temizle' : 'Pompa Onar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Slim Tool Strip (T/Tab toggles) + Quiet Hotkey Line */}
      <div className="flex flex-col items-center gap-1.5 pointer-events-none w-full">
        {showDock && (
          <div
            className="pointer-events-auto rounded-xl border border-slate-600/45 p-1 md:p-1.5 shadow-2xl max-w-full overflow-x-auto"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.88)' }}
          >
            <div className="flex sm:grid sm:grid-cols-8 gap-1 min-w-max sm:min-w-0">
              {TOOL_ORDER.map((toolId) => {
                const def = TOOLS[toolId];
                const state = save.tools[toolId];
                const unlocked = state?.unlocked ?? false;
                const active = hud.activeTool === toolId;
                const dur = Math.round(state?.durability ?? 100);
                const recommended = recToolId === toolId && hud.cameraMode === 'first';
                const accent = TOOL_ACCENTS[toolId];

                return (
                  <button
                    key={toolId}
                    type="button"
                    onClick={() => {
                      if (!unlocked) {
                        onOpenModal('shop');
                        return;
                      }
                      if (toolId === 'robot') {
                        onToggleRobot();
                      }
                      onSelectTool(toolId);
                    }}
                    title={`${def.name} — ${def.role} (Menzil: ${def.maxReach}m)`}
                    className={`relative rounded-lg px-2 py-1 min-w-[66px] sm:min-w-[74px] text-left transition-colors cursor-pointer border ${
                      active
                        ? 'bg-slate-800/95 border-white/80 text-white'
                        : recommended && unlocked
                        ? 'bg-amber-500/15 border-amber-400/75 text-amber-100'
                        : unlocked
                        ? 'bg-slate-900/75 border-slate-700/65 text-slate-200 hover:border-slate-500'
                        : 'bg-slate-950/60 border-slate-800 text-slate-500 hover:border-amber-500/50'
                    }`}
                  >
                    <span
                      className="block h-0.5 w-full rounded-full mb-1"
                      style={{ backgroundColor: unlocked ? accent : '#334155' }}
                    />
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono-num text-[9px] text-slate-400">{def.key}</span>
                      {!unlocked ? (
                        <Lock className="w-2.5 h-2.5 text-amber-400/80" />
                      ) : toolId === 'robot' ? (
                        <Bot className={`w-3 h-3 ${hud.robotActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                      ) : (
                        <span className="font-mono-num text-[9px] text-slate-400">Sv.{state.level}</span>
                      )}
                    </div>
                    <div className="text-[11px] font-semibold truncate leading-tight">{def.name.split(' ')[0]}</div>
                    <div className="mt-1 h-0.5 w-full rounded bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full ${
                          !unlocked
                            ? 'bg-slate-700'
                            : dur < 25
                            ? 'bg-rose-500'
                            : dur < 60
                            ? 'bg-amber-400'
                            : 'bg-sky-400'
                        }`}
                        style={{ width: unlocked ? `${dur}%` : '0%' }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          className="hidden md:block px-3 py-0.5 rounded border border-slate-600/35 text-[10px] text-slate-200/95 tracking-wide"
          style={{ backgroundColor: 'rgba(11, 22, 34, 0.72)' }}
        >
          [B] Garaj · [C] Karakter · [J] Sözleşme · [T] Araçlar · [F] Görev · [G] Selam · [H] Arayüz · [E] Etkileşim
        </div>
      </div>
    </div>
  );
}
