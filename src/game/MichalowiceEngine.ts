import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { WinterAudioEngine } from './audio';
import { GuidePostSystem } from './guidePosts';
import { LivingWorldSystem } from './livingWorld';
import {
  COTTAGES,
  LESNY_DOM_BASE,
  POND_DEFS,
  nearestPointOnRoadNetwork,
} from './mapData';
import {
  ChristmasTreeVisuals,
  SnowmanVisuals,
  SnowplowVisuals,
  createChristmasTreeMesh,
  createCottageMesh,
  createLesnyDomBaseMesh,
  createNorthBridgeRailings,
  createSnowmanMesh,
  createSnowplowMesh,
} from './models';
import { RoadCell, SnowAndRoadSystem } from './snowSystem';
import {
  SpruceForestSystem,
  TreeCollider,
  createFrozenPonds,
  createSpruceForest,
  createTerrainMesh,
  getGroundHeight,
  getGroundNormal,
} from './terrain';
import { CameraViewMode, ControlInput, GamePhase, HUDState } from './types';

interface BoxCollider {
  x: number;
  z: number;
  hw: number;
  hd: number;
  cos: number;
  sin: number;
  label: string;
}

export interface MinimapSnapshot {
  roadCells: RoadCell[];
  plow: { x: number; z: number; heading: number };
  pond: { cx: number; cz: number; rx: number; rz: number };
  base: { x: number; z: number };
}

interface PlowActor {
  x: number;
  z: number;
  heading: number;
  speed: number;
  visuals: SnowplowVisuals;
  beaconPhase: number;
}

interface InteractiveCottage {
  group: THREE.Group;
  winMat: THREE.MeshStandardMaterial;
  chimneyTopWorld: THREE.Vector3;
  baseEmissive: number;
  glowTimer: number;
}

const TARGET_PERCENT = 88;
const SCARF_COLORS = ['#ef4444', '#2563eb', '#10b981', '#a855f7', '#f59e0b', '#ec4899'];

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _basisMat = new THREE.Matrix4();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const PLOW_SPINE = [
  { off: -1.55, r: 1.32 },
  { off: 0.7, r: 1.32 },
  { off: 2.75, r: 1.85 },
];

export class MichalowiceEngine {
  private container: HTMLElement;
  private onHUDUpdate: (state: HUDState) => void;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();

  private audio = new WinterAudioEngine();
  private snowSystem!: SnowAndRoadSystem;
  private guidePosts!: GuidePostSystem;
  private livingWorld!: LivingWorldSystem;
  private spruceSystem!: SpruceForestSystem;
  private christmasTree!: ChristmasTreeVisuals;
  private snowman!: SnowmanVisuals;
  private interactiveCottages: InteractiveCottage[] = [];
  private cottageGroups: THREE.Group[] = [];

  private mooseBlockingPlow = false;
  private snowmanBaseY = 0;
  private snowmanHopTimer = 0;
  private snowmanWaveTimer = 0;
  private snowmanScarfIdx = 0;
  private treeLightPhase = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;

  private phase: GamePhase = 'menu';
  private cameraView: CameraViewMode = 'chase';
  private elapsedSeconds = 0;
  private clearedPercent = 0;
  private regrowingCount = 0;
  private victoryAchieved = false;

  private plow!: PlowActor;
  private buildingColliders: BoxCollider[] = [];
  private treeColliders: TreeCollider[] = [];

  private keys: Record<string, boolean> = {};
  private touchInput: ControlInput = { forward: 0, steer: 0, brake: false };

  private toastMessage: string | null = null;
  private toastTimer = 0;
  private offroadWarnCooldown = 0;
  private collisionWarnCooldown = 0;
  private sheepToastCooldown = 0;
  private interactToastCooldown = 0;
  private regrowthWarned = false;
  private cameraShake = 0;
  private hudSyncTimer = 0;
  private menuOrbitAngle = 0.5;

  constructor(container: HTMLElement, onHUDUpdate: (state: HUDState) => void) {
    this.container = container;
    this.onHUDUpdate = onHUDUpdate;
    this.initRendererAndScene();
    this.buildWorld();
    this.bindEvents();
    this.resetPlowAndSnow();
    this.emitHUD();
    this.startLoop();
  }

  private detectSoftwareWebGL(): boolean {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  }

