import * as THREE from 'three';
import type {
  HohmannTargetId,
  HohmannTransferPlan,
  PlanetId,
  ScaleMode,
} from '../types.ts';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
export const TRUE_AU_TO_WORLD = 14; // 1 AU = 14m in True-Scale mode (Neptune ~420m)

interface JplOrbitalElements {
  a0: number;
  da: number;
  e0: number;
  de: number;
  I0: number;
  dI: number;
  L0: number;
  dL: number;
  varpi0: number;
  dvarpi: number;
  Omega0: number;
  dOmega: number;
  b?: number;
  c?: number;
  s?: number;
  f?: number;
}

const JPL_ELEMENTS: Partial<Record<PlanetId, JplOrbitalElements>> = {
  mercury: {
    a0: 0.38709927,
    da: 0.00000037,
    e0: 0.20563593,
    de: 0.00001906,
    I0: 7.00497902,
    dI: -0.00594749,
    L0: 252.2503235,
    dL: 149472.67411175,
    varpi0: 77.45779628,
    dvarpi: 0.16047689,
    Omega0: 48.33076593,
    dOmega: -0.12534081,
  },
  venus: {
    a0: 0.72333566,
    da: 0.0000039,
    e0: 0.00677672,
    de: -0.00004107,
    I0: 3.39467605,
    dI: -0.0007889,
    L0: 181.9790995,
    dL: 58517.81538729,
    varpi0: 131.60246718,
    dvarpi: 0.00268329,
    Omega0: 76.67984255,
    dOmega: -0.27769418,
  },
  earth: {
    a0: 1.00000261,
    da: 0.00000562,
    e0: 0.01671123,
    de: -0.00004392,
    I0: -0.00001531,
    dI: -0.01294668,
    L0: 100.46457166,
    dL: 35999.37244981,
    varpi0: 102.93768193,
    dvarpi: 0.32327364,
    Omega0: 0.0,
    dOmega: 0.0,
  },
  mars: {
    a0: 1.52371034,
    da: 0.00001847,
    e0: 0.0933941,
    de: 0.00007882,
    I0: 1.84969142,
    dI: -0.00813131,
    L0: -4.55343205,
    dL: 19140.30268499,
    varpi0: -23.94362959,
    dvarpi: 0.44441088,
    Omega0: 49.55953891,
    dOmega: -0.29257343,
  },
  jupiter: {
    a0: 5.202887,
    da: -0.00011607,
    e0: 0.04838624,
    de: -0.00013253,
    I0: 1.30439695,
    dI: -0.00183714,
    L0: 34.39644051,
    dL: 3034.74612775,
    varpi0: 14.72847983,
    dvarpi: 0.21252668,
    Omega0: 100.47390909,
    dOmega: 0.20469106,
    b: -0.00012452,
    c: 0.0606406,
    s: -0.35635438,
    f: 38.35125,
  },
  saturn: {
    a0: 9.53667594,
    da: -0.0012506,
    e0: 0.05386179,
    de: -0.00050991,
    I0: 2.48599187,
    dI: 0.00193609,
    L0: 49.95424423,
    dL: 1222.49362201,
    varpi0: 92.59887831,
    dvarpi: -0.41897216,
    Omega0: 113.66242448,
    dOmega: -0.28867794,
    b: 0.00025899,
    c: -0.13434469,
    s: 0.87320147,
    f: 38.35125,
  },
  uranus: {
    a0: 19.18916464,
    da: -0.00196176,
    e0: 0.04725744,
    de: -0.00004397,
    I0: 0.77263783,
    dI: -0.00242939,
    L0: 313.23810451,
    dL: 428.48202785,
    varpi0: 170.9542763,
    dvarpi: 0.40805281,
    Omega0: 74.01692503,
    dOmega: 0.04240589,
    b: 0.00058331,
    c: -0.97731848,
    s: 0.17689245,
    f: 7.67025,
  },
  neptune: {
    a0: 30.06992276,
    da: 0.00026291,
    e0: 0.00859048,
    de: 0.00005105,
    I0: 1.77004347,
    dI: 0.00035372,
    L0: -55.12002969,
    dL: 218.45945325,
    varpi0: 44.96476227,
    dvarpi: -0.32241464,
    Omega0: 131.78422574,
    dOmega: -0.00508664,
    b: -0.00041348,
    c: 0.68346318,
    s: -0.10162547,
    f: 7.67025,
  },
  pluto: {
    a0: 39.48211675,
    da: -0.00031596,
    e0: 0.2488273,
    de: 0.0000517,
    I0: 17.14001206,
    dI: 0.00004818,
    L0: 238.92903833,
    dL: 145.20780515,
    varpi0: 224.06891629,
    dvarpi: -0.04062942,
    Omega0: 110.30393684,
    dOmega: -0.01183482,
    b: -0.00001262,
    c: 0.0,
    s: 0.0,
    f: 0.0,
  },
};

