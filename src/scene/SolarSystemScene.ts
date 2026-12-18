import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import { PLANET_MAP, SOLAR_SYSTEM_BODIES } from '../data/solarSystemData.ts';
import { SpaceAudioEngine } from '../audio/SpaceAudioEngine.ts';
import {
  computeBodyEphemeris,
  computeEarthRotationRad,
  computeHohmannTransferPlan,
  evaluateHohmannProbePose,
  mapAuToSceneRadius,
  sampleHohmannArcPoints,
  sampleKeplerOrbitPoints,
} from '../physics/ephemeris.ts';
import {
  createAtmosphereMaterial,
  createCloudLayerMaterial,
  createCmeShockwaveMaterial,
  createCometTailMaterial,
  createEarthSurfaceMaterial,
  createEntryStreaksMaterial,
  createMercurySodiumTailMaterial,
  createMercurySurfaceMaterial,
  createSaturnRingMaterial,
  createSolarProminenceMaterial,
  createSolarWindParticlesMaterial,
  createStarfieldSkyboxMaterial,
  createSunCoronaMaterial,
  createSunGlareMaterial,
  createSunSurfaceMaterial,
} from '../shaders/planetaryShaders.ts';
import {
  createProceduralCloudTexture,
  createProceduralEarthNightTexture,
  createProceduralEarthSpecularTexture,
  createProceduralFlatNormalTexture,
  createProceduralPlanetTexture,
  createProceduralSaturnRingTexture,
  createProceduralStarfieldTexture,
} from '../textures/proceduralTextures.ts';
import {
  detectGpuTier,
  ProgressiveTextureStreamer,
  type TextureRequest,
} from '../textures/textureStreamer.ts';
import type {
  CameraMode,
  HohmannTargetId,
  HohmannTransferPlan,
  LiveEphemerisTelemetry,
  OverlayVisibility,
  PlanetConfig,
  PlanetId,
  ScaleMode,
  SunSpectrumMode,
  SurfaceTelemetry,
  TextureLoadProgress,
} from '../types.ts';
import { OrbitCameraRig } from './OrbitCameraRig.ts';
import {
  buildJwstModel,
  buildParkerModel,
  buildTransferProbeModel,
  buildVoyagerModel,
  type SpacecraftAssembly,
} from './SpacecraftBuilder.ts';
import {
  buildConstellationOverlay,
  buildEclipticGridOverlay,
  createTargetMarkerTexture,
} from './SpaceOverlays.ts';
import { canWalkOnBody, SurfaceWalkerScene } from './SurfaceWalkerScene.ts';

interface PlanetNode {
  config: PlanetConfig;
  orbitGroup: THREE.Group;
  anchorGroup: THREE.Group;
  tiltGroup: THREE.Group;
  surfaceMesh: THREE.Mesh;
  craftGroup?: THREE.Group;
  hitMesh?: THREE.Mesh;
  cloudMesh?: THREE.Mesh;
  atmosphereMesh?: THREE.Mesh;
  ringMesh?: THREE.Mesh;
  markerSprite?: THREE.Sprite;
  cometTailGroup?: THREE.Group;
  cometIonMat?: THREE.ShaderMaterial;
  cometDustMat?: THREE.ShaderMaterial;
  sodiumTailMesh?: THREE.Mesh;
  sodiumTailMat?: THREE.ShaderMaterial;
  orbitLine?: THREE.LineLoop;
  auPos: THREE.Vector3;
  distanceAu: number;
  speedKmS: number;
  eclipticLonDeg: number;
}

export interface HohmannLiveStatus {
  plan: HohmannTransferPlan;
  progress: number;
  active: boolean;
  tracking: boolean;
}

export interface SolarSystemEvents {
  onSelectPlanet: (planet: PlanetConfig | null) => void;
  onCameraModeChange: (mode: CameraMode) => void;
  onTextureProgress: (progress: TextureLoadProgress) => void;
  onXRStateChange: (inXR: boolean) => void;
  onClockTick?: (
    timestampMs: number,
    isLive: boolean,
    telemetry: LiveEphemerisTelemetry | null
  ) => void;
  onHohmannTick?: (status: HohmannLiveStatus | null) => void;
  onSurfaceTick?: (status: SurfaceTelemetry | null) => void;
}

const _worldPos = new THREE.Vector3();
const _moonWorldPos = new THREE.Vector3();
const _sunWorldPos = new THREE.Vector3();
const _antiSunDir = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _dummy = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _probePos = new THREE.Vector3();
const _probeForward = new THREE.Vector3();
const _probeLook = new THREE.Vector3();

function buildRadialRingGeometry(
  innerRadius: number,
  outerRadius: number,
  thetaSegments = 128
): THREE.RingGeometry {
  const geom = new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments, 4);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  const v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const r = v3.length();
    const u = THREE.MathUtils.clamp(
      (r - innerRadius) / Math.max(0.0001, outerRadius - innerRadius),
      0,
      1
    );
    const angle = (Math.atan2(v3.y, v3.x) + Math.PI) / (Math.PI * 2);
    uv.setXY(i, u, angle);
  }
  uv.needsUpdate = true;
  return geom;
}

export class SolarSystemScene extends xb.Script {
  private events: SolarSystemEvents;
  private solarRoot = new THREE.Group();
  private nodes = new Map<PlanetId, PlanetNode>();
  private hitTargets: THREE.Object3D[] = [];

  private skyboxMesh?: THREE.Mesh;
  private skyboxMat?: THREE.ShaderMaterial;
  private starPoints?: THREE.Points;
  private constellationLines?: THREE.LineSegments;
  private eclipticGridGroup?: THREE.Group;
  private eclipticGridDisposables: Array<{ dispose: () => void }> = [];

  private asteroidBelt?: THREE.InstancedMesh;
  private sunLight?: THREE.PointLight;
  private sunCoronaMesh?: THREE.Mesh;
  private sunCoronaMat?: THREE.ShaderMaterial;
  private sunSurfaceMat?: THREE.ShaderMaterial;
  private sunGlareMesh?: THREE.Mesh;
  private sunGlareMat?: THREE.ShaderMaterial;
  private solarWindPoints?: THREE.Points;
  private solarWindMat?: THREE.ShaderMaterial;
  private prominenceMats: THREE.ShaderMaterial[] = [];
  private cmeShockwaves: Array<{
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    offset: number;
  }> = [];
  private sunSpectrumMode: SunSpectrumMode = 'visible';
  private currentExposure = 1.0;
  private readonly camWorldPos = new THREE.Vector3();
  private readonly camForward = new THREE.Vector3();
  private readonly camToSun = new THREE.Vector3();

  private hohmannGroup = new THREE.Group();
  private hohmannArcLine?: THREE.Line;
  private hohmannArcDisposables: Array<{ dispose: () => void }> = [];
  private hohmannProbe?: SpacecraftAssembly;
  private hohmannPlan: HohmannTransferPlan | null = null;
  private hohmannProgress = 0;
  private hohmannFlying = false;
  private hohmannTracking = false;

  private cameraRig?: OrbitCameraRig;
  private surfaceWalker?: SurfaceWalkerScene;
  private isSurfaceMode = false;
  private surfaceFog: THREE.FogExp2 | null = null;
  private entryTunnelMesh?: THREE.Mesh;
  private entryTunnelMat?: THREE.ShaderMaterial;
  private entryVeilMesh?: THREE.Mesh;
  private entryVeilMat?: THREE.MeshBasicMaterial;
  private surfaceTransition: {
    phase: 'entering-space' | 'entering-descent' | 'exiting-ascent' | 'exiting-space';
    progress: number;
    duration: number;
    planetId: PlanetId;
    startCamPos: THREE.Vector3;
    startFov: number;
    approachDir: THREE.Vector3;
    tintColor: THREE.Color;
    isAerostat: boolean;
  } | null = null;
  private textureStreamer = new ProgressiveTextureStreamer();
  private textureStreamTimer: number | null = null;
  private pendingUltraUpgrades = new Map<PlanetId, TextureRequest>();
  private preferUltraRes = false;
  private maxTextureAniso = 4;
  private disposed = false;
  private audio = new SpaceAudioEngine();
  private ownedResources: Array<{ dispose: () => void }> = [];

  private selectedId: PlanetId | null = null;
  private hoveredId: PlanetId | null = null;
  private scaleMode: ScaleMode = 'overview';
  private overlays: OverlayVisibility = {
    orbits: true,
    constellations: true,
    eclipticGrid: false,
    minorBodies: true,
    markers: false,
  };

  private timeScale = 1;
  private simTimeMs = Date.now();
  private isLiveMode = true;
  private lastHudEmitMs = 0;
  private elapsedSeconds = 0;
  private isXRSession = false;
  private markerTex?: THREE.CanvasTexture;

  constructor(events: SolarSystemEvents) {
    super();
    this.events = events;
  }