  private initRendererAndScene(): void {
    this.isSoftwareGl = this.detectSoftwareWebGL();
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color('#c3d8ec');
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2('#c3d8ec', 0.0034);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(54, w / h, 0.5, 450);
    this.camera.position.set(55, 42, 40);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 190;
    this.controls.enabled = false;

    // 3-point winter alpine lighting
    const hemi = new THREE.HemisphereLight('#dbeafe', '#475569', 0.72);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff1db', 1.6);
    sun.position.set(75, 95, 50);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 280;
    const d = 125;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight('#93c5fd', 0.55);
    rim.position.set(-80, 50, -90);
    this.scene.add(rim);
  }

  private buildWorld(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Terrain & pure white snowy fields
    this.scene.add(createTerrainMesh(maxAniso));

    // 2. Frozen blue pond in upper valley
    this.scene.add(createFrozenPonds(maxAniso));

    // 2b. Wooden/stone causeway railings closing the northern loop above the pond
    const bridgeRailings = createNorthBridgeRailings();
    const bridgeY = getGroundHeight(-6, -98.8);
    bridgeRailings.position.set(-6, bridgeY + 0.06, -98.8);
    this.scene.add(bridgeRailings);

    // 3. Blue road network with grey road snow & black wet asphalt underneath
    this.snowSystem = new SnowAndRoadSystem(maxAniso);
    this.scene.add(this.snowSystem.group);

    // 4. White-red U-1a roadside guide posts along all blue roads
    this.guidePosts = new GuidePostSystem(maxAniso);
    this.scene.add(this.guidePosts.mesh);

    // 5. Dense Karkonosze spruce forest & snowy deciduous trees
    this.spruceSystem = createSpruceForest(COTTAGES);
    this.scene.add(this.spruceSystem.group);
    this.treeColliders = this.spruceSystem.colliders;

    // 6. Mountain cottages with snowy roofs, warm windows, and interactive chimney smoke
    this.buildingColliders = [];
    this.interactiveCottages = [];
    this.cottageGroups = [];

    for (const c of COTTAGES) {
      const { group, chimneyTopLocal, winMat } = createCottageMesh(c.variant);
      const y = getGroundHeight(c.x, c.z);
      group.position.set(c.x, y - 0.12, c.z);
      group.rotation.y = c.rotY;
      group.scale.setScalar(c.scale);
      const cIdx = this.interactiveCottages.length;
      group.userData.cottageIdx = cIdx;
      this.scene.add(group);

      const isPensjonat = c.variant === 3;
      this.buildingColliders.push({
        x: c.x,
        z: c.z,
        hw: (isPensjonat ? 3.05 : 2.3) * c.scale,
        hd: (isPensjonat ? 4.05 : 2.85) * c.scale,
        cos: Math.cos(c.rotY),
        sin: Math.sin(c.rotY),
        label: isPensjonat ? 'pensjonat' : 'dom',
      });

      group.updateMatrixWorld(true);
      const chimWorld = chimneyTopLocal.clone().applyMatrix4(group.matrixWorld);
      this.snowSystem.registerChimney(chimWorld);

      this.interactiveCottages.push({
        group,
        winMat,
        chimneyTopWorld: chimWorld,
        baseEmissive: 1.6,
        glowTimer: 0,
      });
      this.cottageGroups.push(group);
    }

    // 7. Mila's Base: "LEŚNY DOM" (Point 1 on map)
    const baseMesh = createLesnyDomBaseMesh(maxAniso);
    const by = getGroundHeight(LESNY_DOM_BASE.x, LESNY_DOM_BASE.z);
    baseMesh.group.position.set(LESNY_DOM_BASE.x, by - 0.12, LESNY_DOM_BASE.z);
    baseMesh.group.rotation.y = LESNY_DOM_BASE.rotY;
    baseMesh.group.userData.cottageIdx = this.interactiveCottages.length;
    this.scene.add(baseMesh.group);

    this.buildingColliders.push({
      x: LESNY_DOM_BASE.x,
      z: LESNY_DOM_BASE.z,
      hw: 4.1,
      hd: 4.5,
      cos: Math.cos(LESNY_DOM_BASE.rotY),
      sin: Math.sin(LESNY_DOM_BASE.rotY),
      label: 'Leśny Dom',
    });

    baseMesh.group.updateMatrixWorld(true);
    const baseChimWorld = baseMesh.chimneyTopLocal.clone().applyMatrix4(baseMesh.group.matrixWorld);
    this.snowSystem.registerChimney(baseChimWorld);
    this.interactiveCottages.push({
      group: baseMesh.group,
      winMat: baseMesh.winMat,
      chimneyTopWorld: baseChimWorld,
      baseEmissive: 2.1,
      glowTimer: 0,
    });
    this.cottageGroups.push(baseMesh.group);

    // 7b. Illuminated Christmas Spruce beside "LEŚNY DOM"
    this.christmasTree = createChristmasTreeMesh();
    const ctX = 36.5;
    const ctZ = 9.0;
    const ctY = getGroundHeight(ctX, ctZ);
    this.christmasTree.group.position.set(ctX, ctY - 0.1, ctZ);
    this.scene.add(this.christmasTree.group);
    this.treeColliders.push({ x: ctX, z: ctZ, radius: 1.5 });

    // 7c. Clickable Snowman in the yard of "LEŚNY DOM"
    this.snowman = createSnowmanMesh();
    const smX = 33.2;
    const smZ = 4.2;
    this.snowmanBaseY = getGroundHeight(smX, smZ) - 0.08;
    this.snowman.group.position.set(smX, this.snowmanBaseY, smZ);
    this.snowman.group.rotation.y = -0.75;
    this.scene.add(this.snowman.group);

    // 8. Living Karkonosze World (Podhalan dog, tourists, rams, moose, Forestry Guard 4x4, drones, alien)
    this.livingWorld = new LivingWorldSystem(maxAniso);
    this.scene.add(this.livingWorld.group);

    // 9. Mila's Single Yellow-Orange Snowplow
    const plowVisuals = createSnowplowMesh(1, maxAniso);
    this.scene.add(plowVisuals.group);
    this.plow = {
      x: LESNY_DOM_BASE.spawnX,
      z: LESNY_DOM_BASE.spawnZ,
      heading: LESNY_DOM_BASE.spawnHeading,
      speed: 0,
      visuals: plowVisuals,
      beaconPhase: 0,
    };

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private resetPlowAndSnow(): void {
    this.plow.x = LESNY_DOM_BASE.spawnX;
    this.plow.z = LESNY_DOM_BASE.spawnZ;
    this.plow.heading = LESNY_DOM_BASE.spawnHeading;
    this.plow.speed = 0;

    const py = getGroundHeight(this.plow.x, this.plow.z) + 0.09;
    this.plow.visuals.group.position.set(this.plow.x, py, this.plow.z);
    this.plow.visuals.group.rotation.set(0, this.plow.heading, 0);

    this.snowSystem.resetAllSnow();
    this.guidePosts.resetAll();
    this.livingWorld.reset();
    this.mooseBlockingPlow = false;

    this.elapsedSeconds = 0;
    this.clearedPercent = 0;
    this.regrowingCount = 0;
    this.victoryAchieved = false;
    this.regrowthWarned = false;

    this.cameraView = 'chase';
    this.controls.enabled = false;
    this.camera.position.set(
      this.plow.x - Math.sin(this.plow.heading) * 18,
      py + 10,
      this.plow.z - Math.cos(this.plow.heading) * 18
    );
    this.camera.lookAt(this.plow.x, py + 2, this.plow.z);
  }

  public startMission(): void {
    this.audio.unlock();
    this.phase = 'playing';
    this.resetPlowAndSnow();
    this.showToast('Wyjazd z bazy Leśny Dom! Odśnież minimum 88% dróg na czarny asfalt.');
    this.emitHUD();
  }

  public continueAfterVictory(): void {
    if (this.phase === 'victory') {
      this.phase = 'playing';
      this.showToast('Drogi w dolinie są przejezdne! Możesz jeszcze dokończyć boczne odnogi.');
      this.emitHUD();
    }
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.controls.enabled = false;
    this.emitHUD();
  }

  public toggleCameraView(): void {
    this.cameraView = this.cameraView === 'chase' ? 'overview' : 'chase';
    if (this.cameraView === 'overview') {
      this.controls.enabled = true;
      this.controls.target.set(this.plow.x, 4, this.plow.z);
      this.camera.position.set(this.plow.x + 52, 78, this.plow.z + 62);
    } else {
      this.controls.enabled = false;
    }
    this.emitHUD();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emitHUD();
  }

  public setTouchInput(input: ControlInput): void {
    this.touchInput = input;
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 4.4;
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys[e.code] = true;
    if (this.phase === 'playing' && e.code === 'KeyC') {
      this.toggleCameraView();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) > 12) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    // 1. Check Brown Bear click
    const bearGroup = this.livingWorld.getBearGroup();
    if (bearGroup) {
      const bearHits = _raycaster.intersectObject(bearGroup, true);
      if (bearHits.length > 0) {
        if (this.livingWorld.triggerBearReaction(this.plow.x, this.plow.z)) {
          this.showToast('Niedźwiedź brunatny stanął na tylnych łapach i wraca do lasu!');
        }
        return;
      }
    }

    // 2. Check Snowman click ("Bałwan przy Leśnym Domu")
    const snowmanHits = _raycaster.intersectObject(this.snowman.group, true);
    if (snowmanHits.length > 0) {
      this.snowmanHopTimer = 0.72;
      this.snowmanWaveTimer = 1.65;
      this.snowmanScarfIdx = (this.snowmanScarfIdx + 1) % SCARF_COLORS.length;
      this.snowman.scarfMat.color.set(SCARF_COLORS[this.snowmanScarfIdx]);
      this.snowSystem.spawnSnowPuff(
        this.snowman.group.position.x,
        this.snowman.group.position.z,
        16,
        0.35,
        0.65
      );
      this.audio.playSnowmanBounceSound();
      this.showToast('Bałwan przy Leśnym Domu podskakuje i zmienia kolor szalika!');
      return;
    }

    // 3. Check Mountain Cottages / Leśny Dom click -> Chimney smoke + bright window glow
    const cottageHits = _raycaster.intersectObjects(this.cottageGroups, true);
    if (cottageHits.length > 0) {
      let obj: THREE.Object3D | null = cottageHits[0].object;
      while (obj && obj.userData.cottageIdx === undefined) {
        obj = obj.parent;
      }
      if (obj && typeof obj.userData.cottageIdx === 'number') {
        const cottage = this.interactiveCottages[obj.userData.cottageIdx];
        cottage.glowTimer = 2.8;
        this.snowSystem.spawnChimneyBurst(cottage.chimneyTopWorld, 28);
        this.audio.playChimneyPuffSound();
        if (this.interactToastCooldown <= 0) {
          this.interactToastCooldown = 2.6;
          this.showToast('Z komina bucha przytulny dym, a w oknach zapala się ciepłe światło!');
        }
        return;
      }
    }

    // 4. Check Snowy Spruces click -> Shake & drop cloud of white snow powder!
    const spruceHits = _raycaster.intersectObjects(this.spruceSystem.hitMeshes, false);
    if (spruceHits.length > 0 && spruceHits[0].instanceId !== undefined) {
      const tree = this.spruceSystem.shakeSpruce(spruceHits[0].instanceId);
      if (tree) {
        this.snowSystem.spawnSnowPuff(tree.x, tree.z, 48, 3.4 * tree.scale, 1.35);
        this.audio.playTreeSnowDropSound();
        if (this.interactToastCooldown <= 0) {
          this.interactToastCooldown = 2.8;
          this.showToast('Świerk zatrząsł się i zrzucił chmurę białego puchu!');
        }
      }
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onContextRestored = (): void => {
    this.snowSystem.resetAllSnow();
  };

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const rawDelta = this.clock.getDelta();
      const delta = Math.min(0.05, Math.max(0.001, rawDelta));
      this.update(delta);
      this.renderer.render(this.scene, this.camera);
      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private triggerCollisionFeedback(impactSpeed: number, message?: string): void {
    const strength = Math.min(1, Math.abs(impactSpeed) / 10);
    if (strength > 0.15) {
      this.cameraShake = Math.max(this.cameraShake, 0.16 + strength * 0.22);
      this.audio.playImpactSound(strength);
      try {
        navigator.vibrate?.(40);
      } catch {
        // Ignore
      }
    }
    if (message && this.collisionWarnCooldown <= 0) {
      this.collisionWarnCooldown = 2.8;
      this.showToast(message);
    }
  }

  private resolveStaticCollisionsForPlow(): void {
    const plow = this.plow;
    let hit = false;
    let hitLabel = '';
    const dirX = Math.sin(plow.heading);
    const dirZ = Math.cos(plow.heading);

    for (const part of PLOW_SPINE) {
      const cx = plow.x + dirX * part.off;
      const cz = plow.z + dirZ * part.off;

      for (let i = 0; i < this.buildingColliders.length; i++) {
        const b = this.buildingColliders[i];
        const dx = cx - b.x;
        const dz = cz - b.z;
        if (Math.abs(dx) > b.hw + part.r + 2 || Math.abs(dz) > b.hd + part.r + 2) continue;

        const lx = dx * b.cos - dz * b.sin;
        const lz = dx * b.sin + dz * b.cos;
        const qx = Math.max(-b.hw, Math.min(b.hw, lx));
        const qz = Math.max(-b.hd, Math.min(b.hd, lz));
        const dlx = lx - qx;
        const dlz = lz - qz;
        const distSq = dlx * dlx + dlz * dlz;

        if (distSq < part.r * part.r) {
          let pushLx = 0;
          let pushLz = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const pen = part.r - dist;
            pushLx = (dlx / dist) * pen;
            pushLz = (dlz / dist) * pen;
          } else {
            const ox = b.hw - Math.abs(lx) + part.r;
            const oz = b.hd - Math.abs(lz) + part.r;
            if (ox < oz) pushLx = lx >= 0 ? ox : -ox;
            else pushLz = lz >= 0 ? oz : -oz;
          }
          plow.x += pushLx * b.cos + pushLz * b.sin;
          plow.z += -pushLx * b.sin + pushLz * b.cos;
          hit = true;
          hitLabel = b.label;
        }
      }

      for (let i = 0; i < this.treeColliders.length; i++) {
        const t = this.treeColliders[i];
        const dx = cx - t.x;
        const dz = cz - t.z;
        const minD = part.r + t.radius;
        if (Math.abs(dx) > minD || Math.abs(dz) > minD) continue;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const pen = minD - d;
          plow.x += (dx / d) * pen;
          plow.z += (dz / d) * pen;
          hit = true;
          if (!hitLabel) hitLabel = 'drzewo';
        }
      }
    }

    if (hit) {
      const impactSpd = plow.speed;
      plow.speed = Math.abs(impactSpd) > 1.5 ? -Math.sign(impactSpd) * 2.0 : 0;
      this.triggerCollisionFeedback(
        impactSpd,
        hitLabel === 'drzewo'
          ? 'Uwaga na drzewo przy krawędzi drogi!'
          : `Uwaga: ściana budynku (${hitLabel})!`
      );
    }

    // Hard OBB collisions with Forestry Guard 4x4 and PKS Bus
    const vehicleColliders = this.livingWorld.getVehicleColliders();
    let hitVehicle: 'ranger' | 'bus' | null = null;

    for (let i = 0; i < vehicleColliders.length; i++) {
      const vc = vehicleColliders[i];
      for (let s = 0; s < PLOW_SPINE.length; s++) {
        const part = PLOW_SPINE[s];
        const cx = plow.x + dirX * part.off;
        const cz = plow.z + dirZ * part.off;
        const dx = cx - vc.x;
        const dz = cz - vc.z;
        if (Math.abs(dx) > vc.hw + vc.hd + part.r + 1.5 || Math.abs(dz) > vc.hw + vc.hd + part.r + 1.5) {
          continue;
        }

        const lx = dx * vc.cos - dz * vc.sin;
        const lz = dx * vc.sin + dz * vc.cos;
        const qx = Math.max(-vc.hw, Math.min(vc.hw, lx));
        const qz = Math.max(-vc.hd, Math.min(vc.hd, lz));
        const dlx = lx - qx;
        const dlz = lz - qz;
        const distSq = dlx * dlx + dlz * dlz;

        if (distSq < part.r * part.r) {
          let pushLx = 0;
          let pushLz = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const pen = part.r - dist;
            pushLx = (dlx / dist) * pen;
            pushLz = (dlz / dist) * pen;
          } else {
            const ox = vc.hw - Math.abs(lx) + part.r;
            const oz = vc.hd - Math.abs(lz) + part.r;
            if (ox < oz) pushLx = lx >= 0 ? ox : -ox;
            else pushLz = lz >= 0 ? oz : -oz;
          }
          plow.x += pushLx * vc.cos + pushLz * vc.sin;
          plow.z += -pushLx * vc.sin + pushLz * vc.cos;
          hitVehicle = vc.type;
        }
      }
    }

