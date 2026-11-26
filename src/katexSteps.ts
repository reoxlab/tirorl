import katex from 'katex';
import { formatNumber, type Params, type ShotResult } from './physics.ts';

export interface FormulaStep {
  id: 'flightTime' | 'range' | 'maxHeight' | 'impact';
  title: string;
  summaryValue: string;
  formulaLatex: string;
  formulaPlain: string;
  stepsLatex: string[];
  stepsPlain: string[];
  note?: string;
}

function fmt(n: number, decimals = 2): string {
  return formatNumber(n, decimals);
}

export function buildFormulaSteps(p: Params, r: ShotResult): FormulaStep[] {
  const v0 = fmt(p.v0);
  const ang = fmt(p.angleDeg, p.angleDeg % 1 === 0 ? 0 : 1);
  const h0 = fmt(p.h0);
  const g = fmt(p.g);
  const vx = fmt(r.vx);
  const vy0 = fmt(r.vy0);
  const T = fmt(r.flightTime);
  const R = fmt(r.range);
  const H = fmt(r.maxHeight);
  const tApex = fmt(r.tApex);
  const vyImpact = fmt(r.vyImpact);
  const vImpact = fmt(r.vImpact);

  const isGroundHorizontal = p.angleDeg === 0 && p.h0 === 0;
  const disc = Math.max(0, r.vy0 * r.vy0 + 2 * p.g * p.h0);
  const sqrtDisc = Math.sqrt(disc);

  const flightStepsLatex: string[] = [
    `v_{y0} = v_0 \\sin\\theta = ${v0} \\cdot \\sin(${ang}^\\circ) = ${vy0}\\text{ m/s}`,
  ];
  const flightStepsPlain: string[] = [
    `vy0 = v0 · sin(θ) = ${v0} · sin(${ang}°) = ${vy0} m/s`,
  ];

  if (isGroundHorizontal) {
    flightStepsLatex.push(
      `h_0 = 0\\text{ m},\\; \\theta = 0^\\circ \\implies T = 0.00\\text{ s}`,
    );
    flightStepsPlain.push(`h0 = 0 m, θ = 0° => T = 0.00 s`);
  } else if (p.h0 === 0) {
    flightStepsLatex.push(
      `T = \\frac{2\\,v_{y0}}{g} = \\frac{2 \\cdot ${vy0}}{${g}} = ${T}\\text{ s}`,
    );
    flightStepsPlain.push(`T = (2 · vy0) / g = (2 · ${vy0}) / ${g} = ${T} s`);
  } else {
    flightStepsLatex.push(
      `T = \\frac{${vy0} + \\sqrt{(${vy0})^2 + 2(${g})(${h0})}}{${g}} = \\frac{${vy0} + ${fmt(sqrtDisc)}}{${g}} = ${T}\\text{ s}`,
    );
    flightStepsPlain.push(
      `T = (${vy0} + √(${vy0}² + 2·${g}·${h0})) / ${g} = (${vy0} + ${fmt(sqrtDisc)}) / ${g} = ${T} s`,
    );
  }

  const rangeStep: FormulaStep = {
    id: 'range',
    title: 'Alcance horizontal (R)',
    summaryValue: `${R} m`,
    formulaLatex: 'R = v_x \\cdot T = (v_0 \\cos\\theta) \\cdot T',
    formulaPlain: 'R = vx · T = (v0 · cos θ) · T',
    stepsLatex: [
      `v_x = v_0 \\cos\\theta = ${v0} \\cdot \\cos(${ang}^\\circ) = ${vx}\\text{ m/s}`,
      `R = ${vx} \\cdot ${T} = ${R}\\text{ m}`,
    ],
    stepsPlain: [
      `vx = v0 · cos(θ) = ${v0} · cos(${ang}°) = ${vx} m/s`,
      `R = ${vx} · ${T} = ${R} m`,
    ],
    note: isGroundHorizontal
      ? 'Al salir horizontal desde el suelo (h₀ = 0 m, θ = 0°), el proyectil toca el suelo en t = 0 s y el alcance es 0 m.'
      : p.angleDeg === 90
        ? 'En un tiro vertical (θ = 90°), cos(90°) = 0, por lo que vx = 0 m/s y el proyectil cae en el mismo punto.'
        : undefined,
  };

  const maxHeightStep: FormulaStep = {
    id: 'maxHeight',
    title: 'Altura máxima (H)',
    summaryValue: `${H} m`,
    formulaLatex: 'H = h_0 + \\frac{v_{y0}^2}{2g}, \\quad t_{\\text{ápice}} = \\frac{v_{y0}}{g}',
    formulaPlain: 'H = h0 + vy0² / (2g),  t_apice = vy0 / g',
    stepsLatex: [
      `t_{\\text{ápice}} = \\frac{${vy0}}{${g}} = ${tApex}\\text{ s}`,
      `H = ${h0} + \\frac{(${vy0})^2}{2 \\cdot ${g}} = ${h0} + ${fmt((r.vy0 * r.vy0) / (2 * p.g))} = ${H}\\text{ m}`,
    ],
    stepsPlain: [
      `t_apice = ${vy0} / ${g} = ${tApex} s`,
      `H = ${h0} + (${vy0}²) / (2 · ${g}) = ${H} m`,
    ],
  };

  const flightTimeStep: FormulaStep = {
    id: 'flightTime',
    title: 'Tiempo de vuelo (T)',
    summaryValue: `${T} s`,
    formulaLatex: 'T = \\frac{v_{y0} + \\sqrt{v_{y0}^2 + 2 g h_0}}{g}',
    formulaPlain: 'T = (vy0 + √(vy0² + 2·g·h0)) / g',
    stepsLatex: flightStepsLatex,
    stepsPlain: flightStepsPlain,
  };

  const impactStep: FormulaStep = {
    id: 'impact',
    title: 'Velocidad vertical final (vy) e impacto',
    summaryValue: `vy = ${vyImpact} m/s · |v| = ${vImpact} m/s`,
    formulaLatex: 'v_y(T) = v_{y0} - g\\,T, \\quad |v(T)| = \\sqrt{v_x^2 + v_y(T)^2}',
    formulaPlain: 'vy(T) = vy0 - g·T,  |v(T)| = √(vx² + vy(T)²)',
    stepsLatex: [
      `v_y(T) = ${vy0} - ${g} \\cdot ${T} = ${vyImpact}\\text{ m/s}`,
      `|v(T)| = \\sqrt{(${vx})^2 + (${vyImpact})^2} = ${vImpact}\\text{ m/s}`,
    ],
    stepsPlain: [
      `vy(T) = ${vy0} - ${g} · ${T} = ${vyImpact} m/s`,
      `|v(T)| = √((${vx})² + (${vyImpact})²) = ${vImpact} m/s`,
    ],
  };

  return [rangeStep, maxHeightStep, flightTimeStep, impactStep];
}

export function renderKatexSafe(
  target: HTMLElement,
  latex: string,
  plainFallback: string,
  displayMode = true,
): void {
  try {
    katex.render(latex, target, {
      displayMode,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
    });
  } catch {
    target.textContent = plainFallback;
    target.classList.add('katex-fallback');
  }
}
