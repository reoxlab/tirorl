import { evaluateShotAt, mapPlotXToTime } from '../src/canvas.ts';
import { solveShot, type Params } from '../src/physics.ts';

let passed = 0;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  passed++;
}

function assertApprox(
  actual: number,
  expected: number,
  tol: number,
  message: string,
): void {
  const ok = Number.isFinite(actual) && Math.abs(actual - expected) <= tol;
  assert(ok, `${message} (esperado ${expected} ± ${tol}, obtenido ${actual})`);
}

// 1. evaluateShotAt en t=0, t intermedio, t=tApex, t=T, t>T y t<0
{
  const p: Params = { v0: 30, angleDeg: 30, h0: 20, g: 9.81 };
  const r = solveShot(p);

  const p0 = evaluateShotAt(p, r, 0);
  assert(p0.t === 0 && p0.x === 0 && p0.y === 20, 'En t=0 debe estar en (0, h0)');
  assertApprox(p0.vx, r.vx, 1e-9, 'En t=0 vx debe coincidir');
  assertApprox(p0.vy, r.vy0, 1e-9, 'En t=0 vy debe ser vy0');
  assertApprox(p0.speed, p.v0, 1e-9, 'En t=0 |v| debe ser v0');
  assert(p0.landed === false, 'En t=0 con T>0 landed debe ser false');

  // t intermedio arbitrario (t = 1 s)
  const tMid = 1;
  const pMid = evaluateShotAt(p, r, tMid);
  assert(pMid.t === tMid && pMid.landed === false, 'En t=1 s debe estar en vuelo');
  assertApprox(pMid.x, r.vx * tMid, 1e-9, 'x(1) = vx·1');
  assertApprox(pMid.y, p.h0 + r.vy0 * tMid - 0.5 * p.g * tMid * tMid, 1e-9, 'y(1) = h0 + vy0·t - ½gt²');
  assertApprox(pMid.vx, r.vx, 1e-9, 'vx constante en t=1');
  assertApprox(pMid.vy, r.vy0 - p.g * tMid, 1e-9, 'vy(1) = vy0 - g·t');
  assertApprox(pMid.speed, Math.hypot(pMid.vx, pMid.vy), 1e-9, '|v(1)| = hypot(vx, vy)');

  // En el ápice: vy = 0, y = maxHeight
  const pApex = evaluateShotAt(p, r, r.tApex);
  assertApprox(pApex.vy, 0, 1e-9, 'En el ápice vy debe ser 0');
  assertApprox(pApex.y, r.maxHeight, 1e-9, 'En el ápice y debe ser maxHeight');
  assert(pApex.landed === false, 'En el ápice landed debe ser false');

  // En t = T: impacto exacto
  const pEnd = evaluateShotAt(p, r, r.flightTime);
  assert(pEnd.landed === true, 'En t=T landed debe ser true');
  assert(pEnd.t === r.flightTime && pEnd.x === r.range && pEnd.y === 0, 'En t=T debe estar en (R, 0)');
  assertApprox(pEnd.vy, r.vyImpact, 1e-9, 'En t=T vy debe ser vyImpact');
  assertApprox(pEnd.speed, r.vImpact, 1e-9, 'En t=T |v| debe ser vImpact');

  // Fuera de rango: t > T y t < 0 se acotan
  const pAfter = evaluateShotAt(p, r, r.flightTime + 5);
  assert(pAfter.t === r.flightTime && pAfter.landed === true && pAfter.y === 0, 't>T se acota a T');
  const pBefore = evaluateShotAt(p, r, -2);
  assert(pBefore.t === 0 && pBefore.x === 0 && pBefore.y === p.h0, 't<0 se acota a 0');
}

// 2. evaluateShotAt para caso borde T = 0 (θ=0, h0=0)
{
  const p: Params = { v0: 15, angleDeg: 0, h0: 0, g: 9.81 };
  const r = solveShot(p);
  const pt = evaluateShotAt(p, r, 0);
  assert(pt.landed === true && pt.t === 0 && pt.x === 0 && pt.y === 0, 'Con T=0 debe marcar landed=true en (0,0)');
  assert(Number.isFinite(pt.speed) && pt.speed === 15, 'Con T=0 |v| debe ser finito e igual a v0');
}

// 3. mapPlotXToTime: la guía vertical coincide con el puntero usando xMax = Math.max(10, rawMaxX * 1.12)
{
  const p: Params = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
  const r = solveShot(p);
  const left = 56;
  const plotW = 560;
  const xMax = Math.max(10, r.range * 1.12);
  const bounds = { left, right: left + plotW, xMax };
  const toPxX = (x: number) => left + (x / xMax) * plotW;

  // Puntero al 40% del área graficada (dentro del alcance R)
  const pointerPx = left + plotW * 0.4;
  const t = mapPlotXToTime(pointerPx, bounds, r);
  const pt = evaluateShotAt(p, r, t);
  assertApprox(toPxX(pt.x), pointerPx, 1e-6, 'La guía vertical debe seguir exactamente al puntero X');

  // Tiro corto donde xMax = 10 > rawMaxX * 1.12
  const pShort: Params = { v0: 5, angleDeg: 45, h0: 0, g: 9.81 };
  const rShort = solveShot(pShort);
  const xMaxShort = Math.max(10, rShort.range * 1.12);
  const boundsShort = { left, right: left + plotW, xMax: xMaxShort };
  const toPxXShort = (x: number) => left + (x / xMaxShort) * plotW;
  const midShortPx = toPxXShort(rShort.range * 0.5);
  const tShort = mapPlotXToTime(midShortPx, boundsShort, rShort);
  const ptShort = evaluateShotAt(pShort, rShort, tShort);
  assertApprox(toPxXShort(ptShort.x), midShortPx, 1e-6, 'En tiros cortos (xMax=10) la guía debe coincidir con el puntero');
  assertApprox(tShort, rShort.flightTime * 0.5, 1e-6, 'Mitad del alcance debe mapear a mitad de T');

  // Al arrastrar al margen derecho (más allá de R) en modo simple, se acota a T
  const tPastR = mapPlotXToTime(left + plotW, bounds, r);
  assertApprox(tPastR, r.flightTime, 1e-9, 'Más allá de R en modo simple debe acotarse a T');

  // Tiro vertical (θ=90°, vx=0): fallback lineal a [0, T]
  const pVert: Params = { v0: 10, angleDeg: 90, h0: 0, g: 10 };
  const rVert = solveShot(pVert);
  const tVertHalf = mapPlotXToTime(left + plotW * 0.5, { left, right: left + plotW, xMax: 10 }, rVert);
  assertApprox(tVertHalf, rVert.flightTime * 0.5, 1e-9, 'En tiro vertical el scrub debe mapear linealmente a [0, T]');
}

console.log(`OK canvas (${passed} assertions)`);
