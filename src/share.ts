import { DEFAULT_PARAMS, type Params } from './physics.ts';

function parseBounded(
  raw: string | null,
  min: number,
  max: number,
  fallback: number,
  exclusiveMin = false,
): number {
  if (raw === null || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return fallback;
  }
  if (exclusiveMin ? value <= min : value < min) {
    return fallback;
  }
  if (value > max) {
    return fallback;
  }
  return value;
}

export function encodeParams(a: Params, b?: Params): string {
  const sp = new URLSearchParams();
  sp.set('v0', String(a.v0));
  sp.set('ang', String(a.angleDeg));
  sp.set('h0', String(a.h0));
  sp.set('g', String(a.g));

  if (b) {
    sp.set('bv0', String(b.v0));
    sp.set('bang', String(b.angleDeg));
    sp.set('bh0', String(b.h0));
    sp.set('bg', String(b.g));
  }

  return `?${sp.toString()}`;
}

export function decodeParams(search: string): { a: Params; b?: Params } {
  const sp = new URLSearchParams(search);

  const a: Params = {
    v0: parseBounded(sp.get('v0'), 0, 100, DEFAULT_PARAMS.v0, true),
    angleDeg: parseBounded(sp.get('ang'), 0, 90, DEFAULT_PARAMS.angleDeg),
    h0: parseBounded(sp.get('h0'), 0, 100, DEFAULT_PARAMS.h0),
    g: parseBounded(sp.get('g'), 0.1, 30, DEFAULT_PARAMS.g),
  };

  const hasB =
    sp.has('bv0') || sp.has('bang') || sp.has('bh0') || sp.has('bg');

  if (!hasB) {
    return { a };
  }

  const b: Params = {
    v0: parseBounded(sp.get('bv0'), 0, 100, DEFAULT_PARAMS.v0, true),
    angleDeg: parseBounded(sp.get('bang'), 0, 90, DEFAULT_PARAMS.angleDeg),
    h0: parseBounded(sp.get('bh0'), 0, 100, DEFAULT_PARAMS.h0),
    g: parseBounded(sp.get('bg'), 0.1, 30, DEFAULT_PARAMS.g),
  };

  return { a, b };
}
