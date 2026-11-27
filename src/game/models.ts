import * as THREE from 'three';

export interface SnowplowVisuals {
  group: THREE.Group;
  beaconLight: THREE.PointLight;
  beaconMesh: THREE.Mesh;
  spreaderDisc: THREE.Mesh;
  wheels: THREE.Mesh[];
  reverseLights: THREE.Mesh;
}

/**
 * Helper: create beveled extruded gable roof shape for Karkonosze mountain cottages
 */
function createGableRoofGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(0, height);
  shape.lineTo(width / 2, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/**
 * Build a composite 8-part Karkonosze mountain cottage / guesthouse with snow-capped gable roof,
 * warm glowing windows, stone plinth, front porch, and chimney.
 */
export function createCottageMesh(variant: number): {
  group: THREE.Group;
  chimneyTopLocal: THREE.Vector3;
  winMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const wallColors = ['#f1e7d5', '#c89b6e', '#e5dfd3', '#b88255'];
  const roofColors = ['#7c2d12', '#5b2316', '#334155', '#6b2718'];
  const isPensjonat = variant === 3;

  const w = isPensjonat ? 5.6 : 4.1;
  const d = isPensjonat ? 7.6 : 5.2;
  const wallH = isPensjonat ? 3.2 : 2.5;
  const roofH = isPensjonat ? 2.5 : 2.1;

  // 1. Stone foundation plinth
  const plinthGeo = new THREE.BoxGeometry(w + 0.35, 0.7, d + 0.35);
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92, metalness: 0.05 });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.35;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // 2. Main timber/plaster cottage body
  const wallGeo = new THREE.BoxGeometry(w, wallH, d);
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallColors[variant % wallColors.length],
    roughness: 0.85,
    metalness: 0.02,
  });
  const walls = new THREE.Mesh(wallGeo, wallMat);
  walls.position.y = 0.65 + wallH / 2;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // 3. Steep gable roof
  const roofGeo = createGableRoofGeometry(w + 0.9, roofH, d + 0.7);
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColors[variant % roofColors.length],
    roughness: 0.72,
    metalness: 0.1,
  });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 0.62 + wallH;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // 4. Thick white snow cap ("czapa śniegu") sitting over roof eaves
  const snowRoofGeo = createGableRoofGeometry(w + 1.05, roofH + 0.18, d + 0.84);
  const snowMat = new THREE.MeshStandardMaterial({
    color: '#f4f9ff',
    roughness: 0.8,
    metalness: 0.02,
  });
  const snowRoof = new THREE.Mesh(snowRoofGeo, snowMat);
  snowRoof.position.y = 0.76 + wallH;
  snowRoof.receiveShadow = true;
  group.add(snowRoof);

  // 5. Warm glowing cottage windows (front, back, sides)
  const winMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#f59e0b',
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  const winGeo = new THREE.BoxGeometry(0.75, 0.75, 0.12);
  const sideWinGeo = new THREE.BoxGeometry(0.12, 0.75, 0.75);

  const zOffsets = isPensjonat ? [-2.1, 0, 2.1] : [-1.2, 1.2];
  for (const zo of zOffsets) {
    const wLeft = new THREE.Mesh(sideWinGeo, winMat);
    wLeft.position.set(-w / 2 - 0.02, 1.85, zo);
    const wRight = new THREE.Mesh(sideWinGeo, winMat);
    wRight.position.set(w / 2 + 0.02, 1.85, zo);
    group.add(wLeft, wRight);
  }
  const frontWin1 = new THREE.Mesh(winGeo, winMat);
  frontWin1.position.set(-w * 0.24, 1.9, d / 2 + 0.02);
  const frontWin2 = new THREE.Mesh(winGeo, winMat);
  frontWin2.position.set(w * 0.24, 1.9, d / 2 + 0.02);
  const atticWin = new THREE.Mesh(winGeo, winMat);
  atticWin.position.set(0, 0.8 + wallH + roofH * 0.4, d / 2 + 0.02);
  group.add(frontWin1, frontWin2, atticWin);

  // 6. Wooden front door & snow-topped porch awning
  const doorGeo = new THREE.BoxGeometry(0.8, 1.45, 0.14);
  const doorMat = new THREE.MeshStandardMaterial({ color: '#4a2c18', roughness: 0.8 });
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, 1.38, d / 2 + 0.02);
  group.add(door);

  // 7. Brick chimney
  const chimGeo = new THREE.BoxGeometry(0.58, 1.5, 0.58);
  const chimMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.88 });
  const chimney = new THREE.Mesh(chimGeo, chimMat);
  const chimX = w * 0.22;
  const chimY = 0.65 + wallH + roofH * 0.75;
  const chimZ = -d * 0.18;
  chimney.position.set(chimX, chimY, chimZ);
  chimney.castShadow = true;
  group.add(chimney);

  return {
    group,
    chimneyTopLocal: new THREE.Vector3(chimX, chimY + 0.85, chimZ),
    winMat,
  };
}

/**
 * Build Mila's starting base: "LEŚNY DOM" (Point 1 on the map)
 * Timber mountain lodge + snowplow carport bay + warm glowing windows + illuminated "LEŚNY DOM" signboard.
 */
