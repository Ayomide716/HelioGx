import * as THREE from 'three';
import { mapAuToSceneRadius } from '../physics/ephemeris.ts';
import type { ScaleMode } from '../types.ts';

const DEG2RAD = Math.PI / 180;

// Convert Equatorial (RA hours, Dec degrees) to Ecliptic Three.js vector on celestial sphere
function raDecToSphere(raHours: number, decDeg: number, radius: number): THREE.Vector3 {
  const ra = raHours * 15 * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const obl = 23.4393 * DEG2RAD;

  const xEq = Math.cos(dec) * Math.cos(ra);
  const yEq = Math.cos(dec) * Math.sin(ra);
  const zEq = Math.sin(dec);

  const xEcl = xEq;
  const yEcl = yEq * Math.cos(obl) + zEq * Math.sin(obl);
  const zEcl = -yEq * Math.sin(obl) + zEq * Math.cos(obl);

  // Convert ecliptic -> Three.js (xEcl, zEcl, -yEcl)
  return new THREE.Vector3(xEcl * radius, zEcl * radius, -yEcl * radius);
}

// Recognizable real astronomical constellation stick segments [ra1, dec1, ra2, dec2]
const CONSTELLATION_SEGMENTS: ReadonlyArray<[number, number, number, number]> = [
  // Orion
  [5.92, 7.41, 5.42, 6.35],
  [5.42, 6.35, 5.53, -0.3],
  [5.53, -0.3, 5.6, -1.2],
  [5.6, -1.2, 5.68, -1.94],
  [5.68, -1.94, 5.92, 7.41],
  [5.53, -0.3, 5.24, -8.2],
  [5.68, -1.94, 5.79, -9.67],
  [5.24, -8.2, 5.79, -9.67],
  // Ursa Major (Big Dipper)
  [11.06, 61.75, 11.03, 56.38],
  [11.03, 56.38, 11.9, 53.69],
  [11.9, 53.69, 12.26, 57.03],
  [12.26, 57.03, 11.06, 61.75],
  [12.26, 57.03, 12.9, 55.96],
  [12.9, 55.96, 13.4, 54.93],
  [13.4, 54.93, 13.79, 49.31],
  // Cassiopeia
  [0.15, 59.15, 0.67, 56.54],
  [0.67, 56.54, 0.95, 60.72],
  [0.95, 60.72, 1.43, 60.24],
  [1.43, 60.24, 1.91, 63.67],
  // Scorpius
  [16.0, -19.8, 16.09, -22.62],
  [16.09, -22.62, 16.49, -26.43],
  [16.49, -26.43, 16.84, -34.29],
  [16.84, -34.29, 17.2, -43.24],
  [17.2, -43.24, 17.56, -37.1],
  // Cygnus (Northern Cross)
  [20.69, 45.28, 20.37, 40.26],
  [20.37, 40.26, 19.51, 27.96],
  [19.75, 45.13, 20.37, 40.26],
  [20.37, 40.26, 20.77, 33.97],
  // Crux (Southern Cross)
  [12.44, -63.1, 12.8, -59.69],
  [12.25, -58.75, 12.52, -57.11],
  // Leo
  [10.14, 11.97, 10.12, 16.76],
  [10.12, 16.76, 10.33, 19.84],
  [10.33, 19.84, 9.88, 26.0],
  [10.14, 11.97, 11.24, 20.52],
  [11.24, 20.52, 11.82, 14.57],
];

export function buildConstellationOverlay(skyRadius = 720): {
  lines: THREE.LineSegments;
  disposables: Array<{ dispose: () => void }>;
} {
  const pts: THREE.Vector3[] = [];
  for (const [ra1, dec1, ra2, dec2] of CONSTELLATION_SEGMENTS) {
    pts.push(raDecToSphere(ra1, dec1, skyRadius));
    pts.push(raDecToSphere(ra2, dec2, skyRadius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.name = 'ConstellationOverlay';
  lines.xb = { pointerEvents: 'none', interactionEnabled: false };
  return { lines, disposables: [geo, mat] };
}

export function buildEclipticGridOverlay(scaleMode: ScaleMode): {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const group = new THREE.Group();
  group.name = 'EclipticGridOverlay';
  const disposables: Array<{ dispose: () => void }> = [];

  const ringAuStops = [1, 5, 10, 20, 30, 40];
  const outerR = mapAuToSceneRadius(45, scaleMode);

  const ringMat = new THREE.LineBasicMaterial({
    color: 0x334155,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  disposables.push(ringMat);

  for (const au of ringAuStops) {
    const r = mapAuToSceneRadius(au, scaleMode);
    const pts: THREE.Vector3[] = [];
    const segs = 128;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, -0.02, Math.sin(a) * r));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const loop = new THREE.LineLoop(geo, ringMat);
    loop.xb = { pointerEvents: 'none', interactionEnabled: false };
    group.add(loop);
    disposables.push(geo);
  }

  // Radial longitude spokes every 30 degrees
  const spokePts: THREE.Vector3[] = [];
  const innerR = mapAuToSceneRadius(0.35, scaleMode);
  for (let deg = 0; deg < 360; deg += 30) {
    const rad = deg * DEG2RAD;
    spokePts.push(new THREE.Vector3(Math.cos(rad) * innerR, -0.02, Math.sin(rad) * innerR));
    spokePts.push(new THREE.Vector3(Math.cos(rad) * outerR, -0.02, Math.sin(rad) * outerR));
  }
  const spokeGeo = new THREE.BufferGeometry().setFromPoints(spokePts);
  const spokeMat = new THREE.LineBasicMaterial({
    color: 0x1e293b,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const spokes = new THREE.LineSegments(spokeGeo, spokeMat);
  spokes.xb = { pointerEvents: 'none', interactionEnabled: false };
  group.add(spokes);
  disposables.push(spokeGeo, spokeMat);

  return { group, disposables };
}

export function createTargetMarkerTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 42, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 54, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
