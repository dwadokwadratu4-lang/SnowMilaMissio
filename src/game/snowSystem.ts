import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SAMPLED_SEGMENTS } from './mapData';
import { getGroundHeight } from './terrain';

const ASPHALT_COLOR = new THREE.Color('#0b0f19');
const SNOW_ROAD_COLOR = new THREE.Color('#64748b');
const SNOW_CURB_COLOR = new THREE.Color('#475569');
const _tmpColor = new THREE.Color();

export interface RoadCell {
  x: number;
  z: number;
  snow: number; // 0 = clean black asphalt, 1 = snow-covered
  clearedAt: number; // simulation timestamp when last plowed (-1 if unplowed)
  regrowDelay: number; // ~38..43s before snow begins returning
  isMainRoute: boolean;
}

interface RoadTile {
  x: number;
  z: number;
  cellIdx: number;
  vertStart: number;
  vertCount: number;
  baseYs: Float32Array;
  snow: number;
  clearedAt: number;
  regrowDelay: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class SnowAndRoadSystem {
  public group = new THREE.Group();
  public roadCells: RoadCell[] = [];
  public asphaltMesh!: THREE.Mesh;
  private snowTilesMesh!: THREE.Mesh;
  private snowPosAttr!: THREE.BufferAttribute;
  private snowColorAttr!: THREE.BufferAttribute;
  private roadTiles: RoadTile[] = [];
  private tilesDirty = false;
  private simTime = 0;

  // Spatial bucket hash for O(1) tile & cell lookups
  private tileGrid = new Map<number, number[]>();
  private readonly bucketSize = 8;

  // Particle pools
  private sprayParticles: Particle[] = [];
  private sprayGeo!: THREE.BufferGeometry;
  private sprayPos!: Float32Array;

  private saltParticles: Particle[] = [];
  private saltGeo!: THREE.BufferGeometry;
  private saltPos!: Float32Array;

  private smokeParticles: Particle[] = [];
  private smokeGeo!: THREE.BufferGeometry;
  private smokePos!: Float32Array;
  private chimneySources: THREE.Vector3[] = [];

  private sparkParticles: Particle[] = [];
  private sparkGeo!: THREE.BufferGeometry;
  private sparkPos!: Float32Array;

  private snowfallGeo!: THREE.BufferGeometry;
  private snowfallPos!: Float32Array;
  private readonly snowfallCount = 520;

  constructor(maxAniso: number) {
    this.buildRoadAsphaltAndSnow(maxAniso);
    this.buildParticleSystems();
    this.resetAllSnow();
  }

  private bucketKey(x: number, z: number): number {
    const bx = Math.floor((x + 500) / this.bucketSize);
    const bz = Math.floor((z + 500) / this.bucketSize);
    return bx * 1000 + bz;
  }

  private buildRoadAsphaltAndSnow(maxAniso: number): void {
    // 1. Deep wet black asphalt (#0b0f19) with crisp white edge stripes & dashed centerline
    const aCanvas = document.createElement('canvas');
    aCanvas.width = 256;
    aCanvas.height = 256;
    const ctx = aCanvas.getContext('2d')!;
    ctx.fillStyle = '#0b0f19';
    ctx.fillRect(0, 0, 256, 256);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 12, 256);
    ctx.fillRect(244, 0, 12, 256);

    for (let i = 0; i < 3000; i++) {
      const rx = 12 + Math.random() * 232;
      const ry = Math.random() * 256;
      const r = Math.random();
      if (r < 0.12) {
        ctx.fillStyle = 'rgba(227, 178, 102, 0.36)';
      } else if (r < 0.42) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
      } else {
        ctx.fillStyle = 'rgba(2, 6, 18, 0.52)';
      }
      ctx.fillRect(rx, ry, 2, 2);
    }

    ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.fillRect(14, 0, 6, 256);
    ctx.fillRect(236, 0, 6, 256);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.74)';
    for (let y = 10; y < 256; y += 64) {
      ctx.fillRect(124, y, 8, 34);
    }

    const asphaltTex = new THREE.CanvasTexture(aCanvas);
    asphaltTex.wrapS = THREE.ClampToEdgeWrapping;
    asphaltTex.wrapT = THREE.RepeatWrapping;
    asphaltTex.colorSpace = THREE.SRGBColorSpace;
    asphaltTex.anisotropy = maxAniso;

    // 2. Neutral-white grain detail texture multiplied by vertex color (#64748b grey snow)
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 256;
    sCanvas.height = 256;
    const sCtx = sCanvas.getContext('2d')!;
    sCtx.fillStyle = '#f1f5f9';
    sCtx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 2200; i++) {
      const rx = Math.random() * 256;
      const ry = Math.random() * 256;
      sCtx.fillStyle =
        Math.random() < 0.5 ? 'rgba(255, 255, 255, 0.25)' : 'rgba(148, 163, 184, 0.22)';
      sCtx.fillRect(rx, ry, 2, 3);
    }
    // Subtle wheel track grooves & outer curb edge shading
    sCtx.fillStyle = 'rgba(100, 116, 139, 0.35)';
    sCtx.fillRect(0, 0, 14, 256);
    sCtx.fillRect(242, 0, 14, 256);
    sCtx.fillStyle = 'rgba(71, 85, 105, 0.35)';
    for (let y = 4; y < 256; y += 28) {
      sCtx.fillRect(78, y, 18, 18);
      sCtx.fillRect(160, y, 18, 18);
    }

    const snowDetailTex = new THREE.CanvasTexture(sCanvas);
    snowDetailTex.wrapS = THREE.ClampToEdgeWrapping;
    snowDetailTex.wrapT = THREE.RepeatWrapping;
    snowDetailTex.colorSpace = THREE.SRGBColorSpace;
    snowDetailTex.anisotropy = maxAniso;

    const asphaltGeos: THREE.BufferGeometry[] = [];
    const crossOffsets = [-1.0, -0.5, 0.0, 0.5, 1.0];

    const sPositions: number[] = [];
    const sNormals: number[] = [];
    const sUvs: number[] = [];
    const sColors: number[] = [];
    const sIndices: number[] = [];

    for (const seg of SAMPLED_SEGMENTS) {
      const pts = seg.samples;
      const hw = seg.segment.halfWidth;
      const snowHw = hw + 0.42;

      const aVerts: number[] = [];
      const aUvs: number[] = [];
      const aIdx: number[] = [];

      // Precompute smoothed tangents/normals per sample for seamless road joints
      const normals: Array<{ nx: number; nz: number }> = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        normals.push({ nx: -tz / len, nz: tx / len });
      }

      // Build continuous asphalt ribbon (CCW upward facing normals!)
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const { nx, nz } = normals[i];
        const vCoord = p.distAlong / 12;
        const centerGround = getGroundHeight(p.x, p.z);

        for (let c = 0; c < crossOffsets.length; c++) {
          const off = crossOffsets[c] * hw;
          const ax = p.x + nx * off;
          const az = p.z + nz * off;
          const ay = Math.max(getGroundHeight(ax, az), centerGround) + 0.055;
          aVerts.push(ax, ay, az);
          aUvs.push(c / (crossOffsets.length - 1), vCoord);
        }

        if (i < pts.length - 1) {
          const base = i * crossOffsets.length;
          for (let c = 0; c < crossOffsets.length - 1; c++) {
            const i0 = base + c;
            const i1 = base + c + 1;
            const i2 = base + crossOffsets.length + c;
            const i3 = base + crossOffsets.length + c + 1;
            // CCW upward (+Y) winding
            aIdx.push(i0, i1, i2, i1, i3, i2);
          }
        }
      }

      const aGeo = new THREE.BufferGeometry();
      aGeo.setAttribute('position', new THREE.Float32BufferAttribute(aVerts, 3));
      aGeo.setAttribute('uv', new THREE.Float32BufferAttribute(aUvs, 2));
      aGeo.setIndex(aIdx);
      aGeo.computeVertexNormals();
      asphaltGeos.push(aGeo);

      // Build physical per-tile snow ribbons (non-shared 10 verts per tile for instant per-tile plow clear)
      for (let i = 0; i < pts.length - 1; i++) {
        const pA = pts[i];
        const pB = pts[i + 1];
        const nA = normals[i];
        const nB = normals[i + 1];
        const midX = (pA.x + pB.x) * 0.5;
        const midZ = (pA.z + pB.z) * 0.5;

        const cellIdx = this.roadCells.length;
        const regrowDelay = 38 + Math.random() * 5;
        this.roadCells.push({
          x: midX,
          z: midZ,
          snow: 1.0,
          clearedAt: -1,
          regrowDelay,
          isMainRoute: seg.segment.isMainRoute,
        });

        const vertStart = sPositions.length / 3;
        const baseYs = new Float32Array(10);
        const ends = [
          { p: pA, n: nA },
          { p: pB, n: nB },
        ];

        let localIdx = 0;
        for (const end of ends) {
          const cg = getGroundHeight(end.p.x, end.p.z);
          const vCoord = end.p.distAlong / 12;
          for (let c = 0; c < crossOffsets.length; c++) {
            const off = crossOffsets[c] * snowHw;
            const sx = end.p.x + end.n.nx * off;
            const sz = end.p.z + end.n.nz * off;
            const baseY = Math.max(getGroundHeight(sx, sz), cg) + 0.088;
            baseYs[localIdx++] = baseY;

            sPositions.push(sx, baseY, sz);
            sNormals.push(0, 1, 0);
            sUvs.push(c / (crossOffsets.length - 1), vCoord);

            const col = c === 0 || c === crossOffsets.length - 1 ? SNOW_CURB_COLOR : SNOW_ROAD_COLOR;
            sColors.push(col.r, col.g, col.b);
          }
        }

        for (let c = 0; c < crossOffsets.length - 1; c++) {
          const i0 = vertStart + c;
          const i1 = vertStart + c + 1;
          const i2 = vertStart + crossOffsets.length + c;
          const i3 = vertStart + crossOffsets.length + c + 1;
          sIndices.push(i0, i1, i2, i1, i3, i2);
        }

        const tileIdx = this.roadTiles.length;
        this.roadTiles.push({
          x: midX,
          z: midZ,
          cellIdx,
          vertStart,
          vertCount: 10,
          baseYs,
          snow: 1.0,
          clearedAt: -1,
          regrowDelay,
        });

        const key = this.bucketKey(midX, midZ);
        if (!this.tileGrid.has(key)) this.tileGrid.set(key, []);
        this.tileGrid.get(key)!.push(tileIdx);
      }
    }

    const mergedAsphalt = mergeGeometries(asphaltGeos, false);
    const asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.25,
      metalness: 0.14,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.asphaltMesh = new THREE.Mesh(mergedAsphalt, asphaltMat);
    this.asphaltMesh.renderOrder = 1;
    this.asphaltMesh.receiveShadow = true;
    this.asphaltMesh.castShadow = false;
    this.asphaltMesh.frustumCulled = false;
    this.group.add(this.asphaltMesh);
    asphaltGeos.forEach((g) => g.dispose());

    const snowGeo = new THREE.BufferGeometry();
    this.snowPosAttr = new THREE.Float32BufferAttribute(sPositions, 3);
    this.snowColorAttr = new THREE.Float32BufferAttribute(sColors, 3);
    snowGeo.setAttribute('position', this.snowPosAttr);
    snowGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNormals, 3));
    snowGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvs, 2));
    snowGeo.setAttribute('color', this.snowColorAttr);
    snowGeo.setIndex(sIndices);

    const snowMat = new THREE.MeshStandardMaterial({
      map: snowDetailTex,
      vertexColors: true,
      roughness: 0.7,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.snowTilesMesh = new THREE.Mesh(snowGeo, snowMat);
    this.snowTilesMesh.renderOrder = 2;
    this.snowTilesMesh.receiveShadow = true;
    this.snowTilesMesh.castShadow = false;
    this.snowTilesMesh.frustumCulled = false;
    this.group.add(this.snowTilesMesh);
  }

  private applyTileVisual(tile: RoadTile): void {
    const { vertStart, vertCount, baseYs, snow } = tile;
    if (snow <= 0.08) {
      // Sink snow slab cleanly below asphalt (#0b0f19) so road lines & wet black asphalt appear instantaneously
      for (let v = 0; v < vertCount; v++) {
        this.snowPosAttr.setY(vertStart + v, baseYs[v] - 0.35);
      }
    } else {
      const lift = (snow - 0.08) * 0.04;
      for (let v = 0; v < vertCount; v++) {
        this.snowPosAttr.setY(vertStart + v, baseYs[v] + lift);
        const colIdx = v % 5;
        const targetCol = colIdx === 0 || colIdx === 4 ? SNOW_CURB_COLOR : SNOW_ROAD_COLOR;
        _tmpColor.copy(ASPHALT_COLOR).lerp(targetCol, Math.min(1, snow));
        this.snowColorAttr.setXYZ(vertStart + v, _tmpColor.r, _tmpColor.g, _tmpColor.b);
      }
    }
    this.tilesDirty = true;
  }

  private buildParticleSystems(): void {
    // Snow blade spray & tree snow-drop particles
    const maxSpray = 340;
    this.sprayPos = new Float32Array(maxSpray * 3);
    this.sprayGeo = new THREE.BufferGeometry();
    this.sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3));
    const sprayMat = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 0.72,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const sprayPts = new THREE.Points(this.sprayGeo, sprayMat);
    sprayPts.frustumCulled = false;
    this.group.add(sprayPts);

    // Salt/sand spreader particles
    const maxSalt = 180;
    this.saltPos = new Float32Array(maxSalt * 3);
    this.saltGeo = new THREE.BufferGeometry();
    this.saltGeo.setAttribute('position', new THREE.BufferAttribute(this.saltPos, 3));
    const saltMat = new THREE.PointsMaterial({
      color: '#d97706',
      size: 0.32,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const saltPts = new THREE.Points(this.saltGeo, saltMat);
    saltPts.frustumCulled = false;
    this.group.add(saltPts);

    // Chimney smoke particles
    const maxSmoke = 260;
    this.smokePos = new Float32Array(maxSmoke * 3);
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
    const smokeMat = new THREE.PointsMaterial({
      color: '#e2e8f0',
      size: 1.12,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const smokePts = new THREE.Points(this.smokeGeo, smokeMat);
    smokePts.frustumCulled = false;
    this.group.add(smokePts);

    // Festive golden sparks behind Santa's motorcycle
    const maxSparks = 140;
    this.sparkPos = new Float32Array(maxSparks * 3);
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: '#fde047',
      size: 0.48,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const sparkPts = new THREE.Points(this.sparkGeo, sparkMat);
    sparkPts.frustumCulled = false;
    this.group.add(sparkPts);

    // Light, CPU-friendly gentle snowfall centered around camera
    this.snowfallPos = new Float32Array(this.snowfallCount * 3);
    for (let i = 0; i < this.snowfallCount; i++) {
      this.snowfallPos[i * 3] = (Math.random() - 0.5) * 180;
      this.snowfallPos[i * 3 + 1] = Math.random() * 48;
      this.snowfallPos[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    this.snowfallGeo = new THREE.BufferGeometry();
    this.snowfallGeo.setAttribute('position', new THREE.BufferAttribute(this.snowfallPos, 3));
    const snowfallMat = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 0.46,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const snowfallPts = new THREE.Points(this.snowfallGeo, snowfallMat);
    snowfallPts.frustumCulled = false;
    this.group.add(snowfallPts);
  }

  public registerChimney(worldPos: THREE.Vector3): void {
    this.chimneySources.push(worldPos);
  }

  public resetAllSnow(): void {
    this.simTime = 0;
    for (let i = 0; i < this.roadTiles.length; i++) {
      const tile = this.roadTiles[i];
      tile.snow = 1.0;
      tile.clearedAt = -1;
      const cell = this.roadCells[tile.cellIdx];
      cell.snow = 1.0;
      cell.clearedAt = -1;
      this.applyTileVisual(tile);
    }
    this.snowPosAttr.needsUpdate = true;
    this.snowColorAttr.needsUpdate = true;
    this.tilesDirty = false;
    this.sprayParticles.length = 0;
    this.saltParticles.length = 0;
    this.sparkParticles.length = 0;
  }

  public spawnSnowPuff(
    x: number,
    z: number,
    count = 24,
    startHeightOffset = 0.35,
    spreadScale = 1.0
  ): void {
    const yBase = getGroundHeight(x, z) + startHeightOffset;
    for (let i = 0; i < count && this.sprayParticles.length < 336; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.0 + Math.random() * 4.5) * spreadScale;
      this.sprayParticles.push({
        x: x + (Math.random() - 0.5) * 0.9 * spreadScale,
        y: yBase + Math.random() * 1.4 * spreadScale,
        z: z + (Math.random() - 0.5) * 0.9 * spreadScale,
        vx: Math.cos(ang) * spd,
        vy: startHeightOffset > 1.2 ? -0.5 + Math.random() * 1.8 : 3.0 + Math.random() * 3.4,
        vz: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
      });
    }
  }

  public spawnChimneyBurst(worldPos: THREE.Vector3, count = 26): void {
    for (let i = 0; i < count && this.smokeParticles.length < 256; i++) {
      this.smokeParticles.push({
        x: worldPos.x + (Math.random() - 0.5) * 0.55,
        y: worldPos.y + Math.random() * 0.4,
        z: worldPos.z + (Math.random() - 0.5) * 0.55,
        vx: 0.5 + (Math.random() - 0.5) * 0.85,
        vy: 1.9 + Math.random() * 1.4,
        vz: 0.2 + (Math.random() - 0.5) * 0.85,
        life: 0,
        maxLife: 2.6 + Math.random() * 1.6,
      });
    }
  }

  public spawnSantaTrail(x: number, z: number, heading: number): void {
    const backX = -Math.sin(heading);
    const backZ = -Math.cos(heading);
    const yBase = getGroundHeight(x, z) + 0.45;
    for (let i = 0; i < 3 && this.sparkParticles.length < 136; i++) {
      this.sparkParticles.push({
        x: x + backX * 1.5 + (Math.random() - 0.5) * 0.5,
        y: yBase + Math.random() * 0.45,
        z: z + backZ * 1.5 + (Math.random() - 0.5) * 0.5,
        vx: backX * (3.5 + Math.random() * 3.0) + (Math.random() - 0.5) * 2.2,
        vy: 1.4 + Math.random() * 2.2,
        vz: backZ * (3.5 + Math.random() * 3.0) + (Math.random() - 0.5) * 2.2,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.28,
      });
    }
    if (this.sprayParticles.length < 330 && Math.random() < 0.75) {
      this.sprayParticles.push({
        x: x + backX * 1.4 + (Math.random() - 0.5) * 0.5,
        y: yBase,
        z: z + backZ * 1.4 + (Math.random() - 0.5) * 0.5,
        vx: backX * 2.4 + (Math.random() - 0.5) * 1.6,
        vy: 1.5 + Math.random() * 1.6,
        vz: backZ * 2.4 + (Math.random() - 0.5) * 1.6,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.25,
      });
    }
  }

  public getSnowAt(x: number, z: number): number {
    const bx = Math.floor((x + 500) / this.bucketSize);
    const bz = Math.floor((z + 500) / this.bucketSize);
    let bestDist = Infinity;
    let bestSnow = 0.8;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.tileGrid.get((bx + dx) * 1000 + (bz + dz));
        if (!list) continue;
        for (const tIdx of list) {
          const t = this.roadTiles[tIdx];
          const d = Math.hypot(t.x - x, t.z - z);
          if (d < bestDist) {
            bestDist = d;
            bestSnow = t.snow;
          }
        }
      }
    }
    return bestSnow;
  }

  public plowAt(
    bladeX: number,
    bladeZ: number,
    dirX: number,
    dirZ: number,
    rearX: number,
    rearZ: number,
    speed: number
  ): number {
    let clearedDelta = 0;
    const bx = Math.floor((bladeX + 500) / this.bucketSize);
    const bz = Math.floor((bladeZ + 500) / this.bucketSize);
    const reach = 3.85;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.tileGrid.get((bx + dx) * 1000 + (bz + dz));
        if (!list) continue;
        for (const tIdx of list) {
          const tile = this.roadTiles[tIdx];
          const dist = Math.hypot(tile.x - bladeX, tile.z - bladeZ);
          if (dist < reach) {
            if (tile.snow > 0) {
              clearedDelta += tile.snow;
              tile.snow = 0;
              this.roadCells[tile.cellIdx].snow = 0;
              this.applyTileVisual(tile);
            }
            tile.clearedAt = this.simTime;
            this.roadCells[tile.cellIdx].clearedAt = this.simTime;
          }
        }
      }
    }

    const rightX = -dirZ;
    const rightZ = dirX;

    // Snow spray particles thrown sideways
    if (clearedDelta > 0.01 && Math.abs(speed) > 1.5 && this.sprayParticles.length < 320) {
      const yBase = getGroundHeight(bladeX, bladeZ) + 0.5;
      const count = Math.min(5, Math.ceil(clearedDelta * 2));
      for (let i = 0; i < count; i++) {
        this.sprayParticles.push({
          x: bladeX + rightX * 1.9 + (Math.random() - 0.5) * 0.8,
          y: yBase + Math.random() * 0.4,
          z: bladeZ + rightZ * 1.9 + (Math.random() - 0.5) * 0.8,
          vx: rightX * (4.2 + Math.random() * 4.2) + dirX * 1.4,
          vy: 2.6 + Math.random() * 2.4,
          vz: rightZ * (4.2 + Math.random() * 4.2) + dirZ * 1.4,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.3,
        });
      }
    }

    // Salt spreader particles
    if (Math.abs(speed) > 2.0 && Math.random() < 0.5 && this.saltParticles.length < 170) {
      const yRear = getGroundHeight(rearX, rearZ) + 0.45;
      this.saltParticles.push({
        x: rearX + (Math.random() - 0.5) * 0.6,
        y: yRear,
        z: rearZ + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 4.0,
        vy: 0.6 + Math.random() * 0.7,
        vz: (Math.random() - 0.5) * 4.0,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
      });
    }

    return clearedDelta;
  }

  public getClearedPercentage(): number {
    if (this.roadCells.length === 0) return 0;
    let cleared = 0;
    for (let i = 0; i < this.roadCells.length; i++) {
      if (this.roadCells[i].snow < 0.28) cleared++;
    }
    return Math.round((cleared / this.roadCells.length) * 100);
  }

  public getRegrowingCount(): number {
    let count = 0;
    for (let i = 0; i < this.roadCells.length; i++) {
      const c = this.roadCells[i];
      if (c.clearedAt >= 0 && this.simTime - c.clearedAt >= c.regrowDelay && c.snow > 0.05) {
        count++;
      }
    }
    return count;
  }

  public update(delta: number, isPlaying: boolean, cameraPos: THREE.Vector3): void {
    if (isPlaying) {
      this.simTime += delta;

      // Gradual winter snow regrowth ~40s after a tile was cleared
      for (let i = 0; i < this.roadTiles.length; i++) {
        const tile = this.roadTiles[i];
        if (tile.clearedAt >= 0 && this.simTime - tile.clearedAt >= tile.regrowDelay && tile.snow < 0.85) {
          tile.snow = Math.min(0.85, tile.snow + delta * 0.032);
          this.roadCells[tile.cellIdx].snow = tile.snow;
          this.applyTileVisual(tile);
        }
      }
    }

    if (this.tilesDirty) {
      this.snowPosAttr.needsUpdate = true;
      this.snowColorAttr.needsUpdate = true;
      this.tilesDirty = false;
    }

    // Update spray particles
    for (let i = this.sprayParticles.length - 1; i >= 0; i--) {
      const p = this.sprayParticles[i];
      p.life += delta;
      if (p.life >= p.maxLife) {
        this.sprayParticles.splice(i, 1);
        continue;
      }
      p.vy -= 11.5 * delta;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += p.vz * delta;
    }
    for (let i = 0; i < 340; i++) {
      if (i < this.sprayParticles.length) {
        const p = this.sprayParticles[i];
        this.sprayPos[i * 3] = p.x;
        this.sprayPos[i * 3 + 1] = p.y;
        this.sprayPos[i * 3 + 2] = p.z;
      } else {
        this.sprayPos[i * 3 + 1] = -999;
      }
    }
    (this.sprayGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Update salt particles
    for (let i = this.saltParticles.length - 1; i >= 0; i--) {
      const p = this.saltParticles[i];
      p.life += delta;
      if (p.life >= p.maxLife) {
        this.saltParticles.splice(i, 1);
        continue;
      }
      p.vy -= 6.5 * delta;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += p.vz * delta;
    }
    for (let i = 0; i < 180; i++) {
      if (i < this.saltParticles.length) {
        const p = this.saltParticles[i];
        this.saltPos[i * 3] = p.x;
        this.saltPos[i * 3 + 1] = p.y;
        this.saltPos[i * 3 + 2] = p.z;
      } else {
        this.saltPos[i * 3 + 1] = -999;
      }
    }
    (this.saltGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Chimney smoke particles
    if (this.chimneySources.length > 0 && this.smokeParticles.length < 180 && Math.random() < 0.38) {
      const src = this.chimneySources[Math.floor(Math.random() * this.chimneySources.length)];
      this.smokeParticles.push({
        x: src.x + (Math.random() - 0.5) * 0.25,
        y: src.y,
        z: src.z + (Math.random() - 0.5) * 0.25,
        vx: 0.45 + (Math.random() - 0.5) * 0.25,
        vy: 1.25 + Math.random() * 0.55,
        vz: 0.15 + (Math.random() - 0.5) * 0.25,
        life: 0,
        maxLife: 3.2 + Math.random() * 1.4,
      });
    }
    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const p = this.smokeParticles[i];
      p.life += delta;
      if (p.life >= p.maxLife) {
        this.smokeParticles.splice(i, 1);
        continue;
      }
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += p.vz * delta;
    }
    for (let i = 0; i < 260; i++) {
      if (i < this.smokeParticles.length) {
        const p = this.smokeParticles[i];
        this.smokePos[i * 3] = p.x;
        this.smokePos[i * 3 + 1] = p.y;
        this.smokePos[i * 3 + 2] = p.z;
      } else {
        this.smokePos[i * 3 + 1] = -999;
      }
    }
    (this.smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Santa golden sparks
    for (let i = this.sparkParticles.length - 1; i >= 0; i--) {
      const p = this.sparkParticles[i];
      p.life += delta;
      if (p.life >= p.maxLife) {
        this.sparkParticles.splice(i, 1);
        continue;
      }
      p.vy -= 7.5 * delta;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += p.vz * delta;
    }
    for (let i = 0; i < 140; i++) {
      if (i < this.sparkParticles.length) {
        const p = this.sparkParticles[i];
        this.sparkPos[i * 3] = p.x;
        this.sparkPos[i * 3 + 1] = p.y;
        this.sparkPos[i * 3 + 2] = p.z;
      } else {
        this.sparkPos[i * 3 + 1] = -999;
      }
    }
    (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Light, optimized atmospheric snowfall drifting softly around the camera
    const fallSpeed = 3.8;
    const windX = 0.85;
    const windZ = 0.35;
    for (let i = 0; i < this.snowfallCount; i++) {
      let x = this.snowfallPos[i * 3] + windX * delta;
      let y = this.snowfallPos[i * 3 + 1] - fallSpeed * delta;
      let z = this.snowfallPos[i * 3 + 2] + windZ * delta;

      if (y < 0) {
        y = 42 + Math.random() * 10;
        x = cameraPos.x + (Math.random() - 0.5) * 140;
        z = cameraPos.z + (Math.random() - 0.5) * 140;
      }
      if (x - cameraPos.x > 75) x -= 150;
      if (x - cameraPos.x < -75) x += 150;
      if (z - cameraPos.z > 75) z -= 150;
      if (z - cameraPos.z < -75) z += 150;

      this.snowfallPos[i * 3] = x;
      this.snowfallPos[i * 3 + 1] = y;
      this.snowfallPos[i * 3 + 2] = z;
    }
    (this.snowfallGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