export function createLesnyDomBaseMesh(maxAniso: number): {
  group: THREE.Group;
  chimneyTopLocal: THREE.Vector3;
  winMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const w = 6.2;
  const d = 8.0;
  const wallH = 3.2;
  const roofH = 2.6;

  // Stone foundation
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.4, 0.75, d + 0.4),
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92 })
  );
  plinth.position.y = 0.37;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Warm timber walls
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(w, wallH, d),
    new THREE.MeshStandardMaterial({ color: '#a87042', roughness: 0.84 })
  );
  walls.position.y = 0.7 + wallH / 2;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // Steep roof + thick snow cap
  const roof = new THREE.Mesh(
    createGableRoofGeometry(w + 1.0, roofH, d + 0.8),
    new THREE.MeshStandardMaterial({ color: '#5b2316', roughness: 0.72 })
  );
  roof.position.y = 0.68 + wallH;
  roof.castShadow = true;
  group.add(roof);

  const snowRoof = new THREE.Mesh(
    createGableRoofGeometry(w + 1.15, roofH + 0.2, d + 0.95),
    new THREE.MeshStandardMaterial({ color: '#f6faff', roughness: 0.8 })
  );
  snowRoof.position.y = 0.82 + wallH;
  snowRoof.receiveShadow = true;
  group.add(snowRoof);

  // Side plow garage annex
  const garage = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 2.6, 4.4),
    new THREE.MeshStandardMaterial({ color: '#7c5334', roughness: 0.86 })
  );
  garage.position.set(w / 2 + 1.6, 1.35, 0.4);
  garage.castShadow = true;
  garage.receiveShadow = true;
  group.add(garage);

  const garageRoof = new THREE.Mesh(
    new THREE.BoxGeometry(3.7, 0.35, 4.7),
    new THREE.MeshStandardMaterial({ color: '#f6faff', roughness: 0.8 })
  );
  garageRoof.position.set(w / 2 + 1.6, 2.75, 0.4);
  garageRoof.rotation.z = -0.14;
  group.add(garageRoof);

  // Warm glowing windows & porch lantern
  const winMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });
  const winGeo = new THREE.BoxGeometry(0.85, 0.85, 0.14);
  const sideWinGeo = new THREE.BoxGeometry(0.14, 0.85, 0.85);
  for (const zo of [-2.2, 0, 2.2]) {
    const wl = new THREE.Mesh(sideWinGeo, winMat);
    wl.position.set(-w / 2 - 0.02, 1.95, zo);
    group.add(wl);
  }
  const fw1 = new THREE.Mesh(winGeo, winMat);
  fw1.position.set(-1.5, 1.95, d / 2 + 0.03);
  const fw2 = new THREE.Mesh(winGeo, winMat);
  fw2.position.set(1.5, 1.95, d / 2 + 0.03);
  const attic = new THREE.Mesh(winGeo, winMat);
  attic.position.set(0, 0.9 + wallH + roofH * 0.38, d / 2 + 0.03);
  group.add(fw1, fw2, attic);

  // Heavy oak front door
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 1.65, 0.16),
    new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.82 })
  );
  door.position.set(0, 1.45, d / 2 + 0.03);
  group.add(door);

  // Warm porch point light
  const porchLight = new THREE.PointLight('#fbbf24', 7.5, 18, 1.7);
  porchLight.position.set(0, 2.9, d / 2 + 1.1);
  group.add(porchLight);

  // Brick chimney
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 1.65, 0.65),
    new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.88 })
  );
  const chimX = -w * 0.22;
  const chimY = 0.72 + wallH + roofH * 0.78;
  const chimZ = -d * 0.16;
  chimney.position.set(chimX, chimY, chimZ);
  chimney.castShadow = true;
  group.add(chimney);

  // Prominent roadside wooden signboard: "LEŚNY DOM"
  const postMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.85 });
  const signPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.8, 8), postMat);
  signPostL.position.set(-1.6, 1.4, d / 2 + 2.1);
  const signPostR = signPostL.clone();
  signPostR.position.x = 1.6;
  group.add(signPostL, signPostR);

  const sCanvas = document.createElement('canvas');
  sCanvas.width = 512;
  sCanvas.height = 160;
  const sCtx = sCanvas.getContext('2d')!;
  sCtx.fillStyle = '#3b2313';
  sCtx.fillRect(0, 0, 512, 160);
  sCtx.strokeStyle = '#fbbf24';
  sCtx.lineWidth = 10;
  sCtx.strokeRect(8, 8, 496, 144);
  sCtx.fillStyle = '#fef3c7';
  sCtx.font = 'bold 58px "Chakra Petch", system-ui, sans-serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('LEŚNY DOM', 256, 68);
  sCtx.fillStyle = '#fbbf24';
  sCtx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  sCtx.fillText('BAZA PŁUGU MILI', 256, 120);

  const signTex = new THREE.CanvasTexture(sCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = maxAniso;

  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: '#f59e0b',
    emissiveMap: signTex,
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });
  const signBack = new THREE.MeshStandardMaterial({ color: '#3b2313', roughness: 0.8 });
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 1.15, 0.14),
    [signBack, signBack, signBack, signBack, signMat, signMat]
  );
  signBoard.position.set(0, 2.35, d / 2 + 2.1);
  signBoard.castShadow = true;
  group.add(signBoard);

  return {
    group,
    chimneyTopLocal: new THREE.Vector3(chimX, chimY + 0.9, chimZ),
    winMat,
  };
}

/**
 * Build composite 12-part heavy yellow-orange snowplow with wide angled blade,
 * spinning salt spreader, roof flashing amber beacon, and number plate.
 */
