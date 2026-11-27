import React, { useRef, useState } from 'react';
import { ControlInput } from '../game/types';

interface TouchControlsProps {
  onChange: (input: ControlInput) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({ onChange }) => {
  const inputRef = useRef<ControlInput>({ forward: 0, steer: 0, brake: false });
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);

  const emit = () => {
    onChange({ ...inputRef.current });
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    setKnobOffset({ x: dx, y: dy });
    // Left on joystick (+steer), Right (-steer); Up (+forward), Down (-forward)
    inputRef.current.steer = -(dx / maxR);
    inputRef.current.forward = -(dy / maxR);
    emit();
  };

  const resetJoystick = () => {
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    inputRef.current.steer = 0;
    inputRef.current.forward = 0;
    emit();
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-16 z-20 flex items-end justify-between px-4 pb-2 sm:px-6">
      {/* Left Virtual Steering & Throttle Joystick */}
      <div
        ref={padRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          activePointerId.current = e.pointerId;
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          e.stopPropagation();
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePointerId.current === e.pointerId) {
            e.stopPropagation();
            resetJoystick();
          }
        }}
        onPointerCancel={resetJoystick}
        className="pointer-events-auto relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-slate-400/40 bg-slate-950/75 touch-none"
        aria-label="Joystick sterowania"
      >
        <div
          style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
          className="h-12 w-12 rounded-full border-2 border-amber-300 bg-amber-500 shadow-lg"
        />
      </div>

      {/* Right Gas & Brake/Reverse Pedals */}
      <div className="pointer-events-auto flex items-center gap-3">
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            inputRef.current.forward = -1;
            emit();
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            inputRef.current.forward = 0;
            emit();
          }}
          onPointerLeave={() => {
            if (inputRef.current.forward < 0) {
              inputRef.current.forward = 0;
              emit();
            }
          }}
          className="flex h-14 w-16 items-center justify-center rounded-xl border border-rose-500/60 bg-slate-950/85 text-xs font-bold text-rose-300 active:bg-rose-600 active:text-white touch-none"
        >
          WSTECZ
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            inputRef.current.forward = 1;
            emit();
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            inputRef.current.forward = 0;
            emit();
          }}
          onPointerLeave={() => {
            if (inputRef.current.forward > 0) {
              inputRef.current.forward = 0;
              emit();
            }
          }}
          className="flex h-16 w-20 items-center justify-center rounded-xl border border-amber-400 bg-amber-500 text-sm font-bold text-slate-950 active:bg-amber-400 touch-none"
        >
          GAZ
        </button>
      </div>
    </div>
  );
};
