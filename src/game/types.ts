export type GamePhase = 'menu' | 'playing' | 'victory';

export type CameraViewMode = 'chase' | 'overview';

export interface RoadNode {
  id: string;
  x: number;
  z: number;
}

export interface RoadSegment {
  id: string;
  from: string;
  to: string;
  points: Array<{ x: number; z: number }>;
  halfWidth: number;
  isMainRoute: boolean;
}

export interface CottageDef {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  variant: number;
}

export interface BaseDef {
  name: string;
  x: number;
  z: number;
  rotY: number;
  spawnX: number;
  spawnZ: number;
  spawnHeading: number;
}

export interface HUDState {
  phase: GamePhase;
  cameraView: CameraViewMode;
  clearedPercent: number;
  targetPercent: number;
  elapsedSeconds: number;
  speedKmh: number;
  regrowingCount: number;
  toastMessage: string | null;
  muted: boolean;
}

export interface ControlInput {
  forward: number; // -1..1
  steer: number; // -1..1
  brake: boolean;
}
