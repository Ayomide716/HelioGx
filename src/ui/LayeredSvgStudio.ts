import DOMPurify from 'dompurify';
import type { PlanetConfig } from '../types.ts';

function buildBuiltInPlanetaryDiagram(planet: PlanetConfig | null): string {
  const name = planet?.name ?? 'Solar System';
  const subtitle = planet?.subtitle ?? 'Heliocentric Orbital Architecture';
  const accent = planet?.accentHex ?? '#38BDF8';
  const dist = planet?.telemetry.distanceFromSun ?? '0.39 - 30.05 AU';
  const temp = planet?.telemetry.surfaceTemp ?? '5,772 K Core';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520" width="800" height="520">
  <g id="layer-backdrop" data-layer-name="Deep Space Grid">
    <rect x="0" y="0" width="800" height="520" fill="#050811"/>
    <circle cx="400" cy="260" r="210" fill="none" stroke="#1e293b" stroke-width="1" stroke-dasharray="4 6"/>
    <circle cx="400" cy="260" r="145" fill="none" stroke="#1e293b" stroke-width="1"/>
    <line x1="80" y1="260" x2="720" y2="260" stroke="#0f172a" stroke-width="1"/>
    <line x1="400" y1="40" x2="400" y2="480" stroke="#0f172a" stroke-width="1"/>
  </g>
  <g id="layer-magnetosphere" data-layer-name="Atmosphere & Field">
    <circle cx="400" cy="260" r="118" fill="${accent}" fill-opacity="0.12" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.65"/>
    <ellipse cx="400" cy="260" rx="178" ry="62" fill="none" stroke="#64748b" stroke-width="1.2" transform="rotate(-14 400 260)"/>
  </g>
  <g id="layer-core-structure" data-layer-name="Internal Cross-Section">
    <circle cx="400" cy="260" r="88" fill="#1e293b" stroke="#94a3b8" stroke-width="1.5"/>
    <circle cx="400" cy="260" r="56" fill="#334155" stroke="${accent}" stroke-width="1.5"/>
    <circle cx="400" cy="260" r="26" fill="${accent}" stroke="#f8fafc" stroke-width="1.5"/>
  </g>
  <g id="layer-annotations" data-layer-name="Telemetry Labels">
    <text x="48" y="64" fill="#f8fafc" font-family="sans-serif" font-size="24" font-weight="600">${name} Structural Schematic</text>
    <text x="48" y="90" fill="#94a3b8" font-family="sans-serif" font-size="13">${subtitle}</text>
    <text x="530" y="138" fill="#e2e8f0" font-family="monospace" font-size="13">ORBIT: ${dist}</text>
    <text x="530" y="164" fill="#e2e8f0" font-family="monospace" font-size="13">THERMAL: ${temp}</text>
    <text x="48" y="468" fill="${accent}" font-family="monospace" font-size="12">LAYERED VECTOR TELEMETRY</text>
  </g>
</svg>`;
}

export class LayeredSvgStudio {
  private overlay: HTMLDivElement;
  private promptInput!: HTMLTextAreaElement;
  private generateBtn!: HTMLButtonElement;
  private loadTemplateBtn!: HTMLButtonElement;
  private exportBtn!: HTMLButtonElement;
  private statusBanner!: HTMLDivElement;
  private svgStage!: HTMLDivElement;
  private layerListEl!: HTMLDivElement;
  private textListEl!: HTMLDivElement;

  private activePlanet: PlanetConfig | null = null;
  private currentSvgEl: SVGSVGElement | null = null;

  constructor() {
    this.overlay = document.createElement('div');
    this.overlay.setAttribute('data-ui-overlay', 'true');
    this.overlay.className =
      'fixed inset-0 z-40 bg-black/85 hidden items-center justify-center p-3 sm:p-6';

    const panel = document.createElement('div');
    panel.className =
      'w-full max-w-5xl max-h-[90vh] bg-[#07090f] border border-white/15 rounded-xl flex flex-col overflow-hidden';

    // Header
    const header = document.createElement('div');
    header.className =
      'flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/10';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.className = 'font-display text-lg font-semibold text-white';
    title.textContent = 'Layered Diagram Studio';
    const sub = document.createElement('p');
    sub.className = 'text-xs text-slate-400';
    sub.textContent =
      'Generate, toggle, reorder, restyle, and export editable SVG vector layers';
    titleWrap.appendChild(title);
    titleWrap.appendChild(sub);

    const headerActions = document.createElement('div');
    headerActions.className = 'flex items-center gap-2';

    this.exportBtn = document.createElement('button');
    this.exportBtn.type = 'button';
    this.exportBtn.className =
      'px-3 py-1.5 text-xs font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded-md whitespace-nowrap transition-colors';
    this.exportBtn.textContent = 'Export .SVG';
    this.exportBtn.addEventListener('click', () => this.exportSvg());

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className =
      'px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-white/8 hover:bg-white/15 rounded-md whitespace-nowrap transition-colors';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => this.close());

    headerActions.appendChild(this.exportBtn);
    headerActions.appendChild(closeBtn);
    header.appendChild(titleWrap);
    header.appendChild(headerActions);
    panel.appendChild(header);

    // Body split: canvas preview + layer/text controls
    const body = document.createElement('div');
    body.className =
      'flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden';

    // Left: Prompt + Preview Stage
    const leftCol = document.createElement('div');
    leftCol.className =
      'lg:col-span-7 p-4 sm:p-5 flex flex-col gap-3 border-b lg:border-b-0 lg:border-r border-white/10 min-h-0';

    this.promptInput = document.createElement('textarea');
    this.promptInput.rows = 2;
    this.promptInput.className =
      'w-full bg-black border border-white/15 rounded-lg px-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 resize-none';
    this.promptInput.placeholder =
      'Describe a layered astronomical diagram (e.g., Saturn ring resonance cross-section with labeled layers)...';

    const genRow = document.createElement('div');
    genRow.className = 'flex flex-wrap items-center gap-2';

    this.generateBtn = document.createElement('button');
    this.generateBtn.type = 'button';
    this.generateBtn.className =
      'px-3.5 py-2 text-xs font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded-lg whitespace-nowrap transition-colors';
    this.generateBtn.textContent = 'Generate with Nano Banana 3';
    this.generateBtn.addEventListener('click', () => void this.generateLayeredSvg());

    this.loadTemplateBtn = document.createElement('button');
    this.loadTemplateBtn.type = 'button';
    this.loadTemplateBtn.className =
      'px-3.5 py-2 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/15 border border-white/12 rounded-lg whitespace-nowrap transition-colors';
    this.loadTemplateBtn.textContent = 'Load Local Schematic';
    this.loadTemplateBtn.addEventListener('click', () => {
      this.mountSanitizedSvg(buildBuiltInPlanetaryDiagram(this.activePlanet));
      this.setStatus('Loaded local multi-layer planetary schematic.', 'info');
    });

    genRow.appendChild(this.generateBtn);
    genRow.appendChild(this.loadTemplateBtn);

    this.statusBanner = document.createElement('div');
    this.statusBanner.className =
      'text-xs px-3 py-2 rounded-lg border border-white/10 bg-black text-slate-300 hidden';

    this.svgStage = document.createElement('div');
    this.svgStage.className =
      'flex-1 min-h-[260px] bg-black border border-white/10 rounded-lg p-3 flex items-center justify-center overflow-hidden';

    leftCol.appendChild(this.promptInput);
    leftCol.appendChild(genRow);
    leftCol.appendChild(this.statusBanner);
    leftCol.appendChild(this.svgStage);

    // Right: Layer Controls & Text Editor
    const rightCol = document.createElement('div');
    rightCol.className =
      'lg:col-span-5 p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto';

    const layersHeader = document.createElement('h3');
    layersHeader.className = 'text-xs font-semibold uppercase tracking-wider text-slate-400';
    layersHeader.textContent = 'SVG Layers (<g>)';
    this.layerListEl = document.createElement('div');
    this.layerListEl.className = 'flex flex-col gap-2';

    const textHeader = document.createElement('h3');
    textHeader.className =
      'text-xs font-semibold uppercase tracking-wider text-slate-400 pt-2 border-t border-white/10';
    textHeader.textContent = 'Live Text Copy (<text>)';
    this.textListEl = document.createElement('div');
    this.textListEl.className = 'flex flex-col gap-2';

    rightCol.appendChild(layersHeader);
    rightCol.appendChild(this.layerListEl);
    rightCol.appendChild(textHeader);
    rightCol.appendChild(this.textListEl);

    body.appendChild(leftCol);
    body.appendChild(rightCol);
    panel.appendChild(body);
    this.overlay.appendChild(panel);
    document.body.appendChild(this.overlay);
  }

  open(planet: PlanetConfig | null) {
    this.activePlanet = planet;
    const subject = planet ? `${planet.name} (${planet.subtitle})` : 'Solar System';
    this.promptInput.value = `Clean scientific vector infographic diagram of ${subject} showing internal structure, atmospheric layers, orbital path, and concise telemetry labels on a pure black background.`;
    this.overlay.classList.remove('hidden');
    this.overlay.classList.add('flex');

    // Mount clean schematic immediately for instant layer editing
    this.mountSanitizedSvg(buildBuiltInPlanetaryDiagram(planet));
    this.statusBanner.classList.add('hidden');
  }

  close() {
    this.overlay.classList.add('hidden');
    this.overlay.classList.remove('flex');
  }

  private setStatus(msg: string, tone: 'info' | 'error') {
    this.statusBanner.textContent = msg;
    this.statusBanner.classList.remove('hidden');
    this.statusBanner.className =
      tone === 'error'
        ? 'text-xs px-3 py-2 rounded-lg border border-rose-500/40 bg-rose-950/30 text-rose-200'
        : 'text-xs px-3 py-2 rounded-lg border border-cyan-500/30 bg-cyan-950/20 text-cyan-200';
  }

  private async generateLayeredSvg() {
    const prompt = this.promptInput.value.trim();
    if (!prompt) return;

    this.generateBtn.disabled = true;
    this.generateBtn.textContent = 'Generating Layers...';
    this.setStatus('Requesting layered SVG from Nano Banana 3...', 'info');

    try {
      const res = await fetch('/api/layered-svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = (await res.json()) as { svg?: string; error?: string };
      if (!res.ok || !data.svg) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      this.mountSanitizedSvg(data.svg);
      this.setStatus('Layered SVG generated. Toggle, reorder, or edit layers on the right.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.setStatus(
        `${msg} — Configure a paid GEMINI_API_KEY in Settings > Secrets to generate new Nano Banana 3 diagrams, or edit the local schematic.`,
        'error'
      );
    } finally {
      this.generateBtn.disabled = false;
      this.generateBtn.textContent = 'Generate with Nano Banana 3';
    }
  }

  private mountSanitizedSvg(rawSvg: string) {
    const cleanSvg = DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true } });
    this.svgStage.innerHTML = cleanSvg;
    const svgEl = this.svgStage.querySelector('svg');
    if (!svgEl) {
      this.currentSvgEl = null;
      this.layerListEl.innerHTML = '';
      this.textListEl.innerHTML = '';
      return;
    }

    svgEl.style.maxWidth = '100%';
    svgEl.style.maxHeight = '100%';
    svgEl.style.width = '100%';
    svgEl.style.height = 'auto';
    this.currentSvgEl = svgEl;
    this.rebuildInspector();
  }

  private rebuildInspector() {
    this.layerListEl.innerHTML = '';
    this.textListEl.innerHTML = '';
    if (!this.currentSvgEl) return;

    const groups = Array.from(this.currentSvgEl.children).filter(
      (el): el is SVGGElement => el.tagName.toLowerCase() === 'g'
    );

    if (groups.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-slate-500';
      empty.textContent = 'No top-level <g> layers found in this SVG.';
      this.layerListEl.appendChild(empty);
    }

    groups.forEach((group, idx) => {
      const row = document.createElement('div');
      row.className =
        'border border-white/10 rounded-lg p-2.5 bg-black flex flex-col gap-2';

      const top = document.createElement('div');
      top.className = 'flex items-center justify-between gap-2';

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'flex items-center gap-2 text-xs text-white cursor-pointer min-w-0';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = group.style.display !== 'none';
      checkbox.className = 'accent-cyan-400';
      checkbox.addEventListener('change', () => {
        group.style.display = checkbox.checked ? '' : 'none';
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'truncate font-medium';
      nameSpan.textContent =
        group.getAttribute('data-layer-name') ||
        group.getAttribute('id') ||
        `Layer ${idx + 1}`;

      toggleLabel.appendChild(checkbox);
      toggleLabel.appendChild(nameSpan);

      const moveBtns = document.createElement('div');
      moveBtns.className = 'flex items-center gap-1 shrink-0';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.disabled = idx === 0;
      upBtn.className =
        'px-2 py-1 text-[11px] bg-white/8 hover:bg-white/15 disabled:opacity-30 rounded text-slate-200';
      upBtn.textContent = 'Up';
      upBtn.addEventListener('click', () => {
        const prev = groups[idx - 1];
        if (prev && this.currentSvgEl) {
          this.currentSvgEl.insertBefore(group, prev);
          this.rebuildInspector();
        }
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.disabled = idx === groups.length - 1;
      downBtn.className =
        'px-2 py-1 text-[11px] bg-white/8 hover:bg-white/15 disabled:opacity-30 rounded text-slate-200';
      downBtn.textContent = 'Down';
      downBtn.addEventListener('click', () => {
        const next = groups[idx + 1];
        if (next && this.currentSvgEl) {
          this.currentSvgEl.insertBefore(next, group);
          this.rebuildInspector();
        }
      });

      moveBtns.appendChild(upBtn);
      moveBtns.appendChild(downBtn);
      top.appendChild(toggleLabel);
      top.appendChild(moveBtns);
      row.appendChild(top);

      // Color restyle controls (Fill / Stroke / Opacity)
      const styleRow = document.createElement('div');
      styleRow.className = 'flex items-center gap-3 text-[11px] text-slate-400';

      const firstStyled =
        group.querySelector<SVGElement>('[fill], [stroke]') || group;
      const fillInput = document.createElement('input');
      fillInput.type = 'color';
      const initialFill = firstStyled.getAttribute('fill');
      fillInput.value =
        initialFill && /^#[0-9a-f]{6}$/i.test(initialFill) ? initialFill : '#38bdf8';
      fillInput.className = 'w-6 h-5 bg-transparent border-0 cursor-pointer';
      fillInput.addEventListener('input', () => {
        const targets = [group, ...Array.from(group.querySelectorAll<SVGElement>('*'))];
        for (const el of targets) {
          const f = el.getAttribute('fill');
          if (f && f !== 'none') {
            el.setAttribute('fill', fillInput.value);
          }
        }
      });

      const strokeInput = document.createElement('input');
      strokeInput.type = 'color';
      const initialStroke = firstStyled.getAttribute('stroke');
      strokeInput.value =
        initialStroke && /^#[0-9a-f]{6}$/i.test(initialStroke)
          ? initialStroke
          : '#94a3b8';
      strokeInput.className = 'w-6 h-5 bg-transparent border-0 cursor-pointer';
      strokeInput.addEventListener('input', () => {
        const targets = [group, ...Array.from(group.querySelectorAll<SVGElement>('*'))];
        for (const el of targets) {
          const s = el.getAttribute('stroke');
          if (s && s !== 'none') {
            el.setAttribute('stroke', strokeInput.value);
          }
        }
      });

      const fillLbl = document.createElement('label');
      fillLbl.className = 'flex items-center gap-1';
      fillLbl.append('Fill', fillInput);

      const strokeLbl = document.createElement('label');
      strokeLbl.className = 'flex items-center gap-1';
      strokeLbl.append('Stroke', strokeInput);

      styleRow.appendChild(fillLbl);
      styleRow.appendChild(strokeLbl);
      row.appendChild(styleRow);
      this.layerListEl.appendChild(row);
    });

    const textEls = Array.from(this.currentSvgEl.querySelectorAll('text'));
    if (textEls.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-slate-500';
      empty.textContent = 'No <text> elements in this diagram.';
      this.textListEl.appendChild(empty);
    }

    textEls.forEach((textEl, idx) => {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = textEl.textContent ?? '';
      input.setAttribute('aria-label', `SVG text ${idx + 1}`);
      input.className =
        'w-full bg-black border border-white/12 rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400';
      input.addEventListener('input', () => {
        textEl.textContent = input.value;
      });
      this.textListEl.appendChild(input);
    });
  }

  private exportSvg() {
    if (!this.currentSvgEl) return;
    const serializer = new XMLSerializer();
    const raw = serializer.serializeToString(this.currentSvgEl);
    const clean = DOMPurify.sanitize(raw, { USE_PROFILES: { svg: true } });
    const blob = new Blob([clean], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = (this.activePlanet?.id ?? 'solar-system').toLowerCase();
    link.download = `${slug}-layered-diagram.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  dispose() {
    this.overlay.remove();
  }
}
