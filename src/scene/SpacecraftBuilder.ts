import * as THREE from 'three';

export interface SpacecraftAssembly {
  group: THREE.Group;
  plumeMesh?: THREE.Mesh;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Multi-part composite JWST Observatory (sunshield stack, hexagonal gold mirror, secondary tripod, bus).
 */
export function buildJwstModel(): SpacecraftAssembly {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(0, 1.35);
  shieldShape.lineTo(0.85, 0);
  shieldShape.lineTo(0, -1.05);
  shieldShape.lineTo(-0.85, 0);
  shieldShape.closePath();

  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.015,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  shieldGeo.rotateX(Math.PI / 2);

  const kaptonTopMat = new THREE.MeshStandardMaterial({
    color: 0xc4b5fd,
    metalness: 0.92,
    roughness: 0.16,
  });
  const kaptonLowerMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    metalness: 0.88,
    roughness: 0.22,
  });
  disposables.push(shieldGeo, kaptonTopMat, kaptonLowerMat);

  for (let i = 0; i < 4; i++) {
    const layer = new THREE.Mesh(shieldGeo, i === 0 ? kaptonTopMat : kaptonLowerMat);
    const scale = 1 - i * 0.03;
    layer.scale.set(scale, 1, scale);
    layer.position.y = -0.08 - i * 0.038;
    group.add(layer);
  }

  // Spacecraft Bus underneath
  const busGeo = new THREE.BoxGeometry(0.45, 0.18, 0.45);
  const busMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.6,
    roughness: 0.55,
  });
  const busMesh = new THREE.Mesh(busGeo, busMat);
  busMesh.position.set(0, -0.28, 0);
  group.add(busMesh);
  disposables.push(busGeo, busMat);

  // Gold-coated Beryllium Primary Mirror Segments
  const hexGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.025, 6);
  hexGeo.rotateX(Math.PI / 2);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.96,
    roughness: 0.12,
  });
  disposables.push(hexGeo, goldMat);

  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(0, 0.38, 0.12);
  const ringR = 0.2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const seg = new THREE.Mesh(hexGeo, goldMat);
    seg.position.set(Math.cos(a) * ringR, Math.sin(a) * ringR, 0);
    mirrorGroup.add(seg);
  }
  const backplaneGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.04, 6);
  backplaneGeo.rotateX(Math.PI / 2);
  const darkCarbonMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.35,
    roughness: 0.72,
  });
  const backplane = new THREE.Mesh(backplaneGeo, darkCarbonMat);
  backplane.position.z = -0.04;
  mirrorGroup.add(backplane);
  group.add(mirrorGroup);
  disposables.push(backplaneGeo, darkCarbonMat);

  // Secondary mirror + 3 tripod struts
  const secGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16);
  secGeo.rotateX(Math.PI / 2);
  const secMirror = new THREE.Mesh(secGeo, goldMat);
  secMirror.position.set(0, 0.38, 0.68);
  group.add(secMirror);
  disposables.push(secGeo);

  const strutGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.64, 6);
  disposables.push(strutGeo);
  const anchors: Array<[number, number]> = [
    [0, 0.68],
    [-0.25, 0.2],
    [0.25, 0.2],
  ];
  for (const [ax, ay] of anchors) {
    const start = new THREE.Vector3(ax, ay, 0.12);
    const end = new THREE.Vector3(0, 0.38, 0.68);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const strut = new THREE.Mesh(strutGeo, darkCarbonMat);
    strut.position.copy(mid);
    strut.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      end.clone().sub(start).normalize()
    );
    group.add(strut);
  }

  return { group, disposables };
}

/**
 * Multi-part Voyager 1 Interstellar Probe (parabolic high-gain dish, decagonal bus, RTG + magnetometer booms).
 */
