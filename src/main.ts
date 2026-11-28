import 'katex/dist/katex.min.css';
import './style.css';
import { createThemeController, type Theme } from 'rl-ui';
import { mountTiroUi, type TrackFn } from './ui.ts';

declare global {
  interface Window {
    TIRORL_CONFIG?: {
      brandLink?: number | boolean;
    };
    umami?: {
      track?: (
        eventName: string,
        data?: Record<string, string | number | boolean>,
      ) => void;
    };
  }
}

export const track: TrackFn = (eventName, data) => {
  try {
    if (data) {
      window.umami?.track?.(eventName, data);
    } else {
      window.umami?.track?.(eventName);
    }
  } catch {
    // Nunca interrumpir la app si falla la analítica.
  }
};

function mount(): void {
  const root = document.querySelector<HTMLDivElement>('#app');
  if (!root) return;

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  // Header
  const header = document.createElement('header');
  header.className = 'app-header';

  const brandCol = document.createElement('div');
  brandCol.className = 'header-brand';

  const topRow = document.createElement('div');
  topRow.className = 'brand-top-row';

  const showBrandLink = Number(window.TIRORL_CONFIG?.brandLink) === 1;
  if (showBrandLink) {
    const backLink = document.createElement('a');
    backLink.className = 'brand-back';
    backLink.href = '/';
    backLink.textContent = '← Reox Lab';
    topRow.append(backLink);
  }

  const title = document.createElement('h1');
  title.className = 'app-title';
  const titleMain = document.createTextNode('Tiro');
  const titleAccent = document.createElement('span');
  titleAccent.className = 'app-title-accent';
  titleAccent.textContent = 'RL';
  title.append(titleMain, titleAccent);
  topRow.append(title);

  const tagline = document.createElement('p');
  tagline.className = 'app-tagline';
  tagline.textContent =
    'Simulador de tiro parabólico y cinemática con fórmulas sustituidas paso a paso';

  brandCol.append(topRow, tagline);

  // Theme selector (rl-ui)
  const actions = document.createElement('div');
  actions.className = 'header-actions';

  const themeToggle = document.createElement('button');
  themeToggle.type = 'button';
  themeToggle.id = 'theme-toggle';
  themeToggle.className = 'theme-toggle';
  themeToggle.setAttribute(
    'aria-label',
    'Tema del sistema (ahora claro). Fijar modo claro',
  );
  themeToggle.setAttribute(
    'title',
    'Tema del sistema (ahora claro). Fijar modo claro',
  );
  for (const [cls, glyph] of [
    ['theme-icon-system', '\u25D0'],
    ['theme-icon-light', '\u2600\uFE0E'],
    ['theme-icon-dark', '\u263E'],
  ] as const) {
    const span = document.createElement('span');
    span.className = `theme-icon ${cls}`;
    span.setAttribute('aria-hidden', 'true');
    span.textContent = glyph;
    themeToggle.append(span);
  }
  actions.append(themeToggle);

  header.append(brandCol, actions);

  const mainEl = document.createElement('main');
  shell.append(header, mainEl);
  root.replaceChildren(shell);

  let currentTheme: Theme = 'light';
  let uiHandle: ReturnType<typeof mountTiroUi> | null = null;

  const themeCtrl = createThemeController({
    storageKey: 'tirorl-theme-v1',
    button: themeToggle,
    onThemeChange(theme) {
      currentTheme = theme;
      uiHandle?.redraw();
    },
  });

  currentTheme = themeCtrl.getTheme();

  uiHandle = mountTiroUi({
    container: mainEl,
    track,
    getTheme: () => currentTheme,
  });
}

mount();