export function createSnowplowMesh(plowId: number, maxAniso: number): SnowplowVisuals {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: '#f59e0b',
    roughness: 0.35,
    metalness: 0.18,
    clearcoat: 0.6,
  });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: '#ea580c',
    roughness: 0.42,
    metalness: 0.2,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.78,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.92, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.3, metalness: 0.8 });

  // 1. Heavy steel chassis frame (bottom-center grounded via wheel radius 0.56)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.45, 5.2), chassisMat);
  chassis.position.set(0, 0.72, -0.2);
  chassis.castShadow = true;
  group.add(chassis);

  // 2. Cab (front +Z is forward!)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.75, 1.95), bodyMat);
  cab.position.set(0, 1.72, 1.15);
  cab.castShadow = true;
  group.add(cab);

  // 3. Engine nose / hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.0, 0.95), orangeMat);
  hood.position.set(0, 1.35, 2.35);
  hood.castShadow = true;
  group.add(hood);

  // 4. Windshield + side windows
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.72, 0.1), glassMat);
  windshield.position.set(0, 2.02, 2.13);
  windshield.rotation.x = -0.18;
  group.add(windshield);

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.62, 1.25), glassMat);
  sideWin.position.set(0, 2.04, 1.12);
  group.add(sideWin);

  // 5. Rear salt/sand hopper (piaskarka)
  const hopper = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.15, 2.75), orangeMat);
  hopper.position.set(0, 1.5, -1.35);
  hopper.castShadow = true;
  group.add(hopper);

  // 6. Spinning rear salt spreader chute + disc
  const chute = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.65, 8), chassisMat);
  chute.position.set(0, 0.75, -2.75);
  group.add(chute);

  const spreaderDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 10), rimMat);
  spreaderDisc.position.set(0, 0.45, -2.8);
  group.add(spreaderDisc);

  // 7. 4 Heavy Winter Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.42, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.45, 10);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelPos = [
    [-1.08, 0.56, 1.55],
    [1.08, 0.56, 1.55],
    [-1.08, 0.56, -1.55],
    [1.08, 0.56, -1.55],
  ];
  for (const [wx, wy, wz] of wheelPos) {
    const wMesh = new THREE.Mesh(wheelGeo, tireMat);
    wMesh.position.set(wx, wy, wz);
    wMesh.castShadow = true;
    const rMesh = new THREE.Mesh(rimGeo, rimMat);
    wMesh.add(rMesh);
    group.add(wMesh);
    wheels.push(wMesh);
  }

  // 8. Hydraulic A-frame & Wide Angled Snowplow Blade (Lemiesz)
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 1.1), chassisMat);
  arm.position.set(0, 0.72, 2.9);
  group.add(arm);

  // Blade texture with yellow/black hazard chevrons
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 64;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#facc15';
  bCtx.fillRect(0, 0, 256, 64);
  bCtx.fillStyle = '#0f172a';
  for (let x = -32; x < 280; x += 32) {
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x + 16, 0);
    bCtx.lineTo(x + 4, 64);
    bCtx.lineTo(x - 12, 64);
    bCtx.closePath();
    bCtx.fill();
  }
  bCtx.fillStyle = '#facc15';
  bCtx.fillRect(0, 18, 256, 46);
  const bladeTex = new THREE.CanvasTexture(bCanvas);
  bladeTex.colorSpace = THREE.SRGBColorSpace;
  bladeTex.anisotropy = maxAniso;

  const bladeGroup = new THREE.Group();
  bladeGroup.position.set(0, 0.68, 3.55);
  bladeGroup.rotation.y = -0.22; // Angled to push snow sideways to the right shoulder!

  const bladePlate = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 1.08, 0.24),
    new THREE.MeshStandardMaterial({ map: bladeTex, roughness: 0.45, metalness: 0.35 })
  );
  bladePlate.castShadow = true;
  bladeGroup.add(bladePlate);

  const bladeLip = new THREE.Mesh(new THREE.BoxGeometry(4.54, 0.16, 0.32), chassisMat);
  bladeLip.position.y = -0.52;
  bladeGroup.add(bladeLip);
  group.add(bladeGroup);

  // 9. Bright Headlights + Ground Beam & Reverse lights
  const headMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fef08a',
    emissiveIntensity: 2.8,
  });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), headMat);
  hlL.position.set(-0.72, 1.15, 2.83);
  const hlR = hlL.clone();
  hlR.position.x = 0.72;
  group.add(hlL, hlR);

  const headlightBeam = new THREE.PointLight('#fef3c7', 5.5, 22, 1.5);
  headlightBeam.position.set(0, 1.5, 5.2);
  group.add(headlightBeam);

  const revMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.5,
  });
  const reverseLights = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 0.08), revMat);
  reverseLights.position.set(0, 0.82, -2.8);
  group.add(reverseLights);

  // 10. Roof flashing amber beacon ("migający kogut")
  const beaconBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.32), chassisMat);
  beaconBase.position.set(0, 2.64, 1.2);
  group.add(beaconBase);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: '#f59e0b',
    emissiveIntensity: 3.0,
    roughness: 0.2,
  });
  const beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.24, 12), beaconMat);
  beaconMesh.position.set(0, 2.78, 1.2);
  group.add(beaconMesh);

  const beaconLight = new THREE.PointLight('#f59e0b', 5.5, 16, 1.8);
  beaconLight.position.set(0, 3.1, 1.2);
  group.add(beaconLight);

  // 11. Roof Number Plate (#1, #2, #3)
  const numCanvas = document.createElement('canvas');
  numCanvas.width = 128;
  numCanvas.height = 128;
  const nCtx = numCanvas.getContext('2d')!;
  nCtx.fillStyle = '#0f172a';
  nCtx.fillRect(0, 0, 128, 128);
  nCtx.strokeStyle = '#fbbf24';
  nCtx.lineWidth = 8;
  nCtx.strokeRect(6, 6, 116, 116);
  nCtx.fillStyle = '#fbbf24';
  nCtx.font = 'bold 76px sans-serif';
  nCtx.textAlign = 'center';
  nCtx.textBaseline = 'middle';
  nCtx.fillText(`${plowId}`, 64, 68);
  const numTex = new THREE.CanvasTexture(numCanvas);
  numTex.colorSpace = THREE.SRGBColorSpace;
  const numBadge = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({ map: numTex })
  );
  numBadge.rotation.x = -Math.PI / 2;
  numBadge.position.set(0, 2.1, -1.35);
  group.add(numBadge);

  return {
    group,
    beaconLight,
    beaconMesh,
    spreaderDisc,
    wheels,
    reverseLights,
  };
}

/**
 * Wooden/stone causeway bridge railings ("mostek / grobla") closing the northern loop above the pond.
 */
export function createNorthBridgeRailings(): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.85 });
  const snowMat = new THREE.MeshStandardMaterial({ color: '#f4f9ff', roughness: 0.8 });

  const spanX = 9.4;
  const halfRoad = 3.55;

  for (const side of [-1, 1] as const) {
    const zOff = side * halfRoad;

    // Low stone causeway parapet curb
    const curb = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.42, 0.36), stoneMat);
    curb.position.set(0, 0.21, zOff);
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);

    // Timber posts along the bridge
    for (let px = -4.2; px <= 4.21; px += 2.1) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.95, 0.24), woodMat);
      post.position.set(px, 0.65, zOff);
      post.castShadow = true;
      group.add(post);
    }

    // Top timber handrail + thin snow cap
    const rail = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.14, 0.18), woodMat);
    rail.position.set(0, 1.08, zOff);
    rail.castShadow = true;
    group.add(rail);

    const snowCap = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.08, 0.22), snowMat);
    snowCap.position.set(0, 1.18, zOff);
    group.add(snowCap);
  }

  return group;
}

export interface DogVisuals {
  group: THREE.Group;
  legs: THREE.Mesh[];
  tail: THREE.Mesh;
}

/**
 * White Podhalan Shepherd Dog ("Owczarek podhalański") — fluffy white coat, red collar, wagging tail
 */
export function createPodhalanDogMesh(): DogVisuals {
  const group = new THREE.Group();
  const whiteCoat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.85 });
  const creamCoat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.88 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 });
  const collarMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55 });

  // Torso & fluffy chest ruff
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 1.08), whiteCoat);
  body.position.set(0, 0.62, 0);
  body.castShadow = true;
  group.add(body);

  const ruff = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), creamCoat);
  ruff.position.set(0, 0.72, 0.44);
  group.add(ruff);

  // Red collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.1, 10), collarMat);
  collar.rotation.x = Math.PI * 0.35;
  collar.position.set(0, 0.84, 0.52);
  group.add(collar);

  // Head + snout + nose + floppy ears + eyes
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.42), whiteCoat);
  head.position.set(0, 0.96, 0.68);
  head.castShadow = true;
  group.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.26), creamCoat);
  snout.position.set(0, 0.9, 0.96);
  group.add(snout);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.08), darkMat);
  nose.position.set(0, 0.94, 1.09);
  group.add(nose);

  const eyeGeo = new THREE.BoxGeometry(0.06, 0.06, 0.05);
  const eyeL = new THREE.Mesh(eyeGeo, darkMat);
  eyeL.position.set(-0.11, 1.02, 0.89);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.11;
  group.add(eyeL, eyeR);

  const earGeo = new THREE.BoxGeometry(0.1, 0.22, 0.14);
  const earL = new THREE.Mesh(earGeo, creamCoat);
  earL.position.set(-0.21, 0.95, 0.64);
  earL.rotation.z = 0.22;
  const earR = earL.clone();
  earR.position.x = 0.21;
  earR.rotation.z = -0.22;
  group.add(earL, earR);

  // Wagging tail
  const tailGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.52, 8);
  tailGeo.translate(0, 0.22, -0.08);
  const tail = new THREE.Mesh(tailGeo, whiteCoat);
  tail.position.set(0, 0.78, -0.5);
  tail.rotation.x = -0.65;
  group.add(tail);

  // 4 animated legs
  const legGeo = new THREE.BoxGeometry(0.14, 0.46, 0.15);
  legGeo.translate(0, -0.23, 0);
  const legs: THREE.Mesh[] = [];
  for (const [lx, lz] of [
    [-0.17, 0.36],
    [0.17, 0.36],
    [-0.17, -0.38],
    [0.17, -0.38],
  ]) {
    const leg = new THREE.Mesh(legGeo, whiteCoat);
    leg.position.set(lx, 0.46, lz);
    leg.castShadow = true;
    group.add(leg);
    legs.push(leg);
  }

  return { group, legs, tail };
}

