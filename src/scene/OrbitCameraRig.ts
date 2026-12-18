import * as THREE from 'three';
import type { CameraMode, PlanetConfig } from '../types.ts';

export interface CameraRigCallbacks {
  onTap: (clientX: number, clientY: number) => void;
  onModeChange?: (mode: CameraMode) => void;
}

const _offset = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _shakeVec = new THREE.Vector3();

export class OrbitCameraRig {
  private domElement: HTMLElement;
  private callbacks: CameraRigCallbacks;

  private mode: CameraMode = 'overview';
  private activePlanet: PlanetConfig | null = null;
  private isXRPresenting = false;
  private surfacePaused = false;

  // Spherical coordinates
  private theta = 0.72;
  private phi = 1.05;
  private distance = 38;

  private desiredTheta = 0.72;
  private desiredPhi = 1.05;
  private desiredDistance = 38;

  private currentTarget = new THREE.Vector3(0, 0, 0);
  private panOffset = new THREE.Vector3(0, 0, 0);
  private desiredPanOffset = new THREE.Vector3(0, 0, 0);

  private currentFov = 50;
  private desiredFov = 50;
  private divePhase = 0;

  // Pointer / touch tracking
  private activePointers = new Map<number, { x: number; y: number }>();
  private pointerDownStart = new Map<number, { x: number; y: number }>();
  private maxDragDist = 0;
  private prevPinchDist = 0;
  private prevMid = { x: 0, y: 0 };
  private isPanning = false;

  private activeFocusRadius = 1;
  private isTrackingCustomTarget = false;

