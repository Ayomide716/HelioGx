import { SOLAR_SYSTEM_BODIES } from '../data/solarSystemData.ts';
import {
  ASTRONOMICAL_EVENTS,
  formatUtcTimestamp,
} from '../physics/ephemeris.ts';
import type { HohmannLiveStatus } from '../scene/SolarSystemScene.ts';
import { canWalkOnBody } from '../scene/SurfaceWalkerScene.ts';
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

export interface SolarHudCallbacks {
  onSelectPlanet: (id: PlanetId) => void;
  onFocusPlanet: () => void;
  onToggleDive: () => void;
  onEnterSurface: () => void;
  onExitSurface: () => void;
  onSurfaceMove: (x: number, y: number) => void;
  onSurfaceSprint: (sprinting: boolean) => void;
  onSurfaceJump: () => void;
  onResetView: () => void;
  onTimeScaleChange: (scale: number) => void;
  onSyncLiveTime: () => void;
  onJumpToTimestamp: (timestampMs: number, focusBody?: PlanetId) => void;
  onToggleScaleMode: () => ScaleMode;
  onToggleAudio: () => boolean;
  onUpdateOverlays: (patch: Partial<OverlayVisibility>) => OverlayVisibility;
  onSunSpectrumChange: (mode: SunSpectrumMode) => void;
  onPreviewHohmann: (target: HohmannTargetId) => HohmannTransferPlan;
  onLaunchHohmann: (target: HohmannTargetId) => HohmannTransferPlan;
  onTrackHohmann: () => void;
  onClearHohmann: () => void;
  onEnterXR: () => void;
  onOpenSvgStudio: (planet?: PlanetConfig | null) => void;
}

const TIME_PRESETS: Array<{ label: string; value: number }> = [
  { label: 'Pause', value: 0 },
  { label: 'Live', value: 1 },
  { label: '1d/s', value: 86_400 },
  { label: '1mo/s', value: 2_592_000 },
  { label: '1yr/s', value: 31_557_600 },
  { label: 'Rev', value: -2_592_000 },
];

type PopoverKind = 'events' | 'mission' | 'overlays' | null;

export class SolarHud {
  private root: HTMLDivElement;
  private callbacks: SolarHudCallbacks;

  private planetButtons = new Map<PlanetId, HTMLButtonElement>();
  private timePresetButtons = new Map<number, HTMLButtonElement>();

  private clockDotEl!: HTMLSpanElement;
  private clockTextEl!: HTMLSpanElement;
  private scaleBtn!: HTMLButtonElement;
  private audioBtn!: HTMLButtonElement;
  private eventsBtn!: HTMLButtonElement;
  private missionBtn!: HTMLButtonElement;
  private overlaysBtn!: HTMLButtonElement;

  private loadingLine!: HTMLDivElement;
  private loadingPct!: HTMLSpanElement;

  private popoverEl!: HTMLDivElement;
  private activePopover: PopoverKind = null;
  private dateInput!: HTMLInputElement;
  private missionTargetSelect: HohmannTargetId = 'mars';
  private missionTargetButtons = new Map<HohmannTargetId, HTMLButtonElement>();
  private missionStatsEl!: HTMLDivElement;
  private missionTrackBtn!: HTMLButtonElement;
  private overlayState: OverlayVisibility = {
    orbits: true,
    constellations: true,
    eclipticGrid: false,
    minorBodies: true,
    markers: false,
  };
  private overlayCheckButtons = new Map<keyof OverlayVisibility, HTMLButtonElement>();

  private dockContainer!: HTMLDivElement;
  private restoreControlsBtn!: HTMLButtonElement;
  private dockCollapsed = false;

  private drawerEl!: HTMLElement;
  private drawerTitle!: HTMLHeadingElement;
  private drawerSubtitle!: HTMLParagraphElement;
  private drawerDetailsWrap!: HTMLDivElement;
  private drawerDetailsOpen = false;
  private drawerDetailsBtn!: HTMLButtonElement;
  private drawerDesc!: HTMLParagraphElement;
  private drawerStatsGrid!: HTMLDivElement;
  private liveSunDistEl?: HTMLDivElement;
  private liveEarthDistEl?: HTMLDivElement;
  private liveSpeedEl?: HTMLDivElement;
  private liveLonEl?: HTMLDivElement;
  private diveBtn!: HTMLButtonElement;
  private walkBtn!: HTMLButtonElement;
  private sunSpectrumRow!: HTMLDivElement;
  private sunSpectrumButtons = new Map<SunSpectrumMode, HTMLButtonElement>();
  private activeSunSpectrum: SunSpectrumMode = 'visible';
  private surfaceOverlayEl!: HTMLDivElement;
  private surfaceInfoEl!: HTMLSpanElement;
  private sprintToggleBtn?: HTMLButtonElement;
  private joystickResetFn?: () => void;
  private isTouchSprint = false;
  private xrBtn!: HTMLButtonElement;
  private toastEl!: HTMLDivElement;
  private toastTimer?: number;

  private currentPlanet: PlanetConfig | null = null;
  private currentMode: CameraMode = 'overview';

  constructor(callbacks: SolarHudCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.id = 'solar-hud';
    this.root.setAttribute('data-ui-overlay', 'true');
    this.root.className =
      'fixed inset-0 z-20 pointer-events-none flex flex-col justify-between select-none';

    this.buildTopBar();
    this.buildToast();
    this.buildBottomSection();
    document.body.appendChild(this.root);
  }

