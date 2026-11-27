import * as THREE from 'three';
import {
  FOREST_GUARD_LOOP,
  LESNY_DOM_BASE,
  PKS_BUS_ROUTE,
  POND_DEFS,
  SAMPLED_SEGMENTS,
  nearestPointOnRoadNetwork,
} from './mapData';
import {
  AlienVisuals,
  BearVisuals,
  DogVisuals,
  DroneVisuals,
  MooseVisuals,
  PksBusVisuals,
  RamVisuals,
  RangerSuvVisuals,
  SantaMotoVisuals,
  TouristVisuals,
  createAlienPhotographerMesh,
  createBrownBearMesh,
  createMooseMesh,
  createMountainRamMesh,
  createPksBusMesh,
  createPodhalanDogMesh,
  createRangerSuvMesh,
  createSantaMotorcycleMesh,
  createScoutDroneMesh,
  createTouristMesh,
} from './models';
import { getGroundHeight, getGroundNormal } from './terrain';

interface TouristActor {
  segIdx: number;
  sampleIdx: number;
  dir: 1 | -1;
  side: -1 | 1;
  lateralOffset: number;
  phase: number;
  visuals: TouristVisuals;
}

interface RamActor {
  x: number;
  z: number;
  heading: number;
  turnTimer: number;
  phase: number;
  roadRoamer: boolean;
  state: 'grazing' | 'airborne' | 'in_drift';
  vx: number;
  vy: number;
  vz: number;
  yOffset: number;
  spinAngle: number;
  spinSign: number;
  driftTimer: number;
  hitCooldown: number;
  visuals: RamVisuals;
}

interface MooseState {
  active: boolean;
  cooldown: number;
  x: number;
  z: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  progress: number;
  heading: number;
  phase: number;
  visuals: MooseVisuals;
}

interface DogState {
  phase: 'idle' | 'approaching' | 'circling' | 'leaving';
  stopTimer: number;
  movedSinceStop: boolean;
  x: number;
  z: number;
  heading: number;
  orbitAngle: number;
  orbitTraveled: number;
  centerX: number;
  centerZ: number;
  leaveTargetX: number;
  leaveTargetZ: number;
  walkPhase: number;
  visuals: DogVisuals;
}

interface RangerState {
  wpIdx: number;
  t: number;
  x: number;
  z: number;
  heading: number;
  laneOffset: number;
  hornCooldown: number;
  beaconPhase: number;
  sirenTimer: number;
  stopTimer: number;
  sirenLockout: number;
  visuals: RangerSuvVisuals;
}

interface PksBusState {
  active: boolean;
  cooldown: number;
  wpIdx: number;
  t: number;
  x: number;
  z: number;
  heading: number;
  blocked: boolean;
  clearTimer: number;
  hornCooldown: number;
  collisionStopTimer: number;
  headlightFlashTimer: number;
  visuals: PksBusVisuals;
}

interface DroneActor {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  angle: number;
  heightOffset: number;
  visuals: DroneVisuals;
}

interface AlienState {
  phase: 'hidden' | 'posing' | 'fleeing';
  cooldown: number;
  timer: number;
  x: number;
  z: number;
  fleeDirX: number;
  fleeDirZ: number;
  flashAlpha: number;
  visuals: AlienVisuals;
}

interface BearState {
  phase: 'hidden' | 'approaching' | 'rearing' | 'retreating';
  cooldown: number;
  timer: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  retreatX: number;
  retreatZ: number;
  heading: number;
  walkPhase: number;
  standProgress: number;
  growlPlayed: boolean;
  visuals: BearVisuals;
}

interface SantaState {
  active: boolean;
  cooldown: number;
  wpIdx: number;
  t: number;
  x: number;
  z: number;
  heading: number;
  greeted: boolean;
  flashTimer: number;
  visuals: SantaMotoVisuals;
}

export interface VehicleCollider {
  type: 'ranger' | 'bus';
  x: number;
  z: number;
  hw: number;
  hd: number;
  cos: number;
  sin: number;
}

export interface LivingWorldEvents {
  onDogBark: () => void;
  onRangerHorn: () => void;
  onAlienFlash: () => void;
  onMooseWarning: () => void;
  onBusHorn: () => void;
  onBusBlocked: () => void;
  onSheepBounce: (x: number, z: number, isLanding: boolean) => void;
  onBearGrowl: () => void;
  onSantaPass: () => void;
  onSantaTrail: (x: number, z: number, heading: number) => void;
}

export interface LivingWorldStepResult {
  mooseBlockingPlow: boolean;
  droneProximity: number;
}

const _nrm = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _q = new THREE.Quaternion();

function isInsideAnyPond(x: number, z: number, pad = 2.5): boolean {
  const ponds = [POND_DEFS.mainStaw, POND_DEFS.upperBay, POND_DEFS.marshWest, POND_DEFS.westPond];
  for (const p of ponds) {
    if (Math.hypot((x - p.cx) / (p.rx + pad), (z - p.cz) / (p.rz + pad)) < 1) return true;
  }
  return false;
}

export class LivingWorldSystem {
  public readonly group = new THREE.Group();

  private dog: DogState;
  private tourists: TouristActor[] = [];
  private rams: RamActor[] = [];
  private moose: MooseState;
  private ranger: RangerState;
  private pksBus: PksBusState;
  private bear: BearState;
  private santa: SantaState;
  private drones: DroneActor[] = [];
  private alien: AlienState;
  private mooseWarnCooldown = 0;

  private readonly rangerCollider: VehicleCollider = {
    type: 'ranger',
    x: 0,
    z: 0,
    hw: 1.05,
    hd: 2.25,
    cos: 1,
    sin: 0,
  };
  private readonly busCollider: VehicleCollider = {
    type: 'bus',
    x: 0,
    z: 0,
    hw: 1.25,
    hd: 4.15,
    cos: 1,
    sin: 0,
  };
  private readonly activeVehicleColliders: VehicleCollider[] = [];

