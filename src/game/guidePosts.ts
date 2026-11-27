import * as THREE from 'three';
import { COTTAGES, LESNY_DOM_BASE, POND_DEFS, SAMPLED_SEGMENTS } from './mapData';
import { getGroundHeight } from './terrain';

interface GuidePost {
  x: number;
  y: number;
  z: number;
  baseYaw: number;
  state: 'upright' | 'falling' | 'down' | 'recovering';
  tiltAngle: number;
  fallYaw: number;
  downTimer: number;
}

const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);
const _tiltAxis = new THREE.Vector3();
const _yawQuat = new THREE.Quaternion();
const _tiltQuat = new THREE.Quaternion();
const _finalQuat = new THREE.Quaternion();
const _mat = new THREE.Matrix4();

export class GuidePostSystem {
  public readonly mesh: THREE.InstancedMesh;
  private posts: GuidePost[] = [];

  constructor(maxAniso: number) {
    const placements = this.computePlacements();
    this.posts = placements.map((p) => ({
      x: p.x,
      y: p.y,
      z: p.z,
      baseYaw: p.yaw,
      state: 'upright',
      tiltAngle: 0,
      fallYaw: 0,
      downTimer: 0,
    }));

    const { map, emissiveMap } = this.createU1aTextures(maxAniso);
    const geo = new THREE.BoxGeometry(0.24, 1.44, 0.14);
    geo.translate(0, 0.72, 0);

    const mat = new THREE.MeshStandardMaterial({
      map,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap,
      emissiveIntensity: 1.05,
      roughness: 0.42,
      metalness: 0.1,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, this.posts.length);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;

    for (let i = 0; i < this.posts.length; i++) {
      this.writeMatrix(i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  private createU1aTextures(maxAniso: number): {
    map: THREE.CanvasTexture;
    emissiveMap: THREE.CanvasTexture;
  } {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 64, 256);

    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 224, 64, 32);

    // Prominent black cap ("czarny daszek")
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 64, 40);

    // Bold Red U-1a diagonal band
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(0, 62);
    ctx.lineTo(64, 48);
    ctx.lineTo(64, 122);
    ctx.lineTo(0, 136);
    ctx.closePath();
    ctx.fill();

    // Retroreflective strip ("odblask")
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(12, 74, 40, 34);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(18, 80, 28, 22);

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = maxAniso;

    const e = document.createElement('canvas');
    e.width = 64;
    e.height = 256;
    const eCtx = e.getContext('2d')!;
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 64, 256);
    eCtx.fillStyle = '#ff6b1a';
    eCtx.fillRect(12, 74, 40, 34);
    eCtx.fillStyle = '#fde68a';
    eCtx.fillRect(18, 80, 28, 22);

    const emissiveMap = new THREE.CanvasTexture(e);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.anisotropy = maxAniso;

    return { map, emissiveMap };
  }

