import * as THREE from 'three';
import type { PlanetConfig, PlanetId, SurfaceTelemetry } from '../types.ts';

interface SurfaceBiomeStyle {
  isAerostat: boolean;
  hasAtmosphere: boolean;
  skyZenith: string;
  skyHorizon: string;
  sunTint: string;
  sunElevationDeg: number;
  fogDensity: number;
  groundPrimary: string;
  groundSecondary: string;
  groundRoughness: number;
  propColorA: string;
  propColorB: string;
  liquidColor?: string;
  liquidLevel?: number;
  lavaGlow?: string;
  companionBody?: {
    color: string;
    bandColor: string;
    angularRadiusDeg: number;
    elevationDeg: number;
    azimuthDeg: number;
    hasRings?: boolean;
  };
}

const BIOME_STYLES: Partial<Record<PlanetId, SurfaceBiomeStyle>> = {
  mercury: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#010104',
    skyHorizon: '#06070c',
    sunTint: '#fffdf2',
    sunElevationDeg: 18,
    fogDensity: 0.0018,
    groundPrimary: '#8a867e',
    groundSecondary: '#46433e',
    groundRoughness: 0.91,
    propColorA: '#68645e',
    propColorB: '#a6a097',
  },
  venus: {
    isAerostat: false,
    hasAtmosphere: true,
    skyZenith: '#b46924',
    skyHorizon: '#eab364',
    sunTint: '#fde68a',
    sunElevationDeg: 35,
    fogDensity: 0.024,
    groundPrimary: '#5c3c24',
    groundSecondary: '#362115',
    groundRoughness: 0.88,
    propColorA: '#3d281a',
    propColorB: '#6d472b',
    lavaGlow: '#ea580c',
  },
  earth: {
    isAerostat: false,
    hasAtmosphere: true,
    skyZenith: '#1d63b8',
    skyHorizon: '#9ad0f5',
    sunTint: '#fff9e6',
    sunElevationDeg: 34,
    fogDensity: 0.0085,
    groundPrimary: '#3c6e47',
    groundSecondary: '#8c7a5b',
    groundRoughness: 0.86,
    propColorA: '#64748b',
    propColorB: '#475569',
    liquidColor: '#0e5b8a',
    liquidLevel: -0.45,
    companionBody: {
      color: '#cbd5e1',
      bandColor: '#94a3b8',
      angularRadiusDeg: 1.8,
      elevationDeg: 42,
      azimuthDeg: -48,
    },
  },
  moon: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#010205',
    skyHorizon: '#060911',
    sunTint: '#ffffff',
    sunElevationDeg: 24,
    fogDensity: 0.003,
    groundPrimary: '#9498a1',
    groundSecondary: '#585c66',
    groundRoughness: 0.96,
    propColorA: '#7a7e87',
    propColorB: '#aeb3bd',
    companionBody: {
      color: '#38bdf8',
      bandColor: '#22c55e',
      angularRadiusDeg: 4.5,
      elevationDeg: 36,
      azimuthDeg: 32,
    },
  },
  mars: {
    isAerostat: false,
    hasAtmosphere: true,
    skyZenith: '#8c4b32',
    skyHorizon: '#d98a5b',
    sunTint: '#bae6fd', // Martian blue-tinted halo around sun
    sunElevationDeg: 22,
    fogDensity: 0.015,
    groundPrimary: '#b55633',
    groundSecondary: '#73311c',
    groundRoughness: 0.92,
    propColorA: '#6b3524',
    propColorB: '#9e4c30',
  },
  io: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#020206',
    skyHorizon: '#140e07',
    sunTint: '#fff5d6',
    sunElevationDeg: 20,
    fogDensity: 0.004,
    groundPrimary: '#d9b53b',
    groundSecondary: '#7c4316',
    groundRoughness: 0.9,
    propColorA: '#573618',
    propColorB: '#caa433',
    lavaGlow: '#f97316',
    companionBody: {
      color: '#e5b887',
      bandColor: '#b9693d',
      angularRadiusDeg: 13.5,
      elevationDeg: 30,
      azimuthDeg: 26,
    },
  },
  europa: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#010308',
    skyHorizon: '#091221',
    sunTint: '#f8fafc',
    sunElevationDeg: 21,
    fogDensity: 0.004,
    groundPrimary: '#d9e3ec',
    groundSecondary: '#9c6e58',
    groundRoughness: 0.48,
    propColorA: '#cbd5e1',
    propColorB: '#bae6fd',
    companionBody: {
      color: '#e5b887',
      bandColor: '#b9693d',
      angularRadiusDeg: 9.2,
      elevationDeg: 32,
      azimuthDeg: 22,
    },
  },
  ganymede: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#020307',
    skyHorizon: '#0a0d14',
    sunTint: '#f8fafc',
    sunElevationDeg: 23,
    fogDensity: 0.0035,
    groundPrimary: '#8d8b86',
    groundSecondary: '#54514b',
    groundRoughness: 0.88,
    propColorA: '#78716c',
    propColorB: '#a8a29e',
    companionBody: {
      color: '#e5b887',
      bandColor: '#b9693d',
      angularRadiusDeg: 6.2,
      elevationDeg: 34,
      azimuthDeg: -24,
    },
  },
  callisto: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#010206',
    skyHorizon: '#07090f',
    sunTint: '#f8fafc',
    sunElevationDeg: 25,
    fogDensity: 0.0035,
    groundPrimary: '#524d4a',
    groundSecondary: '#332f2c',
    groundRoughness: 0.94,
    propColorA: '#44403c',
    propColorB: '#94a3b8',
    companionBody: {
      color: '#e5b887',
      bandColor: '#b9693d',
      angularRadiusDeg: 4.1,
      elevationDeg: 31,
      azimuthDeg: 35,
    },
  },
  enceladus: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#010308',
    skyHorizon: '#0b1524',
    sunTint: '#ffffff',
    sunElevationDeg: 18,
    fogDensity: 0.004,
    groundPrimary: '#eef6fc',
    groundSecondary: '#86c6ea',
    groundRoughness: 0.34,
    propColorA: '#e0f2fe',
    propColorB: '#bae6fd',
    companionBody: {
      color: '#ebd49d',
      bandColor: '#c7a467',
      angularRadiusDeg: 14.5,
      elevationDeg: 28,
      azimuthDeg: 20,
      hasRings: true,
    },
  },
  titan: {
    isAerostat: false,
    hasAtmosphere: true,
    skyZenith: '#9e5c1a',
    skyHorizon: '#e29d47',
    sunTint: '#fed7aa',
    sunElevationDeg: 24,
    fogDensity: 0.026,
    groundPrimary: '#945b25',
    groundSecondary: '#593414',
    groundRoughness: 0.85,
    propColorA: '#6b421c',
    propColorB: '#b47435',
    liquidColor: '#1f160d',
    liquidLevel: -0.38,
    companionBody: {
      color: '#ebd49d',
      bandColor: '#c7a467',
      angularRadiusDeg: 5.0,
      elevationDeg: 34,
      azimuthDeg: -30,
      hasRings: true,
    },
  },
  pluto: {
    isAerostat: false,
    hasAtmosphere: true,
    skyZenith: '#03060f',
    skyHorizon: '#2a4569',
    sunTint: '#e0f2fe',
    sunElevationDeg: 16,
    fogDensity: 0.006,
    groundPrimary: '#d8c5b2',
    groundSecondary: '#7e5645',
    groundRoughness: 0.72,
    propColorA: '#9a745f',
    propColorB: '#e5d5c5',
    companionBody: {
      color: '#9ca3af',
      bandColor: '#6b4e42',
      angularRadiusDeg: 9.8,
      elevationDeg: 38,
      azimuthDeg: 26,
    },
  },
  charon: {
    isAerostat: false,
    hasAtmosphere: false,
    skyZenith: '#010205',
    skyHorizon: '#06080f',
    sunTint: '#f8fafc',
    sunElevationDeg: 18,
    fogDensity: 0.003,
    groundPrimary: '#787370',
    groundSecondary: '#5c3c34',
    groundRoughness: 0.92,
    propColorA: '#57534e',
    propColorB: '#a8a29e',
    companionBody: {
      color: '#d6c2ae',
      bandColor: '#8d5b48',
      angularRadiusDeg: 15.0,
      elevationDeg: 36,
      azimuthDeg: -22,
    },
  },
  jupiter: {
    isAerostat: true,
    hasAtmosphere: true,
    skyZenith: '#613c24',
    skyHorizon: '#d99e66',
    sunTint: '#fff3db',
    sunElevationDeg: 26,
    fogDensity: 0.018,
    groundPrimary: '#c78c56',
    groundSecondary: '#8c4b27',
    groundRoughness: 0.85,
    propColorA: '#e8c499',
    propColorB: '#b86839',
  },
  saturn: {
    isAerostat: true,
    hasAtmosphere: true,
    skyZenith: '#786239',
    skyHorizon: '#e5cc8e',
    sunTint: '#fef3c7',
    sunElevationDeg: 24,
    fogDensity: 0.016,
    groundPrimary: '#d9be7f',
    groundSecondary: '#9c834c',
    groundRoughness: 0.82,
    propColorA: '#f2dea8',
    propColorB: '#b89a5c',
  },
  uranus: {
    isAerostat: true,
    hasAtmosphere: true,
    skyZenith: '#1a6875',
    skyHorizon: '#7de0ea',
    sunTint: '#e0f7fa',
    sunElevationDeg: 22,
    fogDensity: 0.017,
    groundPrimary: '#63d2de',
    groundSecondary: '#2d8f9e',
    groundRoughness: 0.78,
    propColorA: '#9ef2f9',
    propColorB: '#4bb8c9',
  },
  neptune: {
    isAerostat: true,
    hasAtmosphere: true,
    skyZenith: '#112c70',
    skyHorizon: '#4f89f5',
    sunTint: '#dbeafe',
    sunElevationDeg: 18,
    fogDensity: 0.017,
    groundPrimary: '#3669d4',
    groundSecondary: '#1c3e91',
    groundRoughness: 0.78,
    propColorA: '#70a5ff',
    propColorB: '#2852b8',
  },
};

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function hash2(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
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

function fbm2(x: number, z: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let maxA = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise2(x * freq, z * freq);
    maxA += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return maxA > 0 ? val / maxA : 0;
}

function parseGravityMs2(label: string): number {
  const m = /([\d.]+)\s*m\/s/.exec(label);
  if (!m) return 9.81;
  const parsed = Number(m[1]);
  return Number.isFinite(parsed) && parsed > 0.05 ? parsed : 0.4;
}

export function canWalkOnBody(cfg: PlanetConfig): boolean {
  return cfg.kind !== 'star' && cfg.kind !== 'spacecraft' && cfg.kind !== 'comet';
}

export class SurfaceWalkerScene {
  readonly group = new THREE.Group();
  private domElement: HTMLElement;
  private ownedResources: Array<{ dispose: () => void }> = [];

  private activeConfig: PlanetConfig | null = null;
  private activeStyle: SurfaceBiomeStyle | null = null;
  private activeGravity = 9.81;

  private playerPos = new THREE.Vector3(0, 1.7, 5);
  private playerVelY = 0;
  private grounded = true;
  private yaw = 0;
  private pitch = 0.06;
  private walkBobPhase = 0;

  private keysPressed = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualSprint = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activePointerId: number | null = null;

  private cloudDeckMeshes: THREE.Mesh[] = [];
  private skyCloudsMesh?: THREE.InstancedMesh;
  private skyDomeMat?: THREE.ShaderMaterial;
  private waterShaderMat?: THREE.ShaderMaterial;
  private lavaShaderMat?: THREE.ShaderMaterial;
  private beaconMat?: THREE.MeshStandardMaterial;
  private solarWingMesh?: THREE.Mesh;
  private ambientMotes?: THREE.Points;
  private geyserPoints?: THREE.Points;
  private geyserVel?: Float32Array;
  private elapsed = 0;
  private eyeHeight = 1.72;
  private transitionActive = false;
  private exitStartY = 1.72;
  private exitStartPitch = 0.06;

  constructor(domElement: HTMLElement) {
    this.domElement = domElement;
    this.group.name = 'SurfaceWalkerRoot';
    this.group.visible = false;
    this.bindInput();
  }

  private bindInput() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private isInsideUi(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('[data-ui-overlay="true"]'));
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.group.visible) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const key = e.code;
    this.keysPressed.add(key);
    if (key === 'Space') {
      e.preventDefault();
      this.jump();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (!this.group.visible || this.isInsideUi(e.target)) return;
    if (this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    this.draggingLook = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.group.visible || !this.draggingLook || e.pointerId !== this.activePointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = e.pointerType === 'touch' ? 0.0058 : 0.0042;
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.25, 1.38);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.activePointerId) {
      this.activePointerId = null;
      this.draggingLook = false;
    }
  };

  setVirtualMove(x: number, y: number) {
    this.virtualMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.virtualMoveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  setVirtualSprint(sprinting: boolean) {
    this.virtualSprint = sprinting;
  }

  jump() {
    if (!this.group.visible || !this.grounded) return;
    // Scale jump impulse gently for extreme low-g worlds while keeping real gravity feel
    const effG = Math.max(1.2, Math.min(25, this.activeGravity));
    const impulse = Math.sqrt(2 * effG * (this.activeGravity < 3 ? 1.85 : 1.15));
    this.playerVelY = impulse;
    this.grounded = false;
  }

  isAerostatActive(): boolean {
    return Boolean(this.activeStyle?.isAerostat);
  }

  setTransitionActive(active: boolean, isExit = false) {
    this.transitionActive = active;
    if (active && isExit) {
      this.exitStartY = this.playerPos.y;
      this.exitStartPitch = this.pitch;
    }
  }

  enter(cfg: PlanetConfig): THREE.FogExp2 | null {
    this.clearScene();
    this.activeConfig = cfg;
    const style = BIOME_STYLES[cfg.id] ?? BIOME_STYLES.mars!;
    this.activeStyle = style;
    this.activeGravity = parseGravityMs2(cfg.telemetry.gravity);

    this.group.visible = true;
    this.yaw = 0;
    this.pitch = 0.08;
    this.playerVelY = 0;
    this.grounded = true;
    this.keysPressed.clear();
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.virtualSprint = false;

    this.buildSkyAndSun(style, cfg);
    this.buildLighting(style, cfg.id === 'mercury');
    if (style.hasAtmosphere || style.isAerostat) {
      this.buildSkyClouds(style);
    }
    this.buildAmbientMotes(style, cfg);

    if (style.isAerostat) {
      this.buildAerostatDeck(style, cfg);
      this.playerPos.set(0, this.eyeHeight, 2.8);
    } else {
      this.buildTerrainWorld(style, cfg);
      const startY = this.groundHeightAt(0, 6) + this.eyeHeight;
      this.playerPos.set(0, startY, 6);
    }

    return new THREE.FogExp2(style.skyHorizon, style.fogDensity);
  }

  private buildSkyClouds(style: SurfaceBiomeStyle) {
    const cloudCount = 54;
    const geo = new THREE.SphereGeometry(1, 10, 8);
    // Sculpt organic flattened cloud puff silhouette
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const lump = 0.82 + 0.28 * Math.sin(vx * 3.1 + vz * 2.4) * Math.cos(vy * 2.8);
      pos.setXYZ(i, vx * lump, (vy < 0 ? vy * 0.45 : vy * 0.72) * lump, vz * lump);
    }
    geo.computeVertexNormals();

    const col = new THREE.Color(style.skyHorizon).lerp(new THREE.Color('#ffffff'), 0.62);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: new THREE.Color(style.skyHorizon).multiplyScalar(0.18),
      roughness: 0.94,
      metalness: 0.0,
      transparent: true,
      opacity: style.isAerostat ? 0.46 : 0.36,
      depthWrite: false,
    });
    const inst = new THREE.InstancedMesh(geo, mat, cloudCount);
    for (let i = 0; i < cloudCount; i++) {
      const ringT = i / cloudCount;
      const angle = ringT * Math.PI * 10 + hash2(i, 2.1) * 0.8;
      const radius = 8 + hash2(i, 5.7) * 58;
      const y = 14 + hash2(i, 8.3) * 24;
      _dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      const sx = 4.2 + hash2(i, 3.4) * 7.2;
      const sy = 1.3 + hash2(i, 4.9) * 2.1;
      const sz = 3.4 + hash2(i, 7.2) * 5.8;
      _dummy.scale.set(sx, sy, sz);
      _dummy.rotation.set(0, hash2(i, 9.1) * Math.PI, 0);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
    this.skyCloudsMesh = inst;
    this.ownedResources.push(geo, mat);
  }

  private buildAmbientMotes(style: SurfaceBiomeStyle, cfg: PlanetConfig) {
    const count = style.hasAtmosphere || style.isAerostat ? 200 : 80;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (hash2(i, 1.1) - 0.5) * 44;
      positions[i * 3 + 1] = hash2(i, 2.9) * 14 + 0.3;
      positions[i * 3 + 2] = (hash2(i, 4.3) - 0.5) * 44;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const moteColor =
      cfg.id === 'earth'
        ? '#e0f2fe'
        : cfg.id === 'mars'
          ? '#fdba74'
          : cfg.id === 'io'
            ? '#fb923c'
            : cfg.id === 'enceladus' || cfg.id === 'europa' || cfg.id === 'pluto'
              ? '#bae6fd'
              : style.propColorA;
    const mat = new THREE.PointsMaterial({
      color: moteColor,
      size: style.hasAtmosphere ? 0.085 : 0.06,
      transparent: true,
      opacity: style.hasAtmosphere ? 0.55 : 0.35,
      depthWrite: false,
    });
    this.ambientMotes = new THREE.Points(geo, mat);
    this.ambientMotes.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.group.add(this.ambientMotes);
    this.ownedResources.push(geo, mat);
  }

  exit() {
    this.group.visible = false;
    this.keysPressed.clear();
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.clearScene();
    this.activeConfig = null;
    this.activeStyle = null;
  }

  groundHeightAt(x: number, z: number): number {
    if (!this.activeConfig || !this.activeStyle) return 0;
    if (this.activeStyle.isAerostat) {
      return 0;
    }

    const id = this.activeConfig.id;
    // Keep landing pad flat around (0, 0)
    const padDist = Math.hypot(x, z);
    const padBlend = THREE.MathUtils.smoothstep(padDist, 3.8, 8.5);

    let h = 0;
    if (id === 'mercury') {
      const micro = (fbm2(x * 0.065 + 3.1, z * 0.065 + 7.4, 4) - 0.5) * 2.6;
      // Wide terraced crater ahead of landing pad with rugged central peak uplift
      const dMain = Math.hypot(x - 0, z + 30) / 31;
      let mainCrater = 0;
      if (dMain < 1.38) {
        if (dMain < 0.86) {
          const wallStep = Math.sin(dMain * Math.PI * 6.0) * 0.22 * THREE.MathUtils.smoothstep(dMain, 0.48, 0.84);
          mainCrater = -4.2 * (1 - Math.pow(dMain / 0.86, 2.2)) + wallStep;
          // Central peak mountain inside crater center
          if (dMain < 0.28) {
            const peakT = 1 - dMain / 0.28;
            mainCrater += Math.pow(peakT, 1.65) * 4.4;
          }
        } else {
          mainCrater = Math.exp(-Math.pow((dMain - 0.95) / 0.14, 2)) * 2.15;
        }
      }
      // Discovery Rupes-style curved tectonic lobate fault scarp along western flank
      const scarpLine = x + Math.sin(z * 0.055) * 6.5 + 17.5;
      const scarp = (1 - THREE.MathUtils.smoothstep(scarpLine, -2.5, 2.5)) * 3.6;

      const craterB = this.craterOffset(x, z, 26, -12, 10.5, 2.3);
      const craterC = this.craterOffset(x, z, -20, 21, 8.5, 1.8);
      h = micro + mainCrater + scarp + craterB + craterC;
    } else if (id === 'moon' || id === 'callisto' || id === 'ganymede' || id === 'charon') {
      const base = (fbm2(x * 0.055 + 3.1, z * 0.055 + 7.4, 4) - 0.5) * 4.5;
      // Deterministic impact craters
      const craterA = this.craterOffset(x, z, -18, -14, 9.5, 2.4);
      const craterB = this.craterOffset(x, z, 22, -26, 13.0, 3.1);
      const craterC = this.craterOffset(x, z, -12, 24, 6.5, 1.5);
      h = base + craterA + craterB + craterC;
    } else if (id === 'mars') {
      const dune = Math.sin(x * 0.16 + fbm2(x * 0.06, z * 0.06, 3) * 3.2) * 0.75;
      const ridge = (fbm2(x * 0.04 + 12, z * 0.04 + 5, 4) - 0.48) * 9.5;
      h = dune + ridge;
    } else if (id === 'earth') {
      const hill = (fbm2(x * 0.038 + 4, z * 0.038 + 9, 4) - 0.42) * 7.2;
      const detail = (fbm2(x * 0.18, z * 0.18, 3) - 0.5) * 0.65;
      h = hill + detail;
    } else if (id === 'europa' || id === 'enceladus') {
      const ice = (fbm2(x * 0.07 + 2, z * 0.07 + 8, 4) - 0.5) * 2.8;
      const ridgeLine = Math.abs(Math.sin(x * 0.11 + z * 0.07 + ice)) < 0.16 ? 1.1 : 0;
      h = ice + ridgeLine;
    } else if (id === 'titan') {
      const dunes = (fbm2(x * 0.05 + 9, z * 0.05 + 2, 4) - 0.44) * 5.2;
      const basin = z < -12 ? -(Math.min(1, (-12 - z) / 16) * 2.1) : 0;
      h = dunes + basin;
    } else if (id === 'pluto') {
      // Smooth Sputnik Planitia glacier flat in front, jagged water-ice mountains in distance
      const mtnMask = THREE.MathUtils.smoothstep(padDist, 18, 48);
      const peaks = Math.pow(fbm2(x * 0.06 + 1, z * 0.06 + 6, 4), 1.6) * 14.0 * mtnMask;
      const polygonCell = Math.sin(x * 0.35) * Math.sin(z * 0.35) * 0.08;
      h = peaks + polygonCell;
    } else {
      // Venus / Io volcanic plains
      const hill = (fbm2(x * 0.055 + 6, z * 0.055 + 11, 4) - 0.5) * 6.0;
      const caldera = this.craterOffset(x, z, 14, -18, 8.5, 2.3);
      h = hill + caldera;
    }

    return h * padBlend;
  }

  private craterOffset(
    x: number,
    z: number,
    cx: number,
    cz: number,
    radius: number,
    depth: number
  ): number {
    const d = Math.hypot(x - cx, z - cz) / radius;
    if (d > 1.45) return 0;
    if (d < 0.85) {
      return -depth * (1 - (d / 0.85) * (d / 0.85));
    }
    const rim = Math.exp(-Math.pow((d - 0.96) / 0.16, 2));
    return rim * depth * 0.32;
  }

  private buildSkyAndSun(style: SurfaceBiomeStyle, cfg: PlanetConfig) {
    const skyGeo = new THREE.SphereGeometry(260, 40, 28);
    const sunElev = THREE.MathUtils.degToRad(style.sunElevationDeg);
    const sunAzim = THREE.MathUtils.degToRad(-28);
    const sunDir = new THREE.Vector3(
      Math.cos(sunElev) * Math.sin(sunAzim),
      Math.sin(sunElev),
      -Math.cos(sunElev) * Math.cos(sunAzim)
    ).normalize();

    const cloudTint =
      cfg.id === 'earth'
        ? '#f8fafc'
        : cfg.id === 'mars'
          ? '#eab08a'
          : cfg.id === 'titan'
            ? '#f5bd6c'
            : style.skyHorizon;

    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uZenith: { value: new THREE.Color(style.skyZenith) },
        uHorizon: { value: new THREE.Color(style.skyHorizon) },
        uCloudTint: { value: new THREE.Color(cloudTint) },
        uSunDir: { value: sunDir },
        uSunTint: { value: new THREE.Color(style.sunTint) },
        uHasAtmo: { value: style.hasAtmosphere ? 1.0 : 0.0 },
        uCloudAmount: { value: cfg.id === 'mars' ? 0.36 : style.hasAtmosphere ? 0.72 : 0.0 },
        uSunDiscScale: {
          value:
            cfg.id === 'mercury'
              ? 0.088
              : Math.max(0.014, 0.042 / Math.max(0.38, cfg.semiMajorAxisAu ** 0.38)),
        },
        uSolarCorona: { value: cfg.id === 'mercury' ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uCloudTint;
        uniform vec3 uSunDir;
        uniform vec3 uSunTint;
        uniform float uHasAtmo;
        uniform float uCloudAmount;
        uniform float uSunDiscScale;
        uniform float uSolarCorona;
        varying vec3 vDir;

        float hash31(vec3 p) {
          return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
        }

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbmCloud(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * noise2(p);
            p = p * 2.07 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return s;
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 sky = mix(uHorizon, uZenith, pow(h, 0.58));

          // Crisp stars on airless worlds & thin high-altitude worlds
          float starField = step(0.9968, hash31(floor(d * 310.0)));
          float starVis = (1.0 - uHasAtmo * 0.88) * smoothstep(0.02, 0.28, h);
          sky += vec3(0.88, 0.93, 1.0) * starField * starVis * 0.95;

          // Sun disc + blazing 0.39 AU Mercury solar corona streamers
          vec3 sDir = normalize(uSunDir);
          float sunDot = max(0.0, dot(d, sDir));
          float disc = smoothstep(1.0 - uSunDiscScale * 0.14, 1.0 - uSunDiscScale * 0.04, sunDot);
          float halo = pow(sunDot, mix(48.0, 14.0, uHasAtmo)) * mix(0.28, 0.65, uHasAtmo);
          if (uSolarCorona > 0.5) {
            vec3 sRight = normalize(cross(vec3(0.0, 1.0, 0.0), sDir));
            vec3 sUp = cross(sDir, sRight);
            float rayAng = atan(dot(d, sUp), dot(d, sRight));
            float streamers = 0.72 + 0.28 * sin(rayAng * 6.0 + uTime * 0.15) * cos(rayAng * 4.0);
            float innerCorona = pow(sunDot, 16.0) * 0.95 * streamers;
            float outerCorona = pow(sunDot, 5.5) * 0.28;
            sky += vec3(1.0, 0.84, 0.55) * (innerCorona + outerCorona);
          }
          sky += uSunTint * (disc * 2.25 + halo * 0.85);

          // Procedural drifting high-altitude volumetric-style cloud canopy
          if (uCloudAmount > 0.01 && h > 0.02) {
            vec2 skyPlaneUv = d.xz / (h + 0.18);
            vec2 drift = vec2(uTime * 0.022, uTime * 0.008);
            float c1 = fbmCloud(skyPlaneUv * 0.85 + drift);
            float c2 = fbmCloud(skyPlaneUv * 1.9 - drift * 0.6 + vec2(c1 * 0.7));
            float density = smoothstep(0.42, 0.78, c1 * 0.65 + c2 * 0.45) * uCloudAmount;
            float horizonMask = smoothstep(0.02, 0.22, h);
            float silverLining = pow(sunDot, 5.0) * 0.55;
            vec3 cloudShade = mix(uCloudTint * 0.72, uCloudTint * 1.08 + uSunTint * silverLining, c2);
            sky = mix(sky, cloudShade, density * horizonMask * 0.82);
          }

          gl_FragColor = vec4(sky, 1.0);
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyDomeMat = skyMat;

    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.group.add(skyMesh);
    this.ownedResources.push(skyGeo, skyMat);

    // Render parent/companion planet or Saturn rings in sky!
    if (style.companionBody) {
      const comp = style.companionBody;
      const compDist = 175;
      const elev = THREE.MathUtils.degToRad(comp.elevationDeg);
      const azim = THREE.MathUtils.degToRad(comp.azimuthDeg);
      const compRadius = Math.tan(THREE.MathUtils.degToRad(comp.angularRadiusDeg)) * compDist;

      const compGroup = new THREE.Group();
      compGroup.position.set(
        compDist * Math.cos(elev) * Math.sin(azim),
        compDist * Math.sin(elev),
        -compDist * Math.cos(elev) * Math.cos(azim)
      );

      const compGeo = new THREE.SphereGeometry(compRadius, 36, 28);
      const compMat = new THREE.ShaderMaterial({
        uniforms: {
          uColorA: { value: new THREE.Color(comp.color) },
          uColorB: { value: new THREE.Color(comp.bandColor) },
          uSunDir: { value: sunDir },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalDir;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vNormalDir = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform vec3 uSunDir;
          varying vec3 vNormalDir;
          varying vec2 vUv;
          void main() {
            float band = 0.5 + 0.5 * sin(vUv.y * 28.0);
            vec3 surf = mix(uColorA, uColorB, band * 0.55);
            float lit = smoothstep(-0.18, 0.45, dot(normalize(vNormalDir), normalize(uSunDir)));
            gl_FragColor = vec4(surf * (0.06 + 0.94 * lit), 1.0);
          }
        `,
      });
      const compMesh = new THREE.Mesh(compGeo, compMat);
      compGroup.add(compMesh);
      this.ownedResources.push(compGeo, compMat);

      if (comp.hasRings) {
        const ringGeo = new THREE.RingGeometry(compRadius * 1.3, compRadius * 2.25, 64);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xeed9a6,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.set(Math.PI * 0.42, 0.2, 0.25);
        compGroup.add(ringMesh);
        this.ownedResources.push(ringGeo, ringMat);
      }

      this.group.add(compGroup);
    }

    // Saturn's iconic rings arcing overhead when standing on Saturn's cloud deck
    if (cfg.id === 'saturn') {
      const archGeo = new THREE.TorusGeometry(190, 8.5, 6, 96, Math.PI * 1.15);
      const archMat = new THREE.MeshBasicMaterial({
        color: 0xf4dfb0,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.rotation.set(0.32, 0.15, -0.2);
      arch.position.set(0, -10, -25);
      this.group.add(arch);
      this.ownedResources.push(archGeo, archMat);
    }
  }

  private buildLighting(style: SurfaceBiomeStyle, isMercury = false) {
    const sunElev = THREE.MathUtils.degToRad(style.sunElevationDeg);
    const sunAzim = THREE.MathUtils.degToRad(-28);

    const keyLight = new THREE.DirectionalLight(
      style.sunTint,
      isMercury ? 3.45 : style.hasAtmosphere ? 2.4 : 2.9
    );
    keyLight.position.set(
      Math.cos(sunElev) * Math.sin(sunAzim) * 80,
      Math.sin(sunElev) * 80,
      -Math.cos(sunElev) * Math.cos(sunAzim) * 80
    );
    this.group.add(keyLight);

    const hemi = new THREE.HemisphereLight(
      style.skyHorizon,
      style.groundSecondary,
      isMercury ? 0.1 : style.hasAtmosphere ? 0.65 : 0.2
    );
    this.group.add(hemi);
  }

  private buildTerrainWorld(style: SurfaceBiomeStyle, cfg: PlanetConfig) {
    // 190m x 190m displaced planetary terrain mesh with vertex color blending
    const size = 190;
    const segs = 104;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c1 = new THREE.Color(style.groundPrimary);
    const c2 = new THREE.Color(style.groundSecondary);
    const cRim = new THREE.Color('#b8b2a8');
    const cIce = new THREE.Color('#9dd6f5');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.groundHeightAt(x, z);
      pos.setY(i, y);

      const n = fbm2(x * 0.14 + 4, z * 0.14 + 9, 3);
      const slopeBlend = THREE.MathUtils.clamp(0.45 + y * 0.09 + (n - 0.5) * 0.6, 0, 1);
      cTmp.copy(c2).lerp(c1, slopeBlend);
      if (cfg.id === 'mercury') {
        if (y > 1.3) {
          cTmp.lerp(cRim, THREE.MathUtils.clamp((y - 1.3) * 0.28, 0, 0.55));
        } else if (y < -2.65) {
          // Subtle permanently shadowed crater-floor water-ice frost glint
          const icePatch = THREE.MathUtils.smoothstep(n, 0.52, 0.8);
          cTmp.lerp(cIce, icePatch * 0.42);
        }
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: style.groundRoughness,
      metalness: 0.04,
      envMapIntensity: 0.25,
    });
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.group.add(terrain);
    this.ownedResources.push(geo, terrainMat);

    // Animated Earth ocean or Titan hydrocarbon lake plane
    if (style.liquidColor && style.liquidLevel !== undefined) {
      const sunElev = THREE.MathUtils.degToRad(style.sunElevationDeg);
      const sunAzim = THREE.MathUtils.degToRad(-28);
      const sunDir = new THREE.Vector3(
        Math.cos(sunElev) * Math.sin(sunAzim),
        Math.sin(sunElev),
        -Math.cos(sunElev) * Math.cos(sunAzim)
      ).normalize();

      const waterGeo = new THREE.PlaneGeometry(size, size, 1, 1);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(style.liquidColor) },
          uSkyColor: { value: new THREE.Color(style.skyHorizon) },
          uSunDir: { value: sunDir },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          uniform vec3 uSkyColor;
          uniform vec3 uSunDir;
          varying vec3 vWorldPos;

          void main() {
            vec2 p = vWorldPos.xz;
            float w1 = sin(p.x * 1.4 + uTime * 1.8) * cos(p.y * 1.2 - uTime * 1.4);
            float w2 = sin((p.x + p.y) * 2.9 - uTime * 2.4);
            vec3 N = normalize(vec3((w1 + w2 * 0.5) * 0.08, 1.0, (w1 - w2 * 0.5) * 0.08));
            vec3 V = normalize(cameraPosition - vWorldPos);
            float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
            vec3 H = normalize(normalize(uSunDir) + V);
            float glint = pow(max(dot(N, H), 0.0), 64.0) * 0.85;
            vec3 col = mix(uColor, uSkyColor, fresnel * 0.6) + vec3(1.0, 0.96, 0.88) * glint;
            gl_FragColor = vec4(col, 0.92);
            #include <colorspace_fragment>
          }
        `,
        transparent: true,
      });
      this.waterShaderMat = waterMat;
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.position.y = style.liquidLevel;
      this.group.add(water);
      this.ownedResources.push(waterGeo, waterMat);
    }

    // Animated volcanic lava pool in low caldera on Io / Venus
    if (style.lavaGlow) {
      const lavaGeo = new THREE.CircleGeometry(7.2, 32);
      lavaGeo.rotateX(-Math.PI / 2);
      const lavaMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(style.lavaGlow) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv * 6.0;
            float crack = sin(p.x * 2.2 + uTime * 0.8) * cos(p.y * 2.5 - uTime * 0.6);
            float pulse = 0.72 + 0.35 * sin(uTime * 2.4 + crack * 4.0);
            vec3 col = mix(vec3(0.18, 0.04, 0.01), uColor * 1.45, smoothstep(-0.3, 0.6, crack) * pulse);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      this.lavaShaderMat = lavaMat;
      const lava = new THREE.Mesh(lavaGeo, lavaMat);
      lava.position.set(14, this.groundHeightAt(14, -18) + 0.35, -18);
      this.group.add(lava);
      this.ownedResources.push(lavaGeo, lavaMat);
    }

    // Cryovolcanic geyser plumes on Enceladus
    if (cfg.id === 'enceladus') {
      const pCount = 260;
      const pPos = new Float32Array(pCount * 3);
      const pVel = new Float32Array(pCount);
      for (let i = 0; i < pCount; i++) {
        pPos[i * 3] = (Math.random() - 0.5) * 4.5 + 8;
        pPos[i * 3 + 1] = Math.random() * 24;
        pPos[i * 3 + 2] = (Math.random() - 0.5) * 4.5 - 16;
        pVel[i] = 3.5 + Math.random() * 4.5;
      }
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      const gMat = new THREE.PointsMaterial({
        color: 0xe0f2fe,
        size: 0.24,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      this.geyserPoints = new THREE.Points(gGeo, gMat);
      this.geyserVel = pVel;
      this.group.add(this.geyserPoints);
      this.ownedResources.push(gGeo, gMat);
    }

    // Instanced rocks / ice spires grounded cleanly on terrain
    const rockCount = 150;
    const rockGeo = new THREE.DodecahedronGeometry(0.55, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: Math.min(0.95, style.groundRoughness + 0.05),
      metalness: 0.04,
      envMapIntensity: 0.2,
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const colA = new THREE.Color(style.propColorA);
    const colB = new THREE.Color(style.propColorB);
    const colMix = new THREE.Color();

    for (let i = 0; i < rockCount; i++) {
      const a = hash2(i, 1.7) * Math.PI * 2;
      const r = 7.5 + hash2(i, 4.9) * 68;
      const rx = Math.cos(a) * r;
      const rz = Math.sin(a) * r;
      const ry = this.groundHeightAt(rx, rz);

      const s = 0.45 + hash2(i, 8.3) * 1.9;
      const sy = cfg.id === 'enceladus' || cfg.id === 'pluto' ? s * (1.2 + hash2(i, 3.1)) : s * (0.45 + hash2(i, 3.1) * 0.6);
      _dummy.position.set(rx, ry + sy * 0.24, rz);
      _dummy.rotation.set(hash2(i, 2.2) * 0.5, hash2(i, 5.5) * Math.PI * 2, 0);
      _dummy.scale.set(s, sy, s * (0.8 + hash2(i, 7.1) * 0.4));
      _dummy.updateMatrix();
      rocks.setMatrixAt(i, _dummy.matrix);

      colMix.copy(colA).lerp(colB, hash2(i, 9.4));
      rocks.setColorAt(i, colMix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.group.add(rocks);
    this.ownedResources.push(rockGeo, rockMat);

    // Composite 4-part Lander Landing Pad & Telemetry Beacon at origin
    this.buildLandingBeacon(style, cfg);
  }

  private buildLandingBeacon(style: SurfaceBiomeStyle, cfg: PlanetConfig) {
    const padGroup = new THREE.Group();
    const baseY = this.groundHeightAt(0, 0);
    padGroup.position.set(0, baseY, 0);

    const padGeo = new THREE.CylinderGeometry(2.8, 3.1, 0.16, 8);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.65,
      roughness: 0.45,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.y = 0.08;
    padGroup.add(pad);

    const mastGeo = new THREE.CylinderGeometry(0.06, 0.09, 2.4, 12);
    const mastMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.8,
      roughness: 0.25,
    });
    const mast = new THREE.Mesh(mastGeo, mastMat);
    mast.position.set(-1.6, 1.3, -1.4);
    padGroup.add(mast);

    const beaconGeo = new THREE.SphereGeometry(0.16, 16, 12);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: cfg.accentHex,
      emissive: cfg.accentHex,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    this.beaconMat = beaconMat;
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(-1.6, 2.55, -1.4);
    padGroup.add(beacon);

    const panelGeo = new THREE.BoxGeometry(1.1, 0.04, 0.55);
    const panelMat = new THREE.MeshStandardMaterial({
      color: style.hasAtmosphere ? 0x1d4ed8 : 0x0ea5e9,
      metalness: 0.78,
      roughness: 0.2,
    });
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.set(-1.6, 2.0, -1.4);
    panel.rotation.x = 0.45;
    this.solarWingMesh = panel;
    padGroup.add(panel);

    this.group.add(padGroup);
    this.ownedResources.push(padGeo, padMat, mastGeo, mastMat, beaconGeo, beaconMat, panelGeo, panelMat);
  }

  private buildAerostatDeck(style: SurfaceBiomeStyle, cfg: PlanetConfig) {
    // Multi-part Aerostat Sky Observatory Platform suspended in upper cloud deck
    const deckGroup = new THREE.Group();

    const deckGeo = new THREE.CylinderGeometry(6.8, 6.2, 0.35, 8);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.38,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = -0.18;
    deckGroup.add(deck);

    const trimGeo = new THREE.TorusGeometry(6.65, 0.08, 8, 8);
    trimGeo.rotateX(Math.PI / 2);
    const trimMat = new THREE.MeshStandardMaterial({
      color: cfg.accentHex,
      emissive: cfg.accentHex,
      emissiveIntensity: 0.65,
      metalness: 0.5,
      roughness: 0.3,
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.y = 0.04;
    deckGroup.add(trim);

    const railGeo = new THREE.TorusGeometry(6.5, 0.035, 8, 8);
    railGeo.rotateX(Math.PI / 2);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.88,
      roughness: 0.22,
    });
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.y = 1.05;
    deckGroup.add(rail);

    const postGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.05, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const post = new THREE.Mesh(postGeo, railMat);
      post.position.set(Math.cos(a) * 6.5, 0.52, Math.sin(a) * 6.5);
      deckGroup.add(post);
    }

    // Overhead hot-gas aerostat envelope + rigging pylon
    const balloonGeo = new THREE.SphereGeometry(7.2, 28, 20);
    balloonGeo.scale(1.25, 0.68, 1.25);
    const balloonMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.48,
      metalness: 0.15,
    });
    const balloon = new THREE.Mesh(balloonGeo, balloonMat);
    balloon.position.set(0, 14.5, 0);
    deckGroup.add(balloon);

    this.group.add(deckGroup);
    this.ownedResources.push(
      deckGeo,
      deckMat,
      trimGeo,
      trimMat,
      railGeo,
      railMat,
      postGeo,
      balloonGeo,
      balloonMat
    );

    // Lower & upper scrolling cloud-sea planes
    this.cloudDeckMeshes = [];
    for (const [yPos, radius, colHex, op] of [
      [-14, 210, style.groundPrimary, 0.94],
      [-7, 195, style.propColorA, 0.48],
      [28, 210, style.propColorB, 0.35],
    ] as Array<[number, number, string, number]>) {
      const cGeo = new THREE.PlaneGeometry(radius * 2, radius * 2, 24, 24);
      cGeo.rotateX(-Math.PI / 2);
      const pos = cGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        pos.setY(i, Math.sin(vx * 0.06) * Math.cos(vz * 0.06) * 2.4);
      }
      cGeo.computeVertexNormals();
      const cMat = new THREE.MeshStandardMaterial({
        color: colHex,
        roughness: 0.95,
        metalness: 0.0,
        transparent: true,
        opacity: op,
        side: THREE.DoubleSide,
      });
      const cMesh = new THREE.Mesh(cGeo, cMat);
      cMesh.position.y = yPos;
      this.group.add(cMesh);
      this.cloudDeckMeshes.push(cMesh);
      this.ownedResources.push(cGeo, cMat);
    }
  }

  updateTransition(
    dt: number,
    progress: number,
    direction: 'enter' | 'exit',
    camera: THREE.PerspectiveCamera,
    isXRPresenting: boolean,
    fog: THREE.FogExp2 | null
  ): SurfaceTelemetry | null {
    if (!this.group.visible || !this.activeConfig || !this.activeStyle) return null;
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;

    for (let i = 0; i < this.cloudDeckMeshes.length; i++) {
      const mesh = this.cloudDeckMeshes[i];
      if (!mesh) continue;
      const speed = i === 0 ? 1.4 : i === 1 ? 2.1 : -1.2;
      mesh.position.x = ((this.elapsed * speed) % 24) - 12;
    }
    if (this.skyCloudsMesh) {
      this.skyCloudsMesh.rotation.y += clampedDt * 0.025;
    }
    if (this.skyDomeMat) {
      this.skyDomeMat.uniforms.uTime.value = this.elapsed;
    }
    if (this.waterShaderMat) {
      this.waterShaderMat.uniforms.uTime.value = this.elapsed;
    }
    if (this.lavaShaderMat) {
      this.lavaShaderMat.uniforms.uTime.value = this.elapsed;
    }

    const groundFloor = this.groundHeightAt(this.playerPos.x, this.playerPos.z) + this.eyeHeight;
    let altOffset = 0;
    let shake = 0;

    if (direction === 'enter') {
      // Smooth cubic-out atmospheric descent from +42m through cloud deck onto landing pad
      const easeOut = 1 - Math.pow(1 - THREE.MathUtils.clamp(progress, 0, 1), 2.7);
      altOffset = (1 - easeOut) * 42;
      this.playerPos.y = groundFloor + altOffset;
      this.pitch = THREE.MathUtils.lerp(-0.46, 0.06, Math.min(1, easeOut * 1.15));
      shake = (1 - easeOut) * 0.14;
      if (fog) {
        const cloudBand = Math.exp(-Math.pow((progress - 0.18) / 0.28, 2));
        fog.density = this.activeStyle.fogDensity + cloudBand * 0.045;
      }
      if (!isXRPresenting) {
        camera.fov = THREE.MathUtils.lerp(72, 66, easeOut);
        camera.updateProjectionMatrix();
      }
    } else {
      // Accelerating thruster climb back through the clouds into space
      const p = THREE.MathUtils.clamp(progress, 0, 1);
      const easeIn = Math.pow(p, 2.1);
      altOffset = easeIn * 44;
      this.playerPos.y = this.exitStartY + altOffset;
      this.pitch = THREE.MathUtils.lerp(this.exitStartPitch, 0.72, Math.min(1, p * 1.25));
      shake = Math.sin(p * Math.PI) * 0.16;
      if (fog) {
        const cloudBand = Math.exp(-Math.pow((p - 0.62) / 0.3, 2));
        fog.density = this.activeStyle.fogDensity + cloudBand * 0.055;
      }
      if (!isXRPresenting) {
        camera.fov = THREE.MathUtils.lerp(66, 74, easeIn);
        camera.updateProjectionMatrix();
      }
    }

    if (!isXRPresenting) {
      const sx = Math.sin(this.elapsed * 31) * shake;
      const sy = Math.cos(this.elapsed * 27) * shake * 0.7;
      camera.position.set(this.playerPos.x + sx, this.playerPos.y + sy, this.playerPos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = this.yaw;
      camera.rotation.x = this.pitch;
      camera.rotation.z = 0;
    }

    const headingDeg = (((-THREE.MathUtils.radToDeg(this.yaw) % 360) + 360) % 360);
    const labelPrefix = direction === 'enter' ? 'Descending through clouds' : 'Ascending to orbit';
    return {
      bodyId: this.activeConfig.id,
      bodyName: this.activeConfig.name,
      isAerostat: this.activeStyle.isAerostat,
      gravityMs2: this.activeGravity,
      elevationM: Math.max(0, this.playerPos.y - this.eyeHeight),
      headingDeg,
      grounded: false,
      transitionPhase: direction === 'enter' ? 'entering' : 'exiting',
      transitionLabel: `${this.activeConfig.name} · ${labelPrefix} (${Math.round(this.playerPos.y - this.eyeHeight)}m)`,
    };
  }

  update(dt: number, camera: THREE.PerspectiveCamera, isXRPresenting: boolean): SurfaceTelemetry | null {
    if (!this.group.visible || !this.activeConfig || !this.activeStyle) return null;
    if (this.transitionActive) return null;
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;

    // Animate gas giant cloud sea drift & sky shaders
    for (let i = 0; i < this.cloudDeckMeshes.length; i++) {
      const mesh = this.cloudDeckMeshes[i];
      if (!mesh) continue;
      const speed = i === 0 ? 1.4 : i === 1 ? 2.1 : -1.2;
      mesh.position.x = ((this.elapsed * speed) % 24) - 12;
    }
    if (this.skyCloudsMesh) {
      this.skyCloudsMesh.rotation.y += clampedDt * 0.022;
    }
    if (this.skyDomeMat) {
      this.skyDomeMat.uniforms.uTime.value = this.elapsed;
    }
    if (this.waterShaderMat) {
      this.waterShaderMat.uniforms.uTime.value = this.elapsed;
    }
    if (this.lavaShaderMat) {
      this.lavaShaderMat.uniforms.uTime.value = this.elapsed;
    }
    if (this.beaconMat) {
      this.beaconMat.emissiveIntensity = 0.8 + 0.9 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.4));
    }
    if (this.solarWingMesh) {
      this.solarWingMesh.rotation.y = Math.sin(this.elapsed * 0.35) * 0.12;
    }
    if (this.ambientMotes) {
      const attr = this.ambientMotes.geometry.attributes.position as THREE.BufferAttribute;
      const driftSpeed = this.activeStyle.hasAtmosphere ? 1.65 : 0.35;
      for (let i = 0; i < attr.count; i++) {
        let px = attr.getX(i) + driftSpeed * clampedDt;
        let py = attr.getY(i) + Math.sin(this.elapsed * 1.4 + i) * 0.25 * clampedDt;
        if (px > 22) px = -22;
        if (py < 0.25) py = 12;
        attr.setXY(i, px, py);
      }
      attr.needsUpdate = true;
      this.ambientMotes.position.x = this.playerPos.x;
      this.ambientMotes.position.z = this.playerPos.z;
    }

    // Animate Enceladus geyser plumes
    if (this.geyserPoints && this.geyserVel) {
      const attr = this.geyserPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let py = attr.getY(i) + this.geyserVel[i] * clampedDt;
        if (py > 24) py = 0;
        attr.setY(i, py);
      }
      attr.needsUpdate = true;
    }

    // Movement input (WASD / Arrow keys + 360° analog virtual joystick)
    let moveForward = 0;
    let moveStrafe = 0;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) moveForward += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) moveForward -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) moveStrafe += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) moveStrafe -= 1;

    moveForward += this.virtualMoveY;
    moveStrafe += this.virtualMoveX;

    const analogMag = Math.min(1.25, Math.hypot(moveForward, moveStrafe));
    const sprinting =
      this.virtualSprint ||
      this.keysPressed.has('ShiftLeft') ||
      this.keysPressed.has('ShiftRight');
    const baseSpeed = sprinting ? 9.8 : 5.6;

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _move.set(0, 0, 0);
    _move.addScaledVector(_fwd, moveForward);
    _move.addScaledVector(_right, moveStrafe);

    const isMoving = _move.lengthSq() > 0.002;
    if (isMoving) {
      _move.normalize().multiplyScalar(baseSpeed * Math.min(1, analogMag) * clampedDt);
      this.playerPos.x += _move.x;
      this.playerPos.z += _move.z;
      this.walkBobPhase += clampedDt * (sprinting ? 11.5 : 8.2);
    }

    if (this.activeStyle.isAerostat) {
      const r = Math.hypot(this.playerPos.x, this.playerPos.z);
      if (r > 5.8) {
        const k = 5.8 / r;
        this.playerPos.x *= k;
        this.playerPos.z *= k;
      }
    } else {
      this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -76, 76);
      this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -76, 76);
    }

    // Gravity-grounded vertical jump & terrain clamp
    const effG = Math.max(1.2, Math.min(25, this.activeGravity));
    this.playerVelY -= effG * clampedDt;
    this.playerPos.y += this.playerVelY * clampedDt;

    const floorY = this.groundHeightAt(this.playerPos.x, this.playerPos.z) + this.eyeHeight;
    if (this.playerPos.y <= floorY) {
      this.playerPos.y = floorY;
      this.playerVelY = 0;
      this.grounded = true;
    }

    if (!isXRPresenting) {
      const bobOffset = isMoving && this.grounded ? Math.sin(this.walkBobPhase) * 0.045 : 0;
      camera.position.set(this.playerPos.x, this.playerPos.y + bobOffset, this.playerPos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = this.yaw;
      camera.rotation.x = this.pitch;
      camera.rotation.z = 0;
      if (Math.abs(camera.fov - 66) > 0.1) {
        camera.fov = 66;
        camera.updateProjectionMatrix();
      }
    }

    const headingDeg = (((-THREE.MathUtils.radToDeg(this.yaw) % 360) + 360) % 360);
    return {
      bodyId: this.activeConfig.id,
      bodyName: this.activeConfig.name,
      isAerostat: this.activeStyle.isAerostat,
      gravityMs2: this.activeGravity,
      elevationM: floorY - this.eyeHeight,
      headingDeg,
      grounded: this.grounded,
    };
  }

  private clearScene() {
    this.cloudDeckMeshes = [];
    this.skyCloudsMesh = undefined;
    this.skyDomeMat = undefined;
    this.waterShaderMat = undefined;
    this.lavaShaderMat = undefined;
    this.beaconMat = undefined;
    this.solarWingMesh = undefined;
    this.ambientMotes = undefined;
    this.geyserPoints = undefined;
    this.geyserVel = undefined;
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      if (child) this.group.remove(child);
    }
    for (const res of this.ownedResources) {
      res.dispose();
    }
    this.ownedResources = [];
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.clearScene();
  }
}