  constructor(domElement: HTMLElement, callbacks: CameraRigCallbacks) {
    this.domElement = domElement;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  setXRPresenting(presenting: boolean) {
    this.isXRPresenting = presenting;
    this.activePointers.clear();
  }

  setSurfacePaused(paused: boolean) {
    this.surfacePaused = paused;
    this.activePointers.clear();
    this.pointerDownStart.clear();
  }

  getMode(): CameraMode {
    return this.mode;
  }

  focusOverview(distance = 36) {
    this.mode = 'overview';
    this.activePlanet = null;
    this.isTrackingCustomTarget = false;
    this.desiredPanOffset.set(0, 0, 0);
    this.desiredTheta = 0.75;
    this.desiredPhi = 1.04;
    this.desiredDistance = distance;
    this.desiredFov = 50;
    this.callbacks.onModeChange?.('overview');
  }

  focusPlanet(
    planet: PlanetConfig,
    dive = false,
    sunlitTheta?: number,
    effectiveRadius?: number
  ) {
    const switchingBody = this.activePlanet?.id !== planet.id || this.isTrackingCustomTarget;
    this.activePlanet = planet;
    this.isTrackingCustomTarget = false;
    this.activeFocusRadius = Math.max(0.06, effectiveRadius ?? planet.radius);
    this.desiredPanOffset.set(0, 0, 0);
    if (switchingBody && sunlitTheta !== undefined && planet.id !== 'sun') {
      const targetTheta = sunlitTheta + 0.55;
      const delta = Math.atan2(
        Math.sin(targetTheta - this.theta),
        Math.cos(targetTheta - this.theta)
      );
      this.desiredTheta = this.theta + delta;
    }
    if (dive) {
      this.mode = 'dive';
      this.desiredDistance =
        planet.id === 'sun'
          ? Math.max(this.activeFocusRadius * 1.65, this.activeFocusRadius + 0.35)
          : Math.max(this.activeFocusRadius * 1.48, this.activeFocusRadius + 0.14);
      this.desiredPhi = 1.24;
      this.desiredFov = 60;
    } else {
      this.mode = 'orbit';
      const orbitRatio =
        planet.rings
          ? 4.9
          : planet.kind === 'spacecraft'
            ? 5.2
            : planet.id === 'sun'
              ? 3.2
              : 3.6;
      this.desiredDistance = Math.max(0.45, this.activeFocusRadius * orbitRatio);
      this.desiredPhi = 1.18;
      this.desiredFov = 48;
    }
    this.callbacks.onModeChange?.(this.mode);
  }

  /**
   * Used right after ascending out of a planet's atmosphere back into space:
   * starts camera right outside the cloud tops and pulls back smoothly to standard orbit.
   */
  startOrbitPullback(planet: PlanetConfig, effectiveRadius: number, worldPos: THREE.Vector3) {
    this.activePlanet = planet;
    this.isTrackingCustomTarget = false;
    this.activeFocusRadius = Math.max(0.06, effectiveRadius);
    this.currentTarget.copy(worldPos);
    this.panOffset.set(0, 0, 0);
    this.desiredPanOffset.set(0, 0, 0);

    const orbitRatio = planet.rings ? 4.9 : 3.6;
    this.distance = Math.max(this.activeFocusRadius * 1.38, this.activeFocusRadius + 0.14);
    this.desiredDistance = Math.max(0.45, this.activeFocusRadius * orbitRatio);
    this.phi = 1.22;
    this.desiredPhi = 1.18;
    this.currentFov = 68;
    this.desiredFov = 48;
    this.mode = 'orbit';
    this.callbacks.onModeChange?.('orbit');
  }

  focusCustomTarget(distance = 1.8) {
    this.activePlanet = null;
    this.isTrackingCustomTarget = true;
    this.activeFocusRadius = 0.25;
    this.mode = 'orbit';
    this.desiredPanOffset.set(0, 0, 0);
    this.desiredDistance = distance;
    this.desiredPhi = 1.15;
    this.desiredFov = 50;
    this.callbacks.onModeChange?.('orbit');
  }

  setDiveMode(dive: boolean) {
    if (!this.activePlanet) return;
    this.focusPlanet(this.activePlanet, dive, undefined, this.activeFocusRadius);
  }

  private getMinMaxDistance(): [number, number] {
    if (this.activePlanet || this.isTrackingCustomTarget) {
      const minD =
        this.mode === 'dive'
          ? this.activePlanet?.id === 'sun'
            ? Math.max(this.activeFocusRadius * 1.52, this.activeFocusRadius + 0.28)
            : Math.max(this.activeFocusRadius * 1.36, this.activeFocusRadius + 0.11)
          : Math.max(0.28, this.activeFocusRadius * 1.55);
      const maxD = Math.max(24, this.activeFocusRadius * 32);
      return [minD, maxD];
    }
    return [4.5, 920];
  }

  private bindEvents() {
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private isInsideUi(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('[data-ui-overlay="true"]'));
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.isXRPresenting || this.surfacePaused || this.isInsideUi(e.target)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.pointerDownStart.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 1) {
      this.maxDragDist = 0;
      this.isPanning = e.button === 2 || e.shiftKey;
    } else if (this.activePointers.size === 2) {
      const pts = [...this.activePointers.values()];
      this.prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this.prevMid = {
        x: (pts[0].x + pts[1].x) * 0.5,
        y: (pts[0].y + pts[1].y) * 0.5,
      };
      this.maxDragDist = 999; // prevent tap on pinch
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.isXRPresenting || this.surfacePaused) return;
    const prev = this.activePointers.get(e.pointerId);
    if (!prev) return;

    const start = this.pointerDownStart.get(e.pointerId);
    if (start) {
      this.maxDragDist = Math.max(
        this.maxDragDist,
        Math.hypot(e.clientX - start.x, e.clientY - start.y)
      );
    }

    if (this.activePointers.size === 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;

      if (this.isPanning && this.mode === 'overview') {
        const panScale = this.distance * 0.0014;
        _right.set(Math.cos(this.theta), 0, -Math.sin(this.theta));
        _up.set(0, 1, 0);
        this.desiredPanOffset.addScaledVector(_right, -dx * panScale);
        this.desiredPanOffset.addScaledVector(_up, dy * panScale);
        this.desiredPanOffset.clampLength(0, 45);
      } else {
        const rotSpeed = this.mode === 'dive' ? 0.0038 : 0.0055;
        this.desiredTheta -= dx * rotSpeed;
        this.desiredPhi -= dy * rotSpeed;
        const minPhi = this.mode === 'dive' ? 0.55 : 0.08;
        const maxPhi = this.mode === 'dive' ? 1.55 : Math.PI - 0.08;
        this.desiredPhi = THREE.MathUtils.clamp(this.desiredPhi, minPhi, maxPhi);
      }
    } else if (this.activePointers.size === 2) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = [...this.activePointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = {
        x: (pts[0].x + pts[1].x) * 0.5,
        y: (pts[0].y + pts[1].y) * 0.5,
      };
      if (this.prevPinchDist > 0) {
        const ratio = this.prevPinchDist / Math.max(10, dist);
        const [minD, maxD] = this.getMinMaxDistance();
        this.desiredDistance = THREE.MathUtils.clamp(
          this.desiredDistance * ratio,
          minD,
          maxD
        );
      }
      if (this.mode === 'overview') {
        const mdx = mid.x - this.prevMid.x;
        const mdy = mid.y - this.prevMid.y;
        const panScale = this.distance * 0.0014;
        _right.set(Math.cos(this.theta), 0, -Math.sin(this.theta));
        this.desiredPanOffset.addScaledVector(_right, -mdx * panScale);
        this.desiredPanOffset.y += mdy * panScale;
        this.desiredPanOffset.clampLength(0, 45);
      }
      this.prevPinchDist = dist;
      this.prevMid = mid;
      return;
    }

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.activePointers.has(e.pointerId)) return;
    const wasSingleTap =
      this.activePointers.size === 1 &&
      this.maxDragDist < 6 &&
      e.button === 0 &&
      !this.isXRPresenting;

