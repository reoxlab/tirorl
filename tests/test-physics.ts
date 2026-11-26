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
} from '../src/physics.ts';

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

// 1. Caso clásico: v0=20, θ=45, h0=0, g=9.81
{
  const p: Params = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
  assert(validateParams(p).length === 0, 'v0=20, θ=45, h0=0, g=9.81 debe ser válido');
  const r = solveShot(p);
  assertApprox(r.range, 40.77, 0.02, 'Alcance para v0=20, θ=45°, g=9.81');
  assertApprox(r.maxHeight, 10.19, 0.02, 'Altura máxima para v0=20, θ=45°, g=9.81');
  assertApprox(r.flightTime, 2.88, 0.02, 'Tiempo de vuelo para v0=20, θ=45°, g=9.81');
  assertApprox(r.vImpact, 20, 0.02, 'Velocidad de impacto igual a v0 cuando h0=0');
}

// 2. Tiro vertical: v0=10, θ=90, h0=0, g=10 → H=5, T=2, R=0
{
  const p: Params = { v0: 10, angleDeg: 90, h0: 0, g: 10 };
  const r = solveShot(p);
  assert(r.maxHeight === 5, `Altura máxima tiro vertical debe ser 5, obtenido ${r.maxHeight}`);
  assert(r.flightTime === 2, `Tiempo de vuelo tiro vertical debe ser 2, obtenido ${r.flightTime}`);
  assert(r.range === 0, `Alcance tiro vertical debe ser 0, obtenido ${r.range}`);
  assert(r.tApex === 1, `Tiempo al ápice debe ser 1, obtenido ${r.tApex}`);
  assert(r.vyImpact === -10, `vyImpact tiro vertical debe ser -10, obtenido ${r.vyImpact}`);
}

// 3. Tiro horizontal desde altura: v0=10, θ=0, h0=5, g=10 → T=1, R=10, vyImpact=-10
{
  const p: Params = { v0: 10, angleDeg: 0, h0: 5, g: 10 };
  const r = solveShot(p);
  assert(r.flightTime === 1, `Tiempo de vuelo tiro horizontal debe ser 1, obtenido ${r.flightTime}`);
  assert(r.range === 10, `Alcance tiro horizontal debe ser 10, obtenido ${r.range}`);
  assert(r.vyImpact === -10, `vyImpact tiro horizontal debe ser -10, obtenido ${r.vyImpact}`);
  assert(r.maxHeight === 5, `Altura máxima tiro horizontal debe ser h0=5, obtenido ${r.maxHeight}`);
  assert(r.tApex === 0, `tApex tiro horizontal debe ser 0, obtenido ${r.tApex}`);
}

// 4. Caso borde: θ=0, h0=0 → T=0, R=0, sin NaN
{
  const p: Params = { v0: 15, angleDeg: 0, h0: 0, g: 9.81 };
  assert(validateParams(p).length === 0, 'θ=0, h0=0 es válido y no lanza error de validación');
  const r = solveShot(p);
  assert(r.flightTime === 0, `θ=0, h0=0 debe dar T=0, obtenido ${r.flightTime}`);
  assert(r.range === 0, `θ=0, h0=0 debe dar R=0, obtenido ${r.range}`);
  assert(
    Object.values(r).every((v) => Number.isFinite(v)),
    'θ=0, h0=0 no debe producir NaN ni Infinity',
  );
  const samples = sampleTrajectory(p, r, 0.1);
  assert(samples.length === 1, `θ=0, h0=0 debe generar 1 muestra, obtenido ${samples.length}`);
  assert(samples[0].t === 0 && samples[0].y === 0, 'Muestra única en θ=0, h0=0 debe estar en t=0, y=0');
}

