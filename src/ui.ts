import { renderSuggestBox } from 'rl-suggest';
import {
  createTrajectoryCanvas,
  evaluateShotAt,
  type TrajectoryCanvasController,
} from './canvas.ts';
import { buildFormulaSteps, renderKatexSafe } from './katexSteps.ts';
import {
  GRAVITIES,
  compareShots,
  formatNumber,
  sampleTrajectory,
  solveShot,
  toCsv,
  toLatexTable,
  validateParams,
  type Params,
  type Sample,
  type ShotResult,
} from './physics.ts';
import { decodeParams, encodeParams } from './share.ts';

export type TrackFn = (
  eventName: string,
  data?: Record<string, string | number | boolean>,
) => void;

export interface MountUiOptions {
  container: HTMLElement;
  track: TrackFn;
  getTheme: () => 'light' | 'dark';
}

export interface UiHandle {
  redraw(): void;
  dispose(): void;
}

interface ShotPreset {
  id: string;
  label: string;
  sub: string;
  params: Params;
}

const PRESETS: readonly ShotPreset[] = [
  {
    id: 'max-range-45',
    label: '45° alcance máximo',
    sub: '20 m/s · 45° · Tierra',
    params: { v0: 20, angleDeg: 45, h0: 0, g: 9.81 },
  },
  {
    id: 'high-70',
    label: 'Tiro alto (70°)',
    sub: '20 m/s · 70° · Tierra',
    params: { v0: 20, angleDeg: 70, h0: 0, g: 9.81 },
  },
  {
    id: 'low-20',
    label: 'Tiro raso (20°)',
    sub: '20 m/s · 20° · Tierra',
    params: { v0: 20, angleDeg: 20, h0: 0, g: 9.81 },
  },
  {
    id: 'horizontal-50m',
    label: 'Horizontal desde 50 m',
    sub: '20 m/s · 0° · h₀ = 50 m',
    params: { v0: 20, angleDeg: 0, h0: 50, g: 9.81 },
  },
  {
    id: 'moon',
    label: 'En la Luna',
    sub: '20 m/s · 45° · g = 1.62',
    params: { v0: 20, angleDeg: 45, h0: 0, g: 1.62 },
  },
  {
    id: 'mars',
    label: 'En Marte',
    sub: '20 m/s · 45° · g = 3.71',
    params: { v0: 20, angleDeg: 45, h0: 0, g: 3.71 },
  },
];

const DEFAULT_B: Params = {
  v0: 20,
  angleDeg: 70,
  h0: 0,
  g: 9.81,
};

const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

const SIBLING_TOOLS = [
  { name: 'TableRL', href: '/herramientas/tablerl/' },
  { name: 'PlotRL', href: '/herramientas/plotrl/' },
  { name: 'DifRL', href: '/herramientas/difrl/' },
  { name: 'LinealAlRL', href: '/herramientas/linealalrl/' },
  { name: 'BibRL', href: '/herramientas/bibrl/' },
] as const;

