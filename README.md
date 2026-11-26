# TiroRL

Simulador de tiro parabólico en el navegador: trayectoria animada en Canvas,
alcance, altura máxima, tiempo de vuelo y velocidad final, con las fórmulas
sustituidas paso a paso (KaTeX) y comparación de dos lanzamientos. Hecho en
Reox Lab.

- **Ruta:** `/herramientas/tirorl/`
- **Versión:** 0.1.0
- **Stack:** TypeScript, Vite, KaTeX, Canvas, rl-ui, rl-suggest
- **Licencia:** GPL v3 (`GPL-3.0-or-later`)

## Características de la v0.1.0

- **Controles:** velocidad inicial (1–100 m/s), ángulo (0–90°), altura inicial
  (0–100 m) y gravedad con presets Tierra, Luna, Marte, Júpiter o valor
  personalizado.
- **Animación Canvas:** trayectoria, proyectil, vector velocidad instantánea,
  marcas de alcance y altura máxima; play/pausa/reiniciar y velocidad 0.25×–4×.
- **Resultados con fórmulas sustituidas:** alcance, altura máxima, tiempo de
  vuelo, vx, vy final y velocidad final, cada uno con su fórmula en KaTeX y
  los números del usuario sustituidos.
- **Comparar dos lanzamientos:** A (vino) y B (cian/turquesa) sobre el mismo
  Canvas, con tabla comparativa y veredicto en palabras.
- **Tabla de instantes:** t, x, y, vx, vy; copiar como CSV y como LaTeX.
- **Presets, compartir por URL y manual** dentro de la app.

## Desarrollo local

Requisitos: Node.js 20+.

```bash
npm install
npm run dev      # servidor local de desarrollo
npm test         # pruebas unitarias
npm run build    # verificación de tipos y paquete de producción en dist/
```

## Licencia

TiroRL es software libre bajo la licencia **GNU General Public License v3.0 o
posterior** (`GPL-3.0-or-later`). Consulta el archivo [LICENSE](LICENSE) para
más detalles.
