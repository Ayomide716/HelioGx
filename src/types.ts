export type PlanetId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'io'
  | 'europa'
  | 'ganymede'
  | 'callisto'
  | 'saturn'
  | 'titan'
  | 'enceladus'
  | 'uranus'
  | 'neptune'
  | 'pluto'
  | 'charon'
  | 'halley'
  | 'jwst'
  | 'parker'
  | 'voyager1';

export type BodyKind = 'star' | 'planet' | 'dwarf' | 'moon' | 'comet' | 'spacecraft';

export type CameraMode = 'overview' | 'orbit' | 'dive' | 'surface';

export interface SurfaceTelemetry {
  bodyId: PlanetId;
  bodyName: string;
  isAerostat: boolean;
  gravityMs2: number;
  elevationM: number;
  headingDeg: number;
  grounded: boolean;
  transitionPhase?: 'entering' | 'surface' | 'exiting';
  transitionLabel?: string;
}

export type ScaleMode = 'overview' | 'true-au';

export type SunSpectrumMode = 'visible' | 'euv304' | 'euv171' | 'magnetogram';

export type HohmannTargetId = 'venus' | 'mars' | 'jupiter' | 'saturn';

export interface AtmosphereConfig {
  color: string;
  sunsetColor?: string;
  intensity: number;
  power: number;
  scale: number;
}

export interface CloudConfig {
  scale: number;
  speed: number;
  opacity: number;
  tint: string;
  textureKeyDesktop?: string;
  textureKeyMobile?: string;
}

export interface RingConfig {
  innerRadiusRatio: number;
  outerRadiusRatio: number;
  tiltAdjust?: number;
  textureKeyDesktop: string;
  textureKeyMobile: string;
}

export interface PlanetTelemetry {
  classification: string;
  distanceFromSun: string;
  orbitalPeriod: string;
  surfaceTemp: string;
  diameter: string;
  gravity: string;
  dayLength: string;
  moons: string;
  description: string;
}

export interface PlanetTextureKeys {
  diffuseDesktop: string;
  diffuseMobile: string;
  normal?: string;
  bump?: string;
  specular?: string;
  nightDesktop?: string;
  nightMobile?: string;
}

export interface PlanetConfig {
  id: PlanetId;
  name: string;
  kind: BodyKind;
  subtitle: string;
  accentHex: string;
  /** Visual radius in overview mode (world meters) */
  radius: number;
  /** Proportional radius in True-AU mode (world meters, minimum clickable envelope handled by hit mesh) */
  trueScaleRadius: number;
  /** Semi-major axis in overview mode (world meters) */
  orbitRadius: number;
  /** Real semi-major axis in AU (for true-scale AU spacing, or parent-relative km scaled for moons) */
  semiMajorAxisAu: number;
  /** Orbital eccentricity */
  eccentricity: number;
  /** Orbital inclination in degrees */
  inclinationDeg: number;
  /** Axial obliquity in degrees */
  axialTiltDeg: number;
  /** Initial orbital phase fallback in radians */
  initialAngle: number;
  /** Orbital period in Earth days */
  orbitalPeriodDays: number;
  /** Axial spin speed */
  rotationSpeed: number;
  /** Parent body id (e.g. 'earth' for 'moon') */
  parentId?: PlanetId;
  /** Material tuning */
  roughness: number;
  metalness: number;
  bumpScale?: number;
  /** Optional layers */
  atmosphere?: AtmosphereConfig;
  clouds?: CloudConfig;
  rings?: RingConfig;
  /** Texture keys resolved via /api/planet-texture/:key */
  textures: PlanetTextureKeys;
  /** Scientific telemetry */
  telemetry: PlanetTelemetry;
}

export interface LiveEphemerisTelemetry {
  planetId: PlanetId;
  timestampMs: number;
  isLiveClock: boolean;
  sunDistanceAu: string;
  earthDistanceLabel: string;
  orbitalSpeedKmS: string;
  eclipticLonDeg: string;
}

export interface OverlayVisibility {
  orbits: boolean;
  constellations: boolean;
  eclipticGrid: boolean;
  minorBodies: boolean;
  markers: boolean;
}

export interface HohmannTransferPlan {
  targetId: HohmannTargetId;
  targetName: string;
  departureAu: number;
  arrivalAu: number;
  transferSemiMajorAu: number;
  eccentricity: number;
  flightDays: number;
  deltaV1KmS: number;
  deltaV2KmS: number;
  totalDeltaVKmS: number;
  requiredPhaseDeg: number;
  departureLonRad: number;
  arrivalLonRad: number;
}

export interface TextureLoadProgress {
  loaded: number;
  total: number;
  percent: number;
  currentLabel: string;
  failedCount: number;
  done: boolean;
}

export interface SvgLayerInfo {
  id: string;
  label: string;
  visible: boolean;
  fill: string;
  stroke: string;
  opacity: number;
}

export interface SvgTextInfo {
  index: number;
  label: string;
  value: string;
}
