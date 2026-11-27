import * as THREE from 'three';
import { LESNY_DOM_BASE, POND_DEFS, SAMPLED_SEGMENTS } from './mapData';

const GRID_W = 200;
const GRID_H = 200;
const MIN_X = -145;
const MAX_X = 120;
const MIN_Z = -140;
const MAX_Z = 140;

let heightField: Float32Array | null = null;

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * noise2(x * freq, z * freq);
    freq *= 2.05;
    amp *= 0.5;
  }
  return v;
}

function rawMountainHeight(x: number, z: number): number {
  // Gently rising valley from north pond end (-Z) toward south valley (+Z)
  const northSouthSlope = ((z + 120) / 240) * 3.2;
  const valleyCenterX = z < 0 ? -12 : 4;
  const distFromCenter = Math.abs(x - valleyCenterX);

  const valleyHalfW = z < 15 ? 46 : 36;
  const sideExcess = Math.max(0, distFromCenter - valleyHalfW);
  const sideMountain = Math.pow(sideExcess / 46, 1.5) * 24;

  // Eastern forested slope behind Leśny Dom
  const eastRidge = x > 42 ? Math.pow((x - 42) / 50, 1.4) * 18 : 0;
  // Western forest slope past far clearing
  const westRidge = x < -65 ? Math.pow((-65 - x) / 50, 1.4) * 16 : 0;
  // Southern & northern framing ridges
  const southWall = z > 106 ? Math.pow((z - 106) / 30, 1.55) * 20 : 0;
  const northWall = z < -102 ? Math.pow((-102 - z) / 30, 1.5) * 16 : 0;

  const detail = (fbm(x * 0.026 + 2.3, z * 0.026 - 1.4) - 0.45) * (2.0 + sideExcess * 0.12);
  return 1.6 + northSouthSlope + sideMountain + eastRidge + westRidge + southWall + northWall + detail;
}

function roadElevationAt(x: number, z: number): number {
  const baseSlope = 1.9 + ((z + 115) / 230) * 2.9;
  const eastClimb = Math.max(0, x - 26) * 0.11;
  const westClimb = Math.max(0, -35 - x) * 0.1;
  return baseSlope + eastClimb + westClimb;
}

function isInsidePond(x: number, z: number, pad = 0): boolean {
  const ponds = [POND_DEFS.mainStaw, POND_DEFS.upperBay, POND_DEFS.marshWest, POND_DEFS.westPond];
  for (const p of ponds) {
    if (Math.hypot((x - p.cx) / (p.rx + pad), (z - p.cz) / (p.rz + pad)) < 1) return true;
  }
  return false;
}

