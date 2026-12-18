import * as xb from 'xrblocks';
import { SolarSystemScene } from './scene/SolarSystemScene.ts';
import { LayeredSvgStudio } from './ui/LayeredSvgStudio.ts';
import { SolarHud } from './ui/SolarHud.ts';

interface DocumentWithPermissionsPolicy extends Document {
  permissionsPolicy?: {
    allowsFeature?: (feature: string) => boolean;
  };
  featurePolicy?: {
    allowsFeature?: (feature: string) => boolean;
  };
}

function isXrPolicyBlocked(): boolean {
  const doc = document as DocumentWithPermissionsPolicy;
  const policy = doc.permissionsPolicy ?? doc.featurePolicy;
  if (!policy || typeof policy.allowsFeature !== 'function') return false;
  try {
    return policy.allowsFeature('xr-spatial-tracking') === false;
  } catch {
    return false;
  }
}

async function resolveSupportedRefSpaceType(
  session: XRSession
): Promise<XRReferenceSpaceType> {
  for (const space of ['local-floor', 'local', 'viewer'] as const) {
    try {
      await session.requestReferenceSpace(space);
      return space;
    } catch {
      // Try next fallback reference space
    }
  }
  return 'viewer';
}

async function bootstrapSolarExplorer() {
  const options = new xb.Options();
  options.xrButton.enabled = false;
  options.simulator.simulatorSettingsPanel.enabled = false;
  options.simulator.instructions.enabled = false;
  options.simulator.handPosePanel.enabled = false;
  options.simulator.defaultMode = xb.SimulatorMode.USER;
  options.webxrOptionalFeatures = ['local-floor'];
  options.hands.enabled = true;
  options.reticles.enabled = true;
  options.camera.near = 0.04;
  options.camera.far = 2500;

  let sceneScript!: SolarSystemScene;
  let hud!: SolarHud;
  const svgStudio = new LayeredSvgStudio();

  let hudIsDiveMode = false;
  let xrSupported = false;
  let supportedAr = false;
  let supportedVr = false;
  let xrRequestPending = false;
  let xrUnavailableReason: string | undefined;

  const launchXRSession = async () => {
    const mgr = xb.core.webXRSessionManager;
    if (mgr?.currentSession) {
      await mgr.currentSession.end();
      return;
    }
    const activeRendererSession = xb.core.renderer?.xr?.getSession?.();
    if (activeRendererSession) {
      await activeRendererSession.end();
      return;
    }
    if (xrRequestPending) return;

    if (xrUnavailableReason || !('xr' in navigator) || !navigator.xr) {
      hud.showTransientNotice(
        xrUnavailableReason ||
          'AR / XR requires a WebXR-capable headset or mobile AR browser. Explore in 3D view below.'
      );
      return;
    }

    if (isXrPolicyBlocked()) {
      xrUnavailableReason =
        'WebXR is restricted by the host frame permissions policy. Continue exploring in 3D view.';
      xrSupported = false;
      hud.setXRState(false, false, xrUnavailableReason);
      hud.showTransientNotice(xrUnavailableReason);
      return;
    }

    const xrSystem = navigator.xr;
    const candidates: Array<{ mode: XRSessionMode; init: XRSessionInit }> = [];
    if (supportedAr) {
      candidates.push(
        { mode: 'immersive-ar', init: { optionalFeatures: ['local-floor', 'hand-tracking'] } },
        { mode: 'immersive-ar', init: { optionalFeatures: ['local-floor'] } },
        { mode: 'immersive-ar', init: { optionalFeatures: ['local'] } },
        { mode: 'immersive-ar', init: {} }
      );
    }
    if (supportedVr) {
      candidates.push(
        { mode: 'immersive-vr', init: { optionalFeatures: ['local-floor', 'hand-tracking'] } },
        { mode: 'immersive-vr', init: { optionalFeatures: ['local-floor'] } },
        { mode: 'immersive-vr', init: {} }
      );
    }

    if (candidates.length === 0) {
      xrUnavailableReason =
        'AR / XR requires a WebXR-capable headset or mobile AR browser. Explore in 3D view below.';
      xrSupported = false;
      hud.setXRState(false, false, xrUnavailableReason);
      hud.showTransientNotice(xrUnavailableReason);
      return;
    }

    xrRequestPending = true;
    let acquiredSession: XRSession | null = null;
    let lastError: unknown = null;

    try {
      for (const candidate of candidates) {
        try {
          acquiredSession = await xrSystem.requestSession(candidate.mode, candidate.init);
          if (acquiredSession) break;
        } catch (err) {
          lastError = err;
          if (err instanceof DOMException && err.name === 'SecurityError') {
            break;
          }
        }
      }

      if (!acquiredSession) {
        const errName = lastError instanceof DOMException ? lastError.name : '';
        const errMsg = lastError instanceof Error ? lastError.message : String(lastError ?? '');
        if (errName === 'SecurityError') {
          xrUnavailableReason =
            'WebXR access is blocked in this embedded frame. Open directly on an XR-capable browser to enter AR.';
        } else if (errName === 'NotAllowedError') {
          xrUnavailableReason =
            'AR / XR permission was denied. Allow XR permissions or continue exploring in 3D view.';
        } else if (errMsg.includes('not supported') || errName === 'NotSupportedError') {
          xrUnavailableReason =
            'This device or browser does not have an active AR/VR runtime. Continue exploring in 3D view.';
        } else {
          xrUnavailableReason = `AR / XR session unavailable (${errMsg || 'unsupported configuration'}).`;
        }
        xrSupported = false;
        hud.setXRState(false, false, xrUnavailableReason);
        hud.showTransientNotice(xrUnavailableReason);
        return;
      }

      const refSpace = await resolveSupportedRefSpaceType(acquiredSession);
      xb.core.renderer.xr.setReferenceSpaceType(refSpace);

      let handedOff = false;
      if (mgr && mgr.isXRSupported() && !mgr.currentSession) {
        const origDesc = Object.getOwnPropertyDescriptor(xrSystem, 'requestSession');
        try {
          Object.defineProperty(xrSystem, 'requestSession', {
            configurable: true,
            writable: true,
            value: () => Promise.resolve(acquiredSession!),
          });
          mgr.startSession();
          handedOff = true;
        } catch {
          handedOff = false;
        } finally {
          if (origDesc) {
            Object.defineProperty(xrSystem, 'requestSession', origDesc);
          } else {
            delete (xrSystem as unknown as { requestSession?: unknown }).requestSession;
          }
        }
      }

      if (!handedOff) {
        await xb.core.renderer.xr.setSession(acquiredSession);
        acquiredSession.addEventListener(
          'end',
          () => {
            sceneScript.onXRSessionEnded();
          },
          { once: true }
        );
        sceneScript.onXRSessionStarted();
      }
    } finally {
      xrRequestPending = false;
    }
  };

  hud = new SolarHud({
    onSelectPlanet: (id) => sceneScript.selectPlanet(id),
    onFocusPlanet: () => sceneScript.setDiveMode(false),
    onToggleDive: () => {
      const nextDive = !hudIsDiveMode;
      hudIsDiveMode = nextDive;
      sceneScript.setDiveMode(nextDive);
    },
    onEnterSurface: () => {
      hudIsDiveMode = false;
      sceneScript.enterSurfaceMode();
    },
    onExitSurface: () => {
      hudIsDiveMode = false;
      sceneScript.exitSurfaceMode(true);
    },
    onSurfaceMove: (x, y) => sceneScript.setSurfaceMoveInput(x, y),
    onSurfaceSprint: (sprinting) => sceneScript.setSurfaceSprint(sprinting),
    onSurfaceJump: () => sceneScript.triggerSurfaceJump(),
    onResetView: () => {
      hudIsDiveMode = false;
      sceneScript.resetView();
    },
    onTimeScaleChange: (scale) => sceneScript.setTimeScale(scale),
    onSyncLiveTime: () => sceneScript.syncToLiveTime(),
    onJumpToTimestamp: (timestampMs, focusBody) =>
      sceneScript.setSimulationTimestamp(timestampMs, focusBody),
    onToggleScaleMode: () => {
      const next = sceneScript.getScaleMode() === 'overview' ? 'true-au' : 'overview';
      sceneScript.setScaleMode(next);
      return next;
    },
    onToggleAudio: () => sceneScript.toggleAudio(),
    onUpdateOverlays: (patch) => {
      sceneScript.setOverlays(patch);
      return sceneScript.getOverlays();
    },
    onSunSpectrumChange: (mode) => sceneScript.setSunSpectrum(mode),
    onPreviewHohmann: (target) => sceneScript.previewHohmannTransfer(target),
    onLaunchHohmann: (target) => sceneScript.launchHohmannTransfer(target),
    onTrackHohmann: () => sceneScript.trackHohmannProbe(),
    onClearHohmann: () => sceneScript.clearHohmannTransfer(),
    onEnterXR: () => {
      void launchXRSession();
    },
    onOpenSvgStudio: (planet) => svgStudio.open(planet ?? null),
  });

  sceneScript = new SolarSystemScene({
    onSelectPlanet: (planet) => {
      if (!planet) hudIsDiveMode = false;
      hud.updateSelectedPlanet(planet);
    },
    onCameraModeChange: (mode) => {
      hudIsDiveMode = mode === 'dive';
      hud.updateCameraMode(mode);
    },
    onTextureProgress: (progress) => hud.updateTextureProgress(progress),
    onXRStateChange: (inXR) => hud.setXRState(inXR, xrSupported, xrUnavailableReason),
    onClockTick: (timestampMs, isLive, telemetry) =>
      hud.updateClockAndTelemetry(timestampMs, isLive, telemetry),
    onHohmannTick: (status) => hud.updateHohmannStatus(status),
    onSurfaceTick: (status) => hud.updateSurfaceTelemetry(status),
  });

  xb.add(sceneScript);
  await xb.init(options);

  const mgr = xb.core.webXRSessionManager;
  const policyBlocked = isXrPolicyBlocked();
  if (!policyBlocked && 'xr' in navigator && navigator.xr) {
    try {
      supportedAr = await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      supportedAr = false;
    }
    try {
      supportedVr = await navigator.xr.isSessionSupported('immersive-vr');
    } catch {
      supportedVr = false;
    }
  } else if (policyBlocked) {
    xrUnavailableReason =
      'WebXR is restricted by the host frame permissions policy. Explore in 3D view below.';
  }

  xrSupported = !policyBlocked && (supportedAr || supportedVr || Boolean(mgr?.isXRSupported()));

  if (mgr) {
    mgr.addEventListener(xb.WebXRSessionEventType.SESSION_ERROR, (ev) => {
      const err = ev.error;
      const detail = err instanceof Error ? err.message : String(err);
      xrUnavailableReason = detail.includes('not supported')
        ? 'AR session configuration is not supported in this browser or preview frame. Continue exploring in 3D view.'
        : `AR session could not start: ${detail}`;
      xrSupported = false;
      hud.setXRState(false, false, xrUnavailableReason);
      hud.showTransientNotice(xrUnavailableReason);
    });
  }
  hud.setXRState(false, xrSupported, xrUnavailableReason);
}

document.addEventListener('DOMContentLoaded', () => {
  void bootstrapSolarExplorer();
});