// 5. sampleTrajectory: primera fila (0,0,h0), última y=0 y t=T; 21 filas para T=2 con paso 0.1
{
  const p: Params = { v0: 10, angleDeg: 90, h0: 0, g: 10 };
  const r = solveShot(p);
  const samples = sampleTrajectory(p, r, 0.1);
  assert(samples.length === 21, `Para T=2 y paso 0.1 debe haber 21 filas, obtenido ${samples.length}`);
  assert(
    samples[0].t === 0 && samples[0].x === 0 && samples[0].y === p.h0,
    'Primera fila debe ser (t=0, x=0, y=h0)',
  );
  const last = samples[samples.length - 1];
  assert(last.t === r.flightTime && last.y === 0, 'Última fila debe tener t=T y y=0');
  assert(
    samples.every((s) => s.y >= 0),
    'Ninguna muestra debe tener y < 0',
  );

  // También comprobar con h0 > 0 y T no múltiplo de 0.1
  const p2: Params = { v0: 20, angleDeg: 45, h0: 10, g: 9.81 };
  const r2 = solveShot(p2);
  const s2 = sampleTrajectory(p2, r2, 0.1);
  assert(s2[0].t === 0 && s2[0].x === 0 && s2[0].y === 10, 'Primera fila con h0=10 debe tener y=10');
  assert(
    s2[s2.length - 1].t === r2.flightTime && s2[s2.length - 1].y === 0,
    'Última fila con T no múltiplo debe tener t=T exacto y y=0',
  );
  assert(s2.every((s) => s.y >= 0), 'Todas las muestras con h0=10 deben tener y >= 0');
}

// 6. Gravedad Luna: mismo tiro vuela más lejos que en Tierra
{
  const earth = GRAVITIES.find((item) => item.id === 'earth');
  const moon = GRAVITIES.find((item) => item.id === 'moon');
  const mars = GRAVITIES.find((item) => item.id === 'mars');
  const jupiter = GRAVITIES.find((item) => item.id === 'jupiter');
  assert(
    earth?.g === 9.81 && moon?.g === 1.62 && mars?.g === 3.71 && jupiter?.g === 24.79,
    'GRAVITIES debe incluir Tierra 9.81, Luna 1.62, Marte 3.71 y Júpiter 24.79',
  );
  const rEarth = solveShot({ v0: 20, angleDeg: 45, h0: 0, g: earth!.g });
  const rMoon = solveShot({ v0: 20, angleDeg: 45, h0: 0, g: moon!.g });
  assert(rMoon.range > rEarth.range, 'El mismo tiro en la Luna debe volar más lejos que en la Tierra');
  assert(rMoon.flightTime > rEarth.flightTime, 'El mismo tiro en la Luna debe volar más tiempo');
}

// 7. Validación de parámetros
{
  assert(validateParams({ v0: 0, angleDeg: 45, h0: 0, g: 9.81 }).length === 1, 'v0=0 debe fallar');
  assert(validateParams({ v0: 101, angleDeg: 45, h0: 0, g: 9.81 }).length === 1, 'v0>100 debe fallar');
  assert(validateParams({ v0: 20, angleDeg: -1, h0: 0, g: 9.81 }).length === 1, 'θ<0 debe fallar');
  assert(validateParams({ v0: 20, angleDeg: 91, h0: 0, g: 9.81 }).length === 1, 'θ>90 debe fallar');
  assert(validateParams({ v0: 20, angleDeg: 45, h0: -1, g: 9.81 }).length === 1, 'h0<0 debe fallar');
  assert(validateParams({ v0: 20, angleDeg: 45, h0: 101, g: 9.81 }).length === 1, 'h0>100 debe fallar');
  assert(validateParams({ v0: 20, angleDeg: 45, h0: 0, g: 0.05 }).length === 1, 'g<0.1 debe fallar');
  assert(validateParams({ v0: 20, angleDeg: 45, h0: 0, g: 31 }).length === 1, 'g>30 debe fallar');
}