  init() {
    this.solarRoot.name = 'SolarSystemRoot';
    this.add(this.solarRoot);
    this.solarRoot.add(this.hohmannGroup);

    const renderer = xb.core.renderer;
    if ('capabilities' in renderer) {
      const pmrem = new THREE.PMREMGenerator(renderer as THREE.WebGLRenderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      xb.core.scene.environment = envTex;
      this.ownedResources.push(envTex);
      pmrem.dispose();
    }

    this.markerTex = createTargetMarkerTexture();
    this.ownedResources.push(this.markerTex);

    this.buildLighting();
    this.buildDeepSpaceBackdrop();
    this.buildConstellationsAndGrid();
    this.buildBodies();
    this.buildAsteroidBelt();

    const domEl = renderer.domElement;
    if (domEl) {
      this.cameraRig = new OrbitCameraRig(domEl, {
        onTap: (clientX, clientY) => this.handleScreenTap(clientX, clientY),
        onModeChange: (mode) => {
          this.audio.setDiveIntensity(mode === 'dive' ? 1 : 0);
          this.events.onCameraModeChange(mode);
        },
      });
      this.cameraRig.focusOverview();
      this.surfaceWalker = new SurfaceWalkerScene(domEl);
      this.add(this.surfaceWalker.group);
      this.buildEntryTransitionFx();
    }

    const gpuTier = detectGpuTier();
    const maxAniso =
      'capabilities' in renderer && typeof renderer.capabilities?.getMaxAnisotropy === 'function'
        ? Math.min(8, renderer.capabilities.getMaxAnisotropy())
        : 4;
    this.preferUltraRes = gpuTier.preferUltraRes;
    this.maxTextureAniso = maxAniso;
    // Wait briefly so Vite module requests finish before planetary texture streaming starts
    this.textureStreamTimer = window.setTimeout(() => {
      this.textureStreamTimer = null;
      if (!this.disposed) {
        this.streamPlanetaryTextures(this.preferUltraRes, this.maxTextureAniso);
      }
    }, 900);
  }

  onSimulatorStarted() {
    if (xb.core.simulator?.controls) {
      xb.core.simulator.controls.enabled = false;
    }
    xb.core.input.mouseController.connect();
  }

  onXRSessionStarted() {
    this.isXRSession = true;
    this.cameraRig?.setXRPresenting(true);
    this.events.onXRStateChange(true);

    const isPassthroughAR = xb.core.environmentBlendMode !== 'opaque';
    if (!this.isSurfaceMode) {
      if (this.skyboxMesh) this.skyboxMesh.visible = !isPassthroughAR;
      if (this.starPoints) this.starPoints.visible = !isPassthroughAR;
      if (this.constellationLines) {
        this.constellationLines.visible = !isPassthroughAR && this.overlays.constellations;
      }

      const xrScale = this.scaleMode === 'true-au' ? 0.008 : 0.034;
      this.solarRoot.scale.setScalar(xrScale);
      this.solarRoot.position.set(0, xb.user.height - 0.35, -1.65);
      this.solarRoot.xb = { manipulation: true };
    }
  }

  onXRSessionEnded() {
    this.isXRSession = false;
    this.cameraRig?.setXRPresenting(false);
    this.events.onXRStateChange(false);

    if (!this.isSurfaceMode) {
      if (this.skyboxMesh) this.skyboxMesh.visible = true;
      if (this.starPoints) this.starPoints.visible = true;
      if (this.constellationLines) this.constellationLines.visible = this.overlays.constellations;

      this.solarRoot.scale.setScalar(1);
      this.solarRoot.position.set(0, 0, 0);
      this.solarRoot.rotation.set(0, 0, 0);
      this.solarRoot.xb = { manipulation: false };
      this.cameraRig?.focusOverview(this.scaleMode === 'true-au' ? 140 : 36);
    }
  }

  override onObjectSelectEnd(event: xb.SelectEvent) {
    const pid = event.target?.userData?.planetId as PlanetId | undefined;
    if (pid) {
      event.stopGlobalPropagation();
      this.selectPlanet(pid);
    }
  }

  override onHoverEnter(event: xb.SelectEvent) {
    const pid = event.target?.userData?.planetId as PlanetId | undefined;
    if (pid) {
      this.setHoveredPlanet(pid);
    }
  }

  override onHoverExit(event: xb.SelectEvent) {
    const pid = event.target?.userData?.planetId as PlanetId | undefined;
    if (pid && this.hoveredId === pid) {
      this.setHoveredPlanet(null);
    }
  }

  toggleAudio(): boolean {
    const enabled = this.audio.toggle();
    if (enabled && this.cameraRig?.getMode() === 'dive') {
      this.audio.setDiveIntensity(1);
    }
    return enabled;
  }

  isAudioEnabled(): boolean {
    return this.audio.isEnabled();
  }

  setTimeScale(scale: number) {
    this.timeScale = scale;
    if (scale !== 1) {
      this.isLiveMode = false;
    }
    this.emitClockAndTelemetry(true);
  }

  syncToLiveTime() {
    this.simTimeMs = Date.now();
    this.timeScale = 1;
    this.isLiveMode = true;
    this.rebuildOrbitLines();
    for (const node of this.nodes.values()) {
      this.positionBodyOnOrbit(node);
    }
    this.emitClockAndTelemetry(true);
  }

  setSimulationTimestamp(timestampMs: number, focusBody?: PlanetId) {
    this.simTimeMs = timestampMs;
    this.isLiveMode = false;
    this.rebuildOrbitLines();
    for (const node of this.nodes.values()) {
      this.positionBodyOnOrbit(node);
    }
    if (focusBody) {
      this.selectPlanet(focusBody);
    }
    this.emitClockAndTelemetry(true);
  }

  setScaleMode(mode: ScaleMode) {
    if (this.scaleMode === mode) return;
    this.scaleMode = mode;

    for (const node of this.nodes.values()) {
      const cfg = node.config;
      const r = mode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
      node.surfaceMesh.scale.setScalar(r);
      if (node.craftGroup) {
        node.craftGroup.scale.setScalar(r);
      }
      if (node.hitMesh) {
        node.hitMesh.scale.setScalar(Math.max(mode === 'true-au' ? 0.55 : 0.72, r * 1.65));
      }
      if (node.cloudMesh && cfg.clouds) {
        node.cloudMesh.scale.setScalar(r * cfg.clouds.scale);
      }
      if (node.atmosphereMesh && cfg.atmosphere) {
        node.atmosphereMesh.scale.setScalar(r * cfg.atmosphere.scale);
      }
      if (node.markerSprite) {
        const markerSize =
          cfg.kind === 'moon'
            ? Math.max(0.42, r * 2.8)
            : Math.max(mode === 'true-au' ? 2.2 : 1.1, r * 3.4);
        node.markerSprite.scale.setScalar(markerSize);
        node.markerSprite.visible = this.overlays.markers || mode === 'true-au';
      }
      if (node.ringMesh && cfg.rings) {
        node.ringMesh.geometry.dispose();
        node.ringMesh.geometry = buildRadialRingGeometry(
          r * cfg.rings.innerRadiusRatio,
          r * cfg.rings.outerRadiusRatio,
          128
        );
      }
      if (cfg.id === 'sun') {
        if (this.sunCoronaMesh) {
          this.sunCoronaMesh.scale.setScalar(r * 1.85);
        }
        if (this.sunGlareMesh) {
          this.sunGlareMesh.scale.setScalar(r * 5.2);
        }
        if (this.solarWindMat) {
          this.solarWindMat.uniforms.uSunRadius.value = r;
        }
      }
      this.positionBodyOnOrbit(node);
    }

    this.rebuildOrbitLines();
    this.rebuildEclipticGrid();
    this.rebuildAsteroidBeltScale();

    if (this.hohmannPlan) {
      this.rebuildHohmannArcVisual();
    }

    if (this.selectedId) {
      const cfg = PLANET_MAP[this.selectedId];
      if (cfg) {
        const effR = mode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
        this.cameraRig?.focusPlanet(cfg, this.cameraRig.getMode() === 'dive', undefined, effR);
      }
    } else if (!this.hohmannTracking) {
      this.cameraRig?.focusOverview(mode === 'true-au' ? 140 : 36);
    }
  }

  getScaleMode(): ScaleMode {
    return this.scaleMode;
  }

  setSunSpectrum(mode: SunSpectrumMode) {
    this.sunSpectrumMode = mode;
    const specValue =
      mode === 'visible' ? 0 : mode === 'euv304' ? 1 : mode === 'euv171' ? 2 : 3;
    if (this.sunSurfaceMat) {
      this.sunSurfaceMat.uniforms.uSpectrum.value = specValue;
    }
    if (this.sunCoronaMat) {
      this.sunCoronaMat.uniforms.uSpectrum.value = specValue;
    }
    if (this.sunGlareMat) {
      this.sunGlareMat.uniforms.uSpectrum.value = specValue;
    }
    if (this.solarWindMat) {
      this.solarWindMat.uniforms.uSpectrum.value = specValue;
    }
    for (const pm of this.prominenceMats) {
      pm.uniforms.uSpectrum.value = specValue;
    }
    for (const cme of this.cmeShockwaves) {
      cme.mat.uniforms.uSpectrum.value = specValue;
    }
  }

  getSunSpectrum(): SunSpectrumMode {
    return this.sunSpectrumMode;
  }

  setOverlays(next: Partial<OverlayVisibility>) {
    this.overlays = { ...this.overlays, ...next };

    if (this.constellationLines && !this.isXRSession) {
      this.constellationLines.visible = this.overlays.constellations;
    }
    if (this.eclipticGridGroup) {
      this.eclipticGridGroup.visible = this.overlays.eclipticGrid;
    }

    for (const node of this.nodes.values()) {
      const isMinor =
        node.config.kind === 'moon' ||
        node.config.kind === 'dwarf' ||
        node.config.kind === 'comet' ||
        node.config.kind === 'spacecraft';

      // Keep Earth's Moon always visible unless specifically desired
      const visible = node.config.id === 'moon' || !isMinor || this.overlays.minorBodies;
      node.orbitGroup.visible = visible;
      if (node.orbitLine) {
        node.orbitLine.visible = this.overlays.orbits && visible;
      }
      if (node.markerSprite) {
        node.markerSprite.visible =
          visible && (this.overlays.markers || this.scaleMode === 'true-au');
      }
    }
  }

  getOverlays(): OverlayVisibility {
    return { ...this.overlays };
  }

  previewHohmannTransfer(targetId: HohmannTargetId): HohmannTransferPlan {
    this.hohmannPlan = computeHohmannTransferPlan(targetId, this.simTimeMs);
    this.hohmannProgress = 0;
    this.hohmannFlying = false;
    this.rebuildHohmannArcVisual();
    this.emitHohmannStatus();
    return this.hohmannPlan;
  }

  launchHohmannTransfer(targetId: HohmannTargetId): HohmannTransferPlan {
    this.hohmannPlan = computeHohmannTransferPlan(targetId, this.simTimeMs);
    this.hohmannProgress = 0;
    this.hohmannFlying = true;
    this.rebuildHohmannArcVisual();
    this.audio.playLaunchCue();
    this.emitHohmannStatus();
    return this.hohmannPlan;
  }

  trackHohmannProbe() {
    if (!this.hohmannProbe || !this.hohmannPlan) return;
    this.selectedId = null;
    this.hohmannTracking = true;
    this.events.onSelectPlanet(null);
    this.cameraRig?.focusCustomTarget(1.8);
    this.emitHohmannStatus();
  }

  clearHohmannTransfer() {
    this.hohmannPlan = null;
    this.hohmannFlying = false;
    this.hohmannTracking = false;
    this.hohmannProgress = 0;
    for (const d of this.hohmannArcDisposables) d.dispose();
    this.hohmannArcDisposables = [];
    if (this.hohmannArcLine) {
      this.hohmannGroup.remove(this.hohmannArcLine);
      this.hohmannArcLine = undefined;
    }
    if (this.hohmannProbe) {
      this.hohmannGroup.remove(this.hohmannProbe.group);
      for (const d of this.hohmannProbe.disposables) d.dispose();
      this.hohmannProbe = undefined;
    }
    this.emitHohmannStatus();
  }

  selectPlanet(id: PlanetId | null, dive = false) {
    if (this.isSurfaceMode) {
      this.exitSurfaceMode(false);
    }
    this.selectedId = id;
    this.hohmannTracking = false;
    const cfg = id ? PLANET_MAP[id] : null;

    if (cfg) {
      const r = this.scaleMode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
      this.audio.playSelectChime(r);
      this.upgradePlanetToUltra(cfg.id);
    }

    for (const [nodeId, node] of this.nodes) {
      if (node.orbitLine) {
        const mat = node.orbitLine.material as THREE.LineBasicMaterial;
        const isSelected = nodeId === id;
        mat.opacity = isSelected ? 0.85 : 0.24;
        mat.color.set(isSelected ? node.config.accentHex : '#4b5563');
      }
    }

    if (cfg) {
      const node = this.nodes.get(cfg.id);
      if (node && !node.orbitGroup.visible) {
        this.setOverlays({ minorBodies: true });
      }
      let sunlitTheta: number | undefined;
      if (node && cfg.id !== 'sun') {
        node.anchorGroup.getWorldPosition(_worldPos);
        const sunNode = this.nodes.get('sun');
        if (sunNode) {
          sunNode.anchorGroup.getWorldPosition(_sunWorldPos);
        } else {
          _sunWorldPos.set(0, 0, 0);
        }
        sunlitTheta = Math.atan2(
          _sunWorldPos.x - _worldPos.x,
          _sunWorldPos.z - _worldPos.z
        );
      }
      const effR = this.scaleMode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
      this.cameraRig?.focusPlanet(cfg, dive, sunlitTheta, effR);
    } else {
      this.cameraRig?.focusOverview(this.scaleMode === 'true-au' ? 140 : 36);
    }
    this.events.onSelectPlanet(cfg);
    this.emitClockAndTelemetry(true);
    this.emitHohmannStatus();
  }

  setDiveMode(dive: boolean) {
    if (this.isSurfaceMode) {
      this.exitSurfaceMode(false);
    }
    this.cameraRig?.setDiveMode(dive);
    this.audio.setDiveIntensity(dive ? 1 : 0);
  }

  private buildEntryTransitionFx() {
    const tunnelGeo = new THREE.CylinderGeometry(1.15, 0.28, 7.5, 24, 1, true);
    tunnelGeo.rotateX(Math.PI / 2);
    tunnelGeo.translate(0, 0, -2.9);
    this.entryTunnelMat = createEntryStreaksMaterial();
    this.entryTunnelMesh = new THREE.Mesh(tunnelGeo, this.entryTunnelMat);
    this.entryTunnelMesh.visible = false;
    this.entryTunnelMesh.frustumCulled = false;
    this.entryTunnelMesh.renderOrder = 910;
    this.entryTunnelMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.add(this.entryTunnelMesh);

    const veilGeo = new THREE.SphereGeometry(0.95, 16, 12);
    this.entryVeilMat = new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.entryVeilMesh = new THREE.Mesh(veilGeo, this.entryVeilMat);
    this.entryVeilMesh.visible = false;
    this.entryVeilMesh.frustumCulled = false;
    this.entryVeilMesh.renderOrder = 920;
    this.entryVeilMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.add(this.entryVeilMesh);

    this.ownedResources.push(tunnelGeo, this.entryTunnelMat, veilGeo, this.entryVeilMat);
  }

  private hideEntryTransitionFx() {
    if (this.entryTunnelMesh) this.entryTunnelMesh.visible = false;
    if (this.entryVeilMesh) this.entryVeilMesh.visible = false;
    if (this.entryTunnelMat) this.entryTunnelMat.uniforms.uOpacity.value = 0;
    if (this.entryVeilMat) this.entryVeilMat.opacity = 0;
  }

  enterSurfaceMode(id?: PlanetId): boolean {
    const targetId = id ?? this.selectedId;
    if (!targetId || !this.surfaceWalker) return false;
    const cfg = PLANET_MAP[targetId];
    if (!cfg || !canWalkOnBody(cfg)) return false;

    this.selectedId = targetId;
    this.isSurfaceMode = true;
    this.cameraRig?.setSurfacePaused(true);

    const cam = xb.core.camera as THREE.PerspectiveCamera;
    const node = this.nodes.get(targetId);
    const planetPos = new THREE.Vector3();
    if (node) {
      node.anchorGroup.getWorldPosition(planetPos);
    }
    const approachDir = cam.position.clone().sub(planetPos);
    if (approachDir.lengthSq() < 0.0001) {
      approachDir.set(0.3, 0.4, 1);
    }
    approachDir.normalize();

    const tintHex = cfg.clouds?.tint ?? cfg.atmosphere?.color ?? cfg.accentHex;
    const isAerostat =
      cfg.id === 'jupiter' ||
      cfg.id === 'saturn' ||
      cfg.id === 'uranus' ||
      cfg.id === 'neptune';

    if (this.isXRSession) {
      // In XR headset, transition directly without overriding stereo camera pose
      this.activateSurfaceWorld(cfg);
      this.surfaceWalker.setTransitionActive(false);
      this.events.onCameraModeChange('surface');
      return true;
    }

    this.surfaceTransition = {
      phase: 'entering-space',
      progress: 0,
      duration: 0.92,
      planetId: targetId,
      startCamPos: cam.position.clone(),
      startFov: cam.fov || 50,
      approachDir,
      tintColor: new THREE.Color(tintHex),
      isAerostat,
    };

    this.audio.setDiveIntensity(0.9);
    this.events.onCameraModeChange('surface');
    this.events.onSurfaceTick?.({
      bodyId: cfg.id,
      bodyName: cfg.name,
      isAerostat,
      gravityMs2: 9.81,
      elevationM: 1200,
      headingDeg: 0,
      grounded: false,
      transitionPhase: 'entering',
      transitionLabel: `Entering ${cfg.name} ${cfg.atmosphere || cfg.clouds ? 'atmosphere' : 'descent'}...`,
    });
    return true;
  }

  private activateSurfaceWorld(cfg: PlanetConfig) {
    if (!this.surfaceWalker) return;
    this.solarRoot.visible = false;
    if (this.skyboxMesh) this.skyboxMesh.visible = false;
    if (this.starPoints) this.starPoints.visible = false;
    if (this.constellationLines) this.constellationLines.visible = false;

    const renderer = xb.core.renderer;
    if ('toneMappingExposure' in renderer) {
      this.currentExposure = 1.0;
      (renderer as THREE.WebGLRenderer).toneMappingExposure = 1.0;
    }

    this.surfaceFog = this.surfaceWalker.enter(cfg);
    xb.core.scene.fog = this.surfaceFog;
  }

  exitSurfaceMode(refocusOrbit = true) {
    if (!this.isSurfaceMode && !this.surfaceTransition) return;

    const activeId = this.selectedId;
    const cfg = activeId ? PLANET_MAP[activeId] : null;

    if (!refocusOrbit || this.isXRSession || !cfg || !this.surfaceWalker || !this.surfaceWalker.group.visible) {
      this.surfaceTransition = null;
      this.hideEntryTransitionFx();
      this.completeExitToOrbit(refocusOrbit);
      return;
    }

    // Begin animated cloud-piercing ascent back to orbit
    this.surfaceWalker.setTransitionActive(true, true);
    const tintHex = cfg.clouds?.tint ?? cfg.atmosphere?.color ?? cfg.accentHex;
    const cam = xb.core.camera as THREE.PerspectiveCamera;
    this.surfaceTransition = {
      phase: 'exiting-ascent',
      progress: 0,
      duration: 0.95,
      planetId: cfg.id,
      startCamPos: cam.position.clone(),
      startFov: cam.fov || 66,
      approachDir: new THREE.Vector3(0.3, 0.35, 1).normalize(),
      tintColor: new THREE.Color(tintHex),
      isAerostat: this.surfaceWalker.isAerostatActive(),
    };
    this.audio.setDiveIntensity(0.85);
  }

  private completeExitToOrbit(refocusOrbit: boolean, usePullback = false) {
    this.isSurfaceMode = false;
    this.surfaceWalker?.setTransitionActive(false);
    this.surfaceWalker?.exit();
    this.surfaceFog = null;
    xb.core.scene.fog = null;

    const cam = xb.core.camera as THREE.PerspectiveCamera;
    cam.rotation.order = 'XYZ';
    cam.rotation.set(0, 0, 0);

    this.solarRoot.visible = true;
    const isPassthroughAR = this.isXRSession && xb.core.environmentBlendMode !== 'opaque';
    if (this.skyboxMesh) this.skyboxMesh.visible = !isPassthroughAR;
    if (this.starPoints) this.starPoints.visible = !isPassthroughAR;
    if (this.constellationLines) {
      this.constellationLines.visible = !isPassthroughAR && this.overlays.constellations;
    }

    this.cameraRig?.setSurfacePaused(false);
    this.audio.setDiveIntensity(0);
    this.events.onSurfaceTick?.(null);

    if (refocusOrbit && this.selectedId) {
      const cfg = PLANET_MAP[this.selectedId];
      if (cfg) {
        const effR = this.scaleMode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
        const node = this.nodes.get(cfg.id);
        if (usePullback && node) {
          node.anchorGroup.getWorldPosition(_worldPos);
          this.cameraRig?.startOrbitPullback(cfg, effR, _worldPos);
        } else {
          this.cameraRig?.focusPlanet(cfg, false, undefined, effR);
        }
      }
    }
  }

  setSurfaceMoveInput(x: number, y: number) {
    this.surfaceWalker?.setVirtualMove(x, y);
  }

  setSurfaceSprint(sprinting: boolean) {
    this.surfaceWalker?.setVirtualSprint(sprinting);
  }

  triggerSurfaceJump() {
    this.surfaceWalker?.jump();
  }

  resetView() {
    if (this.isSurfaceMode) {
      this.exitSurfaceMode(false);
    }
    this.hohmannTracking = false;
    this.selectPlanet(null);
    this.cameraRig?.focusOverview(this.scaleMode === 'true-au' ? 140 : 36);
  }

  private setHoveredPlanet(id: PlanetId | null) {
    this.hoveredId = id;
    for (const [nodeId, node] of this.nodes) {
      if (!node.orbitLine) continue;
      const mat = node.orbitLine.material as THREE.LineBasicMaterial;
      if (nodeId === this.selectedId) continue;
      mat.opacity = nodeId === id ? 0.62 : 0.24;
      mat.color.set(nodeId === id ? node.config.accentHex : '#4b5563');
    }
  }

  private handleScreenTap(clientX: number, clientY: number) {
    const canvas = xb.core.renderer.domElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, xb.core.camera);

    const hits = _raycaster.intersectObjects(this.hitTargets, false);
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      let curr: THREE.Object3D | null = hit.object;
      let ancestorHidden = false;
      while (curr) {
        if (!curr.visible) {
          ancestorHidden = true;
          break;
        }
        curr = curr.parent;
      }
      if (ancestorHidden) continue;
      const pid = hit.object.userData?.planetId as PlanetId | undefined;
      if (pid) {
        this.selectPlanet(pid);
        return;
      }
    }
  }

  private buildLighting() {
    this.sunLight = new THREE.PointLight(0xfff5e4, 3.6, 0, 0.08);
    this.sunLight.position.set(0, 0, 0);
    this.solarRoot.add(this.sunLight);

    const spaceFill = new THREE.HemisphereLight(0x3a4f7a, 0x05070e, 0.11);
    this.solarRoot.add(spaceFill);
  }

  private buildDeepSpaceBackdrop() {
    const skyTex = createProceduralStarfieldTexture();
    this.ownedResources.push(skyTex);

    const skyGeo = new THREE.SphereGeometry(850, 48, 32);
    this.skyboxMat = createStarfieldSkyboxMaterial(skyTex);
    this.skyboxMesh = new THREE.Mesh(skyGeo, this.skyboxMat);
    this.skyboxMesh.name = 'DeepSpaceSkybox';
    this.skyboxMesh.renderOrder = -100;
    this.skyboxMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.add(this.skyboxMesh);
    this.ownedResources.push(skyGeo, this.skyboxMat);

    const starCount = 2600;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < starCount; i++) {
      const r = 340 + Math.random() * 440;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const t = Math.random();
      if (t > 0.82) tmpColor.setRGB(0.7, 0.84, 1.0);
      else if (t < 0.16) tmpColor.setRGB(1.0, 0.84, 0.68);
      else tmpColor.setRGB(0.95, 0.96, 1.0);
      const bright = 0.55 + Math.random() * 0.45;
      colors[i * 3] = tmpColor.r * bright;
      colors[i * 3 + 1] = tmpColor.g * bright;
      colors[i * 3 + 2] = tmpColor.b * bright;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 1.05,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.starPoints = new THREE.Points(starGeo, starMat);
    this.starPoints.renderOrder = -99;
    this.starPoints.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.add(this.starPoints);
    this.ownedResources.push(starGeo, starMat);
  }

  private buildConstellationsAndGrid() {
    const constellations = buildConstellationOverlay(720);
    this.constellationLines = constellations.lines;
    this.constellationLines.renderOrder = -98;
    this.constellationLines.visible = this.overlays.constellations;
    this.add(this.constellationLines);
    this.ownedResources.push(...constellations.disposables);

    this.rebuildEclipticGrid();
  }

  private rebuildEclipticGrid() {
    if (this.eclipticGridGroup) {
      this.solarRoot.remove(this.eclipticGridGroup);
      for (const d of this.eclipticGridDisposables) d.dispose();
      this.eclipticGridDisposables = [];
    }
    const grid = buildEclipticGridOverlay(this.scaleMode);
    this.eclipticGridGroup = grid.group;
    this.eclipticGridGroup.visible = this.overlays.eclipticGrid;
    this.eclipticGridDisposables = grid.disposables;
    this.solarRoot.add(this.eclipticGridGroup);
  }

  private rebuildOrbitLines() {
    for (const node of this.nodes.values()) {
      if (!node.orbitLine || node.config.orbitRadius <= 0) continue;
      const segments = node.config.parentId ? 96 : 220;
      const pts = sampleKeplerOrbitPoints(
        node.config.id,
        this.simTimeMs,
        this.scaleMode,
        segments
      );
      node.orbitLine.geometry.dispose();
      node.orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    }
  }

  private rebuildHohmannArcVisual() {
    for (const d of this.hohmannArcDisposables) d.dispose();
    this.hohmannArcDisposables = [];
    if (this.hohmannArcLine) {
      this.hohmannGroup.remove(this.hohmannArcLine);
      this.hohmannArcLine = undefined;
    }

    if (!this.hohmannPlan) return;
    const pts = sampleHohmannArcPoints(this.hohmannPlan, this.scaleMode, 110);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineDashedMaterial({
      color: 0x38bdf8,
      dashSize: 0.65,
      gapSize: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    line.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.hohmannGroup.add(line);
    this.hohmannArcLine = line;
    this.hohmannArcDisposables.push(geo, mat);

    if (!this.hohmannProbe) {
      this.hohmannProbe = buildTransferProbeModel();
      this.hohmannProbe.group.scale.setScalar(0.35);
      this.hohmannGroup.add(this.hohmannProbe.group);
    }
    evaluateHohmannProbePose(
      this.hohmannPlan,
      this.hohmannProgress,
      this.scaleMode,
      _probePos,
      _probeForward
    );
    this.hohmannProbe.group.position.copy(_probePos);
    _probeLook.copy(_probePos).add(_probeForward);
    this.hohmannProbe.group.lookAt(_probeLook);
  }

  private buildBodies() {
    const sphereGeo = new THREE.SphereGeometry(1, 56, 40);
    this.ownedResources.push(sphereGeo);

    for (const cfg of SOLAR_SYSTEM_BODIES) {
      const orbitGroup = new THREE.Group();
      orbitGroup.name = `${cfg.name}OrbitGroup`;

      const parentCfg = cfg.parentId ? PLANET_MAP[cfg.parentId] : undefined;
      const parentContainer =
        cfg.parentId && this.nodes.get(cfg.parentId)
          ? this.nodes.get(cfg.parentId)!.anchorGroup
          : this.solarRoot;
      if (parentCfg && (parentCfg.id === 'jupiter' || parentCfg.id === 'saturn')) {
        // Regular Jovian and Saturnian moons orbit in the planet's equatorial ring plane
        orbitGroup.rotation.z = THREE.MathUtils.degToRad(parentCfg.axialTiltDeg);
      }
      parentContainer.add(orbitGroup);

      let orbitLine: THREE.LineLoop | undefined;
      if (cfg.orbitRadius > 0 && cfg.id !== 'voyager1') {
        const segments = cfg.parentId ? 96 : 220;
        const pts = sampleKeplerOrbitPoints(cfg.id, this.simTimeMs, this.scaleMode, segments);
        const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const orbitMat = new THREE.LineBasicMaterial({
          color: cfg.kind === 'spacecraft' ? '#a78bfa' : cfg.kind === 'comet' ? '#38bdf8' : '#4b5563',
          transparent: true,
          opacity: cfg.kind === 'moon' ? 0.16 : 0.24,
        });
        orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
        orbitLine.xb = { pointerEvents: 'none', interactionEnabled: false };
        orbitGroup.add(orbitLine);
        this.ownedResources.push(orbitGeo, orbitMat);
      }

      const anchorGroup = new THREE.Group();
      anchorGroup.name = `${cfg.name}Anchor`;
      orbitGroup.add(anchorGroup);

      const tiltGroup = new THREE.Group();
      tiltGroup.name = `${cfg.name}Tilt`;
      tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.axialTiltDeg);
      anchorGroup.add(tiltGroup);

      const procDiffuse = createProceduralPlanetTexture(cfg.id);
      this.ownedResources.push(procDiffuse);

      let surfaceMat: THREE.Material;
      if (cfg.id === 'sun') {
        this.sunSurfaceMat = createSunSurfaceMaterial(procDiffuse);
        surfaceMat = this.sunSurfaceMat;
      } else if (cfg.id === 'mercury') {
        surfaceMat = createMercurySurfaceMaterial(procDiffuse);
      } else if (cfg.id === 'earth') {
        const procNight = createProceduralEarthNightTexture();
        const procNormal = createProceduralFlatNormalTexture();
        const procSpec = createProceduralEarthSpecularTexture();
        this.ownedResources.push(procNight, procNormal, procSpec);
        surfaceMat = createEarthSurfaceMaterial({
          dayMap: procDiffuse,
          nightMap: procNight,
          normalMap: procNormal,
          specularMap: procSpec,
        });
      } else {
        surfaceMat = new THREE.MeshStandardMaterial({
          map: procDiffuse,
          bumpMap: procDiffuse,
          bumpScale: cfg.bumpScale ?? 0.015,
          roughness: cfg.roughness,
          metalness: cfg.metalness,
          envMapIntensity: 0.03,
        });
      }
      this.ownedResources.push(surfaceMat);

      const sunSphereGeo = cfg.id === 'sun' ? new THREE.SphereGeometry(1, 64, 48) : sphereGeo;
      if (cfg.id === 'sun') {
        this.ownedResources.push(sunSphereGeo);
      }
      const surfaceMesh = new THREE.Mesh(sunSphereGeo, surfaceMat);
      surfaceMesh.scale.setScalar(cfg.radius);
      surfaceMesh.renderOrder = 0;
      surfaceMesh.name = cfg.name;
      surfaceMesh.userData = { planetId: cfg.id };
      surfaceMesh.xb = { pointerEvents: 'auto' };

      let craftGroup: THREE.Group | undefined;
      if (cfg.kind === 'spacecraft') {
        surfaceMesh.visible = false; // replaced visually by multi-part composite assembly
        const assembly =
          cfg.id === 'jwst'
            ? buildJwstModel()
            : cfg.id === 'parker'
              ? buildParkerModel()
              : buildVoyagerModel();
        craftGroup = assembly.group;
        craftGroup.scale.setScalar(cfg.radius);
        craftGroup.traverse((child) => {
          child.userData = { planetId: cfg.id };
          child.xb = { pointerEvents: 'auto' };
          if (child instanceof THREE.Mesh) {
            this.hitTargets.push(child);
          }
        });
        tiltGroup.add(craftGroup);
        this.ownedResources.push(...assembly.disposables);
      } else {
        tiltGroup.add(surfaceMesh);
        this.hitTargets.push(surfaceMesh);
      }

      // Generous invisible touch/ray proxy for small bodies & spacecraft
      let hitMesh: THREE.Mesh | undefined;
      if (cfg.radius < 0.75) {
        const hitMat = new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        hitMesh = new THREE.Mesh(sphereGeo, hitMat);
        hitMesh.scale.setScalar(Math.max(0.65, cfg.radius * 1.65));
        hitMesh.userData = { planetId: cfg.id };
        hitMesh.xb = { pointerEvents: 'auto' };
        tiltGroup.add(hitMesh);
        this.hitTargets.push(hitMesh);
        this.ownedResources.push(hitMat);
      }

      // Target locator reticle sprite (helpful in True-AU scale mode)
      let markerSprite: THREE.Sprite | undefined;
      if (this.markerTex && cfg.id !== 'sun') {
        const spriteMat = new THREE.SpriteMaterial({
          map: this.markerTex,
          color: new THREE.Color(cfg.accentHex),
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        });
        markerSprite = new THREE.Sprite(spriteMat);
        const initMarkerSize =
          cfg.kind === 'moon'
            ? Math.max(0.42, cfg.radius * 2.8)
            : Math.max(1.1, cfg.radius * 3.4);
        markerSprite.scale.setScalar(initMarkerSize);
        markerSprite.visible = this.overlays.markers || this.scaleMode === 'true-au';
        markerSprite.xb = { pointerEvents: 'none', interactionEnabled: false };
        anchorGroup.add(markerSprite);
        this.ownedResources.push(spriteMat);
      }

      // Sun volumetric raymarched corona, 6 prominence arches, GPU solar wind sparks, CME shockwaves & glare
      if (cfg.id === 'sun') {
        this.sunCoronaMat = createSunCoronaMaterial(cfg.radius, cfg.radius * 1.85);
        this.sunCoronaMesh = new THREE.Mesh(sphereGeo, this.sunCoronaMat);
        this.sunCoronaMesh.scale.setScalar(cfg.radius * 1.85);
        this.sunCoronaMesh.renderOrder = 1; // Draws after opaque photosphere (0) for hardware Early-Z
        this.sunCoronaMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
        tiltGroup.add(this.sunCoronaMesh);
        this.ownedResources.push(this.sunCoronaMat);

        // 6 dynamic flaring magnetic prominence loops around active sunspot latitudes (+/- 14-31 deg)
        const archSpecs: Array<[number, number, number, number, number]> = [
          [0.32, 0.34, 1.05, 0.028, 0.12],
          [1.45, -0.41, 0.92, 0.024, 0.29],
          [2.38, 0.28, 1.18, 0.032, 0.47],
          [3.52, -0.26, 0.96, 0.025, 0.64],
          [4.65, 0.46, 1.08, 0.027, 0.81],
          [5.58, -0.36, 0.86, 0.022, 0.95],
        ];
        for (const [yaw, latPitch, archScale, tubeRadius, seed] of archSpecs) {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.94, -0.21, -0.03),
            new THREE.Vector3(1.06 * archScale, -0.1, 0.05),
            new THREE.Vector3(1.16 * archScale, 0.02, 0.09),
            new THREE.Vector3(1.05 * archScale, 0.12, 0.04),
            new THREE.Vector3(0.94, 0.21, -0.02),
          ]);
          const tubeGeo = new THREE.TubeGeometry(curve, 26, tubeRadius, 7, false);
          const promMat = createSolarProminenceMaterial(seed);
          const promMesh = new THREE.Mesh(tubeGeo, promMat);
          promMesh.scale.setScalar(cfg.radius);
          promMesh.rotation.set(latPitch, yaw, (seed - 0.5) * 0.45);
          promMesh.renderOrder = 2;
          promMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
          tiltGroup.add(promMesh);
          this.prominenceMats.push(promMat);
          this.ownedResources.push(tubeGeo, promMat);
        }

        // GPU-animated Parker-spiral solar wind embers (uncorrelated hash prevents spiral dot chains)
        const windCount = 140;
        const windPos = new Float32Array(windCount * 3);
        const windDir = new Float32Array(windCount * 3);
        const windPhase = new Float32Array(windCount);
        const windSpeed = new Float32Array(windCount);
        const hash = (n: number) => {
          const x = Math.sin(n) * 43758.5453123;
          return x - Math.floor(x);
        };
        for (let i = 0; i < windCount; i++) {
          const u = (hash(i * 12.9898 + 1.2) * 2 - 1) * 0.85;
          const phi = hash(i * 78.233 + 4.7) * Math.PI * 2;
          const s = Math.sqrt(Math.max(0, 1 - u * u));
          const nx = s * Math.cos(phi);
          const nz = s * Math.sin(phi);
          const len = Math.hypot(nx, u, nz) || 1;
          windDir[i * 3] = nx / len;
          windDir[i * 3 + 1] = u / len;
          windDir[i * 3 + 2] = nz / len;
          windPhase[i] = hash(i * 39.425 + 9.1);
          windSpeed[i] = 0.055 + hash(i * 91.17 + 3.4) * 0.065;
        }
        const windGeo = new THREE.BufferGeometry();
        windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
        windGeo.setAttribute('aDir', new THREE.BufferAttribute(windDir, 3));
        windGeo.setAttribute('aPhase', new THREE.BufferAttribute(windPhase, 1));
        windGeo.setAttribute('aSpeed', new THREE.BufferAttribute(windSpeed, 1));
        this.solarWindMat = createSolarWindParticlesMaterial(cfg.radius);
        this.solarWindPoints = new THREE.Points(windGeo, this.solarWindMat);
        this.solarWindPoints.frustumCulled = false;
        this.solarWindPoints.renderOrder = 3;
        this.solarWindPoints.xb = { pointerEvents: 'none', interactionEnabled: false };
        tiltGroup.add(this.solarWindPoints);
        this.ownedResources.push(windGeo, this.solarWindMat);

        // 2 staggered Eruptive 3D CME Magnetic Shockwaves (closed sphere with 3D angular cone mask)
        const cmeCapGeo = new THREE.SphereGeometry(1, 28, 20);
        this.ownedResources.push(cmeCapGeo);
        const cmeSpecs: Array<[number, number, number]> = [
          [0.0, 0.85, 0.18],
          [0.52, 3.9, -0.22],
        ];
        for (const [offset, yaw, pitch] of cmeSpecs) {
          const cmeMat = createCmeShockwaveMaterial(offset);
          const cmeMesh = new THREE.Mesh(cmeCapGeo, cmeMat);
          cmeMesh.rotation.set(pitch, yaw, 0);
          cmeMesh.renderOrder = 3;
          cmeMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
          tiltGroup.add(cmeMesh);
          this.cmeShockwaves.push({ mesh: cmeMesh, mat: cmeMat, offset });
          this.ownedResources.push(cmeMat);
        }

        // Optical Solar Glare & 6-point Diffraction Rays Billboard
        const glareGeo = new THREE.PlaneGeometry(1, 1);
        this.sunGlareMat = createSunGlareMaterial();
        this.sunGlareMesh = new THREE.Mesh(glareGeo, this.sunGlareMat);
        this.sunGlareMesh.scale.setScalar(cfg.radius * 5.2);
        this.sunGlareMesh.renderOrder = 4;
        this.sunGlareMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
        anchorGroup.add(this.sunGlareMesh);
        this.ownedResources.push(glareGeo, this.sunGlareMat);
      }

      // Mercury's faint anti-sunward sodium exosphere tail
      let sodiumTailMesh: THREE.Mesh | undefined;
      let sodiumTailMat: THREE.ShaderMaterial | undefined;
      if (cfg.id === 'mercury') {
        sodiumTailMat = createMercurySodiumTailMaterial();
        const sodiumGeo = new THREE.ConeGeometry(0.95, 5.8, 22, 1, true);
        sodiumGeo.translate(0, -2.9, 0);
        sodiumGeo.rotateX(Math.PI / 2); // base near Mercury, opens anti-sunward along +Z
        sodiumTailMesh = new THREE.Mesh(sodiumGeo, sodiumTailMat);
        sodiumTailMesh.scale.setScalar(cfg.radius);
        sodiumTailMesh.renderOrder = 2;
        sodiumTailMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
        anchorGroup.add(sodiumTailMesh);
        this.ownedResources.push(sodiumGeo, sodiumTailMat);
      }

      // Halley's Comet dynamic anti-sunward twin tails (blue ion tail + warm dust tail)
      let cometTailGroup: THREE.Group | undefined;
      let cometIonMat: THREE.ShaderMaterial | undefined;
      let cometDustMat: THREE.ShaderMaterial | undefined;
      if (cfg.id === 'halley') {
        cometTailGroup = new THREE.Group();
        cometIonMat = createCometTailMaterial('#38bdf8');
        cometDustMat = createCometTailMaterial('#fde68a');

        const ionGeo = new THREE.ConeGeometry(0.28, 3.8, 20, 1, true);
        ionGeo.translate(0, -1.9, 0);
        ionGeo.rotateX(Math.PI / 2); // cone tip at origin, opens along +Z
        const ionMesh = new THREE.Mesh(ionGeo, cometIonMat);
        ionMesh.xb = { pointerEvents: 'none', interactionEnabled: false };

        const dustGeo = new THREE.ConeGeometry(0.45, 2.9, 20, 1, true);
        dustGeo.translate(0, -1.45, 0);
        dustGeo.rotateX(Math.PI / 2);
        const dustMesh = new THREE.Mesh(dustGeo, cometDustMat);
        dustMesh.rotation.y = 0.16; // Slight curvature offset between dust and ion tail
        dustMesh.xb = { pointerEvents: 'none', interactionEnabled: false };

        cometTailGroup.add(ionMesh, dustMesh);
        anchorGroup.add(cometTailGroup);
        this.ownedResources.push(ionGeo, dustGeo, cometIonMat, cometDustMat);
      }

      // Animated 3D Cloud Layer
      let cloudMesh: THREE.Mesh | undefined;
      if (cfg.clouds) {
        const procClouds = createProceduralCloudTexture(cfg.clouds.tint);
        const cloudMat = createCloudLayerMaterial(procClouds, cfg.clouds);
        cloudMesh = new THREE.Mesh(sphereGeo, cloudMat);
        cloudMesh.scale.setScalar(cfg.radius * cfg.clouds.scale);
        cloudMesh.renderOrder = 1;
        cloudMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
        tiltGroup.add(cloudMesh);
        this.ownedResources.push(procClouds, cloudMat);
      }

      // Atmospheric Fresnel Scattering Layer
      let atmosphereMesh: THREE.Mesh | undefined;
      if (cfg.atmosphere) {
        const atmoMat = createAtmosphereMaterial(cfg.atmosphere, cfg.radius);
        atmosphereMesh = new THREE.Mesh(sphereGeo, atmoMat);
        atmosphereMesh.scale.setScalar(cfg.radius * cfg.atmosphere.scale);
        atmosphereMesh.renderOrder = 2;
        atmosphereMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
        tiltGroup.add(atmosphereMesh);
        this.ownedResources.push(atmoMat);
      }

      // Saturn Translucent Ring Geometry with real planet-shadow shader
      let ringMesh: THREE.Mesh | undefined;
      if (cfg.rings) {
        const ringGeo = buildRadialRingGeometry(
          cfg.radius * cfg.rings.innerRadiusRatio,
          cfg.radius * cfg.rings.outerRadiusRatio,
          128
        );
        const procRing = createProceduralSaturnRingTexture();
        const ringMat = createSaturnRingMaterial(procRing, cfg.radius);
        ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2;
        ringMesh.renderOrder = 3;
        ringMesh.xb = { pointerEvents: 'none', interactionEnabled: false };
        tiltGroup.add(ringMesh);
        this.ownedResources.push(ringGeo, procRing, ringMat);
      }

      const node: PlanetNode = {
        config: cfg,
        orbitGroup,
        anchorGroup,
        tiltGroup,
        surfaceMesh,
        craftGroup,
        hitMesh,
        cloudMesh,
        atmosphereMesh,
        ringMesh,
        markerSprite,
        cometTailGroup,
        cometIonMat,
        cometDustMat,
        sodiumTailMesh,
        sodiumTailMat,
        orbitLine,
        auPos: new THREE.Vector3(),
        distanceAu: 0,
        speedKmS: 0,
        eclipticLonDeg: 0,
      };
      this.nodes.set(cfg.id, node);
      this.positionBodyOnOrbit(node);
    }
    this.emitClockAndTelemetry(true);
  }

  private buildAsteroidBelt() {
    const count = 750;
    const rockGeo = new THREE.IcosahedronGeometry(0.055, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.08,
    });
    const inst = new THREE.InstancedMesh(rockGeo, rockMat, count);
    inst.xb = { pointerEvents: 'none', interactionEnabled: false };
    this.asteroidBelt = inst;
    this.solarRoot.add(inst);
    this.ownedResources.push(rockGeo, rockMat);
    this.rebuildAsteroidBeltScale();
  }

  private rebuildAsteroidBeltScale() {
    const inst = this.asteroidBelt;
    if (!inst) return;
    const count = inst.count;
    const color = new THREE.Color();
    const minAu = 2.2;
    const maxAu = 3.2;

    for (let i = 0; i < count; i++) {
      const seed1 = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = seed1 - Math.floor(seed1);
      const seed2 = Math.sin(i * 78.233) * 24634.6345;
      const r2 = seed2 - Math.floor(seed2);
      const seed3 = Math.sin(i * 39.425) * 19372.1234;
      const r3 = seed3 - Math.floor(seed3);

      const angle = (i / count) * Math.PI * 2 + r1 * 0.25;
      const rAu = minAu + r2 * (maxAu - minAu);
      const radius = mapAuToSceneRadius(rAu, this.scaleMode);
      const y = (r3 - 0.5) * (this.scaleMode === 'true-au' ? 1.8 : 0.75);

      _dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      _dummy.rotation.set(r1 * Math.PI, r2 * Math.PI, 0);
      const s = 0.5 + r3 * 1.25;
      _dummy.scale.set(s, s * (0.65 + r1 * 0.5), s);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);

      const shade = 0.42 + r2 * 0.35;
      color.setRGB(shade * 1.05, shade * 0.98, shade * 0.9);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
  }

  private positionBodyOnOrbit(node: PlanetNode) {
    const { id, orbitRadius } = node.config;
    if (orbitRadius <= 0) {
      node.anchorGroup.position.set(0, 0, 0);
      node.auPos.set(0, 0, 0);
      node.distanceAu = 0;
      node.speedKmS = 0;
      node.eclipticLonDeg = 0;
      return;
    }
    const state = computeBodyEphemeris(
      id,
      this.simTimeMs,
      this.scaleMode,
      node.auPos,
      node.anchorGroup.position
    );
    node.distanceAu = state.distanceAu;
    node.speedKmS = state.speedKmS;
    node.eclipticLonDeg = state.eclipticLonDeg;
  }

  private emitHohmannStatus() {
    if (!this.events.onHohmannTick) return;
    if (!this.hohmannPlan) {
      this.events.onHohmannTick(null);
      return;
    }
    this.events.onHohmannTick({
      plan: this.hohmannPlan,
      progress: this.hohmannProgress,
      active: this.hohmannFlying,
      tracking: this.hohmannTracking,
    });
  }

  private emitClockAndTelemetry(force = false) {
    if (!this.events.onClockTick) return;
    const now = performance.now();
    if (!force && now - this.lastHudEmitMs < 240) return;
    this.lastHudEmitMs = now;

    let telemetry: LiveEphemerisTelemetry | null = null;
    if (this.selectedId) {
      const node = this.nodes.get(this.selectedId);
      const earthNode = this.nodes.get('earth');
      if (node && earthNode) {
        const isMoon = node.config.kind === 'moon';
        const isSun = node.config.id === 'sun';
        const parentNode = node.config.parentId ? this.nodes.get(node.config.parentId) : undefined;

        let earthDistAu = 0;
        if (isSun) {
          earthDistAu = earthNode.distanceAu;
        } else if (node.config.id === 'earth') {
          earthDistAu = 0;
        } else if (isMoon && parentNode) {
          _worldPos.copy(parentNode.auPos).add(node.auPos);
          earthDistAu = _worldPos.distanceTo(earthNode.auPos);
        } else {
          earthDistAu = node.auPos.distanceTo(earthNode.auPos);
        }

        const lightMin = earthDistAu * 8.3167;
        const earthDistLabel =
          node.config.id === 'earth'
            ? '0.00 AU (Observer)'
            : node.config.id === 'moon'
              ? `${Math.round(node.distanceAu * 149_597_870.7).toLocaleString()} km (${(lightMin * 60).toFixed(2)} ls)`
              : earthDistAu > 100
                ? `${earthDistAu.toFixed(1)} AU (${(lightMin / 60).toFixed(1)} lt-h)`
                : `${earthDistAu.toFixed(3)} AU (${lightMin.toFixed(1)} lt-m)`;

        const sunAu = isMoon && parentNode ? parentNode.distanceAu : node.distanceAu;

        telemetry = {
          planetId: node.config.id,
          timestampMs: this.simTimeMs,
          isLiveClock: this.isLiveMode && this.timeScale === 1,
          sunDistanceAu: isSun
            ? '0.000 AU'
            : `${sunAu.toFixed(4)} AU · ${(sunAu * 149.598).toFixed(1)}M km`,
          earthDistanceLabel: earthDistLabel,
          orbitalSpeedKmS: isSun ? '220 km/s (Galactic)' : `${node.speedKmS.toFixed(2)} km/s`,
          eclipticLonDeg: isSun ? 'Origin' : `${node.eclipticLonDeg.toFixed(1)}°`,
        };
      }
    }
    this.events.onClockTick(this.simTimeMs, this.isLiveMode && this.timeScale === 1, telemetry);
    if (this.hohmannFlying) {
      this.emitHohmannStatus();
    }
  }

  private upgradePlanetToUltra(id: PlanetId) {
    if (!this.preferUltraRes || this.disposed) return;
    const req = this.pendingUltraUpgrades.get(id);
    if (!req) return;
    this.pendingUltraUpgrades.delete(id);
    void this.textureStreamer.streamSingle(req, this.maxTextureAniso);
  }

  private streamPlanetaryTextures(preferUltra: boolean, maxAniso: number) {
    const requests: TextureRequest[] = [];
    this.pendingUltraUpgrades.clear();

    const sortedBodies = [...SOLAR_SYSTEM_BODIES]
      .filter((cfg) => Boolean(cfg.textures.diffuseMobile))
      .sort((a, b) => {
        if (a.id === 'earth') return -1;
        if (b.id === 'earth') return 1;
        return 0;
      });

    for (const cfg of sortedBodies) {
      const node = this.nodes.get(cfg.id);
      if (!node) continue;

      const mobileKey = cfg.textures.diffuseMobile;
      const desktopKey = cfg.textures.diffuseDesktop;

      const applySurfaceTex = (tex: THREE.Texture) => {
        if (cfg.id === 'sun' && this.sunSurfaceMat) {
          this.sunSurfaceMat.uniforms.uMap.value = tex;
        } else if (cfg.id === 'earth' || cfg.id === 'mercury') {
          const mat = node.surfaceMesh.material as THREE.ShaderMaterial;
          mat.uniforms.uDayMap.value = tex;
        } else {
          const mat = node.surfaceMesh.material as THREE.MeshStandardMaterial;
          mat.map = tex;
          mat.bumpMap = tex;
          mat.needsUpdate = true;
        }
      };

      requests.push({
        key: mobileKey,
        label: `${cfg.name} Surface`,
        isSRGB: true,
        onLoad: applySurfaceTex,
      });

      if (preferUltra && desktopKey !== mobileKey && cfg.id !== 'sun') {
        this.pendingUltraUpgrades.set(cfg.id, {
          key: desktopKey,
          label: `${cfg.name} Ultra Surface`,
          isSRGB: true,
          onLoad: applySurfaceTex,
        });
      }

      if (cfg.id === 'earth') {
        const mat = node.surfaceMesh.material as THREE.ShaderMaterial;
        if (cfg.textures.normal) {
          requests.push({
            key: cfg.textures.normal,
            label: 'Earth Normal Relief',
            isSRGB: false,
            onLoad: (tex) => {
              mat.uniforms.uNormalMap.value = tex;
            },
          });
        }
        if (cfg.textures.specular) {
          requests.push({
            key: cfg.textures.specular,
            label: 'Earth Ocean Specular',
            isSRGB: false,
            onLoad: (tex) => {
              mat.uniforms.uSpecularMap.value = tex;
            },
          });
        }
        if (cfg.textures.nightMobile) {
          requests.push({
            key: cfg.textures.nightMobile,
            label: 'Earth City Lights',
            isSRGB: true,
            onLoad: (tex) => {
              mat.uniforms.uNightMap.value = tex;
            },
          });
        }
      }

      if (cfg.clouds && node.cloudMesh) {
        const cloudKey = cfg.clouds.textureKeyMobile;
        if (cloudKey) {
          const cloudMat = node.cloudMesh.material as THREE.ShaderMaterial;
          requests.push({
            key: cloudKey,
            label: `${cfg.name} Cloud Layer`,
            isSRGB: true,
            onLoad: (tex) => {
              cloudMat.uniforms.uCloudMap.value = tex;
            },
          });
        }
      }

      if (cfg.rings && node.ringMesh) {
        const ringMat = node.ringMesh.material as THREE.ShaderMaterial;
        requests.push({
          key: cfg.rings.textureKeyMobile,
          label: `${cfg.name} Rings`,
          isSRGB: true,
          onLoad: (tex) => {
            ringMat.uniforms.uRingMap.value = tex;
          },
        });
      }
    }

    if (this.skyboxMat) {
      requests.push({
        key: 'stars_2k',
        label: 'Deep Space Milky Way',
        isSRGB: true,
        onLoad: (tex) => {
          if (this.skyboxMat) {
            this.skyboxMat.uniforms.uMap.value = tex;
          }
        },
      });
    }

    void this.textureStreamer.streamAll(requests, maxAniso, (progress) => {
      this.events.onTextureProgress(progress);
    });
  }

  update() {
    const dt = Math.min(xb.getDeltaTime(), 0.05);
    this.elapsedSeconds += dt;

    if (this.isLiveMode && this.timeScale === 1) {
      this.simTimeMs = Date.now();
    } else {
      this.simTimeMs += dt * 1000 * this.timeScale;
    }

    const sunNode = this.nodes.get('sun');
    if (sunNode) {
      sunNode.anchorGroup.getWorldPosition(_sunWorldPos);
    } else {
      _sunWorldPos.set(0, 0, 0);
    }

    const cam = xb.core.camera as THREE.PerspectiveCamera;
    cam.getWorldPosition(this.camWorldPos);
    const sunCfg = sunNode?.config;
    const sunBaseR = sunCfg
      ? (this.scaleMode === 'true-au' ? sunCfg.trueScaleRadius : sunCfg.radius) *
        this.solarRoot.scale.x
      : 3.4;

    if (this.sunSurfaceMat) {
      this.sunSurfaceMat.uniforms.uTime.value = this.elapsedSeconds;
    }
    if (this.sunCoronaMat) {
      this.sunCoronaMat.uniforms.uTime.value = this.elapsedSeconds;
      this.sunCoronaMat.uniforms.uSunCenter.value.copy(_sunWorldPos);
      this.sunCoronaMat.uniforms.uSunRadius.value = sunBaseR;
      this.sunCoronaMat.uniforms.uCoronaRadius.value = sunBaseR * 1.85;
    }
    for (const pm of this.prominenceMats) {
      pm.uniforms.uTime.value = this.elapsedSeconds;
    }
    if (this.solarWindMat) {
      this.solarWindMat.uniforms.uTime.value = this.elapsedSeconds;
    }
    for (const cme of this.cmeShockwaves) {
      cme.mat.uniforms.uTime.value = this.elapsedSeconds;
      const cycle = (this.elapsedSeconds * 0.1 + cme.offset) % 1;
      const active = cycle <= 0.72;
      cme.mesh.visible = active;
      if (active) {
        const t = cycle / 0.72;
        const r = sunCfg
          ? (this.scaleMode === 'true-au' ? sunCfg.trueScaleRadius : sunCfg.radius) *
            (1.03 + t * 0.92)
          : 3.4 * (1.03 + t * 0.92);
        cme.mesh.scale.setScalar(r);
      }
    }
    if (this.sunGlareMesh && this.sunGlareMat) {
      this.sunGlareMat.uniforms.uTime.value = this.elapsedSeconds;
      this.sunGlareMesh.lookAt(this.camWorldPos);
      const distToSun = this.camWorldPos.distanceTo(_sunWorldPos);
      const ratio = distToSun / Math.max(0.1, sunBaseR);
      // Soften glare slightly when diving close so photosphere granulation stays crystal crisp
      const closeFade = THREE.MathUtils.smoothstep(ratio, 1.55, 4.2);
      const farBoost = THREE.MathUtils.clamp(ratio * 0.08, 0.35, 1.0);
      this.sunGlareMat.uniforms.uIntensity.value =
        (this.sunSpectrumMode === 'magnetogram' ? 0.18 : 0.72) * (0.28 + 0.72 * closeFade) * farBoost;
    }
    if (this.skyboxMat) {
      this.skyboxMat.uniforms.uTime.value = this.elapsedSeconds;
    }

    // Dynamic Eye Adaptation: step exposure down gently when looking directly at or close to the Sun
    const renderer = xb.core.renderer;
    if ('toneMappingExposure' in renderer && !this.isSurfaceMode && !this.surfaceTransition) {
      cam.getWorldDirection(this.camForward);
      this.camToSun.copy(_sunWorldPos).sub(this.camWorldPos);
      const dist = Math.max(0.01, this.camToSun.length());
      this.camToSun.divideScalar(dist);
      const align = THREE.MathUtils.clamp(this.camForward.dot(this.camToSun), 0, 1);
      const proximity = THREE.MathUtils.clamp(1.0 - (dist / Math.max(0.1, sunBaseR) - 1.5) / 10.0, 0, 1);
      const targetExposure =
        1.08 - align * 0.16 - proximity * (this.sunSpectrumMode === 'magnetogram' ? 0.06 : 0.18);
      this.currentExposure = THREE.MathUtils.lerp(this.currentExposure, targetExposure, Math.min(1, dt * 3.5));
      (renderer as THREE.WebGLRenderer).toneMappingExposure = this.currentExposure;
    }

    const moonNode = this.nodes.get('moon');
    if (moonNode) {
      moonNode.anchorGroup.getWorldPosition(_moonWorldPos);
    }

    const simDaysDelta = (dt * this.timeScale) / 86_400;

    for (const node of this.nodes.values()) {
      const cfg = node.config;
      if (cfg.orbitRadius > 0) {
        this.positionBodyOnOrbit(node);
      }

      if (cfg.id === 'earth') {
        node.surfaceMesh.rotation.y = computeEarthRotationRad(this.simTimeMs);
      } else if (cfg.kind === 'spacecraft' && node.craftGroup) {
        // Point spacecraft thermal/sun shields toward the Sun dynamically
        node.anchorGroup.getWorldPosition(_worldPos);
        node.craftGroup.lookAt(_sunWorldPos);
      } else {
        const spinFactor =
          Math.abs(this.timeScale) <= 1
            ? cfg.rotationSpeed * dt * (this.timeScale === 0 ? 0.08 : 0.28)
            : cfg.rotationSpeed *
              Math.sign(this.timeScale) *
              Math.min(0.45, Math.abs(simDaysDelta) * 0.8 + dt * 0.12);
        node.surfaceMesh.rotation.y += spinFactor;
      }

      // Mercury orbital shader uSunPos + faint anti-sunward sodium tail
      if (cfg.id === 'mercury') {
        const mercMat = node.surfaceMesh.material as THREE.ShaderMaterial;
        mercMat.uniforms.uSunPos.value.copy(_sunWorldPos);
        if (node.sodiumTailMesh && node.sodiumTailMat) {
          node.anchorGroup.getWorldPosition(_worldPos);
          _antiSunDir.copy(_worldPos).sub(_sunWorldPos).normalize();
          node.sodiumTailMesh.quaternion.setFromUnitVectors(_zAxis, _antiSunDir);
          const mercR = this.scaleMode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
          const perihelionBoost = THREE.MathUtils.clamp(
            1.15 - (node.distanceAu - 0.31) * 3.2,
            0.42,
            1.0
          );
          node.sodiumTailMesh.scale.setScalar(mercR);
          node.sodiumTailMat.uniforms.uTime.value = this.elapsedSeconds;
          node.sodiumTailMat.uniforms.uIntensity.value = perihelionBoost;
        }
      }

      // Comet anti-sunward twin tails + perihelion intensity boost (fades out cleanly past ~5 AU)
      if (node.cometTailGroup && node.cometIonMat && node.cometDustMat) {
        node.anchorGroup.getWorldPosition(_worldPos);
        _antiSunDir.copy(_worldPos).sub(_sunWorldPos).normalize();
        node.cometTailGroup.quaternion.setFromUnitVectors(_zAxis, _antiSunDir);
        const solarActivity = THREE.MathUtils.clamp(1 - (node.distanceAu - 1.2) / 4.2, 0, 1);
        const perihelionIntensity =
          solarActivity * THREE.MathUtils.clamp(2.2 / Math.max(0.58, node.distanceAu), 0, 1.35);
        node.cometTailGroup.visible = perihelionIntensity > 0.02;
        node.cometTailGroup.scale.setScalar(
          (this.scaleMode === 'true-au' ? 1.25 : 0.95) * (0.35 + perihelionIntensity * 0.7)
        );
        node.cometIonMat.uniforms.uTime.value = this.elapsedSeconds;
        node.cometIonMat.uniforms.uIntensity.value = perihelionIntensity;
        node.cometDustMat.uniforms.uTime.value = this.elapsedSeconds;
        node.cometDustMat.uniforms.uIntensity.value = perihelionIntensity * 0.85;
      }

      if (node.cloudMesh && cfg.clouds) {
        if (cfg.id === 'earth') {
          node.cloudMesh.rotation.y =
            node.surfaceMesh.rotation.y + this.elapsedSeconds * cfg.clouds.speed * 0.35;
        } else {
          node.cloudMesh.rotation.y +=
            (cfg.rotationSpeed + cfg.clouds.speed) *
            dt *
            (this.timeScale === 0 ? 0.2 : Math.sign(this.timeScale) * 0.45);
        }
        const cloudMat = node.cloudMesh.material as THREE.ShaderMaterial;
        cloudMat.uniforms.uSunPos.value.copy(_sunWorldPos);
        cloudMat.uniforms.uTime.value = this.elapsedSeconds;
      }

      if (node.atmosphereMesh && cfg.atmosphere) {
        const atmoMat = node.atmosphereMesh.material as THREE.ShaderMaterial;
        node.anchorGroup.getWorldPosition(_worldPos);
        const baseR =
          (this.scaleMode === 'true-au' ? cfg.trueScaleRadius : cfg.radius) *
          this.solarRoot.scale.x;
        atmoMat.uniforms.uSunPos.value.copy(_sunWorldPos);
        atmoMat.uniforms.uPlanetCenter.value.copy(_worldPos);
        atmoMat.uniforms.uPlanetRadius.value = baseR;
        atmoMat.uniforms.uAtmoRadius.value = baseR * cfg.atmosphere.scale;
      }

      if (cfg.id === 'earth') {
        const earthMat = node.surfaceMesh.material as THREE.ShaderMaterial;
        earthMat.uniforms.uSunPos.value.copy(_sunWorldPos);
        earthMat.uniforms.uMoonWorldPos.value.copy(_moonWorldPos);
        const moonR = moonNode
          ? (this.scaleMode === 'true-au'
              ? moonNode.config.trueScaleRadius
              : moonNode.config.radius) * this.solarRoot.scale.x
          : 0.23;
        earthMat.uniforms.uMoonRadius.value = moonR;
      }

      if (node.ringMesh) {
        const ringMat = node.ringMesh.material as THREE.ShaderMaterial;
        node.anchorGroup.getWorldPosition(_worldPos);
        ringMat.uniforms.uSunPos.value.copy(_sunWorldPos);
        ringMat.uniforms.uPlanetCenter.value.copy(_worldPos);
        const r = this.scaleMode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
        ringMat.uniforms.uPlanetRadius.value = r * this.solarRoot.scale.x;
      }
    }

    // Update Hohmann transfer probe animation
    if (this.hohmannPlan && this.hohmannProbe) {
      if (this.hohmannFlying) {
        this.hohmannProgress += dt * 0.085;
        if (this.hohmannProgress >= 1) {
          this.hohmannProgress = 1;
          this.hohmannFlying = false;
          this.emitHohmannStatus();
        }
      }
      evaluateHohmannProbePose(
        this.hohmannPlan,
        this.hohmannProgress,
        this.scaleMode,
        _probePos,
        _probeForward
      );
      this.hohmannProbe.group.position.copy(_probePos);
      _probeLook.copy(_probePos).add(_probeForward);
      this.hohmannProbe.group.lookAt(_probeLook);
      if (this.hohmannProbe.plumeMesh) {
        const pulse = 0.78 + 0.35 * Math.sin(this.elapsedSeconds * 24);
        this.hohmannProbe.plumeMesh.visible = this.hohmannFlying || this.hohmannProgress < 0.05;
        this.hohmannProbe.plumeMesh.scale.set(1, 1, pulse);
      }
    }

    if (this.asteroidBelt) {
      this.asteroidBelt.rotation.y +=
        Math.abs(this.timeScale) <= 1 ? 0.004 * dt * this.timeScale : 0.008 * simDaysDelta;
    }

    this.emitClockAndTelemetry(false);

    if (this.surfaceTransition && this.surfaceWalker) {
      this.updateSurfaceTransition(dt, xb.core.camera as THREE.PerspectiveCamera);
      return;
    }

    if (this.isSurfaceMode && this.surfaceWalker) {
      const surfaceTelemetry = this.surfaceWalker.update(
        dt,
        xb.core.camera as THREE.PerspectiveCamera,
        this.isXRSession
      );
      if (surfaceTelemetry) {
        this.events.onSurfaceTick?.(surfaceTelemetry);
      }
      return;
    }

    // Track either active selected planet or Hohmann probe
    let trackedPos: THREE.Vector3 | null = null;
    if (this.hohmannTracking && this.hohmannProbe) {
      this.hohmannProbe.group.getWorldPosition(_worldPos);
      trackedPos = _worldPos;
    } else if (this.selectedId) {
      const selectedNode = this.nodes.get(this.selectedId);
      if (selectedNode) {
        selectedNode.anchorGroup.getWorldPosition(_worldPos);
        trackedPos = _worldPos;
      }
    }
    this.cameraRig?.update(dt, xb.core.camera as THREE.PerspectiveCamera, trackedPos);
  }

  private updateSurfaceTransition(dt: number, camera: THREE.PerspectiveCamera) {
    const tr = this.surfaceTransition;
    if (!tr || !this.surfaceWalker) return;

    tr.progress = Math.min(1, tr.progress + dt / tr.duration);
    const p = tr.progress;
    const cfg = PLANET_MAP[tr.planetId];
    if (!cfg) {
      this.surfaceTransition = null;
      this.hideEntryTransitionFx();
      return;
    }

    const syncEntryFx = (streakOpacity: number, veilOpacity: number, dirSign: number) => {
      if (this.entryTunnelMesh && this.entryTunnelMat) {
        this.entryTunnelMesh.visible = streakOpacity > 0.01;
        this.entryTunnelMesh.position.copy(camera.position);
        this.entryTunnelMesh.quaternion.copy(camera.quaternion);
        this.entryTunnelMat.uniforms.uTime.value = this.elapsedSeconds;
        this.entryTunnelMat.uniforms.uDirection.value = dirSign;
        this.entryTunnelMat.uniforms.uOpacity.value = streakOpacity;
        this.entryTunnelMat.uniforms.uColor.value.copy(tr.tintColor);
      }
      if (this.entryVeilMesh && this.entryVeilMat) {
        this.entryVeilMesh.visible = veilOpacity > 0.01;
        this.entryVeilMesh.position.copy(camera.position);
        this.entryVeilMat.color.copy(tr.tintColor);
        this.entryVeilMat.opacity = veilOpacity;
      }
    };

    if (tr.phase === 'entering-space') {
      const node = this.nodes.get(tr.planetId);
      if (node) {
        node.anchorGroup.getWorldPosition(_worldPos);
      } else {
        _worldPos.set(0, 0, 0);
      }
      const effR = this.scaleMode === 'true-au' ? cfg.trueScaleRadius : cfg.radius;
      const entryTarget = _worldPos.clone().addScaledVector(tr.approachDir, effR * 1.06);
      const ease = Math.pow(p, 1.85);

      camera.position.lerpVectors(tr.startCamPos, entryTarget, ease);
      const shakeAmp = Math.max(0, p - 0.35) * 0.012 * effR;
      camera.position.x += Math.sin(this.elapsedSeconds * 42) * shakeAmp;
      camera.position.y += Math.cos(this.elapsedSeconds * 37) * shakeAmp;
      camera.lookAt(_worldPos);
      camera.fov = THREE.MathUtils.lerp(tr.startFov, 74, ease);
      camera.updateProjectionMatrix();

      const streaks = THREE.MathUtils.smoothstep(p, 0.25, 0.85);
      const veil = THREE.MathUtils.smoothstep(p, 0.65, 1.0) * 0.94;
      syncEntryFx(streaks, veil, 1);

      this.events.onSurfaceTick?.({
        bodyId: cfg.id,
        bodyName: cfg.name,
        isAerostat: tr.isAerostat,
        gravityMs2: 9.81,
        elevationM: Math.round((1 - ease) * 1400 + 80),
        headingDeg: 0,
        grounded: false,
        transitionPhase: 'entering',
        transitionLabel: `Entering ${cfg.name} ${cfg.atmosphere || cfg.clouds ? 'cloud tops' : 'descent'}...`,
      });

      if (p >= 1) {
        this.activateSurfaceWorld(cfg);
        this.surfaceWalker.setTransitionActive(true, false);
        tr.phase = 'entering-descent';
        tr.progress = 0;
        tr.duration = 1.35;
        this.audio.setDiveIntensity(0.65);
      }
    } else if (tr.phase === 'entering-descent') {
      const tel = this.surfaceWalker.updateTransition(
        dt,
        p,
        'enter',
        camera,
        this.isXRSession,
        this.surfaceFog
      );
      if (tel) this.events.onSurfaceTick?.(tel);

      const veil = (1 - THREE.MathUtils.smoothstep(p, 0.0, 0.42)) * 0.92;
      const streaks = (1 - THREE.MathUtils.smoothstep(p, 0.35, 0.85)) * 0.85;
      syncEntryFx(streaks, veil, 1);

      if (p >= 1) {
        this.surfaceWalker.setTransitionActive(false);
        this.surfaceTransition = null;
        this.hideEntryTransitionFx();
        this.audio.setDiveIntensity(0.35);
      }
    } else if (tr.phase === 'exiting-ascent') {
      const tel = this.surfaceWalker.updateTransition(
        dt,
        p,
        'exit',
        camera,
        this.isXRSession,
        this.surfaceFog
      );
      if (tel) this.events.onSurfaceTick?.(tel);

      const streaks = THREE.MathUtils.smoothstep(p, 0.12, 0.72) * 0.9;
      const veil = THREE.MathUtils.smoothstep(p, 0.62, 1.0) * 0.94;
      syncEntryFx(streaks, veil, -1);

      if (p >= 1) {
        this.completeExitToOrbit(true, true);
        tr.phase = 'exiting-space';
        tr.progress = 0;
        tr.duration = 0.9;
        // Restore surface transition temporarily to finish space pullback veil dissolve
        this.surfaceTransition = tr;
      }
    } else if (tr.phase === 'exiting-space') {
      const node = this.nodes.get(tr.planetId);
      if (node) {
        node.anchorGroup.getWorldPosition(_worldPos);
      } else {
        _worldPos.set(0, 0, 0);
      }
      this.cameraRig?.update(dt, camera, _worldPos);

      const veil = (1 - THREE.MathUtils.smoothstep(p, 0.0, 0.55)) * 0.92;
      const streaks = (1 - THREE.MathUtils.smoothstep(p, 0.1, 0.68)) * 0.65;
      syncEntryFx(streaks, veil, -1);

      if (p >= 1) {
        this.surfaceTransition = null;
        this.hideEntryTransitionFx();
        this.audio.setDiveIntensity(0);
      }
    }
  }

  dispose() {
    this.disposed = true;
    if (this.textureStreamTimer !== null) {
      window.clearTimeout(this.textureStreamTimer);
      this.textureStreamTimer = null;
    }
    this.pendingUltraUpgrades.clear();
    xb.core.scene.fog = null;
    const renderer = xb.core.renderer;
    if ('toneMappingExposure' in renderer) {
      (renderer as THREE.WebGLRenderer).toneMappingExposure = 1.0;
    }
    this.surfaceWalker?.dispose();
    this.cameraRig?.dispose();
    this.textureStreamer.dispose();
    this.audio.dispose();
    this.clearHohmannTransfer();
    for (const d of this.eclipticGridDisposables) d.dispose();
    for (const res of this.ownedResources) {
      res.dispose();
    }
    this.ownedResources = [];
  }
}
