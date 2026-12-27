import { useEffect, useState } from 'react';
import { Check, Circle, Cpu, Database, Fan, Gauge, HardDrive, Network, Power, Server, Shield, Wifi, Wrench } from 'lucide-react';
import {
  DEFAULT_BUILDS,
  DEFAULT_WORKSHOP_SETUP,
  HARDWARE,
  HARDWARE_SLOTS,
  SLOT_LABELS,
  WORKSHOP_PROJECTS,
  evaluateBuild,
  getHardware,
  type BuildEvaluation,
  type BuildSelection,
  type HardwareSlot,
  type WorkshopProjectId,
  type WorkshopSetup,
} from '../game/workshop';
import type { PlayerSave } from '../game/types';

interface TechWorkshopPanelProps {
  save: PlayerSave;
  onComplete: (projectId: WorkshopProjectId, score: number) => void;
}

const SLOT_ICONS: Record<HardwareSlot, typeof Cpu> = {
  case: Server,
  motherboard: Cpu,
  cpu: Cpu,
  memory: Database,
  graphics: Gauge,
  storage: HardDrive,
  power: Power,
  cooling: Fan,
  network: Network,
};

const PC_SETUP: Array<{ key: keyof WorkshopSetup; label: string; detail: string }> = [
  { key: 'memoryProfile', label: 'Bellek hız profilini etkinleştir', detail: 'RAM doğru frekans ve profille çalışsın' },
  { key: 'fanCurve', label: 'Fan eğrisini ayarla', detail: 'Yük altında sıcaklığı ve sesi dengele' },
  { key: 'secureBoot', label: 'Secure Boot aç', detail: 'Açılış zincirini koru' },
];

const SERVER_SETUP: Array<{ key: keyof WorkshopSetup; label: string; detail: string }> = [
  { key: 'staticIp', label: 'Statik IP ata', detail: 'Sunucu adresi yeniden başlatmada değişmesin' },
  { key: 'firewall', label: 'Güvenlik duvarını yapılandır', detail: 'Gerekli portları aç, diğerlerini kapat' },
  { key: 'backups', label: 'Otomatik yedekleme kur', detail: 'Günlük yedek ve geri dönüş noktası' },
  { key: 'raid', label: 'Diskleri RAID dizisine bağla', detail: 'Uygun disklerle hata toleransı sağla' },
  { key: 'monitoring', label: 'Sunucu izlemeyi aç', detail: 'Sıcaklık, bellek ve ağ yükünü takip et' },
];