function syncSliderVars(slider: HTMLInputElement): void {
  slider.style.setProperty('--attr-min', slider.min || '0');
  slider.style.setProperty('--attr-max', slider.max || '100');
  slider.style.setProperty('--control-value', slider.value);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatDelta(val: number, unit: string): string {
  const rounded = Number(val.toFixed(2));
  if (rounded === 0) return `Δ 0.00 ${unit}`;
  const sign = rounded > 0 ? '+' : '';
  return `Δ ${sign}${formatNumber(rounded)} ${unit}`;
}

export function buildWhyExplanation(
  a: Params,
  b: Params,
  rA: ShotResult,
  rB: ShotResult,
): string {
  const sameG = Math.abs(a.g - b.g) <= 0.01;
  const sameV0 = Math.abs(a.v0 - b.v0) <= 0.01;
  const sameH0 = Math.abs(a.h0 - b.h0) <= 0.01;
  const sameAngle = Math.abs(a.angleDeg - b.angleDeg) <= 0.01;

  if (sameG && sameV0 && sameH0 && sameAngle) {
    return 'Ambos lanzamientos tienen parámetros idénticos, por lo que sus trayectorias coinciden punto a punto.';
  }

  const reasons: string[] = [];

  if (!sameG) {
    const lowerG = a.g < b.g ? 'A' : 'B';
    reasons.push(
      `El tiro ${lowerG} experimenta menor gravedad (${formatNumber(Math.min(a.g, b.g))} m/s²), por lo que cae más despacio y permanece más tiempo en el aire.`,
    );
  }
  if (!sameV0) {
    const faster = a.v0 > b.v0 ? 'A' : 'B';
    reasons.push(
      `El tiro ${faster} sale con mayor rapidez inicial (${formatNumber(Math.max(a.v0, b.v0))} m/s), lo que aporta más energía cinética desde el lanzamiento.`,
    );
  }
  if (!sameH0) {
    const higher = a.h0 > b.h0 ? 'A' : 'B';
    reasons.push(
      `El tiro ${higher} parte desde mayor altura (${formatNumber(Math.max(a.h0, b.h0))} m), ganando tiempo extra de caída y mayor velocidad de impacto.`,
    );
  }

  // Comparación de altura máxima basada en vy0 = v0·sin(θ), no en el ángulo aislado
  const heightDiff = Math.abs(rA.maxHeight - rB.maxHeight);
  const vyDiff = Math.abs(rA.vy0 - rB.vy0);

  if (heightDiff > 0.05) {
    if (vyDiff > 0.01) {
      const higherVy = rA.vy0 > rB.vy0 ? 'A' : 'B';
      const higherH = rA.maxHeight > rB.maxHeight ? 'A' : 'B';
      const hiVy = Math.max(rA.vy0, rB.vy0);
      const loVy = Math.min(rA.vy0, rB.vy0);
      if (higherVy === higherH) {
        reasons.push(
          `El tiro ${higherVy} tiene mayor componente vertical inicial (vᵧ₀ = ${formatNumber(hiVy)} frente a ${formatNumber(loVy)} m/s), por lo que sube más alto.`,
        );
      } else {
        reasons.push(
          `Aunque el tiro ${higherVy} sale con mayor vᵧ₀ (${formatNumber(hiVy)} frente a ${formatNumber(loVy)} m/s), el tiro ${higherH} alcanza mayor altura máxima por su altura inicial o menor gravedad.`,
        );
      }
    }
  } else if (!sameAngle) {
    reasons.push(
      `Aunque los ángulos difieren (${a.angleDeg}° vs ${b.angleDeg}°), ambos llegan prácticamente a la misma altura máxima (${formatNumber(rA.maxHeight)} m frente a ${formatNumber(rB.maxHeight)} m).`,
    );
  }

  // Comparación de alcance horizontal (R = vx·T y cercanía a 45° con h0 = 0)
  const isComplementary =
    !sameAngle &&
    sameV0 &&
    sameH0 &&
    sameG &&
    a.h0 === 0 &&
    Math.abs(a.angleDeg + b.angleDeg - 90) < 0.5;

  if (isComplementary) {
    reasons.push(
      `Los ángulos ${a.angleDeg}° y ${b.angleDeg}° son complementarios (suman 90°): desde el suelo (h₀ = 0 m) producen el mismo alcance (R = vₓ·T), ya que el menor vₓ de un tiro se compensa con su mayor tiempo de vuelo.`,
    );
  } else if (Math.abs(rA.range - rB.range) > 0.05) {
    const farther = rA.range > rB.range ? 'A' : 'B';
    const fRes = farther === 'A' ? rA : rB;
    const oRes = farther === 'A' ? rB : rA;

    if (!sameAngle && sameV0 && sameH0 && sameG && a.h0 === 0) {
      const distA = Math.abs(a.angleDeg - 45);
      const distB = Math.abs(b.angleDeg - 45);
      const fartherAng = farther === 'A' ? a.angleDeg : b.angleDeg;
      if ((farther === 'A' && distA < distB) || (farther === 'B' && distB < distA)) {
        reasons.push(
          `Con h₀ = 0 m, el tiro ${farther} (${fartherAng}°) está más cerca de 45°, optimizando el producto R = vₓ·T y logrando mayor alcance.`,
        );
      } else {
        reasons.push(
          `En alcance horizontal (R = vₓ·T), el tiro ${farther} llega más lejos (${formatNumber(fRes.vx)} m/s × ${formatNumber(fRes.flightTime)} s frente a ${formatNumber(oRes.vx)} m/s × ${formatNumber(oRes.flightTime)} s).`,
        );
      }
    } else {
      reasons.push(
        `En alcance horizontal (R = vₓ·T), el tiro ${farther} llega más lejos (${formatNumber(fRes.vx)} m/s × ${formatNumber(fRes.flightTime)} s frente a ${formatNumber(oRes.vx)} m/s × ${formatNumber(oRes.flightTime)} s).`,
      );
    }
  }

  if (reasons.length === 0) {
    return 'Las diferencias entre los parámetros son mínimas, por lo que ambas trayectorias resultan casi coincidentes.';
  }
  return reasons.join(' ');
}

export function mountTiroUi(options: MountUiOptions): UiHandle {
  const { container, track, getTheme } = options;

  const decoded = decodeParams(window.location.search);
  let paramsA: Params = { ...decoded.a };
  let paramsB: Params = decoded.b ? { ...decoded.b } : { ...DEFAULT_B };
  let compareMode = decoded.b !== undefined;
  let activeShot: 'a' | 'b' = 'a';
  let tableMode: 'auto' | 'step01' | 'rows20' = 'auto';

  let playing = false;
  let speed = 1;
  let simTime = 0;
  let rafId: number | null = null;
  let lastFrameTs: number | null = null;
  let simulateDebounce: ReturnType<typeof setTimeout> | null = null;
  let manualTracked = false;

  const getActiveParams = (): Params => (activeShot === 'a' ? paramsA : paramsB);

  const setActiveParam = (key: keyof Params, value: number): void => {
    if (activeShot === 'a') {
      paramsA = { ...paramsA, [key]: value };
    } else {
      paramsB = { ...paramsB, [key]: value };
    }
  };

  // --- Workspace grid ---
  const workspace = el('div', 'workspace');

  // === LEFT COLUMN: CONTROLS PANEL ===
  const controlsPanel = el('aside', 'card controls-panel');
  controlsPanel.dataset.activeShot = activeShot;
  controlsPanel.setAttribute('aria-label', 'Controles del simulador');

  // Compare toggle
  const compareLabel = el('label', 'compare-toggle-row');
  const compareText = el('span', 'compare-toggle-text', 'Comparar dos lanzamientos');
  const compareCheckbox = el('input', 'switch-input');
  compareCheckbox.type = 'checkbox';
  compareCheckbox.id = 'compare-toggle';
  compareCheckbox.checked = compareMode;
  compareCheckbox.setAttribute('role', 'switch');
  compareCheckbox.setAttribute('aria-checked', String(compareMode));
  compareLabel.append(compareText, compareCheckbox);
  controlsPanel.append(compareLabel);

  // Shot A/B tabs
  const shotTabs = el('div', 'shot-tabs');
  shotTabs.setAttribute('role', 'tablist');
  shotTabs.setAttribute('aria-label', 'Lanzamiento activo');

  const tabA = el('button', 'shot-tab');
  tabA.type = 'button';
  tabA.id = 'tab-shot-a';
  tabA.dataset.shot = 'a';
  tabA.setAttribute('role', 'tab');
  tabA.setAttribute('aria-selected', 'true');
  tabA.setAttribute('aria-controls', 'shot-params-panel');
  tabA.tabIndex = 0;
  tabA.append(el('span', 'dot'), document.createTextNode('Tiro A'));

  const tabB = el('button', 'shot-tab');
  tabB.type = 'button';
  tabB.id = 'tab-shot-b';
  tabB.dataset.shot = 'b';
  tabB.setAttribute('role', 'tab');
  tabB.setAttribute('aria-selected', 'false');
  tabB.setAttribute('aria-controls', 'shot-params-panel');
  tabB.tabIndex = -1;
  tabB.append(el('span', 'dot'), document.createTextNode('Tiro B'));

  shotTabs.append(tabA, tabB);
  controlsPanel.append(shotTabs);

  // Validation & notice containers
  const validationBox = el('div', 'validation-box');
  validationBox.setAttribute('role', 'alert');
  validationBox.hidden = true;

  const noticeBox = el('div', 'notice-box');
  noticeBox.setAttribute('role', 'status');
  noticeBox.hidden = true;

  controlsPanel.append(validationBox, noticeBox);

  // Helper to build synchronized slider + number control
  interface BoundControl {
    slider: HTMLInputElement;
    number: HTMLInputElement;
    setValue(val: number): void;
  }

  function createSliderControl(cfg: {
    id: string;
    label: string;
    unit: string;
    min: number;
    max: number;
    step: number;
    paramKey: keyof Params;
  }): { root: HTMLElement; ctrl: BoundControl } {
    const group = el('div', 'control-group');
    const header = el('div', 'control-header');

    const label = el('label', 'control-label', cfg.label);
    label.htmlFor = `${cfg.id}-num`;

    const numWrap = el('div', 'number-wrap');
    const numInput = el('input', 'number-input');
    numInput.type = 'number';
    numInput.id = `${cfg.id}-num`;
    numInput.min = String(cfg.min);
    numInput.max = String(cfg.max);
    numInput.step = String(cfg.step);
    numInput.setAttribute('aria-label', `${cfg.label} (${cfg.unit})`);

    const unitSpan = el('span', 'unit-tag', cfg.unit);
    numWrap.append(numInput, unitSpan);
    header.append(label, numWrap);

    const slider = el('input', 'rl-slider');
    slider.type = 'range';
    slider.id = `${cfg.id}-range`;
    slider.min = String(cfg.min);
    slider.max = String(cfg.max);
    slider.step = String(cfg.step);
    slider.setAttribute('aria-label', `${cfg.label} deslizador`);

    slider.addEventListener('input', () => {
      const val = Number(slider.value);
      numInput.value = String(val);
      numInput.setAttribute('aria-invalid', 'false');
      syncSliderVars(slider);
      slider.setAttribute('aria-valuetext', `${val} ${cfg.unit}`);
      setActiveParam(cfg.paramKey, val);
      onParamsEdited();
    });

    numInput.addEventListener('input', () => {
      const raw = numInput.value.trim();
      const val = raw === '' ? Number.NaN : Number(raw);
      setActiveParam(cfg.paramKey, val);
      if (Number.isFinite(val)) {
        const clamped = Math.max(cfg.min, Math.min(cfg.max, val));
        slider.value = String(clamped);
        syncSliderVars(slider);
        slider.setAttribute('aria-valuetext', `${val} ${cfg.unit}`);
      }
      onParamsEdited();
    });

    group.append(header, slider);
    return {
      root: group,
      ctrl: {
        slider,
        number: numInput,
        setValue(val: number) {
          numInput.value = Number.isFinite(val) ? String(val) : '';
          const clamped = Number.isFinite(val)
            ? Math.max(cfg.min, Math.min(cfg.max, val))
            : cfg.min;
          slider.value = String(clamped);
          syncSliderVars(slider);
          slider.setAttribute('aria-valuetext', `${val} ${cfg.unit}`);
        },
      },
    };
  }

  const v0Field = createSliderControl({
    id: 'v0',
    label: 'Velocidad inicial (v₀)',
    unit: 'm/s',
    min: 1,
    max: 100,
    step: 0.5,
    paramKey: 'v0',
  });
  const angleField = createSliderControl({
    id: 'angle',
    label: 'Ángulo (θ)',
    unit: '°',
    min: 0,
    max: 90,
    step: 1,
    paramKey: 'angleDeg',
  });
  const h0Field = createSliderControl({
    id: 'h0',
    label: 'Altura inicial (h₀)',
    unit: 'm',
    min: 0,
    max: 100,
    step: 0.5,
    paramKey: 'h0',
  });

  // Gravity section
  const gravitySection = el('div', 'control-group');
  gravitySection.append(el('p', 'section-label', 'Gravedad (g)'));
  const gravityGrid = el('div', 'gravity-grid');
  const gravityButtons = new Map<string, HTMLButtonElement>();
  for (const preset of GRAVITIES) {
    const btn = el('button', 'pill-btn', `${preset.name} (${preset.g})`);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      setActiveParam('g', preset.g);
      gField.ctrl.setValue(preset.g);
      onParamsEdited();
    });
    gravityButtons.set(preset.id, btn);
    gravityGrid.append(btn);
  }
  const gField = createSliderControl({
    id: 'gravity',
    label: 'Personalizada',
    unit: 'm/s²',
    min: 0.1,
    max: 30,
    step: 0.01,
    paramKey: 'g',
  });
  gravitySection.append(gravityGrid, gField.root);

  const shotParamsPanel = el('div', 'shot-params-panel');
  shotParamsPanel.id = 'shot-params-panel';
  shotParamsPanel.setAttribute('role', 'tabpanel');
  shotParamsPanel.setAttribute('aria-labelledby', 'tab-shot-a');
  shotParamsPanel.append(v0Field.root, angleField.root, h0Field.root, gravitySection);
  controlsPanel.append(shotParamsPanel);

  // Presets section
  const presetsSection = el('div');
  presetsSection.append(el('p', 'section-label', 'Presets rápidos'));
  const presetsGrid = el('div', 'presets-grid');
  for (const preset of PRESETS) {
    const btn = el('button', 'preset-btn');
    btn.type = 'button';
    btn.append(document.createTextNode(preset.label), el('span', 'preset-sub', preset.sub));
    btn.addEventListener('click', () => {
      if (activeShot === 'a') {
        paramsA = { ...preset.params };
      } else {
        paramsB = { ...preset.params };
      }
      syncInputsFromActiveShot();
      resetPlayback(false);
      updateAll();
      track('tirorl-preset', { preset: preset.id, shot: activeShot });
    });
    presetsGrid.append(btn);
  }
  presetsSection.append(presetsGrid);
  controlsPanel.append(presetsSection);

  // Share URL button
  const shareWrap = el('div', 'btn-row');
  const shareBtn = el('button', 'btn btn-share', 'Copiar enlace con parámetros');
  shareBtn.type = 'button';
  const shareFeedback = el('span', 'copy-feedback');
  shareFeedback.setAttribute('aria-live', 'polite');
  shareWrap.append(shareBtn, shareFeedback);
  controlsPanel.append(shareWrap);

  // === RIGHT COLUMN: STAGE + RESULTS ===
  const stageCol = el('div', 'stage-column');

  // 1. Canvas + Playback + Live telemetry card
  const canvasCard = el('section', 'card canvas-card');
  canvasCard.setAttribute('aria-label', 'Simulación animada de la trayectoria');

  const canvasFrame = el('div', 'canvas-frame');
  const canvasEl = el('canvas', 'trajectory-canvas');
  canvasEl.setAttribute(
    'aria-label',
    'Gráfica animada de la trayectoria del tiro parabólico. Arrastra horizontalmente para recorrer el tiempo.',
  );
  canvasFrame.append(canvasEl);

  // Playback controls
  const playbackBar = el('div', 'playback-bar');
  const playbackBtns = el('div', 'playback-buttons');

  const playBtn = el('button', 'btn btn-primary', '▶ Reproducir');
  playBtn.type = 'button';

  const resetBtn = el('button', 'btn', '↺ Reiniciar');
  resetBtn.type = 'button';

  const speedSelect = el('select', 'speed-select');
  speedSelect.setAttribute('aria-label', 'Velocidad de animación');
  for (const sp of SPEEDS) {
    const opt = el('option', undefined, `${sp}×`);
    opt.value = String(sp);
    if (sp === 1) opt.selected = true;
    speedSelect.append(opt);
  }

  playbackBtns.append(playBtn, resetBtn, speedSelect);

  const scrubWrap = el('div', 'scrub-wrap');
  const scrubSlider = el('input', 'rl-slider scrub-slider');
  scrubSlider.type = 'range';
  scrubSlider.min = '0';
  scrubSlider.max = '1';
  scrubSlider.step = '0.005';
  scrubSlider.value = '0';
  scrubSlider.setAttribute('aria-label', 'Instante de tiempo de la simulación');

  const scrubTimeLabel = el('span', 'scrub-time', 't = 0.00 / 0.00 s');
  scrubWrap.append(scrubSlider, scrubTimeLabel);

  playbackBar.append(playbackBtns, scrubWrap);

  // Live telemetry bar
  const telemetryBar = el('div', 'telemetry-bar');
  telemetryBar.setAttribute('aria-live', 'off');

  canvasCard.append(canvasFrame, playbackBar, telemetryBar);
  stageCol.append(canvasCard);

  // 2. 4 KPI cards
  const kpiSection = el('section', 'kpi-grid');
  kpiSection.setAttribute('aria-label', 'Resultados principales');
  stageCol.append(kpiSection);

  // 3. Comparison table + verdict card (hidden when compareMode === false)
  const compareCard = el('section', 'card');
  compareCard.setAttribute('aria-labelledby', 'compare-heading');
  const compareHeading = el('h2', 'section-title', 'Comparación A vs B');
  compareHeading.id = 'compare-heading';
  const compareVerdictBox = el('div', 'compare-verdict');
  const compareTableWrap = el('div', 'table-wrapper');
  compareTableWrap.tabIndex = 0;
  compareTableWrap.setAttribute('role', 'region');
  compareTableWrap.setAttribute('aria-labelledby', 'compare-heading');
  compareCard.append(compareHeading, compareVerdictBox, compareTableWrap);
  stageCol.append(compareCard);

  // 4. KaTeX Formulas Accordion
  const formulasCard = el('section', 'card');
  formulasCard.setAttribute('aria-labelledby', 'formulas-heading');
  const formulasHeader = el('div', 'section-header-row');
  const formulasHeading = el('h2', 'section-title', 'Fórmulas sustituidas paso a paso');
  formulasHeading.id = 'formulas-heading';
  const formulasShotTag = el('span', 'telemetry-badge badge-a', 'Tiro A');
  formulasHeader.append(formulasHeading, formulasShotTag);

  const formulasList = el('div', 'formulas-accordion');
  formulasCard.append(formulasHeader, formulasList);
  stageCol.append(formulasCard);

  // 5. Instants Table + Copy CSV & LaTeX
  const tableCard = el('section', 'card');
  tableCard.setAttribute('aria-labelledby', 'instants-heading');
  const tableHeader = el('div', 'section-header-row');
  const tableHeading = el('h2', 'section-title', 'Tabla de instantes');
  tableHeading.id = 'instants-heading';

  const tableControls = el('div', 'table-controls');
  const stepModeSelect = el('select', 'speed-select');
  stepModeSelect.setAttribute('aria-label', 'Resolución de la tabla de instantes');
  stepModeSelect.append(
    Object.assign(el('option', undefined, 'Auto (0.1 s / 20 filas)'), { value: 'auto' }),
    Object.assign(el('option', undefined, 'Cada 0.1 s'), { value: 'step01' }),
    Object.assign(el('option', undefined, '20 filas'), { value: 'rows20' }),
  );

  const copyCsvBtn = el('button', 'btn btn-sm', 'Copiar CSV');
  copyCsvBtn.type = 'button';
  const copyLatexBtn = el('button', 'btn btn-sm', 'Copiar LaTeX');
  copyLatexBtn.type = 'button';
  const tableFeedback = el('span', 'copy-feedback');
  tableFeedback.setAttribute('aria-live', 'polite');

  tableControls.append(stepModeSelect, copyCsvBtn, copyLatexBtn, tableFeedback);
  tableHeader.append(tableHeading, tableControls);

  const instantsTableWrap = el('div', 'table-wrapper');
  instantsTableWrap.tabIndex = 0;
  instantsTableWrap.setAttribute('role', 'region');
  instantsTableWrap.setAttribute('aria-labelledby', 'instants-heading');

  tableCard.append(tableHeader, instantsTableWrap);
  stageCol.append(tableCard);

  workspace.append(controlsPanel, stageCol);

  // === MANUAL DENTRO DE LA APP ===
  const manualSection = el('section', 'manual-card');
  manualSection.setAttribute('aria-label', 'Manual de uso y física del tiro parabólico');

  const manualDetails = el('details', 'manual-details');
  const manualSummary = el('summary');
  manualSummary.append(
    el('span', 'summary-main', 'Manual de TiroRL: física, fórmulas, guía de uso y 2 ejercicios resueltos'),
  );

  const manualBody = el('div', 'manual-content');

  // Block 1: What is projectile motion
  const blockWhat = el('div', 'manual-block');
  blockWhat.append(
    el('h3', undefined, '1. ¿Qué es el tiro parabólico?'),
    el(
      'p',
      undefined,
      'El tiro parabólico describe el movimiento de un objeto lanzado con velocidad inicial v₀ y ángulo θ bajo la acción exclusiva de una gravedad constante g (sin resistencia del aire). Por el principio de independencia de movimientos, se descompone en dos movimientos simultáneos:',
    ),
  );
  const whatList = el('ul');
  whatList.append(
    el(
      'li',
      undefined,
      'Eje horizontal (x): movimiento rectilíneo uniforme (MRU) con velocidad constante vₓ = v₀·cos θ.',
    ),
    el(
      'li',
      undefined,
      'Eje vertical (y): movimiento rectilíneo uniformemente acelerado (MRUA) con aceleración −g hacia abajo y velocidad inicial vᵧ₀ = v₀·sin θ.',
    ),
  );
  blockWhat.append(whatList);

  // Block 2: Formulas (KaTeX)
  const blockFormulas = el('div', 'manual-block');
  blockFormulas.append(el('h3', undefined, '2. Fórmulas fundamentales'));
  const manualFormulasGrid = el('div', 'manual-formulas-grid');
  const coreFormulas = [
    {
      latex: 'v_x = v_0 \\cos\\theta,\\quad v_{y0} = v_0 \\sin\\theta',
      plain: 'vx = v0·cos(θ), vy0 = v0·sin(θ)',
    },
    {
      latex: 'x(t) = v_x t,\\quad y(t) = h_0 + v_{y0} t - \\tfrac{1}{2}gt^2',
      plain: 'x(t) = vx·t, y(t) = h0 + vy0·t - ½·g·t²',
    },
    {
      latex: 'T = \\frac{v_{y0} + \\sqrt{v_{y0}^2 + 2 g h_0}}{g}',
      plain: 'T = (vy0 + √(vy0² + 2·g·h0)) / g',
    },
    {
      latex: 'R = v_x \\cdot T,\\quad H = h_0 + \\frac{v_{y0}^2}{2g}',
      plain: 'R = vx·T, H = h0 + vy0²/(2g)',
    },
  ];
  for (const item of coreFormulas) {
    const chip = el('div', 'manual-formula-chip');
    renderKatexSafe(chip, item.latex, item.plain, true);
    manualFormulasGrid.append(chip);
  }
  blockFormulas.append(manualFormulasGrid);

  // Block 3: How to use
  const blockHow = el('div', 'manual-block');
  blockHow.append(el('h3', undefined, '3. Cómo usar TiroRL'));
  const howList = el('ul');
  howList.append(
    el(
      'li',
      undefined,
      'Ajusta v₀, θ, h₀ y g con los deslizadores o escribe el valor exacto en los campos numéricos.',
    ),
    el(
      'li',
      undefined,
      'Activa «Comparar dos lanzamientos» para superponer Tiro A (vino) y Tiro B (cian) y ver las diferencias Δ y el veredicto.',
    ),
    el(
      'li',
      undefined,
      'Usa Reproducir, la velocidad (0.25× a 4×) o arrastra sobre el Canvas o la barra de tiempo para inspeccionar el vector velocidad dorado en cada instante.',
    ),
    el(
      'li',
      undefined,
      'Despliega el acordeón de fórmulas para copiar los cálculos paso a paso, exporta la tabla a CSV/LaTeX o comparte la simulación por enlace.',
    ),
  );
  blockHow.append(howList);

  // Block 4: 2 solved exercises
  const blockEx = el('div', 'manual-block');
  blockEx.append(el('h3', undefined, '4. Dos ejercicios resueltos'));
  const exGrid = el('div', 'exercises-grid');

  const ex1 = el('article', 'exercise-card');
  ex1.append(
    el('h4', undefined, 'Ejercicio 1: Tiro clásico desde el suelo'),
    el(
      'p',
      undefined,
      'Enunciado: Se lanza un balón a v₀ = 20 m/s con θ = 45° desde el suelo (h₀ = 0 m, g = 9.81 m/s²). Calcula el tiempo de vuelo, el alcance y la altura máxima.',
    ),
    el(
      'p',
      undefined,
      'Solución: vₓ = vᵧ₀ = 20·cos(45°) = 14.14 m/s. T = 2·14.14 / 9.81 = 2.88 s. Alcance R = 14.14 × 2.88 = 40.77 m. Altura máxima H = 14.14² / (2·9.81) = 10.19 m.',
    ),
  );
  const ex1Btn = el('button', 'btn btn-sm', 'Cargar Ejercicio 1 en Tiro A');
  ex1Btn.type = 'button';
  ex1Btn.addEventListener('click', () => {
    paramsA = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
    activeShot = 'a';
    syncInputsFromActiveShot();
    resetPlayback(false);
    updateAll();
    canvasCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  ex1.append(ex1Btn);

  const ex2 = el('article', 'exercise-card');
  ex2.append(
    el('h4', undefined, 'Ejercicio 2: Lanzamiento horizontal desde un acantilado'),
    el(
      'p',
      undefined,
      'Enunciado: Desde un edificio de h₀ = 50 m se lanza una esfera horizontalmente (θ = 0°) a v₀ = 20 m/s en la Tierra (g = 9.81 m/s²). ¿Cuánto tarda en caer y a qué distancia impacta?',
    ),
    el(
      'p',
      undefined,
      'Solución: vₓ = 20 m/s y vᵧ₀ = 0 m/s. T = √(2·50 / 9.81) = 3.19 s. Alcance R = 20 × 3.19 = 63.86 m. Velocidad vertical al llegar: vᵧ = −9.81 × 3.19 = −31.32 m/s (|v| = 37.16 m/s).',
    ),
  );
  const ex2Btn = el('button', 'btn btn-sm', 'Cargar Ejercicio 2 en Tiro A');
  ex2Btn.type = 'button';
  ex2Btn.addEventListener('click', () => {
    paramsA = { v0: 20, angleDeg: 0, h0: 50, g: 9.81 };
    activeShot = 'a';
    syncInputsFromActiveShot();
    resetPlayback(false);
    updateAll();
    canvasCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  ex2.append(ex2Btn);

  exGrid.append(ex1, ex2);
  blockEx.append(exGrid);

  manualBody.append(blockWhat, blockFormulas, blockHow, blockEx);
  manualDetails.append(manualSummary, manualBody);
  manualDetails.addEventListener('toggle', () => {
    if (manualDetails.open && !manualTracked) {
      manualTracked = true;
      track('tirorl-manual-view');
    }
  });
  manualSection.append(manualDetails);

  // === BUZÓN DE SUGERENCIAS (rl-suggest) ===
  const suggestSection = el('section', 'suggest-section');
  const suggestHandle = renderSuggestBox(suggestSection, {
    toolName: 'TiroRL',
    onSend: () => track('tirorl-suggest-send'),
  });

  // === PIE DE PÁGINA ===
  const footer = el('footer', 'app-footer');
  const toolsNav = el('nav', 'tools-nav');
  toolsNav.setAttribute('aria-label', 'Otras herramientas de Reox Lab');
  for (const tool of SIBLING_TOOLS) {
    const a = el('a', undefined, tool.name);
    a.href = tool.href;
    toolsNav.append(a);
  }
  const footerNote = el(
    'p',
    undefined,
    'TiroRL · Reox Lab · Software libre (GPL v3) · Sin registro ni servidor.',
  );
  footerNote.style.margin = '0';
  footer.append(toolsNav, footerNote);

  container.append(workspace, manualSection, suggestSection, footer);

  // === CANVAS CONTROLLER ===
  const canvasCtrl: TrajectoryCanvasController = createTrajectoryCanvas(
    canvasEl,
    (scrubbedT) => {
      pauseAnimation();
      simTime = scrubbedT;
      renderFrameOnly();
    },
  );

  // === STATE COMPUTATION & RENDERING ===
  let solvedA: ShotResult | null = null;
  let solvedB: ShotResult | null = null;
  let currentSamples: Sample[] = [];
  let formulaOpenStates: Record<string, boolean> = {
    range: true,
    maxHeight: false,
    flightTime: false,
    impact: false,
  };

  function getMaxFlightTime(): number {
    return Math.max(
      solvedA ? solvedA.flightTime : 0,
      compareMode && solvedB ? solvedB.flightTime : 0,
    );
  }

  function syncInputsFromActiveShot(): void {
    const p = getActiveParams();
    controlsPanel.dataset.activeShot = activeShot;
    tabA.setAttribute('aria-selected', String(activeShot === 'a'));
    tabB.setAttribute('aria-selected', String(activeShot === 'b'));
    tabA.tabIndex = activeShot === 'a' ? 0 : -1;
    tabB.tabIndex = activeShot === 'b' ? 0 : -1;
    shotParamsPanel.setAttribute(
      'aria-labelledby',
      activeShot === 'a' ? 'tab-shot-a' : 'tab-shot-b',
    );
    shotTabs.hidden = !compareMode;

    v0Field.ctrl.setValue(p.v0);
    angleField.ctrl.setValue(p.angleDeg);
    h0Field.ctrl.setValue(p.h0);
    gField.ctrl.setValue(p.g);

    for (const preset of GRAVITIES) {
      const btn = gravityButtons.get(preset.id);
      if (btn) {
        const isMatch = Number.isFinite(p.g) && Math.abs(p.g - preset.g) < 0.005;
        btn.setAttribute('aria-pressed', String(isMatch));
      }
    }
  }

  function updateValidationAndSolve(): void {
    const errsA = validateParams(paramsA);
    const errsB = compareMode ? validateParams(paramsB) : [];

    const activeErrs = activeShot === 'a' ? errsA : errsB;
    const pAct = getActiveParams();
    v0Field.ctrl.number.setAttribute(
      'aria-invalid',
      String(!Number.isFinite(pAct.v0) || pAct.v0 <= 0 || pAct.v0 > 100),
    );
    angleField.ctrl.number.setAttribute(
      'aria-invalid',
      String(!Number.isFinite(pAct.angleDeg) || pAct.angleDeg < 0 || pAct.angleDeg > 90),
    );
    h0Field.ctrl.number.setAttribute(
      'aria-invalid',
      String(!Number.isFinite(pAct.h0) || pAct.h0 < 0 || pAct.h0 > 100),
    );
    gField.ctrl.number.setAttribute(
      'aria-invalid',
      String(!Number.isFinite(pAct.g) || pAct.g < 0.1 || pAct.g > 30),
    );

    const allErrs: string[] = [
      ...errsA.map((e) => (compareMode ? `Tiro A: ${e}` : e)),
      ...errsB.map((e) => `Tiro B: ${e}`),
    ];

    if (allErrs.length > 0) {
      validationBox.hidden = false;
      const title = el('strong', undefined, 'Revisa los parámetros antes de simular:');
      const list = el('ul');
      for (const msg of allErrs) {
        list.append(el('li', undefined, msg));
      }
      validationBox.replaceChildren(title, list);
    } else {
      validationBox.hidden = true;
      validationBox.replaceChildren();
    }

    solvedA = errsA.length === 0 ? solveShot(paramsA) : null;
    solvedB = compareMode && errsB.length === 0 ? solveShot(paramsB) : null;

    // Special case notice: h0 = 0 and angle = 0
    const groundHorizA = errsA.length === 0 && paramsA.h0 === 0 && paramsA.angleDeg === 0;
    const groundHorizB =
      compareMode && errsB.length === 0 && paramsB.h0 === 0 && paramsB.angleDeg === 0;

    if (groundHorizA || groundHorizB) {
      noticeBox.hidden = false;
      const who =
        groundHorizA && groundHorizB
          ? 'Los tiros A y B salen'
          : groundHorizA
            ? compareMode
              ? 'El tiro A sale'
              : 'El proyectil sale'
            : 'El tiro B sale';
      noticeBox.textContent = `${who} horizontalmente desde el suelo (h₀ = 0 m y θ = 0°): el impacto ocurre en t = 0 s y el alcance es 0 m. Sube el ángulo o la altura inicial para observar una parábola.`;
    } else if (activeErrs.length === 0) {
      noticeBox.hidden = true;
      noticeBox.textContent = '';
    } else {
      noticeBox.hidden = true;
    }
  }

  function renderKpis(): void {
    kpiSection.replaceChildren();

    const cards: {
      title: string;
      unit: string;
      valA: number | null;
      valB: number | null;
      subA?: string;
      subCompare?: string;
    }[] = [
      {
        title: 'Alcance (R)',
        unit: 'm',
        valA: solvedA ? solvedA.range : null,
        valB: solvedB ? solvedB.range : null,
        subA: solvedA ? `vₓ constante: ${formatNumber(solvedA.vx)} m/s` : undefined,
        subCompare:
          solvedA || solvedB
            ? `vₓ constante: A ${solvedA ? formatNumber(solvedA.vx) : '—'} · B ${solvedB ? formatNumber(solvedB.vx) : '—'} m/s`
            : undefined,
      },
      {
        title: 'Altura máxima (H)',
        unit: 'm',
        valA: solvedA ? solvedA.maxHeight : null,
        valB: solvedB ? solvedB.maxHeight : null,
        subA: solvedA ? `Ápice en t = ${formatNumber(solvedA.tApex)} s` : undefined,
        subCompare:
          solvedA || solvedB
            ? `Ápice en t: A ${solvedA ? formatNumber(solvedA.tApex) : '—'} · B ${solvedB ? formatNumber(solvedB.tApex) : '—'} s`
            : undefined,
      },
      {
        title: 'Tiempo de vuelo (T)',
        unit: 's',
        valA: solvedA ? solvedA.flightTime : null,
        valB: solvedB ? solvedB.flightTime : null,
        subA: solvedA ? `vᵧ₀ inicial: ${formatNumber(solvedA.vy0)} m/s` : undefined,
        subCompare:
          solvedA || solvedB
            ? `vᵧ₀ inicial: A ${solvedA ? formatNumber(solvedA.vy0) : '—'} · B ${solvedB ? formatNumber(solvedB.vy0) : '—'} m/s`
            : undefined,
      },
      {
        title: 'Velocidad de impacto',
        unit: 'm/s',
        valA: solvedA ? solvedA.vImpact : null,
        valB: solvedB ? solvedB.vImpact : null,
        subA: solvedA ? `vᵧ final: ${formatNumber(solvedA.vyImpact)} m/s` : undefined,
        subCompare:
          solvedA || solvedB
            ? `vᵧ final: A ${solvedA ? formatNumber(solvedA.vyImpact) : '—'} · B ${solvedB ? formatNumber(solvedB.vyImpact) : '—'} m/s`
            : undefined,
      },
    ];

    for (const c of cards) {
      const card = el('article', 'kpi-card');
      card.append(el('div', 'kpi-title', c.title));

      if (compareMode) {
        const cmpWrap = el('div', 'kpi-compare');
        const rowA = el('div', 'kpi-ab-row');
        rowA.append(
          el('span', 'telemetry-badge badge-a', 'A'),
          el(
            'span',
            'kpi-ab-val shot-a',
            c.valA !== null ? `${formatNumber(c.valA)} ${c.unit}` : '—',
          ),
        );
        const rowB = el('div', 'kpi-ab-row');
        rowB.append(
          el('span', 'telemetry-badge badge-b', 'B'),
          el(
            'span',
            'kpi-ab-val shot-b',
            c.valB !== null ? `${formatNumber(c.valB)} ${c.unit}` : '—',
          ),
        );
        cmpWrap.append(rowA, rowB);

        if (c.valA !== null && c.valB !== null) {
          cmpWrap.append(el('span', 'delta-badge', formatDelta(c.valA - c.valB, c.unit)));
        }
        card.append(cmpWrap);
        if (c.subCompare) {
          card.append(el('div', 'kpi-sub kpi-sub-compare', c.subCompare));
        }
      } else {
        const mainVal = el('div', 'kpi-single-val');
        mainVal.append(
          document.createTextNode(c.valA !== null ? formatNumber(c.valA) : '—'),
          el('span', 'kpi-unit', c.unit),
        );
        card.append(mainVal);
        if (c.subA) {
          card.append(el('div', 'kpi-sub', c.subA));
        }
      }

      kpiSection.append(card);
    }
  }

  function renderComparisonPanel(): void {
    compareCard.hidden = !compareMode;
    if (!compareMode) return;

    if (!solvedA || !solvedB) {
      compareVerdictBox.textContent =
        'Corrige los parámetros de A y B para ver la comparativa completa.';
      compareTableWrap.replaceChildren();
      return;
    }

    const cmp = compareShots(solvedA, solvedB);
    const why = buildWhyExplanation(paramsA, paramsB, solvedA, solvedB);

    compareVerdictBox.replaceChildren(
      el('strong', undefined, 'Veredicto'),
      el('p', undefined, cmp.summary),
      el('p', undefined, why),
    );

    const table = el('table', 'data-table responsive-stack');
    const caption = el('caption', undefined, 'Tabla comparativa entre Lanzamiento A y B');
    const thead = el('thead');
    const headTr = el('tr');
    for (const h of ['Magnitud', 'Tiro A', 'Tiro B', 'Diferencia (A − B)']) {
      headTr.append(el('th', undefined, h));
    }
    thead.append(headTr);

    const tbody = el('tbody');
    const rows: [string, string, string, string][] = [
      [
        'Alcance (R)',
        `${formatNumber(solvedA.range)} m`,
        `${formatNumber(solvedB.range)} m`,
        formatDelta(cmp.deltaRange, 'm'),
      ],
      [
        'Altura máxima (H)',
        `${formatNumber(solvedA.maxHeight)} m`,
        `${formatNumber(solvedB.maxHeight)} m`,
        formatDelta(cmp.deltaMaxHeight, 'm'),
      ],
      [
        'Tiempo de vuelo (T)',
        `${formatNumber(solvedA.flightTime)} s`,
        `${formatNumber(solvedB.flightTime)} s`,
        formatDelta(cmp.deltaFlightTime, 's'),
      ],
      [
        'vₓ constante',
        `${formatNumber(solvedA.vx)} m/s`,
        `${formatNumber(solvedB.vx)} m/s`,
        formatDelta(solvedA.vx - solvedB.vx, 'm/s'),
      ],
      [
        'vᵧ final',
        `${formatNumber(solvedA.vyImpact)} m/s`,
        `${formatNumber(solvedB.vyImpact)} m/s`,
        formatDelta(solvedA.vyImpact - solvedB.vyImpact, 'm/s'),
      ],
      [
        'Velocidad de impacto',
        `${formatNumber(solvedA.vImpact)} m/s`,
        `${formatNumber(solvedB.vImpact)} m/s`,
        formatDelta(cmp.deltaVImpact, 'm/s'),
      ],
    ];

    for (const [label, aVal, bVal, dVal] of rows) {
      const tr = el('tr');
      const th = el('th', undefined, label);
      th.scope = 'row';
      const tdA = el('td', undefined, aVal);
      tdA.dataset.label = 'Tiro A';
      const tdB = el('td', undefined, bVal);
      tdB.dataset.label = 'Tiro B';
      const tdD = el('td', undefined, dVal);
      tdD.dataset.label = 'Diferencia (A − B)';
      tr.append(th, tdA, tdB, tdD);
      tbody.append(tr);
    }

    table.append(caption, thead, tbody);
    compareTableWrap.replaceChildren(table);
  }

  function renderFormulas(): void {
    const shotToShow: 'a' | 'b' = compareMode ? activeShot : 'a';
    const p = shotToShow === 'a' ? paramsA : paramsB;
    const r = shotToShow === 'a' ? solvedA : solvedB;

    formulasShotTag.textContent = shotToShow === 'a' ? 'Tiro A' : 'Tiro B';
    formulasShotTag.className = `telemetry-badge ${shotToShow === 'a' ? 'badge-a' : 'badge-b'}`;
    formulasShotTag.hidden = !compareMode;
    formulasList.style.setProperty(
      '--tiro-activo',
      shotToShow === 'a' ? 'var(--tiro-a)' : 'var(--tiro-b)',
    );

    formulasList.replaceChildren();
    if (!r) {
      formulasList.append(
        el(
          'p',
          'formula-note',
          'Introduce parámetros válidos para calcular las fórmulas paso a paso.',
        ),
      );
      return;
    }

    const steps = buildFormulaSteps(p, r);
    for (const step of steps) {
      const det = el('details', 'formula-details');
      det.open = Boolean(formulaOpenStates[step.id]);
      det.addEventListener('toggle', () => {
        formulaOpenStates[step.id] = det.open;
      });

      const sum = el('summary');
      sum.append(
        el('span', 'summary-main', step.title),
        el('span', 'summary-result', step.summaryValue),
      );

      const body = el('div', 'formula-body');
      const baseEq = el('div', 'formula-base');
      renderKatexSafe(baseEq, step.formulaLatex, step.formulaPlain, true);
      body.append(baseEq);

      for (let i = 0; i < step.stepsLatex.length; i++) {
        const line = el('div', 'formula-step-line');
        renderKatexSafe(line, step.stepsLatex[i], step.stepsPlain[i], true);
        body.append(line);
      }

      if (step.note) {
        body.append(el('p', 'formula-note', step.note));
      }

      det.append(sum, body);
      formulasList.append(det);
    }
  }

  function computeTableSamples(): Sample[] {
    const shotToShow: 'a' | 'b' = compareMode ? activeShot : 'a';
    const p = shotToShow === 'a' ? paramsA : paramsB;
    const r = shotToShow === 'a' ? solvedA : solvedB;
    if (!r) return [];

    if (r.flightTime <= 0) {
      return sampleTrajectory(p, r, 0.1);
    }

    let step = 0.1;
    if (tableMode === 'rows20' || (tableMode === 'auto' && r.flightTime > 4)) {
      step = r.flightTime / 19;
    }
    return sampleTrajectory(p, r, step);
  }

  function renderInstantsTable(): void {
    currentSamples = computeTableSamples();
    instantsTableWrap.replaceChildren();

    if (currentSamples.length === 0) {
      instantsTableWrap.append(
        el('p', 'formula-note', 'Sin datos válidos para la tabla de instantes.'),
      );
      return;
    }

    const shotLabel = compareMode ? (activeShot === 'a' ? ' (Tiro A)' : ' (Tiro B)') : '';
    tableHeading.textContent = `Tabla de instantes${shotLabel}`;

    const table = el('table', 'data-table responsive-stack');
    const caption = el(
      'caption',
      undefined,
      `Posición y velocidad en cada instante${shotLabel}`,
    );

    const thead = el('thead');
    const trHead = el('tr');
    const headers = ['t (s)', 'x (m)', 'y (m)', 'vₓ (m/s)', 'vᵧ (m/s)'];
    for (const h of headers) {
      trHead.append(el('th', undefined, h));
    }
    thead.append(trHead);

    const tbody = el('tbody');
    for (const s of currentSamples) {
      const tr = el('tr');
      const thT = el('th', undefined, formatNumber(s.t));
      thT.scope = 'row';
      thT.dataset.label = 't (s)';
      const tdX = el('td', undefined, formatNumber(s.x));
      tdX.dataset.label = 'x (m)';
      const tdY = el('td', undefined, formatNumber(s.y));
      tdY.dataset.label = 'y (m)';
      const tdVx = el('td', undefined, formatNumber(s.vx));
      tdVx.dataset.label = 'vₓ (m/s)';
      const tdVy = el('td', undefined, formatNumber(s.vy));
      tdVy.dataset.label = 'vᵧ (m/s)';
      tr.append(thT, tdX, tdY, tdVx, tdVy);
      tbody.append(tr);
    }

    table.append(caption, thead, tbody);
    instantsTableWrap.replaceChildren(table);
  }

  function renderTelemetry(): void {
    telemetryBar.replaceChildren();

    const makeRow = (
      badgeText: string | null,
      badgeClass: string,
      p: Params,
      r: ShotResult,
    ): HTMLElement => {
      const pt = evaluateShotAt(p, r, simTime);
      const row = el('div', 'telemetry-row');
      if (badgeText) {
        row.append(el('span', `telemetry-badge ${badgeClass}`, badgeText));
      }
      const items: [string, string][] = [
        ['t', `${formatNumber(pt.t)} s`],
        ['x', `${formatNumber(pt.x)} m`],
        ['y', `${formatNumber(pt.y)} m`],
        ['vₓ', `${formatNumber(pt.vx)} m/s`],
        ['vᵧ', `${formatNumber(pt.vy)} m/s`],
      ];
      for (const [k, v] of items) {
        const item = el('span', 'telemetry-item');
        item.append(el('strong', undefined, `${k}:`), el('span', 'telemetry-val', v));
        row.append(item);
      }
      return row;
    };

    if (solvedA) {
      telemetryBar.append(
        makeRow(compareMode ? 'A' : null, 'badge-a', paramsA, solvedA),
      );
    }
    if (compareMode && solvedB) {
      telemetryBar.append(makeRow('B', 'badge-b', paramsB, solvedB));
    }
    if (!solvedA && (!compareMode || !solvedB)) {
      telemetryBar.append(
        el('div', 'telemetry-row', 'Telemetría en espera de parámetros válidos.'),
      );
    }
  }

  function updateScrubUi(): void {
    const maxT = getMaxFlightTime();
    simTime = Math.max(0, Math.min(simTime, maxT));
    scrubSlider.max = String(maxT > 0 ? maxT : 1);
    scrubSlider.step = String(maxT > 0 ? Math.max(0.002, maxT / 400) : 0.01);
    scrubSlider.value = String(simTime);
    scrubSlider.disabled = maxT <= 0;
    syncSliderVars(scrubSlider);
    scrubSlider.setAttribute(
      'aria-valuetext',
      `${formatNumber(simTime)} de ${formatNumber(maxT)} segundos`,
    );
    scrubTimeLabel.textContent = `t = ${formatNumber(simTime)} / ${formatNumber(maxT)} s`;
  }

  function renderFrameOnly(): void {
    updateScrubUi();
    renderTelemetry();
    canvasCtrl.render({
      a: solvedA ? { params: paramsA, result: solvedA } : null,
      b: solvedB ? { params: paramsB, result: solvedB } : null,
      compare: compareMode,
      time: simTime,
      theme: getTheme(),
    });
  }

  function updateAll(): void {
    updateValidationAndSolve();
    renderKpis();
    renderComparisonPanel();
    renderFormulas();
    renderInstantsTable();
    renderFrameOnly();
  }

  // === PLAYBACK LOOP ===
  function pauseAnimation(): void {
    playing = false;
    lastFrameTs = null;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    playBtn.textContent = '▶ Reproducir';
  }

  function resetPlayback(autoPlay: boolean): void {
    pauseAnimation();
    simTime = 0;
    renderFrameOnly();
    if (autoPlay) {
      startAnimation();
    }
  }

  function stepAnimation(ts: number): void {
    if (!playing) return;
    if (lastFrameTs === null) {
      lastFrameTs = ts;
    }
    const dtSec = Math.min(0.1, Math.max(0, (ts - lastFrameTs) / 1000));
    lastFrameTs = ts;

    const maxT = getMaxFlightTime();
    if (maxT <= 0) {
      pauseAnimation();
      renderFrameOnly();
      return;
    }

    simTime += dtSec * speed;
    if (simTime >= maxT) {
      simTime = maxT;
      renderFrameOnly();
      pauseAnimation();
      return;
    }

    renderFrameOnly();
    rafId = requestAnimationFrame(stepAnimation);
  }

  function startAnimation(): void {
    const maxT = getMaxFlightTime();
    if (maxT <= 0) return;
    if (simTime >= maxT - 1e-4) {
      simTime = 0;
    }
    playing = true;
    lastFrameTs = null;
    playBtn.textContent = '⏸ Pausa';
    track('tirorl-simulate', { compare: compareMode, speed });
    rafId = requestAnimationFrame(stepAnimation);
  }

  function onParamsEdited(): void {
    for (const preset of GRAVITIES) {
      const btn = gravityButtons.get(preset.id);
      if (btn) {
        const g = getActiveParams().g;
        const isMatch = Number.isFinite(g) && Math.abs(g - preset.g) < 0.005;
        btn.setAttribute('aria-pressed', String(isMatch));
      }
    }
    updateAll();
    if (simulateDebounce) clearTimeout(simulateDebounce);
    simulateDebounce = setTimeout(() => {
      if (solvedA) {
        track('tirorl-simulate', { compare: compareMode });
      }
    }, 900);
  }

  // === EVENT WIRING ===
  compareCheckbox.addEventListener('change', () => {
    compareMode = compareCheckbox.checked;
    compareCheckbox.setAttribute('aria-checked', String(compareMode));
    if (!compareMode) {
      activeShot = 'a';
    }
    syncInputsFromActiveShot();
    updateAll();
    track('tirorl-compare-toggle', { enabled: compareMode });
  });

  const selectShotTab = (shot: 'a' | 'b', focusTab = false): void => {
    activeShot = shot;
    syncInputsFromActiveShot();
    updateAll();
    if (focusTab) {
      (shot === 'a' ? tabA : tabB).focus();
    }
  };

  tabA.addEventListener('click', () => selectShotTab('a'));
  tabB.addEventListener('click', () => selectShotTab('b'));

  shotTabs.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      selectShotTab(activeShot === 'a' ? 'b' : 'a', true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectShotTab('a', true);
    } else if (e.key === 'End') {
      e.preventDefault();
      selectShotTab('b', true);
    }
  });

  playBtn.addEventListener('click', () => {
    if (playing) pauseAnimation();
    else startAnimation();
  });

  resetBtn.addEventListener('click', () => {
    resetPlayback(false);
  });

  speedSelect.addEventListener('change', () => {
    speed = Number(speedSelect.value) || 1;
  });

  scrubSlider.addEventListener('input', () => {
    pauseAnimation();
    simTime = Number(scrubSlider.value) || 0;
    renderFrameOnly();
  });

  stepModeSelect.addEventListener('change', () => {
    const val = stepModeSelect.value;
    if (val === 'auto' || val === 'step01' || val === 'rows20') {
      tableMode = val;
      renderInstantsTable();
    }
  });

  function showTempFeedback(target: HTMLElement, msg: string): void {
    target.textContent = msg;
    window.setTimeout(() => {
      if (target.textContent === msg) {
        target.textContent = '';
      }
    }, 2600);
  }

  copyCsvBtn.addEventListener('click', async () => {
    if (currentSamples.length === 0) return;
    const ok = await copyText(toCsv(currentSamples));
    track('tirorl-copy-csv', { rows: currentSamples.length });
    showTempFeedback(tableFeedback, ok ? 'CSV copiado ✓' : 'No se pudo copiar');
  });

  copyLatexBtn.addEventListener('click', async () => {
    if (currentSamples.length === 0) return;
    const ok = await copyText(toLatexTable(currentSamples));
    track('tirorl-copy-latex', { rows: currentSamples.length });
    showTempFeedback(tableFeedback, ok ? 'LaTeX copiado ✓' : 'No se pudo copiar');
  });

  shareBtn.addEventListener('click', async () => {
    if (!solvedA || (compareMode && !solvedB)) {
      showTempFeedback(shareFeedback, 'Corrige los parámetros antes de compartir');
      return;
    }
    const qs = encodeParams(paramsA, compareMode ? paramsB : undefined);
    const url = `${window.location.origin}${window.location.pathname}${qs}`;
    try {
      window.history.replaceState(null, '', qs);
    } catch {
      // Ignore if history API is restricted
    }
    const ok = await copyText(url);
    track('tirorl-share', { compare: compareMode });
    showTempFeedback(shareFeedback, ok ? 'Enlace copiado ✓' : 'URL actualizada en la barra');
  });

  // Initial sync & render
  syncInputsFromActiveShot();
  updateAll();

  return {
    redraw() {
      renderFrameOnly();
    },
    dispose() {
      pauseAnimation();
      if (simulateDebounce) clearTimeout(simulateDebounce);
      canvasCtrl.dispose();
      suggestHandle.dispose();
    },
  };
}
