import { buildFormulaSteps } from '../src/katexSteps.ts';
import { solveShot, type Params } from '../src/physics.ts';

let passed = 0;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  passed++;
}

// 1. Caso clásico desde el suelo
{
  const p: Params = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
  const r = solveShot(p);
  const steps = buildFormulaSteps(p, r);
  assert(steps.length === 4, `Debe generar 4 pasos de fórmula, obtenido ${steps.length}`);
  assert(
    steps.map((s) => s.id).join(',') === 'range,maxHeight,flightTime,impact',
    'Orden de fórmulas debe ser range, maxHeight, flightTime, impact',
  );
  assert(
    steps[0].summaryValue === '40.77 m' && steps[0].stepsLatex[1].includes('40.77'),
    `Alcance sustituido inesperado: ${steps[0].summaryValue}`,
  );
  assert(
    steps[1].summaryValue === '10.19 m' && steps[1].stepsPlain[1].includes('10.19'),
    `Altura máxima sustituida inesperada: ${steps[1].summaryValue}`,
  );
  assert(
    steps[2].summaryValue === '2.88 s' && steps[2].stepsLatex[1].includes('2 \\cdot'),
    'Cuando h0=0 debe usar la forma simplificada T = 2·vy0/g',
  );
  assert(
    steps[3].summaryValue.includes('-14.14') && steps[3].summaryValue.includes('20.00'),
    `Resumen de impacto inesperado: ${steps[3].summaryValue}`,
  );
}

// 2. Lanzamiento con h0 > 0 usa la fórmula cuadrática completa
{
  const p: Params = { v0: 10, angleDeg: 0, h0: 5, g: 10 };
  const r = solveShot(p);
  const steps = buildFormulaSteps(p, r);
  const flight = steps.find((s) => s.id === 'flightTime')!;
  assert(
    flight.stepsLatex[1].includes('\\sqrt') && flight.summaryValue === '1.00 s',
    'Con h0 > 0 debe mostrar la raíz cuadrada sustituida y T=1.00 s',
  );
}

// 3. Caso borde θ=0, h0=0 incluye nota explicativa
{
  const p: Params = { v0: 15, angleDeg: 0, h0: 0, g: 9.81 };
  const r = solveShot(p);
  const steps = buildFormulaSteps(p, r);
  const range = steps.find((s) => s.id === 'range')!;
  assert(
    typeof range.note === 'string' && range.note.includes('h₀ = 0 m'),
    'Caso θ=0, h0=0 debe explicar por qué el alcance es 0',
  );
}

// 4. Nota de tiro vertical (θ=90°) en buildFormulaSteps
{
  const p: Params = { v0: 15, angleDeg: 90, h0: 0, g: 9.81 };
  const r = solveShot(p);
  const steps = buildFormulaSteps(p, r);
  const range = steps.find((s) => s.id === 'range')!;
  assert(range.summaryValue === '0.00 m', `En tiro vertical R debe ser 0.00 m, obtenido ${range.summaryValue}`);
  assert(
    typeof range.note === 'string' && range.note.includes('90°') && range.note.includes('vx = 0'),
    `Caso θ=90° debe incluir nota de tiro vertical; obtenido: ${range.note}`,
  );
}

console.log(`OK katexSteps (${passed} assertions)`);
