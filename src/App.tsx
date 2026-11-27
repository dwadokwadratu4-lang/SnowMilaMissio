import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudSnow,
  Gamepad2,
  RotateCcw,
  Truck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MichalowiceEngine } from './game/MichalowiceEngine';
import { HUDState } from './game/types';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TouchControls } from './components/TouchControls';
import { Minimap } from './components/Minimap';
import { useOnlineStatus } from './hooks/usePWAInstall';

const INITIAL_HUD: HUDState = {
  phase: 'menu',
  cameraView: 'chase',
  clearedPercent: 0,
  targetPercent: 88,
  elapsedSeconds: 0,
  speedKmh: 0,
  regrowingCount: 0,
  toastMessage: null,
  muted: false,
};

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MichalowiceEngine | null>(null);
  const [hud, setHud] = useState<HUDState>(INITIAL_HUD);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
    setShowTouchPad(coarse);
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new MichalowiceEngine(mount, (nextState) => {
      setHud(nextState);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 text-slate-50">
      {/* Dedicated WebGL Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* Top HUD Bar (Playing / Victory) */}
      {hud.phase !== 'menu' && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-3 py-2.5 sm:px-5">
          {/* Progress & Clock */}
          <div className="pointer-events-auto flex items-center gap-4 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2 shadow-lg">
            <div className="flex flex-col">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                  Odśnieżono:
                </span>
                <span className="font-mono-num text-base font-bold text-amber-400 sm:text-lg">
                  {hud.clearedPercent}% dróg
                </span>
                <span className="hidden text-xs text-slate-400 sm:inline">
                  · Cel {hud.targetPercent}%
                </span>
              </div>
              <div className="mt-1 h-1.5 w-36 overflow-hidden rounded-full bg-slate-800 sm:w-48">
                <div
                  className={`h-full transition-all duration-200 ${
                    hud.clearedPercent >= hud.targetPercent ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, hud.clearedPercent)}%` }}
                />
              </div>
            </div>

            <div className="h-7 w-px bg-slate-800" aria-hidden="true" />

            <div className="flex flex-col items-end">
              <span className="font-mono-num text-base font-bold text-slate-100 sm:text-lg">
                {formatClock(hud.elapsedSeconds)}
              </span>
              <span className="flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap">
                <CloudSnow className="h-3 w-3 text-sky-300" />
                {hud.regrowingCount > 0 ? 'Śnieg powraca' : 'Baza: Leśny Dom'}
              </span>
            </div>
          </div>

          {/* Action Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/90 p-1.5 shadow-lg">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setShowTouchPad((v) => !v)}
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                showTouchPad
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
              title="Pokaż / ukryj sterowanie dotykowe"
              aria-label="Sterowanie dotykowe"
            >
              <Gamepad2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleCameraView()}
              className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
              title="Przełącz kamerę (klawisz C)"
            >
              <Camera className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">
                {hud.cameraView === 'chase' ? 'Za pługiem' : 'Widok doliny'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              title={hud.muted ? 'Włącz dźwięk' : 'Wycisz dźwięk'}
              aria-label={hud.muted ? 'Włącz dźwięk' : 'Wycisz dźwięk'}
            >
              {hud.muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.returnToMenu()}
              className="flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
              title="Powrót do ekranu startowego"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Intro</span>
            </button>
          </div>
        </header>
      )}

      {/* Event Toast Notification */}
      {hud.phase === 'playing' && hud.toastMessage && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-20 -translate-x-1/2 px-4">
          <div className="rounded-lg border border-amber-400/50 bg-slate-950/92 px-4 py-2 text-center text-xs font-medium text-amber-100 shadow-xl sm:text-sm">
            {hud.toastMessage}
          </div>
        </div>
      )}

      {/* Tactical Valley Minimap */}
      <Minimap engineRef={engineRef} active={hud.phase === 'playing'} />

      {/* Mobile Touch Controls */}
      {hud.phase === 'playing' && showTouchPad && (
        <TouchControls onChange={(input) => engineRef.current?.setTouchInput(input)} />
      )}

      {/* Collapsible Bottom Control Dock (Playing) */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center px-3">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="pointer-events-auto mb-1 flex items-center gap-1 rounded-t-lg border border-b-0 border-slate-700/80 bg-slate-950/90 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{dockCollapsed ? 'Pokaż panel' : 'Ukryj panel'}</span>
          </button>

          {!dockCollapsed && (
            <div className="pointer-events-auto flex max-w-[94vw] flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/90 px-4 py-2 shadow-xl">
              <div className="flex items-center gap-2 text-xs">
                <Truck className="h-4 w-4 text-amber-400" />
                <span className="font-semibold text-white">Pług Mili</span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-num text-amber-300">{hud.speedKmh} km/h</span>
              </div>
              <div className="hidden h-4 w-px bg-slate-800 sm:block" aria-hidden="true" />
              <span className="hidden text-xs text-slate-300 sm:inline">
                Sterowanie: WASD / Strzałki · Spacja: hamulec · C: kamera
              </span>
            </div>
          )}
        </div>
      )}

      {/* Story Intro Screen ("AKCJA ZIMA: MISJA MILI") */}
      {hud.phase === 'menu' && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/62 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-700/80 bg-slate-950/94 p-6 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-wider text-amber-400 uppercase">
                  Baza: Leśny Dom · Dolina w Karkonoszach
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  AKCJA ZIMA: MISJA MILI
                </h1>
                <p className="mt-1 text-xs font-medium text-slate-400">
                  Koncepcja i realizacja: Artur Wierzbicki
                </p>
              </div>
              <PWAInstallButton />
            </div>

            <p className="mt-5 rounded-xl border border-slate-800 bg-slate-900/85 p-4 text-sm leading-relaxed text-slate-200">
              Potężny kataklizm śnieżny odciął górską miejscowość od świata. Dzielna Mila wyrusza
              swoim pługiem z bazy w Leśnym Domu, aby przebić się przez zaspy i utrzymać
              przejezdność wszystkich dróg w dolinie!
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>Cel: min. {hud.targetPercent}% dróg jednocześnie na czarny asfalt</span>
              <span>WASD / Strzałki lub Joystick</span>
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.startMission()}
              className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl bg-amber-500 px-6 py-3.5 font-display text-base font-bold tracking-wide text-slate-950 shadow-lg hover:bg-amber-400 active:scale-[0.99] transition-all cursor-pointer"
            >
              <Truck className="h-5 w-5" />
              <span>WYRUSZ NA AKCJĘ</span>
            </button>
          </div>
        </div>
      )}

      {/* Victory Summary Modal */}
      {hud.phase === 'victory' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-emerald-500/50 bg-slate-950 p-6 shadow-2xl sm:p-7">
            <p className="text-xs font-semibold tracking-wide text-emerald-400 uppercase">
              Misja zakończona sukcesem · Cel {hud.targetPercent}% osiągnięty
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
              Dolina znów przejezdna!
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Dzielna Mila przebiła się przez zaspy i utrzymała przejezdność całej sieci dróg wokół
              Leśnego Domu i zamarzniętego stawu.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-center">
              <div>
                <div className="font-mono-num text-xl font-bold text-amber-400">
                  {hud.clearedPercent}%
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">Odśnieżonych dróg</div>
              </div>
              <div>
                <div className="font-mono-num text-xl font-bold text-white">
                  {formatClock(hud.elapsedSeconds)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">Czas akcji</div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => engineRef.current?.continueAfterVictory()}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Jedź dalej
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startMission()}
                className="flex-1 rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                Nowa akcja
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline PWA Notice */}
      {!isOnline && (
        <div className="fixed bottom-3 left-3 z-40 rounded-lg border border-amber-500/50 bg-slate-950/90 px-3 py-1.5 text-xs font-medium text-amber-300">
          Tryb offline — gra działa z pamięci podręcznej PWA
        </div>
      )}

      {/* Discreet Author Corner Signature */}
      <div className="pointer-events-none fixed bottom-2 right-3 z-20 rounded bg-slate-950/65 px-2 py-0.5 text-[11px] font-medium text-slate-200">
        Koncepcja i realizacja: Artur Wierzbicki
      </div>
    </div>
  );
}