export interface TouristVisuals {
  group: THREE.Group;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
}

/**
 * Colorful winter tourist with backpack, knit beanie, and waving arm
 */
export function createTouristMesh(jacketColor: string): TouristVisuals {
  const group = new THREE.Group();
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#f5cba7', roughness: 0.75 });
  const packMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.82 });
  const beanieMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.8 });

  const legGeo = new THREE.BoxGeometry(0.18, 0.68, 0.2);
  legGeo.translate(0, -0.34, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.13, 0.68, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.13, 0.68, 0);
  rightLeg.castShadow = true;
  group.add(leftLeg, rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.66, 0.32), jacketMat);
  torso.position.set(0, 1.02, 0);
  torso.castShadow = true;
  group.add(torso);

  // Backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.22), packMat);
  pack.position.set(0, 1.04, -0.25);
  pack.castShadow = true;
  group.add(pack);

  // Left & waving right arm
  const armGeo = new THREE.BoxGeometry(0.14, 0.56, 0.14);
  armGeo.translate(0, -0.24, 0);
  const leftArm = new THREE.Mesh(armGeo, jacketMat);
  leftArm.position.set(-0.32, 1.28, 0);
  group.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, jacketMat);
  rightArm.position.set(0.32, 1.28, 0);
  group.add(rightArm);

  // Head + knit hat
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), skinMat);
  head.position.set(0, 1.54, 0.02);
  group.add(head);

  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), beanieMat);
  hat.position.set(0, 1.57, 0.02);
  group.add(hat);

  return { group, rightArm, leftLeg, rightLeg };
}

export interface RamVisuals {
  group: THREE.Group;
  legs: THREE.Mesh[];
}

/**
 * White woolly mountain ram ("Biały baran") with curved horns
 */
export function createMountainRamMesh(): RamVisuals {
  const group = new THREE.Group();
  const woolMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.92 });
  const faceMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });
  const hornMat = new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.65 });

  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.54, 1), woolMat);
  body.scale.set(0.92, 0.86, 1.32);
  body.position.set(0, 0.72, 0);
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.42), faceMat);
  head.position.set(0, 0.94, 0.62);
  group.add(head);

  const hornGeo = new THREE.TorusGeometry(0.16, 0.048, 6, 12, Math.PI * 1.45);
  const hornL = new THREE.Mesh(hornGeo, hornMat);
  hornL.rotation.y = Math.PI / 2;
  hornL.position.set(-0.18, 1.04, 0.56);
  const hornR = hornL.clone();
  hornR.position.x = 0.18;
  group.add(hornL, hornR);

  const legGeo = new THREE.BoxGeometry(0.12, 0.48, 0.12);
  legGeo.translate(0, -0.24, 0);
  const legs: THREE.Mesh[] = [];
  for (const [lx, lz] of [
    [-0.2, 0.34],
    [0.2, 0.34],
    [-0.2, -0.34],
    [0.2, -0.34],
  ]) {
    const leg = new THREE.Mesh(legGeo, faceMat);
    leg.position.set(lx, 0.48, lz);
    leg.castShadow = true;
    group.add(leg);
    legs.push(leg);
  }

  return { group, legs };
}

export interface MooseVisuals {
  group: THREE.Group;
  legs: THREE.Mesh[];
}

/**
 * Large Karkonosze moose ("Duży łoś z porożem")
 */
export function createMooseMesh(): MooseVisuals {
  const group = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: '#452c1e', roughness: 0.9 });
  const darkFur = new THREE.MeshStandardMaterial({ color: '#2b1b12', roughness: 0.92 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: '#d6c29f', roughness: 0.72 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 2.25), furMat);
  body.position.set(0, 1.72, 0);
  body.castShadow = true;
  group.add(body);

  // Characteristic shoulder hump
  const hump = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.95), furMat);
  hump.position.set(0, 2.22, 0.45);
  group.add(hump);

  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.72, 0.72), furMat);
  neck.position.set(0, 2.15, 1.15);
  neck.rotation.x = 0.35;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.95), darkFur);
  head.position.set(0, 2.38, 1.65);
  head.castShadow = true;
  group.add(head);

  // Dewlap bell
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 6), darkFur);
  bell.rotation.x = Math.PI;
  bell.position.set(0, 1.98, 1.48);
  group.add(bell);

  // Broad palmate antlers
  for (const side of [-1, 1] as const) {
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.14), antlerMat);
    stem.position.set(side * 0.45, 2.74, 1.38);
    stem.rotation.z = side * 0.32;
    group.add(stem);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.65), antlerMat);
    palm.position.set(side * 0.85, 2.92, 1.36);
    palm.rotation.z = side * 0.48;
    palm.castShadow = true;
    group.add(palm);

    for (let t = -1; t <= 1; t++) {
      const tine = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 5), antlerMat);
      tine.position.set(side * (0.95 + Math.abs(t) * 0.1), 3.12, 1.36 + t * 0.22);
      group.add(tine);
    }
  }

  const legGeo = new THREE.BoxGeometry(0.22, 1.25, 0.24);
  legGeo.translate(0, -0.625, 0);
  const legs: THREE.Mesh[] = [];
  for (const [lx, lz] of [
    [-0.36, 0.78],
    [0.36, 0.78],
    [-0.36, -0.78],
    [0.36, -0.78],
  ]) {
    const leg = new THREE.Mesh(legGeo, darkFur);
    leg.position.set(lx, 1.25, lz);
    leg.castShadow = true;
    group.add(leg);
    legs.push(leg);
  }

  return { group, legs };
}

export interface RangerSuvVisuals {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  beaconMesh: THREE.Mesh;
  beaconLight: THREE.PointLight;
}