  private isTooCloseToOtherRoad(x: number, z: number, ownSegIndex: number): boolean {
    for (let s = 0; s < SAMPLED_SEGMENTS.length; s++) {
      if (s === ownSegIndex) continue;
      const seg = SAMPLED_SEGMENTS[s];
      const arr = seg.samples;
      const minClear = seg.segment.halfWidth + 0.35;
      for (let j = 0; j < arr.length - 1; j++) {
        const a = arr[j];
        const b = arr[j + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const wx = x - a.x;
        const wz = z - a.z;
        const lenSq = vx * vx + vz * vz;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
        const px = a.x + vx * t;
        const pz = a.z + vz * t;
        if (Math.hypot(x - px, z - pz) < minClear) {
          return true;
        }
      }
    }
    return false;
  }

  private computePlacements(): Array<{ x: number; y: number; z: number; yaw: number }> {
    const out: Array<{ x: number; y: number; z: number; yaw: number }> = [];

    for (let sIdx = 0; sIdx < SAMPLED_SEGMENTS.length; sIdx++) {
      const seg = SAMPLED_SEGMENTS[sIdx];
      const samples = seg.samples;
      if (samples.length < 2) continue;

      // Every few meters along all roads ("co kilka metrów po obu stronach jezdni")
      const spacing = seg.segment.isMainRoute ? 5.8 : 6.5;
      let nextDist = 3.2;

      for (let j = 0; j < samples.length - 1; j++) {
        const a = samples[j];
        const b = samples[j + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 0.1) continue;

        while (nextDist <= b.distAlong && nextDist <= seg.totalLength - 2.6) {
          if (nextDist >= a.distAlong) {
            const frac = (nextDist - a.distAlong) / segLen;
            const cx = a.x + (b.x - a.x) * frac;
            const cz = a.z + (b.z - a.z) * frac;
            const tx = (b.x - a.x) / segLen;
            const tz = (b.z - a.z) / segLen;
            const nx = -tz;
            const nz = tx;
            const offset = seg.segment.halfWidth + 0.78;

            for (const side of [-1, 1] as const) {
              const px = cx + nx * offset * side;
              const pz = cz + nz * offset * side;

              if (this.isTooCloseToOtherRoad(px, pz, sIdx)) continue;

              // Avoid Leśny Dom base footprint
              if (Math.hypot(px - LESNY_DOM_BASE.x, pz - LESNY_DOM_BASE.z) < 5.6) continue;

              // Avoid frozen ponds
              if (
                Math.hypot(
                  (px - POND_DEFS.mainStaw.cx) / (POND_DEFS.mainStaw.rx + 1.0),
                  (pz - POND_DEFS.mainStaw.cz) / (POND_DEFS.mainStaw.rz + 1.0)
                ) < 1 ||
                Math.hypot(
                  (px - POND_DEFS.upperBay.cx) / (POND_DEFS.upperBay.rx + 1.0),
                  (pz - POND_DEFS.upperBay.cz) / (POND_DEFS.upperBay.rz + 1.0)
                ) < 1 ||
                Math.hypot(
                  (px - POND_DEFS.marshWest.cx) / (POND_DEFS.marshWest.rx + 1.0),
                  (pz - POND_DEFS.marshWest.cz) / (POND_DEFS.marshWest.rz + 1.0)
                ) < 1
              ) {
                continue;
              }

              // Keep clear of buildings
              let nearBuilding = false;
              for (let c = 0; c < COTTAGES.length; c++) {
                if (Math.hypot(px - COTTAGES[c].x, pz - COTTAGES[c].z) < 4.5) {
                  nearBuilding = true;
                  break;
                }
              }
              if (nearBuilding) continue;

              // Avoid crowding posts on tight inside curves
              let crowded = false;
              for (let e = 0; e < out.length; e++) {
                if (Math.hypot(px - out[e].x, pz - out[e].z) < 2.6) {
                  crowded = true;
                  break;
                }
              }
              if (crowded) continue;

              const y = Math.max(getGroundHeight(px, pz), getGroundHeight(cx, cz)) + 0.04;
              const yaw = Math.atan2(cx - px, cz - pz);
              out.push({ x: px, y, z: pz, yaw });
            }
          }
          nextDist += spacing;
        }
      }
    }

    return out;
  }

  private writeMatrix(idx: number): void {
    const p = this.posts[idx];
    _pos.set(p.x, p.y, p.z);
    _yawQuat.setFromAxisAngle(_up, p.baseYaw);

    if (p.tiltAngle > 0.001) {
      _tiltAxis.set(Math.cos(p.fallYaw), 0, -Math.sin(p.fallYaw));
      _tiltQuat.setFromAxisAngle(_tiltAxis, p.tiltAngle);
      _finalQuat.multiplyQuaternions(_tiltQuat, _yawQuat);
    } else {
      _finalQuat.copy(_yawQuat);
    }

    _mat.compose(_pos, _finalQuat, _scale);
    this.mesh.setMatrixAt(idx, _mat);
  }

  public resetAll(): void {
    let anyChanged = false;
    for (let i = 0; i < this.posts.length; i++) {
      const p = this.posts[i];
      if (p.state !== 'upright' || p.tiltAngle !== 0) {
        p.state = 'upright';
        p.tiltAngle = 0;
        p.downTimer = 0;
        this.writeMatrix(i);
        anyChanged = true;
      }
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public update(
    delta: number,
    plows: Array<{ x: number; z: number; heading: number; speed: number }>,
    onPostHit: () => void
  ): void {
    let dirty = false;

    for (let pi = 0; pi < plows.length; pi++) {
      const plow = plows[pi];
      if (Math.abs(plow.speed) < 0.35) continue;

      const dirX = Math.sin(plow.heading);
      const dirZ = Math.cos(plow.heading);
      const bladeX = plow.x + dirX * 3.45;
      const bladeZ = plow.z + dirZ * 3.45;
      const bodyX = plow.x + dirX * 0.4;
      const bodyZ = plow.z + dirZ * 0.4;

      for (let i = 0; i < this.posts.length; i++) {
        const post = this.posts[i];
        if (post.state !== 'upright') continue;

        const dBlade = Math.hypot(post.x - bladeX, post.z - bladeZ);
        const dBody = Math.hypot(post.x - bodyX, post.z - bodyZ);
        if (dBlade < 2.2 || dBody < 1.4) {
          const hitX = dBlade < dBody ? bladeX : bodyX;
          const hitZ = dBlade < dBody ? bladeZ : bodyZ;
          post.state = 'falling';
          post.fallYaw = Math.atan2(post.x - hitX, post.z - hitZ);
          post.downTimer = 14.0;
          onPostHit();
        }
      }
    }

    for (let i = 0; i < this.posts.length; i++) {
      const post = this.posts[i];
      if (post.state === 'upright') continue;

      if (post.state === 'falling') {
        post.tiltAngle = Math.min(1.38, post.tiltAngle + delta * 10.5);
        if (post.tiltAngle >= 1.38) {
          post.state = 'down';
        }
        this.writeMatrix(i);
        dirty = true;
      } else if (post.state === 'down') {
        post.downTimer -= delta;
        if (post.downTimer <= 0) {
          post.state = 'recovering';
        }
      } else if (post.state === 'recovering') {
        post.tiltAngle = Math.max(0, post.tiltAngle - delta * 3.4);
        if (post.tiltAngle <= 0.005) {
          post.tiltAngle = 0;
          post.state = 'upright';
        }
        this.writeMatrix(i);
        dirty = true;
      }
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