  private buildTopBar() {
    const headerWrap = document.createElement('div');
    headerWrap.setAttribute('data-ui-overlay', 'true');
    headerWrap.className = 'pointer-events-auto w-full bg-black/85 border-b border-white/10';

    const header = document.createElement('header');
    header.className = 'w-full h-10 px-3 flex items-center justify-between gap-2.5';

    const brand = document.createElement('button');
    brand.type = 'button';
    brand.className =
      'font-display text-sm font-semibold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer hover:text-cyan-300 transition-colors';
    brand.textContent = 'HeliosXR';
    brand.addEventListener('click', () => this.callbacks.onResetView());
    header.appendChild(brand);

    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Celestial Bodies');
    nav.className = 'flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto no-scrollbar';

    for (const body of SOLAR_SYSTEM_BODIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors text-slate-400 hover:text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400';
      btn.textContent = body.name;
      btn.title = `${body.name} · ${body.subtitle}`;
      btn.addEventListener('click', () => this.callbacks.onSelectPlanet(body.id));
      this.planetButtons.set(body.id, btn);
      nav.appendChild(btn);
    }
    header.appendChild(nav);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1.5 shrink-0';

    this.loadingPct = document.createElement('span');
    this.loadingPct.className =
      'font-mono-tabular text-[11px] text-cyan-300/90 whitespace-nowrap transition-opacity duration-300';
    this.loadingPct.textContent = '0%';
    actions.appendChild(this.loadingPct);

    this.scaleBtn = document.createElement('button');
    this.scaleBtn.type = 'button';
    this.scaleBtn.className =
      'px-2 py-1 text-[11px] font-medium text-slate-200 bg-white/8 hover:bg-white/15 border border-white/12 rounded whitespace-nowrap shrink-0 transition-colors';
    this.scaleBtn.textContent = 'Overview Scale';
    this.scaleBtn.title = 'Toggle between compact Overview and proportional True AU distances';
    this.scaleBtn.addEventListener('click', () => {
      const next = this.callbacks.onToggleScaleMode();
      this.scaleBtn.textContent = next === 'true-au' ? 'True AU' : 'Overview Scale';
      this.scaleBtn.className =
        next === 'true-au'
          ? 'px-2 py-1 text-[11px] font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded whitespace-nowrap shrink-0 transition-colors'
          : 'px-2 py-1 text-[11px] font-medium text-slate-200 bg-white/8 hover:bg-white/15 border border-white/12 rounded whitespace-nowrap shrink-0 transition-colors';
    });
    actions.appendChild(this.scaleBtn);

    this.audioBtn = document.createElement('button');
    this.audioBtn.type = 'button';
    this.audioBtn.className =
      'hidden sm:inline-flex items-center px-2 py-1 text-[11px] font-medium text-slate-300 bg-white/8 hover:bg-white/15 border border-white/12 rounded whitespace-nowrap shrink-0 transition-colors';
    this.audioBtn.textContent = 'Audio';
    this.audioBtn.title = 'Toggle procedural Web Audio space soundscape';
    this.audioBtn.addEventListener('click', () => {
      const enabled = this.callbacks.onToggleAudio();
      this.audioBtn.textContent = enabled ? 'Audio On' : 'Audio';
      this.audioBtn.className = enabled
        ? 'hidden sm:inline-flex items-center px-2 py-1 text-[11px] font-semibold text-black bg-emerald-400 hover:bg-emerald-300 rounded whitespace-nowrap shrink-0 transition-colors'
        : 'hidden sm:inline-flex items-center px-2 py-1 text-[11px] font-medium text-slate-300 bg-white/8 hover:bg-white/15 border border-white/12 rounded whitespace-nowrap shrink-0 transition-colors';
    });
    actions.appendChild(this.audioBtn);

    const diagramBtn = document.createElement('button');
    diagramBtn.type = 'button';
    diagramBtn.className =
      'hidden md:inline-flex items-center px-2 py-1 text-[11px] font-medium text-slate-200 bg-white/8 hover:bg-white/15 border border-white/12 rounded whitespace-nowrap shrink-0 transition-colors';
    diagramBtn.textContent = 'Layers';
    diagramBtn.addEventListener('click', () =>
      this.callbacks.onOpenSvgStudio(this.currentPlanet)
    );
    actions.appendChild(diagramBtn);

    this.xrBtn = document.createElement('button');
    this.xrBtn.type = 'button';
    this.xrBtn.className =
      'inline-flex items-center px-2.5 py-1 text-[11px] font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded whitespace-nowrap shrink-0 transition-colors';
    this.xrBtn.textContent = 'Enter AR / XR';
    this.xrBtn.addEventListener('click', () => this.callbacks.onEnterXR());
    actions.appendChild(this.xrBtn);

    header.appendChild(actions);
    headerWrap.appendChild(header);

    const track = document.createElement('div');
    track.className = 'w-full h-[2px] bg-transparent overflow-hidden';
    this.loadingLine = document.createElement('div');
    this.loadingLine.className = 'h-full bg-cyan-400 transition-all duration-200 w-0';
    track.appendChild(this.loadingLine);
    headerWrap.appendChild(track);

    this.root.appendChild(headerWrap);
  }

  private buildToast() {
    this.toastEl = document.createElement('div');
    this.toastEl.setAttribute('data-ui-overlay', 'true');
    this.toastEl.className =
      'pointer-events-none self-center mt-2 mx-4 px-3 py-1.5 rounded-md bg-black/90 border border-white/15 text-[11px] text-slate-200 max-w-md text-center opacity-0 transition-opacity duration-200 hidden';
    this.root.appendChild(this.toastEl);
  }

  private buildBottomSection() {
    const bottomWrap = document.createElement('div');
    bottomWrap.className =
      'w-full flex flex-col items-center gap-1.5 px-2.5 pb-2.5 pointer-events-none';

    // Single compact contextual popover slot (Date/Events, Hohmann Mission, or Overlays) anchored above dock
    this.popoverEl = document.createElement('div');
    this.popoverEl.setAttribute('data-ui-overlay', 'true');
    this.popoverEl.className =
      'pointer-events-auto hidden w-full max-w-lg bg-black/92 border border-white/14 rounded-lg px-3.5 py-2.5 text-xs';
    bottomWrap.appendChild(this.popoverEl);

    // Compact Surface Walk HUD & 360° Dual-Thumb Controls (shown only during first-person surface / cloud deck mode)
    this.surfaceOverlayEl = document.createElement('div');
    this.surfaceOverlayEl.setAttribute('data-ui-overlay', 'true');
    this.surfaceOverlayEl.className =
      'hidden w-full max-w-2xl flex items-end justify-between gap-2 pointer-events-none';

    // Left-thumb 360° Analog Virtual Joystick
    const joySize = 104;
    const maxRadius = 34;
    const joyBase = document.createElement('div');
    joyBase.setAttribute('data-ui-overlay', 'true');
    joyBase.setAttribute('aria-label', 'Walk Joystick');
    joyBase.className =
      'pointer-events-auto relative w-[104px] h-[104px] rounded-full bg-black/78 border border-white/22 flex items-center justify-center touch-none select-none shrink-0';

    const joyCross = document.createElement('div');
    joyCross.className =
      'pointer-events-none absolute inset-3 rounded-full border border-white/10';
    joyBase.appendChild(joyCross);

    const joyKnob = document.createElement('div');
    joyKnob.className =
      'pointer-events-none w-10 h-10 rounded-full bg-cyan-400/90 border border-white/60 shadow-md transition-transform duration-75';
    joyBase.appendChild(joyKnob);

    let joyPointerId: number | null = null;
    const updateStickFromPointer = (clientX: number, clientY: number) => {
      const rect = joyBase.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        const k = maxRadius / dist;
        dx *= k;
        dy *= k;
      }
      joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      const normX = dx / maxRadius;
      const normY = -dy / maxRadius;
      const mag = Math.hypot(normX, normY);
      if (mag < 0.12) {
        this.callbacks.onSurfaceMove(0, 0);
      } else {
        this.callbacks.onSurfaceMove(normX, normY);
      }
    };