  constructor(maxAniso: number) {
    // 1. Podhalan Shepherd Dog
    const dogVis = createPodhalanDogMesh();
    dogVis.group.visible = false;
    this.group.add(dogVis.group);
    this.dog = {
      phase: 'idle',
      stopTimer: 0,
      movedSinceStop: true,
      x: LESNY_DOM_BASE.x,
      z: LESNY_DOM_BASE.z,
      heading: 0,
      orbitAngle: 0,
      orbitTraveled: 0,
      centerX: 0,
      centerZ: 0,
      leaveTargetX: LESNY_DOM_BASE.x,
      leaveTargetZ: LESNY_DOM_BASE.z,
      walkPhase: 0,
      visuals: dogVis,
    };

    // 2. Colorful Winter Tourists along roads
    const jacketColors = ['#ef4444', '#0ea5e9', '#a855f7', '#eab308', '#10b981', '#f97316'];
    const touristSegIndices = [2, 5, 6, 17, 19, 22].filter((idx) => idx < SAMPLED_SEGMENTS.length);
    touristSegIndices.forEach((segIdx, idx) => {
      const vis = createTouristMesh(jacketColors[idx % jacketColors.length]);
      this.group.add(vis.group);
      const seg = SAMPLED_SEGMENTS[segIdx];
      this.tourists.push({
        segIdx,
        sampleIdx: Math.min(seg.samples.length - 1, Math.floor(seg.samples.length * 0.45)),
        dir: idx % 2 === 0 ? 1 : -1,
        side: idx % 2 === 0 ? 1 : -1,
        lateralOffset: seg.segment.halfWidth + 0.35,
        phase: Math.random() * 6,
        visuals: vis,
      });
    });

    // 3. White Mountain Rams (some roaming roadside near Leśny Dom & valley, others in meadows)
    const ramSeeds = [
      { x: 28, z: -20, roadRoamer: true },
      { x: 35, z: 26, roadRoamer: true },
      { x: -18, z: 24, roadRoamer: true },
      { x: -24, z: -32, roadRoamer: true },
      { x: 4, z: 22, roadRoamer: false },
      { x: -46, z: -26, roadRoamer: false },
      { x: -42, z: 6, roadRoamer: false },
      { x: 52, z: -42, roadRoamer: false },
    ];
    for (const seed of ramSeeds) {
      const vis = createMountainRamMesh();
      this.group.add(vis.group);
      this.rams.push({
        x: seed.x,
        z: seed.z,
        heading: Math.random() * Math.PI * 2,
        turnTimer: 2 + Math.random() * 4,
        phase: Math.random() * 6,
        roadRoamer: seed.roadRoamer,
        state: 'grazing',
        vx: 0,
        vy: 0,
        vz: 0,
        yOffset: 0,
        spinAngle: 0,
        spinSign: 1,
        driftTimer: 0,
        hitCooldown: 0,
        visuals: vis,
      });
    }

    // 4. Majestic Moose with Antlers
    const mooseVis = createMooseMesh();
    mooseVis.group.visible = false;
    this.group.add(mooseVis.group);
    this.moose = {
      active: false,
      cooldown: 16,
      x: 0,
      z: 0,
      startX: 0,
      startZ: 0,
      endX: 0,
      endZ: 0,
      progress: 0,
      heading: 0,
      phase: 0,
      visuals: mooseVis,
    };

    // 5. Green Forestry Guard 4x4 ("Straż Leśna")
    const rangerVis = createRangerSuvMesh(maxAniso);
    this.group.add(rangerVis.group);
    this.ranger = {
      wpIdx: 12,
      t: 0,
      x: FOREST_GUARD_LOOP[12].x,
      z: FOREST_GUARD_LOOP[12].z,
      heading: 0,
      laneOffset: 0.85,
      hornCooldown: 0,
      beaconPhase: 0,
      sirenTimer: 0,
      stopTimer: 0,
      sirenLockout: 0,
      visuals: rangerVis,
    };

    // 5b. Classic White-and-Blue PKS Bus passing "LEŚNY DOM" base
    const busVis = createPksBusMesh(maxAniso);
    busVis.group.visible = false;
    this.group.add(busVis.group);
    this.pksBus = {
      active: false,
      cooldown: 5.0,
      wpIdx: 3,
      t: 0,
      x: PKS_BUS_ROUTE[3].x,
      z: PKS_BUS_ROUTE[3].z,
      heading: 0,
      blocked: false,
      clearTimer: 0,
      hornCooldown: 0,
      collisionStopTimer: 0,
      headlightFlashTimer: 0,
      visuals: busVis,
    };

    // 6. Two Scout Drones patrolling the valley sky
    const droneConfigs = [
      { cx: 4, cz: -28, rx: 34, rz: 46, speed: 0.28, angle: 0.4, heightOffset: 16 },
      { cx: -22, cz: 26, rx: 30, rz: 42, speed: -0.24, angle: 3.1, heightOffset: 18 },
    ];
    for (const cfg of droneConfigs) {
      const vis = createScoutDroneMesh();
      this.group.add(vis.group);
      this.drones.push({ ...cfg, visuals: vis });
    }

    // 7. Hidden Easter Egg: Green Alien Photographer
    const alienVis = createAlienPhotographerMesh();
    alienVis.group.visible = false;
    this.group.add(alienVis.group);
    this.alien = {
      phase: 'hidden',
      cooldown: 26,
      timer: 0,
      x: 0,
      z: 0,
      fleeDirX: 1,
      fleeDirZ: 0,
      flashAlpha: 0,
      visuals: alienVis,
    };

    // 8. Large Karkonosze Brown Bear emerging from spruce forest
    const bearVis = createBrownBearMesh();
    bearVis.group.visible = false;
    this.group.add(bearVis.group);
    this.bear = {
      phase: 'hidden',
      cooldown: 11.0,
      timer: 0,
      x: 0,
      z: 0,
      targetX: 0,
      targetZ: 0,
      retreatX: 0,
      retreatZ: 0,
      heading: 0,
      walkPhase: 0,
      standProgress: 0,
      growlPlayed: false,
      visuals: bearVis,
    };

    // 9. Rare humorous event: Santa Claus on Red Motorcycle near "LEŚNY DOM"
    const santaVis = createSantaMotorcycleMesh(maxAniso);
    santaVis.group.visible = false;
    this.group.add(santaVis.group);
    this.santa = {
      active: false,
      cooldown: 24.0,
      wpIdx: 0,
      t: 0,
      x: PKS_BUS_ROUTE[0].x,
      z: PKS_BUS_ROUTE[0].z,
      heading: 0,
      greeted: false,
      flashTimer: 0,
      visuals: santaVis,
    };
  }

  public reset(): void {
    this.dog.phase = 'idle';
    this.dog.stopTimer = 0;
    this.dog.movedSinceStop = true;
    this.dog.visuals.group.visible = false;

    this.moose.active = false;
    this.moose.cooldown = 16;
    this.moose.visuals.group.visible = false;

    this.ranger.wpIdx = 12;
    this.ranger.t = 0;
    this.ranger.x = FOREST_GUARD_LOOP[12].x;
    this.ranger.z = FOREST_GUARD_LOOP[12].z;
    this.ranger.laneOffset = 0.85;
    this.ranger.hornCooldown = 0;
    this.ranger.sirenTimer = 0;
    this.ranger.stopTimer = 0;
    this.ranger.sirenLockout = 0;

    this.pksBus.active = false;
    this.pksBus.cooldown = 5.0;
    this.pksBus.wpIdx = 3;
    this.pksBus.t = 0;
    this.pksBus.x = PKS_BUS_ROUTE[3].x;
    this.pksBus.z = PKS_BUS_ROUTE[3].z;
    this.pksBus.blocked = false;
    this.pksBus.clearTimer = 0;
    this.pksBus.hornCooldown = 0;
    this.pksBus.collisionStopTimer = 0;
    this.pksBus.headlightFlashTimer = 0;
    this.pksBus.visuals.group.visible = false;

    for (const r of this.rams) {
      r.state = 'grazing';
      r.yOffset = 0;
      r.spinAngle = 0;
      r.hitCooldown = 0;
      r.visuals.group.rotation.z = 0;
    }

    this.alien.phase = 'hidden';
    this.alien.cooldown = 26;
    this.alien.flashAlpha = 0;
    this.alien.visuals.flashLight.intensity = 0;
    this.alien.visuals.group.visible = false;

    this.bear.phase = 'hidden';
    this.bear.cooldown = 11.0;
    this.bear.standProgress = 0;
    this.bear.growlPlayed = false;
    this.bear.visuals.group.visible = false;

    this.santa.active = false;
    this.santa.cooldown = 24.0;
    this.santa.wpIdx = 0;
    this.santa.t = 0;
    this.santa.greeted = false;
    this.santa.flashTimer = 0;
    this.santa.visuals.group.visible = false;
  }