export function buildVoyagerModel(): SpacecraftAssembly {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Parabolic High-Gain Dish via LatheGeometry
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = t * 0.72;
    const y = t * t * 0.24;
    profile.push(new THREE.Vector2(r, y));
  }
  const dishGeo = new THREE.LatheGeometry(profile, 28);
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.25,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.position.y = 0.08;
  group.add(dish);
  disposables.push(dishGeo, dishMat);

  // Decagonal Gold-Foil Bus
  const busGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 10);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.9,
    roughness: 0.22,
  });
  const bus = new THREE.Mesh(busGeo, goldMat);
  bus.position.y = -0.06;
  group.add(bus);
  disposables.push(busGeo, goldMat);

  // Feed horn + tripod
  const feedGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.1, 12);
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.75,
    roughness: 0.38,
  });
  const feed = new THREE.Mesh(feedGeo, darkMetalMat);
  feed.position.y = 0.42;
  group.add(feed);
  disposables.push(feedGeo, darkMetalMat);

  // Long Magnetometer Boom + RTG Boom + Science Scan Platform
  const magBoomGeo = new THREE.CylinderGeometry(0.012, 0.015, 1.85, 6);
  const magBoom = new THREE.Mesh(magBoomGeo, darkMetalMat);
  magBoom.rotation.z = Math.PI / 2;
  magBoom.position.set(1.05, -0.06, 0);
  group.add(magBoom);

  const rtgBoomGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.85, 8);
  const rtgBoom = new THREE.Mesh(rtgBoomGeo, darkMetalMat);
  rtgBoom.rotation.z = Math.PI / 2.3;
  rtgBoom.position.set(-0.55, -0.14, 0.18);
  group.add(rtgBoom);

  // Golden Record Plaque on Bus flank
  const recordGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.018, 24);
  const recordMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.98,
    roughness: 0.1,
  });
  const record = new THREE.Mesh(recordGeo, recordMat);
  record.rotation.x = Math.PI / 2;
  record.position.set(0, -0.06, 0.285);
  group.add(record);
  disposables.push(magBoomGeo, rtgBoomGeo, recordGeo, recordMat);

  return { group, disposables };
}

/**
 * Multi-part Parker Solar Probe (hexagonal white Thermal Protection System shield + glowing heated collar + whip antennas).
 */
export function buildParkerModel(): SpacecraftAssembly {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Hexagonal Carbon-Composite Heat Shield (+Z points toward Sun)
  const shieldGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.09, 6);
  shieldGeo.rotateX(Math.PI / 2);
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.12,
    roughness: 0.78,
  });
  const shield = new THREE.Mesh(shieldGeo, shieldMat);
  shield.position.z = 0.28;
  group.add(shield);

  // Glowing thermal rim behind heat shield
  const collarGeo = new THREE.TorusGeometry(0.46, 0.035, 10, 6);
  const thermalMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 1.6,
    roughness: 0.4,
    metalness: 0.3,
  });
  const collar = new THREE.Mesh(collarGeo, thermalMat);
  collar.position.z = 0.22;
  group.add(collar);

  // Hexagonal Bus hidden in umbra shadow cone
  const busGeo = new THREE.CylinderGeometry(0.26, 0.22, 0.56, 6);
  busGeo.rotateX(Math.PI / 2);
  const busMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.75,
    roughness: 0.35,
  });
  const bus = new THREE.Mesh(busGeo, busMat);
  bus.position.z = -0.08;
  group.add(bus);

  // Angled cooling solar wings
  const wingGeo = new THREE.BoxGeometry(0.55, 0.02, 0.22);
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    metalness: 0.65,
    roughness: 0.25,
  });
  for (const dir of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, wingMat);
    wing.position.set(dir * 0.42, 0, -0.25);
    wing.rotation.y = dir * 0.42;
    group.add(wing);
  }

  // Trailing magnetometer boom
  const tailGeo = new THREE.CylinderGeometry(0.015, 0.02, 0.75, 6);
  tailGeo.rotateX(Math.PI / 2);
  const tail = new THREE.Mesh(tailGeo, busMat);
  tail.position.z = -0.7;
  group.add(tail);

  disposables.push(shieldGeo, shieldMat, collarGeo, thermalMat, busGeo, busMat, wingGeo, wingMat, tailGeo);
  return { group, disposables };
}

/**
 * Hohmann Transfer Spacecraft with gold foil bus, twin photovoltaic wings, dish, and animated ion-drive plume.
 */
export function buildTransferProbeModel(): SpacecraftAssembly {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const busGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.28, 8);
  busGeo.rotateX(Math.PI / 2);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.92,
    roughness: 0.2,
  });
  const bus = new THREE.Mesh(busGeo, goldMat);
  group.add(bus);

  const dishGeo = new THREE.ConeGeometry(0.18, 0.08, 18, 1, true);
  dishGeo.rotateX(-Math.PI / 2);
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.4,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.position.z = 0.2;
  group.add(dish);

  const wingGeo = new THREE.BoxGeometry(0.75, 0.016, 0.22);
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    metalness: 0.72,
    roughness: 0.22,
    emissive: 0x0369a1,
    emissiveIntensity: 0.35,
  });
  for (const dir of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, solarMat);
    wing.position.set(dir * 0.52, 0, 0);
    group.add(wing);
  }

  // Animated Ion Thruster Exhaust Plume (-Z)
  const plumeGeo = new THREE.ConeGeometry(0.11, 0.55, 16, 1, true);
  plumeGeo.rotateX(-Math.PI / 2);
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plumeMesh = new THREE.Mesh(plumeGeo, plumeMat);
  plumeMesh.position.z = -0.42;
  group.add(plumeMesh);

  disposables.push(busGeo, goldMat, dishGeo, dishMat, wingGeo, solarMat, plumeGeo, plumeMat);
  return { group, plumeMesh, disposables };
}
