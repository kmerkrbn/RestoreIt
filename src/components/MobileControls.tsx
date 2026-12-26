import { useRef, useState } from 'react';
import { Camera, Hand, Wrench } from 'lucide-react';

interface MobileControlsProps {
  visible: boolean;
  nearInteract: boolean;
  interactLabel: string;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onAction: (down: boolean, isClick?: boolean) => void;
  onInteract: () => void;
  onToggleCamera: () => void;
}

export function MobileControls({
  visible,
  nearInteract,
  interactLabel,
  onMove,
  onLook,
  onAction,
  onInteract,
  onToggleCamera,
}: MobileControlsProps) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const joyOrigin = useRef<{ x: number; y: number; id: number } | null>(null);
  const lookPos = useRef<{ x: number; y: number; id: number } | null>(null);

  if (!visible) return null;

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: e.pointerId };
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOrigin.current || joyOrigin.current.id !== e.pointerId) return;
    e.stopPropagation();
    const maxR = 38;
    const dx = e.clientX - joyOrigin.current.x;
    const dy = e.clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const cl = dist > maxR ? maxR / dist : 1;
    const kx = dx * cl;
    const ky = dy * cl;
    setKnob({ x: kx, y: ky });
    onMove(kx / maxR, -ky / maxR);
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOrigin.current || joyOrigin.current.id !== e.pointerId) return;
    joyOrigin.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleLookStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPos.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lookPos.current || lookPos.current.id !== e.pointerId) return;
    const dx = e.clientX - lookPos.current.x;
    const dy = e.clientY - lookPos.current.y;
    lookPos.current.x = e.clientX;
    lookPos.current.y = e.clientY;
    onLook(dx, dy);
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPos.current && lookPos.current.id === e.pointerId) {
      lookPos.current = null;
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none md:hidden">
      {/* Right-half invisible touch-look surface */}
      <div
        className="pointer-events-auto absolute right-0 top-16 bottom-28 left-[38%] touch-none"
        onPointerDown={handleLookStart}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookEnd}
        onPointerCancel={handleLookEnd}
      />

      {/* Left Virtual Walking Joystick */}
      <div
        className="pointer-events-auto absolute left-4 bottom-24 w-24 h-24 rounded-full border border-slate-300/35 flex items-center justify-center touch-none"
        style={{ backgroundColor: 'rgba(11, 22, 34, 0.5)' }}
        onPointerDown={handleJoyStart}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyEnd}
        onPointerCancel={handleJoyEnd}
        aria-label="Yürüyüş Kumandası"
      >
        <div
          className="w-11 h-11 rounded-full border border-sky-300/80 shadow-lg"
          style={{
            backgroundColor: 'rgba(14, 165, 233, 0.72)',
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>

      {/* Right Thumb Action Buttons */}
      <div className="pointer-events-auto absolute right-4 bottom-24 flex flex-col items-end gap-2.5">
        <button
          type="button"
          onClick={onToggleCamera}
          className="w-11 h-11 rounded-full border border-slate-400/50 text-sky-200 flex items-center justify-center shadow-lg"
          style={{ backgroundColor: 'rgba(11, 22, 34, 0.8)' }}
          aria-label="Kamera"
        >
          <Camera className="w-4 h-4" />
        </button>

        {nearInteract && (
          <button
            type="button"
            onClick={onInteract}
            className="h-10 px-3.5 rounded-full border border-emerald-400/70 bg-emerald-600/90 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg"
          >
            <Wrench className="w-3.5 h-3.5" />
            {interactLabel}
          </button>
        )}

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            onAction(true, true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onAction(false, false);
          }}
          onPointerCancel={() => onAction(false, false)}
          className="w-16 h-16 rounded-full border-2 border-sky-300/90 bg-sky-500/85 text-white flex flex-col items-center justify-center gap-0.5 shadow-2xl touch-none"
          aria-label="Temizle veya Al"
        >
          <Hand className="w-5 h-5" />
          <span className="text-[10px] font-bold">Temizle</span>
        </button>
      </div>
    </div>
  );
}