// 8. Formato, CSV, LaTeX y comparación
{
  assert(formatNumber(-0.0001, 2) === '0.00', 'formatNumber no debe emitir -0.00');
  const p: Params = { v0: 10, angleDeg: 0, h0: 5, g: 10 };
  const r = solveShot(p);
  const samples = sampleTrajectory(p, r, 0.5);
  const csv = toCsv(samples);
  assert(csv.startsWith('t (s),x (m),y (m),vx (m/s),vy (m/s)\n'), 'toCsv debe tener cabecera correcta');
  assert(csv.split('\n').length === samples.length + 1, 'toCsv debe tener cabecera + filas');

  const latex = toLatexTable(samples);
  assert(
    latex.includes('\\begin{tabular}') && latex.includes('\\end{tabular}') && latex.includes('$v_x$'),
    'toLatexTable debe generar una tabla LaTeX válida',
  );

  const rA = solveShot({ v0: 25, angleDeg: 45, h0: 0, g: 9.81 });
  const rB = solveShot({ v0: 20, angleDeg: 45, h0: 0, g: 9.81 });
  const cmp = compareShots(rA, rB);
  assert(cmp.deltaRange > 0, 'compareShots debe dar deltaRange positivo cuando A llega más lejos');
  assert(
    cmp.rangeText.startsWith('A llega ') && cmp.rangeText.endsWith(' m más lejos que B'),
    `rangeText inesperado: ${cmp.rangeText}`,
  );
  const tie = compareShots(rB, rB);
  assert(tie.deltaRange === 0 && tie.rangeText.includes('mismo alcance'), 'compareShots debe detectar empate');
}

// 9. Modo 20 filas (step = T / 19 → 20 filas exactas, última con t = T y y = 0)
{
  const cases: Params[] = [
    { v0: 20, angleDeg: 45, h0: 0, g: 9.81 },
    { v0: 20, angleDeg: 45, h0: 0, g: 1.62 },
    { v0: 20, angleDeg: 0, h0: 50, g: 9.81 },
  ];
  for (const p of cases) {
    const r = solveShot(p);
    const samples = sampleTrajectory(p, r, r.flightTime / 19);
    assert(samples.length === 20, `Modo 20 filas debe generar exactamente 20 filas, obtenido ${samples.length}`);
    assert(samples[0].t === 0 && samples[0].y === p.h0, 'Modo 20 filas debe iniciar en t=0, y=h0');
    const last = samples[samples.length - 1];
    assert(last.t === r.flightTime && last.y === 0 && last.x === r.range, 'Modo 20 filas debe cerrar en t=T, x=R, y=0');
  }
}

// 10. Ángulos complementarios 30°/60° con h0 = 0 (mismo R; H_60 = 3·H_30)
{
  const r30 = solveShot({ v0: 20, angleDeg: 30, h0: 0, g: 9.81 });
  const r60 = solveShot({ v0: 20, angleDeg: 60, h0: 0, g: 9.81 });
  assertApprox(r30.range, r60.range, 1e-9, 'Ángulos complementarios 30° y 60° deben producir el mismo alcance R');
  assertApprox(r60.maxHeight, 3 * r30.maxHeight, 1e-9, 'En 60° la altura máxima debe ser el triple que en 30°');
  const cmp = compareShots(r30, r60);
  assert(cmp.rangeText.includes('mismo alcance'), 'compareShots debe detectar empate en alcance para 30°/60°');
  assert(cmp.deltaMaxHeight < 0, 'compareShots debe indicar mayor altura para 60° (B)');
}

// 11. Errores de rango y formatNumber con no finitos
{
  let threwG = false;
  try {
    solveShot({ v0: 20, angleDeg: 45, h0: 0, g: 0 });
  } catch (err) {
    threwG = err instanceof RangeError;
  }
  assert(threwG, 'solveShot debe lanzar RangeError si g <= 0');

  let threwStep = false;
  try {
    const p: Params = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
    sampleTrajectory(p, solveShot(p), 0);
  } catch (err) {
    threwStep = err instanceof RangeError;
  }
  assert(threwStep, 'sampleTrajectory debe lanzar RangeError si step <= 0');

  assert(formatNumber(Number.NaN) === '—', 'formatNumber(NaN) debe devolver "—"');
  assert(formatNumber(Number.POSITIVE_INFINITY) === '—', 'formatNumber(Infinity) debe devolver "—"');
}

console.log(`OK physics (${passed} assertions)`);