interface MinorOrbitParams {
  aAu: number;
  e: number;
  incDeg: number;
  omegaDeg: number;
  OmegaDeg: number;
  M0Deg: number;
  periodDays: number;
  epochMs: number;
}

const HALLEY_ORBIT: MinorOrbitParams = {
  aAu: 17.834144,
  e: 0.9671429,
  incDeg: 162.26269,
  omegaDeg: 111.33248,
  OmegaDeg: 58.42008,
  M0Deg: 0.0,
  periodDays: 27510.0,
  epochMs: Date.UTC(1986, 1, 9, 11, 0, 0),
};

const PARKER_ORBIT: MinorOrbitParams = {
  aAu: 0.388,
  e: 0.88,
  incDeg: 3.39,
  omegaDeg: 210.0,
  OmegaDeg: 68.0,
  M0Deg: 0.0,
  periodDays: 88.0,
  epochMs: Date.UTC(2024, 11, 24, 11, 53, 0), // Closest solar perihelion pass Dec 24, 2024
};

interface SatelliteElements {
  visualRadius: number;
  trueScaleVisualRadius: number;
  aAu: number;
  e: number;
  incDeg: number;
  omega0: number;
  Omega0: number;
  M0: number;
  periodDays: number;
  parentTiltDeg: number;
}

const SATELLITE_ELEMENTS: Partial<Record<PlanetId, SatelliteElements>> = {
  io: {
    visualRadius: 2.65,
    trueScaleVisualRadius: 1.12,
    aAu: 0.002819,
    e: 0.0041,
    incDeg: 0.05,
    omega0: 84.1,
    Omega0: 43.9,
    M0: 200.0,
    periodDays: 1.769138,
    parentTiltDeg: 3.13,
  },
  europa: {
    visualRadius: 3.3,
    trueScaleVisualRadius: 1.48,
    aAu: 0.004486,
    e: 0.0094,
    incDeg: 0.47,
    omega0: 88.9,
    Omega0: 219.1,
    M0: 32.0,
    periodDays: 3.551181,
    parentTiltDeg: 3.13,
  },
  ganymede: {
    visualRadius: 4.15,
    trueScaleVisualRadius: 2.02,
    aAu: 0.007155,
    e: 0.0013,
    incDeg: 0.2,
    omega0: 192.4,
    Omega0: 63.5,
    M0: 145.0,
    periodDays: 7.154553,
    parentTiltDeg: 3.13,
  },
  callisto: {
    visualRadius: 5.05,
    trueScaleVisualRadius: 2.75,
    aAu: 0.012585,
    e: 0.0074,
    incDeg: 0.19,
    omega0: 52.6,
    Omega0: 298.8,
    M0: 280.0,
    periodDays: 16.689018,
    parentTiltDeg: 3.13,
  },
  enceladus: {
    visualRadius: 4.15,
    trueScaleVisualRadius: 1.72,
    aAu: 0.001591,
    e: 0.0047,
    incDeg: 0.02,
    omega0: 147.0,
    Omega0: 342.0,
    M0: 78.0,
    periodDays: 1.370218,
    parentTiltDeg: 26.73,
  },
  titan: {
    visualRadius: 5.1,
    trueScaleVisualRadius: 2.45,
    aAu: 0.008168,
    e: 0.0288,
    incDeg: 0.35,
    omega0: 180.5,
    Omega0: 28.0,
    M0: 215.0,
    periodDays: 15.945421,
    parentTiltDeg: 26.73,
  },
  charon: {
    visualRadius: 0.92,
    trueScaleVisualRadius: 0.42,
    aAu: 0.000131,
    e: 0.0002,
    incDeg: 0.08,
    omega0: 194.0,
    Omega0: 223.0,
    M0: 112.0,
    periodDays: 6.38723,
    parentTiltDeg: 122.5,
  },
};

