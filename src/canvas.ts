import { formatNumber, type Params, type ShotResult } from './physics.ts';

export interface TelemetryPoint {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  landed: boolean;
}

export interface CanvasSceneState {
  a: { params: Params; result: ShotResult } | null;
  b: { params: Params; result: ShotResult } | null;
  compare: boolean;
  time: number;
  theme: 'light' | 'dark';
}

export function evaluateShotAt(
  p: Params,
  r: ShotResult,
  time: number,
): TelemetryPoint {
  const T = r.flightTime;
  const clamped = Math.max(0, Math.min(time, T));
  const landed = T === 0 || time >= T;
  const x = landed ? r.range : r.vx * clamped;
  const y = landed
    ? 0
    : Math.max(0, p.h0 + r.vy0 * clamped - 0.5 * p.g * clamped * clamped);
  const vx = r.vx;
  const vy = landed ? r.vyImpact : r.vy0 - p.g * clamped;
  const speed = Math.hypot(vx, vy);

  return {
    t: clamped,
    x: Object.is(x, -0) ? 0 : x,
    y: Object.is(y, -0) ? 0 : y,
    vx: Object.is(vx, -0) ? 0 : vx,
    vy: Object.is(vy, -0) ? 0 : vy,
    speed: Object.is(speed, -0) ? 0 : speed,
    landed,
  };
}

export function mapPlotXToTime(
  px: number,
  bounds: { left: number; right: number; xMax: number },
  shotA: ShotResult,
  shotB?: ShotResult | null,
): number {
  const maxT = Math.max(shotA.flightTime, shotB ? shotB.flightTime : 0);
  if (maxT <= 0) return 0;

  const width = Math.max(1, bounds.right - bounds.left);
  const frac = Math.max(0, Math.min(1, (px - bounds.left) / width));
  const xAtPointer = frac * bounds.xMax;

  const ref =
    shotA.vx > 1e-9
      ? shotA
      : shotB && shotB.vx > 1e-9
        ? shotB
        : null;

  if (!ref) {
    return frac * maxT;
  }

  if (xAtPointer <= ref.range) {
    return Math.max(0, Math.min(maxT, xAtPointer / ref.vx));
  }

  if (maxT > ref.flightTime && bounds.xMax > ref.range) {
    const extraFrac = (xAtPointer - ref.range) / (bounds.xMax - ref.range);
    return Math.min(maxT, ref.flightTime + extraFrac * (maxT - ref.flightTime));
  }

  return maxT;
}

function niceStep(range: number, targetTicks: number): number {
  if (!Number.isFinite(range) || range <= 0) {
    return 1;
  }
  const rough = range / Math.max(1, targetTicks);
  const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
  const frac = rough / pow10;
  let nice: number;
  if (frac <= 1.5) nice = 1;
  else if (frac <= 3) nice = 2;
  else if (frac <= 7) nice = 5;
  else nice = 10;
  return nice * pow10;
}

function formatTick(val: number): string {
  if (Math.abs(val) < 1e-9) return '0';
  if (Math.abs(val) >= 100 || Number.isInteger(Number(val.toFixed(4)))) {
    return String(Math.round(val));
  }
  return Number(val.toFixed(1)).toString();
}

interface Palette {
  bg: string;
  grid: string;
  axis: string;
  axisText: string;
  groundLine: string;
  groundFill: string;
  shotA: string;
  shotB: string;
  gold: string;
  goldText: string;
  cursor: string;
  labelBg: string;
  labelBorder: string;
  labelText: string;
}

function getPalette(theme: 'light' | 'dark'): Palette {
  if (theme === 'dark') {
    return {
      bg: '#18181c',
      grid: 'rgba(255, 255, 255, 0.08)',
      axis: 'rgba(255, 255, 255, 0.34)',
      axisText: '#c8c6c0',
      groundLine: 'rgba(204, 167, 87, 0.72)',
      groundFill: 'rgba(204, 167, 87, 0.08)',
      shotA: '#e0315a',
      shotB: '#2ccce4',
      gold: '#cca757',
      goldText: '#e6c982',
      cursor: 'rgba(204, 167, 87, 0.45)',
      labelBg: 'rgba(19, 19, 21, 0.88)',
      labelBorder: 'rgba(255, 255, 255, 0.14)',
      labelText: '#f4f3ef',
    };
  }
  return {
    bg: '#ffffff',
    grid: 'rgba(19, 19, 21, 0.08)',
    axis: 'rgba(19, 19, 21, 0.36)',
    axisText: '#494744',
    groundLine: '#8d7335',
    groundFill: 'rgba(204, 167, 87, 0.14)',
    shotA: '#80001e',
    shotB: '#007a8c',
    gold: '#b58d34',
    goldText: '#7c5d19',
    cursor: 'rgba(181, 141, 52, 0.5)',
    labelBg: 'rgba(255, 255, 255, 0.92)',
    labelBorder: 'rgba(19, 19, 21, 0.14)',
    labelText: '#131315',
  };
}