/**
 * Green Forestry Guard 4x4 ("Straż Leśna") with roof rack and flashing beacon
 */
export function createRangerSuvMesh(maxAniso: number): RangerSuvVisuals {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const forestGreen = new THREE.MeshPhysicalMaterial({
    color: '#166534',
    roughness: 0.38,
    metalness: 0.18,
    clearcoat: 0.55,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#1e293b', roughness: 0.1, clearcoat: 1.0 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.75 });

  // Lower body + upper cabin (+Z is forward)
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.82, 4.35), forestGreen);
  lower.position.set(0, 0.85, 0);
  lower.castShadow = true;
  group.add(lower);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.76, 2.55), forestGreen);
  cabin.position.set(0, 1.62, -0.35);
  cabin.castShadow = true;
  group.add(cabin);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.54, 2.2), glassMat);
  glass.position.set(0, 1.64, -0.32);
  group.add(glass);

  // Side white "STRAŻ LEŚNA" door stripe
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 256;
  sCanvas.height = 64;
  const sCtx = sCanvas.getContext('2d')!;
  sCtx.fillStyle = '#fef3c7';
  sCtx.fillRect(0, 0, 256, 64);
  sCtx.fillStyle = '#14532d';
  sCtx.font = 'bold 28px sans-serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('STRAŻ LEŚNA', 128, 34);
  const badgeTex = new THREE.CanvasTexture(sCanvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  badgeTex.anisotropy = maxAniso;
  const badgeMat = new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.45 });
  const sideBadgeL = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.36), badgeMat);
  sideBadgeL.position.set(-1.0, 0.92, 0.1);
  sideBadgeL.rotation.y = -Math.PI / 2;
  const sideBadgeR = sideBadgeL.clone();
  sideBadgeR.position.x = 1.0;
  sideBadgeR.rotation.y = Math.PI / 2;
  group.add(sideBadgeL, sideBadgeR);

  // Roof rack + flashing amber/green beacon
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.08, 2.1), trimMat);
  rack.position.set(0, 2.04, -0.35);
  group.add(rack);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: '#f59e0b',
    emissiveIntensity: 3.0,
    roughness: 0.2,
  });
  const beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 10), beaconMat);
  beaconMesh.position.set(0, 2.18, 0.25);
  group.add(beaconMesh);

  const beaconLight = new THREE.PointLight('#fbbf24', 4.5, 14, 1.8);
  beaconLight.position.set(0, 2.45, 0.25);
  group.add(beaconLight);

  // Headlights
  const hlMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fef08a', emissiveIntensity: 2.5 });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), hlMat);
  hlL.position.set(-0.66, 0.92, 2.18);
  const hlR = hlL.clone();
  hlR.position.x = 0.66;
  group.add(hlL, hlR);

  // 4 rugged off-road wheels
  const wGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.32, 12);
  wGeo.rotateZ(Math.PI / 2);
  const rGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.35, 8);
  rGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-0.98, 1.38],
    [0.98, 1.38],
    [-0.98, -1.38],
    [0.98, -1.38],
  ]) {
    const w = new THREE.Mesh(wGeo, tireMat);
    w.position.set(wx, 0.44, wz);
    w.castShadow = true;
    w.add(new THREE.Mesh(rGeo, rimMat));
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels, beaconMesh, beaconLight };
}

export interface DroneVisuals {
  group: THREE.Group;
  rotors: THREE.Mesh[];
  ledMesh: THREE.Mesh;
}

/**
 * Compact Quadcopter Scout Drone ("Dron zwiadowczy")
 */
export function createScoutDroneMesh(): DroneVisuals {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.6 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', transparent: true, opacity: 0.65, roughness: 0.2 });

  const hub = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.62), bodyMat);
  hub.castShadow = true;
  group.add(hub);

  const cam = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bodyMat);
  cam.position.set(0, -0.1, 0.22);
  group.add(cam);

  const ledMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveIntensity: 3.0,
  });
  const ledMesh = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), ledMat);
  ledMesh.position.set(0, 0.11, -0.18);
  group.add(ledMesh);

  const rotors: THREE.Mesh[] = [];
  const rotorGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.02, 10);
  const armGeo = new THREE.BoxGeometry(0.06, 0.05, 0.72);
  for (const [ax, az, rot] of [
    [-0.42, 0.42, -0.78],
    [0.42, 0.42, 0.78],
    [-0.42, -0.42, 0.78],
    [0.42, -0.42, -0.78],
  ]) {
    const arm = new THREE.Mesh(armGeo, bodyMat);
    arm.position.set(ax * 0.55, 0.02, az * 0.55);
    arm.rotation.y = rot;
    group.add(arm);

    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.set(ax, 0.09, az);
    group.add(rotor);
    rotors.push(rotor);
  }

  return { group, rotors, ledMesh };
}

export interface AlienVisuals {
  group: THREE.Group;
  flashLight: THREE.PointLight;
  flashSphere: THREE.Mesh;
}

/**
 * Hidden Easter Egg: Little Green Alien with Retro Camera & Flash ("Ufoludek z aparatem")
 */
export function createAlienPhotographerMesh(): AlienVisuals {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.45 });
  const suitMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.65 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#020617', roughness: 0.1, metalness: 0.4 });
  const camMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.5 });

  // Silver retro spacesuit torso & legs
  const legGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.48, 8);
  const legL = new THREE.Mesh(legGeo, suitMat);
  legL.position.set(-0.12, 0.24, 0);
  const legR = legL.clone();
  legR.position.x = 0.12;
  group.add(legL, legR);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.56, 10), suitMat);
  torso.position.set(0, 0.74, 0);
  torso.castShadow = true;
  group.add(torso);

  // Oversized lime-green oval head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), skinMat);
  head.scale.set(1.0, 1.18, 0.92);
  head.position.set(0, 1.28, 0.02);
  head.castShadow = true;
  group.add(head);

  // Big almond eyes
  const eyeGeo = new THREE.SphereGeometry(0.095, 8, 8);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.scale.set(0.75, 1.25, 0.6);
  eyeL.position.set(-0.11, 1.29, 0.25);
  eyeL.rotation.z = -0.25;
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.11;
  eyeR.rotation.z = 0.25;
  group.add(eyeL, eyeR);

  // Two cute glowing antennae
  for (const side of [-1, 1] as const) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6), skinMat);
    stalk.position.set(side * 0.14, 1.64, 0);
    stalk.rotation.z = -side * 0.3;
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 6, 6),
      new THREE.MeshStandardMaterial({ color: '#bef264', emissive: '#84cc16', emissiveIntensity: 2.0 })
    );
    tip.position.set(side * 0.2, 1.76, 0);
    group.add(stalk, tip);
  }

  // Arms holding camera forward
  const armGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.42, 6);
  const armL = new THREE.Mesh(armGeo, skinMat);
  armL.rotation.x = Math.PI / 2;
  armL.position.set(-0.2, 0.88, 0.24);
  const armR = armL.clone();
  armR.position.x = 0.2;
  group.add(armL, armR);

  // Retro camera + flash bulb
  const cameraBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.14), camMat);
  cameraBody.position.set(0, 0.9, 0.44);
  group.add(cameraBody);

  const flashSphereMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.0 });
  const flashSphere = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), flashSphereMat);
  flashSphere.position.set(0.11, 1.04, 0.52);
  group.add(flashSphere);

  const flashLight = new THREE.PointLight('#ffffff', 0, 26, 1.4);
  flashLight.position.set(0, 1.15, 0.7);
  group.add(flashLight);

  return { group, flashLight, flashSphere };
}

