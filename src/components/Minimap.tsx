import React, { useEffect, useRef, useState } from 'react';
import { Map as MapIcon, EyeOff } from 'lucide-react';
import { MichalowiceEngine } from '../game/MichalowiceEngine';

interface MinimapProps {
  engineRef: React.MutableRefObject<MichalowiceEngine | null>;
  active: boolean;
}

const MAP_W = 136;
const MAP_H = 176;
const MIN_X = -100;
const MAX_X = 56;
const MIN_Z = -105;
const MAX_Z = 112;

function toCanvasX(wx: number): number {
  return 6 + ((wx - MIN_X) / (MAX_X - MIN_X)) * (MAP_W - 12);
}

function toCanvasY(wz: number): number {
  return 6 + ((wz - MIN_Z) / (MAX_Z - MIN_Z)) * (MAP_H - 12);
}

export const Minimap: React.FC<MinimapProps> = ({ engineRef, active }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!active || collapsed) return;

    const draw = () => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const snap = engine.getMinimapSnapshot();

      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, MAP_W, MAP_H);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(4, 4, MAP_W - 8, MAP_H - 8);

      // Upper frozen blue pond (mainStaw + upperBay)
      const px = toCanvasX(snap.pond.cx);
      const py = toCanvasY(snap.pond.cz);
      const prx = (snap.pond.rx / (MAX_X - MIN_X)) * (MAP_W - 12);
      const prz = (snap.pond.rz / (MAX_Z - MIN_Z)) * (MAP_H - 12);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(px, py, Math.max(4, prx), Math.max(8, prz), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const uPx = toCanvasX(-7);
      const uPy = toCanvasY(-70);
      const uPrx = (5.2 / (MAX_X - MIN_X)) * (MAP_W - 12);
      const uPrz = (13.5 / (MAX_Z - MIN_Z)) * (MAP_H - 12);
      ctx.beginPath();
      ctx.ellipse(uPx, uPy, Math.max(3, uPrx), Math.max(6, uPrz), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 1. Cleared black asphalt cells
      ctx.fillStyle = '#1e293b';
      for (let i = 0; i < snap.roadCells.length; i++) {
        const c = snap.roadCells[i];
        if (c.snow >= 0.28) continue;
        ctx.beginPath();
        ctx.arc(toCanvasX(c.x), toCanvasY(c.z), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Unplowed / regrowing grey-snow road cells
      ctx.fillStyle = '#94a3b8';
      for (let i = 0; i < snap.roadCells.length; i++) {
        const c = snap.roadCells[i];
        if (c.snow < 0.28) continue;
        ctx.beginPath();
        ctx.arc(toCanvasX(c.x), toCanvasY(c.z), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Leśny Dom base marker
      const bx = toCanvasX(snap.base.x);
      const by = toCanvasY(snap.base.z);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bx - 3.5, by - 3.5, 7, 7);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 3.5, by - 3.5, 7, 7);

      // 4. Mila's Snowplow with heading pointer
      const plx = toCanvasX(snap.plow.x);
      const ply = toCanvasY(snap.plow.z);
      const hx = Math.sin(snap.plow.heading);
      const hz = Math.cos(snap.plow.heading);

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(plx, ply, 5.4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(plx, ply);
      ctx.lineTo(plx + hx * 6.5, ply + hz * 6.5);
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(plx, ply, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    draw();
    const timer = window.setInterval(draw, 150);
    return () => window.clearInterval(timer);
  }, [active, collapsed, engineRef]);

  if (!active) return null;

  return (
    <div className="pointer-events-auto fixed left-3 top-[74px] z-20 sm:left-5 sm:top-[78px]">
      {collapsed ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 shadow-lg hover:bg-slate-800 cursor-pointer"
          title="Pokaż minimapę doliny"
        >
          <MapIcon className="h-3.5 w-3.5 text-sky-400" />
          <span>Mapa</span>
        </button>
      ) : (
        <div className="rounded-xl border border-slate-700/80 bg-slate-950/92 p-1.5 shadow-xl">
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="text-[10px] font-bold tracking-wide text-slate-300 uppercase">
              Drogi w dolinie
            </span>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              title="Ukryj minimapę"
              aria-label="Ukryj minimapę"
            >
              <EyeOff className="h-3 w-3" />
            </button>
          </div>

          <canvas
            ref={canvasRef}
            width={MAP_W}
            height={MAP_H}
            className="block rounded-lg border border-slate-800"
          />

          <div className="mt-1 flex items-center justify-between px-1 text-[9px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-slate-300" />
              Śnieg
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-slate-700 border border-slate-500" />
              Asfalt
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-yellow-400" />
              Mila
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