  public getBearGroup(): THREE.Group | null {
    return this.bear.phase !== 'hidden' ? this.bear.visuals.group : null;
  }

  public triggerBearReaction(plowX: number, plowZ: number): boolean {
    const b = this.bear;
    if (b.phase === 'hidden' || b.phase === 'rearing') return false;
    b.phase = 'rearing';
    b.timer = 2.4;
    b.growlPlayed = false;
    b.heading = Math.atan2(plowX - b.x, plowZ - b.z);
    return true;
  }

  public getVehicleColliders(): readonly VehicleCollider[] {
    this.activeVehicleColliders.length = 0;

    this.rangerCollider.x = this.ranger.x;
    this.rangerCollider.z = this.ranger.z;
    this.rangerCollider.cos = Math.cos(this.ranger.heading);
    this.rangerCollider.sin = Math.sin(this.ranger.heading);
    this.activeVehicleColliders.push(this.rangerCollider);

    if (this.pksBus.active) {
      this.busCollider.x = this.pksBus.x;
      this.busCollider.z = this.pksBus.z;
      this.busCollider.cos = Math.cos(this.pksBus.heading);
      this.busCollider.sin = Math.sin(this.pksBus.heading);
      this.activeVehicleColliders.push(this.busCollider);
    }

    return this.activeVehicleColliders;
  }

  public notifyVehicleCollision(type: 'ranger' | 'bus'): 'ranger_siren' | 'bus_horn' | null {
    if (type === 'ranger') {
      this.ranger.stopTimer = 1.65;
      if (this.ranger.sirenLockout <= 0) {
        this.ranger.sirenTimer = 1.0;
        this.ranger.sirenLockout = 1.35;
        return 'ranger_siren';
      }
      return null;
    }

    if (this.pksBus.active) {
      this.pksBus.blocked = true;
      this.pksBus.clearTimer = 0;
      this.pksBus.collisionStopTimer = 1.4;
      this.pksBus.headlightFlashTimer = 1.4;
      if (this.pksBus.hornCooldown <= 0) {
        this.pksBus.hornCooldown = 2.6;
        return 'bus_horn';
      }
    }
    return null;
  }

  public update(
    delta: number,
    isPlaying: boolean,
    plowX: number,
    plowZ: number,
    plowHeading: number,
    plowSpeed: number,
    events: LivingWorldEvents
  ): LivingWorldStepResult {
    if (this.mooseWarnCooldown > 0) this.mooseWarnCooldown -= delta;

    // Update Drones even in menu orbit for lively scenery
    const droneProximity = this.updateDrones(delta, plowX, plowZ);
    this.updateRams(delta, isPlaying, plowX, plowZ, plowHeading, events);
    this.updateTourists(delta, plowX, plowZ);
    this.updateRangerSuv(delta, isPlaying, plowX, plowZ, events);
    this.updatePksBus(delta, isPlaying, plowX, plowZ, events);

    let mooseBlockingPlow = false;
    if (isPlaying) {
      this.updatePodhalanDog(delta, plowX, plowZ, plowSpeed, events);
      mooseBlockingPlow = this.updateMoose(delta, plowX, plowZ, plowHeading, events);
      this.updateAlien(delta, plowX, plowZ, plowHeading, events);
      this.updateBear(delta, plowX, plowZ, events);
      this.updateSanta(delta, plowX, plowZ, events);
    }

    return { mooseBlockingPlow, droneProximity };
  }

