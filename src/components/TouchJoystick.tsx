import React, { useEffect, useRef, useState } from 'react';

interface TouchJoystickProps {
  onChange: (x: number, y: number) => void;
  compact?: boolean;
}

export const TouchJoystick: React.FC<TouchJoystickProps> = ({ onChange, compact = false }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false, sprinting: false });
  const maxRadius = compact ? 42 : 48;

  useEffect(() => {
    const clearTouch = () => {
      if (pointerIdRef.current !== null) {
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0, active: false, sprinting: false });
        onChangeRef.current(0, 0);
      }
    };
    const onVis = () => {
      if (document.hidden) clearTouch();
    };
    window.addEventListener('blur', clearTouch);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', clearTouch);
      document.removeEventListener('visibilitychange', onVis);
      pointerIdRef.current = null;
      onChangeRef.current(0, 0);
    };
  }, []);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    const nx = dx / maxRadius;
    const ny = dy / maxRadius;
    const sprinting = ny < -0.78;
    setKnob({ x: dx, y: dy, active: true, sprinting });
    onChangeRef.current(nx, ny);
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnob((prev) => (prev.active || prev.x !== 0 || prev.y !== 0 ? { x: 0, y: 0, active: false, sprinting: false } : prev));
    onChangeRef.current(0, 0);
  };

  return (
    <div
      ref={baseRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture not supported
        }
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
      onLostPointerCapture={() => {
        reset();
      }}
      className={`relative ${
        compact ? 'w-28 h-28' : 'w-32 h-32'
      } rounded-full border-2 flex items-center justify-center touch-none select-none transition-colors ${
        knob.sprinting
          ? 'border-amber-300/90 bg-[#0d182b]/65'
          : knob.active
          ? 'border-white/65 bg-[#0c1424]/60'
          : 'border-white/35 bg-[#0c1424]/45'
      }`}
    >
      {/* Subtle 4-way directional ticks */}
      <span className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-amber-300/70" />
      <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-white/35" />
      <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-white/35" />
      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-white/35" />

      {/* Sprint Indicator Tag when pushed all the way forward */}
      {knob.sprinting && (
        <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-amber-400/95 px-1.5 py-0.5 text-[9px] font-extrabold text-[#0b101d] tracking-wide shadow">
          SPRINT
        </span>
      )}

      {/* Thumbstick Knob */}
      <div
        style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
        className={`${
          compact ? 'w-11 h-11' : 'w-12 h-12'
        } rounded-full border-2 shadow-lg ${
          knob.sprinting
            ? 'border-amber-200 bg-amber-400/55'
            : 'border-amber-300/85 bg-white/35'
        }`}
      />
    </div>
  );
};
