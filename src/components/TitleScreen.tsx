import { useState } from 'react';
import { Users, Play, LogIn, Plus } from 'lucide-react';
import { MAP_ORDER, MAPS } from '../game/catalog';
import { sanitizeRoomCode } from '../game/rules';
import type { MapId } from '../game/types';

interface TitleScreenProps {
  companyName: string;
  playerName: string;
  level: number;
  coins: number;
  completedContracts: number;
  unlockedMaps: MapId[];
  selectedMap: MapId;
  onSelectMap: (mapId: MapId) => void;
  firebaseConfigured: boolean;
  signedInName: string | null;
  onStartSolo: (mapId: MapId) => void;
  onJoinOnline: (roomId: string, playerName: string) => Promise<void>;
  onCreateOnline: (playerName: string, mapId: MapId) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignInRedirect: () => Promise<void>;
}

export function TitleScreen({
  companyName,
  playerName: initialPlayerName,
  level,
  coins,
  completedContracts,
  unlockedMaps,
  selectedMap,
  onSelectMap,
  firebaseConfigured,
  signedInName,
  onStartSolo,
  onJoinOnline,
  onCreateOnline,
  onGoogleSignIn,
  onGoogleSignInRedirect,
}: TitleScreenProps) {
  const [showOnline, setShowOnline] = useState(false);
  const [roomInput, setRoomInput] = useState('');
  const [nameInput, setNameInput] = useState(initialPlayerName || 'Kaptan');
  const [onlineAction, setOnlineAction] = useState<'sign-in' | 'join' | 'create' | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  const runOnlineAction = async (kind: 'sign-in' | 'join' | 'create', action: () => Promise<void>) => {
    setOnlineAction(kind);
    setOnlineError(null);
    try {
      await action();
    } catch (error) {
      setOnlineError(error instanceof Error ? error.message : 'Çevrimiçi işlem tamamlanamadı.');
    } finally {
      setOnlineAction(null);
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomInput.trim()) {
      setOnlineError('Katılmak için oda kodunu yaz.');
      return;
    }
    void runOnlineAction('join', () => onJoinOnline(sanitizeRoomCode(roomInput), nameInput.trim() || 'Kaptan'));
  };

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(100deg, rgba(8,19,31,0.88) 0%, rgba(8,19,31,0.58) 38%, rgba(8,19,31,0.08) 70%, rgba(8,19,31,0.18) 100%)',
      }}
    >
      {/* Top quiet brand line with unboxed career progress */}
      <div className="px-8 pt-7 md:px-14 md:pt-10 flex flex-wrap items-center justify-between gap-4">
        <span className="text-xs font-medium tracking-widest text-sky-200/85 uppercase">
          {companyName}
        </span>
        <span className="text-xs text-slate-200/80 font-mono-num">
          Sv.{level} · {completedContracts} Sözleşme · {Math.round(coins)} Coin
        </span>
      </div>

      {/* Main Left-Third Lockup over Calm Negative Space */}
      <div className="px-8 md:px-14 max-w-xl pointer-events-auto">
        <svg
          viewBox="0 0 460 116"
          className="w-full max-w-[400px] h-auto mb-4"
          role="img"
          aria-label="RESTORE IT!"
        >
          {/* Stylized architectural water droplet crest */}
          <g transform="translate(4, 14)">
            <path
              d="M36 4 C36 4 6 44 6 64 C6 81 19.5 94 36 94 C52.5 94 66 81 66 64 C66 44 36 4 36 4 Z"
              fill="#0ea5e9"
              stroke="#e0f2fe"
              strokeWidth="3"
            />
            <path
              d="M16 66 C23 58 31 58 36 64 C41 70 49 70 56 62"
              fill="none"
              stroke="#f8fafc"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M21 77 C27 72 32 72 36 76 C40 80 46 80 51 75"
              fill="none"
              stroke="#bae6fd"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="27" cy="40" r="4" fill="#e0f2fe" opacity="0.85" />
          </g>
          {/* Wordmark */}
          <text
            x="88"
            y="68"
            fill="#f8fafc"
            style={{
              fontFamily: "'Barlow Condensed', system-ui, sans-serif",
              fontWeight: 800,
              fontSize: '64px',
              letterSpacing: '0.02em',
            }}
          >
            RESTORE IT!
          </text>
          <line x1="90" y1="81" x2="368" y2="81" stroke="#38bdf8" strokeWidth="3" />
          <text
            x="90"
            y="102"
            fill="#cbd5e1"
            style={{
              fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
              fontWeight: 500,
              fontSize: '15px',
              letterSpacing: '0.04em',
            }}
          >
            3D Havuz Temizleme ve Restorasyon
          </text>
        </svg>

        <div className="mt-5 max-w-sm rounded-xl border border-slate-400/25 bg-slate-950/75 p-4 shadow-xl backdrop-blur-md">
          <label htmlFor="title-map" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-sky-200">
            Harita seç
          </label>
          <select
            id="title-map"
            value={selectedMap}
            onChange={(e) => onSelectMap(e.target.value as MapId)}
            className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2.5 text-sm font-medium text-white outline-none focus:border-sky-400"
          >
            {MAP_ORDER.map((mapId) => {
              const map = MAPS[mapId];
              const locked = level < map.requiredLevel && !unlockedMaps.includes(mapId);
              return (
                <option key={mapId} value={mapId} disabled={locked}>
                  {map.name} · {map.difficulty}{locked ? ` · Sv.${map.requiredLevel} gerekli` : ''}
                </option>
              );
            })}
          </select>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-300">{MAPS[selectedMap].subtitle}</p>
        </div>

        {!showOnline ? (
          <div className="flex flex-wrap items-center gap-3 mt-6">
            <button
              type="button"
              data-start="true"
              onClick={() => onStartSolo(selectedMap)}
              className="flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-slate-950 font-semibold text-base transition-colors cursor-pointer whitespace-nowrap shadow-lg"
            >
              <Play className="w-5 h-5 fill-current" />
              Başla
            </button>
            <button
              type="button"
              onClick={() => setShowOnline(true)}
              className="flex items-center gap-2 px-5 py-3.5 rounded-lg text-slate-100 font-medium text-base border border-slate-400/40 hover:border-sky-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(15, 27, 42, 0.85)' }}
            >
              <Users className="w-4 h-4" />
              Çevrimiçi Oda
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleJoin}
            className="mt-5 p-5 rounded-xl border border-slate-600/60 max-w-sm space-y-3"
            style={{ backgroundColor: 'rgba(11, 22, 34, 0.94)' }}
          >
            <div className="text-sm font-semibold text-white">Arkadaşlarınla aynı haritada oyna</div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/80 p-3 text-xs text-slate-300">
              {signedInName
                ? `Google hesabı bağlı: ${signedInName}`
                : firebaseConfigured
                  ? 'Gerçek oda bağlantısı için önce Google hesabınla giriş yap.'
                  : 'Çevrimiçi oyun kapalı; Firebase ayarları eksik.'}
            </div>
            {!signedInName && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!firebaseConfigured || onlineAction !== null}
                  onClick={() => void runOnlineAction('sign-in', onGoogleSignIn)}
                  className="flex-1 rounded-lg border border-sky-400/40 bg-sky-400/10 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-400/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogIn className="mr-2 inline h-3.5 w-3.5" />
                  {onlineAction === 'sign-in' ? 'Bağlanıyor…' : 'Google ile giriş yap'}
                </button>
                <button
                  type="button"
                  disabled={!firebaseConfigured || onlineAction !== null}
                  onClick={() => void runOnlineAction('sign-in', onGoogleSignInRedirect)}
                  className="rounded-lg border border-slate-600 px-3 py-2 text-[11px] font-medium text-slate-300 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Pencere açılmazsa yönlendir
                </button>
              </div>
            )}
            <div>
              <label htmlFor="title-name" className="block text-xs text-slate-300 mb-1">
                Oyuncu Adı
              </label>
              <input
                id="title-name"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={20}
                className="w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-600 text-white text-sm focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label htmlFor="title-room" className="block text-xs text-slate-300 mb-1">
                Arkadaşının oda kodu
              </label>
              <input
                id="title-room"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                maxLength={12}
                placeholder="RST-AB12"
                className="w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-600 text-white font-mono-num text-sm focus:outline-none focus:border-sky-400"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={!signedInName || onlineAction !== null}
                className="flex-1 py-2.5 px-4 rounded-md bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm cursor-pointer transition-colors disabled:cursor-not-allowed"
              >
                {onlineAction === 'join' ? 'Katılıyor…' : 'Odaya Katıl'}
              </button>
              <button
                type="button"
                disabled={!signedInName || onlineAction !== null}
                onClick={() => void runOnlineAction('create', () => onCreateOnline(nameInput.trim() || 'Kaptan', selectedMap))}
                className="flex-1 py-2.5 px-4 rounded-md bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm cursor-pointer transition-colors disabled:cursor-not-allowed"
              >
                <Plus className="mr-1 inline h-4 w-4" />
                {onlineAction === 'create' ? 'Oda açılıyor…' : 'Yeni oda aç'}
              </button>
              <button
                type="button"
                onClick={() => setShowOnline(false)}
                className="py-2.5 px-4 rounded-md border border-slate-600 text-slate-200 hover:bg-slate-800 text-sm cursor-pointer transition-colors"
              >
                Geri
              </button>
            </div>
            {onlineError && (
              <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs leading-relaxed text-rose-200">
                {onlineError}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Flat borderless bottom control hint line */}
      <div className="px-8 pb-6 md:px-14 md:pb-8 text-xs text-slate-200/90 tracking-wide">
        WASD Hareket · Shift Koş · Sol Tık Temizle/Al · 1–8 Ekipman · B Garaj · C Karakter · T Araçlar · F Görev · E Etkileşim · V Bakış · Esc Duraklat
      </div>
    </div>
  );
}