export interface AstronomicalEventPreset {
  id: string;
  label: string;
  timestampMs: number | null; // null = Live Now
  focusBody?: PlanetId;
  summary: string;
}

export const ASTRONOMICAL_EVENTS: AstronomicalEventPreset[] = [
  {
    id: 'live',
    label: 'Live Now',
    timestampMs: null,
    summary: 'Real-time UTC planetary positions',
  },
  {
    id: 'eclipse-2024',
    label: '2024 Solar Eclipse',
    timestampMs: Date.UTC(2024, 3, 8, 18, 17, 0),
    focusBody: 'earth',
    summary: 'Moon casts umbra shadow across North America',
  },
  {
    id: 'conjunction-2020',
    label: '2020 Great Conjunction',
    timestampMs: Date.UTC(2020, 11, 21, 18, 20, 0),
    focusBody: 'jupiter',
    summary: 'Jupiter and Saturn within 0.1° alignment',
  },
  {
    id: 'halley-1986',
    label: '1986 Halley Perihelion',
    timestampMs: Date.UTC(1986, 1, 9, 11, 0, 0),
    focusBody: 'halley',
    summary: "Halley's Comet closest approach to the Sun",
  },
  {
    id: 'parker-2024',
    label: '2024 Parker Flyby',
    timestampMs: Date.UTC(2024, 11, 24, 11, 53, 0),
    focusBody: 'parker',
    summary: 'Closest recorded solar corona pass at 692,000 km/h',
  },
  {
    id: 'halley-2061',
    label: '2061 Halley Return',
    timestampMs: Date.UTC(2061, 6, 28, 12, 0, 0),
    focusBody: 'halley',
    summary: "Next inner Solar System return of Halley's Comet",
  },
];

// Unified monotonic AU -> Overview World Radius curve so planets, comets, spacecraft, and Hohmann arcs align seamlessly
const AU_CURVE_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0],
  [0.046, 4.25],
  [0.387, 6.4],
  [0.586, 8.05],
  [0.723, 9.2],
  [1.0, 12.8],
  [1.01, 13.4],
  [1.524, 16.8],
  [5.203, 23.8],
  [9.537, 32.2],
  [19.19, 40.5],
  [30.07, 47.4],
  [39.48, 53.6],
  [50.0, 58.0],
  [167.0, 68.0],
];

export function mapAuToSceneRadius(rAu: number, scaleMode: ScaleMode): number {
  if (rAu <= 0) return 0;
  if (scaleMode === 'true-au') {
    return rAu * TRUE_AU_TO_WORLD;
  }
  for (let i = 1; i < AU_CURVE_POINTS.length; i++) {
    const [au0, r0] = AU_CURVE_POINTS[i - 1];
    const [au1, r1] = AU_CURVE_POINTS[i];
    if (rAu <= au1) {
      const t = (rAu - au0) / Math.max(1e-6, au1 - au0);
      return r0 + (r1 - r0) * t;
    }
  }
  const [lastAu, lastR] = AU_CURVE_POINTS[AU_CURVE_POINTS.length - 1];
  return lastR + (rAu - lastAu) * 0.08;
}

export interface EphemerisState {
  auPosition: THREE.Vector3;
  visualOffset: THREE.Vector3;
  distanceAu: number;
  speedKmS: number;
  eclipticLonDeg: number;
}

export function dateToJulianDate(ms: number): number {
  return ms / 86_400_000 + 2440587.5;
}

function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

function wrapSignedDeg(deg: number): number {
  let m = normalizeDeg(deg);
  if (m > 180) m -= 360;
  return m;
}

function solveEccentricAnomaly(meanAnomalyRad: number, e: number): number {
  let E = meanAnomalyRad + e * Math.sin(meanAnomalyRad);
  const iters = e > 0.7 ? 12 : 6;
  for (let i = 0; i < iters; i++) {
    const dM = meanAnomalyRad - (E - e * Math.sin(E));
    const dE = dM / Math.max(1e-5, 1 - e * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-8) break;
  }
  return E;
}

