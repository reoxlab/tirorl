import { DEFAULT_PARAMS, type Params } from '../src/physics.ts';
import { decodeParams, encodeParams } from '../src/share.ts';

let passed = 0;

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
  passed++;
}

function assertParamsEqual(actual: Params, expected: Params, label: string): void {
  assert(
    actual.v0 === expected.v0 &&
      actual.angleDeg === expected.angleDeg &&
      actual.h0 === expected.h0 &&
      actual.g === expected.g,
    `${label}: esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(actual)}`,
  );
}

// 1. Roundtrip solo A
{
  const a: Params = { v0: 32.5, angleDeg: 60, h0: 12, g: 3.71 };
  const qs = encodeParams(a);
  assert(qs === '?v0=32.5&ang=60&h0=12&g=3.71', `Query A inesperada: ${qs}`);
  const decoded = decodeParams(qs);
  assertParamsEqual(decoded.a, a, 'Roundtrip A');
  assert(decoded.b === undefined, 'Sin B, decoded.b debe ser undefined');
}

// 2. Roundtrip A + B
{
  const a: Params = { v0: 20, angleDeg: 45, h0: 0, g: 9.81 };
  const b: Params = { v0: 18, angleDeg: 70, h0: 5, g: 1.62 };
  const qs = encodeParams(a, b);
  assert(
    qs.includes('bv0=18') && qs.includes('bang=70') && qs.includes('bh0=5') && qs.includes('bg=1.62'),
    `Query A+B inesperada: ${qs}`,
  );
  const decoded = decodeParams(qs);
  assertParamsEqual(decoded.a, a, 'Roundtrip A+B (A)');
  assert(decoded.b !== undefined, 'Con B, decoded.b debe existir');
  assertParamsEqual(decoded.b!, b, 'Roundtrip A+B (B)');
}

// 3. Query vacía usa defaults
{
  const decoded = decodeParams('');
  assertParamsEqual(decoded.a, DEFAULT_PARAMS, 'Query vacía usa defaults');
  assert(decoded.b === undefined, 'Query vacía no debe crear B');
}

// 4. Valores inválidos o fuera de rango se ignoran y usan defaults
{
  const decoded = decodeParams('?v0=-5&ang=120&h0=abc&g=0&bv0=500&bang=-10&bh0=10&bg=NaN');
  assertParamsEqual(decoded.a, DEFAULT_PARAMS, 'Valores inválidos de A usan defaults');
  assert(decoded.b !== undefined, 'Parámetros B presentes deben devolver objeto B');
  assertParamsEqual(
    decoded.b!,
    { v0: 20, angleDeg: 45, h0: 10, g: 9.81 },
    'Valores inválidos de B usan defaults y conservan válidos',
  );
}

// 5. Límites válidos exactos se aceptan (ang=0, h0=0, v0=100, g=0.1)
{
  const decoded = decodeParams('?v0=100&ang=0&h0=0&g=0.1');
  assertParamsEqual(
    decoded.a,
    { v0: 100, angleDeg: 0, h0: 0, g: 0.1 },
    'Valores en los límites exactos son válidos',
  );
}

console.log(`OK share (${passed} assertions)`);