export interface PksBusVisuals {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  headlights: THREE.Mesh[];
}

/**
 * Classic Polish white-and-blue PKS mountain bus ("Autobus PKS")
 */
export function createPksBusMesh(maxAniso: number): PksBusVisuals {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const headlights: THREE.Mesh[] = [];

  const whiteBodyMat = new THREE.MeshPhysicalMaterial({
    color: '#f8fafc',
    roughness: 0.35,
    metalness: 0.12,
    clearcoat: 0.55,
  });
  const pksBlueMat = new THREE.MeshPhysicalMaterial({
    color: '#1d4ed8',
    roughness: 0.38,
    metalness: 0.16,
    clearcoat: 0.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.75 });

  // Lower PKS blue chassis skirt (+Z is forward!)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.12, 8.2), pksBlueMat);
  lowerBody.position.set(0, 1.06, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  group.add(lowerBody);

  // Upper white coach cabin
  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.38, 8.1), whiteBodyMat);
  upperBody.position.set(0, 2.3, 0);
  upperBody.castShadow = true;
  group.add(upperBody);

  // Iconic blue mid-belt stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.18, 8.18), pksBlueMat);
  stripe.position.set(0, 1.66, 0);
  group.add(stripe);

  // Panoramic side windows & front/rear glass
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.78, 7.1), glassMat);
  sideGlass.position.set(0, 2.34, 0.05);
  group.add(sideGlass);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.92, 0.1), glassMat);
  windshield.position.set(0, 2.24, 4.06);
  group.add(windshield);

  // Front "PKS" destination board
  const destCanvas = document.createElement('canvas');
  destCanvas.width = 256;
  destCanvas.height = 64;
  const dCtx = destCanvas.getContext('2d')!;
  dCtx.fillStyle = '#0f172a';
  dCtx.fillRect(0, 0, 256, 64);
  dCtx.fillStyle = '#facc15';
  dCtx.font = 'bold 30px sans-serif';
  dCtx.textAlign = 'center';
  dCtx.textBaseline = 'middle';
  dCtx.fillText('PKS  JELENIA GÓRA', 128, 34);
  const destTex = new THREE.CanvasTexture(destCanvas);
  destTex.colorSpace = THREE.SRGBColorSpace;
  destTex.anisotropy = maxAniso;
  const destBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 0.34),
    new THREE.MeshBasicMaterial({ map: destTex })
  );
  destBoard.position.set(0, 2.86, 4.07);
  group.add(destBoard);

  // Side PKS emblem
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 256;
  sideCanvas.height = 64;
  const sCtx = sideCanvas.getContext('2d')!;
  sCtx.fillStyle = '#1d4ed8';
  sCtx.fillRect(0, 0, 256, 64);
  sCtx.fillStyle = '#ffffff';
  sCtx.font = 'bold 34px sans-serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('PKS', 128, 34);
  const sideTex = new THREE.CanvasTexture(sideCanvas);
  sideTex.colorSpace = THREE.SRGBColorSpace;
  sideTex.anisotropy = maxAniso;
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.4 });
  const badgeL = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.38), sideMat);
  badgeL.position.set(-1.22, 1.15, 0);
  badgeL.rotation.y = -Math.PI / 2;
  const badgeR = badgeL.clone();
  badgeR.position.x = 1.22;
  badgeR.rotation.y = Math.PI / 2;
  group.add(badgeL, badgeR);

  // Roof vents & front/rear bumpers
  for (const rz of [-1.8, 1.5]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.85), whiteBodyMat);
    vent.position.set(0, 3.04, rz);
    group.add(vent);
  }
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.28, 0.2), trimMat);
  frontBumper.position.set(0, 0.62, 4.12);
  const rearBumper = frontBumper.clone();
  rearBumper.position.z = -4.12;
  group.add(frontBumper, rearBumper);

  // Headlights (flash when blocked!)
  const hlMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fef08a',
    emissiveIntensity: 2.2,
  });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), hlMat);
  hlL.position.set(-0.82, 0.96, 4.12);
  const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), hlMat.clone());
  hlR.position.set(0.82, 0.96, 4.12);
  group.add(hlL, hlR);
  headlights.push(hlL, hlR);

  // 4 Coach Wheels
  const wGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.36, 14);
  wGeo.rotateZ(Math.PI / 2);
  const rGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.38, 10);
  rGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.16, 2.5],
    [1.16, 2.5],
    [-1.16, -2.4],
    [1.16, -2.4],
  ]) {
    const w = new THREE.Mesh(wGeo, tireMat);
    w.position.set(wx, 0.52, wz);
    w.castShadow = true;
    w.add(new THREE.Mesh(rGeo, rimMat));
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels, headlights };
}

export interface ChristmasTreeVisuals {
  group: THREE.Group;
  lightMats: THREE.MeshStandardMaterial[];
  starMesh: THREE.Mesh;
  warmLight: THREE.PointLight;
}

/**
 * Festive illuminated Christmas spruce standing beside Mila's "LEŚNY DOM" base:
 * twinkling multi-colored bulbs, shiny baubles, glowing golden star, and warm snow light.
 */