function eclipticToThree(xEcl: number, yEcl: number, zEcl: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(xEcl, zEcl, -yEcl);
}

function solveOrbitalPlane(
  a: number,
  e: number,
  incRad: number,
  omegaRad: number,
  OmegaRad: number,
  meanAnomalyRad: number
): { xEcl: number; yEcl: number; zEcl: number; r: number } {
  const E = solveEccentricAnomaly(meanAnomalyRad, e);
  const xOrb = a * (Math.cos(E) - e);
  const yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(OmegaRad);
  const sinO = Math.sin(OmegaRad);
  const cosI = Math.cos(incRad);
  const sinI = Math.sin(incRad);

  const xEcl =
    (cosW * cosO - sinW * sinO * cosI) * xOrb +
    (-sinW * cosO - cosW * sinO * cosI) * yOrb;
  const yEcl =
    (cosW * sinO + sinW * cosO * cosI) * xOrb +
    (-sinW * sinO + cosW * cosO * cosI) * yOrb;
  const zEcl = sinW * sinI * xOrb + cosW * sinI * yOrb;

  return { xEcl, yEcl, zEcl, r: Math.hypot(xEcl, yEcl, zEcl) };
}

function scaleHeliocentricVectorToScene(
  xEcl: number,
  yEcl: number,
  zEcl: number,
  rAu: number,
  scaleMode: ScaleMode,
  out: THREE.Vector3
): THREE.Vector3 {
  if (rAu <= 1e-8) return out.set(0, 0, 0);
  const sceneR = mapAuToSceneRadius(rAu, scaleMode);
  const k = sceneR / rAu;
  return eclipticToThree(xEcl * k, yEcl * k, zEcl * k, out);
}

const _tmpEarthAu = new THREE.Vector3();
const _tmpEarthVis = new THREE.Vector3();

/**
 * Computes real-time heliocentric state for planets, comets, spacecraft, or planet-relative state for moons.
 */
