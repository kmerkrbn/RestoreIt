import { Star, RotateCcw, Play, ArrowRight, Eye, Volume2, VolumeX } from 'lucide-react';
import type { CompletionSummary } from '../game/types';

interface PauseModalProps {
  muted: boolean;
  mouseSensitivity: number;
  invertY: boolean;
  onToggleMute: () => void;
  onChangeSensitivity: (val: number) => void;
  onToggleInvertY: () => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({
  muted,
  mouseSensitivity,
  invertY,
  onToggleMute,
  onChangeSensitivity,
  onToggleInvertY,
  onResume,
  onRestart,
  onTitle,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 13, 22, 0.76)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Oyun Duraklatıldı"
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-600/60 p-6 shadow-2xl space-y-5"
        style={{ backgroundColor: 'rgba(11, 22, 34, 0.97)' }}
      >
        <div className="text-center">
          <h2 className="font-display text-3xl font-bold text-white tracking-wide">
            DURAKLATILDI
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Kamera ve ses ayarlarını buradan düzenleyebilirsiniz.
          </p>
        </div>

        {/* Settings panel */}
        <div className="rounded-lg p-3.5 border border-slate-700/70 bg-slate-900/75 space-y-3">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="pause-sens" className="text-slate-300">
                Fare Hassasiyeti
              </label>
              <span className="font-mono-num text-sky-300">{mouseSensitivity.toFixed(1)}x</span>
            </div>
            <input
              id="pause-sens"
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={mouseSensitivity}
              onChange={(e) => onChangeSensitivity(Number(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onToggleInvertY}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                invertY
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white'
              }`}
            >
              Y Ekseni Ters: {invertY ? 'Açık' : 'Kapalı'}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className={`flex-1 py-2 px-3 rounded-md text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                muted
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white'
              }`}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {muted ? 'Ses Kapalı' : 'Ses Açık'}
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Devam Et
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Havuzu Yeniden Başlat
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300 font-medium text-sm cursor-pointer"
          >
            Ana Menü
          </button>
        </div>
      </div>
    </div>
  );
}

interface VictoryModalProps {
  summary: CompletionSummary;
  showcaseMode: 'before' | 'after';
  onToggleShowcase: (mode: 'before' | 'after') => void;
  onNextContract: () => void;
  onReplay: () => void;
}

export function VictoryModal({
  summary,
  showcaseMode,
  onToggleShowcase,
  onNextContract,
  onReplay,
}: VictoryModalProps) {
  return (
    <div className="fixed inset-0 z-40 pointer-events-none flex flex-col justify-between p-5">
      {/* Top Before / After Live Camera Switch */}
      <div className="self-center pointer-events-auto flex items-center gap-1 p-1 rounded-lg border border-slate-600/60" style={{ backgroundColor: 'rgba(11, 22, 34, 0.92)' }}>
        <button
          type="button"
          onClick={() => onToggleShowcase('before')}
          className={`px-4 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            showcaseMode === 'before' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Öncesi (Kirli)
        </button>
        <button
          type="button"
          onClick={() => onToggleShowcase('after')}
          className={`px-4 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            showcaseMode === 'after' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Sonrası (Restore)
        </button>
      </div>

      {/* Bottom Compact Summary Card so the 3D pool transformation shines above */}
      <div
        className="self-center pointer-events-auto w-full max-w-2xl rounded-xl border border-slate-600/60 p-5 shadow-2xl"
        style={{ backgroundColor: 'rgba(11, 22, 34, 0.94)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Sözleşme Tamamlandı"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <div className="text-xs text-emerald-400 font-medium">Sözleşme Tamamlandı · {summary.client}</div>
            <h2 className="font-display text-3xl font-bold text-white leading-tight">{summary.mapName}</h2>
          </div>
          <div className="flex items-center gap-1">
            {[1, 2, 3].map((i) => (
              <Star
                key={i}
                className={`w-6 h-6 ${i <= summary.stars ? 'text-amber-400 fill-amber-400' : 'text-slate-600'}`}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-center">
          <div className="rounded-lg bg-slate-900/90 p-2.5 border border-slate-800">
            <div className="text-[10px] text-slate-400 uppercase">Temizlik</div>
            <div className="font-display text-2xl font-bold text-sky-400 tabular-nums">%{summary.overallPct}</div>
          </div>
          <div className="rounded-lg bg-slate-900/90 p-2.5 border border-slate-800">
            <div className="text-[10px] text-slate-400 uppercase">Su Kalitesi</div>
            <div className="font-display text-2xl font-bold text-emerald-400 tabular-nums">%{summary.waterQualityPct}</div>
          </div>
          <div className="rounded-lg bg-slate-900/90 p-2.5 border border-slate-800">
            <div className="text-[10px] text-slate-400 uppercase">Coin Ödülü</div>
            <div className="font-display text-2xl font-bold text-amber-300 tabular-nums">+{summary.rewardCoins}</div>
          </div>
          <div className="rounded-lg bg-slate-900/90 p-2.5 border border-slate-800">
            <div className="text-[10px] text-slate-400 uppercase">Gem &amp; Süre</div>
            <div className="font-display text-2xl font-bold text-slate-100 tabular-nums">
              +{summary.rewardGems} · {Math.max(1, Math.round(summary.elapsedSec))}s
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
          <div className="text-xs text-slate-400 font-mono-num">
            Atık: {summary.debrisCleared} · Hazine: {summary.lostFound} · +{summary.xpGained} XP
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onReplay}
              className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold cursor-pointer"
            >
              Tekrar Temizle
            </button>
            <button
              type="button"
              data-start="true"
              onClick={onNextContract}
              className="px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              Yeni Sözleşme
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
