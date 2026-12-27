import { ArrowRight, MousePointer2, Waves, X } from 'lucide-react';

interface QuickStartCardProps {
  onDismiss: () => void;
}

export function QuickStartCard({ onDismiss }: QuickStartCardProps) {
  return (
    <section
      aria-label="Başlangıç rehberi"
      className="pointer-events-auto fixed left-3 top-[4.75rem] z-20 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-sky-200/15 bg-slate-950/90 text-slate-100 shadow-2xl shadow-slate-950/40 backdrop-blur-xl md:left-5 md:top-20"
    >
      <div className="h-1 bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-300" />
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-sky-300/20 bg-sky-400/10 text-sky-300">
              <Waves className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-300">İlk işin</p>
              <h2 className="mt-0.5 text-sm font-semibold text-white">Havuzu toparla</h2>
            </div>
          </div>
          <button type="button" onClick={onDismiss} aria-label="Rehberi kapat" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <ol className="mt-4 space-y-3">
          <li className="flex gap-3"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sky-400/15 text-[10px] font-bold text-sky-200">1</span><p className="text-xs leading-relaxed text-slate-300"><span className="font-semibold text-white">Yaklaş:</span> WASD ile havuz kenarına gel; hedef ve menzil bilgisi nişangâhın altında görünür.</p></li>
          <li className="flex gap-3"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sky-400/15 text-[10px] font-bold text-sky-200">2</span><p className="text-xs leading-relaxed text-slate-300"><span className="font-semibold text-white">Topla:</span> 1 Kepçe seçip yüzen çöpü nişan alarak tıkla. Yanındaki en yakın parçayı <kbd className="rounded bg-white/10 px-1 py-0.5 text-slate-200">E</kbd> ile de alabilirsin.</p></li>
          <li className="flex gap-3"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-[10px] font-bold text-emerald-200">3</span><p className="text-xs leading-relaxed text-slate-300"><span className="font-semibold text-white">Temizle:</span> 2 Fırça seçip yosunun üstünde sol tıkı basılı tut.</p></li>
        </ol>
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] text-slate-400">
          <MousePointer2 className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span>İlk görünüm zor gelirse <kbd className="rounded bg-white/10 px-1 py-0.5 text-slate-200">V</kbd> ile üçüncü şahsa geç.</span>
        </div>
        <button type="button" onClick={onDismiss} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-3 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300">
          Oyuna devam et <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}