export function computeBodyEphemeris(
  id: PlanetId,
  timestampMs: number,
  scaleMode: ScaleMode = 'overview',
  outAu?: THREE.Vector3,
  outVisual?: THREE.Vector3
): EphemerisState {
  const auPos = outAu ?? new THREE.Vector3();
  const visualPos = outVisual ?? new THREE.Vector3();

  if (id === 'sun') {
    auPos.set(0, 0, 0);
    visualPos.set(0, 0, 0);
    return {
      auPosition: auPos,
      visualOffset: visualPos,
      distanceAu: 0,
      speedKmS: 0,
      eclipticLonDeg: 0,
    };
  }

  const jd = dateToJulianDate(timestampMs);
  const d = jd - 2451545.0;
  const T = d / 36525.0;

  if (id === 'moon') {
    const N = normalizeDeg(125.1228 - 0.0529538083 * d) * DEG2RAD;
    const i = 5.1454 * DEG2RAD;
    const w = normalizeDeg(318.0634 + 0.1643573223 * d) * DEG2RAD;
    const aEr = 60.2666;
    const e = 0.0549;
    const M = wrapSignedDeg(115.3654 + 13.0649929509 * d) * DEG2RAD;

    const { xEcl, yEcl, zEcl, r: rEr } = solveOrbitalPlane(aEr, e, i, w, N, M);
    const visRadius = scaleMode === 'true-au' ? 0.56 : 1.85;
    const ratio = visRadius / aEr;
    eclipticToThree(xEcl * ratio, yEcl * ratio, zEcl * ratio, visualPos);

    const erToAu = 6371 / 149_597_870.7;
    eclipticToThree(xEcl * erToAu, yEcl * erToAu, zEcl * erToAu, auPos);

    const distKm = rEr * 6371;
    const aKm = aEr * 6371;
    const speedKmS = Math.sqrt(398_600.44 * (2 / distKm - 1 / aKm));
    return {
      auPosition: auPos,
      visualOffset: visualPos,
      distanceAu: rEr * erToAu,
      speedKmS,
      eclipticLonDeg: normalizeDeg(Math.atan2(yEcl, xEcl) * RAD2DEG),
    };
  }

  const sat = SATELLITE_ELEMENTS[id];
  if (sat) {
    const M = wrapSignedDeg(sat.M0 + (360 / sat.periodDays) * d) * DEG2RAD;
    const { xEcl, yEcl, zEcl, r } = solveOrbitalPlane(
      1,
      sat.e,
      sat.incDeg * DEG2RAD,
      sat.omega0 * DEG2RAD,
      sat.Omega0 * DEG2RAD,
      M
    );
    const visR = scaleMode === 'true-au' ? sat.trueScaleVisualRadius : sat.visualRadius;
    eclipticToThree(xEcl * visR, yEcl * visR, zEcl * visR, visualPos);
    eclipticToThree(xEcl * sat.aAu, yEcl * sat.aAu, zEcl * sat.aAu, auPos);
    const vOrb = (2 * Math.PI * (sat.aAu * 149_597_870.7)) / (sat.periodDays * 86400);
    return {
      auPosition: auPos,
      visualOffset: visualPos,
      distanceAu: r * sat.aAu,
      speedKmS: vOrb,
      eclipticLonDeg: normalizeDeg(Math.atan2(yEcl, xEcl) * RAD2DEG),
    };
  }

  if (id === 'jwst') {
    const earth = computeBodyEphemeris('earth', timestampMs, scaleMode, _tmpEarthAu, _tmpEarthVis);
    const l2Factor = 1.0101;
    auPos.copy(earth.auPosition).multiplyScalar(l2Factor);
    const rAu = earth.distanceAu * l2Factor;
    if (scaleMode === 'true-au') {
      visualPos.copy(earth.visualOffset).multiplyScalar(l2Factor);
    } else {
      const earthDir = _tmpEarthVis.copy(earth.visualOffset).normalize();
      visualPos.copy(earthDir).multiplyScalar(mapAuToSceneRadius(1.01, scaleMode));
      visualPos.y += 0.14;
    }
    return {
      auPosition: auPos,
      visualOffset: visualPos,
      distanceAu: rAu,
      speedKmS: earth.speedKmS * 1.01,
      eclipticLonDeg: earth.eclipticLonDeg,
    };
  }

  if (id === 'voyager1') {
    const yearsSince2025 = (timestampMs - Date.UTC(2025, 0, 1)) / (365.25 * 86_400_000);
    const distAu = Math.max(20, 166.5 + yearsSince2025 * 3.57);
    const lonRad = 256.2 * DEG2RAD;
    const latRad = 35.1 * DEG2RAD;
    const xEcl = distAu * Math.cos(latRad) * Math.cos(lonRad);
    const yEcl = distAu * Math.cos(latRad) * Math.sin(lonRad);
    const zEcl = distAu * Math.sin(latRad);
    eclipticToThree(xEcl, yEcl, zEcl, auPos);
    scaleHeliocentricVectorToScene(xEcl, yEcl, zEcl, distAu, scaleMode, visualPos);
    return {
      auPosition: auPos,
      visualOffset: visualPos,
      distanceAu: distAu,
      speedKmS: 16.99,
      eclipticLonDeg: 256.2,
    };
  }

  if (id === 'halley' || id === 'parker') {
    const orb = id === 'halley' ? HALLEY_ORBIT : PARKER_ORBIT;
    const daysSinceEpoch = (timestampMs - orb.epochMs) / 86_400_000;
    const M = wrapSignedDeg(orb.M0Deg + (360 / orb.periodDays) * daysSinceEpoch) * DEG2RAD;
    const { xEcl, yEcl, zEcl, r } = solveOrbitalPlane(
      orb.aAu,
      orb.e,
      orb.incDeg * DEG2RAD,
      orb.omegaDeg * DEG2RAD,
      orb.OmegaDeg * DEG2RAD,
      M
    );
    eclipticToThree(xEcl, yEcl, zEcl, auPos);
    scaleHeliocentricVectorToScene(xEcl, yEcl, zEcl, r, scaleMode, visualPos);
    const speedKmS = 29.7847 * Math.sqrt(Math.max(0.0001, 2 / r - 1 / orb.aAu));
    return {
      auPosition: auPos,
      visualOffset: visualPos,
      distanceAu: r,
      speedKmS,
      eclipticLonDeg: normalizeDeg(Math.atan2(yEcl, xEcl) * RAD2DEG),
    };
  }

  const el = JPL_ELEMENTS[id];
  if (!el) {
    auPos.set(0, 0, 0);
    visualPos.set(0, 0, 0);
    return {
      auPosition: auPos,
      visualOffset: visualPos,
      distanceAu: 0,
      speedKmS: 0,
      eclipticLonDeg: 0,
    };
  }

  const a = el.a0 + el.da * T;
  const e = el.e0 + el.de * T;
  const I = (el.I0 + el.dI * T) * DEG2RAD;
  const L = el.L0 + el.dL * T;
  const varpi = el.varpi0 + el.dvarpi * T;
  const Omega = (el.Omega0 + el.dOmega * T) * DEG2RAD;
  const omega = (varpi - (el.Omega0 + el.dOmega * T)) * DEG2RAD;

  let Mdeg = L - varpi;
  if (el.b !== undefined && el.c !== undefined && el.s !== undefined && el.f !== undefined) {
    Mdeg +=
      el.b * T * T +
      el.c * Math.cos(el.f * T * DEG2RAD) +
      el.s * Math.sin(el.f * T * DEG2RAD);
  }
  const M = wrapSignedDeg(Mdeg) * DEG2RAD;
  const { xEcl, yEcl, zEcl, r: rAu } = solveOrbitalPlane(a, e, I, omega, Omega, M);

  eclipticToThree(xEcl, yEcl, zEcl, auPos);
  scaleHeliocentricVectorToScene(xEcl, yEcl, zEcl, rAu, scaleMode, visualPos);

  const speedKmS = 29.7847 * Math.sqrt(Math.max(0.0001, 2 / rAu - 1 / a));
  const lonDeg = normalizeDeg(Math.atan2(yEcl, xEcl) * RAD2DEG);

  return {
    auPosition: auPos,
    visualOffset: visualPos,
    distanceAu: rAu,
    speedKmS,
    eclipticLonDeg: lonDeg,
  };
}