export interface TrajectoryCanvasController {
  render(state: CanvasSceneState): void;
  dispose(): void;
}

export function createTrajectoryCanvas(
  canvas: HTMLCanvasElement,
  onScrubTime?: (time: number) => void,
): TrajectoryCanvasController {
  const ctx = canvas.getContext('2d');
  let lastState: CanvasSceneState | null = null;
  let cssWidth = 640;
  let cssHeight = 360;
  let plotBounds = { left: 56, right: 616, top: 28, bottom: 312, xMax: 50, yMax: 20 };
  let isScrubbing = false;

  function resize(): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    cssWidth = rect.width;
    cssHeight = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (lastState) {
      draw(lastState);
    }
  }

  function scrubFromClientX(clientX: number): void {
    if (!onScrubTime || !lastState || !lastState.a) return;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const shotA = lastState.a.result;
    const shotB = lastState.compare && lastState.b ? lastState.b.result : null;
    const maxT = Math.max(shotA.flightTime, shotB ? shotB.flightTime : 0);
    if (maxT <= 0) return;
    onScrubTime(mapPlotXToTime(px, plotBounds, shotA, shotB));
  }

  const handlePointerDown = (e: PointerEvent) => {
    if (!onScrubTime) return;
    isScrubbing = true;
    canvas.setPointerCapture?.(e.pointerId);
    scrubFromClientX(e.clientX);
  };
  const handlePointerMove = (e: PointerEvent) => {
    if (!isScrubbing) return;
    scrubFromClientX(e.clientX);
  };
  const handlePointerUp = (e: PointerEvent) => {
    if (!isScrubbing) return;
    isScrubbing = false;
    canvas.releasePointerCapture?.(e.pointerId);
  };

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerUp);

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
  }
  window.addEventListener('resize', resize);

  function drawTag(
    c: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    color: string,
    palette: Palette,
    align: 'center' | 'left' | 'right' = 'center',
  ): void {
    c.save();
    c.font = '600 11px Montserrat, system-ui, sans-serif';
    const padX = 6;
    const h = 20;
    const w = c.measureText(text).width + padX * 2;
    let bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    bx = Math.max(plotBounds.left + 2, Math.min(bx, cssWidth - w - 6));
    const by = Math.max(6, Math.min(y - h / 2, cssHeight - h - 6));

    c.fillStyle = palette.labelBg;
    c.strokeStyle = color;
    c.lineWidth = 1.25;
    c.beginPath();
    c.roundRect(bx, by, w, h, 5);
    c.fill();
    c.stroke();

    c.fillStyle = palette.labelText;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(text, bx + padX, by + h / 2 + 0.5);
    c.restore();
  }

  function drawArrow(
    c: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 3) return;

    const angle = Math.atan2(dy, dx);
    const head = Math.min(10, Math.max(6, len * 0.28));

    c.save();
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = 2.5;
    c.lineCap = 'round';

    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();

    c.beginPath();
    c.moveTo(x2, y2);
    c.lineTo(
      x2 - head * Math.cos(angle - Math.PI / 6),
      y2 - head * Math.sin(angle - Math.PI / 6),
    );
    c.lineTo(
      x2 - head * Math.cos(angle + Math.PI / 6),
      y2 - head * Math.sin(angle + Math.PI / 6),
    );
    c.closePath();
    c.fill();
    c.restore();
  }

  function draw(state: CanvasSceneState): void {
    if (!ctx) return;
    const palette = getPalette(state.theme);

    const padLeft = 56;
    const padRight = 24;
    const padTop = 30;
    const padBottom = 42;
    const plotW = Math.max(80, cssWidth - padLeft - padRight);
    const plotH = Math.max(80, cssHeight - padTop - padBottom);

    // Clear background
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    const shotA = state.a;
    const shotB = state.compare ? state.b : null;

    if (!shotA && !shotB) {
      ctx.fillStyle = palette.axisText;
      ctx.font = '600 14px Montserrat, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        'Corrige los parámetros para visualizar la trayectoria',
        cssWidth / 2,
        cssHeight / 2,
      );
      return;
    }

    const rawMaxX = Math.max(
      shotA ? shotA.result.range : 0,
      shotB ? shotB.result.range : 0,
    );
    const rawMaxY = Math.max(
      shotA ? Math.max(shotA.result.maxHeight, shotA.params.h0) : 0,
      shotB ? Math.max(shotB.result.maxHeight, shotB.params.h0) : 0,
    );

    const xMax = Math.max(10, rawMaxX * 1.12);
    const yMax = Math.max(5, rawMaxY * 1.18);

    plotBounds = {
      left: padLeft,
      right: padLeft + plotW,
      top: padTop,
      bottom: padTop + plotH,
      xMax,
      yMax,
    };

    const toPxX = (x: number) => padLeft + (x / xMax) * plotW;
    const toPxY = (y: number) => padTop + plotH - (y / yMax) * plotH;

    // Ground tint below y = 0
    ctx.fillStyle = palette.groundFill;
    ctx.fillRect(padLeft, padTop + plotH, plotW, padBottom - 26);

    // Grid & ticks
    const stepX = niceStep(xMax, Math.max(4, Math.floor(plotW / 85)));
    const stepY = niceStep(yMax, Math.max(3, Math.floor(plotH / 55)));

    ctx.save();
    ctx.lineWidth = 1;
    ctx.font = '500 11px Montserrat, system-ui, sans-serif';
    ctx.fillStyle = palette.axisText;

    // Vertical grid lines
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let x = 0; x <= xMax + stepX * 0.01; x += stepX) {
      const px = toPxX(x);
      if (px > padLeft + plotW + 2) break;
      ctx.strokeStyle = palette.grid;
      ctx.beginPath();
      ctx.moveTo(px, padTop);
      ctx.lineTo(px, padTop + plotH);
      ctx.stroke();

      ctx.fillText(formatTick(x), px, padTop + plotH + 8);
    }

    // Horizontal grid lines
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let y = 0; y <= yMax + stepY * 0.01; y += stepY) {
      const py = toPxY(y);
      if (py < padTop - 2) break;
      ctx.strokeStyle = palette.grid;
      ctx.beginPath();
      ctx.moveTo(padLeft, py);
      ctx.lineTo(padLeft + plotW, py);
      ctx.stroke();

      ctx.fillText(formatTick(y), padLeft - 8, py);
    }
    ctx.restore();

    // Axes
    ctx.save();
    ctx.strokeStyle = palette.axis;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padLeft, padTop);
    ctx.lineTo(padLeft, padTop + plotH);
    ctx.stroke();

    // Ground line (y = 0)
    ctx.strokeStyle = palette.groundLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padLeft, padTop + plotH);
    ctx.lineTo(padLeft + plotW, padTop + plotH);
    ctx.stroke();

    // Axis titles
    ctx.fillStyle = palette.axisText;
    ctx.font = '600 11px Montserrat, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('x (m)', padLeft + plotW, cssHeight - 4);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('y (m)', 8, 8);
    ctx.restore();

    // Helper to draw a shot's tower, trajectory, markers, projectile & velocity vector
    const drawShot = (
      shot: { params: Params; result: ShotResult },
      color: string,
      dashed: boolean,
      lineWidth: number,
      tagPrefix: string,
      isSecondary: boolean,
    ) => {
      const { params: p, result: r } = shot;

      // Launch pedestal if h0 > 0
      if (p.h0 > 0) {
        const x0 = toPxX(0);
        const y0 = toPxY(p.h0);
        const yGround = toPxY(0);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x0, yGround);
        ctx.lineTo(x0, y0);
        ctx.stroke();
        ctx.restore();
      }

      // Trajectory curve
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (dashed) {
        ctx.setLineDash([8, 5]);
      }

      const steps = 120;
      ctx.beginPath();
      if (r.flightTime > 0) {
        for (let i = 0; i <= steps; i++) {
          const t = (r.flightTime * i) / steps;
          const x = r.vx * t;
          const y = Math.max(0, p.h0 + r.vy0 * t - 0.5 * p.g * t * t);
          const px = toPxX(x);
          const py = toPxY(y);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      } else {
        ctx.moveTo(toPxX(0), toPxY(p.h0));
        ctx.lineTo(toPxX(0), toPxY(p.h0));
      }
      ctx.stroke();
      ctx.restore();

      // Apex marker (altura máxima)
      if (r.maxHeight > 0) {
        const apexX = toPxX(r.vx * r.tApex);
        const apexY = toPxY(r.maxHeight);

        ctx.save();
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.38;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(apexX, apexY);
        ctx.lineTo(apexX, toPxY(0));
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(apexX, apexY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const labelY = isSecondary ? apexY + 18 : apexY - 16;
        drawTag(
          ctx,
          `${tagPrefix}H = ${formatNumber(r.maxHeight)} m`,
          apexX,
          labelY,
          color,
          palette,
        );
      }

      // Range marker (alcance)
      if (r.range > 0) {
        const rx = toPxX(r.range);
        const ry = toPxY(0);
        ctx.save();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        drawTag(
          ctx,
          `${tagPrefix}R = ${formatNumber(r.range)} m`,
          rx,
          isSecondary ? ry - 36 : ry - 15,
          color,
          palette,
          rx > padLeft + plotW - 60 ? 'right' : 'center',
        );
      }

      // Current projectile position + velocity vector
      const pt = evaluateShotAt(p, r, state.time);
      const px = toPxX(pt.x);
      const py = toPxY(pt.y);

      // Subtle vertical scrub guide for primary shot
      if (!isSecondary && r.flightTime > 0) {
        ctx.save();
        ctx.strokeStyle = palette.cursor;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(px, padTop);
        ctx.lineTo(px, toPxY(0));
        ctx.stroke();
        ctx.restore();
      }

      // Instantaneous velocity vector in gold
      const maxSpeedRef = Math.max(
        shotA ? Math.max(shotA.params.v0, shotA.result.vImpact) : 1,
        shotB ? Math.max(shotB.params.v0, shotB.result.vImpact) : 1,
        1,
      );
      const maxArrowPx = Math.min(62, Math.max(36, plotW * 0.1));
      const vecScale = maxArrowPx / maxSpeedRef;
      const vxPx = pt.vx * vecScale;
      const vyPx = -pt.vy * vecScale; // canvas Y is inverted

      if (pt.speed > 0.01) {
        drawArrow(ctx, px, py, px + vxPx, py + vyPx, palette.gold);
      }

      // Projectile dot
      ctx.save();
      ctx.fillStyle = color;
      ctx.strokeStyle = palette.gold;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    if (shotB) {
      drawShot(shotB, palette.shotB, true, 2.5, 'B: ', true);
    }
    if (shotA) {
      drawShot(
        shotA,
        palette.shotA,
        false,
        3,
        shotB ? 'A: ' : '',
        false,
      );
    }

    // Compact legend top-right
    ctx.save();
    ctx.font = '600 11px Montserrat, system-ui, sans-serif';
    const legendItems: { label: string; color: string; dashed: boolean }[] = [];
    if (shotA) {
      legendItems.push({
        label: shotB ? 'Tiro A' : 'Trayectoria',
        color: palette.shotA,
        dashed: false,
      });
    }
    if (shotB) {
      legendItems.push({
        label: 'Tiro B',
        color: palette.shotB,
        dashed: true,
      });
    }
    legendItems.push({
      label: 'Vector v',
      color: palette.gold,
      dashed: false,
    });

    let cursorX = padLeft + plotW;
    const legendY = 14;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let i = legendItems.length - 1; i >= 0; i--) {
      const item = legendItems[i];
      ctx.fillStyle = palette.axisText;
      ctx.fillText(item.label, cursorX, legendY);
      const tw = ctx.measureText(item.label).width;
      const lineEnd = cursorX - tw - 6;
      const lineStart = lineEnd - 16;

      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.dashed ? 2.5 : 3;
      if (item.dashed) ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(lineStart, legendY);
      ctx.lineTo(lineEnd, legendY);
      ctx.stroke();
      ctx.restore();

      cursorX = lineStart - 14;
    }
    ctx.restore();
  }

  resize();

  return {
    render(state: CanvasSceneState) {
      lastState = state;
      draw(state);
    },
    dispose() {
      ro?.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerUp);
    },
  };
}