function CheckList({ title, checks }: { title: string; checks: BuildEvaluation['checks'] }) {
  return (
    <section className="rounded-xl border border-slate-700/80 bg-slate-950/55 p-3.5">
      <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 mb-2.5">{title}</h4>
      <div className="space-y-2">
        {checks.map((check) => (
          <div key={check.label} className="flex items-start gap-2.5">
            <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${check.ok ? 'bg-emerald-400/15 text-emerald-300' : 'bg-rose-400/15 text-rose-300'}`}>
              {check.ok ? <Check className="h-3 w-3" /> : <Circle className="h-2.5 w-2.5" />}
            </span>
            <div className="min-w-0">
              <div className={`text-xs font-medium ${check.ok ? 'text-slate-200' : 'text-rose-200'}`}>{check.label}</div>
              <div className="text-[10px] text-slate-500">{check.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function TechWorkshopPanel({ save, onComplete }: TechWorkshopPanelProps) {
  const [projectId, setProjectId] = useState<WorkshopProjectId>('gaming-pc');
  const [selection, setSelection] = useState<BuildSelection>(DEFAULT_BUILDS['gaming-pc']);
  const [installed, setInstalled] = useState<Set<HardwareSlot>>(new Set());
  const [setup, setSetup] = useState<WorkshopSetup>(DEFAULT_WORKSHOP_SETUP);
  const [report, setReport] = useState<BuildEvaluation | null>(null);
  const [newReward, setNewReward] = useState(false);
  const project = WORKSHOP_PROJECTS.find((item) => item.id === projectId) ?? WORKSHOP_PROJECTS[0];
  const isServer = project.category === 'Sunucu';
  const completedProjects = save.workshopCompletedProjects ?? [];
  const alreadyCompleted = completedProjects.includes(projectId);

  useEffect(() => {
    setSelection(DEFAULT_BUILDS[projectId]);
    setInstalled(new Set());
    setSetup(DEFAULT_WORKSHOP_SETUP);
    setReport(null);
    setNewReward(false);
  }, [projectId]);

  const updatePart = (slot: HardwareSlot, partId: string) => {
    setSelection((prev) => ({ ...prev, [slot]: partId }));
    setInstalled((prev) => {
      const next = new Set(prev);
      next.delete(slot);
      return next;
    });
    setReport(null);
    setNewReward(false);
  };

  const toggleInstalled = (slot: HardwareSlot) => {
    setInstalled((prev) => {
      const next = new Set(prev);
      if (next.has(slot)) next.delete(slot);
      else next.add(slot);
      return next;
    });
    setReport(null);
    setNewReward(false);
  };

  const runDiagnostic = () => {
    const result = evaluateBuild(project, selection, setup);
    setReport(result);
    const firstCompletion = result.projectReady && !completedProjects.includes(projectId);
    setNewReward(firstCompletion);
    if (result.projectReady) onComplete(projectId, result.score);
  };

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-cyan-950/80 via-slate-900 to-blue-950/55 p-4 sm:p-5">
        <div className="absolute -right-8 -top-12 h-36 w-36 rounded-full bg-cyan-400/10 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-cyan-300">
              <Cpu className="h-4 w-4" />
              <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Teknik Atölye · Sistem Kurulum Simülatörü</span>
            </div>
            <h3 className="mt-1 font-display text-2xl font-bold text-white">Parçaları seç, kasayı topla, sistemi çalıştır.</h3>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-300">Soket, bellek, kasa boyutu, güç ve soğutma uyumunu çöz. Sunucu projelerinde ağı ve yedeklemeyi de yapılandır.</p>
          </div>
          <div className="flex gap-2">
            <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-center">
              <div className="font-display text-xl font-bold text-cyan-300">{completedProjects.length}/{WORKSHOP_PROJECTS.length}</div>
              <div className="text-[9px] uppercase tracking-wider text-slate-500">Projeler</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-center">
              <div className="font-display text-xl font-bold text-amber-300">{save.workshopBestScore ?? 0}</div>
              <div className="text-[9px] uppercase tracking-wider text-slate-500">En iyi puan</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {WORKSHOP_PROJECTS.map((item) => {
          const active = item.id === projectId;
          const done = completedProjects.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setProjectId(item.id)}
              className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${active ? 'border-cyan-400/70 bg-cyan-500/10' : 'border-slate-700 bg-slate-900/65 hover:border-slate-500'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[9px] font-bold uppercase tracking-[0.16em] ${item.category === 'Sunucu' ? 'text-violet-300' : 'text-sky-300'}`}>{item.category}</span>
                {done && <span className="inline-flex items-center gap-1 text-[9px] text-emerald-300"><Check className="h-3 w-3" /> Kuruldu</span>}
              </div>
              <div className="mt-1 text-sm font-semibold text-white">{item.name}</div>
              <div className="mt-1 text-[10px] leading-relaxed text-slate-400">{item.summary}</div>
              <div className="mt-2 border-t border-slate-700/70 pt-2 text-[9px] leading-relaxed text-slate-500">Hedef: {item.objective}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(260px,0.85fr)]">
        <section className="rounded-xl border border-slate-700 bg-slate-900/65 p-3.5 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">{project.name} · Parça Tezgâhı</h4>
              <p className="text-[10px] text-slate-400">Her parçayı seçip kasaya tak. Uyum denetimi açılış testinde yapılır.</p>
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-[10px] text-slate-300">
              Montaj <span className="font-mono-num text-cyan-300">{installed.size}/{HARDWARE_SLOTS.length}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 2xl:grid-cols-3">
            {HARDWARE_SLOTS.map((slot, index) => {
              const Icon = SLOT_ICONS[slot];
              const part = getHardware(slot, selection[slot]);
              const isInstalled = installed.has(slot);
              return (
                <div key={slot} className={`rounded-xl border p-3 transition-colors ${isInstalled ? 'border-emerald-500/35 bg-emerald-950/15' : 'border-slate-700/80 bg-slate-950/40'}`}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[9px] text-slate-600">{String(index + 1).padStart(2, '0')}</span>
                      <Icon className="h-3.5 w-3.5 text-cyan-300" />
                      <label htmlFor={`workshop-${slot}`} className="text-[11px] font-semibold text-slate-200">{SLOT_LABELS[slot]}</label>
                    </div>
                    <span className={`text-[9px] ${isInstalled ? 'text-emerald-300' : 'text-slate-500'}`}>{isInstalled ? 'TAKILDI' : 'BEKLİYOR'}</span>
                  </div>
                  <select
                    id={`workshop-${slot}`}
                    value={selection[slot]}
                    onChange={(event) => updatePart(slot, event.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-medium text-white outline-none focus:border-cyan-400"
                  >
                    {HARDWARE[slot].map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                  </select>
                  <div className="mt-1.5 min-h-7 text-[9px] leading-relaxed text-slate-500">{part.detail}</div>
                  <button
                    type="button"
                    onClick={() => toggleInstalled(slot)}
                    className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${isInstalled ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-rose-500/10 hover:text-rose-200' : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-cyan-500/45 hover:text-cyan-200'}`}
                  >
                    {isInstalled ? <><Check className="h-3 w-3" /> Takıldı · sök</> : <><Wrench className="h-3 w-3" /> Kasaya tak</>}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <div className="space-y-3">
          <section className="rounded-xl border border-slate-700 bg-slate-900/65 p-3.5 sm:p-4">
            <div className="mb-2 flex items-center gap-2">
              {isServer ? <Wifi className="h-4 w-4 text-violet-300" /> : <Gauge className="h-4 w-4 text-sky-300" />}
              <h4 className="text-sm font-semibold text-white">{isServer ? 'Sunucu kurulumu' : 'BIOS ve soğutma ayarı'}</h4>
            </div>
            <p className="mb-3 text-[10px] leading-relaxed text-slate-400">{isServer ? 'Donanım hazır olduktan sonra ağ güvenliğini ve servis devamlılığını yapılandır.' : 'Sistemi ilk açılışa hazırla; bellek ve fan ayarlarını kontrol et.'}</p>
            <div className="space-y-1.5">
              {(isServer ? SERVER_SETUP : PC_SETUP).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setSetup((prev) => ({ ...prev, [item.key]: !prev[item.key] }));
                    setReport(null);
                  }}
                  className={`flex w-full items-start gap-2.5 rounded-lg border p-2 text-left transition-colors cursor-pointer ${setup[item.key] ? 'border-emerald-500/35 bg-emerald-500/[0.06]' : 'border-slate-800 bg-slate-950/35 hover:border-slate-600'}`}
                >
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${setup[item.key] ? 'border-emerald-400 bg-emerald-400 text-slate-950' : 'border-slate-600 text-transparent'}`}><Check className="h-3 w-3" /></span>
                  <span><span className="block text-[10px] font-medium text-slate-200">{item.label}</span><span className="block text-[9px] text-slate-500">{item.detail}</span></span>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-3.5 sm:p-4">
            <div className="mb-2 flex items-center gap-2"><Power className="h-4 w-4 text-cyan-300" /><h4 className="text-sm font-semibold text-white">İlk açılış testi</h4></div>
            <p className="mb-3 text-[10px] leading-relaxed text-slate-400">Montaj tamamlanınca güç, sıcaklık ve hedef performansı kontrol edilir.</p>
            <button
              type="button"
              disabled={installed.size !== HARDWARE_SLOTS.length}
              onClick={runDiagnostic}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-3 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
            >
              <Power className="h-3.5 w-3.5" />
              {installed.size === HARDWARE_SLOTS.length ? 'Sistemi çalıştır' : `Montajı tamamla (${installed.size}/${HARDWARE_SLOTS.length})`}
            </button>
            {report && (
              <div className={`mt-3 rounded-lg border p-3 ${report.compatible ? 'border-emerald-500/35 bg-emerald-500/[0.06]' : 'border-rose-500/35 bg-rose-500/[0.06]'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className={`text-xs font-semibold ${report.projectReady ? 'text-emerald-200' : report.compatible ? 'text-amber-200' : 'text-rose-200'}`}>
                    {report.projectReady ? 'POST tamamlandı · proje kuruldu' : report.compatible ? 'Sistem açıldı · proje hedefleri eksik' : 'POST başarısız · uyumsuz parçalar var'}
                  </div>
                  {report.compatible && <div className="font-display text-xl font-bold text-amber-300">{report.score}</div>}
                </div>
                {report.projectReady && <p className="mt-1 text-[10px] text-slate-300">{newReward ? 'Kurulum kaydedildi. Coin ve XP ödülü hesabına eklendi.' : 'Proje daha önce ödüllendirildi; tekrar testlerinde en iyi puan güncellenir.'}</p>}
                {report.compatible && !report.projectReady && <p className="mt-1 text-[10px] text-amber-100/80">Uyumluluk geçti; hedef parçaları ve gerekli kurulum adımlarını tamamla.</p>}
                <div className="mt-2 grid grid-cols-1 gap-2">
                  <CheckList title="Uyumluluk" checks={report.checks} />
                  {report.compatible && <CheckList title="Proje hedefi" checks={report.targetChecks} />}
                  {report.compatible && <CheckList title={isServer ? 'Sunucu yapılandırması' : 'BIOS yapılandırması'} checks={report.setupChecks} />}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
      <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-[10px] leading-relaxed text-slate-500">
        <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
        Bu atölye tek oyunculu kariyer kaydına bağlıdır. Her proje ilk başarılı açılışta bir kez ödül verir; tekrar denemeler en iyi puanı geliştirebilir.
      </div>
    </div>
  );
}