/**
 * Generates exact 3D Keplerian orbital loop points in Three.js world space.
 */
export function sampleKeplerOrbitPoints(
  id: PlanetId,
  timestampMs: number,
  scaleMode: ScaleMode,
  segments = 180
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  if (id === 'sun' || id === 'voyager1') return pts;

  const jd = dateToJulianDate(timestampMs);
  const d = jd - 2451545.0;
  const T = d / 36525.0;

  if (id === 'moon') {
    const Omega = normalizeDeg(125.1228 - 0.0529538083 * d) * DEG2RAD;
    const I = 5.1454 * DEG2RAD;
    const omega = normalizeDeg(318.0634 + 0.1643573223 * d) * DEG2RAD;
    const e = 0.0549;
    const visR = scaleMode === 'true-au' ? 0.56 : 1.85;
    for (let i = 0; i < segments; i++) {
      const E = (i / segments) * Math.PI * 2;
      const { xEcl, yEcl, zEcl } = solveEccentricPlaneOnly(visR, e, I, omega, Omega, E);
      pts.push(eclipticToThree(xEcl, yEcl, zEcl, new THREE.Vector3()));
    }
    return pts;
  }

  const sat = SATELLITE_ELEMENTS[id];
  if (sat) {
    const visR = scaleMode === 'true-au' ? sat.trueScaleVisualRadius : sat.visualRadius;
    for (let i = 0; i < segments; i++) {
      const E = (i / segments) * Math.PI * 2;
      const { xEcl, yEcl, zEcl } = solveEccentricPlaneOnly(
        visR,
        sat.e,
        sat.incDeg * DEG2RAD,
        sat.omega0 * DEG2RAD,
        sat.Omega0 * DEG2RAD,
        E
      );
      pts.push(eclipticToThree(xEcl, yEcl, zEcl, new THREE.Vector3()));
    }
    return pts;
  }

  if (id === 'jwst') {
    // Trace Earth's L2 halo track scaled to 1.01 AU
    const earthEl = JPL_ELEMENTS.earth!;
    const a = earthEl.a0 * 1.01;
    const e = earthEl.e0;
    const I = earthEl.I0 * DEG2RAD;
    const Omega = earthEl.Omega0 * DEG2RAD;
    const omega = (earthEl.varpi0 - earthEl.Omega0) * DEG2RAD;
    for (let i = 0; i < segments; i++) {
      const E = (i / segments) * Math.PI * 2;
      const { xEcl, yEcl, zEcl } = solveEccentricPlaneOnly(a, e, I, omega, Omega, E);
      const rAu = Math.hypot(xEcl, yEcl, zEcl);
      pts.push(scaleHeliocentricVectorToScene(xEcl, yEcl, zEcl, rAu, scaleMode, new THREE.Vector3()));
    }
    return pts;
  }

  let a: number;
  let e: number;
  let I: number;
  let omega: number;
  let Omega: number;

  if (id === 'halley' || id === 'parker') {
    const orb = id === 'halley' ? HALLEY_ORBIT : PARKER_ORBIT;
    a = orb.aAu;
    e = orb.e;
    I = orb.incDeg * DEG2RAD;
    omega = orb.omegaDeg * DEG2RAD;
    Omega = orb.OmegaDeg * DEG2RAD;
  } else {
    const el = JPL_ELEMENTS[id];
    if (!el) return pts;
    a = el.a0 + el.da * T;
    e = el.e0 + el.de * T;
    I = (el.I0 + el.dI * T) * DEG2RAD;
    const varpi = el.varpi0 + el.dvarpi * T;
    const Odeg = el.Omega0 + el.dOmega * T;
    Omega = Odeg * DEG2RAD;
    omega = (varpi - Odeg) * DEG2RAD;
  }

  for (let i = 0; i < segments; i++) {
    const E = (i / segments) * Math.PI * 2;
    const { xEcl, yEcl, zEcl } = solveEccentricPlaneOnly(a, e, I, omega, Omega, E);
    const rAu = Math.hypot(xEcl, yEcl, zEcl);
    pts.push(scaleHeliocentricVectorToScene(xEcl, yEcl, zEcl, rAu, scaleMode, new THREE.Vector3()));
  }
  return pts;
}