export function createChristmasTreeMesh(): ChristmasTreeVisuals {
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.38, 1.5, 8),
    new THREE.MeshStandardMaterial({ color: '#4a2f1d', roughness: 0.92 })
  );
  trunk.position.y = 0.75;
  trunk.castShadow = true;
  group.add(trunk);

  const pineMat = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.8 });
  const snowTipMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.78 });

  const tiers = [
    { y: 2.1, r: 2.35, h: 2.4 },
    { y: 3.45, r: 1.85, h: 2.15 },
    { y: 4.65, r: 1.35, h: 1.85 },
    { y: 5.7, r: 0.85, h: 1.45 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 9), pineMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    group.add(cone);

    const snowRim = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.56, t.h * 0.45, 9), snowTipMat);
    snowRim.position.y = t.y + t.h * 0.3;
    group.add(snowRim);
  }

  // Colorful baubles (bombki)
  const baubleColors = ['#ef4444', '#facc15', '#38bdf8', '#ec4899', '#f97316'];
  const baubleMats = baubleColors.map(
    (col) =>
      new THREE.MeshPhysicalMaterial({
        color: col,
        roughness: 0.18,
        metalness: 0.65,
        clearcoat: 1.0,
        emissive: col,
        emissiveIntensity: 0.28,
      })
  );
  const baubleGeo = new THREE.SphereGeometry(0.16, 10, 8);
  for (let i = 0; i < 20; i++) {
    const frac = (i % 16) / 16;
    const height = 1.65 + frac * 3.85;
    const radius = 2.05 * (1 - frac * 0.68);
    const angle = i * 2.399; // golden angle spiral
    const b = new THREE.Mesh(baubleGeo, baubleMats[i % baubleMats.length]);
    b.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    group.add(b);
  }

  // Twinkling fairy lights (4 alternating color strands)
  const strandColors = ['#fef08a', '#fb7185', '#38bdf8', '#4ade80'];
  const lightMats = strandColors.map(
    (col) =>
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 2.4,
        roughness: 0.2,
      })
  );
  const bulbGeo = new THREE.SphereGeometry(0.095, 8, 6);
  for (let i = 0; i < 32; i++) {
    const frac = i / 32;
    const height = 1.45 + frac * 4.55;
    const radius = 2.15 * (1 - frac * 0.78);
    const angle = i * 1.45;
    const bulb = new THREE.Mesh(bulbGeo, lightMats[i % lightMats.length]);
    bulb.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    group.add(bulb);
  }

  // Glowing golden 3D star on apex
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 0.52 : 0.22;
    const ang = (i * Math.PI) / 5 - Math.PI / 2;
    const sx = Math.cos(ang) * rad;
    const sy = Math.sin(ang) * rad;
    if (i === 0) starShape.moveTo(sx, sy);
    else starShape.lineTo(sx, sy);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
  });
  starGeo.center();
  const starMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 3.4,
    roughness: 0.2,
  });
  const starMesh = new THREE.Mesh(starGeo, starMat);
  starMesh.position.y = 6.72;
  group.add(starMesh);

  // Warm festive glow onto surrounding snow & Leśny Dom yard
  const warmLight = new THREE.PointLight('#ffcf70', 12.0, 26, 1.5);
  warmLight.position.set(0, 3.8, 0);
  group.add(warmLight);

  return { group, lightMats, starMesh, warmLight };
}

export interface SnowmanVisuals {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  leftTwig: THREE.Mesh;
  rightTwig: THREE.Mesh;
  scarfMat: THREE.MeshStandardMaterial;
}

/**
 * Cheerful clickable Snowman ("Bałwan przy Leśnym Domu") with carrot nose, top hat, twigs, and color-cycling scarf
 */
export function createSnowmanMesh(): SnowmanVisuals {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const snowMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.85 });
  const coalMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.65 });
  const carrotMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.6 });
  const twigMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.9 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.72 });

  const bot = new THREE.Mesh(new THREE.SphereGeometry(0.82, 14, 12), snowMat);
  bot.position.y = 0.74;
  bot.castShadow = true;
  bot.receiveShadow = true;

  const mid = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 12), snowMat);
  mid.position.y = 1.72;
  mid.castShadow = true;
  mid.receiveShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 12), snowMat);
  head.position.y = 2.52;
  head.castShadow = true;
  bodyGroup.add(bot, mid, head);

  // Scarf wrap + hanging tail
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.11, 8, 16), scarfMat);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.y = 2.18;
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.08), scarfMat);
  scarfTail.position.set(0.24, 1.94, 0.42);
  scarfTail.rotation.z = -0.22;
  bodyGroup.add(scarfRing, scarfTail);

  // Carrot nose, coal eyes & buttons
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.42, 8), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 2.52, 0.56);
  bodyGroup.add(nose);

  const eyeGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, coalMat);
  eyeL.position.set(-0.14, 2.64, 0.4);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.14;
  bodyGroup.add(eyeL, eyeR);

  for (const by of [1.5, 1.74, 1.96]) {
    const btn = new THREE.Mesh(eyeGeo, coalMat);
    btn.position.set(0, by, 0.59);
    bodyGroup.add(btn);
  }

  // Jaunty top hat with red ribbon
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.08, 12), coalMat);
  brim.position.y = 2.92;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.52, 12), coalMat);
  crown.position.y = 3.18;
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.1, 12), scarfMat);
  ribbon.position.y = 2.99;
  bodyGroup.add(brim, crown, ribbon);

  // Twig arms pivoted at shoulders
  const twigGeo = new THREE.CylinderGeometry(0.04, 0.06, 0.95, 6);
  twigGeo.translate(0, 0.45, 0);
  const leftTwig = new THREE.Mesh(twigGeo, twigMat);
  leftTwig.position.set(-0.52, 1.85, 0);
  leftTwig.rotation.z = 0.95;

  const rightTwig = new THREE.Mesh(twigGeo, twigMat);
  rightTwig.position.set(0.52, 1.85, 0);
  rightTwig.rotation.z = -0.95;
  bodyGroup.add(leftTwig, rightTwig);

  return { group, bodyGroup, leftTwig, rightTwig, scarfMat };
}

export interface BearVisuals {
  group: THREE.Group;
  upperPivot: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  hindLegs: THREE.Mesh[];
}

/**
 * Large Karkonosze brown bear ("Niedźwiedź brunatny") capable of rearing up onto its hind legs!
 */