    this.activePointers.delete(e.pointerId);
    this.pointerDownStart.delete(e.pointerId);

    if (this.activePointers.size < 2) {
      this.prevPinchDist = 0;
    }
    if (wasSingleTap && !this.isInsideUi(e.target)) {
      this.callbacks.onTap(e.clientX, e.clientY);
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.isXRPresenting || this.surfacePaused || this.isInsideUi(e.target)) return;
    e.preventDefault();
    const [minD, maxD] = this.getMinMaxDistance();
    const zoomFactor = 1 + Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * 0.0012);
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance * zoomFactor,
      minD,
      maxD
    );
  };

  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    trackedWorldPos: THREE.Vector3 | null
  ) {
    if (this.isXRPresenting || this.surfacePaused) return;

    const clampedDt = Math.min(dt, 0.05);
    const damp = 1 - Math.exp(-7.5 * clampedDt);
    const targetDamp = 1 - Math.exp(-9.0 * clampedDt);

    this.theta = THREE.MathUtils.lerp(this.theta, this.desiredTheta, damp);
    this.phi = THREE.MathUtils.lerp(this.phi, this.desiredPhi, damp);
    this.distance = THREE.MathUtils.lerp(this.distance, this.desiredDistance, damp);
    this.panOffset.lerp(this.desiredPanOffset, damp);
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, this.desiredFov, damp);

    if (Math.abs(camera.fov - this.currentFov) > 0.02) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    if (trackedWorldPos && (this.activePlanet || this.isTrackingCustomTarget)) {
      // Snap tightly once locked so rapidly orbiting planets never lag into the camera
      const trackStiffness =
        this.currentTarget.distanceTo(trackedWorldPos) < this.activeFocusRadius * 4.5
          ? 1 - Math.exp(-32 * clampedDt)
          : targetDamp;
      this.currentTarget.lerp(trackedWorldPos, trackStiffness);
    } else {
      _lookTarget.copy(this.panOffset);
      this.currentTarget.lerp(_lookTarget, targetDamp);
    }

    const sinPhi = Math.sin(this.phi);
    _offset.set(
      this.distance * sinPhi * Math.sin(this.theta),
      this.distance * Math.cos(this.phi),
      this.distance * sinPhi * Math.cos(this.theta)
    );

    camera.position.copy(this.currentTarget).add(_offset);

    // Dive Mode immersion cues: subtle atmospheric turbulence shake + horizon-skimming look
    if (this.mode === 'dive' && this.activePlanet) {
      this.divePhase += clampedDt * 8.5;
      const hasAtmo = Boolean(this.activePlanet.atmosphere || this.activePlanet.clouds);
      const shakeAmp = (hasAtmo ? 0.0038 : 0.0015) * this.activeFocusRadius;
      _shakeVec.set(
        Math.sin(this.divePhase * 1.7) * shakeAmp,
        Math.cos(this.divePhase * 2.3) * shakeAmp * 0.7,
        Math.sin(this.divePhase * 1.3 + 1.0) * shakeAmp
      );
      camera.position.add(_shakeVec);
      _lookTarget.copy(this.currentTarget);
      _lookTarget.y += this.activeFocusRadius * 0.14;
      camera.lookAt(_lookTarget);
    } else {
      camera.lookAt(this.currentTarget);
    }
  }

  dispose() {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.domElement.removeEventListener('wheel', this.onWheel);
    this.domElement.removeEventListener('contextmenu', this.onContextMenu);
  }
}
