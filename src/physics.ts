export interface Params {
  v0: number;
  angleDeg: number;
  h0: number;
  g: number;
}

export interface ShotResult {
  vx: number;
  vy0: number;
  flightTime: number;
  range: number;
  maxHeight: number;
  tApex: number;
  vyImpact: number;
  vImpact: number;
}

export interface Sample {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface GravityPreset {
  id: 'earth' | 'moon' | 'mars' | 'jupiter';
  name: string;
  g: number;
}

export interface ShotComparison {
  deltaRange: number;
  deltaMaxHeight: number;
  deltaFlightTime: number;
  deltaVImpact: number;
  rangeText: string;
  maxHeightText: string;
  flightTimeText: string;
  vImpactText: string;
  summary: string;
}

export const DEFAULT_PARAMS: Params = {
  v0: 20,
  angleDeg: 45,
  h0: 0,
  g: 9.81,
};

export const GRAVITIES: readonly GravityPreset[] = [
  { id: 'earth', name: 'Tierra', g: 9.81 },
  { id: 'moon', name: 'Luna', g: 1.62 },
  { id: 'mars', name: 'Marte', g: 3.71 },
  { id: 'jupiter', name: 'Júpiter', g: 24.79 },
];

function cleanZero(n: number): number {
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

export function validateParams(p: Params): string[] {
  const errors: string[] = [];

  if (!Number.isFinite(p.v0) || p.v0 <= 0 || p.v0 > 100) {
    errors.push('La velocidad inicial (v₀) debe ser mayor que 0 y como máximo 100 m/s.');
  }
  if (!Number.isFinite(p.angleDeg) || p.angleDeg < 0 || p.angleDeg > 90) {
    errors.push('El ángulo de lanzamiento (θ) debe estar entre 0° y 90°.');
  }
  if (!Number.isFinite(p.h0) || p.h0 < 0 || p.h0 > 100) {
    errors.push('La altura inicial (h₀) debe estar entre 0 y 100 m.');
  }
  if (!Number.isFinite(p.g) || p.g < 0.1 || p.g > 30) {
    errors.push('La gravedad (g) debe estar entre 0.1 y 30 m/s².');
  }

  return errors;
}

export function solveShot(p: Params): ShotResult {
  if (!Number.isFinite(p.g) || p.g <= 0) {
    throw new RangeError('La gravedad (g) debe ser un número positivo.');
  }

  const rad = (p.angleDeg * Math.PI) / 180;
  const cosTheta = p.angleDeg === 90 ? 0 : p.angleDeg === 0 ? 1 : Math.cos(rad);
  const sinTheta = p.angleDeg === 0 ? 0 : p.angleDeg === 90 ? 1 : Math.sin(rad);

  const vx = cleanZero(p.v0 * cosTheta);
  const vy0 = cleanZero(p.v0 * sinTheta);

  const discriminant = Math.max(0, vy0 * vy0 + 2 * p.g * p.h0);
  const flightTime = cleanZero(
    p.angleDeg === 0 && p.h0 === 0 ? 0 : (vy0 + Math.sqrt(discriminant)) / p.g,
  );
  const range = cleanZero(vx * flightTime);
  const tApex = cleanZero(vy0 / p.g);
  const maxHeight = cleanZero(p.h0 + (vy0 * vy0) / (2 * p.g));
  const vyImpact = cleanZero(vy0 - p.g * flightTime);
  const vImpact = cleanZero(Math.hypot(vx, vyImpact));

  return {
    vx,
    vy0,
    flightTime,
    range,
    maxHeight,
    tApex,
    vyImpact,
    vImpact,
  };
}

export function sampleTrajectory(
  p: Params,
  result: ShotResult,
  step = 0.1,
): Sample[] {
  if (!Number.isFinite(step) || step <= 0) {
    throw new RangeError('El paso temporal debe ser mayor que 0.');
  }

  const T = result.flightTime;
  const samples: Sample[] = [
    {
      t: 0,
      x: 0,
      y: cleanZero(Math.max(0, p.h0)),
      vx: result.vx,
      vy: result.vy0,
    },
  ];

  if (T <= 0) {
    return samples;
  }

  const eps = Math.min(step * 1e-9, 1e-9);
  for (let k = 1; ; k++) {
    const t = k * step;
    if (t >= T - eps) {
      break;
    }
    const yRaw = p.h0 + result.vy0 * t - 0.5 * p.g * t * t;
    samples.push({
      t: cleanZero(t),
      x: cleanZero(result.vx * t),
      y: cleanZero(Math.max(0, yRaw)),
      vx: result.vx,
      vy: cleanZero(result.vy0 - p.g * t),
    });
  }

  samples.push({
    t: T,
    x: result.range,
    y: 0,
    vx: result.vx,
    vy: result.vyImpact,
  });

  return samples;
}

export function formatNumber(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) {
    return '—';
  }
  const rounded = Number(n.toFixed(decimals));
  const clean = cleanZero(rounded);
  return clean.toFixed(decimals);
}

export function toCsv(samples: readonly Sample[]): string {
  const header = 't (s),x (m),y (m),vx (m/s),vy (m/s)';
  const rows = samples.map(
    (s) =>
      `${formatNumber(s.t)},${formatNumber(s.x)},${formatNumber(s.y)},${formatNumber(s.vx)},${formatNumber(s.vy)}`,
  );
  return [header, ...rows].join('\n');
}

export function toLatexTable(samples: readonly Sample[]): string {
  const lines = [
    '\\begin{tabular}{rrrrr}',
    '\\hline',
    '$t$ (s) & $x$ (m) & $y$ (m) & $v_x$ (m/s) & $v_y$ (m/s) \\\\',
    '\\hline',
    ...samples.map(
      (s) =>
        `${formatNumber(s.t)} & ${formatNumber(s.x)} & ${formatNumber(s.y)} & ${formatNumber(s.vx)} & ${formatNumber(s.vy)} \\\\`,
    ),
    '\\hline',
    '\\end{tabular}',
  ];
  return lines.join('\n');
}

export function compareShots(a: ShotResult, b: ShotResult): ShotComparison {
  const deltaRange = cleanZero(a.range - b.range);
  const deltaMaxHeight = cleanZero(a.maxHeight - b.maxHeight);
  const deltaFlightTime = cleanZero(a.flightTime - b.flightTime);
  const deltaVImpact = cleanZero(a.vImpact - b.vImpact);

  const eps = 0.005;

  const rangeText =
    Math.abs(deltaRange) < eps
      ? 'A y B tienen el mismo alcance'
      : deltaRange > 0
        ? `A llega ${formatNumber(deltaRange)} m más lejos que B`
        : `B llega ${formatNumber(-deltaRange)} m más lejos que A`;

  const maxHeightText =
    Math.abs(deltaMaxHeight) < eps
      ? 'A y B alcanzan la misma altura máxima'
      : deltaMaxHeight > 0
        ? `A alcanza ${formatNumber(deltaMaxHeight)} m más de altura que B`
        : `B alcanza ${formatNumber(-deltaMaxHeight)} m más de altura que A`;

  const flightTimeText =
    Math.abs(deltaFlightTime) < eps
      ? 'A y B vuelan el mismo tiempo'
      : deltaFlightTime > 0
        ? `A vuela ${formatNumber(deltaFlightTime)} s más que B`
        : `B vuela ${formatNumber(-deltaFlightTime)} s más que A`;

  const vImpactText =
    Math.abs(deltaVImpact) < eps
      ? 'A y B impactan con la misma velocidad'
      : deltaVImpact > 0
        ? `A impacta ${formatNumber(deltaVImpact)} m/s más rápido que B`
        : `B impacta ${formatNumber(-deltaVImpact)} m/s más rápido que A`;

  const summary = `${rangeText}. ${maxHeightText}. ${flightTimeText}. ${vImpactText}.`;

  return {
    deltaRange,
    deltaMaxHeight,
    deltaFlightTime,
    deltaVImpact,
    rangeText,
    maxHeightText,
    flightTimeText,
    vImpactText,
    summary,
  };
}