    const resetStick = () => {
      joyPointerId = null;
      joyKnob.style.transform = 'translate(0px, 0px)';
      joyKnob.className =
        'pointer-events-none w-10 h-10 rounded-full bg-cyan-400/90 border border-white/60 shadow-md transition-transform duration-75';
      this.callbacks.onSurfaceMove(0, 0);
    };
    this.joystickResetFn = resetStick;

    joyBase.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (joyPointerId !== null) return;
      joyPointerId = e.pointerId;
      try {
        joyBase.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
      joyKnob.className =
        'pointer-events-none w-10 h-10 rounded-full bg-cyan-300 border border-white shadow-md';
      updateStickFromPointer(e.clientX, e.clientY);
    });

    joyBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.stopPropagation();
      updateStickFromPointer(e.clientX, e.clientY);
    });

    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== joyPointerId) return;
      e.stopPropagation();
      try {
        joyBase.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      resetStick();
    };
    joyBase.addEventListener('pointerup', endStick);
    joyBase.addEventListener('pointercancel', endStick);

    // Right-thumb action cluster + live elevation/gravity telemetry
    const rightCol = document.createElement('div');
    rightCol.className = 'flex flex-col items-end gap-1.5 pointer-events-none';

    const touchActionsRow = document.createElement('div');
    touchActionsRow.setAttribute('data-ui-overlay', 'true');
    touchActionsRow.className = 'pointer-events-auto flex items-center gap-1.5';

    const sprintBtn = document.createElement('button');
    sprintBtn.type = 'button';
    sprintBtn.textContent = 'Run';
    sprintBtn.className =
      'px-3 h-10 flex items-center justify-center rounded-lg bg-black/82 border border-white/20 text-xs font-semibold text-slate-200 active:bg-cyan-400 active:text-black transition-colors select-none touch-none';
    sprintBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.isTouchSprint = !this.isTouchSprint;
      this.callbacks.onSurfaceSprint(this.isTouchSprint);
      sprintBtn.className = this.isTouchSprint
        ? 'px-3 h-10 flex items-center justify-center rounded-lg bg-cyan-400 border border-cyan-300 text-xs font-semibold text-black transition-colors select-none touch-none'
        : 'px-3 h-10 flex items-center justify-center rounded-lg bg-black/82 border border-white/20 text-xs font-semibold text-slate-200 active:bg-cyan-400 active:text-black transition-colors select-none touch-none';
    });
    this.sprintToggleBtn = sprintBtn;

    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.textContent = 'Jump';
    jumpBtn.className =
      'px-4 h-10 flex items-center justify-center rounded-lg bg-emerald-400/25 border border-emerald-400/50 active:bg-emerald-400 active:text-black text-xs font-semibold text-emerald-200 transition-colors select-none touch-none';
    jumpBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onSurfaceJump();
    });

    touchActionsRow.append(sprintBtn, jumpBtn);

    const statusCard = document.createElement('div');
    statusCard.setAttribute('data-ui-overlay', 'true');
    statusCard.className =
      'pointer-events-auto bg-black/88 border border-white/14 rounded-lg px-2.5 py-2 flex flex-col items-end gap-1.5 text-right';

    this.surfaceInfoEl = document.createElement('span');
    this.surfaceInfoEl.className = 'font-mono-tabular text-[11px] text-emerald-300';
    this.surfaceInfoEl.textContent = 'Surface Ready';

    const hintRow = document.createElement('div');
    hintRow.className = 'flex items-center gap-2';

    const hintText = document.createElement('span');
    hintText.className = 'hidden sm:inline text-[10px] text-slate-400';
    hintText.textContent = 'WASD Move · Drag Look · Space Jump';

    const exitSurfaceBtn = document.createElement('button');
    exitSurfaceBtn.type = 'button';
    exitSurfaceBtn.className =
      'px-2.5 py-1 text-[11px] font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded whitespace-nowrap transition-colors';
    exitSurfaceBtn.textContent = 'Return to Orbit';
    exitSurfaceBtn.addEventListener('click', () => this.callbacks.onExitSurface());

    hintRow.append(hintText, exitSurfaceBtn);
    statusCard.append(this.surfaceInfoEl, hintRow);

    rightCol.append(touchActionsRow, statusCard);
    this.surfaceOverlayEl.append(joyBase, rightCol);
    bottomWrap.appendChild(this.surfaceOverlayEl);
    void joySize;

    // Compact slide-up planet telemetry drawer
    this.drawerEl = document.createElement('section');
    this.drawerEl.setAttribute('data-ui-overlay', 'true');
    this.drawerEl.setAttribute('aria-label', 'Planet Telemetry');
    this.drawerEl.className =
      'pointer-events-auto w-full max-w-lg bg-black/90 border border-white/12 rounded-lg px-3.5 py-2.5 transition-all duration-200 ease-out translate-y-4 opacity-0 hidden';

    const topRow = document.createElement('div');
    topRow.className = 'flex items-center justify-between gap-2';

    const titleCol = document.createElement('div');
    titleCol.className = 'min-w-0';
    this.drawerTitle = document.createElement('h2');
    this.drawerTitle.className =
      'font-display text-base font-semibold text-white tracking-tight truncate';
    this.drawerSubtitle = document.createElement('p');
    this.drawerSubtitle.className = 'text-[11px] text-slate-400 truncate';
    titleCol.appendChild(this.drawerTitle);
    titleCol.appendChild(this.drawerSubtitle);

    const btnRow = document.createElement('div');
    btnRow.className = 'flex items-center gap-1.5 shrink-0';

    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className =
      'px-2.5 py-1 text-[11px] font-medium text-white bg-white/10 hover:bg-white/18 rounded whitespace-nowrap shrink-0 transition-colors';
    focusBtn.textContent = 'Focus';
    focusBtn.addEventListener('click', () => this.callbacks.onFocusPlanet());

    this.diveBtn = document.createElement('button');
    this.diveBtn.type = 'button';
    this.diveBtn.className =
      'px-2.5 py-1 text-[11px] font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded whitespace-nowrap shrink-0 transition-colors';
    this.diveBtn.textContent = 'Dive';
    this.diveBtn.addEventListener('click', () => this.callbacks.onToggleDive());

    this.walkBtn = document.createElement('button');
    this.walkBtn.type = 'button';
    this.walkBtn.className =
      'hidden px-2.5 py-1 text-[11px] font-semibold text-black bg-emerald-400 hover:bg-emerald-300 rounded whitespace-nowrap shrink-0 transition-colors';
    this.walkBtn.textContent = 'Walk';
    this.walkBtn.title = 'Land and explore the surface or upper cloud deck in first-person';
    this.walkBtn.addEventListener('click', () => {
      if (this.currentMode === 'surface') {
        this.callbacks.onExitSurface();
      } else {
        this.callbacks.onEnterSurface();
      }
    });

    this.drawerDetailsBtn = document.createElement('button');
    this.drawerDetailsBtn.type = 'button';
    this.drawerDetailsBtn.className =
      'px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-white/8 hover:bg-white/15 rounded whitespace-nowrap shrink-0 transition-colors';
    this.drawerDetailsBtn.textContent = 'Info';
    this.drawerDetailsBtn.addEventListener('click', () => this.toggleDrawerDetails());

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className =
      'px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-white border border-white/12 hover:bg-white/10 rounded whitespace-nowrap shrink-0 transition-colors';
    resetBtn.textContent = 'Reset';
    resetBtn.addEventListener('click', () => this.callbacks.onResetView());

    btnRow.appendChild(focusBtn);
    btnRow.appendChild(this.diveBtn);
    btnRow.appendChild(this.walkBtn);
    btnRow.appendChild(this.drawerDetailsBtn);
    btnRow.appendChild(resetBtn);

    topRow.appendChild(titleCol);
    topRow.appendChild(btnRow);
    this.drawerEl.appendChild(topRow);

    // Solar Observatory SDO Wavelength Switcher (visible only when Sun is selected)
    this.sunSpectrumRow = document.createElement('div');
    this.sunSpectrumRow.className =
      'hidden mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap';
    const specLabel = document.createElement('span');
    specLabel.className = 'text-[10px] font-medium uppercase tracking-wider text-amber-300/90';
    specLabel.textContent = 'SDO Spectrum';
    const specGroup = document.createElement('div');
    specGroup.className = 'flex items-center gap-1';

    const spectrumModes: Array<{ mode: SunSpectrumMode; label: string; title: string }> = [
      { mode: 'visible', label: 'Visible', title: '5,772 K Photosphere Continuum' },
      { mode: 'euv304', label: '304 Å', title: 'He II Chromosphere & Transition Region' },
      { mode: 'euv171', label: '171 Å', title: 'Fe IX EUV Coronal Magnetic Loops' },
      { mode: 'magnetogram', label: 'Mag', title: 'SDO HMI Magnetic Polarity Map' },
    ];
    for (const item of spectrumModes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = item.label;
      btn.title = item.title;
      btn.addEventListener('click', () => {
        this.activeSunSpectrum = item.mode;
        this.refreshSunSpectrumButtons();
        this.callbacks.onSunSpectrumChange(item.mode);
      });
      this.sunSpectrumButtons.set(item.mode, btn);
      specGroup.appendChild(btn);
    }
    this.refreshSunSpectrumButtons();
    this.sunSpectrumRow.append(specLabel, specGroup);
    this.drawerEl.appendChild(this.sunSpectrumRow);

    this.drawerDetailsWrap = document.createElement('div');
    this.drawerDetailsWrap.className =
      'hidden mt-2.5 pt-2.5 border-t border-white/10 max-h-[34vh] overflow-y-auto';

    this.drawerDesc = document.createElement('p');
    this.drawerDesc.className = 'text-xs text-slate-300 leading-relaxed mb-2.5';
    this.drawerDetailsWrap.appendChild(this.drawerDesc);

    this.drawerStatsGrid = document.createElement('div');
    this.drawerStatsGrid.className = 'grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 mb-2.5';
    this.drawerDetailsWrap.appendChild(this.drawerStatsGrid);

    const svgBtn = document.createElement('button');
    svgBtn.type = 'button';
    svgBtn.className =
      'px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200 border border-cyan-400/30 hover:bg-cyan-400/10 rounded whitespace-nowrap transition-colors';
    svgBtn.textContent = 'Open Layered Diagram';
    svgBtn.addEventListener('click', () =>
      this.callbacks.onOpenSvgStudio(this.currentPlanet)
    );
    this.drawerDetailsWrap.appendChild(svgBtn);

    this.drawerEl.appendChild(this.drawerDetailsWrap);
    bottomWrap.appendChild(this.drawerEl);

    // Compact single-row bottom dock
    this.dockContainer = document.createElement('div');
    this.dockContainer.setAttribute('data-ui-overlay', 'true');
    this.dockContainer.className =
      'pointer-events-auto max-w-full bg-black/90 border border-white/12 rounded-lg px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar';

    const presetRow = document.createElement('div');
    presetRow.className = 'flex items-center gap-0.5 shrink-0';
    for (const preset of TIME_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors';
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        this.setTimeScaleUi(preset.value);
        this.callbacks.onTimeScaleChange(preset.value);
      });
      this.timePresetButtons.set(preset.value, btn);
      presetRow.appendChild(btn);
    }
    this.dockContainer.appendChild(presetRow);

    // Clickable Live UTC Clock pill (opens Date & Astronomical Events popover)
    this.eventsBtn = document.createElement('button');
    this.eventsBtn.type = 'button';
    this.eventsBtn.className =
      'flex items-center gap-1.5 px-2 py-1 rounded bg-white/6 hover:bg-white/14 border border-white/10 shrink-0 transition-colors';
    this.eventsBtn.title = 'Jump to astronomical dates & eclipses';

    this.clockDotEl = document.createElement('span');
    this.clockDotEl.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0';
    this.eventsBtn.appendChild(this.clockDotEl);

    this.clockTextEl = document.createElement('span');
    this.clockTextEl.className =
      'font-mono-tabular text-[11px] text-slate-200 whitespace-nowrap';
    this.clockTextEl.textContent = formatUtcTimestamp(Date.now());
    this.eventsBtn.appendChild(this.clockTextEl);
    this.eventsBtn.addEventListener('click', () => this.togglePopover('events'));
    this.dockContainer.appendChild(this.eventsBtn);

    const syncNowBtn = document.createElement('button');
    syncNowBtn.type = 'button';
    syncNowBtn.className =
      'px-1.5 py-1 text-[10px] font-medium text-cyan-300 hover:text-black hover:bg-cyan-400 border border-cyan-400/30 rounded whitespace-nowrap shrink-0 transition-colors';
    syncNowBtn.textContent = 'Now';
    syncNowBtn.title = 'Snap orbits to real-time current UTC';
    syncNowBtn.addEventListener('click', () => {
      this.setTimeScaleUi(1);
      this.callbacks.onSyncLiveTime();
    });
    this.dockContainer.appendChild(syncNowBtn);

    this.missionBtn = document.createElement('button');
    this.missionBtn.type = 'button';
    this.missionBtn.className =
      'px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-white/8 hover:bg-white/15 rounded whitespace-nowrap shrink-0 transition-colors';
    this.missionBtn.textContent = 'Mission';
    this.missionBtn.title = 'Hohmann Orbit Transfer Mission Planner';
    this.missionBtn.addEventListener('click', () => this.togglePopover('mission'));
    this.dockContainer.appendChild(this.missionBtn);

    this.overlaysBtn = document.createElement('button');
    this.overlaysBtn.type = 'button';
    this.overlaysBtn.className =
      'px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-white/8 hover:bg-white/15 rounded whitespace-nowrap shrink-0 transition-colors';
    this.overlaysBtn.textContent = 'Overlays';
    this.overlaysBtn.title = 'Toggle constellations, ecliptic grid, moons, and markers';
    this.overlaysBtn.addEventListener('click', () => this.togglePopover('overlays'));
    this.dockContainer.appendChild(this.overlaysBtn);

    const overviewBtn = document.createElement('button');
    overviewBtn.type = 'button';
    overviewBtn.className =
      'px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-white/8 hover:bg-white/15 rounded whitespace-nowrap shrink-0 transition-colors';
    overviewBtn.textContent = 'Overview';
    overviewBtn.addEventListener('click', () => this.callbacks.onResetView());
    this.dockContainer.appendChild(overviewBtn);

    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className =
      'px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-white rounded whitespace-nowrap shrink-0 transition-colors';
    hideBtn.textContent = 'Hide';
    hideBtn.addEventListener('click', () => this.toggleDock());
    this.dockContainer.appendChild(hideBtn);

    this.restoreControlsBtn = document.createElement('button');
    this.restoreControlsBtn.type = 'button';
    this.restoreControlsBtn.setAttribute('data-ui-overlay', 'true');
    this.restoreControlsBtn.className =
      'pointer-events-auto hidden self-end px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-black/85 border border-white/12 rounded-md whitespace-nowrap transition-colors';
    this.restoreControlsBtn.textContent = 'Show Controls';
    this.restoreControlsBtn.addEventListener('click', () => this.toggleDock());

    bottomWrap.appendChild(this.dockContainer);
    bottomWrap.appendChild(this.restoreControlsBtn);
    this.root.appendChild(bottomWrap);

    this.setTimeScaleUi(1);
  }

  private togglePopover(kind: Exclude<PopoverKind, null>) {
    if (this.activePopover === kind) {
      this.closePopover();
      return;
    }
    this.activePopover = kind;
    this.renderPopoverContent(kind);
    this.popoverEl.classList.remove('hidden');
    this.updatePopoverButtonStyles();
  }

  private closePopover() {
    this.activePopover = null;
    this.popoverEl.classList.add('hidden');
    this.updatePopoverButtonStyles();
  }

  private updatePopoverButtonStyles() {
    const activeCls =
      'px-2 py-1 text-[11px] font-semibold text-black bg-cyan-400 rounded whitespace-nowrap shrink-0 transition-colors';
    const idleCls =
      'px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-white/8 hover:bg-white/15 rounded whitespace-nowrap shrink-0 transition-colors';
    this.missionBtn.className = this.activePopover === 'mission' ? activeCls : idleCls;
    this.overlaysBtn.className = this.activePopover === 'overlays' ? activeCls : idleCls;
  }

  private renderPopoverContent(kind: Exclude<PopoverKind, null>) {
    this.popoverEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-white/10';
    const title = document.createElement('span');
    title.className = 'font-display text-xs font-semibold text-white';
    title.textContent =
      kind === 'events'
        ? 'Astronomical Clock & Events'
        : kind === 'mission'
          ? 'Hohmann Transfer Mission Planner'
          : 'Scene Overlays & Catalog';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'text-[11px] text-slate-400 hover:text-white px-1.5 py-0.5 rounded';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => this.closePopover());
    head.appendChild(title);
    head.appendChild(closeBtn);
    this.popoverEl.appendChild(head);

    if (kind === 'events') {
      const dateRow = document.createElement('div');
      dateRow.className = 'flex items-center gap-2 mb-2.5';

      this.dateInput = document.createElement('input');
      this.dateInput.type = 'datetime-local';
      this.dateInput.value = new Date(Date.now()).toISOString().slice(0, 16);
      this.dateInput.className =
        'flex-1 bg-white/8 border border-white/15 rounded px-2 py-1 text-[11px] text-white font-mono-tabular';

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className =
        'px-2.5 py-1 text-[11px] font-semibold bg-cyan-400 text-black hover:bg-cyan-300 rounded whitespace-nowrap';
      goBtn.textContent = 'Jump';
      goBtn.addEventListener('click', () => {
        const parsed = Date.parse(`${this.dateInput.value}:00Z`);
        if (!Number.isNaN(parsed)) {
          this.setTimeScaleUi(0);
          this.callbacks.onTimeScaleChange(0);
          this.callbacks.onJumpToTimestamp(parsed);
        }
      });

      dateRow.appendChild(this.dateInput);
      dateRow.appendChild(goBtn);
      this.popoverEl.appendChild(dateRow);

      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-2 sm:grid-cols-3 gap-1.5';
      for (const ev of ASTRONOMICAL_EVENTS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'text-left px-2 py-1.5 rounded bg-white/6 hover:bg-white/14 border border-white/10 transition-colors';
        btn.title = ev.summary;
        btn.innerHTML = `<div class="text-[11px] font-medium text-slate-100 truncate"></div><div class="text-[10px] text-slate-400 truncate"></div>`;
        btn.children[0].textContent = ev.label;
        btn.children[1].textContent = ev.summary;
        btn.addEventListener('click', () => {
          if (ev.timestampMs === null) {
            this.setTimeScaleUi(1);
            this.callbacks.onSyncLiveTime();
          } else {
            this.setTimeScaleUi(0);
            this.callbacks.onTimeScaleChange(0);
            this.callbacks.onJumpToTimestamp(ev.timestampMs, ev.focusBody);
          }
          this.closePopover();
        });
        grid.appendChild(btn);
      }
      this.popoverEl.appendChild(grid);
    } else if (kind === 'mission') {
      const targets: Array<{ id: HohmannTargetId; label: string }> = [
        { id: 'venus', label: 'Earth → Venus' },
        { id: 'mars', label: 'Earth → Mars' },
        { id: 'jupiter', label: 'Earth → Jupiter' },
        { id: 'saturn', label: 'Earth → Saturn' },
      ];
      const targetRow = document.createElement('div');
      targetRow.className = 'flex items-center gap-1 flex-wrap mb-2';
      this.missionTargetButtons.clear();
      for (const t of targets) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = t.label;
        btn.className =
          t.id === this.missionTargetSelect
            ? 'px-2 py-1 text-[11px] font-semibold bg-cyan-400 text-black rounded'
            : 'px-2 py-1 text-[11px] font-medium bg-white/8 hover:bg-white/15 text-slate-300 rounded';
        btn.addEventListener('click', () => {
          this.missionTargetSelect = t.id;
          const plan = this.callbacks.onPreviewHohmann(t.id);
          this.updateMissionButtons();
          this.renderMissionStats(plan, 0, false);
        });
        this.missionTargetButtons.set(t.id, btn);
        targetRow.appendChild(btn);
      }
      this.popoverEl.appendChild(targetRow);

      this.missionStatsEl = document.createElement('div');
      this.missionStatsEl.className =
        'grid grid-cols-3 gap-2 py-2 px-2.5 rounded bg-white/5 border border-white/10 mb-2.5 font-mono-tabular';
      this.popoverEl.appendChild(this.missionStatsEl);

      const actionRow = document.createElement('div');
      actionRow.className = 'flex items-center gap-2';

      const launchBtn = document.createElement('button');
      launchBtn.type = 'button';
      launchBtn.className =
        'px-3 py-1 text-[11px] font-semibold bg-cyan-400 hover:bg-cyan-300 text-black rounded';
      launchBtn.textContent = 'Launch Probe';
      launchBtn.addEventListener('click', () => {
        const plan = this.callbacks.onLaunchHohmann(this.missionTargetSelect);
        this.renderMissionStats(plan, 0, true);
      });

      this.missionTrackBtn = document.createElement('button');
      this.missionTrackBtn.type = 'button';
      this.missionTrackBtn.className =
        'px-2.5 py-1 text-[11px] font-medium bg-white/10 hover:bg-white/18 text-white rounded';
      this.missionTrackBtn.textContent = 'Track Probe';
      this.missionTrackBtn.addEventListener('click', () => this.callbacks.onTrackHohmann());

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className =
        'ml-auto px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-white border border-white/12 rounded';
      clearBtn.textContent = 'Clear';
      clearBtn.addEventListener('click', () => {
        this.callbacks.onClearHohmann();
        this.renderMissionStats(this.callbacks.onPreviewHohmann(this.missionTargetSelect), 0, false);
      });

      actionRow.appendChild(launchBtn);
      actionRow.appendChild(this.missionTrackBtn);
      actionRow.appendChild(clearBtn);
      this.popoverEl.appendChild(actionRow);

      const plan = this.callbacks.onPreviewHohmann(this.missionTargetSelect);
      this.renderMissionStats(plan, 0, false);
    } else if (kind === 'overlays') {
      const items: Array<{ key: keyof OverlayVisibility; label: string }> = [
        { key: 'orbits', label: 'Orbital Paths' },
        { key: 'constellations', label: 'Constellations' },
        { key: 'eclipticGrid', label: 'AU Ecliptic Grid' },
        { key: 'minorBodies', label: 'Moons, Pluto & Probes' },
        { key: 'markers', label: 'Target Beacons' },
      ];
      const grid = document.createElement('div');
      grid.className = 'flex flex-wrap gap-1.5';
      this.overlayCheckButtons.clear();
      for (const item of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = item.label;
        const on = this.overlayState[item.key];
        btn.className = on
          ? 'px-2.5 py-1 text-[11px] font-semibold bg-cyan-400 text-black rounded transition-colors'
          : 'px-2.5 py-1 text-[11px] font-medium bg-white/8 hover:bg-white/15 text-slate-300 rounded transition-colors';
        btn.addEventListener('click', () => {
          this.overlayState = this.callbacks.onUpdateOverlays({
            [item.key]: !this.overlayState[item.key],
          });
          this.refreshOverlayButtonStyles();
        });
        this.overlayCheckButtons.set(item.key, btn);
        grid.appendChild(btn);
      }
      this.popoverEl.appendChild(grid);
    }
  }

  private updateMissionButtons() {
    for (const [id, btn] of this.missionTargetButtons) {
      btn.className =
        id === this.missionTargetSelect
          ? 'px-2 py-1 text-[11px] font-semibold bg-cyan-400 text-black rounded'
          : 'px-2 py-1 text-[11px] font-medium bg-white/8 hover:bg-white/15 text-slate-300 rounded';
    }
  }

  private renderMissionStats(
    plan: HohmannTransferPlan,
    progress: number,
    active: boolean
  ) {
    if (!this.missionStatsEl) return;
    const elapsedDays = Math.round(plan.flightDays * progress);
    const totalDays = Math.round(plan.flightDays);
    const cells: Array<[string, string]> = [
      ['Total Δv', `${plan.totalDeltaVKmS.toFixed(2)} km/s`],
      ['Transit Time', `${totalDays} days`],
      ['Launch Phase', `${plan.requiredPhaseDeg.toFixed(1)}°`],
      ['Burn Δv1 / Δv2', `${plan.deltaV1KmS.toFixed(1)} / ${plan.deltaV2KmS.toFixed(1)}`],
      ['Flight Progress', active || progress > 0 ? `${Math.round(progress * 100)}% (${elapsedDays}d)` : 'Ready'],
      ['Target Orbit', `${plan.arrivalAu.toFixed(2)} AU`],
    ];
    this.missionStatsEl.innerHTML = '';
    for (const [k, v] of cells) {
      const box = document.createElement('div');
      const l = document.createElement('div');
      l.className = 'text-[10px] text-slate-400';
      l.textContent = k;
      const val = document.createElement('div');
      val.className = 'text-[11px] text-slate-100 font-medium';
      val.textContent = v;
      box.appendChild(l);
      box.appendChild(val);
      this.missionStatsEl.appendChild(box);
    }
  }

  updateHohmannStatus(status: HohmannLiveStatus | null) {
    if (this.activePopover === 'mission' && status) {
      this.renderMissionStats(status.plan, status.progress, status.active);
    }
  }

  private refreshOverlayButtonStyles() {
    for (const [k, btn] of this.overlayCheckButtons) {
      const on = this.overlayState[k];
      btn.className = on
        ? 'px-2.5 py-1 text-[11px] font-semibold bg-cyan-400 text-black rounded transition-colors'
        : 'px-2.5 py-1 text-[11px] font-medium bg-white/8 hover:bg-white/15 text-slate-300 rounded transition-colors';
    }
  }

  private toggleDrawerDetails() {
    this.drawerDetailsOpen = !this.drawerDetailsOpen;
    if (this.drawerDetailsOpen) {
      this.drawerDetailsWrap.classList.remove('hidden');
      this.drawerDetailsBtn.textContent = 'Less';
    } else {
      this.drawerDetailsWrap.classList.add('hidden');
      this.drawerDetailsBtn.textContent = 'Info';
    }
  }

  private toggleDock() {
    this.dockCollapsed = !this.dockCollapsed;
    if (this.dockCollapsed) {
      this.closePopover();
      this.dockContainer.classList.add('hidden');
      this.restoreControlsBtn.classList.remove('hidden');
    } else {
      this.dockContainer.classList.remove('hidden');
      this.restoreControlsBtn.classList.add('hidden');
    }
  }

  setTimeScaleUi(scale: number) {
    for (const [val, btn] of this.timePresetButtons) {
      const active = val === scale;
      btn.className = active
        ? 'px-2 py-1 text-[11px] font-semibold rounded whitespace-nowrap shrink-0 bg-cyan-400 text-black transition-colors'
        : 'px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 text-slate-300 hover:text-white hover:bg-white/10 transition-colors';
    }
  }

  updateClockAndTelemetry(
    timestampMs: number,
    isLive: boolean,
    telemetry: LiveEphemerisTelemetry | null
  ) {
    this.clockTextEl.textContent = formatUtcTimestamp(timestampMs);
    this.clockDotEl.className = isLive
      ? 'w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0'
      : 'w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0';

    if (telemetry && this.currentPlanet && telemetry.planetId === this.currentPlanet.id) {
      if (this.liveSunDistEl) this.liveSunDistEl.textContent = telemetry.sunDistanceAu;
      if (this.liveEarthDistEl) this.liveEarthDistEl.textContent = telemetry.earthDistanceLabel;
      if (this.liveSpeedEl) this.liveSpeedEl.textContent = telemetry.orbitalSpeedKmS;
      if (this.liveLonEl) this.liveLonEl.textContent = telemetry.eclipticLonDeg;
      this.drawerSubtitle.textContent = `${telemetry.sunDistanceAu} · ${telemetry.orbitalSpeedKmS}`;
    }
  }

  updateTextureProgress(progress: TextureLoadProgress) {
    this.loadingLine.style.width = `${progress.percent}%`;
    this.loadingPct.textContent = `${progress.percent}%`;

    if (progress.done) {
      window.setTimeout(() => {
        this.loadingLine.style.opacity = '0';
        this.loadingPct.classList.add('opacity-0', 'hidden');
      }, 1200);
    }
  }

  updateSelectedPlanet(planet: PlanetConfig | null) {
    this.currentPlanet = planet;

    for (const [id, btn] of this.planetButtons) {
      const active = planet?.id === id;
      btn.className = active
        ? 'px-2 py-1 text-[11px] font-semibold rounded whitespace-nowrap shrink-0 bg-white/15 text-cyan-300 transition-colors'
        : 'px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 text-slate-400 hover:text-white hover:bg-white/10 transition-colors';
    }

    if (!planet) {
      this.drawerEl.classList.add('translate-y-4', 'opacity-0');
      window.setTimeout(() => {
        if (!this.currentPlanet) {
          this.drawerEl.classList.add('hidden');
        }
      }, 200);
      return;
    }

    this.drawerTitle.textContent = planet.name;
    this.drawerSubtitle.textContent = `${planet.telemetry.distanceFromSun} · ${planet.telemetry.surfaceTemp}`;
    this.drawerDesc.textContent = planet.telemetry.description;

    const metrics: Array<{
      label: string;
      value: string;
      liveKey?: 'sun' | 'earth' | 'speed' | 'lon';
    }> = [
      { label: 'Live Sun Dist', value: planet.telemetry.distanceFromSun, liveKey: 'sun' },
      { label: 'Live Earth Dist', value: '—', liveKey: 'earth' },
      { label: 'Orbital Speed', value: '—', liveKey: 'speed' },
      { label: 'Ecliptic Lon', value: '—', liveKey: 'lon' },
      { label: 'Orbital Period', value: planet.telemetry.orbitalPeriod },
      { label: 'Temperature', value: planet.telemetry.surfaceTemp },
    ];

    this.liveSunDistEl = undefined;
    this.liveEarthDistEl = undefined;
    this.liveSpeedEl = undefined;
    this.liveLonEl = undefined;

    this.drawerStatsGrid.innerHTML = '';
    for (const item of metrics) {
      const cell = document.createElement('div');
      const lbl = document.createElement('div');
      lbl.className = 'text-[10px] text-slate-400';
      lbl.textContent = item.label;
      const v = document.createElement('div');
      v.className = 'font-mono-tabular text-[11px] font-medium text-slate-100 mt-0.5';
      v.textContent = item.value;
      if (item.liveKey === 'sun') this.liveSunDistEl = v;
      if (item.liveKey === 'earth') this.liveEarthDistEl = v;
      if (item.liveKey === 'speed') this.liveSpeedEl = v;
      if (item.liveKey === 'lon') this.liveLonEl = v;
      cell.appendChild(lbl);
      cell.appendChild(v);
      this.drawerStatsGrid.appendChild(cell);
    }

    this.updateWalkButtonAppearance();
    if (planet.id === 'sun') {
      this.sunSpectrumRow.classList.remove('hidden');
      this.refreshSunSpectrumButtons();
    } else {
      this.sunSpectrumRow.classList.add('hidden');
    }

    this.drawerEl.classList.remove('hidden');
    requestAnimationFrame(() => {
      this.drawerEl.classList.remove('translate-y-4', 'opacity-0');
    });
  }

  private refreshSunSpectrumButtons() {
    for (const [mode, btn] of this.sunSpectrumButtons) {
      const active = mode === this.activeSunSpectrum;
      btn.className = active
        ? 'px-2 py-0.5 text-[10px] font-semibold bg-amber-400 text-black rounded whitespace-nowrap transition-colors'
        : 'px-2 py-0.5 text-[10px] font-medium bg-white/8 hover:bg-white/15 text-slate-300 rounded whitespace-nowrap transition-colors';
    }
  }

  private updateWalkButtonAppearance() {
    if (!this.currentPlanet || !canWalkOnBody(this.currentPlanet)) {
      this.walkBtn.classList.add('hidden');
      return;
    }
    this.walkBtn.classList.remove('hidden');
    const isGasGiant =
      this.currentPlanet.id === 'jupiter' ||
      this.currentPlanet.id === 'saturn' ||
      this.currentPlanet.id === 'uranus' ||
      this.currentPlanet.id === 'neptune';
    if (this.currentMode === 'surface') {
      this.walkBtn.textContent = 'Orbit';
      this.walkBtn.className =
        'px-2.5 py-1 text-[11px] font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded whitespace-nowrap shrink-0 transition-colors';
    } else {
      this.walkBtn.textContent = isGasGiant ? 'Cloud Deck' : 'Walk';
      this.walkBtn.className =
        'px-2.5 py-1 text-[11px] font-semibold text-black bg-emerald-400 hover:bg-emerald-300 rounded whitespace-nowrap shrink-0 transition-colors';
    }
  }

  updateSurfaceTelemetry(status: SurfaceTelemetry | null) {
    if (!status) return;
    if (status.transitionLabel) {
      this.surfaceInfoEl.textContent = status.transitionLabel;
      this.surfaceInfoEl.className = 'font-mono-tabular text-[11px] text-cyan-300';
      return;
    }
    this.surfaceInfoEl.className = 'font-mono-tabular text-[11px] text-emerald-300';
    const modeLabel = status.isAerostat ? 'Cloud Deck' : 'Surface';
    const elevSign = status.elevationM >= 0 ? '+' : '';
    const hdg = Math.round(status.headingDeg).toString().padStart(3, '0');
    this.surfaceInfoEl.textContent = `${status.bodyName} ${modeLabel} · ${status.gravityMs2.toFixed(2)} m/s² · Elev ${elevSign}${status.elevationM.toFixed(1)}m · Hdg ${hdg}°`;
  }

  updateCameraMode(mode: CameraMode) {
    this.currentMode = mode;
    if (mode === 'dive') {
      this.diveBtn.textContent = 'Ascend';
      this.diveBtn.className =
        'px-2.5 py-1 text-[11px] font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded whitespace-nowrap shrink-0 transition-colors';
    } else {
      this.diveBtn.textContent = 'Dive';
      this.diveBtn.className =
        'px-2.5 py-1 text-[11px] font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded whitespace-nowrap shrink-0 transition-colors';
    }

    if (mode === 'surface') {
      this.closePopover();
      if (this.drawerDetailsOpen) {
        this.toggleDrawerDetails();
      }
      this.surfaceOverlayEl.classList.remove('hidden');
    } else {
      this.surfaceOverlayEl.classList.add('hidden');
      this.joystickResetFn?.();
      this.isTouchSprint = false;
      this.callbacks.onSurfaceSprint(false);
      if (this.sprintToggleBtn) {
        this.sprintToggleBtn.className =
          'px-3 h-10 flex items-center justify-center rounded-lg bg-black/82 border border-white/20 text-xs font-semibold text-slate-200 active:bg-cyan-400 active:text-black transition-colors select-none touch-none';
      }
    }
    this.updateWalkButtonAppearance();
  }

  setXRState(inXR: boolean, supported: boolean, unavailableReason?: string) {
    if (inXR) {
      this.xrBtn.textContent = 'Exit AR / XR';
      this.xrBtn.disabled = false;
    } else if (unavailableReason) {
      this.xrBtn.textContent = 'AR Unavailable';
      this.xrBtn.disabled = false;
      this.xrBtn.title = unavailableReason;
    } else if (supported) {
      this.xrBtn.textContent = 'Enter AR / XR';
      this.xrBtn.disabled = false;
      this.xrBtn.title = 'Place Solar System in physical space';
    } else {
      this.xrBtn.textContent = 'AR / XR';
      this.xrBtn.disabled = false;
      this.xrBtn.title = 'WebXR AR supported on Android XR / Quest / AR browsers';
    }
  }

  showTransientNotice(message: string) {
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    requestAnimationFrame(() => {
      this.toastEl.classList.remove('opacity-0');
    });
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('opacity-0');
      window.setTimeout(() => this.toastEl.classList.add('hidden'), 220);
    }, 4000);
  }

  dispose() {
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
