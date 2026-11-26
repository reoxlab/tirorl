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

  const themeLabel = document.createElement('label');
  themeLabel.className = 'theme-control';
  themeLabel.htmlFor = 'theme-select';
  themeLabel.append(document.createTextNode('Tema'));

  const themeSelect = document.createElement('select');
  themeSelect.id = 'theme-select';
  themeSelect.className = 'theme-select';
  themeSelect.setAttribute('aria-label', 'Selector de tema');

  const themeOptions: [string, string][] = [
    ['system', 'Sistema'],
    ['light', 'Claro'],
    ['dark', 'Oscuro'],
  ];
  for (const [value, label] of themeOptions) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    themeSelect.append(opt);
  }

  themeLabel.append(themeSelect);
  actions.append(themeLabel);

  header.append(brandCol, actions);

  const mainEl = document.createElement('main');
  shell.append(header, mainEl);
  root.replaceChildren(shell);

  let currentTheme: Theme = 'light';
  let uiHandle: ReturnType<typeof mountTiroUi> | null = null;

  const themeCtrl = createThemeController({
    storageKey: 'tirorl-theme-v1',
    select: themeSelect,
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