function buildHeightField(): Float32Array {
  const field = new Float32Array(GRID_W * GRID_H);
  const stepX = (MAX_X - MIN_X) / (GRID_W - 1);
  const stepZ = (MAX_Z - MIN_Z) / (GRID_H - 1);

  for (let gz = 0; gz < GRID_H; gz++) {
    const z = MIN_Z + gz * stepZ;
    for (let gx = 0; gx < GRID_W; gx++) {
      const x = MIN_X + gx * stepX;
      let h = rawMountainHeight(x, z);

      let minDist = Infinity;
      let bestHalf = 3.0;
      let nearestX = x;
      let nearestZ = z;

      for (let i = 0; i < SAMPLED_SEGMENTS.length; i++) {
        const seg = SAMPLED_SEGMENTS[i];
        const arr = seg.samples;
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
          const d = Math.hypot(x - px, z - pz);
          if (d < minDist) {
            minDist = d;
            bestHalf = seg.segment.halfWidth;
            nearestX = px;
            nearestZ = pz;
          }
        }
      }

      const flatRoadEdge = bestHalf + 1.45;
      const blendOuter = bestHalf + 8.5;
      if (minDist < blendOuter) {
        const roadH = roadElevationAt(nearestX, nearestZ);
        if (minDist <= flatRoadEdge) {
          h = roadH;
        } else {
          const t = (minDist - flatRoadEdge) / (blendOuter - flatRoadEdge);
          const smoothT = t * t * (3 - 2 * t);
          h = roadH * (1 - smoothT) + h * smoothT;
        }
      }

      // Pond basin depressions
      const dMain = Math.min(
        Math.hypot((x - POND_DEFS.mainStaw.cx) / POND_DEFS.mainStaw.rx, (z - POND_DEFS.mainStaw.cz) / POND_DEFS.mainStaw.rz),
        Math.hypot((x - POND_DEFS.upperBay.cx) / POND_DEFS.upperBay.rx, (z - POND_DEFS.upperBay.cz) / POND_DEFS.upperBay.rz),
        Math.hypot((x - POND_DEFS.marshWest.cx) / POND_DEFS.marshWest.rx, (z - POND_DEFS.marshWest.cz) / POND_DEFS.marshWest.rz),
        Math.hypot((x - POND_DEFS.westPond.cx) / POND_DEFS.westPond.rx, (z - POND_DEFS.westPond.cz) / POND_DEFS.westPond.rz)
      );
      if (dMain < 1.28) {
        const pondFloor = 2.05;
        const t = Math.max(0, Math.min(1, (dMain - 0.85) / 0.43));
        const st = t * t * (3 - 2 * t);
        h = pondFloor * (1 - st) + h * st;
      }

      field[gz * GRID_W + gx] = h;
    }
  }
  return field;
}

export function initTerrainField(): void {
  if (!heightField) {
    heightField = buildHeightField();
  }
}

export function getGroundHeight(x: number, z: number): number {
  if (!heightField) initTerrainField();
  const field = heightField!;
  const u = ((x - MIN_X) / (MAX_X - MIN_X)) * (GRID_W - 1);
  const v = ((z - MIN_Z) / (MAX_Z - MIN_Z)) * (GRID_H - 1);
  const gx = Math.max(0, Math.min(GRID_W - 2, Math.floor(u)));
  const gz = Math.max(0, Math.min(GRID_H - 2, Math.floor(v)));
  const fx = Math.max(0, Math.min(1, u - gx));
  const fz = Math.max(0, Math.min(1, v - gz));

  const h00 = field[gz * GRID_W + gx];
  const h10 = field[gz * GRID_W + gx + 1];
  const h01 = field[(gz + 1) * GRID_W + gx];
  const h11 = field[(gz + 1) * GRID_W + gx + 1];

  const h0 = h00 + (h10 - h00) * fx;
  const h1 = h01 + (h11 - h01) * fx;
  return h0 + (h1 - h0) * fz;
}

export function getGroundNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const eps = 1.1;
  const hL = getGroundHeight(x - eps, z);
  const hR = getGroundHeight(x + eps, z);
  const hD = getGroundHeight(x, z - eps);
  const hU = getGroundHeight(x, z + eps);
  out.set(hL - hR, 2 * eps, hD - hU).normalize();
  return out;
}

/**
 * Pure white open fields & snowy slopes so the grey snow on blue roads stands out cleanly
 */