  private updatePodhalanDog(
    delta: number,
    plowX: number,
    plowZ: number,
    plowSpeed: number,
    events: LivingWorldEvents
  ): void {
    const d = this.dog;
    const absSpd = Math.abs(plowSpeed);

    if (absSpd > 1.2) {
      d.stopTimer = 0;
      d.movedSinceStop = true;
    } else if (d.phase === 'idle' && d.movedSinceStop) {
      d.stopTimer += delta;
      if (d.stopTimer >= 2.0) {
        d.movedSinceStop = false;
        d.stopTimer = 0;
        // Spawn dog on roadside shoulder toward Leśny Dom / forest
        const toBaseX = LESNY_DOM_BASE.x - plowX;
        const toBaseZ = LESNY_DOM_BASE.z - plowZ;
        const baseLen = Math.hypot(toBaseX, toBaseZ) || 1;
        const dirX = toBaseX / baseLen;
        const dirZ = toBaseZ / baseLen;

        d.x = plowX + dirX * 10.5;
        d.z = plowZ + dirZ * 10.5;
        d.centerX = plowX;
        d.centerZ = plowZ;
        d.orbitAngle = Math.atan2(d.z - plowZ, d.x - plowX);
        d.orbitTraveled = 0;
        d.leaveTargetX = d.x + dirX * 9.0;
        d.leaveTargetZ = d.z + dirZ * 9.0;
        d.phase = 'approaching';
        d.visuals.group.visible = true;
        events.onDogBark();
      }
    }

    if (d.phase === 'idle') return;

    const orbitRadius = 5.0;
    let moveSpeed = 7.4;

    if (d.phase === 'approaching') {
      const tx = d.centerX + Math.cos(d.orbitAngle) * orbitRadius;
      const tz = d.centerZ + Math.sin(d.orbitAngle) * orbitRadius;
      const dx = tx - d.x;
      const dz = tz - d.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.45) {
        d.phase = 'circling';
      } else {
        d.x += (dx / dist) * moveSpeed * delta;
        d.z += (dz / dist) * moveSpeed * delta;
        d.heading = Math.atan2(dx, dz);
      }
    } else if (d.phase === 'circling') {
      const angVel = 2.35; // ~2.67s for full circle
      const step = angVel * delta;
      d.orbitAngle += step;
      d.orbitTraveled += step;
      const nx = d.centerX + Math.cos(d.orbitAngle) * orbitRadius;
      const nz = d.centerZ + Math.sin(d.orbitAngle) * orbitRadius;
      d.heading = Math.atan2(nx - d.x, nz - d.z);
      d.x = nx;
      d.z = nz;

      if (d.orbitTraveled >= Math.PI * 2) {
        d.phase = 'leaving';
        events.onDogBark();
      }
    } else if (d.phase === 'leaving') {
      moveSpeed = 6.2;
      const dx = d.leaveTargetX - d.x;
      const dz = d.leaveTargetZ - d.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.7 || Math.hypot(d.x - plowX, d.z - plowZ) > 22) {
        d.phase = 'idle';
        d.visuals.group.visible = false;
        return;
      }
      d.x += (dx / dist) * moveSpeed * delta;
      d.z += (dz / dist) * moveSpeed * delta;
      d.heading = Math.atan2(dx, dz);
    }

    // Animate gallop & wagging tail
    d.walkPhase += delta * 15;
    const gy = getGroundHeight(d.x, d.z) + 0.08 + Math.abs(Math.sin(d.walkPhase)) * 0.09;
    d.visuals.group.position.set(d.x, gy, d.z);
    d.visuals.group.rotation.y = d.heading;

    const swing = Math.sin(d.walkPhase) * 0.65;
    d.visuals.legs[0].rotation.x = swing;
    d.visuals.legs[1].rotation.x = -swing;
    d.visuals.legs[2].rotation.x = -swing;
    d.visuals.legs[3].rotation.x = swing;
    d.visuals.tail.rotation.z = Math.sin(d.walkPhase * 1.4) * 0.45;
  }

  private updateTourists(delta: number, plowX: number, plowZ: number): void {
    for (const t of this.tourists) {
      const seg = SAMPLED_SEGMENTS[t.segIdx];
      const pts = seg.samples;
      if (pts.length < 2) continue;

      const cur = pts[t.sampleIdx];
      const nextIdx = Math.max(0, Math.min(pts.length - 1, t.sampleIdx + t.dir));
      const nxt = pts[nextIdx];
      const tx = nxt.x - cur.x;
      const tz = nxt.z - cur.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      const wx = cur.x + nx * t.lateralOffset * t.side;
      const wz = cur.z + nz * t.lateralOffset * t.side;
      const distToPlow = Math.hypot(wx - plowX, wz - plowZ);
      const dodging = distToPlow < 12.0;

      const targetOffset = dodging ? seg.segment.halfWidth + 2.05 : seg.segment.halfWidth + 0.35;
      t.lateralOffset = THREE.MathUtils.damp(t.lateralOffset, targetOffset, dodging ? 9.0 : 3.0, delta);

      if (!dodging) {
        t.phase += delta * 2.2;
        if (Math.floor(t.phase) !== Math.floor(t.phase - delta * 2.2)) {
          t.sampleIdx += t.dir;
          if (t.sampleIdx >= pts.length - 1) {
            t.sampleIdx = pts.length - 1;
            t.dir = -1;
          } else if (t.sampleIdx <= 0) {
            t.sampleIdx = 0;
            t.dir = 1;
          }
        }
      } else {
        t.phase += delta * 8.0;
      }

      const finalX = cur.x + nx * t.lateralOffset * t.side;
      const finalZ = cur.z + nz * t.lateralOffset * t.side;
      const gy = getGroundHeight(finalX, finalZ);
      t.visuals.group.position.set(finalX, gy, finalZ);

      if (dodging) {
        t.visuals.group.rotation.y = Math.atan2(plowX - finalX, plowZ - finalZ);
        // Wave right arm cheerfully
        t.visuals.rightArm.rotation.z = -2.2 + Math.sin(t.phase * 1.6) * 0.48;
        t.visuals.leftLeg.rotation.x = 0;
        t.visuals.rightLeg.rotation.x = 0;
      } else {
        t.visuals.group.rotation.y = Math.atan2(tx * t.dir, tz * t.dir);
        t.visuals.rightArm.rotation.z = -0.15;
        const step = Math.sin(t.phase * 3.5) * 0.45;
        t.visuals.leftLeg.rotation.x = step;
        t.visuals.rightLeg.rotation.x = -step;
      }
    }
  }

  private updateRams(
    delta: number,
    isPlaying: boolean,
    plowX: number,
    plowZ: number,
    plowHeading: number,
    events: LivingWorldEvents
  ): void {
    const fwdX = Math.sin(plowHeading);
    const fwdZ = Math.cos(plowHeading);
    const bladeX = plowX + fwdX * 3.1;
    const bladeZ = plowZ + fwdZ * 3.1;
    const midX = plowX + fwdX * 0.5;
    const midZ = plowZ + fwdZ * 0.5;
    const rearX = plowX - fwdX * 1.4;
    const rearZ = plowZ - fwdZ * 1.4;

    for (const r of this.rams) {
      if (r.hitCooldown > 0) r.hitCooldown -= delta;

      if (r.state === 'airborne') {
        r.x += r.vx * delta;
        r.z += r.vz * delta;
        r.yOffset += r.vy * delta;
        r.vy -= 19.5 * delta;
        r.spinAngle += delta * 11.5 * r.spinSign;

        const gy = getGroundHeight(r.x, r.z);
        if (r.yOffset <= 0) {
          r.yOffset = 0;
          r.state = 'in_drift';
          r.driftTimer = 1.65;
          r.visuals.group.position.set(r.x, gy - 0.14, r.z);
          r.visuals.group.rotation.z = r.spinSign * 0.52;
          events.onSheepBounce(r.x, r.z, true);
        } else {
          r.visuals.group.position.set(r.x, gy + r.yOffset, r.z);
          r.visuals.group.rotation.z = r.spinAngle;
        }
        continue;
      }

      if (r.state === 'in_drift') {
        r.driftTimer -= delta;
        r.phase += delta * 14.0;
        const gy = getGroundHeight(r.x, r.z);
        r.visuals.group.position.set(r.x, gy - 0.14, r.z);
        r.visuals.group.rotation.z = r.spinSign * 0.52;

        const wiggle = Math.sin(r.phase) * 0.45;
        r.visuals.legs[0].rotation.x = wiggle;
        r.visuals.legs[1].rotation.x = -wiggle;
        r.visuals.legs[2].rotation.x = -wiggle;
        r.visuals.legs[3].rotation.x = wiggle;

        if (r.driftTimer <= 0) {
          r.state = 'grazing';
          r.visuals.group.rotation.z = 0;
          r.heading = Math.atan2(r.vx, r.vz);
        }
        continue;
      }

      // Check plow touch -> safe comical sideways bounce into snowbank!
      if (isPlaying && r.hitCooldown <= 0) {
        const hitBlade = Math.hypot(r.x - bladeX, r.z - bladeZ) < 2.65;
        const hitMid = Math.hypot(r.x - midX, r.z - midZ) < 2.25;
        const hitRear = Math.hypot(r.x - rearX, r.z - rearZ) < 2.15;

        if (hitBlade || hitMid || hitRear) {
          // Right vector in Three.js XZ for heading h: (cos(h), -sin(h))
          const rightX = fwdZ;
          const rightZ = -fwdX;
          const sideDot = (r.x - plowX) * rightX + (r.z - plowZ) * rightZ;
          let sideSign = sideDot >= 0 ? 1 : -1;

          let outX = rightX * sideSign;
          let outZ = rightZ * sideSign;

          // Prefer pushing off the road into a roadside snowdrift (and never into a pond)
          const roadCheck = nearestPointOnRoadNetwork(r.x, r.z);
          if (roadCheck.dist < roadCheck.halfWidth + 2.8 && roadCheck.dist > 0.05) {
            const roadOutX = (r.x - roadCheck.px) / roadCheck.dist;
            const roadOutZ = (r.z - roadCheck.pz) / roadCheck.dist;
            const bx = outX + roadOutX * 0.7;
            const bz = outZ + roadOutZ * 0.7;
            const bLen = Math.hypot(bx, bz) || 1;
            outX = bx / bLen;
            outZ = bz / bLen;
          }

          if (isInsideAnyPond(r.x + outX * 5.0, r.z + outZ * 5.0, 2.0)) {
            sideSign = -sideSign;
            outX = -outX;
            outZ = -outZ;
          }

          r.state = 'airborne';
          r.vx = outX * 9.5;
          r.vz = outZ * 9.5;
          r.vy = 6.8;
          r.yOffset = 0.2;
          r.spinSign = sideSign;
          r.spinAngle = 0;
          r.hitCooldown = 3.2;
          events.onSheepBounce(r.x, r.z, false);
          continue;
        }
      }

      r.turnTimer -= delta;
      if (r.turnTimer <= 0) {
        r.turnTimer = 2.5 + Math.random() * 4.5;
        r.heading += (Math.random() - 0.5) * 1.9;
      }

      const step = 1.15 * delta;
      const nx = r.x + Math.sin(r.heading) * step;
      const nz = r.z + Math.cos(r.heading) * step;
      const roadCheck = nearestPointOnRoadNetwork(nx, nz);

      const zoneOk = r.roadRoamer
        ? roadCheck.dist < roadCheck.halfWidth + 9.0
        : roadCheck.dist > roadCheck.halfWidth + 3.2;

      if (
        zoneOk &&
        !isInsideAnyPond(nx, nz, 3.0) &&
        nx > -105 &&
        nx < 90 &&
        nz > -105 &&
        nz < 105
      ) {
        r.x = nx;
        r.z = nz;
      } else {
        r.heading += Math.PI * 0.72;
      }

      r.phase += delta * 5.2;
      const gy = getGroundHeight(r.x, r.z);
      r.visuals.group.position.set(r.x, gy, r.z);
      r.visuals.group.rotation.y = r.heading;
      r.visuals.group.rotation.z = 0;

      const legSwing = Math.sin(r.phase) * 0.32;
      r.visuals.legs[0].rotation.x = legSwing;
      r.visuals.legs[1].rotation.x = -legSwing;
      r.visuals.legs[2].rotation.x = -legSwing;
      r.visuals.legs[3].rotation.x = legSwing;
    }
  }

  private updateMoose(
    delta: number,
    plowX: number,
    plowZ: number,
    plowHeading: number,
    events: LivingWorldEvents
  ): boolean {
    const m = this.moose;
    if (!m.active) {
      m.cooldown -= delta;
      if (m.cooldown <= 0) {
        // Pick a road segment reasonably close (~24..48m) ahead or nearby so the player witnesses the crossing!
        let bestCandidate: { cx: number; cz: number; nx: number; nz: number } | null = null;
        for (let attempt = 0; attempt < 20; attempt++) {
          const seg = SAMPLED_SEGMENTS[Math.floor(Math.random() * SAMPLED_SEGMENTS.length)];
          const idx = Math.floor(seg.samples.length * (0.25 + Math.random() * 0.5));
          const p = seg.samples[idx];
          const pNext = seg.samples[Math.min(seg.samples.length - 1, idx + 1)];
          const dist = Math.hypot(p.x - plowX, p.z - plowZ);
          if (dist > 22 && dist < 52 && !isInsideAnyPond(p.x, p.z, 5)) {
            const tx = pNext.x - p.x;
            const tz = pNext.z - p.z;
            const l = Math.hypot(tx, tz) || 1;
            bestCandidate = { cx: p.x, cz: p.z, nx: -tz / l, nz: tx / l };
            break;
          }
        }
        if (bestCandidate) {
          const sign = Math.random() < 0.5 ? 1 : -1;
          m.startX = bestCandidate.cx - bestCandidate.nx * 14 * sign;
          m.startZ = bestCandidate.cz - bestCandidate.nz * 14 * sign;
          m.endX = bestCandidate.cx + bestCandidate.nx * 14 * sign;
          m.endZ = bestCandidate.cz + bestCandidate.nz * 14 * sign;
          m.x = m.startX;
          m.z = m.startZ;
          m.progress = 0;
          m.heading = Math.atan2(m.endX - m.startX, m.endZ - m.startZ);
          m.active = true;
          m.visuals.group.visible = true;
        } else {
          m.cooldown = 4;
        }
      }
      return false;
    }

    // Majestic slow walk across the road (~28m / 3.1 m/s = 9s crossing)
    m.progress += delta * 0.115;
    if (m.progress >= 1) {
      m.active = false;
      m.cooldown = 24 + Math.random() * 10;
      m.visuals.group.visible = false;
      return false;
    }

    m.x = THREE.MathUtils.lerp(m.startX, m.endX, m.progress);
    m.z = THREE.MathUtils.lerp(m.startZ, m.endZ, m.progress);
    m.phase += delta * 5.0;

    const gy = getGroundHeight(m.x, m.z);
    m.visuals.group.position.set(m.x, gy, m.z);
    m.visuals.group.rotation.y = m.heading;

    const stride = Math.sin(m.phase) * 0.42;
    m.visuals.legs[0].rotation.x = stride;
    m.visuals.legs[1].rotation.x = -stride;
    m.visuals.legs[2].rotation.x = -stride;
    m.visuals.legs[3].rotation.x = stride;

    // Check if Mila's plow needs to stop for the crossing moose
    const dist = Math.hypot(m.x - plowX, m.z - plowZ);
    if (dist < 6.4) {
      const dirX = Math.sin(plowHeading);
      const dirZ = Math.cos(plowHeading);
      const dot = (m.x - plowX) * dirX + (m.z - plowZ) * dirZ;
      if (dot > -1.0) {
        if (this.mooseWarnCooldown <= 0) {
          this.mooseWarnCooldown = 3.5;
          events.onMooseWarning();
        }
        return true;
      }
    }
    return false;
  }

  private updateRangerSuv(
    delta: number,
    isPlaying: boolean,
    plowX: number,
    plowZ: number,
    events: LivingWorldEvents
  ): void {
    const r = this.ranger;
    if (r.hornCooldown > 0) r.hornCooldown -= delta;
    if (r.sirenTimer > 0) r.sirenTimer = Math.max(0, r.sirenTimer - delta);
    if (r.stopTimer > 0) r.stopTimer = Math.max(0, r.stopTimer - delta);
    if (r.sirenLockout > 0) r.sirenLockout = Math.max(0, r.sirenLockout - delta);

    const sirenActive = r.sirenTimer > 0;
    r.beaconPhase += delta * (sirenActive ? 28 : 10);
    const flash = 0.5 + 0.5 * Math.sin(r.beaconPhase);
    const beaconMat = r.visuals.beaconMesh.material as THREE.MeshStandardMaterial;
    if (sirenActive) {
      beaconMat.emissive.set(flash > 0.5 ? '#3b82f6' : '#ef4444');
      beaconMat.emissiveIntensity = 2.0 + flash * 5.5;
      r.visuals.beaconLight.color.set(flash > 0.5 ? '#60a5fa' : '#f87171');
      r.visuals.beaconLight.intensity = 4.0 + flash * 10.0;
    } else {
      beaconMat.emissive.set('#f59e0b');
      beaconMat.emissiveIntensity = 1.0 + flash * 3.5;
      r.visuals.beaconLight.color.set('#fbbf24');
      r.visuals.beaconLight.intensity = 1.5 + flash * 4.5;
    }

    const wpA = FOREST_GUARD_LOOP[r.wpIdx];
    const nextIdx = (r.wpIdx + 1) % FOREST_GUARD_LOOP.length;
    const wpB = FOREST_GUARD_LOOP[nextIdx];
    const segLen = Math.hypot(wpB.x - wpA.x, wpB.z - wpA.z) || 1;

    const distToPlow = Math.hypot(r.x - plowX, r.z - plowZ);
    const heldByCollision = r.stopTimer > 0 || (isPlaying && distToPlow < 5.1);
    const speed = heldByCollision ? 0 : distToPlow < 9.5 ? 6.5 : 11.2;

    if (isPlaying && !heldByCollision && distToPlow < 14.0 && r.hornCooldown <= 0) {
      r.hornCooldown = 14.0;
      events.onRangerHorn();
    }

    if (speed > 0) {
      r.t += (speed * delta) / segLen;
      while (r.t >= 1) {
        r.t -= 1;
        r.wpIdx = (r.wpIdx + 1) % FOREST_GUARD_LOOP.length;
      }
      const targetLane = distToPlow < 15.0 ? 1.45 : 0.85;
      r.laneOffset = THREE.MathUtils.damp(r.laneOffset, targetLane, 4.0, delta);
    }

    const a = FOREST_GUARD_LOOP[r.wpIdx];
    const b = FOREST_GUARD_LOOP[(r.wpIdx + 1) % FOREST_GUARD_LOOP.length];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const rightX = -tz / len;
    const rightZ = tx / len;

    r.x = THREE.MathUtils.lerp(a.x, b.x, r.t) + rightX * r.laneOffset;
    r.z = THREE.MathUtils.lerp(a.z, b.z, r.t) + rightZ * r.laneOffset;
    r.heading = Math.atan2(tx, tz);

    const gy = getGroundHeight(r.x, r.z) + 0.08;
    r.visuals.group.position.set(r.x, gy, r.z);

    getGroundNormal(r.x, r.z, _nrm);
    _fwd.set(Math.sin(r.heading), 0, Math.cos(r.heading)).normalize();
    _right.crossVectors(_nrm, _fwd).normalize();
    _fwd.crossVectors(_right, _nrm).normalize();
    _mat.makeBasis(_right, _nrm, _fwd);
    _q.setFromRotationMatrix(_mat);
    r.visuals.group.quaternion.slerp(_q, Math.min(1, delta * 10));

    for (const w of r.visuals.wheels) {
      w.rotation.x += speed * delta * 2.2;
    }
  }

  private updatePksBus(
    delta: number,
    isPlaying: boolean,
    plowX: number,
    plowZ: number,
    events: LivingWorldEvents
  ): void {
    const b = this.pksBus;
    if (b.hornCooldown > 0) b.hornCooldown = Math.max(0, b.hornCooldown - delta);
    if (b.collisionStopTimer > 0) b.collisionStopTimer = Math.max(0, b.collisionStopTimer - delta);
    if (b.headlightFlashTimer > 0) b.headlightFlashTimer = Math.max(0, b.headlightFlashTimer - delta);

    if (!b.active) {
      if (!isPlaying) return;
      b.cooldown -= delta;
      if (b.cooldown <= 0) {
        const spawnPt = PKS_BUS_ROUTE[b.wpIdx];
        if (Math.hypot(spawnPt.x - plowX, spawnPt.z - plowZ) < 16.0) {
          b.cooldown = 2.0;
          return;
        }
        b.active = true;
        b.blocked = false;
        b.clearTimer = 0;
        b.t = 0;
        b.x = spawnPt.x;
        b.z = spawnPt.z;
        const nextPt = PKS_BUS_ROUTE[Math.min(PKS_BUS_ROUTE.length - 1, b.wpIdx + 1)];
        b.heading = Math.atan2(nextPt.x - spawnPt.x, nextPt.z - spawnPt.z);
        b.visuals.group.visible = true;
      }
      return;
    }

    const fwdX = Math.sin(b.heading);
    const fwdZ = Math.cos(b.heading);
    const dx = plowX - b.x;
    const dz = plowZ - b.z;
    const ahead = dx * fwdX + dz * fwdZ;
    const lat = Math.abs(-dx * fwdZ + dz * fwdX);

    const plowBlockingCorridor = isPlaying && ahead > -1.2 && ahead < 13.5 && lat < 3.45;
    if (plowBlockingCorridor || b.collisionStopTimer > 0) {
      b.clearTimer = 0;
      if (!b.blocked) {
        b.blocked = true;
        events.onBusBlocked();
        if (b.hornCooldown <= 0) {
          b.hornCooldown = 3.8;
          events.onBusHorn();
        }
      } else if (isPlaying && b.hornCooldown <= 0) {
        b.hornCooldown = 4.2;
        events.onBusHorn();
      }
      b.headlightFlashTimer = Math.max(b.headlightFlashTimer, 0.35);
    } else if (b.blocked) {
      b.clearTimer += delta;
      if (b.clearTimer >= 0.45) {
        b.blocked = false;
        b.clearTimer = 0;
      }
    }

    const speed = b.blocked || b.collisionStopTimer > 0 ? 0 : 9.4;

    if (speed > 0) {
      const wpA = PKS_BUS_ROUTE[b.wpIdx];
      const wpB = PKS_BUS_ROUTE[b.wpIdx + 1];
      const segLen = Math.hypot(wpB.x - wpA.x, wpB.z - wpA.z) || 1;
      b.t += (speed * delta) / segLen;
      while (b.t >= 1) {
        b.t -= 1;
        b.wpIdx += 1;
        if (b.wpIdx >= PKS_BUS_ROUTE.length - 1) {
          b.active = false;
          b.blocked = false;
          b.wpIdx = 0;
          b.t = 0;
          b.cooldown = 16.0;
          b.visuals.group.visible = false;
          return;
        }
      }
    }

    const a = PKS_BUS_ROUTE[b.wpIdx];
    const c = PKS_BUS_ROUTE[b.wpIdx + 1];
    const tx = c.x - a.x;
    const tz = c.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    // Slight lane bias (0.25m) while keeping bus prominent on narrow eastern mountain road
    const sideX = -tz / len;
    const sideZ = tx / len;

    b.x = THREE.MathUtils.lerp(a.x, c.x, b.t) + sideX * 0.25;
    b.z = THREE.MathUtils.lerp(a.z, c.z, b.t) + sideZ * 0.25;
    b.heading = Math.atan2(tx, tz);

    const gy = getGroundHeight(b.x, b.z) + 0.08;
    b.visuals.group.position.set(b.x, gy, b.z);

    getGroundNormal(b.x, b.z, _nrm);
    _fwd.set(Math.sin(b.heading), 0, Math.cos(b.heading)).normalize();
    _right.crossVectors(_nrm, _fwd).normalize();
    _fwd.crossVectors(_right, _nrm).normalize();
    _mat.makeBasis(_right, _nrm, _fwd);
    _q.setFromRotationMatrix(_mat);
    b.visuals.group.quaternion.slerp(_q, Math.min(1, delta * 10));

    const targetIntensity =
      b.blocked || b.headlightFlashTimer > 0
        ? Math.sin(performance.now() * 0.018) > 0
          ? 5.5
          : 1.0
        : 2.2;
    for (const hl of b.visuals.headlights) {
      (hl.material as THREE.MeshStandardMaterial).emissiveIntensity = targetIntensity;
    }

    for (const w of b.visuals.wheels) {
      w.rotation.x += speed * delta * 1.9;
    }
  }

  private updateDrones(delta: number, plowX: number, plowZ: number): number {
    let maxProx = 0;
    for (const d of this.drones) {
      d.angle += d.speed * delta;
      const nx = d.cx + Math.cos(d.angle) * d.rx;
      const nz = d.cz + Math.sin(d.angle) * d.rz;
      const dx = -Math.sin(d.angle) * d.rx * d.speed;
      const dz = Math.cos(d.angle) * d.rz * d.speed;
      const gy = getGroundHeight(nx, nz) + d.heightOffset + Math.sin(d.angle * 3) * 1.4;

      d.visuals.group.position.set(nx, gy, nz);
      d.visuals.group.rotation.set(0.12, Math.atan2(dx, dz), 0);

      for (const rotor of d.visuals.rotors) {
        rotor.rotation.y += delta * 42;
      }
      const blink = Math.sin(d.angle * 18) > 0 ? 3.5 : 0.4;
      (d.visuals.ledMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = blink;

      const dist = Math.hypot(nx - plowX, nz - plowZ);
      const prox = Math.max(0, 1 - dist / 40);
      if (prox > maxProx) maxProx = prox;
    }
    return maxProx;
  }

  private updateAlien(
    delta: number,
    plowX: number,
    plowZ: number,
    plowHeading: number,
    events: LivingWorldEvents
  ): void {
    const a = this.alien;

    // Decay camera flash light & sphere smoothly
    if (a.flashAlpha > 0) {
      a.flashAlpha = Math.max(0, a.flashAlpha - delta * 2.8);
      a.visuals.flashLight.intensity = a.flashAlpha * 42;
      (a.visuals.flashSphere.material as THREE.MeshBasicMaterial).opacity = a.flashAlpha;
    }

    if (a.phase === 'hidden') {
      a.cooldown -= delta;
      if (a.cooldown <= 0) {
        const dirX = Math.sin(plowHeading);
        const dirZ = Math.cos(plowHeading);
        const rightX = -dirZ;
        const rightZ = dirX;
        const side = Math.random() < 0.5 ? 1 : -1;

        const targetX = plowX + dirX * 16 + rightX * side * 6;
        const targetZ = plowZ + dirZ * 16 + rightZ * side * 6;
        const roadInfo = nearestPointOnRoadNetwork(targetX, targetZ);
        const rx = targetX - roadInfo.px;
        const rz = targetZ - roadInfo.pz;
        const rLen = Math.hypot(rx, rz) || 1;

        // Stand right at roadside forest edge looking toward Mila's plow
        a.x = roadInfo.px + (rx / rLen) * (roadInfo.halfWidth + 1.8);
        a.z = roadInfo.pz + (rz / rLen) * (roadInfo.halfWidth + 1.8);
        a.fleeDirX = rx / rLen;
        a.fleeDirZ = rz / rLen;
        a.phase = 'posing';
        a.timer = 0.75;
        a.visuals.group.visible = true;
      }
      return;
    }

    if (a.phase === 'posing') {
      a.timer -= delta;
      const gy = getGroundHeight(a.x, a.z);
      a.visuals.group.position.set(a.x, gy, a.z);
      a.visuals.group.rotation.y = Math.atan2(plowX - a.x, plowZ - a.z);

      if (a.timer <= 0) {
        // SNAP PHOTO FLASH!
        a.flashAlpha = 1.0;
        a.visuals.flashLight.intensity = 42;
        (a.visuals.flashSphere.material as THREE.MeshBasicMaterial).opacity = 1.0;
        events.onAlienFlash();
        a.phase = 'fleeing';
        a.timer = 2.6;
      }
      return;
    }

    if (a.phase === 'fleeing') {
      a.timer -= delta;
      a.x += a.fleeDirX * 11.5 * delta;
      a.z += a.fleeDirZ * 11.5 * delta;
      const gy = getGroundHeight(a.x, a.z) + Math.abs(Math.sin(a.timer * 18)) * 0.25;
      a.visuals.group.position.set(a.x, gy, a.z);
      a.visuals.group.rotation.y = Math.atan2(a.fleeDirX, a.fleeDirZ);

      if (a.timer <= 0) {
        a.phase = 'hidden';
        a.cooldown = 42 + Math.random() * 22;
        a.visuals.group.visible = false;
      }
    }
  }

  private updateBear(delta: number, plowX: number, plowZ: number, events: LivingWorldEvents): void {
    const b = this.bear;

    if (b.phase === 'hidden') {
      b.cooldown -= delta;
      if (b.cooldown <= 0) {
        // Pick a forested roadside clearing ~22..42m from Mila's plow
        let found = false;
        for (let attempt = 0; attempt < 24; attempt++) {
          const seg = SAMPLED_SEGMENTS[Math.floor(Math.random() * SAMPLED_SEGMENTS.length)];
          const p = seg.samples[Math.floor(seg.samples.length * (0.2 + Math.random() * 0.6))];
          const d = Math.hypot(p.x - plowX, p.z - plowZ);
          if (d < 18 || d > 44) continue;

          const ang = Math.random() * Math.PI * 2;
          const outX = Math.cos(ang);
          const outZ = Math.sin(ang);
          const edgeX = p.x + outX * (seg.segment.halfWidth + 2.8);
          const edgeZ = p.z + outZ * (seg.segment.halfWidth + 2.8);
          const deepX = p.x + outX * (seg.segment.halfWidth + 18.0);
          const deepZ = p.z + outZ * (seg.segment.halfWidth + 18.0);

          if (
            !isInsideAnyPond(edgeX, edgeZ, 3.5) &&
            !isInsideAnyPond(deepX, deepZ, 3.5) &&
            Math.hypot(edgeX - LESNY_DOM_BASE.x, edgeZ - LESNY_DOM_BASE.z) > 10
          ) {
            b.x = deepX;
            b.z = deepZ;
            b.retreatX = deepX;
            b.retreatZ = deepZ;
            b.targetX = edgeX;
            b.targetZ = edgeZ;
            b.heading = Math.atan2(edgeX - deepX, edgeZ - deepZ);
            b.standProgress = 0;
            b.growlPlayed = false;
            b.phase = 'approaching';
            b.timer = 9.0;
            b.visuals.group.visible = true;
            found = true;
            break;
          }
        }
        if (!found) b.cooldown = 3.0;
      }
      return;
    }

    const distToPlow = Math.hypot(b.x - plowX, b.z - plowZ);

    if (b.phase === 'approaching') {
      b.timer -= delta;
      const dx = b.targetX - b.x;
      const dz = b.targetZ - b.z;
      const dist = Math.hypot(dx, dz);

      if (distToPlow < 11.0) {
        b.phase = 'rearing';
        b.timer = 2.45;
        b.growlPlayed = false;
        b.heading = Math.atan2(plowX - b.x, plowZ - b.z);
      } else if (dist < 0.7 || b.timer <= 0) {
        b.phase = 'rearing';
        b.timer = 2.1;
        b.growlPlayed = false;
        b.heading = Math.atan2(plowX - b.x, plowZ - b.z);
      } else {
        const spd = 3.1;
        b.x += (dx / dist) * spd * delta;
        b.z += (dz / dist) * spd * delta;
        b.heading = Math.atan2(dx, dz);
        b.walkPhase += delta * 6.5;
      }
    } else if (b.phase === 'rearing') {
      b.timer -= delta;
      b.standProgress = THREE.MathUtils.damp(b.standProgress, 1.0, 6.5, delta);
      if (!b.growlPlayed && b.standProgress > 0.35) {
        b.growlPlayed = true;
        events.onBearGrowl();
      }
      if (b.timer <= 0) {
        b.phase = 'retreating';
        b.timer = 5.5;
      }
    } else if (b.phase === 'retreating') {
      b.timer -= delta;
      b.standProgress = THREE.MathUtils.damp(b.standProgress, 0.0, 5.5, delta);
      const dx = b.retreatX - b.x;
      const dz = b.retreatZ - b.z;
      const dist = Math.hypot(dx, dz);

      if (b.standProgress < 0.35 && dist > 0.6) {
        const spd = 3.5;
        b.x += (dx / dist) * spd * delta;
        b.z += (dz / dist) * spd * delta;
        b.heading = Math.atan2(dx, dz);
        b.walkPhase += delta * 7.2;
      }
      if (dist < 1.1 || b.timer <= 0) {
        b.phase = 'hidden';
        b.cooldown = 20.0 + Math.random() * 12.0;
        b.visuals.group.visible = false;
        return;
      }
    }

    // Apply bear transforms & rearing pose
    const gy = getGroundHeight(b.x, b.z);
    b.visuals.group.position.set(b.x, gy, b.z);
    b.visuals.group.rotation.y = b.heading;

    const sp = b.standProgress;
    b.visuals.upperPivot.rotation.x = -1.16 * sp;
    b.visuals.upperPivot.position.y = 0.95 + sp * 0.25;

    const walkSwing = b.phase === 'rearing' ? 0 : Math.sin(b.walkPhase) * 0.42 * (1 - sp);
    b.visuals.hindLegs[0].rotation.x = walkSwing;
    b.visuals.hindLegs[1].rotation.x = -walkSwing;

    const pawWave = sp > 0.2 ? Math.sin(performance.now() * 0.009) * 0.22 * sp : 0;
    b.visuals.leftArm.rotation.x = -walkSwing - 0.38 * sp + pawWave;
    b.visuals.rightArm.rotation.x = walkSwing - 0.38 * sp - pawWave;
    b.visuals.leftArm.rotation.z = -0.35 * sp;
    b.visuals.rightArm.rotation.z = 0.35 * sp;
  }

  private updateSanta(delta: number, plowX: number, plowZ: number, events: LivingWorldEvents): void {
    const s = this.santa;

    if (!s.active) {
      s.cooldown -= delta;
      if (s.cooldown <= 0) {
        // Start near upper eastern valley road (heading past Leśny Dom!) when PKS bus is clear
        const startIdx = 2;
        const pt = PKS_BUS_ROUTE[startIdx];
        const nearBus = this.pksBus.active && Math.hypot(this.pksBus.x - pt.x, this.pksBus.z - pt.z) < 20;
        const nearPlow = Math.hypot(plowX - pt.x, plowZ - pt.z) < 16;
        if (nearBus || nearPlow) {
          s.cooldown = 4.0;
          return;
        }
        s.active = true;
        s.wpIdx = startIdx;
        s.t = 0;
        s.x = pt.x;
        s.z = pt.z;
        s.greeted = false;
        s.flashTimer = 0;
        const nxt = PKS_BUS_ROUTE[startIdx + 1];
        s.heading = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
        s.visuals.group.visible = true;
      }
      return;
    }

    const speed = 15.5;
    const wpA = PKS_BUS_ROUTE[s.wpIdx];
    const wpB = PKS_BUS_ROUTE[s.wpIdx + 1];
    const segLen = Math.hypot(wpB.x - wpA.x, wpB.z - wpA.z) || 1;
    s.t += (speed * delta) / segLen;

    while (s.t >= 1) {
      s.t -= 1;
      s.wpIdx += 1;
      if (s.wpIdx >= PKS_BUS_ROUTE.length - 1) {
        s.active = false;
        s.cooldown = 44.0 + Math.random() * 20.0;
        s.visuals.group.visible = false;
        return;
      }
    }

    const a = PKS_BUS_ROUTE[s.wpIdx];
    const b = PKS_BUS_ROUTE[s.wpIdx + 1];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const sideX = -tz / len;
    const sideZ = tx / len;

    // Slight right offset so Santa zips smoothly past plow or Leśny Dom
    s.x = THREE.MathUtils.lerp(a.x, b.x, s.t) + sideX * 1.1;
    s.z = THREE.MathUtils.lerp(a.z, b.z, s.t) + sideZ * 1.1;
    s.heading = Math.atan2(tx, tz);

    const gy = getGroundHeight(s.x, s.z) + 0.08;
    s.visuals.group.position.set(s.x, gy, s.z);

    getGroundNormal(s.x, s.z, _nrm);
    _fwd.set(Math.sin(s.heading), 0, Math.cos(s.heading)).normalize();
    _right.crossVectors(_nrm, _fwd).normalize();
    _fwd.crossVectors(_right, _nrm).normalize();
    _mat.makeBasis(_right, _nrm, _fwd);
    _q.setFromRotationMatrix(_mat);
    s.visuals.group.quaternion.slerp(_q, Math.min(1, delta * 12));

    for (const w of s.visuals.wheels) {
      w.rotation.x += speed * delta * 2.4;
    }

    // Leave golden sparks & snow spray behind Santa's motorcycle
    events.onSantaTrail(s.x, s.z, s.heading);

    if (s.flashTimer > 0) {
      s.flashTimer = Math.max(0, s.flashTimer - delta);
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.025);
      s.visuals.festiveLight.intensity = 10 + pulse * 18;
      (s.visuals.headlight.material as THREE.MeshStandardMaterial).emissiveIntensity = 3.5 + pulse * 4.0;
    } else {
      s.visuals.festiveLight.intensity = 6.5;
      (s.visuals.headlight.material as THREE.MeshStandardMaterial).emissiveIntensity = 3.4;
    }

    if (!s.greeted && Math.hypot(s.x - plowX, s.z - plowZ) < 19.0) {
      s.greeted = true;
      s.flashTimer = 1.65;
      events.onSantaPass();
    }
  }
}
