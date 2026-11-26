import { compareShots, solveShot, type Params } from '../src/physics.ts';
import { buildWhyExplanation } from '../src/ui.ts';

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

// 1. A: v0=10, θ=80° vs B: v0=30, θ=30° → B tiene mayor vy0 y sube más aunque tenga menor ángulo
// (Fallaría con la lógica vieja que atribuía mayor altura al tiro de mayor ángulo A.)
{
  const a: Params = { v0: 10, angleDeg: 80, h0: 0, g: 9.81 };
  const b: Params = { v0: 30, angleDeg: 30, h0: 0, g: 9.81 };
  const rA = solveShot(a);
  const rB = solveShot(b);

  assert(rB.vy0 > rA.vy0, `B debe tener mayor vy0 (${rB.vy0} > ${rA.vy0})`);
  assert(rB.maxHeight > rA.maxHeight, `B debe subir más (${rB.maxHeight} > ${rA.maxHeight})`);

  const why = buildWhyExplanation(a, b, rA, rB);
  assert(
    why.includes('El tiro B tiene mayor componente vertical inicial'),
    `Debe atribuir la mayor altura al tiro B por vy0; obtenido: ${why}`,
  );
  assert(
    !why.includes('El ángulo mayor del tiro A') && !why.includes('El tiro A tiene mayor componente vertical'),
    `No debe atribuir mayor altura al tiro A; obtenido: ${why}`,
  );
  assert(
    why.includes('R = vₓ·T') && why.includes('tiro B llega más lejos'),
    `Debe explicar el mayor alcance de B mediante vx·T; obtenido: ${why}`,
  );
}

// 2. Ángulos complementarios 30° vs 60° con mismo v0, h0=0, g → mismo R, distinta H (H_60 = 3·H_30)
{
  const a: Params = { v0: 20, angleDeg: 30, h0: 0, g: 9.81 };
  const b: Params = { v0: 20, angleDeg: 60, h0: 0, g: 9.81 };
  const rA = solveShot(a);
  const rB = solveShot(b);

  assertApprox(rA.range, rB.range, 1e-9, 'Ángulos 30° y 60° desde h0=0 deben tener el mismo alcance R');
  assertApprox(
    rB.maxHeight,
    3 * rA.maxHeight,
    1e-9,
    'Para 60° vs 30° con igual v0 y h0=0, H_60 debe ser 3·H_30',
  );
  const cmp = compareShots(rA, rB);
  assert(cmp.rangeText.includes('mismo alcance'), `compareShots debe detectar empate de alcance: ${cmp.rangeText}`);

  const why = buildWhyExplanation(a, b, rA, rB);
  assert(
    why.includes('complementarios') && why.includes('mismo alcance'),
    `Debe explicar ángulos complementarios y mismo alcance; obtenido: ${why}`,
  );
  assert(
    why.includes('El tiro B tiene mayor componente vertical inicial'),
    `Debe explicar que B (60°) sube más por mayor vy0; obtenido: ${why}`,
  );
}

// 3. |θA − θB| > 0.01° pero |HA − HB| ≤ 0.05 m: NO debe decir "parámetros idénticos"
{
  // 3a. Mismos v0/h0/g con 89° vs 90° (|HA - HB| ≈ 0.006 m <= 0.05 m)
  const a: Params = { v0: 20, angleDeg: 89, h0: 0, g: 9.81 };
  const b: Params = { v0: 20, angleDeg: 90, h0: 0, g: 9.81 };
  const rA = solveShot(a);
  const rB = solveShot(b);
  assert(Math.abs(rA.maxHeight - rB.maxHeight) <= 0.05, '89° y 90° deben diferir en <= 0.05 m de altura');

  const why = buildWhyExplanation(a, b, rA, rB);
  assert(
    !why.includes('parámetros idénticos'),
    `No debe decir parámetros idénticos cuando los ángulos difieren; obtenido: ${why}`,
  );
  assert(
    why.includes('prácticamente a la misma altura'),
    `Debe indicar que llegan prácticamente a la misma altura; obtenido: ${why}`,
  );

  // 3b. Distintos v0 y ángulos pero misma vy0 exacta (A: 20·sin 30° = 10; B: 10·sin 90° = 10) → misma H
  const c: Params = { v0: 20, angleDeg: 30, h0: 0, g: 9.81 };
  const d: Params = { v0: 10, angleDeg: 90, h0: 0, g: 9.81 };
  const rC = solveShot(c);
  const rD = solveShot(d);
  assertApprox(rC.maxHeight, rD.maxHeight, 1e-9, 'Misma vy0 con mismo h0 y g debe dar misma altura máxima H');
  const whyCD = buildWhyExplanation(c, d, rC, rD);
  assert(
    whyCD.includes('prácticamente a la misma altura') && !whyCD.includes('parámetros idénticos'),
    `Con misma H y distintos ángulos debe mencionar misma altura; obtenido: ${whyCD}`,
  );
}

// 4. Solo cambia ángulo desde h0=0 (45° vs 70°): explica cercanía a 45° para R y mayor vy0 para H
{
  const a: Params = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
  const b: Params = { v0: 20, angleDeg: 70, h0: 0, g: 9.81 };
  const rA = solveShot(a);
  const rB = solveShot(b);
  const why = buildWhyExplanation(a, b, rA, rB);
  assert(
    why.includes('más cerca de 45°') && why.includes('tiro A'),
    `Debe explicar el mayor alcance de A por cercanía a 45°; obtenido: ${why}`,
  );
  assert(
    why.includes('El tiro B tiene mayor componente vertical inicial'),
    `Debe explicar la mayor altura de B por vy0; obtenido: ${why}`,
  );
}

// 5. Parámetros verdaderamente idénticos sí devuelven mensaje de parámetros idénticos
{
  const p: Params = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
  const r = solveShot(p);
  const why = buildWhyExplanation(p, p, r, r);
  assert(
    why.includes('parámetros idénticos'),
    `Parámetros idénticos deben devolver el mensaje esperado; obtenido: ${why}`,
  );
}

console.log(`OK compare (${passed} assertions)`);