export function createTerrainMesh(maxAniso: number): THREE.Mesh {
  initTerrainField();
  const segX = 160;
  const segZ = 160;
  const width = MAX_X - MIN_X;
  const depth = MAX_Z - MIN_Z;

  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cPureSnow = new THREE.Color('#f7fbff');
  const cSoftDrift = new THREE.Color('#e4eef8');
  const cGranite = new THREE.Color('#8a98a8');
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = getGroundHeight(x, z);
    pos.setY(i, h);

    const hDx = getGroundHeight(x + 1.5, z) - h;
    const hDz = getGroundHeight(x, z + 1.5) - h;
    const slope = Math.hypot(hDx, hDz) / 1.5;

    const patch = noise2(x * 0.08, z * 0.08);
    cTmp.copy(cPureSnow).lerp(cSoftDrift, patch * 0.35);
    if (slope > 0.52) {
      const rockMix = Math.min(1, (slope - 0.52) * 1.2);
      cTmp.lerp(cGranite, rockMix * 0.55);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 240 + Math.floor(Math.random() * 15);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const snowTex = new THREE.CanvasTexture(canvas);
  snowTex.wrapS = THREE.RepeatWrapping;
  snowTex.wrapT = THREE.RepeatWrapping;
  snowTex.repeat.set(24, 24);
  snowTex.colorSpace = THREE.SRGBColorSpace;
  snowTex.anisotropy = maxAniso;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: snowTex,
    roughness: 0.82,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/**
 * Frozen blue pond complex in the upper valley (matching SZCZEG___1_97cb4178.png)
 */
export function createFrozenPonds(maxAniso: number): THREE.Group {
  const group = new THREE.Group();

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 260);
  grad.addColorStop(0, '#7cc0eb');
  grad.addColorStop(0.65, '#a7d6f5');
  grad.addColorStop(0.9, '#dbeeff');
  grad.addColorStop(1, '#f4f9ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    let x = Math.random() * 512;
    let y = Math.random() * 512;
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 85;
      y += (Math.random() - 0.5) * 85;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(248, 252, 255, 0.45)';
  for (let i = 0; i < 36; i++) {
    ctx.beginPath();
    ctx.ellipse(
      Math.random() * 512,
      Math.random() * 512,
      10 + Math.random() * 34,
      4 + Math.random() * 12,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  const iceTex = new THREE.CanvasTexture(canvas);
  iceTex.colorSpace = THREE.SRGBColorSpace;
  iceTex.anisotropy = maxAniso;

  const iceMat = new THREE.MeshPhysicalMaterial({
    map: iceTex,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });

  const basins = [
    POND_DEFS.mainStaw,
    POND_DEFS.upperBay,
    POND_DEFS.marshWest,
    POND_DEFS.westPond,
  ];
  for (const b of basins) {
    const geo = new THREE.CircleGeometry(1, 36);
    geo.rotateX(-Math.PI / 2);
    geo.scale(b.rx, 1, b.rz);
    const m = new THREE.Mesh(geo, iceMat);
    m.position.set(b.cx, 2.48, b.cz);
    m.receiveShadow = true;
    group.add(m);
  }

  return group;
}

export interface TreeCollider {
  x: number;
  z: number;
  radius: number;
}

interface SprucePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  shakeTimer: number;
  snowDropFactor: number;
}

export interface SpruceForestSystem {
  group: THREE.Group;
  colliders: TreeCollider[];
  hitMeshes: THREE.InstancedMesh[];
  shakeSpruce: (instanceId: number) => { x: number; z: number; scale: number } | null;
  update: (delta: number) => void;
}

const _spruceDummy = new THREE.Object3D();

/**
 * Dense snowy mountain spruces (świerki 3D) & scattered deciduous trees across Karkonosze slopes,
 * with per-instance click-to-shake snow-drop animation.
 */
export function createSpruceForest(cottages: Array<{ x: number; z: number }>): SpruceForestSystem {
  const forest = new THREE.Group();
  const sprucePlacements: SprucePlacement[] = [];
  const leafPlacements: Array<{ x: number; y: number; z: number; scale: number; rot: number }> = [];
  const colliders: TreeCollider[] = [];

  const tryAddTree = (x: number, z: number, forceDenseForest = false): boolean => {
    if (isInsidePond(x, z, 3.8)) return false;

    // Keep Leśny Dom yard (Christmas tree + Snowman + driveway) clear
    if (Math.hypot(x - LESNY_DOM_BASE.x, z - LESNY_DOM_BASE.z) < 9.4) return false;

    // Avoid cottages
    for (let c = 0; c < cottages.length; c++) {
      if (Math.hypot(x - cottages[c].x, z - cottages[c].z) < 6.4) {
        return false;
      }
    }

    // Avoid road corridors & guide posts
    for (let s = 0; s < SAMPLED_SEGMENTS.length; s++) {
      const seg = SAMPLED_SEGMENTS[s];
      const arr = seg.samples;
      for (let j = 0; j < arr.length; j += 2) {
        if (Math.hypot(x - arr[j].x, z - arr[j].z) < seg.segment.halfWidth + 4.3) {
          return false;
        }
      }
    }

    // Keep central open snowy meadow mostly open like in the map!
    const inCentralOpenField = x > -10 && x < 22 && z > -10 && z < 72;
    if (!forceDenseForest && inCentralOpenField && Math.random() > 0.06) return false;

    // Avoid stacking two trees right on top of each other (tight 2.15m spacing for lush mountain forest)
    for (let k = Math.max(0, colliders.length - 85); k < colliders.length; k++) {
      if (Math.hypot(x - colliders[k].x, z - colliders[k].z) < 2.15) {
        return false;
      }
    }

    const y = getGroundHeight(x, z);
    const rot = Math.random() * Math.PI * 2;
    const isMountainSlope = y > 6.5 || Math.abs(x) > 48 || Math.abs(z) > 78;
    const isDeciduous = !isMountainSlope && y < 6.2 && Math.random() < 0.22;

    if (isDeciduous) {
      const scale = 0.8 + Math.random() * 0.65;
      leafPlacements.push({ x, y, z, scale, rot });
      colliders.push({ x, z, radius: 1.05 * scale });
    } else {
      // Tall dominant mountain spruces
      const scale = (isMountainSlope ? 1.0 : 0.88) + Math.random() * 0.85;
      sprucePlacements.push({
        x,
        y,
        z,
        scale,
        rot,
        shakeTimer: 0,
        snowDropFactor: 1.0,
      });
      colliders.push({ x, z, radius: 1.15 * scale });
    }
    return true;
  };

  // 1. Dense reforestation of the eastern flank (Zone "1" east of the eastern road)
  let easternTrees = 0;
  for (let i = 0; i < 1900 && easternTrees < 380; i++) {
    const z = -118 + Math.random() * 236;
    const roadEastX = z < -72 ? 2 : z < -26 ? 12 : z < 16 ? 38 : z < 45 ? 30 : 25;
    const x = roadEastX + 5.2 + Math.random() * (112 - (roadEastX + 5.2));
    if (tryAddTree(x, z, true)) easternTrees++;
  }

  // 2. Dense mountain ridges & surrounding Karkonosze spruce forest
  for (let i = 0; i < 3400 && sprucePlacements.length + leafPlacements.length < 1250; i++) {
    const x = -138 + Math.random() * 252;
    const z = -132 + Math.random() * 264;
    tryAddTree(x, z, false);
  }

  const cTmp = new THREE.Color();
  const hitMeshes: THREE.InstancedMesh[] = [];
  let trunks: THREE.InstancedMesh | null = null;
  let boughs1: THREE.InstancedMesh | null = null;
  let boughs2: THREE.InstancedMesh | null = null;
  let boughs3: THREE.InstancedMesh | null = null;
  let snowCaps: THREE.InstancedMesh | null = null;

  // 1. Instanced Tall Snowy 3D Spruces (3 green tiers + heavy snow cap)
  if (sprucePlacements.length > 0) {
    const count = sprucePlacements.length;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 2.0, 6);
    trunkGeo.translate(0, 1.0, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4b3626', roughness: 0.92 });

    const bough1Geo = new THREE.ConeGeometry(1.95, 2.5, 7);
    bough1Geo.translate(0, 2.35, 0);
    const bough2Geo = new THREE.ConeGeometry(1.52, 2.35, 7);
    bough2Geo.translate(0, 3.75, 0);
    const bough3Geo = new THREE.ConeGeometry(1.08, 2.05, 7);
    bough3Geo.translate(0, 5.05, 0);
    const snowCapGeo = new THREE.ConeGeometry(0.86, 1.75, 7);
    snowCapGeo.translate(0, 5.75, 0);

    const pineMat = new THREE.MeshStandardMaterial({ color: '#1b3f2e', roughness: 0.86 });
    const snowMat = new THREE.MeshStandardMaterial({ color: '#f3f8ff', roughness: 0.8 });

    trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    boughs1 = new THREE.InstancedMesh(bough1Geo, pineMat, count);
    boughs2 = new THREE.InstancedMesh(bough2Geo, pineMat, count);
    boughs3 = new THREE.InstancedMesh(bough3Geo, pineMat, count);
    snowCaps = new THREE.InstancedMesh(snowCapGeo, snowMat, count);

    boughs1.castShadow = true;
    boughs2.castShadow = true;
    boughs3.castShadow = true;
    boughs1.receiveShadow = true;
    boughs2.receiveShadow = true;
    boughs3.receiveShadow = true;
    snowCaps.receiveShadow = true;

    for (let i = 0; i < count; i++) {
      const p = sprucePlacements[i];
      _spruceDummy.position.set(p.x, p.y - 0.15, p.z);
      _spruceDummy.rotation.set(0, p.rot, 0);
      _spruceDummy.scale.setScalar(p.scale);
      _spruceDummy.updateMatrix();
      trunks.setMatrixAt(i, _spruceDummy.matrix);
      boughs1.setMatrixAt(i, _spruceDummy.matrix);
      boughs2.setMatrixAt(i, _spruceDummy.matrix);
      boughs3.setMatrixAt(i, _spruceDummy.matrix);
      snowCaps.setMatrixAt(i, _spruceDummy.matrix);

      const shade = 0.8 + Math.random() * 0.38;
      cTmp.setRGB(0.11 * shade, 0.26 * shade, 0.19 * shade);
      boughs1.setColorAt(i, cTmp);
      boughs2.setColorAt(i, cTmp);
      boughs3.setColorAt(i, cTmp);
    }

    trunks.instanceMatrix.needsUpdate = true;
    boughs1.instanceMatrix.needsUpdate = true;
    boughs2.instanceMatrix.needsUpdate = true;
    boughs3.instanceMatrix.needsUpdate = true;
    snowCaps.instanceMatrix.needsUpdate = true;
    if (boughs1.instanceColor) boughs1.instanceColor.needsUpdate = true;
    if (boughs2.instanceColor) boughs2.instanceColor.needsUpdate = true;
    if (boughs3.instanceColor) boughs3.instanceColor.needsUpdate = true;

    forest.add(trunks, boughs1, boughs2, boughs3, snowCaps);
    hitMeshes.push(boughs1, boughs2, boughs3, snowCaps, trunks);
  }

  // 2. Instanced Snowy Deciduous Trees ("drzewa liściaste ze śniegiem na wierzchołkach")
  if (leafPlacements.length > 0) {
    const count = leafPlacements.length;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const barkMat = new THREE.MeshStandardMaterial({ color: '#5c4636', roughness: 0.92 });

    const crownGeo = new THREE.IcosahedronGeometry(1.55, 1);
    crownGeo.scale(1.15, 0.92, 1.15);
    crownGeo.translate(0, 3.1, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#4d6b3c', roughness: 0.88 });

    const crownSnowGeo = new THREE.IcosahedronGeometry(1.38, 1);
    crownSnowGeo.scale(1.1, 0.55, 1.1);
    crownSnowGeo.translate(0, 3.95, 0);
    const snowTopMat = new THREE.MeshStandardMaterial({ color: '#f4f8ff', roughness: 0.8 });

    const lTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, count);
    const crowns = new THREE.InstancedMesh(crownGeo, leafMat, count);
    const snowTops = new THREE.InstancedMesh(crownSnowGeo, snowTopMat, count);

    crowns.castShadow = true;
    crowns.receiveShadow = true;
    snowTops.receiveShadow = true;

    for (let i = 0; i < count; i++) {
      const p = leafPlacements[i];
      _spruceDummy.position.set(p.x, p.y - 0.15, p.z);
      _spruceDummy.rotation.set(0, p.rot, 0);
      _spruceDummy.scale.setScalar(p.scale);
      _spruceDummy.updateMatrix();
      lTrunks.setMatrixAt(i, _spruceDummy.matrix);
      crowns.setMatrixAt(i, _spruceDummy.matrix);
      snowTops.setMatrixAt(i, _spruceDummy.matrix);

      const shade = 0.85 + Math.random() * 0.3;
      cTmp.setRGB(0.29 * shade, 0.42 * shade, 0.22 * shade);
      crowns.setColorAt(i, cTmp);
    }

    lTrunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    snowTops.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;

    forest.add(lTrunks, crowns, snowTops);
  }

  const activeIndices: number[] = [];

  const shakeSpruce = (instanceId: number) => {
    if (instanceId < 0 || instanceId >= sprucePlacements.length) return null;
    const p = sprucePlacements[instanceId];
    if (p.shakeTimer <= 0) {
      activeIndices.push(instanceId);
    }
    p.shakeTimer = 1.1;
    p.snowDropFactor = 0.35;
    return { x: p.x, z: p.z, scale: p.scale };
  };

  const update = (delta: number) => {
    if (activeIndices.length === 0 || !trunks || !boughs1 || !boughs2 || !boughs3 || !snowCaps) {
      return;
    }

    let dirty = false;
    for (let idx = activeIndices.length - 1; idx >= 0; idx--) {
      const i = activeIndices[idx];
      const p = sprucePlacements[i];
      p.shakeTimer = Math.max(0, p.shakeTimer - delta);
      p.snowDropFactor = THREE.MathUtils.damp(p.snowDropFactor, 1.0, 0.35, delta);

      const wobble = p.shakeTimer > 0 ? Math.sin(p.shakeTimer * 42) * 0.14 * (p.shakeTimer / 1.1) : 0;
      _spruceDummy.position.set(p.x, p.y - 0.15, p.z);
      _spruceDummy.rotation.set(wobble * 0.7, p.rot, wobble);
      _spruceDummy.scale.setScalar(p.scale);
      _spruceDummy.updateMatrix();
      trunks.setMatrixAt(i, _spruceDummy.matrix);
      boughs1.setMatrixAt(i, _spruceDummy.matrix);
      boughs2.setMatrixAt(i, _spruceDummy.matrix);
      boughs3.setMatrixAt(i, _spruceDummy.matrix);

      _spruceDummy.scale.set(
        p.scale * (0.65 + 0.35 * p.snowDropFactor),
        p.scale * (0.55 + 0.45 * p.snowDropFactor),
        p.scale * (0.65 + 0.35 * p.snowDropFactor)
      );
      _spruceDummy.updateMatrix();
      snowCaps.setMatrixAt(i, _spruceDummy.matrix);

      dirty = true;
      if (p.shakeTimer <= 0 && p.snowDropFactor > 0.98) {
        // Snap cleanly back to rest matrix
        _spruceDummy.rotation.set(0, p.rot, 0);
        _spruceDummy.scale.setScalar(p.scale);
        _spruceDummy.updateMatrix();
        trunks.setMatrixAt(i, _spruceDummy.matrix);
        boughs1.setMatrixAt(i, _spruceDummy.matrix);
        boughs2.setMatrixAt(i, _spruceDummy.matrix);
        boughs3.setMatrixAt(i, _spruceDummy.matrix);
        snowCaps.setMatrixAt(i, _spruceDummy.matrix);
        activeIndices.splice(idx, 1);
      }
    }

    if (dirty) {
      trunks.instanceMatrix.needsUpdate = true;
      boughs1.instanceMatrix.needsUpdate = true;
      boughs2.instanceMatrix.needsUpdate = true;
      boughs3.instanceMatrix.needsUpdate = true;
      snowCaps.instanceMatrix.needsUpdate = true;
    }
  };

  return { group: forest, colliders, hitMeshes, shakeSpruce, update };
}