function solveEccentricPlaneOnly(
  a: number,
  e: number,
  incRad: number,
  omegaRad: number,
  OmegaRad: number,
  E: number
): { xEcl: number; yEcl: number; zEcl: number } {
  const xOrb = a * (Math.cos(E) - e);
  const yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(OmegaRad);
  const sinO = Math.sin(OmegaRad);
  const cosI = Math.cos(incRad);
  const sinI = Math.sin(incRad);

  const xEcl =
    (cosW * cosO - sinW * sinO * cosI) * xOrb +
    (-sinW * cosO - cosW * sinO * cosI) * yOrb;
  const yEcl =
    (cosW * sinO + sinW * cosO * cosI) * xOrb +
    (-sinW * sinO + cosW * cosO * cosI) * yOrb;
  const zEcl = sinW * sinI * xOrb + cosW * sinI * yOrb;

  return { xEcl, yEcl, zEcl };
}

/**
 * Computes analytical Hohmann transfer orbit parameters from Earth (r1) to target planet (r2).
 */
export function computeHohmannTransferPlan(
  targetId: HohmannTargetId,
  timestampMs: number
): HohmannTransferPlan {
  const names: Record<HohmannTargetId, string> = {
    venus: 'Venus',
    mars: 'Mars',
    jupiter: 'Jupiter',
    saturn: 'Saturn',
  };

  const earth = computeBodyEphemeris('earth', timestampMs, 'overview');
  const target = computeBodyEphemeris(targetId, timestampMs, 'overview');

  const r1 = earth.distanceAu;
  const r2 = target.distanceAu;
  const aT = (r1 + r2) * 0.5;
  const eT = Math.abs(r2 - r1) / (r1 + r2);

  // Heliocentric circular velocities & transfer velocities (v_earth = 29.7847 km/s)
  const vEarth = 29.7847 / Math.sqrt(r1);
  const vTarget = 29.7847 / Math.sqrt(r2);
  const vTransferDep = 29.7847 * Math.sqrt(2 / r1 - 1 / aT);
  const vTransferArr = 29.7847 * Math.sqrt(2 / r2 - 1 / aT);

  const dv1 = Math.abs(vTransferDep - vEarth);
  const dv2 = Math.abs(vTarget - vTransferArr);
  const flightDays = 0.5 * 365.25 * Math.pow(aT, 1.5);

  const targetPeriodDays = 365.25 * Math.pow(r2, 1.5);
  const targetTravelDeg = (flightDays / targetPeriodDays) * 360;
  const requiredPhaseDeg = wrapSignedDeg(180 - targetTravelDeg);

  const departureLonRad = earth.eclipticLonDeg * DEG2RAD;
  const arrivalLonRad = departureLonRad + Math.PI;

  return {
    targetId,
    targetName: names[targetId],
    departureAu: r1,
    arrivalAu: r2,
    transferSemiMajorAu: aT,
    eccentricity: eT,
    flightDays,
    deltaV1KmS: dv1,
    deltaV2KmS: dv2,
    totalDeltaVKmS: dv1 + dv2,
    requiredPhaseDeg,
    departureLonRad,
    arrivalLonRad,
  };
}