export function createBrownBearMesh(): BearVisuals {
  const group = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.92 });
  const muzzleMat = new THREE.MeshStandardMaterial({ color: '#9a6b48', roughness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1a110b', roughness: 0.45 });

  // Lower hip & hind legs (stationary anchor during rear-up)
  const legGeo = new THREE.BoxGeometry(0.36, 0.82, 0.42);
  legGeo.translate(0, -0.41, 0);
  const hindLegs: THREE.Mesh[] = [];
  for (const lx of [-0.42, 0.42]) {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(lx, 0.82, -0.58);
    leg.castShadow = true;
    group.add(leg);
    hindLegs.push(leg);
  }

  // Pivot around hips so the bear cleanly stands tall on hind legs when rearing!
  const upperPivot = new THREE.Group();
  upperPivot.position.set(0, 0.95, -0.52);
  group.add(upperPivot);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.05, 1.85), furMat);
  torso.position.set(0, 0.25, 0.62);
  torso.castShadow = true;
  upperPivot.add(torso);

  // Characteristic grizzly shoulder hump & stubby tail
  const hump = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 0.78), furMat);
  hump.position.set(0, 0.82, 1.02);
  upperPivot.add(hump);

  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), furMat);
  tail.position.set(0, 0.35, -0.32);
  upperPivot.add(tail);

  // Head + snout + nose + round ears + eyes
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.74), furMat);
  head.position.set(0, 0.52, 1.78);
  head.castShadow = true;
  upperPivot.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), muzzleMat);
  snout.position.set(0, 0.38, 2.22);
  upperPivot.add(snout);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.1), darkMat);
  nose.position.set(0, 0.48, 2.44);
  upperPivot.add(nose);

  const eyeGeo = new THREE.SphereGeometry(0.06, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, darkMat);
  eyeL.position.set(-0.22, 0.64, 2.15);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.22;
  upperPivot.add(eyeL, eyeR);

  const earGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.12, 8);
  earGeo.rotateX(Math.PI / 2);
  const earL = new THREE.Mesh(earGeo, furMat);
  earL.position.set(-0.32, 0.9, 1.66);
  const earR = earL.clone();
  earR.position.x = 0.32;
  upperPivot.add(earL, earR);

  // Front legs / paws (swing when walking, spread & wave when rearing)
  const armGeo = new THREE.BoxGeometry(0.34, 0.92, 0.38);
  armGeo.translate(0, -0.46, 0);
  const leftArm = new THREE.Mesh(armGeo, furMat);
  leftArm.position.set(-0.44, -0.05, 1.24);
  leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(armGeo, furMat);
  rightArm.position.set(0.44, -0.05, 1.24);
  rightArm.castShadow = true;
  upperPivot.add(leftArm, rightArm);

  return { group, upperPivot, leftArm, rightArm, hindLegs };
}

export interface SantaMotoVisuals {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  headlight: THREE.Mesh;
  festiveLight: THREE.PointLight;
}

/**
 * Santa Claus on a bright red cruiser motorcycle with a sack of presents ("Święty Mikołaj na motorze")
 */
export function createSantaMotorcycleMesh(maxAniso: number): SantaMotoVisuals {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const redPaint = new THREE.MeshPhysicalMaterial({
    color: '#dc2626',
    roughness: 0.22,
    metalness: 0.35,
    clearcoat: 0.85,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.18, metalness: 0.9 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
  const whiteFurMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#f5cba7', roughness: 0.72 });
  const sackMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.88 });

  // 2 Motorcycle wheels (+Z is forward!)
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.26, 10);
  rimGeo.rotateZ(Math.PI / 2);

  for (const wz of [1.05, -1.05]) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(0, 0.42, wz);
    w.castShadow = true;
    w.add(new THREE.Mesh(rimGeo, chromeMat));
    group.add(w);
    wheels.push(w);
  }

  // Frame, fuel tank, fenders, engine & chrome exhaust pipes
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 1.9), chromeMat);
  frame.position.set(0, 0.65, 0);
  frame.castShadow = true;
  group.add(frame);

  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.82), redPaint);
  tank.position.set(0, 1.0, 0.36);
  tank.castShadow = true;
  group.add(tank);

  const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.65), redPaint);
  frontFender.position.set(0, 0.88, 1.02);
  frontFender.rotation.x = -0.35;
  group.add(frontFender);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.05, 8), chromeMat);
  fork.position.set(0, 0.92, 0.86);
  fork.rotation.x = -0.36;
  group.add(fork);

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.96, 8), chromeMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 1.38, 0.66);
  group.add(handlebar);

  for (const sx of [-0.28, 0.28]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.45, 8), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx, 0.48, -0.38);
    group.add(pipe);
  }

  // Glowing front headlight + warm festive light
  const hlMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fef08a',
    emissiveIntensity: 3.4,
  });
  const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), hlMat);
  headlight.position.set(0, 1.15, 1.02);
  group.add(headlight);

  const festiveLight = new THREE.PointLight('#fde047', 6.5, 20, 1.6);
  festiveLight.position.set(0, 1.8, 1.2);
  group.add(festiveLight);

  // Santa Claus Rider
  const santaTorso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.78, 0.52), redPaint);
  santaTorso.position.set(0, 1.44, -0.05);
  santaTorso.rotation.x = 0.16;
  santaTorso.castShadow = true;
  group.add(santaTorso);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.54), tireMat);
  belt.position.set(0, 1.25, -0.05);
  group.add(belt);

  const santaHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), skinMat);
  santaHead.position.set(0, 1.98, 0.06);
  group.add(santaHead);

  // Big fluffy white beard & mustache
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.36, 8), whiteFurMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0, 1.78, 0.22);
  group.add(beard);

  // Iconic Santa Hat with white trim & pom-pom
  const hatTrim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 6, 12), whiteFurMat);
  hatTrim.rotation.x = Math.PI / 2;
  hatTrim.position.set(0, 2.13, 0.05);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.48, 8), redPaint);
  hatCone.position.set(0, 2.34, -0.02);
  hatCone.rotation.x = -0.38;
  const pomPom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), whiteFurMat);
  pomPom.position.set(0, 2.52, -0.2);
  group.add(hatTrim, hatCone, pomPom);

  // Arms gripping handlebars
  for (const sx of [-0.34, 0.34]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.68), redPaint);
    arm.position.set(sx, 1.5, 0.34);
    arm.rotation.x = -0.22;
    group.add(arm);
  }

  // Sack of Presents ("Worek prezentów") strapped behind Santa
  const sack = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), sackMat);
  sack.scale.set(1.0, 1.15, 1.05);
  sack.position.set(0, 1.38, -0.78);
  sack.castShadow = true;
  group.add(sack);

  const giftColors = ['#22c55e', '#3b82f6', '#facc15'];
  giftColors.forEach((gc, idx) => {
    const gift = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.24),
      new THREE.MeshStandardMaterial({ color: gc, roughness: 0.45 })
    );
    gift.position.set((idx - 1) * 0.22, 1.85 + (idx % 2) * 0.08, -0.78);
    gift.rotation.set(0.2 * idx, 0.4 * idx, 0.15);
    group.add(gift);
  });

  // Small festive front plate ("HO HO")
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 128;
  pCanvas.height = 64;
  const pCtx = pCanvas.getContext('2d')!;
  pCtx.fillStyle = '#dc2626';
  pCtx.fillRect(0, 0, 128, 64);
  pCtx.fillStyle = '#fef08a';
  pCtx.font = 'bold 30px sans-serif';
  pCtx.textAlign = 'center';
  pCtx.textBaseline = 'middle';
  pCtx.fillText('MIKOŁAJ', 64, 34);
  const pTex = new THREE.CanvasTexture(pCanvas);
  pTex.colorSpace = THREE.SRGBColorSpace;
  pTex.anisotropy = maxAniso;
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 0.25),
    new THREE.MeshBasicMaterial({ map: pTex })
  );
  plate.position.set(0, 1.36, 0.88);
  group.add(plate);

  return { group, wheels, headlight, festiveLight };
}



