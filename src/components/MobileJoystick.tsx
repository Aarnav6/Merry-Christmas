import { useEffect, useRef, useState } from 'react';

interface MobileJoystickProps {
  onChange: (strafe: number, forward: number) => void;
}

const MAX_RADIUS = 34;
const DEADZONE = 0.12;

export function MobileJoystick({ onChange }: MobileJoystickProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  useEffect(() => {
    return () => {
      onChange(0, 0);
    };
  }, [onChange]);

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }

    setKnob({ x: dx, y: dy });

    const nx = dx / MAX_RADIUS;
    const ny = -dy / MAX_RADIUS; // Up on screen is forward (+1)
    const mag = Math.hypot(nx, ny);
    if (mag < DEADZONE) {
      onChange(0, 0);
    } else {
      onChange(nx, ny);
    }
  };

  const reset = () => {
    pointerIdRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Movement joystick"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
        updateFromClientPos(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        if (pointerIdRef.current !== e.pointerId) return;
        updateFromClientPos(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
      className="fixed left-5 bottom-28 z-20 w-28 h-28 rounded-full bg-[#16131c]/65 border border-[#f4efe6]/22 touch-none select-none flex items-center justify-center shadow-lg"
    >
      {/* Subtle inner guide ring */}
      <div className="w-16 h-16 rounded-full border border-[#f4efe6]/12 pointer-events-none" />

      {/* Thumbstick knob */}
      <div
        className={`absolute w-11 h-11 rounded-full border pointer-events-none transition-colors ${
          active
            ? 'bg-gradient-to-br from-[#b799dc] to-[#ec8fb2] border-[#fff4fb]/70'
            : 'bg-[#f4efe6]/28 border-[#f4efe6]/40'
        }`}
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}