/**
 * Samples points along the 180-degree Hohmann transfer arc (half-ellipse) in scene coordinates.
 */
export function sampleHohmannArcPoints(
  plan: HohmannTransferPlan,
  scaleMode: ScaleMode,
  segments = 96
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const isOutbound = plan.arrivalAu >= plan.departureAu;
  // Perihelion angle: departure longitude for outbound, arrival longitude for inbound
  const periLon = isOutbound ? plan.departureLonRad : plan.arrivalLonRad;
  const startNu = isOutbound ? 0 : Math.PI;
  const endNu = isOutbound ? Math.PI : Math.PI * 2;
  const p = plan.transferSemiMajorAu * (1 - plan.eccentricity * plan.eccentricity);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const nu = startNu + (endNu - startNu) * t;
    const rAu = p / (1 + plan.eccentricity * Math.cos(nu));
    const lon = periLon + nu;
    const xEcl = rAu * Math.cos(lon);
    const yEcl = rAu * Math.sin(lon);
    pts.push(scaleHeliocentricVectorToScene(xEcl, yEcl, 0, rAu, scaleMode, new THREE.Vector3()));
  }
  return pts;
}

/**
 * Computes instantaneous position & tangent heading of the Hohmann spacecraft at normalized progress u in [0, 1].
 */
export function evaluateHohmannProbePose(
  plan: HohmannTransferPlan,
  progress: number,
  scaleMode: ScaleMode,
  outPos: THREE.Vector3,
  outForward: THREE.Vector3
) {
  const isOutbound = plan.arrivalAu >= plan.departureAu;
  const periLon = isOutbound ? plan.departureLonRad : plan.arrivalLonRad;
  const startNu = isOutbound ? 0 : Math.PI;
  const endNu = isOutbound ? Math.PI : Math.PI * 2;
  const p = plan.transferSemiMajorAu * (1 - plan.eccentricity * plan.eccentricity);

  const sampleAt = (u: number, target: THREE.Vector3) => {
    const nu = startNu + (endNu - startNu) * THREE.MathUtils.clamp(u, 0, 1);
    const rAu = p / (1 + plan.eccentricity * Math.cos(nu));
    const lon = periLon + nu;
    const xEcl = rAu * Math.cos(lon);
    const yEcl = rAu * Math.sin(lon);
    scaleHeliocentricVectorToScene(xEcl, yEcl, 0, rAu, scaleMode, target);
  };

  sampleAt(progress, outPos);
  sampleAt(Math.min(1, progress + 0.015), outForward);
  if (progress > 0.98) {
    sampleAt(progress - 0.015, _tmpEarthVis);
    outForward.copy(outPos).sub(_tmpEarthVis).normalize();
  } else {
    outForward.sub(outPos).normalize();
  }
}

export function computeEarthRotationRad(timestampMs: number): number {
  const jd = dateToJulianDate(timestampMs);
  const d = jd - 2451545.0;
  const gmstDeg = normalizeDeg(280.46061837 + 360.98564736629 * d);
  return gmstDeg * DEG2RAD;
}

const UTC_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatUtcTimestamp(timestampMs: number): string {
  const dt = new Date(timestampMs);
  const mon = UTC_MONTHS[dt.getUTCMonth()] ?? 'Jan';
  const day = String(dt.getUTCDate()).padStart(2, '0');
  const yr = dt.getUTCFullYear();
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const mm = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${mon} ${day}, ${yr} · ${hh}:${mm} UTC`;
}