    if (hitVehicle) {
      const impactSpd = plow.speed;
      plow.speed = 0;
      const alertEvent = this.livingWorld.notifyVehicleCollision(hitVehicle);
      if (alertEvent === 'ranger_siren') {
        this.audio.playPoliceSiren1s();
      } else if (alertEvent === 'bus_horn') {
        this.audio.playBusHornSound();
      }
      this.triggerCollisionFeedback(
        Math.max(4.5, Math.abs(impactSpd)),
        hitVehicle === 'ranger'
          ? 'Kolizja ze Strażą Leśną! Sygnał ostrzegawczy (1 s).'
          : 'Autobus PKS blokuje wąską drogę — wycofaj pług!'
      );
    }
  }

  private readManualInput(): ControlInput {
    let forward = this.touchInput.forward;
    let steer = this.touchInput.steer;
    let brake = this.touchInput.brake;

    if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) steer += 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) steer -= 1;
    if (this.keys['Space']) brake = true;

    return {
      forward: Math.max(-1, Math.min(1, forward)),
      steer: Math.max(-1, Math.min(1, steer)),
      brake,
    };
  }

  private updatePlow(delta: number): number {
    const plow = this.plow;

    // Flashing amber roof beacon
    plow.beaconPhase += delta * 9.5;
    const flash = 0.5 + 0.5 * Math.sin(plow.beaconPhase);
    (plow.visuals.beaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
      1.0 + flash * 3.5;
    plow.visuals.beaconLight.intensity = 2.0 + flash * 5.0;

    const revMat = plow.visuals.reverseLights.material as THREE.MeshStandardMaterial;
    revMat.emissiveIntensity = plow.speed < -0.3 ? 3.0 : 0.4;

    const input = this.readManualInput();
    if (input.brake) {
      plow.speed = THREE.MathUtils.damp(plow.speed, 0, 8.0, delta);
    } else {
      const snowUnder = this.snowSystem.getSnowAt(plow.x, plow.z);
      const maxForwardSpeed = snowUnder > 0.45 ? 12.2 : 16.0;
      const maxReverseSpeed = 7.0;

      if (input.forward > 0.05) {
        plow.speed = THREE.MathUtils.damp(plow.speed, input.forward * maxForwardSpeed, 3.6, delta);
      } else if (input.forward < -0.05) {
        plow.speed = THREE.MathUtils.damp(plow.speed, input.forward * maxReverseSpeed, 4.0, delta);
      } else {
        plow.speed = THREE.MathUtils.damp(plow.speed, 0, 4.8, delta);
      }
    }

    const speedFactor = Math.min(1, Math.abs(plow.speed) / 3.8);
    const turnDir = plow.speed >= -0.2 ? 1 : -1;
    plow.heading += input.steer * turnDir * (0.48 + 1.55 * speedFactor) * delta;

    if (this.mooseBlockingPlow && plow.speed > 0) {
      plow.speed = 0;
    }

    const dirX = Math.sin(plow.heading);
    const dirZ = Math.cos(plow.heading);

    plow.x += dirX * plow.speed * delta;
    plow.z += dirZ * plow.speed * delta;

    // STRICT CORRIDOR CONTAINMENT: Stay strictly along the blue road network!
    const roadCheck = nearestPointOnRoadNetwork(plow.x, plow.z);
    const softEdge = roadCheck.halfWidth + 0.35;
    const hardWall = roadCheck.halfWidth + 0.72;

    if (roadCheck.dist > softEdge) {
      plow.speed *= 0.88;
      if (roadCheck.dist > hardWall && roadCheck.dist > 1e-4) {
        const rx = (plow.x - roadCheck.px) / roadCheck.dist;
        const rz = (plow.z - roadCheck.pz) / roadCheck.dist;
        plow.x = roadCheck.px + rx * hardWall;
        plow.z = roadCheck.pz + rz * hardWall;

        const outwardDot = dirX * plow.speed * rx + dirZ * plow.speed * rz;
        if (outwardDot > 0) {
          plow.speed *= 0.45;
        }
        if (this.offroadWarnCooldown <= 0) {
          this.offroadWarnCooldown = 3.5;
          this.showToast('Trzymaj się wytyczonej drogi — pług nie może zjechać na pola!');
        }
      }
    }

    this.resolveStaticCollisionsForPlow();

    const y = getGroundHeight(plow.x, plow.z) + 0.09;
    plow.visuals.group.position.set(plow.x, y, plow.z);

    getGroundNormal(plow.x, plow.z, _normal);
    _v1.set(dirX, 0, dirZ).normalize();
    _v2.crossVectors(_normal, _v1).normalize();
    _v1.crossVectors(_v2, _normal).normalize();

    _basisMat.makeBasis(_v2, _normal, _v1);
    _quat.setFromRotationMatrix(_basisMat);
    plow.visuals.group.quaternion.slerp(_quat, Math.min(1, delta * 10));

    const wheelSpin = plow.speed * delta * 1.8;
    for (const w of plow.visuals.wheels) {
      w.rotation.x += wheelSpin;
    }
    if (Math.abs(plow.speed) > 0.8) {
      plow.visuals.spreaderDisc.rotation.y += delta * 14;
    }

    const bladeX = plow.x + dirX * 3.5;
    const bladeZ = plow.z + dirZ * 3.5;
    const rearX = plow.x - dirX * 2.8;
    const rearZ = plow.z - dirZ * 2.8;

    return this.snowSystem.plowAt(bladeX, bladeZ, dirX, dirZ, rearX, rearZ, plow.speed);
  }

  private updateCamera(delta: number): void {
    if (this.cameraView === 'overview') {
      this.controls.update();
      return;
    }

    const p = this.plow;
    const dirX = Math.sin(p.heading);
    const dirZ = Math.cos(p.heading);
    const py = getGroundHeight(p.x, p.z);

    const camDist = 19;
    const camHeight = 10;
    const shakeX = this.cameraShake > 0 ? (Math.random() - 0.5) * this.cameraShake : 0;
    const shakeY = this.cameraShake > 0 ? (Math.random() - 0.5) * this.cameraShake : 0;
    const desiredX = p.x - dirX * camDist + shakeX;
    const desiredZ = p.z - dirZ * camDist;
    const desiredY = Math.max(py + camHeight, getGroundHeight(desiredX, desiredZ) + 4.5) + shakeY;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredX, 5.8, delta);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredY, 5.8, delta);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredZ, 5.8, delta);

    _v1.set(p.x + dirX * 5, py + 2.2, p.z + dirZ * 5);
    this.camera.lookAt(_v1);
  }

  private updateFestiveDecorAndCottages(delta: number): void {
    // Twinkling Christmas tree lights & rotating golden apex star
    this.treeLightPhase += delta * 3.6;
    const mats = this.christmasTree.lightMats;
    for (let i = 0; i < mats.length; i++) {
      const twinkle = 0.5 + 0.5 * Math.sin(this.treeLightPhase * 1.9 + i * 1.55);
      mats[i].emissiveIntensity = 0.7 + twinkle * 3.2;
    }
    this.christmasTree.starMesh.rotation.y += delta * 0.9;
    this.christmasTree.warmLight.intensity = 10.8 + Math.sin(this.treeLightPhase) * 2.2;

    // Snowman hop & twig wave animation
    if (this.snowmanHopTimer > 0) {
      this.snowmanHopTimer = Math.max(0, this.snowmanHopTimer - delta);
      const hopPhase = (0.72 - this.snowmanHopTimer) / 0.72;
      const hopY = Math.abs(Math.sin(hopPhase * Math.PI * 2)) * 0.9;
      this.snowman.bodyGroup.position.y = hopY;
    } else {
      this.snowman.bodyGroup.position.y = 0;
    }

    if (this.snowmanWaveTimer > 0) {
      this.snowmanWaveTimer = Math.max(0, this.snowmanWaveTimer - delta);
      const wave = Math.sin(this.snowmanWaveTimer * 18) * 0.65;
      this.snowman.leftTwig.rotation.z = 0.95 + wave;
      this.snowman.rightTwig.rotation.z = -0.95 - wave;
    } else {
      this.snowman.leftTwig.rotation.z = THREE.MathUtils.damp(this.snowman.leftTwig.rotation.z, 0.95, 8, delta);
      this.snowman.rightTwig.rotation.z = THREE.MathUtils.damp(this.snowman.rightTwig.rotation.z, -0.95, 8, delta);
    }

    // Cottage cozy window glow decay
    for (let i = 0; i < this.interactiveCottages.length; i++) {
      const c = this.interactiveCottages[i];
      if (c.glowTimer > 0) {
        c.glowTimer = Math.max(0, c.glowTimer - delta);
        const boost = Math.min(1, c.glowTimer / 0.8);
        c.winMat.emissiveIntensity = c.baseEmissive + boost * 2.8;
      } else if (c.winMat.emissiveIntensity !== c.baseEmissive) {
        c.winMat.emissiveIntensity = c.baseEmissive;
      }
    }
  }

  private update(delta: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= delta;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }
    if (this.offroadWarnCooldown > 0) this.offroadWarnCooldown -= delta;
    if (this.collisionWarnCooldown > 0) this.collisionWarnCooldown -= delta;
    if (this.sheepToastCooldown > 0) this.sheepToastCooldown -= delta;
    if (this.interactToastCooldown > 0) this.interactToastCooldown -= delta;
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - delta * 1.8);

    this.updateFestiveDecorAndCottages(delta);
    this.spruceSystem.update(delta);

    if (this.phase === 'menu') {
      this.menuOrbitAngle += delta * 0.14;
      this.camera.position.set(
        Math.sin(this.menuOrbitAngle) * 76,
        44,
        Math.cos(this.menuOrbitAngle) * 84
      );
      this.camera.lookAt(0, 4, -8);

      // Animate beacon gently in intro background
      this.plow.beaconPhase += delta * 8.5;
      const flash = 0.5 + 0.5 * Math.sin(this.plow.beaconPhase);
      (this.plow.visuals.beaconMesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
        1.0 + flash * 3.5;

      this.livingWorld.update(
        delta,
        false,
        this.plow.x,
        this.plow.z,
        this.plow.heading,
        0,
        {
          onDogBark: () => {},
          onRangerHorn: () => {},
          onAlienFlash: () => {},
          onMooseWarning: () => {},
          onBusHorn: () => {},
          onBusBlocked: () => {},
          onSheepBounce: () => {},
          onBearGrowl: () => {},
          onSantaPass: () => {},
          onSantaTrail: () => {},
        }
      );
      this.snowSystem.update(delta, false, this.camera.position);
      this.audio.updateContinuous(delta, false, 0, false, false, 0);
      return;
    }

    if (this.phase === 'playing') {
      this.elapsedSeconds += delta;
    }

    const livingRes = this.livingWorld.update(
      delta,
      this.phase === 'playing',
      this.plow.x,
      this.plow.z,
      this.plow.heading,
      this.plow.speed,
      {
        onDogBark: () => this.audio.playDogBarkSound(),
        onRangerHorn: () => this.audio.playRangerHornSound(),
        onAlienFlash: () => {
          this.audio.playCameraShutterSound();
          this.showToast('Błysk flesza! Czy to... ufoludek zrobił zdjęcie pługowi Mili?!');
        },
        onMooseWarning: () => {
          this.showToast('Uwaga! Majestatyczny łoś przechodzi przez drogę — pług zatrzymany!');
        },
        onBusHorn: () => this.audio.playBusHornSound(),
        onBusBlocked: () => {
          this.showToast('Autobus PKS przy Leśnym Domu prosi o wycofanie pługu!');
        },
        onSheepBounce: (sx, sz, isLanding) => {
          this.snowSystem.spawnSnowPuff(sx, sz, isLanding ? 28 : 14);
          if (!isLanding) {
            this.audio.playSheepBleatSound();
            if (this.sheepToastCooldown <= 0) {
              this.sheepToastCooldown = 3.2;
              this.showToast('Hop! Owieczka bezpiecznie odskoczyła w miękką zaspę!');
            }
          }
        },
        onBearGrowl: () => {
          this.audio.playBearGrowlSound();
          this.showToast('Grrrr! Niedźwiedź brunatny stanął na tylnych łapach i wraca w głąb lasu!');
        },
        onSantaPass: () => {
          this.audio.playSantaHoHoHoSound();
          this.showToast('Ho, ho, ho! Święty Mikołaj mknie na motorze z prezentami koło Leśnego Domu!');
        },
        onSantaTrail: (sx, sz, sh) => {
          this.snowSystem.spawnSantaTrail(sx, sz, sh);
        },
      }
    );
    this.mooseBlockingPlow = livingRes.mooseBlockingPlow;

    const scraped = this.updatePlow(delta);
    const activeScraping = scraped > 0.01;

    this.guidePosts.update(delta, [this.plow], () => {
      this.audio.playPostHitSound();
      try {
        navigator.vibrate?.(18);
      } catch {
        // Ignore
      }
    });

    this.snowSystem.update(delta, this.phase === 'playing', this.camera.position);

    this.audio.updateContinuous(
      delta,
      this.phase === 'playing',
      Math.abs(this.plow.speed),
      this.plow.speed < -0.5,
      activeScraping,
      livingRes.droneProximity
    );

    this.updateCamera(delta);

    this.hudSyncTimer += delta;
    if (this.hudSyncTimer >= 0.12) {
      this.hudSyncTimer = 0;
      this.clearedPercent = this.snowSystem.getClearedPercentage();
      this.regrowingCount = this.snowSystem.getRegrowingCount();

      if (this.regrowingCount > 6 && !this.regrowthWarned && this.phase === 'playing') {
        this.regrowthWarned = true;
        this.showToast('Opady znów przyprószają wcześniej odśnieżone odcinki — utrzymaj tempo!');
      }

      if (this.phase === 'playing' && !this.victoryAchieved && this.clearedPercent >= TARGET_PERCENT) {
        this.victoryAchieved = true;
        this.phase = 'victory';
        this.audio.playVictoryChime();
      }
      this.emitHUD();
    }
  }

  public getMinimapSnapshot(): MinimapSnapshot {
    return {
      roadCells: this.snowSystem.roadCells,
      plow: {
        x: this.plow.x,
        z: this.plow.z,
        heading: this.plow.heading,
      },
      pond: POND_DEFS.mainStaw,
      base: {
        x: LESNY_DOM_BASE.x,
        z: LESNY_DOM_BASE.z,
      },
    };
  }

  private emitHUD(): void {
    this.onHUDUpdate({
      phase: this.phase,
      cameraView: this.cameraView,
      clearedPercent: this.clearedPercent,
      targetPercent: TARGET_PERCENT,
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      speedKmh: Math.round(Math.abs(this.plow.speed) * 3.4),
      regrowingCount: this.regrowingCount,
      toastMessage: this.toastMessage,
      muted: this.audio.muted,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.controls.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
