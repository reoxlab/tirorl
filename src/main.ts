import { solveShot } from './physics.ts';
import { decodeParams } from './share.ts';

const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  const { a } = decodeParams(window.location.search);
  const result = solveShot(a);
  const p = document.createElement('p');
  p.textContent = `TiroRL (${result.range.toFixed(2)} m)`;
  app.replaceChildren(p);
}
